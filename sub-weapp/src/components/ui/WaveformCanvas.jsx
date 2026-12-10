import React, { useEffect, useRef, useState, useId } from 'react'
import { View, Text, Canvas } from '@tarojs/components'
import Taro from '@tarojs/taro'
import Icon from '../Icon'
import './WaveformCanvas.scss'

const COLORS = {
  user: { idle: '#bfdbfe', active: '#3b82f6' },
  ref: { idle: '#fbcfe8', active: '#f472b6', baseline: '#fb6f92' },
  live: '#D63C2F'
}

let waveFallbackSeq = 0

export function computeFrameAmp(frameBuffer) {
  if (!frameBuffer) return 0
  try {
    const view = new Int16Array(frameBuffer)
    if (!view.length) return 0
    let sumSq = 0
    for (let i = 0; i < view.length; i++) {
      const norm = view[i] / 32768
      sumSq += norm * norm
    }
    const rms = Math.sqrt(sumSq / view.length)
    return Math.min(1, rms)
  } catch (e) {
    return 0
  }
}

export function resamplePeaks(peaks, barCount) {
  if (!Array.isArray(peaks) || peaks.length === 0 || barCount <= 0) return []
  const out = []
  for (let i = 0; i < barCount; i++) {
    const start = Math.floor((i * peaks.length) / barCount)
    const end = Math.max(start + 1, Math.floor(((i + 1) * peaks.length) / barCount))
    let sum = 0
    let count = 0
    for (let j = start; j < end && j < peaks.length; j++) {
      sum += Number(peaks[j]) || 0
      count += 1
    }
    const avg = count > 0 ? sum / count : 0
    out.push(Math.max(0, Math.min(1, avg)))
  }
  return out
}

