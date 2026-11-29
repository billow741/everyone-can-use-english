// VOA 听力版块共享工具：档位元信息、档内计数导航、续听记录、跟读进度聚合、主题与理解检验
import type { CatalogEntry } from "@renderer/pages/listening/types";
import { getApiBase, getPhonemeAuthHeaders, getPhonemeUserId, getScopedKey } from "./phoneme-cloud-sync";

export const VOA_LAST_VISIT_KEY = "sunnybridge_voa_last_visit_v1";
export const VOA_SHADOW_STORAGE_KEY = "sunnybridge_voa_shadow_v1";
export const VOA_SHADOW_UPDATED_EVENT = "sb-voa-shadow-updated";
export const VOA_QUIZ_STORAGE_KEY = "sunnybridge_voa_quiz_v1";

export type VoaTierId = "l1" | "l2" | "anna";

export interface VoaTierMeta {
  id: VoaTierId;
  code: string;
  shortLabel: string;
  name: string;
  subtitle: string;
  desc: string;
  badge: string;
  dotClass: string;
}

export const VOA_TIERS: VoaTierMeta[] = [
  {
    id: "l1",
    code: "Level 1",
    shortLabel: "L1",
    name: "L1 初级慢速听力",
    subtitle: "基础句型 · 慢速语流 · 日常高频词汇",
    desc: "约 100 词/分钟慢速英语，短句清晰，适合起步精听跟读。",
    badge: "初级慢速",
    dotClass: "bg-level-a1",
  },
  {
    id: "l2",
    code: "Level 2",
    shortLabel: "L2",
    name: "L2 进阶慢速听力",
    subtitle: "复合句型 · 丰富语汇 · 叙事与对话",
    desc: "约 120 词/分钟慢速英语，涵盖百科、生活故事与日常对话。",
    badge: "进阶慢速",
    dotClass: "bg-level-a2",
  },
  {
    id: "anna",
    code: "Anna 专栏",
    shortLabel: "Anna",
    name: "Anna 英语生活专栏",
    subtitle: "情景叙事 · 真实生活 · 欧美文化浸润",
    desc: "跟随主持人 Anna 的日常故事，在真实情景中练习美式听力与跟读。",
    badge: "情景专栏",
    dotClass: "bg-level-a0",
  },
];

export function getVoaTierMeta(level?: string): VoaTierMeta {
  const key = String(level || "").trim().toLowerCase();
  return VOA_TIERS.find((t) => t.id === key) ?? VOA_TIERS[0];
}

export function formatVoaTierLabel(level?: string): string {
  const key = String(level || "").trim().toLowerCase();
  if (key === "l1") return "L1";
  if (key === "l2") return "L2";
  if (key === "anna") return "Anna";
  return key ? key.toUpperCase() : "VOA";
}

export function getVoaLevelDotClass(level?: string): string {
  const key = String(level || "").trim().toLowerCase();
  if (key === "l1") return "bg-level-a1";
  if (key === "l2") return "bg-level-a2";
  if (key === "anna") return "bg-level-a0";
  return "bg-primary";
}

/**
 * 桌面播放页 .sb-dot-* 对应的圆点 class（desktop.css 定义了 a0/a1/a2/b1）
 */
export function getVoaDesktopDotClass(level?: string): string {
  const key = String(level || "").trim().toLowerCase();
  if (key === "l1") return "sb-dot-a1";
  if (key === "l2") return "sb-dot-a2";
  if (key === "anna") return "sb-dot-a0";
  return "sb-dot-a1";
}

export function formatVoaChapterPosition(
  level: string | undefined,
  position: number | null,
  total: number
): string | null {
  if (position === null || total <= 0) return null;
  const label = formatVoaTierLabel(level);
  return `${label} 第 ${position}/${total} 课`;
}

function parseVoaLessonNumber(chapter: string): number {
  const m = String(chapter || "").trim().match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
}

export function compareVoaChapters(a: CatalogEntry, b: CatalogEntry): number {
  const na = parseVoaLessonNumber(a.chapter);
  const nb = parseVoaLessonNumber(b.chapter);
  if (na !== nb) return na - nb;
  return String(a.chapter).localeCompare(String(b.chapter));
}

// ---- 续听记录：sunnybridge_voa_last_visit_v1 ----

export interface VoaLastVisitRecord {
  chapter: string;
  title_en: string;
  title_zh: string;
  level: string;
  at: number;
}

export function readVoaLastVisit(): VoaLastVisitRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(VOA_LAST_VISIT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.chapter !== "string" || !parsed.chapter.trim()) {
      return null;
    }
    return {
      chapter: parsed.chapter.trim(),
      title_en: typeof parsed.title_en === "string" ? parsed.title_en : "",
      title_zh: typeof parsed.title_zh === "string" ? parsed.title_zh : "",
      level: typeof parsed.level === "string" ? parsed.level : "",
      at: typeof parsed.at === "number" ? parsed.at : 0,
    };
  } catch {
    return null;
  }
}

