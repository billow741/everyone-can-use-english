// 39 音素口型纠正规则表（严格复用网站 phoneme-data.ts 口径，不编造发音规则）
export const PHONEME_MOUTH_RULES = {
  'iː': {
    symbol: '/iː/',
    mouthShape: '嘴角平拉微笑状',
    tip: '嘴角向两边拉开如微笑，舌面前部抬高，声音清亮并适当拉长，别读成短音 /ɪ/'
  },
  'ɪ': {
    symbol: '/ɪ/',
    mouthShape: '嘴巴放松微开，舌前部稍抬',
    tip: '嘴唇自然微张放松，舌尖轻抵下齿，发音短促利落，不要拉长成 /iː/'
  },
  'ɛ': {
    symbol: '/ɛ/',
    mouthShape: '开口一指宽，嘴角微展',
    tip: '上下牙距一指宽，嘴角自然微咧，舌尖抵下齿，发音短促清脆'
  },
  'æ': {
    symbol: '/æ/',
    mouthShape: '上下颌大开，嘴角后咧',
    tip: '口型尽量张大，嘴角向两侧咧开，舌尖抵下齿，发音短促饱满'
  },
  'ɒ': {
    symbol: '/ɒ/',
    mouthShape: '下巴大张，舌身平沉',
    tip: '下巴尽量下沉大开口，舌头平放，声音从喉咙深处自然呼出'
  },
  'ɔ': {
    symbol: '/ɔ/',
    mouthShape: '双唇用力收圆向前',
    tip: '嘴巴张大同时双唇用力收圆，舌后部微缩，发出浑厚的长音'
  },
  'ʊ': {
    symbol: '/ʊ/',
    mouthShape: '唇形微圆稍向前，短促有力',
    tip: '双唇稍收圆向前突出，肌肉放松，声音短促深沉'
  },
  'uː': {
    symbol: '/uː/',
    mouthShape: '双唇高度收圆突出小孔',
    tip: '双唇收紧向前突出成小孔，舌后部大幅抬起，声音悠长圆润'
  },
  'ʌ': {
    symbol: '/ʌ/',
    mouthShape: '自然半开口，短促干脆',
    tip: '嘴巴半开、下巴稍向下沉，舌中部轻抬，发出短促有力的中元音'
  },
  'ɜ': {
    symbol: '/ɜ/',
    mouthShape: '双唇微张，舌身悬空卷起',
    tip: '舌身微抬、舌尖悬空微卷，保持舌根收紧，发出浑厚卷舌音'
  },
  'eɪ': {
    symbol: '/eɪ/',
    mouthShape: '半开口滑向微笑状',
    tip: '由 /e/ 迅速滑向 /ɪ/，口型从半开自然合拢，前长响亮后短促收尾'
  },
  'aɪ': {
    symbol: '/aɪ/',
    mouthShape: '大开口滑向扁平小口',
    tip: '由大口 /a/ 快速平滑滑向 /ɪ/，滑动过程清晰饱满'
  },
  'oʊ': {
    symbol: '/oʊ/',
    mouthShape: '半开圆唇滑向收紧小圆唇',
    tip: '由半开逐渐收圆滑向 /ʊ/，双唇越来越拢圆充满弹性'
  },
  'ɔɪ': {
    symbol: '/ɔɪ/',
    mouthShape: '圆唇滑向展唇笑脸',
    tip: '由圆圆的 /ɔ/ 迅速拉平嘴角滑向 /ɪ/，口型由圆变扁'
  },
  'aʊ': {
    symbol: '/aʊ/',
    mouthShape: '大开口滑向收紧圆唇',
    tip: '从大口 /a/ 迅速滑向小圆唇 /ʊ/，口型由大变圆变小'
  },
  p: {
    symbol: '/p/',
    mouthShape: '双唇紧闭后瞬弹开',
    tip: '双唇紧闭阻断气流，瞬间喷薄而出，声带不振动'
  },
  b: {
    symbol: '/b/',
    mouthShape: '双唇闭合瞬间弹开，声带振动',
    tip: '双唇紧闭阻断气流，弹开瞬间声带用力振动，不要拖长尾音'
  },
  t: {
    symbol: '/t/',
    mouthShape: '舌尖抵上齿龈后弹开',
    tip: '舌尖紧抵上牙龈，瞬间弹开爆破，清脆短促不振声带'
  },
  d: {
    symbol: '/d/',
    mouthShape: '舌尖贴齿龈弹开，声带振动',
    tip: '舌尖紧贴上齿龈，弹开瞬间声带强劲振动，清脆利落'
  },
  k: {
    symbol: '/k/',
    mouthShape: '舌根高抬紧顶软腭',
    tip: '舌根抬高顶软腭，瞬间爆破送气，喉部声带不振动'
  },
  g: {
    symbol: '/g/',
    mouthShape: '舌根抬贴软腭，声带振动',
    tip: '舌根顶住软腭，弹开同时声带用力振动，低沉浑厚'
  },
  f: {
    symbol: '/f/',
    mouthShape: '上门牙轻咬下唇内侧',
    tip: '上门牙轻触下嘴唇内侧，吹出平稳摩擦气流，声带安静'
  },
  v: {
    symbol: '/v/',
    mouthShape: '上门牙轻咬下唇内侧，声带振动',
    tip: '上门牙轻触下嘴唇内侧边缘，呼气并用力振动声带，别用双唇发成 /w/'
  },
  'θ': {
    symbol: '/θ/',
    mouthShape: '上下门牙微张，舌尖轻夹齿缝',
    tip: '舌尖轻抵上下门牙之间微露舌尖，轻柔送气不振声带，别读成 /s/'
  },
  'ð': {
    symbol: '/ð/',
    mouthShape: '舌尖轻伸出齿缝，声带振动',
    tip: '舌尖轻触上下门牙缝隙，送气同时用力振动声带，别读成 /d/ 或 /z/'
  },
  s: {
    symbol: '/s/',
    mouthShape: '上下齿对齐留细隙，嘴角微展',
    tip: '上下齿微合，舌尖贴近上齿龈留细缝，吹出清脆丝丝声，声带不振动'
  },
  z: {
    symbol: '/z/',
    mouthShape: '上下齿对齐留细隙，声带振动',
    tip: '口型舌位与 /s/ 相同，送气同时声带剧烈振动，像蜜蜂振翅'
  },
  'ʃ': {
    symbol: '/ʃ/',
    mouthShape: '双唇噘起微圆，舌面抬起',
    tip: '双唇向前噘起呈小圆弧，舌面抬起靠近硬腭，平稳吐气发出嘘声'
  },
  h: {
    symbol: '/h/',
    mouthShape: '口腔自然张开放松',
    tip: '口腔完全放松，喉咙深处平缓呼气，像冬日哈气取暖，声带不振动'
  },
  'tʃ': {
    symbol: '/tʃ/',
    mouthShape: '双唇突出，瞬间破裂出气',
    tip: '舌尖抵上牙龈后部阻断气流，瞬间爆破带出摩擦嘘声，声带不振动'
  },
  'dʒ': {
    symbol: '/dʒ/',
    mouthShape: '双唇微张微圆，声带振动',
    tip: '舌尖抵上门牙后方，瞬间破裂同时用力振动声带，声音结实浑厚'
  },
  m: {
    symbol: '/m/',
    mouthShape: '双唇紧闭，鼻腔共鸣',
    tip: '双唇闭合封口，声带振动，气流由鼻腔哼出共鸣'
  },
  n: {
    symbol: '/n/',
    mouthShape: '舌尖贴齿龈，鼻腔共鸣',
    tip: '舌尖紧贴上齿龈封住口腔，声带振动走鼻音，词尾贴紧不松开'
  },
  'ŋ': {
    symbol: '/ŋ/',
    mouthShape: '嘴巴微张，舌根闭合走鼻音',
    tip: '舌根向后抬起紧贴软腭闭合，气流从鼻腔共鸣发出，别漏成前鼻音 /n/'
  },
  l: {
    symbol: '/l/',
    mouthShape: '舌尖紧贴上牙门后牙龈',
    tip: '舌尖紧抵上齿龈，词尾发 /l/ 时保持舌尖贴紧不松口太快'
  },
  r: {
    symbol: '/r/',
    mouthShape: '双唇微突收圆，舌尖悬空上卷',
    tip: '舌尖向上向后卷起但不要碰上腭，双唇稍向前突出收圆滑出发音'
  },
  w: {
    symbol: '/w/',
    mouthShape: '双唇收圆突出呈小圆孔',
    tip: '双唇收成小圆孔向前突出，声带振动后迅速滑向后面的元音'
  },
  j: {
    symbol: '/j/',
    mouthShape: '嘴角平咧微笑，舌面贴近硬腭',
    tip: '舌身向上贴近硬腭，嘴角像微笑向两侧平拉，声带振动滑向元音，别读成“衣”'
  }
}

