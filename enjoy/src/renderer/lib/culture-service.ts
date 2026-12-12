import {
  getApiBase,
  getPhonemeAuthHeaders,
  getPhonemeUserId,
} from "./phoneme-cloud-sync";

export interface CultureKeyword {
  word: string;
  ipa: string;
  zh: string;
}

export interface CultureQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface CultureSlide {
  id: string;
  rawId: string;
  title: string;
  titleZh: string;
  region: string;
  stamp: string;
  tagline: string;
  intro: string;
  contentEn: string;
  contentZh: string;
  imageUrl: string;
  keyWords: CultureKeyword[];
  quiz: CultureQuiz;
}

export interface CultureCatalog {
  version: string;
  totalCount: number;
  slides: CultureSlide[];
}

/**
 * D1 双章护照：
 * - readingStamps：阅读章，小测全部答对得（旧版 collectedStamps 即此章，迁移时整体并入）
 * - pronunciationStamps：发音章，本站任一句跟读真实评测分 ≥75 得（模拟分不计，调用方排除）
 * - collectedStamps：两章并集，保留给旧调用方（列表已打卡/续读/section 进度）
 * - pronunciationBest：每站跟读最高真实分（只升不降）
 */
export interface UserPassport {
  collectedStamps: string[];
  readingStamps: string[];
  pronunciationStamps: string[];
  pronunciationBest: Record<string, number>;
  quizPassedSlides: string[];
  totalCoins: number;
  updatedAt: number;
}

const PASSPORT_KEY = "sunnybridge_culture_passport_v1";
export const PRONUNCIATION_STAMP_THRESHOLD = 75;
let cachedCultureCatalog: CultureCatalog | null = null;

export async function getCultureCatalog(): Promise<CultureCatalog> {
  if (cachedCultureCatalog) return cachedCultureCatalog;
  try {
    const res = await fetch("/assets/tmm/culture/tmm_culture_catalog.json");
    if (!res.ok) throw new Error("Failed to load culture catalog");
    const data = await res.json();
    cachedCultureCatalog = data;
    return data;
  } catch (err) {
    console.error("Error loading culture catalog:", err);
    return { version: "1.0.0", totalCount: 0, slides: [] };
  }
}

export async function getCultureSlideById(id: string): Promise<CultureSlide | null> {
  const catalog = await getCultureCatalog();
  return catalog.slides.find((s) => s.id === id || s.rawId === id) || null;
}

const uniqStrings = (v: unknown): string[] =>
  Array.isArray(v)
    ? Array.from(new Set(v.filter((x): x is string => typeof x === "string" && !!x)))
    : [];

/** 归一任意来源（旧本地/云端）的护照：旧 collectedStamps 视为阅读章。 */
export function normalizePassport(raw: unknown): UserPassport {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const reading = uniqStrings(r.readingStamps);
  const legacy = uniqStrings(r.collectedStamps);
  const quizPassed = uniqStrings(r.quizPassedSlides);
  for (const id of [...legacy, ...quizPassed]) {
    if (!reading.includes(id)) reading.push(id);
  }
  const pronunciation = uniqStrings(r.pronunciationStamps);
  const best: Record<string, number> = {};
  if (r.pronunciationBest && typeof r.pronunciationBest === "object") {
    for (const [k, v] of Object.entries(r.pronunciationBest as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v)) best[k] = v;
    }
  }
  for (const id of pronunciation) {
    if (!(id in best)) best[id] = PRONUNCIATION_STAMP_THRESHOLD;
  }
  return {
    collectedStamps: Array.from(new Set([...reading, ...pronunciation])),
    readingStamps: reading,
    pronunciationStamps: pronunciation,
    pronunciationBest: best,
    quizPassedSlides: quizPassed.length ? quizPassed : [...reading],
    totalCoins:
      typeof r.totalCoins === "number" && Number.isFinite(r.totalCoins)
        ? Math.max(0, Math.floor(r.totalCoins))
        : 0,
    updatedAt:
      typeof r.updatedAt === "number" && Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
  };
}

/**
 * 合并策略（本地迁移 + 云同步共用，单调不回退）：
 * 章集合取并集、每站最高分取大、金币取大（防多设备重复发币叠加）、updatedAt 取大。
 * 任何一端已得的章永不丢失；删章不在产品语义内。
 */
export function mergePassports(a: UserPassport, b: UserPassport): UserPassport {
  const best: Record<string, number> = { ...a.pronunciationBest };
  for (const [k, v] of Object.entries(b.pronunciationBest)) {
    best[k] = Math.max(best[k] ?? 0, v);
  }
  return normalizePassport({
    readingStamps: [...a.readingStamps, ...b.readingStamps],
    pronunciationStamps: [...a.pronunciationStamps, ...b.pronunciationStamps],
    pronunciationBest: best,
    quizPassedSlides: [...a.quizPassedSlides, ...b.quizPassedSlides],
    totalCoins: Math.max(a.totalCoins, b.totalCoins),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  });
}

