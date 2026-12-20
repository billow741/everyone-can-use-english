// 阳光桥少儿英语 · Open-Phonics 自然拼读 7 阶核心服务
// 涵盖 7 个进阶阶段、150 节循序递进课程、97 个拼读音素/字母组合、1,236 个分级可解码词

export interface PhonicsPhaseMeta {
  id: number;
  title: string;
  titleZh: string;
  subtitle: string;
  lessonRange: string;
  description: string;
  descriptionZh: string;
  emoji: string;
  color: string;
  accentBorder: string;
  badgeBg: string;
  ageBadge: string;
}

export interface PhonicsSound {
  symbol: string;
  pronounced: string;
  asIn: string;
  type: string;
  lesson: number;
  note: string | null;
  ipaSlug?: string;
}

import { playPhonemeSound, hasPhonemeAudio } from "./phoneme-data";
import { playStandardTts } from "./phonetics-coach";

export interface PhonicsLesson {
  id: number;
  title: string;
  target: string;
  phase: number;
}

export interface PhonicsWord {
  word: string;
  phase: number;
  lesson: number;
  sounds: string[];
  note?: string;
  translation?: string;
}

export interface OpenPhonicsCatalog {
  source: string;
  license: string;
  exported: string;
  stats: {
    words: number;
    sounds: number;
    phases: number;
    lessons: number;
  };
  phases: Array<{
    id: number;
    title: string;
    subtitle: string;
    lessonRange: string;
    description: string;
  }>;
  sounds: PhonicsSound[];
  lessons: PhonicsLesson[];
  words: PhonicsWord[];
}

