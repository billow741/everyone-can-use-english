import Taro from '@tarojs/taro'

const QUOTA_DATE_KEY = 'sb_quota_date'
const QUOTA_USED_KEY = 'sb_quota_used'

export function readEvalQuotaRemaining(limit = 3) {
  const max = Math.max(1, Number(limit) || 3)
  try {
    const today = new Date().toDateString()
    const savedDate = Taro.getStorageSync(QUOTA_DATE_KEY)
    const savedUsed = Number(Taro.getStorageSync(QUOTA_USED_KEY) || 0)
    if (savedDate !== today) {
      Taro.setStorageSync(QUOTA_DATE_KEY, today)
      Taro.setStorageSync(QUOTA_USED_KEY, 0)
      return max
    }
    return Math.max(0, max - savedUsed)
  } catch (e) {
    return max
  }
}

export function consumeEvalQuota(limit = 3) {
  const max = Math.max(1, Number(limit) || 3)
  try {
    const today = new Date().toDateString()
    const savedDate = Taro.getStorageSync(QUOTA_DATE_KEY)
    const prevUsed = savedDate === today ? Number(Taro.getStorageSync(QUOTA_USED_KEY) || 0) : 0
    const nextUsed = prevUsed + 1
    Taro.setStorageSync(QUOTA_DATE_KEY, today)
    Taro.setStorageSync(QUOTA_USED_KEY, nextUsed)
    return Math.max(0, max - nextUsed)
  } catch (e) {
    return 0
  }
}

export function markEvalQuotaExhausted(limit = 3) {
  const max = Math.max(1, Number(limit) || 3)
  try {
    const today = new Date().toDateString()
    Taro.setStorageSync(QUOTA_DATE_KEY, today)
    Taro.setStorageSync(QUOTA_USED_KEY, max)
  } catch (e) {}
  return 0
}
