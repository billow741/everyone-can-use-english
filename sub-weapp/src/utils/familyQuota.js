import Taro from '@tarojs/taro'
import { getLocalDateString } from './storiesData'

export const MAX_DAILY_QUIZ_FAMILIES = 2
export const FAMILY_QUIZ_STORAGE_PREFIX = 'sb_family_quiz:'

export function getFamilyQuizStorageKey(date = new Date()) {
  return `${FAMILY_QUIZ_STORAGE_PREFIX}${getLocalDateString(date)}`
}

export function readPracticedQuizFamilies(storage = Taro, date = new Date()) {
  if (!storage || typeof storage.getStorageSync !== 'function') return []
  const key = getFamilyQuizStorageKey(date)
  try {
    const raw = storage.getStorageSync(key)
    if (Array.isArray(raw)) {
      return raw.filter((c) => typeof c === 'string' && c.length > 0)
    }
    if (typeof raw === 'string' && raw.trim()) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter((c) => typeof c === 'string' && c.length > 0)
      }
    }
  } catch (e) {}
  return []
}

export function getFamilyQuizRemaining(storage = Taro, date = new Date()) {
  const used = readPracticedQuizFamilies(storage, date)
  return Math.max(0, MAX_DAILY_QUIZ_FAMILIES - used.length)
}

export function isFamilyQuizBlocked(code, storage = Taro, date = new Date()) {
  if (!code) return false
  const used = readPracticedQuizFamilies(storage, date)
  if (used.includes(code)) return false
  return used.length >= MAX_DAILY_QUIZ_FAMILIES
}

/**
 * 首次进入某族的听辨小测时计 1 次；同族当天重复不扣次；第 3 族返回 allowed: false
 */
export function tryEnterFamilyQuiz(code, storage = Taro, date = new Date()) {
  if (!code) {
    return {
      allowed: false,
      alreadyCounted: false,
      remaining: 0,
      practicedCodes: []
    }
  }

  const key = getFamilyQuizStorageKey(date)
  const used = readPracticedQuizFamilies(storage, date)

  if (used.includes(code)) {
    return {
      allowed: true,
      alreadyCounted: true,
      remaining: Math.max(0, MAX_DAILY_QUIZ_FAMILIES - used.length),
      practicedCodes: used
    }
  }

  if (used.length >= MAX_DAILY_QUIZ_FAMILIES) {
    return {
      allowed: false,
      alreadyCounted: false,
      remaining: 0,
      practicedCodes: used
    }
  }

  const next = [...used, code]
  try {
    if (storage && typeof storage.setStorageSync === 'function') {
      storage.setStorageSync(key, next)
    }
  } catch (e) {}

  return {
    allowed: true,
    alreadyCounted: false,
    remaining: Math.max(0, MAX_DAILY_QUIZ_FAMILIES - next.length),
    practicedCodes: next
  }
}