export const PHONICS_PHASES_META: PhonicsPhaseMeta[] = [
  {
    id: 1,
    title: "Phase 1: Foundation",
    titleZh: "第 1 阶：拼读启蒙基石",
    subtitle: "Lessons 1-20 · 10 个首批核心音",
    lessonRange: "1-20",
    description: "The reading journey begins here. Introduces the first 10 sounds and teaches blending — the core skill of sounding out words.",
    descriptionZh: "自然拼读探索的第一步！认识前 10 个最基础字母音（m, s, a, t, r...），掌握声音滑拼（Blending）核心秘诀。",
    emoji: "🌱",
    color: "from-amber-500/20 via-orange-500/15 to-yellow-500/20",
    accentBorder: "border-amber-400/60",
    badgeBg: "bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/50",
    ageBadge: "适合 3~5 岁零基础",
  },
  {
    id: 2,
    title: "Phase 2: Building",
    titleZh: "第 2 阶：长元音与筑基",
    subtitle: "Lessons 21-40 · 基础字母与视觉词",
    lessonRange: "21-40",
    description: "Doubles sound knowledge and introduces digraphs, long vowels, and sight words. Sentences become longer.",
    descriptionZh: "音素量翻倍！引入基础长元音（ā, ō）、双字母组合（sh）与核心视觉高频词，迈出自主拼词大步。",
    emoji: "🧱",
    color: "from-emerald-500/20 via-teal-500/15 to-cyan-500/20",
    accentBorder: "border-emerald-400/60",
    badgeBg: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/50",
    ageBadge: "适合 4~6 岁拼读初阶",
  },
  {
    id: 3,
    title: "Phase 3: Expanding",
    titleZh: "第 3 阶：辅音拓展与卷舌音",
    subtitle: "Lessons 41-75 · 22 个丰富音素",
    lessonRange: "41-75",
    description: "The longest phase, introducing all remaining single letter sounds, digraphs, and r-controlled vowels.",
    descriptionZh: "单阶段音素最多！解锁 ch、ing、卷舌音家族（ar, er, ir, ur）与双写 oo，阅读词汇量呈爆发式增长。",
    emoji: "🚀",
    color: "from-blue-500/20 via-indigo-500/15 to-cyan-500/20",
    accentBorder: "border-blue-400/60",
    badgeBg: "bg-blue-500/15 text-blue-800 dark:text-blue-200 border-blue-400/50",
    ageBadge: "适合 5~7 岁拼读进阶",
  },
  {
    id: 4,
    title: "Phase 4: Vowel Teams",
    titleZh: "第 4 阶：双元音战队",
    subtitle: "Lessons 76-88 · 元音结伴发长音",
    lessonRange: "76-88",
    description: "Introduces vowel team spellings — pairs of letters that make one vowel sound together.",
    descriptionZh: "攻克“元音两两结伴走，前一个发长音”神法则（ea, ee, oa, ay, ai），见词拼读更自信！",
    emoji: "⚡",
    color: "from-purple-500/20 via-violet-500/15 to-pink-500/20",
    accentBorder: "border-purple-400/60",
    badgeBg: "bg-purple-500/15 text-purple-800 dark:text-purple-200 border-purple-400/50",
    ageBadge: "适合 6~8 岁自主阅读",
  },
  {
    id: 5,
    title: "Phase 5: Patterns & Rules",
    titleZh: "第 5 阶：特殊拼读与避坑规则",
    subtitle: "Lessons 89-100 · 强化常见拼写盲区",
    lessonRange: "89-100",
    description: "Introduces diphthongs, additional digraphs, short-oo, and unvoiced th.",
    descriptionZh: "补齐拼读版图中的关键拼图：ou、or、ck 词尾、清音 th（如 math）、短音 ŏŏ（如 book）。",
    emoji: "🧩",
    color: "from-rose-500/20 via-pink-500/15 to-orange-500/20",
    accentBorder: "border-rose-400/60",
    badgeBg: "bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-400/50",
    ageBadge: "适合 6~9 岁流利表达",
  },
  {
    id: 6,
    title: "Phase 6: Blends & Advanced",
    titleZh: "第 6 阶：辅音连缀与高级词缀",
    subtitle: "Lessons 101-125 · 辅音成串与过去式",
    lessonRange: "101-125",
    description: "Consonant blends, advanced vowel patterns, silent letters, -ed suffix, soft c/g rules.",
    descriptionZh: "攻破复合辅音（bl, cl, str）、静音词（kn, wr）、过去式 -ed 三种变音及 c/g 软音法则，突破长词难关。",
    emoji: "🧗",
    color: "from-amber-600/20 via-rose-600/15 to-orange-600/20",
    accentBorder: "border-amber-500/60",
    badgeBg: "bg-amber-600/15 text-amber-900 dark:text-amber-200 border-amber-500/50",
    ageBadge: "适合 7~10 岁进阶阅读",
  },
  {
    id: 7,
    title: "Phase 7: Mastery",
    titleZh: "第 7 阶：拼读巅峰大通关",
    subtitle: "Lessons 126-150 · 多辅音串与复合后缀",
    lessonRange: "126-150",
    description: "Remaining blends, silent letter patterns, double consonants, common suffixes, syllable types.",
    descriptionZh: "冲顶自然拼读终点站！掌握多辅音连缀（spr, scr, squ）、-tion/-sion 词尾、双写规则及音节切分，轻松拿下任何大词！",
    emoji: "👑",
    color: "from-yellow-500/20 via-amber-500/15 to-orange-500/20",
    accentBorder: "border-yellow-400/60",
    badgeBg: "bg-yellow-500/15 text-yellow-900 dark:text-yellow-200 border-yellow-400/50",
    ageBadge: "适合 8~12 岁全能通关",
  },
];