export function writeVoaLastVisit(record: VoaLastVisitRecord): void {
  if (typeof window === "undefined" || !record.chapter) return;
  try {
    localStorage.setItem(VOA_LAST_VISIT_KEY, JSON.stringify(record));
  } catch {
    // 忽略存储配额错误
  }
}

// ---- 跟读记录聚合（contextRef 前缀 voa/<chapter>/） ----

type VoaShadowStore = Record<string, string[]>;

function readVoaShadowStore(): VoaShadowStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(VOA_SHADOW_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeVoaShadowStore(store: VoaShadowStore): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(VOA_SHADOW_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // 忽略存储配额错误
  }
}

function extractSentenceRefFromContextRef(contextRef: string, chapter: string): string | null {
  const prefix = `voa/${chapter}/`;
  if (!contextRef.startsWith(prefix)) return null;
  const rest = contextRef.slice(prefix.length).trim();
  if (!rest) return null;
  // 多子句时 contextRef 可能是 voa/<chapter>/<sentId>/<clauseIdx>，取句号部分去重
  return rest.split("/")[0]?.trim() || null;
}

/**
 * 在 VOA 跟读评测成功后记录句级 contextRef（voa/<chapter>/<sentRef>）到本地
 */
export function recordVoaShadowSentence(chapter: string, sentenceRef: string | number): void {
  if (!chapter) return;
  const refStr = String(sentenceRef).trim();
  if (!refStr) return;
  const contextRef = `voa/${chapter}/${refStr}`;
  const store = readVoaShadowStore();
  const prev = Array.isArray(store[chapter]) ? store[chapter] : [];
  if (!prev.includes(contextRef)) {
    store[chapter] = [...prev, contextRef];
    writeVoaShadowStore(store);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(VOA_SHADOW_UPDATED_EVENT, { detail: { chapter, contextRef } })
      );
    }
  }
}

/**
 * 按 contextRef 前缀 voa/<chapter>/ 聚合本地评测记录，返回已跟读句子标识集合
 * 同时扫描 sunnybridge_voa_shadow_v1 与 sunnybridge_assessments（若存在 contextRef 字段）
 */
export function getLocalVoaShadowedMap(): Record<string, Set<string>> {
  const map: Record<string, Set<string>> = {};

  const addContextRef = (rawRef: unknown) => {
    if (typeof rawRef !== "string") return;
    const trimmed = rawRef.trim();
    if (!trimmed.startsWith("voa/")) return;
    const parts = trimmed.split("/");
    if (parts.length < 3) return;
    const ch = parts[1]?.trim();
    const sentRef = parts[2]?.trim();
    if (!ch || !sentRef) return;
    if (!map[ch]) map[ch] = new Set();
    map[ch].add(sentRef);
  };

  // 1. VOA 本地跟读记录
  const store = readVoaShadowStore();
  for (const [ch, refs] of Object.entries(store)) {
    if (!Array.isArray(refs)) continue;
    for (const ref of refs) {
      addContextRef(ref);
      // 兼容直接存句号或完整 contextRef
      if (typeof ref === "string" && !ref.startsWith("voa/") && ref.trim()) {
        if (!map[ch]) map[ch] = new Set();
        map[ch].add(ref.trim());
      }
    }
  }

  // 2. 扫描本地通用评测缓存（若含 contextRef / context_ref / target.contextRef）
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("sunnybridge_assessments");
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const item of list) {
            addContextRef(item?.contextRef);
            addContextRef(item?.context_ref);
            addContextRef(item?.target?.contextRef);
          }
        }
      }
    } catch {
      // 忽略解析异常
    }
  }

  return map;
}

export function getLocalVoaShadowedForChapter(chapter: string): Set<string> {
  if (!chapter) return new Set();
  const map = getLocalVoaShadowedMap();
  const res = new Set<string>(map[chapter] ?? []);

  // 额外检查显式前缀匹配以防异常格式
  const store = readVoaShadowStore();
  const list = store[chapter];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === "string") {
        const extracted = extractSentenceRefFromContextRef(item, chapter);
        if (extracted) res.add(extracted);
      }
    }
  }
  return res;
}

/**
 * 判断本地是否有任何可按 voa/<chapter>/ 聚合的记录
 */
export function hasLocalVoaShadowRecords(chapter?: string): boolean {
  const map = getLocalVoaShadowedMap();
  if (chapter) {
    return (map[chapter]?.size ?? 0) > 0;
  }
  return Object.values(map).some((s) => s.size > 0);
}

