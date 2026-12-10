import React, { useState, useEffect, useRef, useMemo } from 'react'
import { View, Text, ScrollView } from '@tarojs/components'
import Taro from '@tarojs/taro'
import Icon from '../Icon'
import { WaveformCanvas, WordChip, computeFrameAmp } from '../ui'
import WebGuideModal from '../WebGuideModal'
import { recognizeSpeechWord, compareTranscriptWords } from '../../utils/wordSignal'
import { resolveMissedWordPhonemeHint } from '../../utils/phonemeHints'
import { fetchReferenceWaveform } from '../../utils/waveformService'
import { WEB_APP_DISPLAY } from '../../utils/webGuide'
import { API_BASE_URL } from '../../services/configService'

const getWordAudioUrl = (word) =>
  word ? `${API_BASE_URL}/assets/word-audio/${String(word).toLowerCase()}.mp3` : ''
import {
  DEFAULT_FAMILY_CODE,
  DEFAULT_GROUP_ID,
  FAMILY_GROUPS,
  buildFamilyListenPair,
  formatFamilyTag,
  getFamiliesByGroup,
  getFamilyAudioUrl,
  getFamilyByCode,
  getSingleLetterAudioUrl,
  splitWordHighlight
} from '../../utils/phonicsFamilies'
import {
  MAX_DAILY_QUIZ_FAMILIES,
  getFamilyQuizRemaining,
  isFamilyQuizBlocked,
  tryEnterFamilyQuiz
} from '../../utils/familyQuota'
import './FamilyTab.scss'

function buildStepList(family) {
  const isBlend = family?.group === 'blends'
  return [
    { id: 'rime', label: isBlend ? '学声母组合' : '学韵脚' },
    { id: 'blend', label: '拼词' },
    { id: 'listen', label: '听辨' },
    { id: 'repeat', label: '跟读' },
    { id: 'review', label: '复习' }
  ]
}

const ER_IR_UR_SET = new Set(['er', 'ir', 'ur'])