// Open-Phonics 音素与 SunnyBridge 39 国际音标 (IPA) 的对照映射表
export const SOUND_TO_IPA_MAP: Record<string, string> = {
  m: "m",
  s: "s",
  a: "ae", // /æ/
  "ē": "i_long", // /iː/
  t: "t",
  r: "r",
  d: "d",
  i: "ih", // /ɪ/
  th: "dh", // /ð/ (voiced)
  c: "k",
  o: "ah", // /ɑ/
  n: "n",
  f: "f",
  u: "wedge", // /ʌ/
  l: "l",
  w: "w",
  g: "g",
  sh: "sh", // /ʃ/
  "ā": "ey", // /eɪ/
  h: "h",
  k: "k",
  "ō": "ow", // /oʊ/
  v: "v",
  p: "p",
  ar: "ar", // /ɑːr/
  ch: "ch", // /tʃ/
  e: "eh", // /ɛ/
  b: "b",
  ing: "ng", // /ŋ/
  "ī": "ay", // /aɪ/
  y: "j", // /j/
  er: "er", // /ɜ/
  ir: "er",
  ur: "er",
  oo: "u_long", // /uː/
  j: "jh", // /dʒ/
  wh: "w",
  "ȳ": "ay",
  "ū": "u_long",
  qu: "k",
  x: "k",
  z: "z",
  ea: "i_long",
  ee: "i_long",
  oa: "ow",
  ay: "ey",
  ai: "ey",
  ou: "aw_dip",
  or: "or", // /ɔːr/
  ck: "k",
  "th (unvoiced)": "th", // /θ/
  "ŏŏ": "uh", // /ʊ/
  "ow (cow)": "aw_dip",
  "ow (snow)": "ow",
  oi: "oy",
  oy: "oy",
  aw: "aw",
  all: "aw",
  igh: "ay",
  ew: "u_long",
  "soft c": "s",
  "soft g": "jh",
  "-tion": "sh",
  "-sion": "sh",
};

let cachedCatalog: OpenPhonicsCatalog | null = null;
let catalogLoadingPromise: Promise<OpenPhonicsCatalog> | null = null;

// 加载 Open-Phonics 词库数据
export async function getOpenPhonicsCatalog(): Promise<OpenPhonicsCatalog> {
  if (cachedCatalog) return cachedCatalog;
  if (catalogLoadingPromise) return catalogLoadingPromise;

  catalogLoadingPromise = fetch("/assets/phonics/open-phonics-catalog.json")
    .then((res) => {
      if (!res.ok) {
        throw new Error(`Failed to load open-phonics catalog: ${res.statusText}`);
      }
      return res.json();
    })
    .then((data: OpenPhonicsCatalog) => {
      // 丰富 sounds 的 ipaSlug
      data.sounds = data.sounds.map((s) => ({
        ...s,
        ipaSlug: SOUND_TO_IPA_MAP[s.symbol] || undefined,
      }));
      cachedCatalog = data;
      return data;
    });

  return catalogLoadingPromise;
}

// 获取某个阶段的元数据
export function getPhaseMeta(phaseId: number): PhonicsPhaseMeta {
  return (
    PHONICS_PHASES_META.find((p) => p.id === phaseId) || PHONICS_PHASES_META[0]
  );
}

// 根据筛选条件获取单词列表
export async function getPhonicsWords(options?: {
  phaseId?: number;
  soundSymbol?: string;
  searchKeyword?: string;
  limit?: number;
}): Promise<PhonicsWord[]> {
  const catalog = await getOpenPhonicsCatalog();
  let list = catalog.words;

  if (options?.phaseId && options.phaseId > 0) {
    list = list.filter((w) => w.phase === options.phaseId);
  }

  if (options?.soundSymbol) {
    const sym = options.soundSymbol.toLowerCase();
    list = list.filter((w) =>
      w.sounds.some((s) => s.toLowerCase() === sym)
    );
  }

  if (options?.searchKeyword) {
    const kw = options.searchKeyword.toLowerCase().trim();
    list = list.filter(
      (w) =>
        w.word.toLowerCase().includes(kw) ||
        w.sounds.some((s) => s.toLowerCase().includes(kw)) ||
        (w.note && w.note.toLowerCase().includes(kw))
    );
  }

  if (options?.limit && options.limit > 0) {
    return list.slice(0, options.limit);
  }

  return list;
}

