import Taro from '@tarojs/taro'
import { useState, useEffect } from 'react'

export const API_BASE_URL = 'https://app.sunnybridge.qzz.io'
export const API_CONFIG_URL = `${API_BASE_URL}/api/v1/config/app`
export const CLIENT_VERSION = '1.1.0'

const STORAGE_KEY = 'sunny_app_config_v1_1'
const PRESET_TAB_IDS = ['eval', 'family', 'story']
const PRESET_HOME_SECTIONS = ['hero', 'cta', 'try', 'featured', 'scan']

const TAB_DEFAULTS = {
  eval: { title: '语音纠音', icon: 'mic' },
  family: { title: '自然拼读', icon: 'type' },
  story: { title: '牛津绘本', icon: 'book-open' }
}

const isPlainObject = (val) =>
  val !== null && typeof val === 'object' && !Array.isArray(val)

/**
 * 深合并纯对象：保留本地未下发的嵌套默认字段，数组与基本类型以新值覆盖。
 */
export const deepMerge = (target, source) => {
  if (!isPlainObject(target)) return isPlainObject(source) ? { ...source } : source
  if (!isPlainObject(source)) return { ...target }

  const out = { ...target }
  Object.keys(source).forEach((key) => {
    const srcVal = source[key]
    if (srcVal === undefined) return
    if (isPlainObject(srcVal) && isPlainObject(target[key])) {
      out[key] = deepMerge(target[key], srcVal)
    } else {
      out[key] = Array.isArray(srcVal) ? [...srcVal] : srcVal
    }
  })
  return out
}

/**
 * 比较语义化版本号：a > b 返回 1，a < b 返回 -1，相等返回 0
 */
export const compareSemver = (a, b) => {
  const pa = String(a || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0)
  const pb = String(b || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length, 3)
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0
    const vb = pb[i] || 0
    if (va > vb) return 1
    if (va < vb) return -1
  }
  return 0
}

// 去除旧版 chrome 中的 emoji 前缀，保持 Lucide 线性图标规范
const stripLeadingEmoji = (text) =>
  String(text || '')
    .replace(/^[\uD800-\uDBFF][\uDC00-\uDFFF]\s*/g, '')
    .replace(/^[\u2600-\u27BF\uFE0F]+\s*/g, '')
    .trim()

