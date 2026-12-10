export function resolveStorySeries(story) {
  if (!story) return 'family'
  if (story.series === 'school' || story.series === 'family') return story.series
  const text = `${story.seriesLabel || ''} ${story.level || ''} ${story.category || ''} ${story.title || ''}`
  if (/school|campus|校园|学校/i.test(text)) return 'school'
  return 'family'
}

export function formatStoryLevelLabel(story) {
  const series = resolveStorySeries(story)
  const prefix = series === 'school' ? '学校版' : '家庭版'
  const raw = String(story?.level || '')
    .replace(/^[\uD800-\uDBFF][\uDC00-\uDFFF]\s*/g, '')
    .replace(/^[\u2600-\u27BF\uFE0F]+\s*/g, '')
    .replace(/适合\s*\d+\s*[-~～]\s*\d+\s*岁/g, '')
    .trim()
  if (!raw) return prefix
  if (raw.startsWith('家庭版') || raw.startsWith('学校版') || raw.startsWith('校园版')) return raw
  return `${prefix} ${raw}`
}

export function resolveStoryTheme(story) {
  const raw = String(story?.theme || story?.topic || story?.tip || '')
    .replace(/适合\s*\d+\s*[-~～]\s*\d+\s*岁/g, '')
    .trim()
  if (raw) return raw
  return resolveStorySeries(story) === 'school' ? '校园故事' : '日常情景'
}

/**
 * 客户端双重过滤 divider 卡与 1 页空书，并保持 30 本周精选上限
 */
export const filterOxfordStories = (list) => {
  if (!Array.isArray(list)) return []
  return list
    .filter((item) => {
      if (!item || typeof item !== 'object') return false
      if (item.type === 'divider' || item.isDivider === true) return false
      if (/^divider/i.test(String(item.id || ''))) return false
      const pages = Array.isArray(item.pages) ? item.pages : []
      if (pages.length < 2) return false
      return true
    })
    .slice(0, 30)
}

export const MAX_DAILY_TRIAL_BOOKS = 2
export const TRIAL_BOOKS_STORAGE_PREFIX = 'sb_trial_books:'

export const getLocalDateString = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const getTrialBooksStorageKey = (date = new Date()) =>
  `${TRIAL_BOOKS_STORAGE_PREFIX}${getLocalDateString(date)}`

export const readTrialBookIds = (storage, date = new Date()) => {
  if (!storage || typeof storage.getStorageSync !== 'function') return []
  const key = getTrialBooksStorageKey(date)
  try {
    const raw = storage.getStorageSync(key)
    if (Array.isArray(raw)) {
      return raw.filter((id) => typeof id === 'string' && id.length > 0)
    }
    if (typeof raw === 'string' && raw.trim()) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter((id) => typeof id === 'string' && id.length > 0)
      }
    }
  } catch (e) {}
  return []
}

export const tryConsumeTrialBook = (storyId, storage, date = new Date()) => {
  if (!storyId) {
    return {
      allowed: false,
      alreadyCounted: false,
      count: 0,
      limit: MAX_DAILY_TRIAL_BOOKS,
      openedIds: []
    }
  }

  const key = getTrialBooksStorageKey(date)
  const openedIds = readTrialBookIds(storage, date)

  if (openedIds.includes(storyId)) {
    return {
      allowed: true,
      alreadyCounted: true,
      count: openedIds.length,
      limit: MAX_DAILY_QUIZ_LIMIT(MAX_DAILY_TRIAL_BOOKS),
      openedIds
    }
  }

  if (openedIds.length >= MAX_DAILY_TRIAL_BOOKS) {
    return {
      allowed: false,
      alreadyCounted: false,
      count: openedIds.length,
      limit: MAX_DAILY_TRIAL_BOOKS,
      openedIds
    }
  }

  const nextIds = [...openedIds, storyId]
  try {
    if (storage && typeof storage.setStorageSync === 'function') {
      storage.setStorageSync(key, nextIds)
    }
  } catch (e) {}

  return {
    allowed: true,
    alreadyCounted: false,
    count: nextIds.length,
    limit: MAX_DAILY_TRIAL_BOOKS,
    openedIds: nextIds
  }
}

function MAX_DAILY_QUIZ_LIMIT(v) {
  return v
}