// 根据单词查询其在 1236 自然拼读词库中的详细元数据（用于生词本、纠音舱和音标工坊打通）
export async function findPhonicsWord(wordStr: string): Promise<PhonicsWord | null> {
  if (!wordStr) return null;
  const clean = wordStr.trim().toLowerCase();
  const catalog = await getOpenPhonicsCatalog();
  return catalog.words.find((w) => w.word.toLowerCase() === clean) || null;
}

// 同步查找单词（若词库已缓存）
export function findPhonicsWordSync(wordStr: string): PhonicsWord | null {
  if (!wordStr || !cachedCatalog) return null;
  const clean = wordStr.trim().toLowerCase();
  return cachedCatalog.words.find((w) => w.word.toLowerCase() === clean) || null;
}

// 关联查询：根据 39 国际音标的 slug 获取对应自然拼读词库的可解码词
export async function getDecodableWordsForIpaSlug(
  ipaSlug: string,
  limit: number = 24
): Promise<PhonicsWord[]> {
  const catalog = await getOpenPhonicsCatalog();

  // 找到所有映射到该 ipaSlug 的 sound symbols
  const matchingSymbols = new Set<string>();
  for (const [symbol, slug] of Object.entries(SOUND_TO_IPA_MAP)) {
    if (slug === ipaSlug) {
      matchingSymbols.add(symbol.toLowerCase());
    }
  }

  if (matchingSymbols.size === 0) return [];

  // 从 1236 个词库中找出包含这些音素的单词
  // 联动推荐剔除专有名词（首字母大写，如 Sam）与超低频词（如 mast 桅杆）
  const LINKAGE_BLOCKLIST = new Set(["mast"]);
  const results = catalog.words.filter(
    (w) =>
      w.word === w.word.toLowerCase() &&
      !LINKAGE_BLOCKLIST.has(w.word.toLowerCase()) &&
      w.sounds.some((s) => matchingSymbols.has(s.toLowerCase()))
  );

  return results.slice(0, limit);
}

// 按字母组合（如 qu、x、wh）取可解码词：词的音素积木里必须含该组合单元
export async function getDecodableWordsForGrapheme(
  grapheme: string,
  limit: number = 24
): Promise<PhonicsWord[]> {
  const catalog = await getOpenPhonicsCatalog();
  const LINKAGE_BLOCKLIST = new Set(["mast"]);
  const results = catalog.words.filter(
    (w) =>
      w.word === w.word.toLowerCase() &&
      !LINKAGE_BLOCKLIST.has(w.word.toLowerCase()) &&
      w.sounds.some((s) => s.toLowerCase() === grapheme.toLowerCase())
  );
  return results.slice(0, limit);
}

// 获取某一阶段所有的音素 (Sounds)，若 phaseId <= 0 则获取全库全部音素
export async function getSoundsByPhase(phaseId: number): Promise<PhonicsSound[]> {
  const catalog = await getOpenPhonicsCatalog();
  if (!phaseId || phaseId <= 0) {
    return catalog.sounds;
  }
  const lessonsInPhase = new Set(
    catalog.lessons.filter((l) => l.phase === phaseId).map((l) => l.id)
  );

  return catalog.sounds.filter((s) => lessonsInPhase.has(s.lesson));
}