// 客户端内置骨架兜底配置（Schema v1.1，保证离线或首屏 0ms 渲染）
export const DEFAULT_APP_CONFIG = {
  version: '1.1.0',
  minClientVersion: '1.1.0',
  auditMode: false,
  tabs: {
    order: ['eval', 'family', 'story'],
    defaultId: 'eval',
    eval: { enabled: true, tabTitle: '语音纠音' },
    family: { enabled: true, tabTitle: '自然拼读' },
    story: { enabled: true, tabTitle: '牛津绘本' }
  },
  home: {
    sections: ['hero', 'cta', 'try', 'featured', 'scan']
  },
  heroSlot: {
    title: '孩子开口说英语，先试一句',
    subtitle: '1 句真评测 · 不用下载 App'
  },
  dailySentence: {
    en: "I'm pleased to see you!",
    zh: '我很高兴见到你！',
    audioUrl: 'https://app.sunnybridge.qzz.io/assets/tmm/audio/tmm_s0250285.mp3',
    source: 'SunnyBridge 每日一句'
  },
  featuredStory: {
    storyId: 'story_1',
    recommendation: '探索魔法世界第一课 · 日常奇幻启蒙'
  },
  fallback: {
    dailySentences: [
      {
        id: 'tmm-s0250285',
        en: "I'm pleased to see you!",
        zh: '我很高兴见到你！',
        audioUrl: 'https://app.sunnybridge.qzz.io/assets/tmm/audio/tmm_s0250285.mp3',
        source: 'SunnyBridge 每日一句'
      },
      {
        id: 'tmm-s0250085',
        en: "I'd like a big cake!",
        zh: '我想要一个大蛋糕！',
        audioUrl: 'https://app.sunnybridge.qzz.io/assets/tmm/audio/tmm_s0250085.mp3',
        source: 'SunnyBridge 每日一句'
      },
      {
        id: 'tmm-s0250185',
        en: 'I love dance music.',
        zh: '我喜欢舞曲。',
        audioUrl: 'https://app.sunnybridge.qzz.io/assets/tmm/audio/tmm_s0250185.mp3',
        source: 'SunnyBridge 每日一句'
      }
    ]
  },
  appMeta: {
    appName: 'SunnyBridge 阳光桥',
    appSubtitle: '少儿英语体验橱窗',
    brandLogo: 'https://app.sunnybridge.qzz.io/assets/qiaobao_sunny240.png',
    mascotName: '敢敢',
    mascotTitle: 'SunnyBridge 阳光桥',
    mascotGreeting: '孩子开口说英语，先试一句',
    shareTitle: 'SunnyBridge 阳光桥 · 孩子开口说英语，先试一句',
    shareImageUrl: 'https://app.sunnybridge.qzz.io/assets/qiaobao_sunny240.png'
  },
  quotaConfig: {
    maxDailyQuota: 3,
    quotaScope: 'per-ip',
    quotaBarText: '今日剩余 {remaining} / {max} 次',
    quotaExhaustedTitle: '今日 3 次体验已完成',
    quotaExhaustedDesc: '今日 3 次体验已完成，预约交流继续练'
  },
  evalConfig: {
    enabled: true,
    tabTitle: '语音纠音',
    indicatorBadge: '跟读体验',
    quotaNote: '每日体验 3 次'
  },
  familyConfig: {
    enabled: true,
    tabTitle: '自然拼读'
  },
  storyConfig: {
    enabled: true,
    tabTitle: '牛津绘本'
  },
  chatConfig: {
    enabled: false
  },
  promotionCard: {
    enabled: true,
    heading: '预约 25分钟 外教交流体验',
    subheading: '交流 25 分钟',
    guarantees: [
      { icon: 'users', label: '专属交流伙伴' },
      { icon: 'clock', label: '25分钟交流' },
      { icon: 'book-open', label: '纯正语感打磨' },
      { icon: 'award', label: '自信流利表达' }
    ],
    buttonText: '预约外教交流',
    targetUrl: '/pages/apply/index'
  },
  applyHero: {
    title: '预约 25 分钟英语交流体验',
    subtitle: '专属母语伙伴 · 牛津原版体系深度互动'
  },
  contactConfig: {
    consultantTitle: '专属少儿英语伴学顾问',
    wechatId: 'SunnyBridge_Helper'
  }
}

/**
 * 解析 tabs 注册表并执行默认 Tab 兜底规则：
 * 1. 只认壳里预置的 eval / family / story，多余 id 忽略，未在 order 里的视为关闭
 * 2. defaultId 被关闭时自动落到 order 里第一个启用的 Tab
 * 3. 若全被关闭，强制回落 eval，根治首屏空白
 */
export const resolveTabs = (config = DEFAULT_APP_CONFIG) => {
  const tabsCfg = config?.tabs || {}
  const rawOrder = Array.isArray(tabsCfg.order) ? tabsCfg.order : PRESET_TAB_IDS
  const seen = new Set()
  const orderedIds = []

  rawOrder.forEach((id) => {
    if (PRESET_TAB_IDS.includes(id) && !seen.has(id)) {
      seen.add(id)
      orderedIds.push(id)
    }
  })

  const isAudit = !!config?.auditMode
  const enabledTabs = []

  orderedIds.forEach((id) => {
    const tabMeta = tabsCfg[id] || {}
    const legacyMap = {
      eval: config?.evalConfig,
      family: config?.familyConfig,
      story: config?.storyConfig
    }
    const legacy = legacyMap[id] || {}
    const isEnabled = isAudit
      ? true
      : tabMeta.enabled !== false && legacy.enabled !== false
    if (!isEnabled) return

    const rawTitle = tabMeta.tabTitle || legacy.tabTitle || TAB_DEFAULTS[id].title
    let cleanTitle = stripLeadingEmoji(rawTitle) || TAB_DEFAULTS[id].title
    if (id === 'eval' && cleanTitle.includes('纠音')) {
      cleanTitle = TAB_DEFAULTS.eval.title
    }
    if (id === 'family' && /词族/.test(cleanTitle)) {
      cleanTitle = TAB_DEFAULTS.family.title
    }

    enabledTabs.push({
      id,
      title: cleanTitle,
      icon: TAB_DEFAULTS[id].icon
    })
  })

  if (enabledTabs.length === 0) {
    enabledTabs.push({
      id: 'eval',
      title: TAB_DEFAULTS.eval.title,
      icon: TAB_DEFAULTS.eval.icon
    })
  }

  const requestedDefault = tabsCfg.defaultId || 'eval'
  const hasDefault = enabledTabs.some((t) => t.id === requestedDefault)
  const defaultTabId = hasDefault ? requestedDefault : enabledTabs[0].id

  return {
    tabs: enabledTabs,
    defaultTabId
  }
}