export default function FamilyTab({
  isAudit = false,
  playingAudioId,
  currentTime = 0,
  duration = 0,
  playAudio,
  playUserAudio,
  seekAudio,
  stopAudio,
  onNavigateApply
}) {
  const [selectedGroup, setSelectedGroup] = useState(DEFAULT_GROUP_ID)
  const [selectedCode, setSelectedCode] = useState(DEFAULT_FAMILY_CODE)
  const [step, setStep] = useState('rime') // 默认展示第 1 步学韵脚（或声母组合），同时支持 5 步自由切换

  // 每日 2 族小测限额（仅听辨小测计数；查听、第 4 步跟读不扣次）
  const [quizRemaining, setQuizRemaining] = useState(() => getFamilyQuizRemaining(Taro))
  const [quizBlocked, setQuizBlocked] = useState(() =>
    isFamilyQuizBlocked(DEFAULT_FAMILY_CODE, Taro)
  )

  // 第 2 步：词卡点读记录
  const [blendedWords, setBlendedWords] = useState([])

  // 第 3 步：听辨（2 选 1，100% 本族词）
  const [listenIdx, setListenIdx] = useState(0)
  const [listenChoice, setListenChoice] = useState(null) // { picked, correct, isCorrect }
  const [listenWrongHint, setListenWrongHint] = useState(false)

  // 第 4 步：跟读（复用 WaveformCanvas 对比行单字版，不计入 2 族限额）
  const [repeatIdx, setRepeatIdx] = useState(0)
  const [repeatState, setRepeatState] = useState('idle') // 'idle' | 'recording' | 'evaluating' | 'done'
  const [repeatSec, setRepeatSec] = useState(0)
  const [livePeaks, setLivePeaks] = useState([])
  const [userAudioPath, setUserAudioPath] = useState('')
  const [repeatResult, setRepeatResult] = useState(null)
  const [repeatRefWaveState, setRepeatRefWaveState] = useState({ status: 'loading', peaks: [] })
  const recorderRef = useRef(null)
  const timerRef = useRef(null)
  const startTsRef = useRef(0)
  const livePeaksRef = useRef([])

  // 第 5 步：复习（er/ir/ur 做拼写视觉选块；其余族做 reviewRounds 拼词填块）
  const [reviewIdx, setReviewIdx] = useState(0)
  const [reviewPickedTiles, setReviewPickedTiles] = useState([])
  const [reviewFeedback, setReviewFeedback] = useState('') // '' | 'correct' | 'wrong'
  const [spellingChoice, setSpellingChoice] = useState('') // er/ir/ur 视觉选块选中值
  const [showWebGuideModal, setShowWebGuideModal] = useState(false)

  const groupFamilies = useMemo(() => getFamiliesByGroup(selectedGroup), [selectedGroup])
  const familyData = useMemo(() => getFamilyByCode(selectedCode), [selectedCode])
  const stepList = useMemo(() => buildStepList(familyData), [familyData])
  const curStepIdx = Math.max(
    0,
    stepList.findIndex((s) => s.id === step)
  )

  const words = familyData?.words || []
  const rime = familyData?.rime || selectedCode
  const isBlend = familyData?.group === 'blends'
  const isRControlled = familyData?.group === 'r-controlled'
  const isErIrUr = ER_IR_UR_SET.has(selectedCode)
  const rimeAudioUrl = getFamilyAudioUrl(familyData)

  const listenOrder =
    Array.isArray(familyData?.listenOrder) && familyData.listenOrder.length > 0
      ? familyData.listenOrder
      : words.map((w) => w.word)
  const repeatWords =
    Array.isArray(familyData?.repeatWords) && familyData.repeatWords.length > 0
      ? familyData.repeatWords
      : [words[0]?.word || 'ram']
  const reviewRounds = Array.isArray(familyData?.reviewRounds) ? familyData.reviewRounds : []

  const currentListenTarget = listenOrder[listenIdx] || words[0]?.word || ''
  const listenPair = useMemo(
    () => buildFamilyListenPair(currentListenTarget, words),
    [currentListenTarget, words]
  )
  const currentRepeatWord = repeatWords[repeatIdx] || words[0]?.word || ''
  const currentRepeatObj = words.find((w) => w.word === currentRepeatWord) || words[0]

  useEffect(() => {
    setQuizRemaining(getFamilyQuizRemaining(Taro))
    setQuizBlocked(isFamilyQuizBlocked(selectedCode, Taro))
  }, [selectedCode])

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (recorderRef.current) {
        try {
          recorderRef.current.stop()
        } catch (e) {}
      }
    }
  }, [])

  // 第 4 步跟读拉取原声波形峰值
  useEffect(() => {
    if (step !== 'repeat' || !currentRepeatWord) return
    let cancelled = false
    setRepeatRefWaveState({ status: 'loading', peaks: [] })
    fetchReferenceWaveform(currentRepeatWord, isAudit).then((res) => {
      if (!cancelled) setRepeatRefWaveState(res)
    })
    return () => {
      cancelled = true
    }
  }, [step, currentRepeatWord, isAudit])

  const resetProgressForFamily = (nextStep = 'blend') => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (recorderRef.current) {
      try {
        recorderRef.current.stop()
      } catch (e) {}
    }
    setStep(nextStep)
    setBlendedWords([])
    setListenIdx(0)
    setListenChoice(null)
    setListenWrongHint(false)
    setRepeatIdx(0)
    setRepeatState('idle')
    setRepeatSec(0)
    setLivePeaks([])
    livePeaksRef.current = []
    setUserAudioPath('')
    setRepeatResult(null)
    setReviewIdx(0)
    setReviewPickedTiles([])
    setReviewFeedback('')
    setSpellingChoice('')
  }

  const handleSelectGroup = (groupId) => {
    if (groupId === selectedGroup) return
    stopAudio && stopAudio()
    setSelectedGroup(groupId)
    const list = getFamiliesByGroup(groupId)
    if (list.length > 0) {
      const nextCode = list[0].code
      setSelectedCode(nextCode)
      setQuizRemaining(getFamilyQuizRemaining(Taro))
      setQuizBlocked(isFamilyQuizBlocked(nextCode, Taro))
      resetProgressForFamily('rime')
    }
  }

  const handleSelectFamily = (code) => {
    if (code === selectedCode) return
    stopAudio && stopAudio()
    setSelectedCode(code)
    setQuizRemaining(getFamilyQuizRemaining(Taro))
    setQuizBlocked(isFamilyQuizBlocked(code, Taro))
    resetProgressForFamily('rime')
  }

  const ensureQuizQuota = () => {
    const check = tryEnterFamilyQuiz(selectedCode, Taro)
    setQuizRemaining(check.remaining)
    setQuizBlocked(!check.allowed)
    return check.allowed
  }

  const handleStepSelect = (nextStepId) => {
    stopAudio && stopAudio()
    if (nextStepId === 'listen') {
      ensureQuizQuota()
    }
    setStep(nextStepId)
  }

  const handleTapWordCard = (item) => {
    playAudio(item.word, `fam-word-${item.word}`, getWordAudioUrl(item.word))
    setBlendedWords((prev) => (prev.includes(item.word) ? prev : [...prev, item.word]))
  }

  const handlePlayQuizAudio = () => {
    if (!ensureQuizQuota()) return
    playAudio(
      currentListenTarget,
      `fam-listen-${selectedCode}-${listenIdx}`,
      getWordAudioUrl(currentListenTarget)
    )
  }

  const handlePickListen = (picked) => {
    if (listenChoice) return
    if (!ensureQuizQuota()) return
    const isCorrect = picked === currentListenTarget
    setListenChoice({ picked, correct: currentListenTarget, isCorrect })
    setListenWrongHint(!isCorrect)

    setTimeout(() => {
      setListenChoice(null)
      if (isCorrect) {
        setListenWrongHint(false)
        if (listenIdx + 1 < listenOrder.length) {
          setListenIdx((prev) => prev + 1)
        } else {
          setListenIdx(0)
          if (step === 'listen') {
            setStep('repeat')
          } else {
            Taro.showToast({ title: '本族听辨小测已完成', icon: 'none' })
          }
        }
      }
    }, 800)
  }

  // 第 4 步跟读录音（复用 WaveformCanvas 单字版，不计入 2 族限额）
  const finishRecording = async (res) => {
    const elapsedMs = Date.now() - startTsRef.current
    const actualSec = Math.max(1, Math.round(elapsedMs / 1000))
    const tempPath = res?.tempFilePath || ''
    const capturedPeaks = [...livePeaksRef.current]
    if (tempPath) setUserAudioPath(tempPath)

    if (elapsedMs < 800) {
      setRepeatState('idle')
      setLivePeaks([])
      livePeaksRef.current = []
      Taro.showToast({ title: '录音太短，请读出单词后再停止', icon: 'none' })
      return
    }

    if (isAudit) {
      setRepeatState('done')
      setRepeatResult({
        mode: 'audit',
        durationSec: actualSec,
        userAudioPath: tempPath,
        userPeaks: capturedPeaks
      })
      return
    }

    setRepeatState('evaluating')
    const stt = await recognizeSpeechWord(tempPath)
    if (!stt.ok) {
      setRepeatState('done')
      setRepeatResult({
        mode: stt.reason === 'quota_exceeded' ? 'quota_exceeded' : 'fallback',
        durationSec: actualSec,
        userAudioPath: tempPath,
        userPeaks: capturedPeaks
      })
      return
    }

    const comparison = compareTranscriptWords(currentRepeatWord, stt.alternatives)
    if (!comparison) {
      setRepeatState('done')
      setRepeatResult({
        mode: 'fallback',
        durationSec: actualSec,
        userAudioPath: tempPath,
        userPeaks: capturedPeaks
      })
      return
    }

    setRepeatState('done')
    setRepeatResult({
      mode: 'evaluated',
      durationSec: actualSec,
      userAudioPath: tempPath,
      userPeaks: capturedPeaks,
      comparison
    })
  }

  const stopRepeatRecord = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (recorderRef.current) {
      try {
        recorderRef.current.stop()
      } catch (e) {
        setRepeatState('idle')
      }
    } else {
      setRepeatState('idle')
    }
  }

  const startRepeatRecord = () => {
    stopAudio && stopAudio()
    if (repeatState === 'recording') {
      stopRepeatRecord()
      return
    }
    if (repeatState === 'evaluating') return

    setRepeatResult(null)
    setRepeatSec(0)
    setLivePeaks([])
    livePeaksRef.current = []

    const begin = () => {
      try {
        const rm = Taro.getRecorderManager()
        rm.onStop((res) => finishRecording(res))
        if (rm.onFrameRecorded) {
          rm.onFrameRecorded((frameRes) => {
            const amp = computeFrameAmp(frameRes?.frameBuffer)
            const next = [...livePeaksRef.current, amp]
            livePeaksRef.current = next
            setLivePeaks(next)
          })
        }
        rm.onError(() => {
          if (timerRef.current) clearInterval(timerRef.current)
          setRepeatState('idle')
          Taro.showToast({ title: '未能启动录音，请检查麦克风权限', icon: 'none' })
        })
        recorderRef.current = rm
        startTsRef.current = Date.now()
        setRepeatState('recording')

        let sec = 0
        timerRef.current = setInterval(() => {
          sec += 1
          setRepeatSec(sec)
          if (sec >= 6) stopRepeatRecord()
        }, 1000)

        rm.start({
          duration: 6000,
          sampleRate: 16000,
          numberOfChannels: 1,
          encodeBitRate: 48000,
          format: 'mp3',
          frameSize: 2
        })
      } catch (e) {
        setRepeatState('idle')
        Taro.showToast({ title: '当前环境暂不支持录音', icon: 'none' })
      }
    }

    if (Taro.authorize) {
      Taro.authorize({
        scope: 'scope.record',
        success: begin,
        fail: () => {
          Taro.showToast({ title: '需要麦克风权限才能跟读录音', icon: 'none' })
        }
      })
    } else {
      begin()
    }
  }

  // 第 5 步：er/ir/ur 视觉选块
  const currentErIrUrWord = words[reviewIdx] || words[0]
  const handlePickErIrUr = (choice) => {
    if (reviewFeedback === 'correct') return
    setSpellingChoice(choice)
    if (choice === selectedCode) {
      setReviewFeedback('correct')
      setTimeout(() => {
        setReviewFeedback('')
        setSpellingChoice('')
        if (reviewIdx + 1 < words.length) {
          setReviewIdx((i) => i + 1)
        } else {
          setStep('done')
        }
      }, 650)
    } else {
      setReviewFeedback('wrong')
      setTimeout(() => {
        setReviewFeedback('')
      }, 600)
    }
  }

  // 第 5 步：常规族拼词填块（reviewRounds）
  const currentRound = reviewRounds[reviewIdx] || reviewRounds[0]
  const handlePickReviewTile = (tile) => {
    if (!currentRound || reviewFeedback === 'correct') return
    if (isBlend) {
      const targetLetters = currentRound.onset.split('')
      const next = [...reviewPickedTiles, tile]
      const expectedSoFar = targetLetters.slice(0, next.length).join('')
      if (next.join('') !== expectedSoFar) {
        setReviewFeedback('wrong')
        setTimeout(() => {
          setReviewFeedback('')
          setReviewPickedTiles([])
        }, 500)
        return
      }
      setReviewPickedTiles(next)
      if (next.length >= targetLetters.length) {
        setReviewFeedback('correct')
        setTimeout(() => {
          setReviewFeedback('')
          setReviewPickedTiles([])
          if (reviewIdx + 1 < reviewRounds.length) {
            setReviewIdx((i) => i + 1)
          } else {
            setStep('done')
          }
        }, 650)
      }
      return
    }

    if (tile === currentRound.onset) {
      setReviewPickedTiles([tile])
      setReviewFeedback('correct')
      setTimeout(() => {
        setReviewFeedback('')
        setReviewPickedTiles([])
        if (reviewIdx + 1 < reviewRounds.length) {
          setReviewIdx((i) => i + 1)
        } else {
          setStep('done')
        }
      }, 650)
    } else {
      setReviewPickedTiles([tile])
      setReviewFeedback('wrong')
      setTimeout(() => {
        setReviewFeedback('')
        setReviewPickedTiles([])
      }, 500)
    }
  }

  const repeatHeardLike = repeatResult?.comparison?.missedWords?.[0]?.heardLike || ''
  const repeatPhonemeHint = resolveMissedWordPhonemeHint(currentRepeatWord, repeatHeardLike)

  const renderQuizCard = () => {
    if (quizBlocked) {
      return (
        <View className="card sb-quiz-exhausted-card">
          <Text className="sb-quiz-exhausted-txt">
            今日 2 族互动练习已完成，明天可继续；网页端提供完整五步拼读、3D 口型示范与逐音跟读报告
          </Text>
          <View style={{ display: 'flex', alignItems: 'center', gap: '8rpx' }}>
            <Text style={{ fontSize: '22rpx', color: '#6B7280' }}>网页版网址：</Text>
            <Text selectable style={{ fontSize: '22rpx', color: '#4B5563' }}>
              {WEB_APP_DISPLAY}
            </Text>
          </View>
          <View
            className="btn-primary sb-quiz-copy-btn"
            onClick={() => setShowWebGuideModal(true)}
          >
            <Text>打开网页版</Text>
          </View>
          <View className="sb-quiz-apply-link" onClick={onNavigateApply}>
            <Text className="sb-quiz-apply-txt">预约 25 分钟交流体验 →</Text>
          </View>
        </View>
      )
    }

    const quizAudioId = `fam-listen-${selectedCode}-${listenIdx}`
    const isPlayingQuiz = playingAudioId === quizAudioId

    return (
      <View className="card sb-quiz-card">
        <View className="sb-quiz-head">
          <Text className="sb-quiz-title">听音辨词</Text>
          <Text className="sb-quiz-progress tabular-nums">
            {listenIdx + 1} / {listenOrder.length}
          </Text>
        </View>

        <View
          className={`btn-secondary sb-quiz-play-btn ${isPlayingQuiz ? 'is-playing' : ''}`}
          onClick={handlePlayQuizAudio}
        >
          <Icon
            name={isPlayingQuiz ? 'pause' : 'volume-2'}
            size="30rpx"
            color={isPlayingQuiz ? '#D97706' : '#111827'}
          />
          <Text>{isPlayingQuiz ? '正在播放本题音频…' : '播放本题音频'}</Text>
        </View>

        {/* 2 选 1 等宽并排（spec v4 §3 裁决：绝不画 4 个按钮） */}
        <View className="sb-quiz-options">
          {listenPair.map((word) => {
            const isPicked = listenChoice?.picked === word
            const isCorrectWord = listenChoice?.correct === word
            let cls = 'sb-quiz-option-btn'
            if (listenChoice) {
              if (isCorrectWord) cls += ' is-correct'
              else if (isPicked) cls += ' is-wrong'
            }
            return (
              <View
                key={word}
                className={cls}
                onClick={() => handlePickListen(word)}
              >
                <Text className="sb-quiz-option-word english-reading">{word}</Text>
              </View>
            )
          })}
        </View>

        {listenWrongHint && (
          <Text className="sb-quiz-wrong-hint">再听一遍原声试试</Text>
        )}
      </View>
    )
  }

  const rimeLetters = familyData?.rimeLetters || [rime.slice(0, 1), rime.slice(1)]
  const rimeWordId = `fam-rime-${selectedCode}`
  const isPlayingRime = playingAudioId === rimeWordId

  const repeatRefAudioId = `fam-repeat-ref-${currentRepeatWord}`
  const repeatUserAudioId = `fam-repeat-user-${currentRepeatWord}`

  const quotaLabel =
    quizRemaining > 0
      ? `今日剩余 ${quizRemaining}/${MAX_DAILY_QUIZ_FAMILIES} 族`
      : '今日练习额度已用完'

  return (
    <View className="sb-family-tab">
      {/* 额度行（顶栏右对齐，24rpx muted） */}
      <View className="sb-family-quota-row">
        <Text className="sb-family-directory-count tabular-nums">82 词族目录</Text>
        <Text className={`sb-family-quota-txt tabular-nums ${quizRemaining <= 0 ? 'is-exhausted' : ''}`}>
          {quotaLabel}
        </Text>
      </View>

      {/* 一级选族栏：7 组胶囊横向滚动 */}
      <ScrollView scrollX showScrollbar={false} className="sb-group-scroll">
        <View className="sb-group-row">
          {FAMILY_GROUPS.map((grp) => {
            const active = selectedGroup === grp.id
            return (
              <View
                key={grp.id}
                className={`pill ${active ? 'pill-active' : ''}`}
                onClick={() => handleSelectGroup(grp.id)}
              >
                <Text>{grp.label}</Text>
              </View>
            )
          })}
        </View>
      </ScrollView>

      {/* 二级选族栏：当前分组下的全部词族标签（不上锁、无进度条、无星级） */}
      <ScrollView scrollX showScrollbar={false} className="sb-tags-scroll">
        <View className="sb-tags-row">
          {groupFamilies.map((fam) => {
            const active = selectedCode === fam.code
            return (
              <View
                key={fam.code}
                className={`sb-family-tag ${active ? 'is-active' : ''}`}
                onClick={() => handleSelectFamily(fam.code)}
              >
                <Text className="sb-family-tag-txt en-ipa">{formatFamilyTag(fam)}</Text>
              </View>
            )
          })}
        </View>
      </ScrollView>

      {/* 词族规则卡（.card，始终展示） */}
      <View className="card sb-rule-card">
        <View className="sb-rule-left">
          <View className="sb-rule-title-row">
            <Text className="sb-rule-code en-ipa">{formatFamilyTag(familyData)}</Text>
            <Text className="sb-rule-ipa en-ipa">{familyData?.ipa}</Text>
          </View>
          <Text className="sb-rule-blurb">
            {isBlend ? '学声母组合 · ' : ''}
            {familyData?.blurb}
          </Text>
        </View>
        <View
          className={`sb-rule-play-btn ${isPlayingRime ? 'is-playing' : ''}`}
          onClick={() => playAudio(rime, rimeWordId, rimeAudioUrl)}
        >
          <Icon
            name={isPlayingRime ? 'pause' : 'volume-2'}
            size="34rpx"
            color={isPlayingRime ? '#D97706' : '#111827'}
          />
        </View>
      </View>

      {/* 五步流程指示条（无锁自由切换：学韵脚/学声母组合 → 拼词 → 听辨 → 跟读 → 复习） */}
      {step !== 'done' && (
        <View className="sb-steps-nav">
          <View className="sb-steps-bars">
            {stepList.map((s, idx) => (
              <View
                key={s.id}
                className={`sb-step-bar-seg ${
                  idx < curStepIdx ? 'is-done' : idx === curStepIdx ? 'is-current' : ''
                }`}
              />
            ))}
          </View>
          <View className="sb-steps-pills">
            {stepList.map((s) => {
              const active = step === s.id
              return (
                <View
                  key={s.id}
                  className={`sb-step-chip ${active ? 'is-active' : ''}`}
                  onClick={() => handleStepSelect(s.id)}
                >
                  <Text className="sb-step-chip-txt">{s.label}</Text>
                </View>
              )
            })}
          </View>
        </View>
      )}

      {/* 第 1 步：学韵脚 / 学声母组合 */}
      {step === 'rime' && (
        <View className="card sb-step1-card">
          <Text className="sb-step1-eyebrow">
            第 1 步 · {isBlend ? '学声母组合' : '学韵脚'}
          </Text>

          <View className="sb-step1-blocks">
            {rimeLetters.map((lt, idx) => {
              const singleUrl = getSingleLetterAudioUrl(lt, familyData?.group)
              return (
                <React.Fragment key={`${lt}-${idx}`}>
                  {idx > 0 && <Text className="sb-step1-plus">+</Text>}
                  <View
                    className={`sb-step1-tile ${idx === 0 ? 'is-first' : 'is-second'}`}
                    onClick={() => singleUrl && playAudio(lt, `fam-single-${lt}`, singleUrl)}
                  >
                    <Text className="sb-step1-tile-txt english-reading">{lt}</Text>
                  </View>
                </React.Fragment>
              )
            })}
            <Text className="sb-step1-plus">=</Text>
            <View
              className="sb-step1-result-tile"
              onClick={() => playAudio(rime, rimeWordId, rimeAudioUrl)}
            >
              <Text className="sb-step1-result-txt english-reading">{rime}</Text>
            </View>
          </View>

          <Text className="sb-step1-hint">
            {isBlend
              ? '先点单字母听清各自发音，再点连读块感受不停顿连读'
              : '点击字母块听单音，再点大圆键听韵脚纯音'}
          </Text>

          <View
            className="sb-step1-big-play"
            onClick={() => playAudio(rime, rimeWordId, rimeAudioUrl)}
          >
            <Icon
              name={isPlayingRime ? 'pause' : 'volume-2'}
              size="44rpx"
              color="#111827"
            />
          </View>

          <View className="btn-secondary" onClick={() => setStep('blend')}>
            <Text>下一步 · 拼词</Text>
          </View>
        </View>
      )}

      {/* 第 2 步：2×2 点读词卡网格 */}
      {step === 'blend' && (
        <View className="sb-blend-wrap">
          <View className="sb-blend-grid">
            {words.map((item) => {
              const isPlaying = playingAudioId === `fam-word-${item.word}`
              const isTapped = blendedWords.includes(item.word)
              const segments = splitWordHighlight(item, familyData)
              return (
                <View
                  key={item.word}
                  className={`sb-word-card ${isPlaying ? 'is-playing' : ''} ${isTapped ? 'is-tapped' : ''}`}
                  onClick={() => handleTapWordCard(item)}
                >
                  <View className="sb-word-card-letters">
                    {segments.map((seg, i) => (
                      <Text
                        key={i}
                        className={`english-reading sb-word-seg ${
                          seg.highlight ? 'is-highlight' : ''
                        }`}
                      >
                        {seg.text}
                      </Text>
                    ))}
                  </View>
                  {item.ipa ? (
                    <Text className="sb-word-card-ipa en-ipa">{item.ipa}</Text>
                  ) : null}
                  {item.zh ? (
                    <Text className="sb-word-card-zh">{item.zh}</Text>
                  ) : null}
                </View>
              )
            })}
          </View>

          <View className="sb-blend-next-row">
            <View className="btn-secondary" onClick={() => setStep('listen')}>
              <Text>下一步 · 听辨</Text>
            </View>
          </View>
        </View>
      )}

      {/* 第 3 步：独立听辨小测视图 */}
      {step === 'listen' && (
        <View className="sb-listen-wrap">
          {renderQuizCard()}
          <View className="btn-secondary" onClick={() => setStep('repeat')}>
            <Text>下一步 · 跟读练习</Text>
          </View>
        </View>
      )}

      {/* 第 4 步：跟读（复用 WaveformCanvas 对比行单字版，不计入 2 族限额） */}
      {step === 'repeat' && (
        <View className="card sb-repeat-card">
          <View className="sb-repeat-head">
            <Text className="sb-repeat-eyebrow">第 4 步 · 跟读</Text>
            <View className="sb-repeat-word-pills">
              {repeatWords.map((rw, idx) => (
                <View
                  key={rw}
                  className={`pill ${repeatIdx === idx ? 'pill-active' : ''}`}
                  onClick={() => {
                    stopAudio && stopAudio()
                    setRepeatIdx(idx)
                    setRepeatState('idle')
                    setRepeatResult(null)
                    setUserAudioPath('')
                  }}
                >
                  <Text>{rw}</Text>
                </View>
              ))}
            </View>
          </View>

          <View className="sb-repeat-word-box">
            <Text className="sb-repeat-word english-reading">{currentRepeatWord}</Text>
            <Text className="sb-repeat-meta en-ipa">
              {[currentRepeatObj?.ipa, currentRepeatObj?.zh].filter(Boolean).join(' · ')}
            </Text>
            <View
              className="btn-secondary sb-repeat-listen-btn"
              onClick={() =>
                playAudio(
                  currentRepeatWord,
                  repeatRefAudioId,
                  getWordAudioUrl(currentRepeatWord)
                )
              }
            >
              <Icon
                name={playingAudioId === repeatRefAudioId ? 'pause' : 'volume-2'}
                size="30rpx"
                color="#111827"
              />
              <Text>听标准词音</Text>
            </View>
          </View>

          <View className="sb-repeat-record-wrap">
            <View
              className={`sb-record-pill ${
                repeatState === 'recording' ? 'is-recording' : ''
              } ${repeatState === 'evaluating' ? 'is-disabled' : ''}`}
              onClick={startRepeatRecord}
            >
              <Icon name="mic" size="34rpx" color="#FFFFFF" />
              <Text className="sb-record-pill-txt">
                {repeatState === 'recording'
                  ? '正在收音'
                  : repeatState === 'evaluating'
                  ? '正在核对发音…'
                  : '开始跟读'}
              </Text>
            </View>
          </View>

          {repeatState === 'recording' && (
            <View className="sb-repeat-live-wave">
              <WaveformCanvas
                idSuffix="fam-repeat-live"
                mode="live"
                size="primary"
                label="正在收音"
                peaks={livePeaks}
                recordingSec={repeatSec}
              />
            </View>
          )}

          {repeatState === 'done' && repeatResult && (
            <View className="sb-repeat-result">
              {!isAudit && repeatResult.mode === 'evaluated' && repeatResult.comparison && (
                <View className="sb-repeat-chips">
                  {repeatResult.comparison.words.map((w, i) => (
                    <WordChip
                      key={`${w.display}-${i}`}
                      word={w.display}
                      matched={w.matched}
                      onClick={() =>
                        playAudio(w.display, `fam-chip-${i}`, getWordAudioUrl(w.display))
                      }
                    />
                  ))}
                </View>
              )}

              <View className="sb-repeat-hint-box">
                <Text className="sb-repeat-hint-title">
                  {repeatPhonemeHint.symbol} 口型提示
                </Text>
                <Text className="sb-repeat-hint-txt">{repeatPhonemeHint.tip}</Text>
              </View>

              {/* 复用 WaveformCanvas 单字对比行：我的录音 160rpx + 原声 120rpx 上下叠放 */}
              {repeatResult.userAudioPath && (
                <WaveformCanvas
                  idSuffix={`fam-rep-user-${currentRepeatWord}`}
                  channel="user"
                  size="primary"
                  label="我的录音"
                  peaks={repeatResult.userPeaks}
                  peaksStatus={repeatResult.userPeaks?.length ? 'ready' : 'unavailable'}
                  isPlaying={playingAudioId === repeatUserAudioId}
                  currentTime={playingAudioId === repeatUserAudioId ? currentTime : 0}
                  durationSec={
                    playingAudioId === repeatUserAudioId && duration > 0
                      ? duration
                      : repeatResult.durationSec
                  }
                  onTogglePlay={() =>
                    playUserAudio(repeatResult.userAudioPath || userAudioPath, repeatUserAudioId)
                  }
                  onSeek={seekAudio}
                />
              )}

              <WaveformCanvas
                idSuffix={`fam-rep-ref-${currentRepeatWord}`}
                channel="ref"
                size="secondary"
                label="原声范读"
                peaks={repeatRefWaveState.peaks}
                peaksStatus={repeatRefWaveState.status}
                isPlaying={playingAudioId === repeatRefAudioId}
                currentTime={playingAudioId === repeatRefAudioId ? currentTime : 0}
                durationSec={playingAudioId === repeatRefAudioId && duration > 0 ? duration : 0}
                onTogglePlay={() =>
                  playAudio(
                    currentRepeatWord,
                    repeatRefAudioId,
                    getWordAudioUrl(currentRepeatWord)
                  )
                }
                onSeek={seekAudio}
              />

              <View className="btn-secondary" onClick={() => setStep('review')}>
                <Text>下一步 · 复习</Text>
              </View>
            </View>
          )}
        </View>
      )}

      {/* 第 5 步：复习（er/ir/ur 做拼写视觉选块；其余族做拼词填块） */}
      {step === 'review' && (
        <View className="card sb-review-card">
          {isErIrUr && currentErIrUrWord ? (
            <View className="sb-erirur-review">
              <Text className="sb-review-eyebrow">
                第 5 步 · 同音拼写视觉选块（{reviewIdx + 1} / {words.length}）
              </Text>
              <Text className="sb-review-sub">
                er / ir / ur 发音同为 /ɜːr/，请凭拼写记忆选出正确字母块
              </Text>

              <View className="sb-erirur-word-frame">
                <Text className="sb-erirur-part english-reading">
                  {currentErIrUrWord.onset}
                </Text>
                <View className={`sb-erirur-blank ${reviewFeedback === 'correct' ? 'is-ok' : ''}`}>
                  <Text className="sb-erirur-blank-txt english-reading">
                    {reviewFeedback === 'correct' ? selectedCode : '__'}
                  </Text>
                </View>
                {currentErIrUrWord.tail && (
                  <Text className="sb-erirur-part english-reading">
                    {currentErIrUrWord.tail}
                  </Text>
                )}
              </View>

              <Text className="sb-erirur-zh">{currentErIrUrWord.zh}</Text>

              <View className="sb-erirur-options">
                {['er', 'ir', 'ur'].map((opt) => {
                  const isPicked = spellingChoice === opt
                  let cls = 'sb-erirur-opt'
                  if (reviewFeedback === 'correct' && opt === selectedCode) cls += ' is-correct'
                  else if (reviewFeedback === 'wrong' && isPicked) cls += ' is-wrong'
                  return (
                    <View
                      key={opt}
                      className={cls}
                      onClick={() => handlePickErIrUr(opt)}
                    >
                      <Text className="sb-erirur-opt-txt english-reading">{opt}</Text>
                    </View>
                  )
                })}
              </View>
            </View>
          ) : currentRound ? (
            <View className="sb-round-review">
              <Text className="sb-review-eyebrow">
                第 5 步 · 复习拼词（{reviewIdx + 1} / {reviewRounds.length}）
              </Text>
              {(() => {
                const roundWordObj = words.find((w) => w.word === currentRound.word) || {}
                const restWord = currentRound.word.slice(currentRound.onset.length)
                const displaySlot =
                  reviewPickedTiles.length > 0
                    ? reviewPickedTiles.join('')
                    : isBlend
                    ? '_ _'
                    : '_'
                return (
                  <>
                    <View className="sb-erirur-word-frame">
                      <View className={`sb-erirur-blank ${reviewFeedback === 'correct' ? 'is-ok' : ''}`}>
                        <Text className="sb-erirur-blank-txt english-reading">
                          {displaySlot}
                        </Text>
                      </View>
                      <Text className="sb-erirur-part english-reading">{restWord}</Text>
                    </View>
                    {roundWordObj.zh && (
                      <Text className="sb-erirur-zh">{roundWordObj.zh}</Text>
                    )}
                    <View className="sb-round-tiles">
                      {currentRound.tiles.map((tile, idx) => (
                        <View
                          key={`${tile}-${idx}`}
                          className={`sb-round-tile ${
                            reviewFeedback === 'wrong' && reviewPickedTiles.includes(tile)
                              ? 'is-wrong'
                              : ''
                          }`}
                          onClick={() => handlePickReviewTile(tile)}
                        >
                          <Text className="sb-round-tile-txt english-reading">{tile}</Text>
                        </View>
                      ))}
                    </View>
                  </>
                )
              })()}
            </View>
          ) : null}
        </View>
      )}

      {/* 结束页（无星级、无进度条） */}
      {step === 'done' && (
        <View className="card sb-family-done">
          <View className="sb-done-icon-circle">
            <Icon name="check-circle" size="40rpx" color="#FFFFFF" />
          </View>
          <Text className="sb-done-title">今天练完了 {words.length} 个词</Text>
          <View className="sb-done-words-row">
            {words.map((w) => (
              <Text key={w.word} className="sb-done-word english-reading">
                {w.word}
              </Text>
            ))}
          </View>
          <View className="sb-done-actions">
            <View className="btn-secondary" onClick={onNavigateApply}>
              <Text>预约 25 分钟交流体验</Text>
            </View>
            <View
              className="sb-btn-text"
              onClick={() => resetProgressForFamily('blend')}
            >
              <Text>回到本族词卡</Text>
            </View>
          </View>
        </View>
      )}

      {/* 底部引导条（spec v4 §3） */}
      <View className="sb-family-bottom-guide">
        <Text className="sb-bottom-guide-txt">
          网页端提供完整五步拼读闭环、3D 口型舌位示范与生词本
        </Text>
        <View
          className="sb-bottom-guide-link"
          onClick={() => setShowWebGuideModal(true)}
        >
          <Text className="sb-bottom-guide-link-txt">去网页版继续 →</Text>
        </View>
      </View>

      <WebGuideModal
        visible={showWebGuideModal}
        onClose={() => setShowWebGuideModal(false)}
      />
    </View>
  )
}
