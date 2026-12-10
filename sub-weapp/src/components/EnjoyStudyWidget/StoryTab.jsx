import React, { useState, useMemo } from 'react'
import { View, Text, ScrollView } from '@tarojs/components'
import { EmptyState } from '../ui'
import {
  MAX_DAILY_TRIAL_BOOKS,
  formatStoryLevelLabel,
  resolveStorySeries,
  resolveStoryTheme
} from '../../utils/storiesData'
import './StoryTab.scss'

// 4 种低饱和度纸感色板（spec v3 §3.3）
const COVER_PALETTES = [
  { bg: '#F5EFE6', fg: '#5C4B3B' }, // 暖砂
  { bg: '#EEF2F6', fg: '#334155' }, // 雾蓝
  { bg: '#ECF3EE', fg: '#2F4F3E' }, // 鼠尾草
  { bg: '#F6EFEA', fg: '#6B4232' }  // 淡陶
]

export default function StoryTab({
  stories = [],
  trialUsedCount = 0,
  trialLimit = MAX_DAILY_TRIAL_BOOKS,
  onOpenStory
}) {
  const [seriesFilter, setSeriesFilter] = useState('all')

  const hasFamily = useMemo(
    () => stories.some((s) => resolveStorySeries(s) === 'family'),
    [stories]
  )
  const hasSchool = useMemo(
    () => stories.some((s) => resolveStorySeries(s) === 'school'),
    [stories]
  )

  const filterTabs = useMemo(() => {
    const tabs = [{ id: 'all', label: '全部' }]
    if (hasFamily) tabs.push({ id: 'family', label: '家庭版' })
    if (hasSchool) tabs.push({ id: 'school', label: '学校版' })
    return tabs
  }, [hasFamily, hasSchool])

  const visibleStories = useMemo(() => {
    if (seriesFilter === 'all') return stories
    return stories.filter((s) => resolveStorySeries(s) === seriesFilter)
  }, [stories, seriesFilter])

  if (!Array.isArray(stories) || stories.length === 0) {
    return (
      <View className="sb-story-tab">
        <EmptyState icon="book-open" message="绘本加载中，请稍候" />
      </View>
    )
  }

  return (
    <View className="sb-story-tab">
      {/* 配额行（v3 §3.3：左 eyebrow「每日完整试读 2 本」，右「今日已用 n / 2」） */}
      <View className="sb-story-quota-row">
        <Text className="sb-story-quota-eyebrow">每日完整试读 {trialLimit} 本</Text>
        <Text className="sb-story-quota-num tabular-nums">
          今日已用 {Math.min(trialUsedCount, trialLimit)} / {trialLimit}
        </Text>
      </View>

      {/* 分级筛选行：全部 / 家庭版 / 学校版（空档不渲染） */}
      <ScrollView scrollX showScrollbar={false} className="sb-story-filter-scroll">
        <View className="sb-story-filter-row">
          {filterTabs.map((tab) => {
            const active = seriesFilter === tab.id
            return (
              <View
                key={tab.id}
                className={`pill ${active ? 'pill-active' : ''}`}
                onClick={() => setSeriesFilter(tab.id)}
              >
                <Text>{tab.label}</Text>
              </View>
            )
          })}
        </View>
      </ScrollView>

      {/* 双列书架（1fr 1fr, gap 24rpx, 4:3 纯色编辑风文字封面） */}
      <View className="sb-story-grid">
        {visibleStories.map((story, idx) => {
          const palette = COVER_PALETTES[idx % COVER_PALETTES.length]
          const levelLabel = formatStoryLevelLabel(story)
          const themeTag = resolveStoryTheme(story)
          const subtitle = story.subtitleZh || ''

          return (
            <View
              key={story.id}
              className="sb-book-card"
              onClick={() => onOpenStory && onOpenStory(story)}
            >
              <View
                className="sb-book-cover"
                style={{ backgroundColor: palette.bg }}
              >
                <Text className="sb-book-level-badge" style={{ color: palette.fg }}>
                  {levelLabel}
                </Text>

                <Text
                  className="sb-book-cover-title english-reading"
                  style={{ color: palette.fg }}
                >
                  {story.title}
                </Text>

                <View
                  className="sb-book-cover-rule"
                  style={{ backgroundColor: palette.fg }}
                />
              </View>

              <View className="sb-book-info">
                {subtitle ? (
                  <Text className="sb-book-subtitle">{subtitle}</Text>
                ) : null}
                <Text className="sb-book-theme">{themeTag}</Text>
              </View>
            </View>
          )
        })}
      </View>
    </View>
  )
}
