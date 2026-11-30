// 伊索寓言版块共享工具：续听记录、访问记录、跟读进度聚合、重点句判定、理解检验小测
import type { ListeningSentence, VocabEntry } from "@renderer/pages/listening/types";
import { getApiBase, getPhonemeAuthHeaders, getPhonemeUserId, getScopedKey } from "./phoneme-cloud-sync";

export const FABLES_LAST_VISIT_KEY = "sunnybridge_fables_last_visit_v1";
export const FABLES_VISITED_KEY = "sunnybridge_fables_visited_v1";
export const FABLES_SHADOW_STORAGE_KEY = "sunnybridge_fables_shadow_v1";
export const FABLES_SHADOW_UPDATED_EVENT = "sb-fables-shadow-updated";
export const FABLES_QUIZ_STORAGE_KEY = "sunnybridge_fables_quiz_v1";

// ---- 续听与已访问记录：sunnybridge_fables_last_visit_v1 ----

export interface FablesLastVisitRecord {
  chapter: string;
  title_en: string;
  title_zh: string;
  level: string;
  at: number;
}

export function readFablesLastVisit(): FablesLastVisitRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(FABLES_LAST_VISIT_KEY);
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

export function readFablesVisitedSet(): Set<string> {
  const set = new Set<string>();
  if (typeof window === "undefined") return set;
  try {
    const raw = localStorage.getItem(FABLES_VISITED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const ch of parsed) {
          if (typeof ch === "string" && ch.trim()) {
            set.add(ch.trim());
          }
        }
      }
    }
  } catch {
    // 忽略解析异常
  }
  const last = readFablesLastVisit();
  if (last?.chapter) set.add(last.chapter);
  return set;
}

export function writeFablesLastVisit(record: FablesLastVisitRecord): void {
  if (typeof window === "undefined" || !record.chapter) return;
  try {
    localStorage.setItem(FABLES_LAST_VISIT_KEY, JSON.stringify(record));
  } catch {
    // 忽略存储配额错误
  }
  try {
    const visited = readFablesVisitedSet();
    visited.add(record.chapter.trim());
    localStorage.setItem(FABLES_VISITED_KEY, JSON.stringify([...visited]));
  } catch {
    // 忽略存储配额错误
  }
}

// ---- 跟读记录聚合（contextRef 前缀 fables/<chapter>/<sentRef>，排除 moral） ----

type FablesShadowStore = Record<string, string[]>;

function readFablesShadowStore(): FablesShadowStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(FABLES_SHADOW_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeFablesShadowStore(store: FablesShadowStore): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(FABLES_SHADOW_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // 忽略存储配额错误
  }
}

function parseFableContextRef(rawRef: unknown): { chapter: string; sentRef: string } | null {
  if (typeof rawRef !== "string") return null;
  const trimmed = rawRef.trim();
  if (!trimmed.startsWith("fables/")) return null;
  const parts = trimmed.split("/");
  if (parts.length < 3) return null;
  const chapter = parts[1]?.trim();
  const sentRef = parts[2]?.trim();
  if (!chapter || !sentRef || sentRef === "moral") return null;
  return { chapter, sentRef };
}

/**
 * 在伊索跟读评测成功后记录句级 contextRef（fables/<chapter>/<sentRef>）到本地
 */
export function recordFablesShadowSentence(chapter: string, sentenceRef: string | number): void {
  if (!chapter) return;
  const refStr = String(sentenceRef).trim();
  if (!refStr || refStr === "moral") return;
  const contextRef = `fables/${chapter}/${refStr}`;
  const store = readFablesShadowStore();
  const prev = Array.isArray(store[chapter]) ? store[chapter] : [];
  if (!prev.includes(contextRef)) {
    store[chapter] = [...prev, contextRef];
    writeFablesShadowStore(store);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(FABLES_SHADOW_UPDATED_EVENT, { detail: { chapter, contextRef } })
      );
    }
  }
}

