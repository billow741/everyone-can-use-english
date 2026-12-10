import Taro from '@tarojs/taro'
import { API_BASE_URL } from '../services/configService'

const waveformCache = new Map()

/**
 * 拉取原声范读真实波形峰值（spec v3 §4）
 * - 服务端返回有效 peaks 数组时缓存并返回
 * - 服务端暂未就绪或 auditMode 下绝不编造随机假峰值，返回 { status: 'unavailable', peaks: [] } 交由 WaveformCanvas 走均匀占位细条
 */
export async function fetchReferenceWaveform(srcKey, isAudit = false) {
  const key = String(srcKey || '').trim()
  if (!key || isAudit) {
    return { status: 'unavailable', peaks: [] }
  }

  if (waveformCache.has(key)) {
    return waveformCache.get(key)
  }

  try {
    const res = await Taro.request({
      url: `${API_BASE_URL}/api/content/waveform?src=${encodeURIComponent(key)}`,
      method: 'GET',
      timeout: 3000
    })
    const peaks = res?.data?.peaks
    if (res.statusCode === 200 && Array.isArray(peaks) && peaks.length > 0) {
      const normalized = peaks.map((v) => Math.max(0, Math.min(1, Number(v) || 0)))
      const entry = { status: 'ready', peaks: normalized }
      waveformCache.set(key, entry)
      return entry
    }
  } catch (e) {}

  return { status: 'unavailable', peaks: [] }
}
