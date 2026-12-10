import { API_BASE_URL } from '../services/configService'
import FAMILY_DIRECTORY from '../data/family-directory.json'

export const DEFAULT_FAMILY_CODE = 'am'
export const DEFAULT_GROUP_ID = 'short-vowel'

export const FAMILY_GROUPS = [
  { id: 'short-vowel', label: '短元音', count: 26 },
  { id: 'ck', label: 'ck', count: 4 },
  { id: 'nasal', label: '鼻音尾', count: 4 },
  { id: 'final', label: '尾音', count: 8 },
  { id: 'long-vowel', label: '长元音', count: 15 },
  { id: 'blends', label: '辅音丛', count: 20 },
  { id: 'r-controlled', label: 'R 控元音', count: 5 }
]

const PHONEME_AUDIO_MAP = {
  'iː': 'r0000123_iː',
  'ɪ': 'r0000004_ɪ',
  i: 'r0000004_ɪ',
  e: 'r0000117_ɛ',
  'ɛ': 'r0000117_ɛ',
  'æ': 'r0000011_æ',
  'ʌ': 'r0000118_ʌ',
  'ɜ': 'r0000103_ɜ',
  'ɜːr': 'r0000103_ɜ',
  'uː': 'r0000124_uː',
  'ɔ': 'r0000121_ɔ',
  'ɔːr': 'r0000121_ɔ',
  'ɑ': 'r0000008_ɑ',
  'ɑːr': 'r0000008_ɑ',
  'eɪ': 'r0000104_eɪ',
  'aɪ': 'r0000040_aɪ',
  'oʊ': 'r0000111_oʊ',
  p: 'r0000055_p',
  b: 'r0000061_b',
  t: 'r0000057_t',
  d: 'r0000063_d',
  k: 'r0000059_k',
  g: 'r0000065_g',
  f: 'r0000067_f',
  v: 'r0000079_v',
  'θ': 'r0000069_θ',
  s: 'r0000070_s',
  z: 'r0000082_z',
  'ʃ': 'r0000075_ʃ',
  h: 'r0000084_h',
  'tʃ': 'r0000088_tʃ',
  'dʒ': 'r0000090_dʒ',
  m: 'r0000095_m',
  n: 'r0000097_n',
  'ŋ': 'r0000101_ŋ',
  l: 'r0000050_l',
  r: 'r0000046_r',
  w: 'r0000045_w',
  j: 'r0000043_j'
}

const LETTER_PHONEME_ID = {
  a: 'æ',
  i: 'ɪ',
  o: 'ɑ',
  e: 'ɛ',
  u: 'ʌ',
  ee: 'iː',
  m: 'm',
  r: 'r',
  j: 'dʒ',
  y: 'j',
  d: 'd',
  c: 'k',
  h: 'h',
  b: 'b',
  t: 't',
  f: 'f',
  v: 'v',
  p: 'p',
  n: 'n',
  s: 's',
  g: 'g',
  w: 'w',
  l: 'l',
  z: 'z',
  k: 'k',
  x: 's',
  ck: 'k',
  ng: 'ŋ',
  sh: 'ʃ',
  th: 'θ',
  tch: 'tʃ',
  nk: 'ŋ',
  ke: 'k',
  me: 'm',
  te: 't',
  ce: 's',
  de: 'd',
  ne: 'n',
  pe: 'p',
  se: 'z'
}

const LONG_VOWEL_PHONEME_ID = {
  a: 'eɪ',
  ee: 'iː',
  i: 'aɪ',
  o: 'oʊ',
  u: 'uː'
}

export const ALL_FAMILIES = FAMILY_DIRECTORY

export const FAMILY_BY_CODE = FAMILY_DIRECTORY.reduce((acc, fam) => {
  acc[fam.code] = fam
  return acc
}, {})

export function getFamiliesByGroup(groupId) {
  return FAMILY_DIRECTORY.filter((f) => f.group === groupId)
}