/**
 * 解析首页版块顺序并执行兜底规则：
 * 1. 只认五个预置 id（hero / cta / try / featured / scan），未知 id 忽略
 * 2. 缺失 id 按默认顺序补在末尾
 * 3. cta（预约主按钮）无论如何不能被隐藏
 */
export const resolveHomeSections = (config = DEFAULT_APP_CONFIG) => {
  const rawSections = Array.isArray(config?.home?.sections)
    ? config.home.sections
    : PRESET_HOME_SECTIONS
  const seen = new Set()
  const resolved = []

  rawSections.forEach((id) => {
    if (PRESET_HOME_SECTIONS.includes(id) && !seen.has(id)) {
      seen.add(id)
      resolved.push(id)
    }
  })

  PRESET_HOME_SECTIONS.forEach((id) => {
    if (!seen.has(id)) {
      seen.add(id)
      resolved.push(id)
    }
  })

  return resolved
}

// 规范化合并后配置（确保聊天始终禁用）
const normalizeConfig = (merged) => {
  const next = deepMerge(DEFAULT_APP_CONFIG, merged)
  next.chatConfig = { enabled: false }
  return next
}

// 内存中活跃配置单例
let memoryConfig = null
const listeners = new Set()

export const getInitialConfig = () => {
  if (memoryConfig) return memoryConfig
  try {
    const cached = Taro.getStorageSync(STORAGE_KEY)
    if (cached && typeof cached === 'object') {
      if (cached.minClientVersion && compareSemver(cached.minClientVersion, CLIENT_VERSION) > 0) {
        memoryConfig = DEFAULT_APP_CONFIG
        return memoryConfig
      }
      memoryConfig = normalizeConfig(cached)
      return memoryConfig
    }
  } catch (e) {}
  memoryConfig = DEFAULT_APP_CONFIG
  return memoryConfig
}

export const fetchRemoteConfig = async () => {
  try {
    const res = await Taro.request({
      url: API_CONFIG_URL,
      method: 'GET',
      timeout: 5000
    })
    if (res.statusCode === 200 && res.data?.config) {
      const remote = res.data.config
      if (
        remote.minClientVersion &&
        compareSemver(remote.minClientVersion, CLIENT_VERSION) > 0
      ) {
        console.warn(
          '[configService] Remote minClientVersion exceeds client version:',
          remote.minClientVersion
        )
        memoryConfig = DEFAULT_APP_CONFIG
        listeners.forEach((fn) => {
          try {
            fn(memoryConfig)
          } catch (err) {}
        })
        return memoryConfig
      }

      const merged = normalizeConfig(remote)
      memoryConfig = merged
      try {
        Taro.setStorageSync(STORAGE_KEY, merged)
      } catch (e) {}
      listeners.forEach((fn) => {
        try {
          fn(merged)
        } catch (err) {}
      })
      return merged
    }
  } catch (e) {
    // 弱网或无网静默使用当前缓存或默认配置
  }
  return memoryConfig || DEFAULT_APP_CONFIG
}

// React Hook: 在任何组件或页面中订阅全动态配置
export const useAppConfig = () => {
  const [config, setConfig] = useState(getInitialConfig())

  useEffect(() => {
    const handler = (newCfg) => setConfig(newCfg)
    listeners.add(handler)
    fetchRemoteConfig()
    return () => {
      listeners.delete(handler)
    }
  }, [])

  return config
}