export function getUserPassport(): UserPassport {
  try {
    const raw = localStorage.getItem(PASSPORT_KEY);
    if (raw) return normalizePassport(JSON.parse(raw));
  } catch (err) {
    console.error("Failed to read user passport:", err);
  }
  return normalizePassport(null);
}

function savePassport(pass: UserPassport): UserPassport {
  const normalized = normalizePassport({ ...pass, updatedAt: Date.now() });
  try {
    localStorage.setItem(PASSPORT_KEY, JSON.stringify(normalized));
  } catch (e) {
    console.error("Failed to save passport:", e);
  }
  void pushPassportToCloud(normalized);
  return normalized;
}

/** 阅读章：小测全部答对。首次得章 +10 金币。 */
export function recordReadingStamp(slideId: string, bonusCoins = 10): UserPassport {
  const pass = getUserPassport();
  if (!pass.readingStamps.includes(slideId)) {
    pass.readingStamps.push(slideId);
    pass.totalCoins += bonusCoins;
  }
  if (!pass.quizPassedSlides.includes(slideId)) pass.quizPassedSlides.push(slideId);
  return savePassport(pass);
}

/** 兼容旧调用名（语义即阅读章）。 */
export const recordPassportStamp = recordReadingStamp;

/**
 * 发音章：本站任一句跟读真实分 ≥75 得，首次 +10 金币；最高分只升不降。
 * 调用方必须先排除模拟评测（evaluationSource === "simulated-fallback"）。
 * earned=true 表示本次新得发音章。
 */
export function recordPronunciationStamp(
  slideId: string,
  score: number,
  bonusCoins = 10
): { passport: UserPassport; earned: boolean } {
  const pass = getUserPassport();
  if (!Number.isFinite(score)) return { passport: pass, earned: false };
  const prevBest = pass.pronunciationBest[slideId] ?? 0;
  if (score > prevBest) pass.pronunciationBest[slideId] = Math.round(score);
  let earned = false;
  if (score >= PRONUNCIATION_STAMP_THRESHOLD && !pass.pronunciationStamps.includes(slideId)) {
    pass.pronunciationStamps.push(slideId);
    pass.totalCoins += bonusCoins;
    earned = true;
  }
  if (score > prevBest || earned) return { passport: savePassport(pass), earned };
  return { passport: pass, earned };
}

// ================= D1 护照上云（服务端未部署时静默回落本地） =================

const passportHeaders = (json = false): Record<string, string> => ({
  Accept: "application/json",
  ...(json ? { "Content-Type": "application/json" } : {}),
  ...getPhonemeAuthHeaders(getPhonemeUserId()),
});

async function pushPassportToCloud(pass: UserPassport): Promise<void> {
  try {
    await fetch(`${getApiBase()}/api/v1/culture/passport`, {
      method: "POST",
      headers: passportHeaders(true),
      body: JSON.stringify({ user_id: getPhonemeUserId(), passport: pass }),
    });
  } catch {
    // 离线/服务端未上线：本地已存，下次 syncPassportWithCloud 再合并上送
  }
}

/**
 * 进漫游页时调用：拉云端 → 与本地合并（并集/取大）→ 写回本地 → 合并结果上送。
 * 旧本地护照（只有 collectedStamps）经 normalize 自动迁为阅读章并随合并上云，
 * 本地 key 不变、无需一次性迁移脚本；换设备登录同账号即恢复。
 * 服务端未部署（404/网络错）时原样返回本地护照，不影响使用。
 */
export async function syncPassportWithCloud(): Promise<UserPassport> {
  const local = getUserPassport();
  try {
    const userId = getPhonemeUserId();
    const res = await fetch(
      `${getApiBase()}/api/v1/culture/passport?user_id=${encodeURIComponent(userId)}`,
      { method: "GET", headers: passportHeaders() }
    );
    if (!res.ok) return local;
    const data = await res.json();
    const cloud = normalizePassport(data?.passport ?? data);
    const merged = mergePassports(local, cloud);
    try {
      localStorage.setItem(PASSPORT_KEY, JSON.stringify(merged));
    } catch {}
    void pushPassportToCloud(merged);
    return merged;
  } catch {
    return local;
  }
}

// ================= D2 主题路线（轻量版：有序推荐，不锁站） =================

export interface CultureRoute {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  slideIds: string[];
}