/**
 * 从云端发音档案拉取 VOA 跟读记录（非阻塞，离线/无数据静默返回空）
 * 并按 context_ref 前缀 voa/<chapter>/ 合并
 */
export async function fetchCloudVoaShadowedMap(): Promise<Record<string, Set<string>>> {
  const result: Record<string, Set<string>> = {};
  if (typeof window === "undefined") return result;
  try {
    const uid = getPhonemeUserId();
    const apiBase = getApiBase();
    const headers = getPhonemeAuthHeaders(uid);
    const res = await fetch(
      `${apiBase}/api/v1/pronunciation/assessments?user_id=${encodeURIComponent(uid)}&limit=100`,
      { headers: { Accept: "application/json", ...headers } }
    );
    if (!res.ok) return result;
    const data = await res.json();
    const items = data?.assessments;
    if (!Array.isArray(items)) return result;

    for (const item of items) {
      const ctx = typeof item?.context_ref === "string" ? item.context_ref.trim() : "";
      if (!ctx.startsWith("voa/")) continue;
      const parts = ctx.split("/");
      if (parts.length < 3) continue;
      const ch = parts[1]?.trim();
      const sentRef = parts[2]?.trim();
      if (!ch || !sentRef) continue;
      if (!result[ch]) result[ch] = new Set();
      result[ch].add(sentRef);
    }
  } catch {
    // 离线或接口异常静默
  }
  return result;
}

// ---- 主题分组（12 个主题 + /assets/voa-themes.json） ----

export const VOA_THEMES = [
  "日常交际",
  "家庭与社区",
  "校园",
  "朋友",
  "食物",
  "运动游戏",
  "自然",
  "旅行",
  "文化",
  "健康",
  "生活",
  "故事",
] as const;

export type VoaThemesMap = Record<string, string>;

let cachedVoaThemes: VoaThemesMap | null = null;

export async function loadVoaThemes(): Promise<VoaThemesMap> {
  if (cachedVoaThemes) return cachedVoaThemes;
  if (typeof window === "undefined") return {};
  try {
    const res = await fetch("/assets/voa-themes.json");
    if (!res.ok) return {};
    const data = await res.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    cachedVoaThemes = data as VoaThemesMap;
    return cachedVoaThemes;
  } catch {
    return {};
  }
}

// ---- 理解检验小测（/assets/voa-quiz.json + sunnybridge_voa_quiz_v1） ----

export interface VoaQuizQuestion {
  q: string;
  options: string[];
  answer: number;
  kind?: string;
}

export type VoaQuizMap = Record<string, VoaQuizQuestion[]>;

export interface VoaQuizCompletionRecord {
  correct: number;
  at: number;
}

let cachedVoaQuizMap: VoaQuizMap | null = null;

export async function loadVoaQuizForChapter(chapter: string): Promise<VoaQuizQuestion[] | null> {
  if (!chapter || typeof window === "undefined") return null;
  try {
    if (!cachedVoaQuizMap) {
      const res = await fetch("/assets/voa-quiz.json");
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      cachedVoaQuizMap = data as VoaQuizMap;
    }
    const items = cachedVoaQuizMap[chapter];
    if (!Array.isArray(items) || items.length === 0) return null;
    const valid = items.filter(
      (item) =>
        item &&
        typeof item.q === "string" &&
        Array.isArray(item.options) &&
        item.options.length >= 2 &&
        typeof item.answer === "number"
    );
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

export function readVoaQuizMap(userId?: string): Record<string, VoaQuizCompletionRecord> {
  if (typeof window === "undefined") return {};
  const uid = userId ?? getPhonemeUserId();
  try {
    const raw = localStorage.getItem(getScopedKey(VOA_QUIZ_STORAGE_KEY, uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function getVoaQuizCompletion(
  chapter: string,
  userId?: string
): VoaQuizCompletionRecord | null {
  if (!chapter) return null;
  const map = readVoaQuizMap(userId);
  const rec = map[chapter];
  if (!rec || typeof rec.correct !== "number") return null;
  return rec;
}

export function saveVoaQuizCompletion(
  chapter: string,
  correct: number,
  userId?: string
): VoaQuizCompletionRecord {
  const rec: VoaQuizCompletionRecord = { correct, at: Date.now() };
  if (typeof window === "undefined" || !chapter) return rec;
  const uid = userId ?? getPhonemeUserId();
  try {
    const map = readVoaQuizMap(uid);
    map[chapter] = rec;
    localStorage.setItem(getScopedKey(VOA_QUIZ_STORAGE_KEY, uid), JSON.stringify(map));
  } catch {
    // 忽略存储配额错误
  }
  return rec;
}
