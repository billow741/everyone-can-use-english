import React, { useState, useEffect, useMemo } from 'react'
import { View, Image } from '@tarojs/components'
import Taro from '@tarojs/taro'
import sunnyLogoImg from '../../assets/sunblogo-horizontal.png'
import EvalTab from '../../components/EnjoyStudyWidget/EvalTab'
import {
  API_BASE_URL,
  useAppConfig
} from '../../services/configService'
import {
  fetchThreeDailySentences,
  resolveDailySentences
} from '../../utils/dailySentences'
import {
  readEvalQuotaRemaining,
  consumeEvalQuota,
  markEvalQuotaExhausted
} from '../../utils/evalQuota'
import { useAudioPlayer } from '../../utils/audioPlayer'
import './index.scss'

const API_WECHAT_CONFIRM_URL = `${API_BASE_URL}/api/auth/wechat/confirm`

export default function EvalPage() {
  const appConfig = useAppConfig()
  const isAudit = !!appConfig?.auditMode
  const quotaLimit = appConfig?.quotaConfig?.maxDailyQuota || 3

  const [apiDailySentences, setApiDailySentences] = useState([null, null, null])
  const [quotaRemaining, setQuotaRemaining] = useState(() =>
    readEvalQuotaRemaining(quotaLimit)
  )

  const {
    playingAudioId,
    currentTime,
    duration,
    playAudio,
    playUserAudio,
    seekAudio,
    stopAudio
  } = useAudioPlayer(isAudit)

  Taro.useDidShow(() => {
    setQuotaRemaining(readEvalQuotaRemaining(quotaLimit))
  })

  Taro.useDidHide(() => {
    stopAudio()
  })

  useEffect(() => {
    setQuotaRemaining(readEvalQuotaRemaining(quotaLimit))
  }, [quotaLimit])

  useEffect(() => {
    let cancelled = false
    fetchThreeDailySentences().then((list) => {
      if (!cancelled && Array.isArray(list)) {
        setApiDailySentences(list)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const dailySentences = useMemo(
    () =>
      resolveDailySentences({
        apiSentences: apiDailySentences,
        appConfig
      }),
    [apiDailySentences, appConfig]
  )

  Taro.useShareAppMessage(() => {
    return {
      title:
        appConfig.appMeta?.shareTitle ||
        'SunnyBridge 阳光桥 · 孩子开口说英语，先试一句',
      path: '/pages/index/index',
      imageUrl:
        appConfig.appMeta?.shareImageUrl ||
        'https://app.sunnybridge.qzz.io/assets/qiaobao_sunny240.png'
    }
  })

  const handleWebAuthPrompt = (ticket) => {
    const storedName = Taro.getStorageSync('student_name') || ''
    const fallbackName = `微信学员_${ticket.slice(-4).toUpperCase()}`
    const displayName = storedName.trim() || fallbackName

    Taro.showModal({
      title: 'SunnyBridge 电脑端登录确认',
      content: `即将授权登录电脑端学习页面。\n\n学员：${displayName}`,
      confirmText: '确认登录',
      cancelText: '取消',
      confirmColor: '#D97706',
      success: (modalRes) => {
        if (modalRes.confirm) {
          Taro.showLoading({ title: '正在同步登录...', mask: true })
          Taro.login({
            success: (loginRes) => {
              Taro.request({
                url: API_WECHAT_CONFIRM_URL,
                method: 'POST',
                header: { 'Content-Type': 'application/json' },
                data: {
                  ticket,
                  code: loginRes.code,
                  nickname: displayName
                },
                success: (authRes) => {
                  Taro.hideLoading()
                  if (authRes.statusCode === 200 && authRes.data?.status === 'SUCCESS') {
                    Taro.showToast({
                      title: '电脑端已同步登录',
                      icon: 'success',
                      duration: 2500
                    })
                  } else {
                    Taro.showToast({
                      title: '授权已超时或失效，请刷新重试',
                      icon: 'none',
                      duration: 2500
                    })
                  }
                },
                fail: () => {
                  Taro.hideLoading()
                  Taro.showToast({ title: '网络异常，请重试', icon: 'none' })
                }
              })
            },
            fail: () => {
              Taro.hideLoading()
              Taro.showToast({ title: '微信授权失败，请重试', icon: 'none' })
            }
          })
        }
      }
    })
  }

  Taro.useLoad((options) => {
    let ticket = ''
    if (options) {
      if (options.scene) {
        ticket = decodeURIComponent(options.scene).replace(/^ticket=/, '')
      } else if (options.ticket) {
        ticket = options.ticket
      } else if (options.q) {
        try {
          const qUrl = decodeURIComponent(options.q)
          const m = qUrl.match(/[?&]scene=([^&]+)/) || qUrl.match(/[?&]ticket=([^&]+)/)
          if (m) ticket = m[1]
        } catch (e) {}
      }
    }
    if (ticket) {
      handleWebAuthPrompt(ticket)
    }
  })

  const handleNavigateApply = () => {
    stopAudio()
    Taro.switchTab({ url: '/pages/apply/index' })
  }

  return (
    <View className="sb-page sb-eval-page">
      {/* Tab 0 顶部品牌栏：SunnyBridge Logo，高 64rpx 放在 96rpx 栏里左对齐，透明无底线 */}
      <View className="sb-brand-bar">
        <Image
          className="sb-brand-logo"
          src={sunnyLogoImg}
          mode="aspectFit"
        />
      </View>

      <EvalTab
        isAudit={isAudit}
        sentence={dailySentences[0]}
        sentences={dailySentences}
        quotaRemaining={quotaRemaining}
        quotaLimit={quotaLimit}
        indicatorBadge="跟读体验"
        onConsumeQuota={() => setQuotaRemaining(consumeEvalQuota(quotaLimit))}
        onSyncQuotaExhausted={() => setQuotaRemaining(markEvalQuotaExhausted(quotaLimit))}
        playingAudioId={playingAudioId}
        currentTime={currentTime}
        duration={duration}
        playAudio={playAudio}
        playUserAudio={playUserAudio}
        seekAudio={seekAudio}
        stopAudio={stopAudio}
        onNavigateApply={handleNavigateApply}
      />
    </View>
  )
}