export const CULTURE_ROUTES: CultureRoute[] = [
  {
    id: "london-england",
    title: "伦敦与英格兰一日",
    subtitle: "从大伦敦出发，一路向南到巨石阵",
    icon: "🏰",
    slideIds: ["cul_7001", "cul_8001", "cul_3002", "cul_3009", "cul_20004", "cul_20009", "cul_7004", "cul_7003"],
  },
  {
    id: "british-legends",
    title: "英国故事与传说",
    subtitle: "罗宾汉、尼斯湖水怪与巨人堤道",
    icon: "🐉",
    slideIds: ["cul_20003", "cul_20002", "cul_20008", "cul_8011", "cul_8012", "cul_7002", "cul_7005", "cul_20001"],
  },
  {
    id: "literary-giants",
    title: "文学巨匠之旅",
    subtitle: "莎士比亚到罗尔德·达尔",
    icon: "📚",
    slideIds: ["cul_12001", "cul_12009", "cul_12002", "cul_12003", "cul_12004", "cul_12006", "cul_12005", "cul_12008"],
  },
  {
    id: "food-table",
    title: "餐桌上的英美",
    subtitle: "下午茶、炸鱼薯条与热狗",
    icon: "🫖",
    slideIds: ["cul_3002", "cul_3001", "cul_3003", "cul_3008", "cul_3004", "cul_3005", "cul_3006", "cul_3007"],
  },
  {
    id: "american-legends",
    title: "美国传奇之旅",
    subtitle: "帝国大厦、黄石与硅谷",
    icon: "🗽",
    slideIds: ["cul_1007", "cul_4004", "cul_4005", "cul_8006", "cul_8004", "cul_5007", "cul_7009", "cul_7010"],
  },
  {
    id: "stage-screen-festival",
    title: "舞台银幕与节庆",
    subtitle: "披头士、爱丁堡艺术节与板球",
    icon: "🎭",
    slideIds: ["cul_4002", "cul_4006", "cul_4009", "cul_4010", "cul_4008", "cul_1003", "cul_4007", "cul_4001"],
  },
];

/** 路线进度：以阅读章计完成站数；next 为路线内下一未读站。 */
export function getRouteProgress(
  route: CultureRoute,
  passport: UserPassport
): { done: number; total: number; nextId: string | null; pronunciationDone: number } {
  const reading = new Set(passport.readingStamps);
  const pron = new Set(passport.pronunciationStamps);
  const done = route.slideIds.filter((id) => reading.has(id)).length;
  const pronunciationDone = route.slideIds.filter((id) => pron.has(id)).length;
  const nextId = route.slideIds.find((id) => !reading.has(id)) ?? null;
  return { done, total: route.slideIds.length, nextId, pronunciationDone };
}

// ================= D2 难度标 / region 归一 / 重名区分 =================

export type CultureDifficulty = "L1" | "L2" | "L3";

/**
 * 难度按正文自动分：平均句长 + 长词（≥8 字母）占比。
 * 79 站实测分布 L1 32 / L2 33 / L3 14。
 */