// 高频体验词到核心音素键的确定性映射
const WORD_PHONEME_MAP = {
  // -am / -it / -ot / -ut 词族
  ram: 'æ',
  jam: 'æ',
  yam: 'æ',
  dam: 'æ',
  sit: 'ɪ',
  hit: 'ɪ',
  bit: 'ɪ',
  pit: 'ɪ',
  hot: 'ɒ',
  pot: 'ɒ',
  dot: 'ɒ',
  cot: 'ɒ',
  nut: 'ʌ',
  cut: 'ʌ',
  hut: 'ʌ',
  but: 'ʌ',
  // 每日一句及常见高频词
  every: 'v',
  small: 'l',
  step: 'ɛ',
  makes: 'eɪ',
  make: 'eɪ',
  a: 'eɪ',
  big: 'ɪ',
  adventure: 'v',
  practice: 'æ',
  brings: 'ŋ',
  bring: 'ŋ',
  progress: 'r',
  single: 'ŋ',
  day: 'eɪ',
  the: 'ð',
  sun: 'ʌ',
  is: 'ɪ',
  shining: 'ʃ',
  shine: 'ʃ',
  bright: 'aɪ',
  over: 'oʊ',
  little: 'l',
  bridge: 'dʒ',
  think: 'θ',
  thank: 'θ',
  three: 'θ',
  this: 'ð',
  that: 'ð',
  they: 'ð',
  there: 'ð',
  with: 'θ',
  mouth: 'θ',
  tooth: 'θ',
  teeth: 'θ',
  very: 'v',
  world: 'w',
  water: 'w',
  read: 'iː',
  speak: 'iː',
  tree: 'iː',
  see: 'iː',
  happy: 'æ',
  apple: 'æ',
  can: 'æ',
  have: 'v',
  good: 'ʊ',
  book: 'ʊ',
  school: 'uː',
  morning: 'ŋ',
  english: 'ʃ'
}