/**
 * 按 contextRef 前缀 fables/<chapter>/ 聚合本地评测记录，返回已跟读句子标识集合
 * 同时扫描 sunnybridge_fables_shadow_v1 与 sunnybridge_assessments
 */
export function getLocalFablesShadowedMap(): Record<string, Set<string>> {
  const map: Record<string, Set<string>> = {};

  const addRef = (rawRef: unknown) => {
    const parsed = parseFableContextRef(rawRef);
    if (!parsed) return;
    if (!map[parsed.chapter]) map[parsed.chapter] = new Set();
    map[parsed.chapter].add(parsed.sentRef);
  };

  // 1. 伊索本地跟读记录
  const store = readFablesShadowStore();
  for (const [ch, refs] of Object.entries(store)) {
    if (!Array.isArray(refs)) continue;
    for (const ref of refs) {
      addRef(ref);
      if (typeof ref === "string" && !ref.startsWith("fables/") && ref.trim() && ref.trim() !== "moral") {
        if (!map[ch]) map[ch] = new Set();
        map[ch].add(ref.trim());
      }
    }
  }

  // 2. 扫描本地通用评测缓存
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("sunnybridge_assessments");
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const item of list) {
            addRef(item?.contextRef);
            addRef(item?.context_ref);
            addRef(item?.target?.contextRef);
          }
        }
      }
    } catch {
      // 忽略解析异常
    }
  }

  return map;
}

export function getLocalFablesShadowedForChapter(chapter: string): Set<string> {
  if (!chapter) return new Set();
  const map = getLocalFablesShadowedMap();
  return new Set<string>(map[chapter] ?? []);
}

/**
 * 从云端发音档案拉取伊索跟读记录（复用 fetchCloudVoaShadowedMap 同模式，非阻塞）
 */
export async function fetchCloudFablesShadowedMap(): Promise<Record<string, Set<string>>> {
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
      const parsed = parseFableContextRef(item?.context_ref ?? item?.contextRef);
      if (!parsed) continue;
      if (!result[parsed.chapter]) result[parsed.chapter] = new Set();
      result[parsed.chapter].add(parsed.sentRef);
    }
  } catch {
    // 离线或接口异常静默
  }
  return result;
}

// ---- 重点句判定（确定性规则）：包含本则 vocab 生词最多的句子，并列取最先出现的一句 ----