function formatMmSs(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/**
 * WaveformCanvas（spec v3 §4）
 * - channel: 'user'（蓝） | 'ref'（粉 + 中线）
 * - mode: 'playback' | 'live'（录音逐帧红波形）
 * - size: 'primary'（160rpx + 120rpx 键） | 'secondary'（120rpx + 64rpx 键）
 * - 绝不编造随机假峰值：peaks 为空时显示浅灰虚线基线 + 居中提示文案
 */
export default function WaveformCanvas({
  idSuffix,
  channel = 'user',
  mode = 'playback',
  size = 'secondary',
  label,
  peaks = [],
  isPlaying = false,
  currentTime = 0,
  durationSec = 0,
  recordingSec = 0,
  peaksStatus = 'ready', // 'ready' | 'loading' | 'unavailable'
  onTogglePlay,
  onSeek
}) {
  const reactId = useId ? useId().replace(/[^a-zA-Z0-9]/g, '') : ''
  const seqRef = useRef(0)
  if (!seqRef.current) {
    waveFallbackSeq += 1
    seqRef.current = waveFallbackSeq
  }
  const canvasId = `sb-wave-${idSuffix || reactId || seqRef.current}`
  const ctxRef = useRef(null)
  const sizeRef = useRef({ width: 0, height: 0, dpr: 2, rpxScale: 0.5 })
  const [canvasReady, setCanvasReady] = useState(false)

  const isPrimary = size === 'primary'
  const isLive = mode === 'live'
  const hasPeaks = Array.isArray(peaks) && peaks.length > 0

  const defaultLabel = isLive
    ? '正在收音'
    : channel === 'user'
    ? '我的录音'
    : '原声范读'

  const effectiveDuration = Math.max(0, Number(durationSec) || 0)
  const progressRatio =
    isPlaying && effectiveDuration > 0
      ? Math.max(0, Math.min(1, Number(currentTime) / effectiveDuration))
      : 0

  const timeText = isLive
    ? `录音中 ${formatMmSs(recordingSec)}`
    : effectiveDuration > 0
    ? `${formatMmSs(isPlaying ? currentTime : 0)} / ${formatMmSs(effectiveDuration)}`
    : '00:00 / 00:00'

  // 初始化 Canvas 2D
  useEffect(() => {
    let mounted = true
    const initCanvas = () => {
      try {
        const sys = Taro.getSystemInfoSync ? Taro.getSystemInfoSync() : { windowWidth: 375, pixelRatio: 2 }
        const dpr = sys.pixelRatio || 2
        const rpxScale = (sys.windowWidth || 375) / 750

        const query = Taro.createSelectorQuery()
        query
          .select(`#${canvasId}`)
          .fields({ node: true, size: true })
          .exec((res) => {
            if (!mounted) return
            const item = res && res[0]
            if (!item || !item.node || !item.width || !item.height) return
            const canvas = item.node
            const ctx = canvas.getContext('2d')
            if (!ctx) return
            canvas.width = Math.round(item.width * dpr)
            canvas.height = Math.round(item.height * dpr)
            ctx.setTransform ? ctx.setTransform(dpr, 0, 0, dpr, 0, 0) : ctx.scale(dpr, dpr)
            ctxRef.current = ctx
            sizeRef.current = {
              width: item.width,
              height: item.height,
              dpr,
              rpxScale
            }
            setCanvasReady(true)
          })
      } catch (e) {}
    }

    const timer = setTimeout(initCanvas, 60)
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [canvasId, size, mode])

  // 绘制波形竖条（6rpx 宽、4rpx 间距、圆角端点、居中对称）
  useEffect(() => {
    const ctx = ctxRef.current
    const { width, height, rpxScale } = sizeRef.current
    if (!ctx || !width || !height) return

    ctx.clearRect(0, 0, width, height)

    const barW = Math.max(2, 6 * rpxScale)
    const gapW = Math.max(1.5, 4 * rpxScale)
    const step = barW + gapW
    const barCount = Math.max(8, Math.floor((width + gapW) / step))
    const midY = height / 2
    const minH = Math.max(2, 6 * rpxScale)
    const maxH = Math.max(minH + 2, height - 8 * rpxScale)

    // 原声通道居中基线（2rpx #fb6f92）
    if (!isLive && channel === 'ref' && hasPeaks) {
      ctx.save()
      ctx.strokeStyle = COLORS.ref.baseline
      ctx.lineWidth = Math.max(1, 2 * rpxScale)
      ctx.beginPath()
      ctx.moveTo(0, midY)
      ctx.lineTo(width, midY)
      ctx.stroke()
      ctx.restore()
    }

    ctx.lineCap = 'round'
    ctx.lineWidth = barW

    if (isLive) {
      // 录音实时波形：每帧一条新竖条（#D63C2F），旧条左移淡出
      const recent = Array.isArray(peaks) ? peaks.slice(-barCount) : []
      const startSlot = Math.max(0, barCount - recent.length)
      for (let i = 0; i < recent.length; i++) {
        const slot = startSlot + i
        const x = slot * step + barW / 2
        const amp = Math.max(0, Math.min(1, Number(recent[i]) || 0))
        const gained = Math.min(1, amp * 3.2)
        const barH = minH + Math.pow(gained, 1.3) * (maxH - minH)
        const half = barH / 2
        const ageFade = 0.35 + 0.65 * ((i + 1) / Math.max(1, recent.length))
        ctx.save()
        ctx.globalAlpha = ageFade
        ctx.strokeStyle = COLORS.live
        ctx.beginPath()
        ctx.moveTo(x, midY - half)
        ctx.lineTo(x, midY + half)
        ctx.stroke()
        ctx.restore()
      }
      return
    }

    if (!hasPeaks) {
      // 无峰值时：浅灰虚线基线，绝不画均匀占位蓝条或生成随机假峰值
      ctx.save()
      ctx.strokeStyle = '#D1D5DB'
      ctx.lineWidth = Math.max(1, 2 * rpxScale)
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([Math.max(4, 8 * rpxScale), Math.max(3, 6 * rpxScale)])
      }
      ctx.beginPath()
      ctx.moveTo(0, midY)
      ctx.lineTo(width, midY)
      ctx.stroke()
      ctx.restore()
      return
    }

    const sampled = resamplePeaks(peaks, barCount)
    let maxSampled = 0
    for (let i = 0; i < sampled.length; i++) {
      if (sampled[i] > maxSampled) maxSampled = sampled[i]
    }
    const palette = channel === 'ref' ? COLORS.ref : COLORS.user
    const activeBars = Math.floor(progressRatio * barCount)

    for (let i = 0; i < barCount; i++) {
      const x = i * step + barW / 2
      const raw = sampled[i] || 0
      const amp = maxSampled > 0 ? raw / maxSampled : 0
      const barH = minH + Math.pow(amp, 1.3) * (maxH - minH)
      const half = barH / 2
      ctx.strokeStyle = i < activeBars ? palette.active : palette.idle
      ctx.beginPath()
      ctx.moveTo(x, midY - half)
      ctx.lineTo(x, midY + half)
      ctx.stroke()
    }
  }, [canvasReady, peaks, progressRatio, channel, isLive, hasPeaks])

  const handleCanvasTap = (e) => {
    if (isLive || !onSeek || effectiveDuration <= 0) return
    const clientX =
      e?.detail?.x ??
      e?.changedTouches?.[0]?.clientX ??
      e?.touches?.[0]?.clientX
    if (typeof clientX !== 'number') return
    try {
      Taro.createSelectorQuery()
        .select(`#${canvasId}`)
        .boundingClientRect((rect) => {
          if (!rect || !rect.width) return
          const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
          onSeek(ratio)
        })
        .exec()
    } catch (err) {}
  }

  const showLoadingCaption =
    !isLive && !hasPeaks && peaksStatus === 'loading'
  const showUnavailableCaption =
    !isLive && !hasPeaks && peaksStatus === 'unavailable'

  return (
    <View className={`sb-waveform-row size-${size} channel-${channel} ${isLive ? 'is-live' : ''}`}>
      {!isLive && (
        <View
          className={`sb-wave-play-btn ${isPrimary ? 'is-primary' : 'is-secondary'}`}
          onClick={onTogglePlay}
        >
          <Icon
            name={isPlaying ? 'pause' : 'play'}
            size={isPrimary ? '44rpx' : '28rpx'}
            color="#111827"
            filled
          />
        </View>
      )}

      <View className="sb-wave-main">
        <View className="sb-wave-header">
          <Text className="sb-wave-label">{label || defaultLabel}</Text>
          <Text className="sb-wave-time tabular-nums">{timeText}</Text>
        </View>

        <View className="sb-wave-canvas-wrap" onClick={handleCanvasTap}>
          <Canvas
            type="2d"
            id={canvasId}
            canvasId={canvasId}
            className="sb-wave-canvas"
          />
          {showLoadingCaption && (
            <View className="sb-wave-loading-overlay">
              <Text className="sb-wave-loading-txt">波形加载中</Text>
            </View>
          )}
          {showUnavailableCaption && (
            <View
              className="sb-wave-unavailable-overlay"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 16rpx',
                pointerEvents: 'none'
              }}
            >
              <Text
                className="sb-wave-unavailable-txt"
                style={{
                  fontSize: '22rpx',
                  color: '#6B7280',
                  backgroundColor: 'rgba(255, 255, 255, 0.88)',
                  padding: '4rpx 12rpx',
                  borderRadius: '8rpx',
                  textAlign: 'center',
                  lineHeight: 1.3
                }}
              >
                音频已录制，可点击播放回听（暂无声纹图）
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  )
}
