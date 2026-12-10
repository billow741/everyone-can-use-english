import React, { useState, useEffect } from 'react'
import { View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import StoryTab from '../../components/EnjoyStudyWidget/StoryTab'
import StoryReader from '../../components/EnjoyStudyWidget/StoryReader'
import WebGuideModal from '../../components/WebGuideModal'
import { CustomModal } from '../../components/ui'
import { API_BASE_URL, useAppConfig } from '../../services/configService'
import {
  MAX_DAILY_TRIAL_BOOKS,
  filterOxfordStories,
  readTrialBookIds,
  tryConsumeTrialBook
} from '../../utils/storiesData'
import './index.scss'

const API_OXFORD_CONTENT_URL = `${API_BASE_URL}/api/oxford/content`

export default function StoriesPage() {
  const appConfig = useAppConfig()
  const isAudit = !!appConfig?.auditMode

  const [stories, setStories] = useState([])
  const [readingStory, setReadingStory] = useState(null)
  const [trialUsedCount, setTrialUsedCount] = useState(() => readTrialBookIds(Taro).length)
  const [showTrialLimitModal, setShowTrialLimitModal] = useState(false)
  const [showWebGuideModal, setShowWebGuideModal] = useState(false)

  Taro.useDidShow(() => {
    setTrialUsedCount(readTrialBookIds(Taro).length)
  })

  useEffect(() => {
    Taro.request({
      url: API_OXFORD_CONTENT_URL,
      method: 'GET',
      timeout: 4000
    })
      .then((res) => {
        if (res.statusCode === 200 && res.data?.success && Array.isArray(res.data.stories)) {
          const clean = filterOxfordStories(res.data.stories)
          if (clean.length > 0) {
            setStories(clean)
          }
        }
      })
      .catch(() => {})
  }, [])

  const handleOpenStory = (story) => {
    if (!story) return
    if (!isAudit) {
      const check = tryConsumeTrialBook(story.id, Taro)
      setTrialUsedCount(check.count)
      if (!check.allowed) {
        setShowTrialLimitModal(true)
        return
      }
    }
    setReadingStory(story)
  }

  const navigateApply = () => {
    Taro.switchTab({ url: '/pages/apply/index' })
  }

  return (
    <View className="sb-page sb-stories-page">
      <StoryTab
        stories={stories}
        trialUsedCount={trialUsedCount}
        trialLimit={MAX_DAILY_TRIAL_BOOKS}
        onOpenStory={handleOpenStory}
      />

      {readingStory && (
        <StoryReader
          story={readingStory}
          isAudit={isAudit}
          onClose={() => setReadingStory(null)}
          onNavigateApply={navigateApply}
        />
      )}

      <CustomModal
        visible={showTrialLimitModal}
        status="info"
        title={`今日 ${MAX_DAILY_TRIAL_BOOKS} 本试读已完成`}
        message="今天已完整试读 2 本绘本，明天可继续试读；也可前往网页端浏览全部 344 册分级绘本，或预约 25 分钟交流体验。"
        primaryText="预约 25 分钟交流"
        secondaryText="打开网页版"
        onPrimary={() => {
          setShowTrialLimitModal(false)
          navigateApply()
        }}
        onSecondary={() => {
          setShowTrialLimitModal(false)
          setShowWebGuideModal(true)
        }}
        onClose={() => setShowTrialLimitModal(false)}
      />

      <WebGuideModal
        visible={showWebGuideModal}
        onClose={() => setShowWebGuideModal(false)}
      />
    </View>
  )
}