const VOICED_TH_WORDS = new Set([
  'the', 'this', 'that', 'these', 'those', 'they', 'them', 'their',
  'there', 'then', 'than', 'though', 'although', 'brother', 'mother',
  'father', 'weather', 'together', 'other', 'another', 'feather', 'gather'
])

function inferPhonemeKeyFromWord(normWord, heardLike = '') {
  if (!normWord) return 'æ'
  const heard = String(heardLike || '').toLowerCase().replace(/[^a-z]/g, '')

  // 若转写听感体现出典型偏误，优先命中对应音素
  if (normWord.includes('th')) {
    return VOICED_TH_WORDS.has(normWord) ? 'ð' : 'θ'
  }
  if (normWord.includes('v') && (heard.includes('w') || !heard.includes('v'))) {
    return 'v'
  }
  if (normWord.includes('sh')) return 'ʃ'
  if (normWord.includes('ch') || normWord.includes('tch')) return 'tʃ'
  if (normWord.includes('ng') || normWord.includes('nk')) return 'ŋ'

  if (WORD_PHONEME_MAP[normWord]) {
    return WORD_PHONEME_MAP[normWord]
  }

  if (/ee|ea/.test(normWord)) return 'iː'
  if (/oo/.test(normWord)) return 'uː'
  if (/ai|ay|[a]_[e]|[a][bcdfghjklmnpqrstvwxyz]e$/.test(normWord)) return 'eɪ'
  if (/igh|ie|[i][bcdfghjklmnpqrstvwxyz]e$/.test(normWord)) return 'aɪ'
  if (/oa|ow$|[o][bcdfghjklmnpqrstvwxyz]e$/.test(normWord)) return 'oʊ'
  if (/ou|ow/.test(normWord)) return 'aʊ'
  if (/oy|oi/.test(normWord)) return 'ɔɪ'
  if (/^r|r/.test(normWord) && heard.includes('l')) return 'r'
  if (/^l|l$/.test(normWord)) return 'l'
  if (/^[bcdfghjklmnpqrstvwxyz]?a[bcdfghjklmnpqrstvwxyz]+$/.test(normWord)) return 'æ'
  if (/^[bcdfghjklmnpqrstvwxyz]?i[bcdfghjklmnpqrstvwxyz]+$/.test(normWord)) return 'ɪ'
  if (/^[bcdfghjklmnpqrstvwxyz]?o[bcdfghjklmnpqrstvwxyz]+$/.test(normWord)) return 'ɒ'
  if (/^[bcdfghjklmnpqrstvwxyz]?u[bcdfghjklmnpqrstvwxyz]+$/.test(normWord)) return 'ʌ'
  if (/^[bcdfghjklmnpqrstvwxyz]?e[bcdfghjklmnpqrstvwxyz]+$/.test(normWord)) return 'ɛ'
  if (normWord.startsWith('w') || normWord.startsWith('wh')) return 'w'
  if (normWord.startsWith('y')) return 'j'
  if (normWord.includes('j')) return 'dʒ'
  if (normWord.includes('z')) return 'z'
  if (normWord.includes('s')) return 's'
  return 'ɛ'
}

