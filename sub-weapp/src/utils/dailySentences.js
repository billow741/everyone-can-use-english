import Taro from '@tarojs/taro'
import { API_BASE_URL, DEFAULT_APP_CONFIG } from '../services/configService'

export const API_DAILY_SENTENCE_URL = `${API_BASE_URL}/api/content/daily-sentence`
export const SENTENCE_SLOT_LABELS = ['今日句', '明日句', '后日句']

export const formatDateOffset = (offsetDays = 0, baseDate = new Date()) => {
  const d = new Date(baseDate.getTime())
  d.setDate(d.getDate() + offsetDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const getFallbackDailySentences = (appConfig = DEFAULT_APP_CONFIG) => {
  const defaults = DEFAULT_APP_CONFIG.fallback.dailySentences
  const list = appConfig?.fallback?.dailySentences
  if (Array.isArray(list) && list.length >= 3) {
    return list.slice(0, 3)
  }
  if (Array.isArray(list) && list.length > 0) {
    return [0, 1, 2].map((i) => list[i] || defaults[i])
  }
  return defaults
}

export const buildDailySentenceUrl = (offsetDays = 0, baseDate = new Date()) => {
  if (offsetDays === 0) return API_DAILY_SENTENCE_URL
  return `${API_DAILY_SENTENCE_URL}?date=${encodeURIComponent(
    formatDateOffset(offsetDays, baseDate)
  )}`
}

/**
 * 组装每日 3 句练习句（当日 + 后两日）
 * - audit 与正式版同路：优先接口返回，单句缺失时平滑回退到对应本地兜底句，绝不置空 audioUrl
 */
export const resolveDailySentences = ({
  apiSentences = [],
  appConfig = DEFAULT_APP_CONFIG,
  baseDate = new Date()
} = {}) => {
  const fallbacks = getFallbackDailySentences(appConfig)

  return [0, 1, 2].map((idx) => {
    const fb = fallbacks[idx] || DEFAULT_APP_CONFIG.fallback.dailySentences[idx]
    const label = SENTENCE_SLOT_LABELS[idx]
    const date = formatDateOffset(idx, baseDate)

    const remote = Array.isArray(apiSentences) ? apiSentences[idx] : null
    if (remote && remote.en) {
      return {
        id: remote.id || `daily_api_${idx + 1}`,
        en: remote.en,
        zh: remote.zh || '',
        audioUrl: remote.audioUrl || '',
        source: remote.source || 'SunnyBridge 每日一句',
        label,
        date: remote.date || date
      }
    }

    if (idx === 0 && appConfig?.dailySentence?.en) {
      return {
        id: 'daily_cfg_0',
        en: appConfig.dailySentence.en,
        zh: appConfig.dailySentence.zh || '',
        audioUrl: appConfig.dailySentence.audioUrl || '',
        source: appConfig.dailySentence.source || 'SunnyBridge 每日一句',
        label,
        date
      }
    }

    return {
      id: fb.id || `daily_fb_${idx + 1}`,
      en: fb.en,
      zh: fb.zh || '',
      audioUrl: fb.audioUrl || '',
      source: fb.source || 'SunnyBridge 每日一句',
      label,
      date
    }
  })
}

export async function fetchThreeDailySentences(baseDate = new Date()) {
  const results = await Promise.all(
    [0, 1, 2].map(async (offset) => {
      try {
        const res = await Taro.request({
          url: buildDailySentenceUrl(offset, baseDate),
          method: 'GET',
          timeout: 4000
        })
        if (res.statusCode === 200 && res.data?.success && res.data?.en) {
          return {
            en: res.data.en,
            zh: res.data.zh || '',
            audioUrl: res.data.audioUrl || '',
            source: res.data.source || 'SunnyBridge 每日一句',
            date: res.data.date || formatDateOffset(offset, baseDate)
          }
        }
      } catch (e) {}
      return null
    })
  )
  return results
}