// 自然拼读字母/组合到国际音标标准音标符号 (IPA) 的对照表
export const PHONICS_TOKEN_TO_IPA_MAP: Record<string, string> = {
  s: "s",
  i: "ɪ",
  t: "t",
  a: "æ",
  m: "m",
  r: "r",
  d: "d",
  c: "k",
  k: "k",
  o: "ɑ",
  n: "n",
  f: "f",
  u: "ʌ",
  l: "l",
  w: "w",
  g: "g",
  h: "h",
  v: "v",
  p: "p",
  b: "b",
  z: "z",
  j: "dʒ",
  e: "ɛ",
  y: "j",
  th: "ð",
  "th (unvoiced)": "θ",
  sh: "ʃ",
  ch: "tʃ",
  ck: "k",
  wh: "w",
  qu: "kw",
  x: "ks",
  ing: "ŋ",
  "ā": "eɪ",
  "ē": "iː",
  "ī": "aɪ",
  "ō": "oʊ",
  "ū": "uː",
  "ȳ": "aɪ",
  ee: "iː",
  ea: "iː",
  ai: "eɪ",
  ay: "eɪ",
  oa: "oʊ",
  oo: "uː",
  "ŏŏ": "ʊ",
  ar: "ɑː",
  er: "ɜː",
  ir: "ɜː",
  ur: "ɜː",
  or: "ɔː",
  ou: "aʊ",
  ow: "aʊ",
  "ow (cow)": "aʊ",
  "ow (snow)": "oʊ",
  oi: "ɔɪ",
  oy: "ɔɪ",
  aw: "ɔː",
  all: "ɔː",
  igh: "aɪ",
  ew: "uː",
  "soft c": "s",
  "soft g": "dʒ",
  "-tion": "ʃən",
  "-sion": "ʃən",
  bl: "bl",
  cl: "kl",
  fl: "fl",
  gl: "gl",
  pl: "pl",
  sl: "sl",
  br: "br",
  cr: "kr",
  dr: "dr",
  fr: "fr",
  gr: "gr",
  pr: "pr",
  tr: "tr",
  sm: "sm",
  sn: "sn",
  sp: "sp",
  st: "st",
  sw: "sw",
  str: "str",
  spr: "spr",
  spl: "spl",
  scr: "skr",
  squ: "skw",
  nd: "nd",
  nk: "ŋk",
  nt: "nt",
  mp: "mp",
  ft: "ft",
  lt: "lt",
  lk: "lk",
  lp: "lp",
  sk: "sk",
};

// 积木符号的界面展示名：内部区分清浊的 'th (unvoiced)' 只显 'th'
export function displayPhonicsToken(token: string): string {
  return token.replace(/\s*\(unvoiced\)$/, "");
}

// 获取拼读积木的标准音标字符串 (例如 s -> /s/, i -> /ɪ/, t -> /t/)
export function getPhonicsTokenIpa(token: string): string {
  if (!token) return "";
  const key = token.trim();
  const lower = key.toLowerCase();
  const mapped = PHONICS_TOKEN_TO_IPA_MAP[key] || PHONICS_TOKEN_TO_IPA_MAP[lower];
  if (mapped) return `/${mapped}/`;
  return `/${token}/`;
}

// 播放纯正单个音素/积木的原厂真人录音 (严禁播放字母名称音如 es, eye, tee)
export async function playPhonicsTokenSound(token: string): Promise<void> {
  if (!token) return;
  const clean = token.trim();
  const lower = clean.toLowerCase();

  // 1. 如果该音素或二合字母直接匹配真人原厂录音库 (如 's', 'i', 't', 'sh', 'ch', 'ee', 'ar')
  if (hasPhonemeAudio(clean)) {
    await playPhonemeSound(clean);
    return;
  }
  if (hasPhonemeAudio(lower)) {
    await playPhonemeSound(lower);
    return;
  }

  // 2. 如果在 SOUND_TO_IPA_MAP 中存在映射 (如 'soft c', '-tion', 'a', 'ē')
  const mappedIpa = SOUND_TO_IPA_MAP[clean] || SOUND_TO_IPA_MAP[lower];
  if (mappedIpa && hasPhonemeAudio(mappedIpa)) {
    await playPhonemeSound(mappedIpa);
    return;
  }

  // 3. 处理辅音连缀组合 (如 'bl', 'cl', 'fl', 'sp', 'st', 'str', 'spr')
  // 逐个发对应辅音的原声音素，形成顺滑连贯过渡
  const blendChars = lower.split("");
  const allCharsHaveAudio = blendChars.every((ch) => hasPhonemeAudio(ch));
  if (allCharsHaveAudio && blendChars.length > 1) {
    for (const ch of blendChars) {
      await playPhonemeSound(ch);
      await new Promise((r) => setTimeout(r, 80));
    }
    return;
  }

  // 4. 罕见音素兜底
  playPhonicsWordSound(clean, 0.85);
}

