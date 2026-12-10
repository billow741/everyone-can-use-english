import React from 'react'
import { View, Text } from '@tarojs/components'
import Icon from '../Icon'
import WaveformCanvas, { computeFrameAmp, resamplePeaks } from './WaveformCanvas'
import './index.scss'

export { WaveformCanvas, computeFrameAmp, resamplePeaks }

export function QuotaBar({ remaining = 3, max = 3, text }) {
  const safeMax = Math.max(1, Number(max) || 3)
  const safeRem = Math.max(0, Math.min(safeMax, Number(remaining) || 0))
  const pct = Math.round((safeRem / safeMax) * 100)
  const exhausted = safeRem <= 0
  const label = text || `今日剩余 ${safeRem}/${safeMax} 次`

  return (
    <View className="sb-quota-bar">
      <View className="sb-quota-track">
        <View className="sb-quota-fill" style={{ width: `${pct}%` }} />
      </View>
      <Text className={`sb-quota-text tabular-nums ${exhausted ? 'is-exhausted' : ''}`}>
        {label}
      </Text>
    </View>
  )
}

const formatSeconds = (sec) => {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  const mins = Math.floor(s / 60)
  const rem = s % 60
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export function AudioRow({
  channel = 'user',
  label,
  durationSec = 0,
  isPlaying = false,
  onToggle
}) {
  const defaultLabel = channel === 'user' ? '我的录音' : '原声范读'
  const progressPct = isPlaying ? 72 : 0

  return (
    <View className={`sb-audio-row channel-${channel}`} onClick={onToggle}>
      <View className="sb-audio-touch-wrap">
        <View className="sb-audio-play-circle">
          <Icon
            name={isPlaying ? 'pause' : 'play'}
            size="28rpx"
            color="#111827"
            filled
          />
        </View>
      </View>

      <View className="sb-audio-body">
        <View className="sb-audio-meta">
          <Text className="sb-audio-label">{label || defaultLabel}</Text>
          {durationSec > 0 && (
            <Text className="sb-audio-duration tabular-nums">
              {formatSeconds(durationSec)}
            </Text>
          )}
        </View>
        <View className="sb-audio-wave-track">
          <View
            className={`sb-audio-wave-progress ${isPlaying ? 'is-playing' : ''}`}
            style={{ width: `${progressPct}%` }}
          />
          {channel === 'ref' && <View className="sb-audio-ref-midline" />}
        </View>
      </View>
    </View>
  )
}

export function WordChip({ word, matched = true, selected = false, onClick }) {
  return (
    <View
      className={`sb-word-chip ${matched ? 'is-matched' : 'is-missed'} ${selected ? 'is-selected' : ''}`}
      onClick={onClick}
    >
      <Text className="sb-word-chip-text english-reading">{word}</Text>
    </View>
  )
}

export function EmptyState({ icon = 'book-open', message = '暂无内容' }) {
  return (
    <View className="sb-empty-state">
      <Icon name={icon} size="64rpx" color="#6B7280" strokeWidth={1.5} />
      <Text className="sb-empty-text">{message}</Text>
    </View>
  )
}

export function CustomModal({
  visible,
  status = 'success',
  title,
  message,
  primaryText = '我知道了',
  secondaryText,
  onPrimary,
  onSecondary,
  onClose,
  children
}) {
  if (!visible) return null

  const iconName =
    status === 'error' ? 'x' : status === 'info' ? 'alert-circle' : 'check'

  return (
    <View className="sb-modal-mask" onClick={onClose} catchMove>
      <View className="sb-modal-card" onClick={(e) => e.stopPropagation()}>
        <View className={`sb-modal-status-circle is-${status}`}>
          <Icon name={iconName} size="36rpx" color="#FFFFFF" strokeWidth={2} />
        </View>

        {title && <Text className="sb-modal-title">{title}</Text>}
        {message && <Text className="sb-modal-message">{message}</Text>}
        {children}

        <View className="sb-modal-actions">
          {primaryText && (
            <View className="btn-primary" onClick={onPrimary || onClose}>
              <Text>{primaryText}</Text>
            </View>
          )}
          {secondaryText && (
            <View className="btn-secondary" onClick={onSecondary || onClose}>
              <Text>{secondaryText}</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  )
}