/**
 * 为单个错词解析音素符号与 39 音素口型纠正要点
 */
export function resolveMissedWordPhonemeHint(wordDisplay, heardLike = '') {
  const cleanDisplay = String(wordDisplay || '').trim()
  const norm = cleanDisplay.toLowerCase().replace(/[^a-z]/g, '')
  const key = inferPhonemeKeyFromWord(norm, heardLike)
  const rule = PHONEME_MOUTH_RULES[key] || PHONEME_MOUTH_RULES['ɛ']
  return {
    word: cleanDisplay || norm,
    norm,
    phonemeKey: key,
    symbol: rule.symbol,
    mouthShape: rule.mouthShape,
    tip: rule.tip,
    heardLike: heardLike || ''
  }
}

/**
 * 为整句提供静态重点音素示范（用于审核态、降级态及 idle 提示骨架）
 */
export function getSentenceDemoHint(sentenceEn) {
  const words = String(sentenceEn || '')
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z']/g, ''))
    .filter((w) => w.length >= 2)

  // 优先挑出高辨识度发音词（如 th / v / sh / 长短元音）
  const priority =
    words.find((w) => /th|sh|ch|ng|v/i.test(w)) ||
    words.find((w) => WORD_PHONEME_MAP[w.toLowerCase()]) ||
    words[0] ||
    'step'

  return resolveMissedWordPhonemeHint(priority)
}

/**
 * 收口卡 1 行个体化引导语（将刚测出的 1–2 个错词音素带入，无诱导违禁词）
 */
export function buildClosingGuidanceText(missedHints = [], fallbackHint = null) {
  const uniqueSymbols = []
  ;(Array.isArray(missedHints) ? missedHints : []).forEach((item) => {
    if (item?.symbol && !uniqueSymbols.includes(item.symbol)) {
      uniqueSymbols.push(item.symbol)
    }
  })

  if (uniqueSymbols.length > 0) {
    const picked = uniqueSymbols.slice(0, 2).join('、')
    return `刚测出 ${picked} 易读混，网页版有 3D 舌位示范与专项跟读，可前往网页版继续练`
  }

  if (fallbackHint?.symbol) {
    return `重点留意 ${fallbackHint.symbol} 口型发声，网页版有 3D 舌位示范与专项跟读，可前往网页版继续练`
  }

  return '网页版有 3D 舌位示范与专项跟读练习，可前往网页版继续练'
}