// 播放完整自然拼读单词 (如 'sit', 'cat', 'black') 的连读发音 (锁定 Sonia 纯正英音示范)
export function playPhonicsWordSound(
  word: string,
  options?: { rate?: string; voice?: string }
): Promise<void> {
  return playStandardTts(word, {
    voice: options?.voice || "en-GB-SoniaNeural",
    rate: options?.rate || "-5%",
  });
}

// 统一拼读发音入口 (自动判断：单音素走真人纯音素库，整词走 Sonia 标准英音)
export function playPhonicsSound(text: string, rate: number = 0.85): Promise<void> {
  if (!text) return Promise.resolve();
  const clean = text.trim();
  // 如果是单个音素（长度 <= 3 或者是已知的拼读符号），优先调用纯音素发音，避免读出英文字母名
  if (
    clean.length <= 3 ||
    hasPhonemeAudio(clean) ||
    clean in SOUND_TO_IPA_MAP ||
    clean in PHONICS_TOKEN_TO_IPA_MAP
  ) {
    return playPhonicsTokenSound(clean);
  }
  // 否则作为整词发音 (锁定 Sonia)
  return playPhonicsWordSound(clean, { rate: "-5%", voice: "en-GB-SoniaNeural" });
}

// 判断音素是否为元音核心（包括单短元音、长元音、二合元音、双元音及卷舌元音）
export function isPhonicsVowel(token: string): boolean {
  if (!token) return false;
  const clean = token.trim().toLowerCase().replace(/[^a-zāēīōū]/g, "");
  const VOWEL_SET = new Set([
    "a", "e", "i", "o", "u", "y",
    "ai", "ay", "ee", "ea", "ey", "ie", "igh", "oa", "oe", "ow", "ou",
    "oo", "oi", "oy", "ue", "ew", "ui", "aw", "au",
    "ar", "er", "ir", "or", "ur", "air", "are", "ear", "eer", "oor", "ure", "oar",
    "ā", "ē", "ī", "ō", "ū", "schwa", "@"
  ]);
  if (VOWEL_SET.has(clean)) return true;
  if (/^[aeiouāēīōū]/.test(clean) && !clean.startsWith("qu")) return true;
  return false;
}

// 判断音素是否为二合字母或多字母音素（对应自然拼读教学法中的 Sound Bar 标记 ▬▬）
export function isDigraphOrMultiLetter(token: string): boolean {
  if (!token) return false;
  const clean = token.trim().replace(/[^a-zA-Z]/g, "");
  return clean.length >= 2;
}



// 真实计数：仅用已掌握音素集合就能完整拼出的词数（2026-11-07 取代 ×32 估算）
export async function countDecodableWithMastered(
  masteredSlugs: Set<string>
): Promise<number> {
  if (masteredSlugs.size === 0) return 0;
  const catalog = await getOpenPhonicsCatalog();
  let n = 0;
  for (const w of catalog.words) {
    if (!w.sounds || w.sounds.length === 0) continue;
    const ok = w.sounds.every((sym) => {
      const slug =
        SOUND_TO_IPA_MAP[sym] || SOUND_TO_IPA_MAP[sym.toLowerCase()];
      return !!slug && masteredSlugs.has(slug);
    });
    if (ok) n++;
  }
  return n;
}
