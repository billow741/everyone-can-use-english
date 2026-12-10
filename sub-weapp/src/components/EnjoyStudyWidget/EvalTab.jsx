import React, { useState, useEffect, useRef, useMemo } from 'react'
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import Icon from '../Icon'
import { WaveformCanvas, WordChip, computeFrameAmp } from '../ui'
import { recognizeSpeechWord, compareTranscriptWords } from '../../utils/wordSignal'
import { DEFAULT_APP_CONFIG } from '../../services/configService'
import {
  buildClosingGuidanceText,
  getSentenceDemoHint,
  resolveMissedWordPhonemeHint
} from '../../utils/phonemeHints'
import WebGuideModal from '../WebGuideModal'
import { WEB_APP_DISPLAY } from '../../utils/webGuide'
import './EvalTab.scss'

const PILL_LABELS = ['第 1 句', '第 2 句', '第 3 句']

export default function EvalTab({
  isAudit,
  sentence,
  sentences,
  focusSentenceSignal = 0,
  quotaRemaining,
  quotaLimit = 3,
  indicatorBadge = '跟读体验',
  onConsumeQuota,
  onSyncQuotaExhausted,
  playingAudioId,
  currentTime = 0,
  duration = 0,
  playAudio,
  playUserAudio,
  seekAudio,
  stopAudio,
  onNavigateApply
}) {
  const sentenceList = useMemo(() => {
    if (Array.isArray(sentences) && sentences.length > 0) {
      return sentences.slice(0, 3)
    }
    const defaults = DEFAULT_APP_CONFIG.fallback.dailySentences
    const first = sentence?.en ? sentence : defaults[0]
    return [first, defaults[1], defaults[2]]
  }, [sentences, sentence])

  const [selectedIdx, setSelectedIdx] = useState(0)
  const [recordingState, setRecordingState] = useState('idle') // 'idle' | 'recording' | 'evaluating' | 'done'
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [livePeaks, setLivePeaks] = useState([])
  const [result, setResult] = useState(null)
  const [expandedMissedKey, setExpandedMissedKey] = useState('')
  const [showWebGuideModal, setShowWebGuideModal] = useState(false)

  const activeSentence = sentenceList[selectedIdx] || sentenceList[0]
  const sentenceDemoHint = useMemo(
    () => getSentenceDemoHint(activeSentence?.en),
    [activeSentence?.en]
  )

  const timerRef = useRef(null)
  const recorderRef = useRef(null)
  const stopHandlerRef = useRef(null)
  const frameHandlerRef = useRef(null)
  const startTsRef = useRef(0)
  const sentenceRef = useRef(activeSentence)
  const livePeaksRef = useRef([])

  useEffect(() => {
    sentenceRef.current = activeSentence
  }, [activeSentence])

  useEffect(() => {
    if (focusSentenceSignal > 0) {
      setSelectedIdx(0)
      setRecordingState('idle')
      setResult(null)
      setExpandedMissedKey('')
      setLivePeaks([])
      livePeaksRef.current = []
    }
  }, [focusSentenceSignal])

  useEffect(() => {
    setRecordingState('idle')
    setResult(null)
    setExpandedMissedKey('')
    setLivePeaks([])
    livePeaksRef.current = []
  }, [activeSentence?.en, selectedIdx])

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (recorderRef.current) {
        try {
          if (typeof recorderRef.current.offStop === 'function') {
            stopHandlerRef.current
              ? recorderRef.current.offStop(stopHandlerRef.current)
              : recorderRef.current.offStop()
          }
          if (typeof recorderRef.current.offFrameRecorded === 'function') {
            frameHandlerRef.current
              ? recorderRef.current.offFrameRecorded(frameHandlerRef.current)
              : recorderRef.current.offFrameRecorded()
          }
          recorderRef.current.stop()
        } catch (e) {}
      }
    }
  }, [])

  const finishRecording = async (res) => {
    const elapsedMs = Date.now() - startTsRef.current
    const actualSec = Math.max(1, Math.round(elapsedMs / 1000))
    const tempPath = res?.tempFilePath || ''
    const currentEn = sentenceRef.current?.en || ''
    const capturedPeaks = [...livePeaksRef.current]

    if (elapsedMs < 1000) {
      setRecordingState('idle')
      setLivePeaks([])
      livePeaksRef.current = []
      Taro.showToast({
        title: '录音时间过短，请靠近麦克风读完整句',
        icon: 'none'
      })
      return
    }

    if (isAudit) {
      setRecordingState('done')
      setExpandedMissedKey('demo-0')
      setResult({
        mode: 'audit',
        durationSec: actualSec,
        userAudioPath: tempPath,
        userPeaks: capturedPeaks,
        sentenceEn: currentEn
      })
      return
    }

    setRecordingState('evaluating')
    const stt = await recognizeSpeechWord(tempPath)

    if (!stt.ok) {
      if (stt.reason === 'quota_exceeded') {
        onSyncQuotaExhausted && onSyncQuotaExhausted()
      }
      setRecordingState('done')
      setExpandedMissedKey('demo-0')
      setResult({
        mode: stt.reason === 'quota_exceeded' ? 'quota_exceeded' : 'fallback',
        durationSec: actualSec,
        userAudioPath: tempPath,
        userPeaks: capturedPeaks,
        sentenceEn: currentEn
      })
      return
    }

    const comparison = compareTranscriptWords(currentEn, stt.alternatives)
    const resolvedPeaks = stt.serverPeaks?.length > 0 ? stt.serverPeaks : capturedPeaks
    onConsumeQuota && onConsumeQuota()

    if (!comparison) {
      setRecordingState('done')
      setExpandedMissedKey('demo-0')
      setResult({
        mode: 'fallback',
        durationSec: actualSec,
        userAudioPath: tempPath,
        userPeaks: resolvedPeaks,
        sentenceEn: currentEn
      })
      return
    }

    setRecordingState('done')
    setExpandedMissedKey(
      comparison.missedWords.length > 0 ? `${comparison.missedWords[0].norm}-0` : ''
    )
    setResult({
      mode: 'evaluated',
      durationSec: actualSec,
      userAudioPath: tempPath,
      userPeaks: resolvedPeaks,
      sentenceEn: currentEn,
      comparison
    })
  }

  const handleStopRecord = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (recorderRef.current) {
      try {
        recorderRef.current.stop()
      } catch (e) {
        setRecordingState('idle')
      }
    } else {
      setRecordingState('idle')
    }
  }

  const handleStartRecord = () => {
    stopAudio && stopAudio()

    if (!isAudit && quotaRemaining <= 0) {
      return
    }
    if (recordingState === 'recording') {
      handleStopRecord()
      return
    }
    if (recordingState === 'evaluating') return

    setResult(null)
    setRecordSeconds(0)
    setExpandedMissedKey('')
    setLivePeaks([])
    livePeaksRef.current = []

    const beginRecord = () => {
      try {
        const rm = Taro.getRecorderManager()
        // 每次录音前先解绑旧回调再重绑，防止全局单例 RecorderManager 重复触发或回调丢失
        if (typeof rm.offStop === 'function') {
          try {
            stopHandlerRef.current ? rm.offStop(stopHandlerRef.current) : rm.offStop()
          } catch (e) {}
        }
        if (typeof rm.offFrameRecorded === 'function') {
          try {
            frameHandlerRef.current
              ? rm.offFrameRecorded(frameHandlerRef.current)
              : rm.offFrameRecorded()
          } catch (e) {}
        }
        const handleStop = (res) => {
          finishRecording(res)
        }
        stopHandlerRef.current = handleStop
        rm.onStop(handleStop)
        if (rm.onFrameRecorded) {
          const handleFrameRecorded = (frameRes) => {
            const amp = computeFrameAmp(frameRes?.frameBuffer)
            const next = [...livePeaksRef.current, amp]
            livePeaksRef.current = next
            setLivePeaks(next)
          }
          frameHandlerRef.current = handleFrameRecorded
          rm.onFrameRecorded(handleFrameRecorded)
        }
        rm.onError(() => {
          if (timerRef.current) clearInterval(timerRef.current)
          setRecordingState('idle')
          Taro.showToast({ title: '未能启动录音，请检查麦克风权限', icon: 'none' })
        })
        recorderRef.current = rm
        startTsRef.current = Date.now()
        setRecordingState('recording')

        let sec = 0
        timerRef.current = setInterval(() => {
          sec += 1
          setRecordSeconds(sec)
          if (sec >= 10) {
            handleStopRecord()
          }
        }, 1000)

        rm.start({
          duration: 10000,
          sampleRate: 16000,
          numberOfChannels: 1,
          encodeBitRate: 48000,
          format: 'mp3',
          frameSize: 1
        })
      } catch (e) {
        setRecordingState('idle')
        Taro.showToast({ title: '当前环境暂不支持录音', icon: 'none' })
      }
    }

    if (Taro.authorize) {
      Taro.authorize({
        scope: 'scope.record',
        success: beginRecord,
        fail: () => {
          Taro.showToast({ title: '需要麦克风权限才能跟读体验', icon: 'none' })
        }
      })
    } else {
      beginRecord()
    }
  }

  const handleSelectSentence = (idx) => {
    if (idx === selectedIdx) return
    if (recordingState === 'recording' || recordingState === 'evaluating') return
    stopAudio && stopAudio()
    setSelectedIdx(idx)
  }

  const refPreviewAudioId = `eval-ref-preview-${selectedIdx}`
  const isPlayingPreview = playingAudioId === refPreviewAudioId

  const evaluatedMissedHints = useMemo(() => {
    if (result?.mode !== 'evaluated' || !result?.comparison?.missedWords?.length) {
      return []
    }
    return result.comparison.missedWords.map((mw, idx) => ({
      ...resolveMissedWordPhonemeHint(mw.display, mw.heardLike),
      key: `${mw.norm}-${idx}`
    }))
  }, [result])

  const resultDemoHint = useMemo(
    () => getSentenceDemoHint(result?.sentenceEn || activeSentence?.en),
    [result?.sentenceEn, activeSentence?.en]
  )

  const closingGuidanceText = useMemo(
    () => buildClosingGuidanceText(evaluatedMissedHints, resultDemoHint),
    [evaluatedMissedHints, resultDemoHint]
  )

  // 解析当前展开的 B2 错词（正式评测优先选中的红词，审核/降级用示范音素词）
  const activeExpandedHint = useMemo(() => {
    if (!result) return null
    if (evaluatedMissedHints.length > 0) {
      return (
        evaluatedMissedHints.find((h) => h.key === expandedMissedKey) ||
        (expandedMissedKey ? evaluatedMissedHints[0] : null)
      )
    }
    if (result.mode === 'audit' || result.mode === 'fallback' || result.mode === 'quota_exceeded') {
      return expandedMissedKey === 'collapsed' ? null : resultDemoHint
    }
    return null
  }, [result, evaluatedMissedHints, expandedMissedKey, resultDemoHint])

  const isExhausted = !isAudit && quotaRemaining <= 0
  const quotaText = isAudit
    ? '跟读体验'
    : isExhausted
    ? '今日体验次数已用完'
    : `今日剩余 ${quotaRemaining}/${quotaLimit} 次`

  const userMainAudioId = 'eval-user-main'
  const b2RefAudioId = activeExpandedHint ? `eval-b2-ref-${activeExpandedHint.word}` : 'eval-b2-ref'
  const isPlayingB2Ref = playingAudioId === b2RefAudioId

  return (
    <View className="sb-eval-tab">
      {/* 句库切换行：左 3 句胶囊，右配额计数（spec v3 §3.1） */}
      <View className="sb-eval-top-row">
        <View className="sb-eval-pills">
          {sentenceList.map((item, idx) => {
            const active = idx === selectedIdx
            return (
              <View
                key={item.id || idx}
                className={`pill ${active ? 'pill-active' : ''}`}
                onClick={() => handleSelectSentence(idx)}
              >
                <Text>{PILL_LABELS[idx] || `第 ${idx + 1} 句`}</Text>
              </View>
            )
          })}
        </View>

        <Text className={`sb-eval-quota-txt tabular-nums ${isExhausted ? 'is-exhausted' : ''}`}>
          {quotaText}
        </Text>
      </View>

      {/* 主朗读卡片（.card） */}
      <View className="card sb-eval-main-card">
        <Text className="sb-eval-eyebrow">{indicatorBadge}</Text>
        <Text className="sb-eval-en english-reading">{activeSentence?.en}</Text>
        {activeSentence?.zh && <Text className="sb-eval-zh">{activeSentence.zh}</Text>}

        {/* 听原声示范次级按钮（80rpx、圆角 20rpx） */}
        <View
          className={`btn-secondary sb-eval-listen-btn ${isPlayingPreview ? 'is-playing' : ''}`}
          onClick={() =>
            playAudio(activeSentence?.en, refPreviewAudioId, activeSentence?.audioUrl)
          }
        >
          <Icon
            name={isPlayingPreview ? 'pause' : 'volume-2'}
            size="32rpx"
            color={isPlayingPreview ? '#D97706' : '#111827'}
          />
          <Text>{isPlayingPreview ? '正在播放原声…' : '听原声示范'}</Text>
        </View>

        {/* 录音主按钮（96rpx 胶囊三态 + 录音态外圈浅琥珀扩散呼吸动画） */}
        <View className="sb-eval-record-wrap">
          <View
            className={`sb-record-pill ${
              recordingState === 'recording' ? 'is-recording' : ''
            } ${recordingState === 'evaluating' || isExhausted ? 'is-disabled' : ''}`}
            onClick={handleStartRecord}
          >
            <Icon name="mic" size="36rpx" color="#FFFFFF" />
            <Text className="sb-record-pill-txt">
              {recordingState === 'recording'
                ? '正在收音'
                : recordingState === 'evaluating'
                ? '正在核对发音…'
                : '开始跟读录音'}
            </Text>
          </View>
        </View>

        {/* 录音态实时波形 Canvas（160rpx 红单色逐帧右进，spec v3 §4） */}
        {recordingState === 'recording' && (
          <View className="sb-eval-live-wave">
            <WaveformCanvas
              idSuffix="eval-live"
              mode="live"
              size="primary"
              label="正在收音"
              peaks={livePeaks}
              recordingSec={recordSeconds}
            />
          </View>
        )}

        {/* 超限态：录音键下方原地温和引导卡（不弹 Toast 了事） */}
        {isExhausted && recordingState === 'idle' && (
          <View className="sb-eval-exhausted-card">
            <Text className="sb-eval-exhausted-txt">
              今日 3 次体验已完成，网页端可不限次练习并查看完整发音报告
            </Text>
            <View style={{ display: 'flex', alignItems: 'center', gap: '8rpx' }}>
              <Text style={{ fontSize: '22rpx', color: '#6B7280' }}>网页版网址：</Text>
              <Text selectable style={{ fontSize: '22rpx', color: '#4B5563' }}>
                {WEB_APP_DISPLAY}
              </Text>
            </View>
            <View
              className="sb-btn-text sb-eval-exhausted-link"
              onClick={() => setShowWebGuideModal(true)}
            >
              <Text>打开网页版</Text>
            </View>
          </View>
        )}
      </View>

      {/* 结果态：我的录音定格波形 + 内联诊断收口卡（spec v3 §3.1 & §4） */}
      {recordingState === 'done' && result && (
        <View className="card sb-eval-result-card">
          {/* 录音停后定格为「我的录音」真波形（160rpx 主角行） */}
          {result.userAudioPath && (
            <View className="sb-eval-user-wave-wrap">
              <WaveformCanvas
                idSuffix="eval-user-frozen"
                channel="user"
                size="primary"
                label="我的录音"
                peaks={result.userPeaks}
                peaksStatus={result.userPeaks?.length ? 'ready' : 'unavailable'}
                isPlaying={playingAudioId === userMainAudioId}
                currentTime={playingAudioId === userMainAudioId ? currentTime : 0}
                durationSec={
                  playingAudioId === userMainAudioId && duration > 0
                    ? duration
                    : result.durationSec
                }
                onTogglePlay={() => playUserAudio(result.userAudioPath, userMainAudioId)}
                onSeek={seekAudio}
              />
            </View>
          )}

          {/* 事实统计顶栏 */}
          <View className="sb-result-fact-bar">
            <View className="sb-result-fact-left">
              <Icon name="check-circle" size="32rpx" color="#059669" />
              <Text className="sb-result-fact-txt tabular-nums">
                {!isAudit && result.mode === 'evaluated' && result.comparison
                  ? `本次读对 ${result.comparison.matchedCount}/${result.comparison.totalRefWords} 个词`
                  : '已完成跟读录音与要点示范'}
              </Text>
            </View>
            {result.userAudioPath && (
              <View
                className="sb-listen-mine-btn"
                onClick={() => playUserAudio(result.userAudioPath, userMainAudioId)}
              >
                <Icon name="headphones" size="28rpx" color="#111827" />
                <Text className="sb-listen-mine-txt">听我的录音</Text>
              </View>
            )}
          </View>

          {result.mode === 'fallback' && (
            <Text className="sb-result-subnote">
              网络不稳，本次反馈暂未返回，录音已保存，可听回放与要点示范
            </Text>
          )}

          {/* 逐词结果流（仅正式评测态显示红绿词芯片；审核/降级展示示范要点卡） */}
          {!isAudit && result.mode === 'evaluated' && result.comparison && (
            <View className="sb-word-stream-sec">
              <View className="sb-word-chips-wrap">
                {result.comparison.words.map((w, idx) => {
                  const missedIdx = result.comparison.missedWords.findIndex(
                    (mw) => mw.norm === w.norm && mw.display === w.display
                  )
                  const targetKey = missedIdx >= 0 ? `${w.norm}-${missedIdx}` : ''
                  const isSelected = !w.matched && targetKey && expandedMissedKey === targetKey
                  return (
                    <WordChip
                      key={`${w.display}-${idx}`}
                      word={w.display}
                      matched={w.matched}
                      selected={isSelected}
                      onClick={() => {
                        if (!w.matched && targetKey) {
                          setExpandedMissedKey((prev) => (prev === targetKey ? '' : targetKey))
                        } else {
                          playAudio(w.display, `eval-word-${idx}`)
                        }
                      }}
                    />
                  )
                })}
              </View>
              {evaluatedMissedHints.length > 0 && (
                <Text className="sb-word-stream-guide">
                  点击标红单词，查看口型提示并对比发音
                </Text>
              )}
            </View>
          )}

          {/* B2 错词展开卡：词 + 音标 + 口型提示 + 播放原声按钮 */}
          {activeExpandedHint && (
            <View className="sb-b2-expand-card">
              <View className="sb-b2-head">
                <Text className="sb-b2-word english-reading">{activeExpandedHint.word}</Text>
                <Text className="sb-b2-ipa en-ipa">{activeExpandedHint.symbol}</Text>
              </View>
              <Text className="sb-b2-tip">{activeExpandedHint.tip}</Text>

              <View
                className={`btn-secondary sb-b2-play-btn ${isPlayingB2Ref ? 'is-playing' : ''}`}
                style={
                  isPlayingB2Ref
                    ? { borderColor: '#FDE68A', backgroundColor: '#FFFBEB', color: '#D97706' }
                    : undefined
                }
                onClick={() => playAudio(activeExpandedHint.word, b2RefAudioId)}
              >
                <Icon
                  name={isPlayingB2Ref ? 'pause' : 'volume-2'}
                  size="30rpx"
                  color={isPlayingB2Ref ? '#D97706' : '#111827'}
                />
                <Text>{isPlayingB2Ref ? '正在播放…' : '播放原声'}</Text>
              </View>
            </View>
          )}

          {/* 底部温和收口区（spec v3 §3.1） */}
          <View className="sb-eval-closing-area">
            <Text className="sb-closing-hook">{closingGuidanceText}</Text>

            <View style={{ display: 'flex', alignItems: 'center', gap: '8rpx' }}>
              <Text style={{ fontSize: '22rpx', color: '#6B7280' }}>网页版网址：</Text>
              <Text selectable style={{ fontSize: '22rpx', color: '#4B5563' }}>
                {WEB_APP_DISPLAY}
              </Text>
            </View>

            <View
              className="btn-primary sb-closing-copy-btn"
              onClick={() => setShowWebGuideModal(true)}
            >
              <Text>打开网页版</Text>
            </View>

            <View className="sb-closing-apply-link" onClick={onNavigateApply}>
              <Text className="sb-closing-apply-txt">预约 25 分钟交流体验 →</Text>
            </View>
          </View>
        </View>
      )}

      <WebGuideModal
        visible={showWebGuideModal}
        onClose={() => setShowWebGuideModal(false)}
      />
    </View>
  )
}
