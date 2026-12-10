import Taro from '@tarojs/taro'
import { API_BASE_URL } from '../services/configService'

export const API_RECOGNIZE_WORD_URL = `${API_BASE_URL}/api/speech/recognize-word`
const RECOGNIZE_TIMEOUT_MS = 12000

/**
 * 将文本切分为词项（小写化、去标点），照抄网站 word-signal.ts
 */
export function tokenizeWords(text) {
  if (!text) return []
  const rawParts = String(text).trim().split(/[\s—–-]+/)
  const tokens = []
  for (const part of rawParts) {
    const norm = part.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!norm) continue
    const display = part.replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '') || norm
    tokens.push({ display, norm })
  }
  return tokens
}

function editDistance(a, b) {
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: m + 1 }, (_, i) => {
    const row = new Array(n + 1).fill(0)
    row[0] = i
    return row
  })
  for (let j = 1; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    }
  }
  return dp[m][n]
}

function phoneticSkeleton(word) {
  const normalized = word
    .toLowerCase()
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/gh/g, '')
    .replace(/ce/g, 'se')
    .replace(/ci/g, 'si')
    .replace(/cy/g, 'sy')
    .replace(/c/g, 'k')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/(.)\1+/g, '$1')
  if (!normalized) return ''
  return normalized[0] + normalized.slice(1).replace(/[aeiouy]/g, '')
}

function similarityRank(refNorm, heardNorm) {
  if (!refNorm || !heardNorm || refNorm === heardNorm) return 0
  if (refNorm.length < 2 || heardNorm.length < 2) return 0

  const dist = editDistance(refNorm, heardNorm)
  const maxLen = Math.max(refNorm.length, heardNorm.length)
  const pA = phoneticSkeleton(refNorm)
  const pB = phoneticSkeleton(heardNorm)

  if (pA && pA === pB) {
    if (pA.length >= 2 || dist <= 2) return 300 - dist
  }
  if (maxLen >= 3 && dist === 1) return 250
  if (maxLen >= 5 && dist <= 2) return 200 - dist
  if (maxLen === 2 && dist === 1 && refNorm[0] === heardNorm[0]) return 180
  return 0
}

/** 计算两个词序列的最长公共子序列匹配对 [(refIdx, heardIdx)] */
function alignLcs(ref, heard) {
  const m = ref.length
  const n = heard.length
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (ref[i].norm === heard[j].norm) {
        dp[i][j] = 1 + dp[i + 1][j + 1]
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }
  }

  const pairs = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (ref[i].norm === heard[j].norm) {
      pairs.push([i, j])
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++
    } else {
      j++
    }
  }
  return pairs
}

/**
 * 逐词对齐比对（照抄网站 word-signal.ts compareTranscriptWords）
 * 返回：
 * - totalRefWords, missedWords, allMatched（与 word-signal.ts 一致）
 * - words: 每个词的匹配状态 { display, norm, matched, heardLike }
 * - matchedCount: 读对词数（n）
 */
export function compareTranscriptWords(referenceText, alternatives) {
  const refTokens = tokenizeWords(referenceText)
  if (refTokens.length === 0 || !alternatives || alternatives.length === 0) {
    return null
  }

  let bestHeard = null
  let bestPairs = []

  for (const alt of alternatives) {
    const heardTokens = tokenizeWords(alt)
    if (heardTokens.length === 0) continue
    const pairs = alignLcs(refTokens, heardTokens)
    if (!bestHeard || pairs.length > bestPairs.length) {
      bestHeard = heardTokens
      bestPairs = pairs
    }
  }

  if (!bestHeard) return null

  const matchedIndexSet = new Set(bestPairs.map(([rIdx]) => rIdx))
  const missedWords = []
  const missedByIndex = new Map()
  const anchors = [...bestPairs, [refTokens.length, bestHeard.length]]

  let refStart = 0
  let heardStart = 0

  for (const [refAnchor, heardAnchor] of anchors) {
    const usedHeardIndices = new Set()
    for (let r = refStart; r < refAnchor; r++) {
      const refTok = refTokens[r]
      let bestCandidateIdx = -1
      let bestScore = 0

      for (let h = heardStart; h < heardAnchor; h++) {
        if (usedHeardIndices.has(h)) continue
        const score = similarityRank(refTok.norm, bestHeard[h].norm)
        if (score > bestScore) {
          bestScore = score
          bestCandidateIdx = h
        }
      }

      const item = {
        display: refTok.display,
        norm: refTok.norm
      }
      if (bestCandidateIdx !== -1) {
        usedHeardIndices.add(bestCandidateIdx)
        item.heardLike = bestHeard[bestCandidateIdx].display
      }
      missedWords.push(item)
      missedByIndex.set(r, item)
    }
    refStart = refAnchor + 1
    heardStart = heardAnchor + 1
  }

  const words = refTokens.map((tok, idx) => {
    const matched = matchedIndexSet.has(idx)
    const missed = missedByIndex.get(idx)
    return {
      display: tok.display,
      norm: tok.norm,
      matched,
      heardLike: missed?.heardLike
    }
  })

  return {
    totalRefWords: refTokens.length,
    matchedCount: refTokens.length - missedWords.length,
    missedWords,
    words,
    allMatched: missedWords.length === 0
  }
}

/**
 * 读取本地录音文件并调用 /api/speech/recognize-word（真 Azure STT）
 * 返回：
 * { ok: true, alternatives: string[], serverPeaks?: number[] }
 * | { ok: false, reason: 'quota_exceeded' | 'network_error' }
 */
export async function recognizeSpeechWord(filePath) {
  if (!filePath) {
    return { ok: false, reason: 'network_error' }
  }

  let base64 = ''
  try {
    const fs = Taro.getFileSystemManager()
    base64 = await new Promise((resolve, reject) => {
      fs.readFile({
        filePath,
        encoding: 'base64',
        success: (res) => resolve(String(res?.data || '')),
        fail: (err) => reject(err)
      })
    })
  } catch (e) {
    return { ok: false, reason: 'network_error' }
  }

  if (!base64) {
    return { ok: false, reason: 'network_error' }
  }

  try {
    const res = await Taro.request({
      url: API_RECOGNIZE_WORD_URL,
      method: 'POST',
      header: { 'Content-Type': 'application/json' },
      data: { audio: base64, source: 'miniprogram' },
      timeout: RECOGNIZE_TIMEOUT_MS
    })

    if (res.statusCode === 429 || res.data?.error === 'quota_exceeded') {
      return { ok: false, reason: 'quota_exceeded' }
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { ok: false, reason: 'network_error' }
    }

    const json = res.data || {}
    const alts = Array.isArray(json.alternatives)
      ? json.alternatives
          .map((a) => (typeof a?.text === 'string' ? a.text.trim() : ''))
          .filter(Boolean)
      : []

    if (alts.length === 0 && typeof json.text === 'string' && json.text.trim()) {
      alts.push(json.text.trim())
    }

    if (alts.length === 0) {
      return { ok: false, reason: 'network_error' }
    }

    if (Array.isArray(json.userPeaks)) {
      const serverPeaks = json.userPeaks.map((v) => Math.max(0, Math.min(1, Number(v) || 0)))
      return { ok: true, alternatives: alts, serverPeaks }
    }

    return { ok: true, alternatives: alts }
  } catch (e) {
    return { ok: false, reason: 'network_error' }
  }
}