export function getFamilyByCode(code) {
  return FAMILY_BY_CODE[code] || FAMILY_BY_CODE[DEFAULT_FAMILY_CODE] || FAMILY_DIRECTORY[0]
}

export function formatFamilyTag(family) {
  if (!family) return ''
  return family.group === 'blends' ? `${family.rime}-` : `-${family.rime}`
}

export function getFamilyAudioUrl(family) {
  if (!family) return ''
  const dir = family.group === 'blends' ? 'blends' : 'rimes'
  return `${API_BASE_URL}/assets/phonics/${dir}/${family.code}-v2.mp3`
}

export function getSingleLetterAudioUrl(letter, groupId) {
  if (!letter) return ''
  const isLong = groupId === 'long-vowel'
  if (groupId === 'r-controlled' && (letter === 'ir' || letter === 'ur')) {
    return `${API_BASE_URL}/assets/phonetics-3d/audio/${letter}-jenny.mp3`
  }
  const pid = (isLong && LONG_VOWEL_PHONEME_ID[letter]) || LETTER_PHONEME_ID[letter]
  const file = pid ? PHONEME_AUDIO_MAP[pid] : ''
  if (!file) return ''
  return `${API_BASE_URL}/assets/phonetics-3d/audio/${encodeURIComponent(file)}.mp3`
}

/**
 * 词内高亮拆分：返回按顺序排列的文本片段 { text, highlight }
 * - 辅音丛（如 bl-ack）：高亮词首声母组合
 * - R 控元音（如 f-ar-m）：高亮中间的 rime，保留 onset 和 tail 为常规色
 * - 其他韵脚族（如 c-ake, r-am）：高亮 rime
 */
export function splitWordHighlight(wordObj, family) {
  const word = String(wordObj?.word || '')
  const onset = String(wordObj?.onset || '')
  const tail = String(wordObj?.tail || '')
  const rime = String(family?.rime || '')

  if (!word) return [{ text: '', highlight: false }]

  if (family?.group === 'blends') {
    if (onset && word.startsWith(onset)) {
      return [
        { text: onset, highlight: true },
        { text: word.slice(onset.length), highlight: false }
      ].filter((s) => s.text.length > 0)
    }
    return [{ text: word, highlight: false }]
  }

  if (family?.group === 'r-controlled') {
    const start = onset && word.startsWith(onset) ? onset.length : 0
    const end = tail && word.endsWith(tail) ? word.length - tail.length : word.length
    const parts = []
    if (start > 0) parts.push({ text: word.slice(0, start), highlight: false })
    parts.push({ text: word.slice(start, end), highlight: true })
    if (end < word.length) parts.push({ text: word.slice(end), highlight: false })
    return parts.filter((s) => s.text.length > 0)
  }

  if (onset && word.startsWith(onset)) {
    return [
      { text: onset, highlight: false },
      { text: word.slice(onset.length), highlight: true }
    ].filter((s) => s.text.length > 0)
  }

  if (rime && word.endsWith(rime)) {
    const idx = word.length - rime.length
    return [
      { text: word.slice(0, idx), highlight: false },
      { text: word.slice(idx), highlight: true }
    ].filter((s) => s.text.length > 0)
  }

  return [{ text: word, highlight: false }]
}

/**
 * 第 3 步听辨混淆项铁律（spec v4 §3 & §6.2）：
 * - 固定 2 选 1
 * - 100% 来自本族内已学词，绝不混入外部未学音素（包括 3 词族、er/ir/ur 均严格本族出题）
 */
export function buildFamilyListenPair(targetWord, words = []) {
  const list = Array.isArray(words) ? words.map((w) => w.word).filter(Boolean) : []
  if (list.length === 0) return [targetWord]
  const others = list.filter((w) => w !== targetWord)
  const distractor = others[0] || targetWord
  const idx = list.indexOf(targetWord)
  return idx % 2 === 0 ? [targetWord, distractor] : [distractor, targetWord]
}

export function getFallbackFamily(code = DEFAULT_FAMILY_CODE) {
  return getFamilyByCode(code)
}
