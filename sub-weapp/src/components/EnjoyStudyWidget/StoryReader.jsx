import React, { useState, useEffect } from 'react'
import { View, Text, Image, ScrollView } from '@tarojs/components'
import Icon from '../Icon'
import WebGuideModal from '../WebGuideModal'
import { useAudioPlayer } from '../../utils/audioPlayer'
import './StoryReader.scss'

function formatMmSs(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/**
 * 绘本单页纯听弹层
 * - 顶部：书名 + 页码（第 1 / N 页）+ 关闭按钮
 * - 内容：绘本插画（如有）+ 本页原声播放与时间/进度条
 * - 底部：上一页 / 下一页翻页键
 */
export default function StoryReader({
  story,
  isAudit = false,
  onClose,
  onNavigateApply
}) {
  const [pageIdx, setPageIdx] = useState(0)
  const [showWebGuideModal, setShowWebGuideModal] = useState(false)

  const {
    playingAudioId,
    currentTime,
    duration,
    playAudio,
    stopAudio
  } = useAudioPlayer(isAudit)

  const pages = Array.isArray(story?.pages) && story.pages.length > 0 ? story.pages : []
  const isFinished = pageIdx >= pages.length
  const curPage = pages[pageIdx] || pages[0]
  const curSentenceEn = curPage?.sentenceEn || story?.sentenceEn || ''

  useEffect(() => {
    setPageIdx(0)
    setShowWebGuideModal(false)
  }, [story?.id])

  if (!story) return null

  const handleClose = () => {
    stopAudio && stopAudio()
    setShowWebGuideModal(false)
    onClose && onClose()
  }

  const handlePrev = () => {
    stopAudio && stopAudio()
    if (pageIdx > 0) setPageIdx((p) => p - 1)
  }

  const handleNext = () => {
    stopAudio && stopAudio()
    if (pageIdx < pages.length) setPageIdx((p) => p + 1)
  }

  const pageAudioId = `story-page-${story.id}-${pageIdx}`
  const isPlayingPage = playingAudioId === pageAudioId
  const pageAudioUrl = curPage?.ttsAudioUrl || ''

  const handlePlayPage = () => {
    playAudio(curSentenceEn, pageAudioId, pageAudioUrl)
  }

  const effectiveDuration = isPlayingPage && duration > 0 ? duration : 0
  const displayTime = isPlayingPage ? currentTime : 0
  const progressPct =
    effectiveDuration > 0
      ? Math.max(0, Math.min(100, (displayTime / effectiveDuration) * 100))
      : 0
  const timeText =
    effectiveDuration > 0
      ? `${formatMmSs(displayTime)} / ${formatMmSs(effectiveDuration)}`
      : '00:00 / 00:00'

  return (
    <View className="sb-story-reader" catchMove>
      {/* 顶部：书名 + 页码（第 1 / N 页）+ 关闭按钮 */}
      <View className="sb-reader-topbar">
        <View className="sb-reader-title-wrap">
          <Text className="sb-reader-book-title">{story.title}</Text>
          <Text className="sb-reader-counter tabular-nums">
            {isFinished ? '试读结束' : `第 ${pageIdx + 1} / ${pages.length} 页`}
          </Text>
        </View>
        <View className="sb-reader-close-btn" onClick={handleClose}>
          <Icon name="x" size="34rpx" color="#111827" />
        </View>
      </View>

      {!isFinished && curPage ? (
        <>
          {/* scroll-view 滚动区：包裹图片框与音频卡，小屏可自由滑动 */}
          <ScrollView scrollY className="sb-reader-scroll">
            <View className="sb-reader-scroll-inner">
              {curPage.image ? (
                <View className="sb-reader-image-frame">
                  <Image src={curPage.image} mode="widthFix" className="sb-reader-image" />
                </View>
              ) : null}

              {/* 本页原声：播放键 + 时间/进度 */}
              <View className="card sb-reader-audio-card">
                <View className="sb-reader-audio-play" onClick={handlePlayPage}>
                  <Icon
                    name={isPlayingPage ? 'pause' : 'play'}
                    size="28rpx"
                    color="#111827"
                    filled
                  />
                </View>

                <View className="sb-reader-audio-main">
                  <View className="sb-reader-audio-meta">
                    <Text className="sb-reader-audio-label">本页原声</Text>
                    <Text className="sb-reader-audio-time tabular-nums">{timeText}</Text>
                  </View>
                  <View className="sb-reader-progress-track">
                    <View
                      className="sb-reader-progress-fill"
                      style={{ width: `${progressPct}%` }}
                    />
                  </View>
                </View>
              </View>
            </View>
          </ScrollView>

          {/* 底部操作条：左右翻页键（钉在底部常驻，在滚动区之外） */}
          <View className="sb-reader-bottom-bar">
            <View className="sb-reader-nav-row">
              <View
                className={`btn-secondary sb-reader-nav-btn ${pageIdx === 0 ? 'is-disabled' : ''}`}
                onClick={handlePrev}
              >
                <Text>上一页</Text>
              </View>
              <View className="btn-secondary sb-reader-nav-btn" onClick={handleNext}>
                <Text>{pageIdx === pages.length - 1 ? '完成试读' : '下一页'}</Text>
              </View>
            </View>
          </View>
        </>
      ) : (
        /* 末页温和提示（v3 §3.3） */
        <View className="card sb-reader-finish">
          <View className="sb-finish-icon-circle">
            <Icon name="check-circle" size="40rpx" color="#FFFFFF" />
          </View>
          <Text className="sb-finish-title">
            本册试读结束，网页端提供全部 344 册分级绘本
          </Text>
          <View className="sb-finish-actions">
            <View
              className="btn-primary"
              onClick={() => setShowWebGuideModal(true)}
            >
              <Text>去网页版继续</Text>
            </View>
            <View className="btn-secondary" onClick={handleClose}>
              <Text>返回书单</Text>
            </View>
            {onNavigateApply && (
              <View
                className="sb-finish-apply-link"
                onClick={() => {
                  handleClose()
                  onNavigateApply()
                }}
              >
                <Text className="sb-finish-apply-txt">预约 25 分钟交流体验 →</Text>
              </View>
            )}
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