export function findFableKeySentenceIndex(
  sentences: ListeningSentence[],
  vocab?: VocabEntry[]
): number | null {
  if (!Array.isArray(sentences) || sentences.length === 0) return null;

  const wordToCanonical = new Map<string, string>();
  if (Array.isArray(vocab)) {
    for (const v of vocab) {
      const canonical = v?.w?.trim().toLowerCase();
      if (!canonical) continue;
      wordToCanonical.set(canonical, canonical);
      for (const f of v.forms ?? []) {
        const form = f?.trim().toLowerCase();
        if (form) wordToCanonical.set(form, canonical);
      }
    }
  }

  let bestIdx: number | null = null;
  let bestScore = -1;

  sentences.forEach((sent, idx) => {
    const text = sent?.text?.trim();
    if (!text) return;
    const matched = new Set<string>();
    if (wordToCanonical.size > 0) {
      for (const token of text.split(/\s+/)) {
        const clean = token.replace(/[^a-zA-Z'-]/g, "").toLowerCase();
        if (!clean) continue;
        const canonical = wordToCanonical.get(clean);
        if (canonical) matched.add(canonical);
      }
    }
    const score = matched.size;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  return bestIdx;
}

// ---- 理解检验小测（/assets/fables-quiz.json + sunnybridge_fables_quiz_v1） ----

export interface FablesQuizQuestion {
  q: string;
  options: string[];
  answer: number;
  kind?: string;
  type?: string;
}

export type FablesQuizMap = Record<string, FablesQuizQuestion[]>;

export interface FablesQuizCompletionRecord {
  correct: number;
  at: number;
}

let cachedFablesQuizMap: FablesQuizMap | null = null;

export async function loadFablesQuizForChapter(chapter: string): Promise<FablesQuizQuestion[] | null> {
  if (!chapter || typeof window === "undefined") return null;
  try {
    if (!cachedFablesQuizMap) {
      const res = await fetch("/assets/fables-quiz.json");
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      cachedFablesQuizMap = data as FablesQuizMap;
    }
    const items = cachedFablesQuizMap[chapter];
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

export function readFablesQuizMap(userId?: string): Record<string, FablesQuizCompletionRecord> {
  if (typeof window === "undefined") return {};
  const uid = userId ?? getPhonemeUserId();
  try {
    const raw = localStorage.getItem(getScopedKey(FABLES_QUIZ_STORAGE_KEY, uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function getFablesQuizCompletion(
  chapter: string,
  userId?: string
): FablesQuizCompletionRecord | null {
  if (!chapter) return null;
  const map = readFablesQuizMap(userId);
  const rec = map[chapter];
  if (!rec || typeof rec.correct !== "number") return null;
  return rec;
}

export function saveFablesQuizCompletion(
  chapter: string,
  correct: number,
  userId?: string
): FablesQuizCompletionRecord {
  const rec: FablesQuizCompletionRecord = { correct, at: Date.now() };
  if (typeof window === "undefined" || !chapter) return rec;
  const uid = userId ?? getPhonemeUserId();
  try {
    const map = readFablesQuizMap(uid);
    map[chapter] = rec;
    localStorage.setItem(getScopedKey(FABLES_QUIZ_STORAGE_KEY, uid), JSON.stringify(map));
  } catch {
    // 忽略存储配额错误
  }
  return rec;
}

// ---- 封面路径与动物/主题标签（/assets/fables-tags.json） ----

export function getFableCoverUrl(chapter: string): string {
  return `/assets/fables-covers/${chapter}.webp`;
}

export const FABLES_THEMES = [
  "诚实守信",
  "勤劳坚持",
  "机智勇敢",
  "知足常乐",
  "谦逊谨慎",
  "团结互助",
  "贪婪的代价",
  "骄傲的代价",
] as const;

export interface FableTagEntry {
  animals: string[];
  theme: string;
}

export type FablesTagsMap = Record<string, FableTagEntry>;

let cachedFablesTags: FablesTagsMap | null = null;
let inflightFablesTags: Promise<FablesTagsMap> | null = null;

export async function loadFablesTags(): Promise<FablesTagsMap> {
  if (cachedFablesTags) return cachedFablesTags;
  if (typeof window === "undefined") return {};
  if (inflightFablesTags) return inflightFablesTags;

  inflightFablesTags = (async () => {
    try {
      const res = await fetch("/assets/fables-tags.json");
      if (!res.ok) return {};
      const data = await res.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) return {};

      const normalized: FablesTagsMap = {};
      for (const [chapter, raw] of Object.entries(data as Record<string, unknown>)) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const entry = raw as Record<string, unknown>;
        const theme = typeof entry.theme === "string" ? entry.theme.trim() : "";
        const animals = Array.isArray(entry.animals)
          ? entry.animals
              .filter((a): a is string => typeof a === "string" && a.trim().length > 0)
              .map((a) => a.trim())
          : [];
        normalized[chapter] = { animals, theme };
      }

      if (Object.keys(normalized).length > 0) {
        cachedFablesTags = normalized;
      }
      return normalized;
    } catch {
      return {};
    } finally {
      inflightFablesTags = null;
    }
  })();

  return inflightFablesTags;
}

export function getTopFableAnimals(tagsMap: FablesTagsMap, limit = 10): string[] {
  const counts = new Map<string, number>();
  for (const entry of Object.values(tagsMap)) {
    if (!entry || !Array.isArray(entry.animals)) continue;
    const seen = new Set<string>();
    for (const raw of entry.animals) {
      const animal = typeof raw === "string" ? raw.trim() : "";
      if (!animal || seen.has(animal)) continue;
      seen.add(animal);
      counts.set(animal, (counts.get(animal) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .slice(0, limit)
    .map(([animal]) => animal);
}