export function getSlideDifficulty(slide: CultureSlide): CultureDifficulty {
  const words: string[] = slide.contentEn.match(/[A-Za-z']+/g) || [];
  if (words.length === 0) return "L1";
  const sentences = slide.contentEn.split(/[.!?]+/).filter((s) => s.trim()).length || 1;
  const avgSentence = words.length / sentences;
  const longRatio = words.filter((w) => w.length >= 8).length / words.length;
  const score = avgSentence + longRatio * 40;
  if (score < 20) return "L1";
  if (score < 24) return "L2";
  return "L3";
}

export const DIFFICULTY_LABEL: Record<CultureDifficulty, string> = {
  L1: "L1 入门",
  L2: "L2 进阶",
  L3: "L3 挑战",
};

/** region 归一：国家 · 主题类别（原 52 站笼统「历史文化」与细粒度地名统一口径）。 */
const REGION_CATEGORY_BY_ID: Record<string, string> = {
  cul_1001: "地标建筑", cul_1002: "地标建筑", cul_1003: "艺术娱乐", cul_1004: "历史人文",
  cul_1005: "艺术娱乐", cul_1006: "艺术娱乐", cul_1007: "地标建筑", cul_1008: "艺术娱乐",
  cul_20001: "民俗节庆", cul_20002: "故事传说", cul_20003: "故事传说", cul_20004: "民俗节庆",
  cul_20005: "民俗节庆", cul_20006: "艺术娱乐", cul_20007: "生活风尚", cul_20008: "故事传说",
  cul_20009: "艺术娱乐", cul_20010: "生活风尚", cul_20011: "历史人文", cul_20012: "民俗节庆",
  cul_3001: "美食生活", cul_3002: "美食生活", cul_3003: "美食生活", cul_3004: "美食生活",
  cul_3005: "美食生活", cul_3006: "美食生活", cul_3007: "美食生活", cul_3008: "美食生活",
  cul_3009: "美食生活",
  cul_4001: "运动娱乐", cul_4002: "艺术娱乐", cul_4003: "生活风尚", cul_4004: "艺术娱乐",
  cul_4005: "艺术娱乐", cul_4006: "民俗节庆", cul_4007: "运动娱乐", cul_4008: "艺术娱乐",
  cul_4009: "艺术娱乐", cul_4010: "艺术娱乐",
  cul_5001: "时代回响", cul_5002: "时代回响", cul_5003: "时代回响", cul_5004: "时代回响",
  cul_5005: "现代社会", cul_5006: "现代社会", cul_5007: "现代社会", cul_5008: "现代社会",
  cul_7001: "地标建筑", cul_7002: "自然地理", cul_7003: "地标建筑", cul_7004: "地标建筑",
  cul_7005: "自然地理", cul_7006: "自然地理", cul_7007: "自然地理", cul_7008: "语言文化",
  cul_7009: "自然地理", cul_7010: "自然地理", cul_7011: "语言文化",
  cul_8001: "历史人文", cul_8002: "历史人文", cul_8003: "历史人文", cul_8004: "历史人文",
  cul_8005: "历史人文", cul_8006: "历史人文", cul_8007: "历史人文", cul_8008: "历史人文",
  cul_8009: "历史人文", cul_8010: "历史人文", cul_8011: "故事传说", cul_8012: "故事传说",
  cul_12001: "文学人物", cul_12002: "文学人物", cul_12003: "文学人物", cul_12004: "文学人物",
  cul_12005: "文学人物", cul_12006: "文学人物", cul_12007: "文学人物", cul_12008: "文学人物",
  cul_12009: "文学人物",
};

export function normalizeRegion(slide: CultureSlide): string {
  const country = slide.region.includes("美国") ? "美国" : "英国";
  const category = REGION_CATEGORY_BY_ID[slide.id];
  if (category) return `${country} · ${category}`;
  const tail = slide.region.split("·")[1]?.trim();
  return tail ? `${country} · ${tail}` : country;
}

/** 重名站区分：同名站加后缀（English Around the World ×2、The 1980s 英美各一）。 */
const DISPLAY_TITLE_SUFFIX: Record<string, string> = {
  cul_7008: "（英国篇）",
  cul_7011: "（全球篇）",
  cul_5002: "（英国）",
  cul_5004: "（美国）",
};

export function getDisplayTitle(slide: CultureSlide): string {
  return slide.title + (DISPLAY_TITLE_SUFFIX[slide.id] ?? "");
}

export function getDisplayTitleZh(slide: CultureSlide): string {
  const suffix = DISPLAY_TITLE_SUFFIX[slide.id];
  return suffix ? `${slide.titleZh}${suffix}` : slide.titleZh;
}

// ================= D1 成就徽章 =================

export interface CultureBadge {
  id: string;
  icon: string;
  title: string;
  desc: string;
  earned: boolean;
  progress: number;
  target: number;
}

export function computeCultureBadges(passport: UserPassport): CultureBadge[] {
  const reading = passport.readingStamps.length;
  const pron = passport.pronunciationStamps.length;
  const both = passport.readingStamps.filter((id) =>
    passport.pronunciationStamps.includes(id)
  ).length;
  const routesDone = CULTURE_ROUTES.filter(
    (r) => getRouteProgress(r, passport).done >= r.slideIds.length
  ).length;
  const mk = (
    id: string, icon: string, title: string, desc: string,
    progress: number, target: number
  ): CultureBadge => ({
    id, icon, title, desc,
    progress: Math.min(progress, target), target,
    earned: progress >= target,
  });
  return [
    mk("first-stamp", "📮", "初出茅庐", "集得 5 枚阅读章", reading, 5),
    mk("traveler", "🧭", "漫游达人", "集得 20 枚阅读章", reading, 20),
    mk("uk-us-expert", "🌍", "英美通", "集得 40 枚阅读章", reading, 40),
    mk("speak-up", "🎙️", "开口说", "集得 5 枚发音章", pron, 5),
    mk("pron-star", "⭐", "发音之星", "集得 20 枚发音章", pron, 20),
    mk("double-stamp", "🏅", "双章达人", "10 站同时集齐阅读+发音双章", both, 10),
    mk("route-finisher", "🗺️", "路线完成者", "走完任意 1 条主题路线", routesDone, 1),
  ];
}
