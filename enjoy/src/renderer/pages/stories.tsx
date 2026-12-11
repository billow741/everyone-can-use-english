import { Fragment, useState, useContext, useRef, useEffect, useLayoutEffect, useMemo, useCallback, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  Button,
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Input,
  toast,
} from "@renderer/components/ui";
import {
  getPhonemeById,
  playPhonemeSound,
  decomposeWordToPhonemes,
  PhonemeItem,
  WordPhonemeBlock,
} from "@renderer/lib/phoneme-data";
import { getPhonemeUserId } from "@renderer/lib/phoneme-cloud-sync";
import {
  BookOpenIcon,
  HeadphonesIcon,
  Volume2Icon,
  PauseIcon,
  PlayIcon,
  SparklesIcon,
  MicIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  StarIcon,
  SearchIcon,
  CheckCircle2Icon,
  Columns2Icon,
  XIcon,
  AwardIcon,
  RefreshCwIcon,
  SproutIcon,
  GraduationCapIcon,
  KeyRoundIcon,
  CompassIcon,
  LightbulbIcon,
  ClockIcon,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppSettingsProviderContext, usePronunciationCoach } from "@renderer/context";
import {
  SHELF_PAGE_SIZE,
  ShelfLoadMore,
  OxfordPlacementDialog,
  OxfordQuizDialog,
  getOxfordQuiz,
  pickPlacementSentences,
  readPlacementResult,
  isPlacementHintDismissed,
  dismissPlacementHint,
  type PlacementResult,
} from "@renderer/lib/oxford-c-phase";
import { reportCompanionReading } from "@renderer/lib/companion-service";

export interface OxfordPage {
  page: number;
  image: string;
  sentenceEn: string;
  sentenceZh: string;
  audioStart?: number | string;
  audioEnd?: number | string;
  ttsAudioUrl?: string;
  tip?: string;
}

export interface OxfordStory {
  id: string;
  slug: string;
  title: string;
  stageId: string;
  level: string;
  coverEmoji?: string;
  coverImage: string;
  coverThumb?: string;
  audioUrl: string;
  sentenceEn: string;
  sentenceZh: string;
  tip?: string;
  pageCount: number;
  readablePageCount?: number;
  levelSignals?: BookLevelSignals;
  // slim 目录不含 pages，开书时按单本接口拉取后填充
  pages?: OxfordPage[];
}

export interface OxfordBookProgress {
  page: number;
  mode: "page_tts" | "full_audio";
  finished: boolean;
  lastReadAt: number;
  shadowedPages: number[];
  lookupCount: number;
}

const OXFORD_PROGRESS_BASE_KEY = "sb_oxford_progress_v1";
const OXFORD_SERIES_STORAGE_KEY = "sb_oxford_series_v1";
const OXFORD_READING_MODE_STORAGE_KEY = "sb_oxford_reading_mode_v1";
const OXFORD_SHOW_ZH_STORAGE_KEY = "sb_oxford_show_zh_v1";
const OXFORD_SLIM_CACHE_KEY = "sb_oxford_slim_v3";
const OXFORD_CONTENT_API_URL =
  "https://app.sunnybridge.qzz.io/api/oxford/content?all=true&slim=1";
const OXFORD_BOOK_API_URL = "https://app.sunnybridge.qzz.io/api/oxford/book";
const OXFORD_COVER_FALLBACK = "/assets/qiaobao_sunny240.png";

// 封面优先缩略图；加载失败依次回落原图、兜底图
const getOxfordCoverSrc = (book: OxfordStory): string =>
  book.coverThumb || book.coverImage || OXFORD_COVER_FALLBACK;

const handleOxfordCoverError = (
  e: { target: EventTarget },
  book: OxfordStory
) => {
  const target = e.target as HTMLImageElement;
  if (
    book.coverThumb &&
    target.src === book.coverThumb &&
    book.coverImage &&
    book.coverImage !== book.coverThumb
  ) {
    target.src = book.coverImage;
  } else if (!target.src.endsWith(OXFORD_COVER_FALLBACK)) {
    target.src = OXFORD_COVER_FALLBACK;
  }
};

export const formatBookTitle = (title?: string): string => {
  if (!title) return "";
  return title.replace(/^\[.*?\]\s*/, "").trim() || title;
};

/**
 * 提取书名开头的序列号标签（如 "1-07"、"16-01"），用于封面角标与位置指示。
 */
export const extractBookSeqLabel = (book: OxfordStory): string => {
  const cleanTitle = formatBookTitle(book.title).trim();
  const schoolMatch = cleanTitle.match(/^(\d+)\s*-\s*(\d+)([A-Za-z]*)(?=\s|_|$)/);
  if (schoolMatch) {
    return `${schoolMatch[1]}-${schoolMatch[2]}${schoolMatch[3] || ""}`;
  }
  return "";
};

/**
 * 复用逻辑：在给定 Stage 书架有序列表中，按 currentBookId 之后（环形兜底）查找下一本未读完的绘本。
 */
const findNextUnfinishedAfterBook = (
  stageBooks: OxfordStory[],
  currentBookId: string,
  progressMap: Record<string, OxfordBookProgress>
): OxfordStory | null => {
  if (stageBooks.length <= 1) return null;
  const curIdx = stageBooks.findIndex((b) => b.id === currentBookId);
  const ordered =
    curIdx >= 0
      ? [...stageBooks.slice(curIdx + 1), ...stageBooks.slice(0, curIdx)]
      : stageBooks;
  return ordered.find((b) => b.id !== currentBookId && !progressMap[b.id]?.finished) || null;
};

/**
 * 焦点带初始锚点：优先延续最近阅读且未完结的绘本；若最近一本已读完则按 nextUnfinishedBookInStage 逻辑取下一本未读；
 * 无阅读时间戳时取书架顺序第一本未读；全组均已读完则返回 null（带子停第一本且不标「从这里继续」）。
 */
const findStageAnchorBook = (
  stageBooks: OxfordStory[],
  progressMap: Record<string, OxfordBookProgress>
): OxfordStory | null => {
  if (stageBooks.length === 0) return null;
  let latestBook: OxfordStory | null = null;
  let latestTime = 0;
  for (const book of stageBooks) {
    const prog = progressMap[book.id];
    if (prog && (prog.lastReadAt || 0) > latestTime) {
      latestTime = prog.lastReadAt || 0;
      latestBook = book;
    }
  }
  if (latestBook) {
    if (!progressMap[latestBook.id]?.finished) {
      return latestBook;
    }
    return findNextUnfinishedAfterBook(stageBooks, latestBook.id, progressMap);
  }
  return stageBooks.find((b) => !progressMap[b.id]?.finished) || null;
};

const BAND_MIN_BOOK_COUNT = 7;

/**
 * 按册数规则选定启用焦点卡片带的 Stage 组：
 * 册数 > 6 启用焦点卡片带，册数 <= 6 直接网格展示。
 */
const selectPilotStageIds = (
  groups: Array<{ stageId: string; stageNum: number; books: OxfordStory[] }>
): Set<string> => {
  const selected = new Set<string>();
  for (const g of groups) {
    if (g.books.length >= BAND_MIN_BOOK_COUNT) {
      selected.add(g.stageId);
    }
  }
  return selected;
};

const getBandCardTransformVars = (
  signedOffset: number
): { scale: number; opacity: number; rotateY: string } => {
  const distance = Math.abs(signedOffset);
  if (distance === 0) return { scale: 1, opacity: 1, rotateY: "0deg" };
  const isLeft = signedOffset < 0;
  if (distance === 1) {
    return {
      scale: 0.92,
      opacity: 0.94,
      rotateY: isLeft ? "var(--band-tilt-1, 8deg)" : "calc(-1 * var(--band-tilt-1, 8deg))",
    };
  }
  if (distance === 2) {
    return {
      scale: 0.88,
      opacity: 0.88,
      rotateY: isLeft ? "var(--band-tilt-2, 12deg)" : "calc(-1 * var(--band-tilt-2, 12deg))",
    };
  }
  return {
    scale: 0.85,
    opacity: 0.84,
    rotateY: isLeft ? "var(--band-tilt-far, 14deg)" : "calc(-1 * var(--band-tilt-far, 14deg))",
  };
};

export interface BookSortKey {
  series: "home" | "school" | "other";
  stage: number;
  parsed: boolean;
  seqNum: number | null;
  seqLetter: string;
  cleanTitle: string;
}

const getBookSeries = (book: OxfordStory): BookSortKey["series"] => {
  const st = book.stageId || "";
  if (st.startsWith("home/")) return "home";
  if (st.startsWith("school/")) return "school";
  return "other";
};

/**
 * 从书名提取 (Stage 数值, 序号数值/字母) 排序键；
 * 无法解析的书保留 stageId 中的 Stage 并标记 parsed=false，排在同组末尾按书名字母序兜底。
 */
export const parseBookSortKey = (book: OxfordStory): BookSortKey => {
  const series = getBookSeries(book);
  const cleanTitle = formatBookTitle(book.title).trim();
  const stagePart = book.stageId?.split("/")[1];
  const fallbackStageRaw = stagePart ? parseInt(stagePart, 10) : NaN;
  const fallbackStage = Number.isFinite(fallbackStageRaw)
    ? fallbackStageRaw
    : Number.POSITIVE_INFINITY;

  const schoolMatch = cleanTitle.match(/^(\d+)\s*-\s*(\d+)([A-Za-z]*)(?=\s|_|$)/);
  if (schoolMatch) {
    return {
      series,
      stage: parseInt(schoolMatch[1], 10),
      parsed: true,
      seqNum: parseInt(schoolMatch[2], 10),
      seqLetter: (schoolMatch[3] || "").toLowerCase(),
      cleanTitle,
    };
  }

  const homeMatch = cleanTitle.match(/^(\d+)([A-Za-z])(?=\s|_|$)/);
  if (homeMatch) {
    return {
      series,
      stage: parseInt(homeMatch[1], 10),
      parsed: true,
      seqNum: null,
      seqLetter: homeMatch[2].toLowerCase(),
      cleanTitle,
    };
  }

  return {
    series,
    stage: fallbackStage,
    parsed: false,
    seqNum: null,
    seqLetter: "",
    cleanTitle,
  };
};

export const compareBookSortKeys = (
  ka: BookSortKey,
  kb: BookSortKey,
  idA = "",
  idB = "",
  preferredSeries?: string
): number => {
  const getSeriesRank = (s: BookSortKey["series"]) => {
    if (preferredSeries && s === preferredSeries) return 0;
    if (s === "home") return 1;
    if (s === "school") return 2;
    return 3;
  };
  const srDiff = getSeriesRank(ka.series) - getSeriesRank(kb.series);
  if (srDiff !== 0) return srDiff;

  if (ka.stage !== kb.stage) {
    return ka.stage - kb.stage;
  }

  if (ka.parsed !== kb.parsed) {
    return ka.parsed ? -1 : 1;
  }

  if (ka.parsed && kb.parsed) {
    if (ka.seqNum !== null && kb.seqNum !== null) {
      if (ka.seqNum !== kb.seqNum) return ka.seqNum - kb.seqNum;
    } else if (ka.seqNum !== null || kb.seqNum !== null) {
      return ka.seqNum !== null ? -1 : 1;
    }
    if (ka.seqLetter !== kb.seqLetter) {
      return ka.seqLetter.localeCompare(kb.seqLetter, "en", { sensitivity: "base" });
    }
  }

  const titleCmp = ka.cleanTitle.localeCompare(kb.cleanTitle, "en", {
    sensitivity: "base",
    numeric: true,
  });
  if (titleCmp !== 0) return titleCmp;
  return idA.localeCompare(idB);
};

export const sortBooksByOrder = (
  books: OxfordStory[],
  preferredSeries?: string
): OxfordStory[] => {
  return books
    .map((book) => ({ book, key: parseBookSortKey(book) }))
    .sort((a, b) =>
      compareBookSortKeys(a.key, b.key, a.book.id || "", b.book.id || "", preferredSeries)
    )
    .map((entry) => entry.book);
};

export const formatBookLevel = (level?: string): string => {
  if (!level) return "";
  return level
    .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D]+\s*/gu, "")
    .replace(/启蒙/g, "基础")
    .trim();
};

export interface BookLevelSignals {
  totalWords: number;
  maxSentenceWords: number;
  durationMinutes: number;
  hasExactDuration: boolean;
  label: string;
}

const countWordsInText = (text: string): number => {
  if (!text) return 0;
  return text
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w)).length;
};

export const computeBookLevelSignals = (book: OxfordStory): BookLevelSignals => {
  const cachedSignals = book.levelSignals;
  const pages = Array.isArray(book.pages) ? book.pages : [];

  if (pages.length === 0 && cachedSignals && typeof cachedSignals.totalWords === "number") {
    return cachedSignals;
  }

  let totalWords = 0;
  let maxSentenceWords = 0;
  let maxAudioEndSec = 0;

  for (const p of pages) {
    const audioEnd = parseAudioSec(p.audioEnd);
    if (audioEnd > maxAudioEndSec) {
      maxAudioEndSec = audioEnd;
    }
    const rawEn = (p.sentenceEn || "").trim();
    if (!rawEn || rawEn.startsWith("【") || rawEn.startsWith("[")) continue;
    if (isTipsForReadingPage(p)) continue;

    totalWords += countWordsInText(rawEn);
    const sentences = splitTextIntoSentences(rawEn);
    for (const s of sentences) {
      const sw = countWordsInText(s);
      if (sw > maxSentenceWords) {
        maxSentenceWords = sw;
      }
    }
  }

  const hasExactDuration = maxAudioEndSec > 0;
  const durationMinutes = hasExactDuration
    ? Math.max(1, Math.round(maxAudioEndSec / 60))
    : totalWords > 0
      ? Math.max(1, Math.round(totalWords / 80))
      : 1;

  let label = "正在统计阅读难度…";
  if (totalWords > 0) {
    const durationPart = hasExactDuration
      ? `${durationMinutes} 分钟`
      : `约 ${durationMinutes} 分钟`;
    label = `${totalWords} 词 · 最长句 ${maxSentenceWords} 词 · ${durationPart}`;
  } else if (pages.length > 0) {
    label = hasExactDuration
      ? `纯插画读本 · ${durationMinutes} 分钟`
      : "纯插画读本";
  }

  return {
    totalWords,
    maxSentenceWords,
    durationMinutes,
    hasExactDuration,
    label,
  };
};

const readOxfordProgressStore = (storageKey: string): Record<string, OxfordBookProgress> => {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const writeOxfordProgressStore = (
  storageKey: string,
  store: Record<string, OxfordBookProgress>
) => {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(store));
  } catch (_) {}
};

const readCachedSlimStories = (): OxfordStory[] => {
  if (typeof window === "undefined") return [];
  try {
    const cachedSlim = localStorage.getItem(OXFORD_SLIM_CACHE_KEY);
    if (cachedSlim) {
      const parsed = JSON.parse(cachedSlim);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (_) {}
  return [];
};

// 智能长文本分句工具（按句号、感叹号、问号或换行拆分）
export const splitTextIntoSentences = (text: string): string[] => {
  if (!text) return [];
  const raw = text
    .split(/(?<=[.!?。！？\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith("【") && !s.startsWith("["));
  return raw.length > 0 ? raw : [text.trim()];
};

const getLongestBookSentence = (
  book: OxfordStory | null
): { sentence: string; pageNum: number } => {
  if (!book) return { sentence: "", pageNum: 1 };
  let bestSentence = "";
  let bestPage = 1;
  (book.pages || []).forEach((p, idx) => {
    const text = (p.sentenceEn || "").trim();
    if (!text || text.startsWith("【") || text.startsWith("[")) return;
    const sentences = splitTextIntoSentences(text);
    for (const s of sentences) {
      const clean = s.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "").trim();
      if (clean.length > bestSentence.length) {
        bestSentence = clean;
        bestPage = p.page || idx + 1;
      }
    }
  });
  if (!bestSentence && book.sentenceEn) {
    bestSentence = book.sentenceEn.trim();
  }
  return { sentence: bestSentence, pageNum: bestPage };
};

export const parseAudioSec = (val: number | string | undefined | null): number => {
  if (val === undefined || val === null || val === "") return 0;
  const n = typeof val === "number" ? val : parseFloat(String(val));
  return Number.isFinite(n) ? n : 0;
};

export const isTipsForReadingPage = (page?: OxfordPage | null): boolean => {
  if (!page) return false;
  const en = (page.sentenceEn || "").trim().toLowerCase();
  const tip = (page.tip || "").trim().toLowerCase();
  const zh = (page.sentenceZh || "").trim();
  return (
    en.includes("tips for reading together") ||
    tip.includes("tips for reading together") ||
    zh.includes("给家长的共读提示")
  );
};

export const isReadableStoryPage = (page?: OxfordPage | null): boolean => {
  if (!page) return false;
  if (isTipsForReadingPage(page)) return false;
  const en = (page.sentenceEn || "").trim();
  if (!en || en.startsWith("【") || en.startsWith("[")) return false;
  return true;
};

export const getReadablePageCount = (book: OxfordStory | null | undefined): number => {
  if (!book) return 0;
  if (Array.isArray(book.pages) && book.pages.length > 0) {
    return book.pages.filter((p) => isReadableStoryPage(p)).length;
  }
  if (typeof book.readablePageCount === "number") {
    return book.readablePageCount;
  }
  return book.pageCount || 0;
};

const getPageTypeBadgeMeta = (
  book: OxfordStory | null | undefined,
  page: OxfordPage | null | undefined
): { kind: "parent_tips" | "cover_guide" | "activity" | "illustration" | "story"; label: string } => {
  if (!page) return { kind: "illustration", label: "插画页" };
  if (isTipsForReadingPage(page) && (book?.stageId?.startsWith("home/") || (page.sentenceEn || "").trim())) {
    return { kind: "parent_tips", label: "共读提示" };
  }
  if (isReadableStoryPage(page)) {
    return { kind: "story", label: "正文句" };
  }
  const zh = (page.sentenceZh || "").trim();
  if (zh.includes("扉页") || zh.includes("导读")) {
    return { kind: "cover_guide", label: "封面 / 导读页" };
  }
  if (zh.includes("拓展") || zh.includes("练习")) {
    return { kind: "activity", label: "课后拓展页" };
  }
  return { kind: "illustration", label: "插画页（无英文句）" };
};

const getReadablePageIndices = (book: OxfordStory | null | undefined): number[] => {
  const pages = book?.pages || [];
  const res: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    if (isReadableStoryPage(pages[i])) res.push(i);
  }
  return res;
};

const getNavIndicesForBook = (
  book: OxfordStory | null | undefined,
  mode: "page_tts" | "full_audio",
  skipNoSentence: boolean
): number[] => {
  const pages = book?.pages || [];
  if (pages.length === 0) return [];
  if (mode === "page_tts" && skipNoSentence) {
    const readable = getReadablePageIndices(book);
    if (readable.length > 0) return readable;
  }
  return pages.map((_, idx) => idx);
};

const getReadableProgressPage = (book: OxfordStory | null | undefined, rawIdx: number): number => {
  const pages = book?.pages || [];
  if (pages.length === 0) return 1;
  const readableIndices = getReadablePageIndices(book);
  if (readableIndices.length === 0) {
    return Math.max(1, Math.min(rawIdx + 1, pages.length));
  }
  let count = 0;
  for (const rIdx of readableIndices) {
    if (rIdx <= rawIdx) count++;
  }
  return Math.max(1, count);
};

const fromProgressPageToRawIndex = (
  book: OxfordStory | null | undefined,
  progressPage: number
): number => {
  const pages = book?.pages || [];
  if (pages.length === 0) return 0;
  const readableIndices = getReadablePageIndices(book);
  if (readableIndices.length === 0) {
    return Math.max(0, Math.min(progressPage - 1, pages.length - 1));
  }
  const clamped = Math.max(1, Math.min(progressPage, readableIndices.length));
  return readableIndices[clamped - 1];
};

export interface ShelfMeta {
  id: string;
  name: string;
  shortName: string;
  iconKey: "sprout" | "book" | "key" | "compass";
  stages: string[];
  stagesText: string;
  ageBadge: string;
  desc: string;
}

const SHELVES: ShelfMeta[] = [
  {
    id: "home",
    name: "牛津树家庭版 · 分级双语阅读",
    shortName: "家庭版 (L1-L5)",
    iconKey: "sprout",
    stages: ["home/01", "home/02", "home/03", "home/04", "home/05"],
    stagesText: "家庭版 1–5 级",
    ageBadge: "L1–L5",
    desc: "家庭版 1–5 级：日常情景对话与基础拼读",
  },
  {
    id: "school_basic",
    name: "学校版 · 基础拼读与校园日常",
    shortName: "校园拼读 (L1-L4)",
    iconKey: "book",
    stages: ["school/01", "school/02", "school/03", "school/04"],
    stagesText: "校园版 1–4 级",
    ageBadge: "L1–L4",
    desc: "校园版 1–4 级：起步拼读与校园日常短句",
  },
  {
    id: "school_magic",
    name: "学校版 · 经典魔法钥匙大冒险",
    shortName: "魔法钥匙 (L5-L9)",
    iconKey: "key",
    stages: ["school/05", "school/06", "school/07", "school/08", "school/09"],
    stagesText: "校园版 5–9 级",
    ageBadge: "L5–L9",
    desc: "校园版 5–9 级：魔法钥匙系列章回冒险",
  },
  {
    id: "school_high",
    name: "学校版 · 高阶百科与长篇素养",
    shortName: "高阶素养 (L10-L16)",
    iconKey: "compass",
    stages: ["school/10", "school/11", "school/12", "school/13", "school/14", "school/15", "school/16"],
    stagesText: "校园版 10–16 级",
    ageBadge: "L10–L16",
    desc: "校园版 10–16 级：自然百科与长篇名著改编",
  },
];

const renderShelfIcon = (iconKey: ShelfMeta["iconKey"] | "school", className = "size-4") => {
  switch (iconKey) {
    case "sprout":
      return <SproutIcon className={className} aria-hidden="true" />;
    case "key":
      return <KeyRoundIcon className={className} aria-hidden="true" />;
    case "compass":
      return <CompassIcon className={className} aria-hidden="true" />;
    case "school":
      return <GraduationCapIcon className={className} aria-hidden="true" />;
    case "book":
    default:
      return <BookOpenIcon className={className} aria-hidden="true" />;
  }
};

export const buildBookIntroSentence = (book: OxfordStory, signals: BookLevelSignals): string => {
  const cleanTitle = formatBookTitle(book.title);
  const isHome = book.stageId?.startsWith("home/");
  const stageNum = parseInt(book.stageId?.split("/")[1] || "1", 10);
  const meta = getStageMeta(book.stageId);
  const seriesLabel = isHome ? "牛津树家庭版" : "牛津树学校版";
  const wordSegment = signals.totalWords > 0 ? `，全册 ${signals.totalWords} 词` : "";
  return `《${cleanTitle}》属于${seriesLabel} Stage ${stageNum}（${meta.oxfordLevel} · ${meta.bookBand}）分级读物${wordSegment}。`;
};


export interface OxfordStageMeta {
  oxfordLevel: string;
  age: string;
  ukGrade: string;
  bookBand: string;
  bandColor: string;
  spineBorder: string;
}

export const OXFORD_STAGE_METAS: Record<string, OxfordStageMeta> = {
  // Home 01 - 05
  "home/01": { oxfordLevel: "Level 1", age: "4-5 岁", ukGrade: "Reception", bookBand: "Pink Band", bandColor: "bg-pink-500", spineBorder: "border-l-pink-500" },
  "home/02": { oxfordLevel: "Level 2", age: "4-5 岁", ukGrade: "Reception / Y1", bookBand: "Red Band", bandColor: "bg-red-500", spineBorder: "border-l-red-500" },
  "home/03": { oxfordLevel: "Level 3", age: "5-6 岁", ukGrade: "Year 1", bookBand: "Yellow Band", bandColor: "bg-yellow-400 text-slate-900", spineBorder: "border-l-yellow-400" },
  "home/04": { oxfordLevel: "Level 4", age: "5-6 岁", ukGrade: "Year 1", bookBand: "Light Blue Band", bandColor: "bg-sky-400", spineBorder: "border-l-sky-400" },
  "home/05": { oxfordLevel: "Level 5", age: "5-6 岁", ukGrade: "Year 1 / Y2", bookBand: "Green Band", bandColor: "bg-emerald-500", spineBorder: "border-l-emerald-500" },

  // School 01 - 16
  "school/01": { oxfordLevel: "Level 1 & 1+", age: "4-5 岁", ukGrade: "Reception", bookBand: "Pink & Red Band", bandColor: "bg-pink-500", spineBorder: "border-l-pink-500" },
  "school/02": { oxfordLevel: "Level 2", age: "4-5 岁", ukGrade: "Reception / Y1", bookBand: "Red Band", bandColor: "bg-red-500", spineBorder: "border-l-red-500" },
  "school/03": { oxfordLevel: "Level 3", age: "5-6 岁", ukGrade: "Year 1", bookBand: "Yellow Band", bandColor: "bg-yellow-400 text-slate-900", spineBorder: "border-l-yellow-400" },
  "school/04": { oxfordLevel: "Level 4", age: "5-6 岁", ukGrade: "Year 1", bookBand: "Light Blue Band", bandColor: "bg-sky-400", spineBorder: "border-l-sky-400" },
  "school/05": { oxfordLevel: "Level 5", age: "5-6 岁", ukGrade: "Year 1 / Y2", bookBand: "Green Band", bandColor: "bg-emerald-500", spineBorder: "border-l-emerald-500" },
  "school/06": { oxfordLevel: "Level 6", age: "6-7 岁", ukGrade: "Year 2", bookBand: "Orange Band", bandColor: "bg-orange-500", spineBorder: "border-l-orange-500" },
  "school/07": { oxfordLevel: "Level 7", age: "6-7 岁", ukGrade: "Year 2", bookBand: "Turquoise Band", bandColor: "bg-teal-500", spineBorder: "border-l-teal-500" },
  "school/08": { oxfordLevel: "Level 8", age: "6-7 岁", ukGrade: "Year 2 / Y3", bookBand: "Purple Band", bandColor: "bg-purple-500", spineBorder: "border-l-purple-500" },
  "school/09": { oxfordLevel: "Level 9", age: "6-7 岁", ukGrade: "Year 2 / Y3", bookBand: "Gold Band", bandColor: "bg-amber-400 text-slate-900", spineBorder: "border-l-amber-400" },
  "school/10": { oxfordLevel: "Level 10", age: "7-8 岁", ukGrade: "Year 3", bookBand: "White Band", bandColor: "bg-slate-200 text-slate-800", spineBorder: "border-l-slate-400" },
  "school/11": { oxfordLevel: "Level 11", age: "7-8 岁", ukGrade: "Year 3", bookBand: "Lime Band", bandColor: "bg-lime-500", spineBorder: "border-l-lime-500" },
  "school/12": { oxfordLevel: "Level 12", age: "8-9 岁", ukGrade: "Year 4", bookBand: "Brown Band", bandColor: "bg-amber-800", spineBorder: "border-l-amber-800" },
  "school/13": { oxfordLevel: "Level 13", age: "8-9 岁", ukGrade: "Year 4", bookBand: "Grey Band", bandColor: "bg-slate-500", spineBorder: "border-l-slate-500" },
  "school/14": { oxfordLevel: "Level 14", age: "8-9 岁", ukGrade: "Year 4", bookBand: "Dark Blue Band", bandColor: "bg-blue-800", spineBorder: "border-l-blue-800" },
  "school/15": { oxfordLevel: "Level 15", age: "9-10 岁", ukGrade: "Year 5", bookBand: "Dark Red Band", bandColor: "bg-red-800", spineBorder: "border-l-red-800" },
  "school/16": { oxfordLevel: "Level 16", age: "9-10 岁", ukGrade: "Year 5 / Y6", bookBand: "Black Band", bandColor: "bg-slate-900", spineBorder: "border-l-slate-900" },
};

export function getStageMeta(stageId: string): OxfordStageMeta {
  return (
    OXFORD_STAGE_METAS[stageId] || {
      oxfordLevel: "Level 1",
      age: "分级阅读",
      ukGrade: "英国原版",
      bookBand: "Standard Band",
      bandColor: "bg-primary",
      spineBorder: "border-l-primary",
    }
  );
}

export function getBookClassification(book: OxfordStory) {
  const t = (book.title || "").toLowerCase();
  const s = (book.slug || "").toLowerCase();
  const isEFL =
    t.includes("read and imagine") ||
    t.includes("classic tales") ||
    t.includes("dominoes") ||
    t.includes("read and discover") ||
    s.includes("efl") ||
    t.includes("dolphin");

  const meta = getStageMeta(book.stageId);

  if (isEFL) {
    const num = parseInt(book.stageId?.split("/")[1] || "1", 10);
    const cefr = num <= 2 ? "CEFR A1" : num <= 6 ? "CEFR A2" : "CEFR B1";
    return {
      isEFL: true,
      badge: `EFL · ${cefr}`,
      badgeClass: "bg-primary/10 text-primary border-primary/25",
      spineBorder: meta.spineBorder,
      meta,
    };
  }

  return {
    isEFL: false,
    badge: `${meta.oxfordLevel}`,
    badgeClass: "bg-surface/95 text-ink border-hairline",
    spineBorder: meta.spineBorder,
    meta,
  };
}

const SERIES_CATEGORIES = [
  { id: "home", name: "家庭版 (Home 01–05)", shortName: "家庭版", iconKey: "sprout" as const, desc: "家庭版 1–5 级：日常情景对话与基础拼读 · 30 册精选", count: 30 },
  { id: "school", name: "学校版 (School 01–16)", shortName: "学校版", iconKey: "school" as const, desc: "校园版 1–16 级：从基础拼读到高阶章回名著改编 · 314 册分级读物", count: 314 },
];

const ExpandableTranslation = ({
  text,
  pageKey,
  className = "text-[11px] md:text-xs text-muted-foreground",
}: {
  text: string;
  pageKey: string | number;
  className?: string;
}) => {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [pageKey, text]);

  return (
    <p
      onClick={() => setExpanded((prev) => !prev)}
      title={expanded ? "点击收起译文" : "点击展开完整译文"}
      className={`${className} cursor-pointer transition-colors hover:text-foreground ${
        expanded ? "" : "line-clamp-2"
      }`}
    >
      {text}
    </p>
  );
};

const ShelfSkeletonGrid = () => (
  <div
    data-testid="shelf-skeleton-grid"
    className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5"
  >
    {Array.from({ length: 8 }).map((_, idx) => (
      <div
        key={idx}
        className="flex flex-col p-2.5 rounded-[20px] bg-surface border border-hairline space-y-2.5 animate-pulse"
      >
        <div className="aspect-[3/4] rounded-[10px] bg-surface-muted w-full" />
        <div className="space-y-1.5 pb-1">
          <div className="h-4 w-3/4 rounded-lg bg-surface-muted" />
          <div className="h-3 w-1/2 rounded-lg bg-surface-muted/80" />
          <div className="h-3 w-full rounded-lg bg-surface-muted/60" />
        </div>
      </div>
    ))}
  </div>
);

const BookCard = ({
  book,
  progress,
  showSeriesTag = false,
  onSelectBook,
  onOpenModeModal,
}: {
  book: OxfordStory;
  progress?: OxfordBookProgress;
  showSeriesTag?: boolean;
  onSelectBook: (book: OxfordStory) => void;
  onOpenModeModal?: (book: OxfordStory) => void;
}) => {
  const classification = getBookClassification(book);
  const { meta, badge, badgeClass } = classification;
  const cleanTitle = formatBookTitle(book.title);
  const seriesLabel = book.stageId?.startsWith("home/") ? "家庭版" : "学校版";
  const totalPages = book.pageCount || book.pages?.length || 0;
  const readablePages = getReadablePageCount(book);
  const levelSignals = useMemo(() => computeBookLevelSignals(book), [book]);

  return (
    <div
      onClick={() => onSelectBook(book)}
      data-testid={`oxford-book-${book.id}`}
      className="group relative flex flex-col justify-between p-2.5 rounded-[20px] bg-surface border border-hairline hover:border-primary/70 transition-all duration-200 hover:shadow-[0_4px_12px_rgba(18,59,60,0.08),0_16px_32px_rgba(18,59,60,0.10)] hover:-translate-y-1 cursor-pointer overflow-hidden"
    >
      <div className="space-y-2">
        {/* 封面图片：统一 3:4 裁切比例 + 1px 纯黑/白低透明度内描边 */}
        <div className="relative aspect-[3/4] rounded-[10px] overflow-hidden bg-surface-muted/40 flex items-center justify-center">
          <img
            src={getOxfordCoverSrc(book)}
            alt={cleanTitle}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover object-top rounded-[10px] outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 group-hover:scale-[1.03] transition-transform duration-300"
            onError={(e) => handleOxfordCoverError(e, book)}
          />

          {/* 页码胶囊（总页数 · 可跟读页数双口径） */}
          <div className="absolute bottom-2 right-2 max-w-[calc(100%-1rem)] truncate inline-flex items-center gap-1 bg-black/65 backdrop-blur-md text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
            <BookOpenIcon className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{totalPages} 页 · 可跟读 {readablePages} 页</span>
          </div>

          {/* 等级签（EFL 标官方 CEFR；牛津树标 Oxford Level，不标 CEFR） */}
          <div className={`absolute top-2 left-2 text-[10px] font-black px-2 py-0.5 rounded-full backdrop-blur-sm border ${badgeClass}`}>
            {badge}
          </div>

          {/* 阅读状态角标 */}
          {progress?.finished ? (
            <div
              data-testid={`book-progress-${book.id}`}
              className="absolute top-2 right-2 inline-flex items-center gap-0.5 bg-primary text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs"
            >
              <CheckCircle2Icon className="size-3" aria-hidden="true" />
              <span>已读完</span>
            </div>
          ) : progress && progress.page >= 1 ? (
            <div
              data-testid={`book-progress-${book.id}`}
              className="absolute top-2 right-2 bg-primary/95 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs"
            >
              第 {progress.page} 页
            </div>
          ) : null}
        </div>

        {/* 书名、元信息与选级难度信号 */}
        <div className="space-y-1 pb-0.5">
          <div className="flex items-center justify-between gap-1">
            <h3 className="font-black text-sm text-ink group-hover:text-primary transition-colors line-clamp-1 tracking-tight">
              {cleanTitle}
            </h3>
            {showSeriesTag && (
              <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-lg bg-surface-muted text-ink-muted border border-hairline">
                {seriesLabel}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-ink-muted">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className={`inline-block size-2 rounded-full shrink-0 ${meta.bandColor}`} />
              <span className="truncate">{meta.bookBand}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline shrink-0">{meta.ukGrade}</span>
            </div>
            {onOpenModeModal && (
              <button
                type="button"
                data-testid={`book-mode-btn-${book.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenModeModal(book);
                }}
                className="shrink-0 text-[10px] font-bold text-primary hover:underline px-1.5 py-0.5 rounded-lg bg-primary/10 hover:bg-primary/15 cursor-pointer"
              >
                换个读法
              </button>
            )}
          </div>
          <p
            data-testid={`book-level-signals-${book.id}`}
            className="text-[11px] text-ink-muted truncate tabular-nums font-medium"
            title={levelSignals.label}
          >
            {levelSignals.label}
          </p>
        </div>
      </div>
    </div>
  );
};

const StageFocusBand = ({
  stageNum,
  books,
  progressMap,
  onSelectBook,
  onOpenModeModal,
}: {
  stageNum: number;
  books: OxfordStory[];
  progressMap: Record<string, OxfordBookProgress>;
  onSelectBook: (book: OxfordStory) => void;
  onOpenModeModal: (book: OxfordStory) => void;
}) => {
  const anchorBook = useMemo(
    () => findStageAnchorBook(books, progressMap),
    [books, progressMap]
  );
  const anchorIndex = useMemo(() => {
    if (!anchorBook) return 0;
    const idx = books.findIndex((b) => b.id === anchorBook.id);
    return idx >= 0 ? idx : 0;
  }, [books, anchorBook]);

  const [centeredIndex, setCenteredIndex] = useState<number>(anchorIndex);
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const intersectingRef = useRef<Set<number>>(new Set());
  const userInteractedRef = useRef<boolean>(false);
  const lastAnchoredSigRef = useRef<string>("");
  const pendingTargetRef = useRef<number | null>(null);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchorLockRef = useRef<boolean>(false);
  const anchorLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchorLockTrackRef = useRef<HTMLDivElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);

  const clampedCenteredIndex =
    books.length > 0 ? Math.max(0, Math.min(centeredIndex, books.length - 1)) : 0;

  const anchorSignature = `${stageNum}:${books.length}:${anchorIndex}`;

  const clearAnchorLock = useCallback(() => {
    anchorLockRef.current = false;
    if (anchorLockTimerRef.current) {
      clearTimeout(anchorLockTimerRef.current);
      anchorLockTimerRef.current = null;
    }
    const lockedTrack = anchorLockTrackRef.current;
    if (lockedTrack) {
      lockedTrack.removeEventListener("scrollend", clearAnchorLock);
      anchorLockTrackRef.current = null;
    }
  }, []);

  const armAnchorLock = useCallback(
    (track: HTMLDivElement) => {
      clearAnchorLock();
      anchorLockRef.current = true;
      anchorLockTrackRef.current = track;
      track.addEventListener("scrollend", clearAnchorLock, { once: true });
      anchorLockTimerRef.current = setTimeout(() => {
        clearAnchorLock();
      }, 800);
    },
    [clearAnchorLock]
  );

  const positionTrackToIndex = useCallback(
    (idx: number, smooth: boolean, lockUntilSettled = false) => {
      const track = trackRef.current;
      const card = cardRefs.current[idx];
      if (!track || !card || track.clientWidth === 0) return false;
      const targetLeft = Math.max(
        0,
        card.offsetLeft + card.offsetWidth / 2 - track.clientWidth / 2
      );
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const moved = Math.abs(track.scrollLeft - targetLeft) > 1;
      if (lockUntilSettled && moved) {
        armAnchorLock(track);
      }
      if (smooth && !prefersReduced) {
        track.scrollTo({ left: targetLeft, behavior: "smooth" });
      } else {
        track.scrollLeft = targetLeft;
      }
      return true;
    },
    [armAnchorLock]
  );

  useLayoutEffect(() => {
    if (books.length === 0) return;
    if (userInteractedRef.current && lastAnchoredSigRef.current !== "") return;
    if (lastAnchoredSigRef.current === anchorSignature) return;
    if (positionTrackToIndex(anchorIndex, false, true)) {
      setCenteredIndex(anchorIndex);
      lastAnchoredSigRef.current = anchorSignature;
    }
  }, [anchorSignature, anchorIndex, books.length, positionTrackToIndex]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || books.length === 0) return;

    intersectingRef.current.clear();

    const pickClosestFromIntersecting = () => {
      const set = intersectingRef.current;
      if (set.size === 0) return;
      const viewportCenter = track.scrollLeft + track.clientWidth / 2;
      let bestIdx = -1;
      let bestDist = Infinity;
      for (const idx of set) {
        const el = cardRefs.current[idx];
        if (!el) continue;
        const cardCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(cardCenter - viewportCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      }
      if (bestIdx >= 0) {
        if (pendingTargetRef.current === bestIdx) {
          pendingTargetRef.current = null;
        }
        setCenteredIndex((prev) => {
          if (prev === bestIdx) return prev;
          if (bestIdx === 0 && document.activeElement === prevBtnRef.current) {
            nextBtnRef.current?.focus();
          } else if (
            bestIdx === books.length - 1 &&
            document.activeElement === nextBtnRef.current
          ) {
            prevBtnRef.current?.focus();
          }
          return bestIdx;
        });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idxStr = (entry.target as HTMLElement).dataset.bandIndex;
          if (idxStr === undefined) continue;
          const idx = parseInt(idxStr, 10);
          if (!Number.isFinite(idx)) continue;
          if (entry.isIntersecting) {
            intersectingRef.current.add(idx);
          } else {
            intersectingRef.current.delete(idx);
          }
        }
        pickClosestFromIntersecting();
      },
      {
        root: track,
        rootMargin: "0px -49% 0px -49%",
        threshold: 0,
      }
    );

    cardRefs.current.slice(0, books.length).forEach((el) => {
      if (el) observer.observe(el);
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (!userInteractedRef.current && lastAnchoredSigRef.current !== anchorSignature) {
              if (positionTrackToIndex(anchorIndex, false, true)) {
                setCenteredIndex(anchorIndex);
                lastAnchoredSigRef.current = anchorSignature;
              }
            }
          })
        : null;
    resizeObserver?.observe(track);

    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
    };
  }, [books, anchorIndex, anchorSignature, positionTrackToIndex]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
      clearAnchorLock();
    };
  }, [clearAnchorLock]);

  const markInteracted = useCallback(() => {
    if (!userInteractedRef.current) {
      userInteractedRef.current = true;
      setHasInteracted(true);
    }
    pendingTargetRef.current = null;
  }, []);

  const scrollToCard = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, books.length - 1));
      if (!userInteractedRef.current) {
        userInteractedRef.current = true;
        setHasInteracted(true);
      }
      positionTrackToIndex(clamped, true);
    },
    [books.length, positionTrackToIndex]
  );

  const handleStep = useCallback(
    (delta: -1 | 1) => {
      const base = pendingTargetRef.current ?? clampedCenteredIndex;
      const target = Math.max(0, Math.min(base + delta, books.length - 1));
      pendingTargetRef.current = target;
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = setTimeout(() => {
        pendingTargetRef.current = null;
      }, 450);
      scrollToCard(target);
    },
    [clampedCenteredIndex, books.length, scrollToCard]
  );

  const handleTrackKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.target !== trackRef.current) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleStep(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleStep(1);
      }
    },
    [handleStep]
  );

  const centeredBook = books[clampedCenteredIndex];
  const centeredSeqLabel = centeredBook ? extractBookSeqLabel(centeredBook) : "";
  const progressRatio =
    books.length > 0 ? Math.min(1, Math.max(0, (clampedCenteredIndex + 1) / books.length)) : 0;

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <div className="hidden md:flex items-center absolute left-2 inset-y-0 z-20 pointer-events-none">
          <button
            ref={prevBtnRef}
            type="button"
            data-testid={`band-prev-${stageNum}`}
            aria-label={`Stage ${stageNum} 上一本`}
            disabled={clampedCenteredIndex <= 0}
            onClick={() => handleStep(-1)}
            className="pointer-events-auto size-10 rounded-full bg-white/95 dark:bg-slate-900/90 backdrop-blur-sm border border-hairline shadow-md text-ink hover:bg-surface-muted hover:border-primary/60 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronLeftIcon className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div
          ref={trackRef}
          data-testid={`stage-band-${stageNum}`}
          role="region"
          aria-roledescription="carousel"
          aria-label={`Stage ${stageNum} 绘本焦点卡片带`}
          tabIndex={0}
          onPointerDown={markInteracted}
          onWheel={markInteracted}
          onTouchStart={markInteracted}
          onKeyDown={handleTrackKeyDown}
          className="sb-band-track relative flex items-stretch gap-3 md:gap-4 overflow-x-auto py-3"
        >
          {books.map((book, idx) => {
            const isCentered = idx === clampedCenteredIndex;
            const isAnchor = Boolean(anchorBook && anchorBook.id === book.id);
            const signedOffset = idx - clampedCenteredIndex;
            const { scale, opacity, rotateY } = getBandCardTransformVars(signedOffset);
            const cleanTitle = formatBookTitle(book.title);
            const seqLabel = extractBookSeqLabel(book);
            const progress = progressMap[book.id];
            const meta = getStageMeta(book.stageId);
            const levelSignals = computeBookLevelSignals(book);

            return (
              <div
                key={book.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                data-band-index={idx}
                data-centered={isCentered ? "true" : "false"}
                data-anchor={isAnchor ? "true" : "false"}
                data-testid={`oxford-book-${book.id}`}
                role="button"
                tabIndex={0}
                aria-roledescription="slide"
                aria-label={`${idx + 1} / ${books.length} ${cleanTitle}`}
                aria-current={isCentered ? "true" : undefined}
                onClick={() => {
                  if (anchorLockRef.current) return;
                  if (isCentered) {
                    onSelectBook(book);
                  } else {
                    scrollToCard(idx);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (anchorLockRef.current) return;
                    if (isCentered) {
                      onSelectBook(book);
                    } else {
                      scrollToCard(idx);
                    }
                  }
                }}
                style={
                  {
                    "--band-scale": String(scale),
                    "--band-opacity": String(opacity),
                    "--band-rotate-y": rotateY,
                  } as CSSProperties
                }
                className={`sb-band-card group relative flex flex-col justify-between p-2.5 rounded-[20px] bg-surface border cursor-pointer overflow-hidden text-left select-none ${
                  isCentered
                    ? "border-primary/70 shadow-[0_6px_20px_rgba(18,59,60,0.12)]"
                    : "border-hairline shadow-2xs hover:border-primary/40"
                }`}
              >
                <div className="space-y-2">
                  <div className="relative aspect-[3/4] rounded-[10px] overflow-hidden bg-surface-muted/40 flex items-center justify-center">
                    <img
                      src={getOxfordCoverSrc(book)}
                      alt={cleanTitle}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-top rounded-[10px] outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                      onError={(e) => handleOxfordCoverError(e, book)}
                    />

                    {seqLabel && (
                      <div
                        data-testid={`band-seq-${book.id}`}
                        className="absolute top-2 left-2 text-[10px] font-black px-2 py-0.5 rounded-full bg-white/95 dark:bg-slate-900/90 text-ink border border-hairline shadow-sm backdrop-blur-sm tabular-nums"
                      >
                        {seqLabel}
                      </div>
                    )}

                    {progress?.finished ? (
                      <div
                        data-testid={`book-progress-${book.id}`}
                        className="absolute top-2 right-2 inline-flex items-center gap-0.5 bg-primary text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs"
                      >
                        <CheckCircle2Icon className="size-3" aria-hidden="true" />
                        <span>已读完</span>
                      </div>
                    ) : progress && progress.page >= 1 ? (
                      <div
                        data-testid={`book-progress-${book.id}`}
                        className="absolute top-2 right-2 bg-primary/95 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs"
                      >
                        第 {progress.page} 页
                      </div>
                    ) : null}

                    {isAnchor && (
                      <div
                        data-testid={`band-anchor-badge-${book.id}`}
                        className="absolute bottom-2 left-2 inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-accent text-ink shadow-sm"
                      >
                        从这里继续
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 pb-0.5">
                    <h3
                      className={`font-black text-xs md:text-sm line-clamp-1 tracking-tight ${
                        isCentered ? "text-ink group-hover:text-primary" : "text-ink/90"
                      }`}
                    >
                      {cleanTitle}
                    </h3>

                    <div
                      aria-hidden={!isCentered}
                      className={`sb-band-meta space-y-1 ${
                        isCentered
                          ? "opacity-100"
                          : "opacity-0 invisible pointer-events-none"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] text-ink-muted">
                        <div className="flex items-center gap-1.5 min-w-0 truncate">
                          <span className={`inline-block size-2 rounded-full shrink-0 ${meta.bandColor}`} />
                          <span className="truncate">{meta.bookBand}</span>
                        </div>
                        <button
                          type="button"
                          data-testid={`book-mode-btn-${book.id}`}
                          tabIndex={isCentered ? 0 : -1}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (anchorLockRef.current) return;
                            if (isCentered) {
                              onOpenModeModal(book);
                            } else {
                              scrollToCard(idx);
                            }
                          }}
                          className="shrink-0 text-[10px] font-bold text-primary hover:underline px-1.5 py-0.5 rounded-lg bg-primary/10 hover:bg-primary/15 cursor-pointer"
                        >
                          换个读法
                        </button>
                      </div>
                      <p
                        data-testid={`book-level-signals-${book.id}`}
                        className="text-[11px] text-ink-muted truncate tabular-nums font-medium"
                        title={levelSignals.label}
                      >
                        {levelSignals.label}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:flex items-center absolute right-2 inset-y-0 z-20 pointer-events-none">
          <button
            ref={nextBtnRef}
            type="button"
            data-testid={`band-next-${stageNum}`}
            aria-label={`Stage ${stageNum} 下一本`}
            disabled={clampedCenteredIndex >= books.length - 1}
            onClick={() => handleStep(1)}
            className="pointer-events-auto size-10 rounded-full bg-white/95 dark:bg-slate-900/90 backdrop-blur-sm border border-hairline shadow-md text-ink hover:bg-surface-muted hover:border-primary/60 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronRightIcon className="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        data-testid={`band-position-${stageNum}`}
        className="flex flex-wrap items-center justify-center gap-3 pt-0.5"
      >
        <span className="text-xs font-bold text-ink-muted tabular-nums">
          第 {clampedCenteredIndex + 1} / {books.length} 本{centeredSeqLabel ? ` · ${centeredSeqLabel}` : ""}
        </span>
        <div
          role="progressbar"
          aria-label={`Stage ${stageNum} 浏览进度`}
          aria-valuenow={clampedCenteredIndex + 1}
          aria-valuemin={1}
          aria-valuemax={books.length}
          className="h-1.5 w-36 sm:w-48 rounded-full bg-surface-muted overflow-hidden"
        >
          <div
            className="sb-band-progress-fill h-full w-full rounded-full bg-primary"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {hasInteracted && centeredBook
          ? `第 ${clampedCenteredIndex + 1} / ${books.length} 本，${formatBookTitle(centeredBook.title)}`
          : ""}
      </p>
    </div>
  );
};

/**
 * 组级懒渲染容器：仅在组接近视口（rootMargin 600px）时挂载 StageFocusBand，
 * 未进入预加载窗口前保留等高占位以避免滚动跳动。
 */
const LazyStageBand = ({
  stageNum,
  books,
  progressMap,
  onSelectBook,
  onOpenModeModal,
}: {
  stageNum: number;
  books: OxfordStory[];
  progressMap: Record<string, OxfordBookProgress>;
  onSelectBook: (book: OxfordStory) => void;
  onOpenModeModal: (book: OxfordStory) => void;
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [shouldRender, setShouldRender] = useState<boolean>(
    () => typeof IntersectionObserver === "undefined"
  );

  useEffect(() => {
    if (shouldRender) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShouldRender(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShouldRender(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        root: null,
        rootMargin: "600px 0px",
        threshold: 0,
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldRender]);

  return (
    <div ref={containerRef}>
      {shouldRender ? (
        <StageFocusBand
          stageNum={stageNum}
          books={books}
          progressMap={progressMap}
          onSelectBook={onSelectBook}
          onOpenModeModal={onOpenModeModal}
        />
      ) : (
        <div
          data-testid={`stage-band-placeholder-${stageNum}`}
          aria-hidden="true"
          className="sb-band-placeholder flex items-center justify-center overflow-hidden py-3"
        >
          <div className="w-[164px] md:w-[188px] shrink-0 aspect-[3/4] rounded-[20px] bg-surface-muted/60 border border-hairline" />
        </div>
      )}
    </div>
  );
};

export default () => {
  const navigate = useNavigate();
  const { user } = useContext(AppSettingsProviderContext);
  const { openAssessment } = usePronunciationCoach();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCachedStoriesRef = useRef<OxfordStory[]>(readCachedSlimStories());
  const [allStories, setAllStories] = useState<OxfordStory[]>(() => initialCachedStoriesRef.current);
  const allStoriesRef = useRef<OxfordStory[]>(allStories);
  allStoriesRef.current = allStories;
  const [loading, setLoading] = useState<boolean>(() => initialCachedStoriesRef.current.length === 0);
  const [isOfflineCatalog, setIsOfflineCatalog] = useState<boolean>(false);
  const [catalogLoadError, setCatalogLoadError] = useState<boolean>(false);
  // slim 目录是否已到齐（网络成功，或失败但有本地缓存兜底）；URL/session 恢复等它
  const [catalogLoaded, setCatalogLoaded] = useState<boolean>(false);
  const [activeSeries, setActiveSeries] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(OXFORD_SERIES_STORAGE_KEY);
      if (saved === "home" || saved === "school") return saved;
    } catch (_) {}
    return "school";
  });
  const [searchKeyword, setSearchKeyword] = useState<string>("");

  const progressStorageKey = useMemo(() => {
    const uid = user?.id ? String(user.id) : getPhonemeUserId();
    return `${OXFORD_PROGRESS_BASE_KEY}:${uid}`;
  }, [user?.id]);

  const [progressMap, setProgressMap] = useState<Record<string, OxfordBookProgress>>(() =>
    readOxfordProgressStore(progressStorageKey)
  );
  const progressMapRef = useRef<Record<string, OxfordBookProgress>>(progressMap);
  progressMapRef.current = progressMap;

  useEffect(() => {
    const nextStore = readOxfordProgressStore(progressStorageKey);
    progressMapRef.current = nextStore;
    setProgressMap(nextStore);
  }, [progressStorageKey]);

  const updateBookProgress = useCallback(
    (
      bookId: string,
      updater: (prev: OxfordBookProgress | undefined) => OxfordBookProgress
    ) => {
      if (!bookId) return;
      const current = progressMapRef.current;
      const updated = updater(current[bookId]);
      const next = { ...current, [bookId]: updated };
      progressMapRef.current = next;
      setProgressMap(next);
      writeOxfordProgressStore(progressStorageKey, next);
    },
    [progressStorageKey]
  );

  // 记住上次阅读模式（无历史时为 null，点击书卡弹模式选择窗）
  const [savedReadingMode, setSavedReadingMode] = useState<"page_tts" | "full_audio" | null>(() => {
    try {
      const saved = localStorage.getItem(OXFORD_READING_MODE_STORAGE_KEY);
      if (saved === "page_tts" || saved === "full_audio") return saved;
    } catch (_) {}
    return null;
  });

  const persistReadingMode = useCallback((mode: "page_tts" | "full_audio") => {
    setSavedReadingMode(mode);
    try {
      localStorage.setItem(OXFORD_READING_MODE_STORAGE_KEY, mode);
    } catch (_) {}
  }, []);

  // 绘本封面与模式选择弹窗 (图2设计)
  const [previewModalBook, setPreviewModalBook] = useState<OxfordStory | null>(null);
  const [previewSelectedMode, setPreviewSelectedMode] = useState<"page_tts" | "full_audio">("page_tts");

  useEffect(() => {
    if (!previewModalBook) return;
    const prog = progressMapRef.current[previewModalBook.id];
    setPreviewSelectedMode(prog?.mode || savedReadingMode || "page_tts");
  }, [previewModalBook, savedReadingMode]);

  // 学校版按 Stage 分组折叠/展开状态（默认每组先露 4 本；不写入 localStorage，刷新回默认收起）
  const [expandedStageGroups, setExpandedStageGroups] = useState<Record<string, boolean>>({});

  const toggleStageGroup = (stageId: string) => {
    setExpandedStageGroups((prev) => ({
      ...prev,
      [stageId]: !prev[stageId],
    }));
  };

  // 伴读试听控制器
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleAudioTimerRef = useRef<any>(null);

  // 移动端视口检测（宽度 < 768px 为手机移动端）
  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(() => {
    return typeof window !== "undefined" && window.innerWidth < 768;
  });

  // 大屏绘本阅读器状态
  const [activeReadingBook, setActiveReadingBook] = useState<OxfordStory | null>(null);
  const [readerLoadingPages, setReaderLoadingPages] = useState<boolean>(false);
  const [readerLoadFailed, setReaderLoadFailed] = useState<boolean>(false);
  const readerLoadTimerRef = useRef<any>(null);
  const isFetchingCatalogRef = useRef<boolean>(false);
  const dictLoadStartedRef = useRef<boolean>(false);
  // 单本全字段（含 pages）内存缓存：按 id 与 slug 双键索引；在途请求去重
  const fetchedBooksRef = useRef<Map<string, OxfordStory>>(new Map());
  const inflightBookRef = useRef<Map<string, Promise<OxfordStory | null>>>(new Map());
  const lastRestoredKeyRef = useRef<string>("");
  const [showFinishCard, setShowFinishCard] = useState<boolean>(false);
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(0);
  const [isSpreadMode, setIsSpreadMode] = useState<boolean>(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      return false; // 移动端默认单页高清大图模式
    }
    return true; // 宽屏/桌面端默认双页对开模式
  });
  const [showZhTranslation, setShowZhTranslation] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(OXFORD_SHOW_ZH_STORAGE_KEY);
      if (saved !== null) return saved === "true";
    } catch (_) {}
    return true;
  });

  const handleToggleZhTranslation = () => {
    setShowZhTranslation((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(OXFORD_SHOW_ZH_STORAGE_KEY, String(next));
      } catch (_) {}
      return next;
    });
  };

  // 监听屏幕尺寸变化：手机端自动单页模式
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobileScreen(mobile);
      if (mobile) {
        setIsSpreadMode(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // 双模式阅读器状态
  // "page_tts" (模式2: 逐页精读·Sonia伴读) | "full_audio" (模式1: 原声连播·自主翻页)
  const [readingMode, setReadingMode] = useState<"page_tts" | "full_audio">("page_tts");
  const readingModeRef = useRef<"page_tts" | "full_audio">(readingMode);
  readingModeRef.current = readingMode;
  // 默认关闭自动朗读（取消绘本默认自动朗读，让用户按需点击喇叭或自主阅读）
  const [autoPlayPageAudio, setAutoPlayPageAudio] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("sb_auto_play_page_audio");
      if (saved !== null) return saved === "true";
    } catch (_) {}
    return false;
  });

  // 模式2：Sonia 精准逐页音频状态
  const [pageAudioPlaying, setPageAudioPlaying] = useState<boolean>(false);
  const [playingPageNum, setPlayingPageNum] = useState<number | null>(null);
  const pageAudioRef = useRef<HTMLAudioElement | null>(null);
  const pageAudioChainTimerRef = useRef<any>(null);
  const activeBookRef = useRef<OxfordStory | null>(activeReadingBook);
  activeBookRef.current = activeReadingBook;
  const currentPageIndexRef = useRef<number>(currentPageIndex);
  currentPageIndexRef.current = currentPageIndex;
  const isSpreadModeRef = useRef<boolean>(isSpreadMode);
  isSpreadModeRef.current = isSpreadMode;

  // 模式1：原版长音频状态
  const [fullAudioPlaying, setFullAudioPlaying] = useState<boolean>(false);
  const [fullAudioCurrentTime, setFullAudioCurrentTime] = useState<number>(0);
  const [fullAudioDuration, setFullAudioDuration] = useState<number>(0);
  const [fullAudioRate, setFullAudioRate] = useState<number>(1.0);
  const [fullAudioBuffering, setFullAudioBuffering] = useState<boolean>(false);
  const fullAudioLastSecondRef = useRef<number>(-1);
  const fullAudioRef = useRef<HTMLAudioElement | null>(null);
  const wordAudioRef = useRef<HTMLAudioElement | null>(null);
  const [syncedPageIndex, setSyncedPageIndex] = useState<number | null>(null);
  const lastAutoSyncedMatchRef = useRef<number>(-1);

  // 无句页处理：精读模式默认跳过无英文句页
  const [skipNoSentencePages, setSkipNoSentencePages] = useState<boolean>(true);
  const skipNoSentencePagesRef = useRef<boolean>(skipNoSentencePages);
  skipNoSentencePagesRef.current = skipNoSentencePages;
  const pendingInitialOffsetRef = useRef<number>(0);

  // 移动端左右滑动手势状态（与点词、按钮点击解耦）
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const suppressWordClickUntilRef = useRef<number>(0);

  // 查词与中英释义状态
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [selectedWordTranslation, setSelectedWordTranslation] = useState<string | null>(null);
  const [selectedWordPhonetic, setSelectedWordPhonetic] = useState<string | null>(null);
  const [selectedWordLoading, setSelectedWordLoading] = useState<boolean>(false);
  const wordTranslationCacheRef = useRef<Record<string, { translation: string; phonetic: string }>>({});
  // 本地牛津核心字典缓存（秒出 0 延迟）
  const localOxfordDictRef = useRef<Record<string, [string, string]> | null>(null);

  // 🧩 牛津绘本 ⟷ 39 音标工坊穿透弹窗状态
  const [activePhonemeModal, setActivePhonemeModal] = useState<PhonemeItem | null>(null);
  const [activePhonemeWord, setActivePhonemeWord] = useState<string>("");

  // 单词对应的自然拼读与音素拆解积木
  const selectedWordPhonemeBlocks = useMemo(() => {
    if (!selectedWord) return [];
    return decomposeWordToPhonemes(selectedWord, selectedWordPhonetic || undefined);
  }, [selectedWord, selectedWordPhonetic]);

  const handlePhonemeBlockClick = (block: WordPhonemeBlock) => {
    playPhonemeSound(block.token || block.item?.id || "");
    const item = block.item || getPhonemeById(block.token);
    if (item) {
      setActivePhonemeModal(item);
      setActivePhonemeWord(selectedWord || "");
    } else {
      toast.info(`音素 /${block.token}/ 发音中`);
    }
  };

  // 本地高频词典（约 1.5MB）：只在打开阅读器时拉取（不空闲预拉），只拉一次
  const loadOxfordDict = useCallback(() => {
    if (dictLoadStartedRef.current || localOxfordDictRef.current) return;
    dictLoadStartedRef.current = true;
    fetch("/assets/oxford_dict.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === "object") {
          localOxfordDictRef.current = data;
        } else {
          dictLoadStartedRef.current = false;
        }
      })
      .catch(() => {
        dictLoadStartedRef.current = false;
      });
  }, []);


  const [shadowSentenceModalData, setShadowSentenceModalData] = useState<{
    bookTitle: string;
    pageNum: number;
    fullText: string;
    sentences: string[];
  } | null>(null);

  // 1. 加载云端 344 册牛津 slim 目录（gzip 约 48KB，含 coverThumb/readablePageCount/levelSignals，无 pages）
  const loadOxfordSlimCatalog = useCallback(async () => {
    if (isFetchingCatalogRef.current) return;
    isFetchingCatalogRef.current = true;

    // 清理旧版缓存键（全量大缓存与 slim v2），避免存储爆仓/读到旧口径
    try {
      localStorage.removeItem("sb_oxford_library_cache_v1");
      localStorage.removeItem("sb_oxford_slim_v2");
    } catch (_) {}

    const cached = readCachedSlimStories();
    const hasCache = cached.length > 0 || allStoriesRef.current.length > 0;
    if (!hasCache) {
      setLoading(true);
    }
    setCatalogLoadError(false);

    try {
      const res = await fetch(OXFORD_CONTENT_API_URL);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.stories)) {
          // 过滤掉纯标题分割卡，提取纯书籍；已拉过单本的书保留其 pages
          const pure: OxfordStory[] = data.stories
            .filter(
              (s: any) => !String(s.id).startsWith("divider_") && s.pageCount > 0
            )
            .map((b: any) => {
              const fetched = fetchedBooksRef.current.get(b.id);
              const slimBook: OxfordStory = {
                ...b,
                coverEmoji: b.coverEmoji || fetched?.coverEmoji || "",
                tip: b.tip || fetched?.tip || "",
                readablePageCount:
                  typeof b.readablePageCount === "number"
                    ? b.readablePageCount
                    : fetched?.readablePageCount,
                levelSignals: b.levelSignals || fetched?.levelSignals,
              };
              return fetched
                ? { ...slimBook, pages: fetched.pages }
                : slimBook;
            });
          if (pure.length > 0) {
            setAllStories(pure);
            setIsOfflineCatalog(false);
            setCatalogLoadError(false);
            setLoading(false);
            setCatalogLoaded(true);

            // 安全写入 slim 目录缓存，绝不抛出 Quota 异常打断业务
            try {
              const slim = pure.map((b) => ({
                id: b.id,
                slug: b.slug,
                title: b.title,
                stageId: b.stageId,
                level: b.level,
                coverEmoji: b.coverEmoji,
                coverImage: b.coverImage,
                coverThumb: b.coverThumb,
                audioUrl: b.audioUrl,
                sentenceEn: b.sentenceEn,
                sentenceZh: b.sentenceZh,
                tip: b.tip,
                pageCount: b.pageCount,
                readablePageCount:
                  typeof b.readablePageCount === "number"
                    ? b.readablePageCount
                    : getReadablePageCount(b),
                levelSignals: b.levelSignals || computeBookLevelSignals(b),
              }));
              localStorage.setItem(OXFORD_SLIM_CACHE_KEY, JSON.stringify(slim));
            } catch (_) {}
            return;
          }
        }
      }
      if (hasCache) {
        setIsOfflineCatalog(true);
        setCatalogLoaded(true);
      } else {
        setCatalogLoadError(true);
      }
    } catch (err) {
      console.warn("Fetch oxford slim catalog network error:", err);
      if (hasCache) {
        setIsOfflineCatalog(true);
        setCatalogLoaded(true);
      } else {
        setCatalogLoadError(true);
      }
    } finally {
      isFetchingCatalogRef.current = false;
      setLoading(false);
    }
  }, []);

  // 按 id（或 slug）拉单本全字段（含 pages）：内存 Map 缓存 + 在途去重，
  // 成功后合并回目录与预览弹窗；失败返回 null（不缓存失败，可重试）
  const fetchBook = useCallback(
    (bookOrKey: OxfordStory | string): Promise<OxfordStory | null> => {
      const known = typeof bookOrKey === "string" ? null : bookOrKey;
      const key = known ? known.id : (bookOrKey as string);
      if (!key) return Promise.resolve(null);

      const cachedBook =
        fetchedBooksRef.current.get(key) ||
        (known?.slug ? fetchedBooksRef.current.get(known.slug) : undefined);
      if (cachedBook?.pages && cachedBook.pages.length > 0) {
        return Promise.resolve(cachedBook);
      }
      if (known?.pages && known.pages.length > 0) {
        fetchedBooksRef.current.set(known.id, known);
        if (known.slug) fetchedBooksRef.current.set(known.slug, known);
        return Promise.resolve(known);
      }
      const inflight = inflightBookRef.current.get(key);
      if (inflight) return inflight;

      const request = (async (): Promise<OxfordStory | null> => {
        const base =
          known ||
          allStoriesRef.current.find((s) => s.id === key || s.slug === key) ||
          null;
        const fetchBy = async (param: "id" | "slug", value: string) => {
          const res = await fetch(
            `${OXFORD_BOOK_API_URL}?${param}=${encodeURIComponent(value)}`
          );
          if (!res.ok) return null;
          const data = await res.json();
          return data?.success && data.book?.pages ? data.book : null;
        };
        try {
          let full = await fetchBy("id", base?.id || key);
          if (!full && (base?.slug || !base)) {
            full = await fetchBy("slug", base?.slug || key);
          }
          if (!full) return null;
          const merged: OxfordStory = {
            ...(base || {}),
            ...full,
            coverThumb: full.coverThumb || base?.coverThumb,
            readablePageCount:
              typeof base?.readablePageCount === "number"
                ? base.readablePageCount
                : full.readablePageCount,
            levelSignals: base?.levelSignals || full.levelSignals,
            pages: full.pages,
          };
          fetchedBooksRef.current.set(merged.id, merged);
          if (merged.slug) fetchedBooksRef.current.set(merged.slug, merged);
          setAllStories((prev) =>
            prev.map((s) => (s.id === merged.id ? merged : s))
          );
          setPreviewModalBook((prev) =>
            prev && prev.id === merged.id ? merged : prev
          );
          return merged;
        } catch (err) {
          console.warn("Fetch oxford book network error:", err);
          return null;
        } finally {
          inflightBookRef.current.delete(key);
          if (base?.slug) inflightBookRef.current.delete(base.slug);
          if (base?.id) inflightBookRef.current.delete(base.id);
        }
      })();
      inflightBookRef.current.set(key, request);
      if (known?.slug && known.slug !== key) {
        inflightBookRef.current.set(known.slug, request);
      }
      return request;
    },
    []
  );

  // 预览弹窗打开即预取单本，开书时 pages 多半已到齐
  useEffect(() => {
    if (previewModalBook && !(previewModalBook.pages?.length)) {
      fetchBook(previewModalBook);
    }
  }, [previewModalBook, fetchBook]);

  // 进页立即拉 slim 目录（约 48KB，不再空闲延后拉全量）；有缓存时先渲染书架
  useEffect(() => {
    loadOxfordSlimCatalog();
  }, [loadOxfordSlimCatalog]);

  // 2. 依据大类归类筛选（home/school 两套切换：home 01–05 共 30 册、school 01–16 共 314 册）
  const categoryFilteredBooks = useMemo(() => {
    const filtered = allStories.filter((book) => {
      const stage = book.stageId || "";
      if (activeSeries === "home") {
        return stage.startsWith("home/");
      } else if (activeSeries === "school") {
        return stage.startsWith("school/");
      }
      return true;
    });
    return sortBooksByOrder(filtered, activeSeries);
  }, [allStories, activeSeries]);

  // 3. 二次过滤：有关键词时跨 home+school 全量搜索（按系列/Stage/序号升序）；否则按系列展示
  const displayedBooks = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    if (kw) {
      const matched = allStories.filter((book) => {
        const t = (book.title || "").toLowerCase();
        const en = (book.sentenceEn || "").toLowerCase();
        const zh = (book.sentenceZh || "").toLowerCase();
        return t.includes(kw) || en.includes(kw) || zh.includes(kw);
      });
      return sortBooksByOrder(matched, activeSeries);
    }
    return categoryFilteredBooks;
  }, [allStories, categoryFilteredBooks, searchKeyword, activeSeries]);

  // 最近读过且未读完的最多 3 本
  const continueReadingBooks = useMemo(() => {
    return allStories
      .map((book) => ({ book, progress: progressMap[book.id] }))
      .filter(
        (item): item is { book: OxfordStory; progress: OxfordBookProgress } =>
          Boolean(item.progress && !item.progress.finished && item.progress.page >= 1)
      )
      .sort((a, b) => (b.progress.lastReadAt || 0) - (a.progress.lastReadAt || 0))
      .slice(0, 3);
  }, [allStories, progressMap]);

  // 同 Stage 按书架顺序下一本未读完的书
  const nextUnfinishedBookInStage = useMemo(() => {
    if (!activeReadingBook) return null;
    const stageBooks = sortBooksByOrder(
      allStories.filter((b) => b.stageId === activeReadingBook.stageId)
    );
    return findNextUnfinishedAfterBook(stageBooks, activeReadingBook.id, progressMap);
  }, [allStories, activeReadingBook, progressMap]);

  // 切换系列时重置分组展开状态，仅记住系列偏好
  const handleSelectSeries = (seriesId: string) => {
    setActiveSeries(seriesId);
    setExpandedStageGroups({});
    try {
      localStorage.setItem(OXFORD_SERIES_STORAGE_KEY, seriesId);
    } catch (_) {}
  };

  // 学校版按 Stage 1..16 分组（组内按序号升序）
  const schoolStageGroups = useMemo(() => {
    if (activeSeries !== "school") return [];
    const map = new Map<string, OxfordStory[]>();
    displayedBooks.forEach((book) => {
      const st = book.stageId || "school/01";
      const arr = map.get(st);
      if (arr) {
        arr.push(book);
      } else {
        map.set(st, [book]);
      }
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([stageId, books]) => {
        const stageNum = parseInt(stageId.split("/")[1] || "1", 10);
        const meta = getStageMeta(stageId);
        const shelf = SHELVES.find((s) => s.stages.includes(stageId));
        return {
          stageId,
          stageNum,
          meta,
          desc: shelf?.desc || meta.age,
          books: sortBooksByOrder(books, activeSeries),
        };
      });
  }, [activeSeries, displayedBooks]);

  // 册数 > 6 的 Stage 组在收起态启用焦点卡片带，<= 6 直接网格；展开态保持网格
  const pilotStageIds = useMemo(
    () => selectPilotStageIds(schoolStageGroups),
    [schoolStageGroups]
  );

  // ===== C 期先行：书架分页渲染（首批 24 + 续批；筛选/搜索/切系列重置）=====
  const [shelfVisibleCount, setShelfVisibleCount] = useState<number>(SHELF_PAGE_SIZE);
  useEffect(() => {
    setShelfVisibleCount(SHELF_PAGE_SIZE);
  }, [activeSeries, searchKeyword]);
  const loadMoreShelfBooks = useCallback(() => {
    setShelfVisibleCount((prev) => prev + SHELF_PAGE_SIZE);
  }, []);
  // 平铺模式（搜索结果 / 家庭版）按批次切片
  const pagedDisplayedBooks = useMemo(
    () => displayedBooks.slice(0, shelfVisibleCount),
    [displayedBooks, shelfVisibleCount]
  );
  // 学校版分组模式：批次预算按 Stage 顺序累计分配，预算外分组暂不渲染；
  // 组内展开/焦点带逻辑不变，只是可见书目受预算切片（展开后靠续批看全）。
  const schoolPagedGroups = useMemo(() => {
    let budget = shelfVisibleCount;
    const result: Array<(typeof schoolStageGroups)[number] & { totalCount: number }> = [];
    for (const group of schoolStageGroups) {
      if (budget <= 0) break;
      const take = Math.min(budget, group.books.length);
      result.push({ ...group, books: group.books.slice(0, take), totalCount: group.books.length });
      budget -= take;
    }
    return result;
  }, [schoolStageGroups, shelfVisibleCount]);
  const shelfShownCount =
    activeSeries === "school" && !searchKeyword.trim()
      ? schoolPagedGroups.reduce((sum, g) => sum + g.books.length, 0)
      : pagedDisplayedBooks.length;

  // ===== C 期先行：试读定级 + 理解题状态 =====
  const placementUid = useMemo(
    () => (user?.id ? String(user.id) : getPhonemeUserId()),
    [user?.id]
  );
  const [placementOpen, setPlacementOpen] = useState<boolean>(false);
  const [quizOpen, setQuizOpen] = useState<boolean>(false);
  const [placementResult, setPlacementResult] = useState<PlacementResult | null>(null);
  const [placementHintDismissed, setPlacementHintDismissed] = useState<boolean>(true);
  useEffect(() => {
    setPlacementResult(readPlacementResult(placementUid));
    setPlacementHintDismissed(isPlacementHintDismissed(placementUid));
  }, [placementUid]);

  // 定级选句：slim 的 sentenceEn 回落能选满 3 句则不拉任何单本；
  // 选不满时开弹窗按需逐本拉候选单本（pages 合并回目录后弹窗自动重选）
  const placementFetchAttemptedRef = useRef<boolean>(false);
  const placementOpenRef = useRef<boolean>(false);
  placementOpenRef.current = placementOpen;
  useEffect(() => {
    if (!placementOpen) {
      placementFetchAttemptedRef.current = false;
      return;
    }
    if (placementFetchAttemptedRef.current || allStories.length === 0) return;
    if (pickPlacementSentences(allStories).length >= 3) return;
    placementFetchAttemptedRef.current = true;
    (async () => {
      let local = allStoriesRef.current;
      const missingStages = ["home/02", "school/04", "school/07"].filter(
        (stageId) =>
          !pickPlacementSentences(local).some((x) => x.stageId === stageId)
      );
      const candidates = missingStages.flatMap((stageId) =>
        local
          .filter((b) => b.stageId === stageId && !(b.pages?.length))
          .slice(0, 8)
      );
      for (const candidate of candidates) {
        if (!placementOpenRef.current || pickPlacementSentences(local).length >= 3) break;
        const full = await fetchBook(candidate);
        if (full) {
          local = local.map((b) => (b.id === full.id ? full : b));
        }
      }
    })();
  }, [placementOpen, allStories, fetchBook]);

  const handleJumpToPlacementStage = useCallback(
    (result: PlacementResult) => {
      setSearchKeyword("");
      handleSelectSeries(result.series);
      if (result.series === "school") {
        setExpandedStageGroups((prev) => ({ ...prev, [result.stageId]: true }));
        // 批次预算扩到覆盖目标 Stage 全部书目，确保分组已渲染
        const schoolBooks = sortBooksByOrder(
          allStoriesRef.current.filter((b) => (b.stageId || "").startsWith("school/")),
          "school"
        );
        const targetEnd = schoolBooks.reduce(
          (acc, b, idx) => (b.stageId === result.stageId ? idx + 1 : acc),
          0
        );
        if (targetEnd > 0) {
          setShelfVisibleCount(Math.max(SHELF_PAGE_SIZE, targetEnd));
        }
        const stageNum = parseInt(result.stageId.split("/")[1] || "1", 10);
        window.setTimeout(() => {
          document
            .querySelector(`[data-testid="stage-group-${stageNum}"]`)
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 350);
      } else {
        window.setTimeout(() => {
          document
            .querySelector('[data-testid="series-tab-home"]')
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 350);
      }
    },
    // handleSelectSeries 为组件内普通函数，依赖以实际引用为准
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // 学伴二期⑥：绘本推荐入口 /stories?level=3（或 Stage 3 / school/03）跳到对应级别
  const companionLevelJumpedRef = useRef<string | null>(null);
  useEffect(() => {
    const rawLevel = searchParams.get("level");
    if (!rawLevel || allStories.length === 0) return;
    if (companionLevelJumpedRef.current === rawLevel) return;
    const direct = rawLevel.trim().match(/^(home|school)\/(\d{1,2})$/i);
    let series: "home" | "school" = /home|家庭/i.test(rawLevel) ? "home" : "school";
    let stageNum = direct ? parseInt(direct[2], 10) : parseInt(rawLevel.replace(/[^0-9]/g, ""), 10);
    if (direct) series = direct[1].toLowerCase() as "home" | "school";
    if (!Number.isFinite(stageNum) || stageNum < 1) return;
    stageNum = series === "home" ? Math.min(stageNum, 5) : Math.min(stageNum, 16);
    companionLevelJumpedRef.current = rawLevel;
    handleJumpToPlacementStage({
      levelLabel: `${series === "home" ? "家庭版" : "学校版"} Stage ${stageNum}`,
      series,
      stageId: `${series}/${String(stageNum).padStart(2, "0")}`,
      scores: [],
      passed: [],
      at: Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, allStories.length]);

  // 学伴二期⑥：绘本读完回流（随 practice-report，当前学员由 companion-service 本机选择定）
  const reportedReadingBooksRef = useRef<Set<string>>(new Set());
  const reportReadingFinished = useCallback((book: OxfordStory | null | undefined) => {
    if (!book?.id || reportedReadingBooksRef.current.has(book.id)) return;
    reportedReadingBooksRef.current.add(book.id);
    reportCompanionReading({
      book_id: book.id,
      book_title: book.title,
      completed: true,
    });
  }, []);

  const handleStartPlacementBook = useCallback((result: PlacementResult) => {
    const stageBooks = sortBooksByOrder(
      allStoriesRef.current.filter((b) => b.stageId === result.stageId),
      result.series
    );
    const firstBook =
      stageBooks.find((b) => !progressMapRef.current[b.id]?.finished) || stageBooks[0];
    if (firstBook) {
      setPreviewModalBook(firstBook);
    } else {
      toast.info("推荐级别的绘本还在加载中，请稍后再试");
    }
  }, []);

  const stopSampleAudio = useCallback(() => {
    if (sampleAudioTimerRef.current) {
      clearTimeout(sampleAudioTimerRef.current);
      sampleAudioTimerRef.current = null;
    }
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current = null;
    }
    setPlayingAudioUrl(null);
  }, []);

  // 试听原声音频（前 10 秒或整段，播完自动停）
  const handlePlaySampleAudio = (audioUrl: string) => {
    if (!audioUrl) {
      toast.info("当前绘本暂未配置原声音频");
      return;
    }
    if (playingAudioUrl === audioUrl) {
      stopSampleAudio();
      return;
    }

    stopSampleAudio();

    const audio = new Audio(audioUrl);
    sampleAudioRef.current = audio;
    setPlayingAudioUrl(audioUrl);

    sampleAudioTimerRef.current = setTimeout(() => {
      stopSampleAudio();
    }, 10000);

    audio.ontimeupdate = () => {
      if (audio.currentTime >= 10) {
        stopSampleAudio();
      }
    };
    audio.onended = () => {
      stopSampleAudio();
    };
    audio.onerror = () => {
      stopSampleAudio();
      toast.error("音频加载超时，请重试");
    };
    audio.play().catch(() => {
      stopSampleAudio();
    });
  };

  // 格式化音频秒数
  const formatAudioTime = (sec: number) => {
    if (!sec || isNaN(sec)) return "00:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
  };

  // 停止所有正在播放的阅读器音频（关闭弹窗或切换绘本时调用）
  const stopAllReadingAudios = () => {
    if (pageAudioChainTimerRef.current) {
      clearTimeout(pageAudioChainTimerRef.current);
      pageAudioChainTimerRef.current = null;
    }
    if (pageAudioRef.current) {
      pageAudioRef.current.pause();
      pageAudioRef.current = null;
    }
    if (fullAudioRef.current) {
      fullAudioRef.current.pause();
      fullAudioRef.current = null;
    }
    if (wordAudioRef.current) {
      wordAudioRef.current.pause();
      wordAudioRef.current = null;
    }
    setPageAudioPlaying(false);
    setPlayingPageNum(null);
    setFullAudioPlaying(false);
    setFullAudioBuffering(false);
    fullAudioLastSecondRef.current = -1;
    setFullAudioCurrentTime(0);
    setFullAudioDuration(0);
    setSyncedPageIndex(null);
    lastAutoSyncedMatchRef.current = -1;
  };

  // 仅停止单页逐页点读/Sonia伴读音频，不中断全书原版长音频(原声连读)
  const stopPageTtsAudioOnly = () => {
    if (pageAudioChainTimerRef.current) {
      clearTimeout(pageAudioChainTimerRef.current);
      pageAudioChainTimerRef.current = null;
    }
    if (pageAudioRef.current) {
      pageAudioRef.current.pause();
      pageAudioRef.current = null;
    }
    setPageAudioPlaying(false);
    setPlayingPageNum(null);
  };

  // 过滤占位提示语（如 "观察插画细节"、"《...》第 X 页英音原声伴读" 等非实质译文）
  const isMeaningfulTranslation = (zh: string | undefined) => {
    if (!zh) return false;
    const t = zh.trim();
    if (!t) return false;
    if (
      t.includes("原声伴读") ||
      t.includes("英音原声") ||
      t.includes("观察插画") ||
      t.includes("导读") ||
      t.includes("伴读") ||
      t.includes("细节") ||
      t.includes("重点词汇")
    ) {
      return false;
    }
    if (t.startsWith("《") && t.includes("》")) return false;
    if (t.startsWith("【") && t.includes("】")) return false;
    return true;
  };

  // 模式2：播放指定页的精准 Sonia 神经伴读音频（逐页精读：独立单页朗读，不自动跨页连读）
  const playPageTtsAudio = (pageObj: OxfordPage | undefined) => {
    if (!pageObj) return;

    // 如果该页当前正在朗读，再次点击则暂停
    if (pageAudioRef.current && playingPageNum === pageObj.page) {
      if (pageAudioChainTimerRef.current) {
        clearTimeout(pageAudioChainTimerRef.current);
        pageAudioChainTimerRef.current = null;
      }
      pageAudioRef.current.pause();
      pageAudioRef.current = null;
      setPageAudioPlaying(false);
      setPlayingPageNum(null);
      return;
    }

    // 清理之前的定时器与正在播放的音频
    if (pageAudioChainTimerRef.current) {
      clearTimeout(pageAudioChainTimerRef.current);
      pageAudioChainTimerRef.current = null;
    }
    if (pageAudioRef.current) {
      pageAudioRef.current.pause();
      pageAudioRef.current = null;
    }

    const text = pageObj.sentenceEn;
    const isCleanText = text && !text.startsWith("【") && !text.startsWith("[");

    if (!isCleanText) {
      setPageAudioPlaying(false);
      setPlayingPageNum(null);
      return;
    }

    // 暂停全书原声长音频
    if (fullAudioRef.current) {
      fullAudioRef.current.pause();
      setFullAudioPlaying(false);
    }

    let url = pageObj.ttsAudioUrl;
    if (!url) {
      const clean = text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "").trim();
      url = `https://app.sunnybridge.qzz.io/api/ai/tts?text=${encodeURIComponent(clean)}&voice=en-GB-SoniaNeural&rate=-5%`;
    }

    const audio = new Audio(url);
    pageAudioRef.current = audio;
    setPageAudioPlaying(true);
    setPlayingPageNum(pageObj.page);

    audio.onended = () => {
      setPageAudioPlaying(false);
      setPlayingPageNum(null);
    };
    audio.onerror = (e) => {
      console.warn("TTS audio load error:", e);
      setPageAudioPlaying(false);
      setPlayingPageNum(null);
    };
    audio.play().catch((err) => {
      console.warn("TTS audio play error:", err);
      setPageAudioPlaying(false);
      setPlayingPageNum(null);
    });
  };

  // 连读时间区间同步逻辑（匹配 [audioStart, audioEnd)，未匹配或 "0" 不乱跳）
  const syncFullAudioToTime = useCallback(
    (book: OxfordStory, timeSec: number, forceAlign = false) => {
      const pages = book.pages || [];
      if (pages.length === 0) return;

      let matchedIdx = -1;
      for (let i = 0; i < pages.length; i++) {
        const start = parseAudioSec(pages[i].audioStart);
        const end = parseAudioSec(pages[i].audioEnd);
        if (end > start && end > 0 && timeSec >= start && timeSec < end) {
          matchedIdx = i;
          break;
        }
      }

      setSyncedPageIndex(matchedIdx >= 0 ? matchedIdx : null);

      if (matchedIdx < 0) return;

      if (forceAlign || matchedIdx !== lastAutoSyncedMatchRef.current) {
        lastAutoSyncedMatchRef.current = matchedIdx;
        const curIdx = currentPageIndexRef.current;
        const isVisibleInSpread =
          isSpreadModeRef.current &&
          (matchedIdx === curIdx || matchedIdx === curIdx + 1);

        if (!isVisibleInSpread && matchedIdx !== curIdx) {
          setCurrentPageIndex(matchedIdx);
          currentPageIndexRef.current = matchedIdx;
          setShowFinishCard(false);
        }

        updateBookProgress(book.id, (prev) => ({
          page: getReadableProgressPage(book, matchedIdx),
          mode: "full_audio",
          finished: Boolean(prev?.finished),
          lastReadAt: Date.now(),
          shadowedPages: prev?.shadowedPages || [],
          lookupCount: prev?.lookupCount || 0,
        }));
      }
    },
    [updateBookProgress]
  );

  // 共用原版长音频初始化（用于连读播放、模式切换、开启阅读器）
  const setupFullAudio = useCallback(
    (book: OxfordStory, autoPlay: boolean, onlyIfNotStarted = false) => {
      if (!book.audioUrl) return;
      const targetUrl = book.audioUrl;
      const currentSrc = fullAudioRef.current?.src || "";
      const isSameBook = Boolean(
        fullAudioRef.current &&
          currentSrc &&
          (currentSrc === targetUrl || currentSrc.includes(book.slug))
      );

      if (!isSameBook) {
        if (fullAudioRef.current) {
          fullAudioRef.current.pause();
          fullAudioRef.current = null;
        }
        lastAutoSyncedMatchRef.current = -1;
        setSyncedPageIndex(null);
        fullAudioLastSecondRef.current = -1;
        const audio = new Audio(targetUrl);
        fullAudioRef.current = audio;
        audio.playbackRate = fullAudioRate;
        audio.ontimeupdate = () => {
          // 节流：整秒变化才 setState，避免每帧重渲染整页；同步逻辑不变
          const sec = Math.floor(audio.currentTime);
          if (sec !== fullAudioLastSecondRef.current) {
            fullAudioLastSecondRef.current = sec;
            setFullAudioCurrentTime(audio.currentTime);
          }
          const curBook = activeBookRef.current;
          if (curBook && readingModeRef.current === "full_audio") {
            syncFullAudioToTime(curBook, audio.currentTime, false);
          }
        };
        audio.onloadedmetadata = () => {
          setFullAudioDuration(audio.duration || 0);
        };
        // 大文件缓冲态：waiting 显示缓冲、canplay/playing 清除，避免像没反应
        audio.onwaiting = () => {
          if (fullAudioRef.current === audio) setFullAudioBuffering(true);
        };
        audio.oncanplay = () => {
          if (fullAudioRef.current === audio) setFullAudioBuffering(false);
        };
        audio.onplaying = () => {
          if (fullAudioRef.current === audio) {
            setFullAudioBuffering(false);
            setFullAudioPlaying(true);
          }
        };
        audio.onpause = () => {
          if (fullAudioRef.current === audio) setFullAudioBuffering(false);
        };
        audio.onended = () => {
          setFullAudioPlaying(false);
          setFullAudioBuffering(false);
          setSyncedPageIndex(null);
          lastAutoSyncedMatchRef.current = -1;
          const curBook = activeBookRef.current;
          if (curBook) {
            updateBookProgress(curBook.id, (prev) => ({
              page: getReadableProgressPage(curBook, currentPageIndexRef.current),
              mode: "full_audio",
              finished: true,
              lastReadAt: Date.now(),
              shadowedPages: prev?.shadowedPages || [],
              lookupCount: prev?.lookupCount || 0,
            }));
          }
          reportReadingFinished(curBook);
          setShowFinishCard(true);
        };
        audio.onerror = () => {
          setFullAudioPlaying(false);
          setFullAudioBuffering(false);
          toast.error("原版长音频加载失败，请检查网络");
        };
      }

      if (autoPlay) {
        const audio = fullAudioRef.current;
        if (!audio) return;
        // 同一本书已在播：不重复 play、不打断（单本 pages 到达时尤其重要）
        if (isSameBook && !audio.paused) {
          setFullAudioPlaying(true);
          return;
        }
        // 单本到达的补启动：slim 开书时已建过音频（在播或被自动播放拦截）就不再重试，
        // 避免非用户手势下重复失败、重复弹提示；用户点播放按钮即可开始
        if (isSameBook && onlyIfNotStarted) return;
        setFullAudioBuffering(true);
        audio
          .play()
          .then(() => {
            if (fullAudioRef.current === audio) {
              setFullAudioPlaying(true);
            }
          })
          .catch((e) => {
            console.warn("Full audio play error:", e);
            if (fullAudioRef.current !== audio) return;
            setFullAudioPlaying(false);
            setFullAudioBuffering(false);
            // AbortError 多为用户主动暂停/切书打断 play()，不弹提示；其余（如自动播放拦截）明确告知
            if (e?.name !== "AbortError") {
              toast.info("原声未能自动播放，点播放按钮开始");
            }
          });
      }
    },
    [fullAudioRate, syncFullAudioToTime, updateBookProgress]
  );

  // 模式1：原版整本长音频播放/暂停
  const toggleFullAudio = () => {
    if (!activeReadingBook?.audioUrl) {
      toast.info("当前绘本未配置原声音频");
      return;
    }

    // 暂停逐页点读音频
    if (pageAudioRef.current) {
      pageAudioRef.current.pause();
      pageAudioRef.current = null;
      setPageAudioPlaying(false);
      setPlayingPageNum(null);
    }

    if (fullAudioPlaying || fullAudioBuffering) {
      fullAudioRef.current?.pause();
      setFullAudioPlaying(false);
      setFullAudioBuffering(false);
    } else {
      setupFullAudio(activeReadingBook, true);
    }
  };

  const handleSeekFullAudio = (time: number) => {
    if (fullAudioRef.current) {
      lastAutoSyncedMatchRef.current = -1;
      fullAudioRef.current.currentTime = time;
      fullAudioLastSecondRef.current = Math.floor(time);
      setFullAudioCurrentTime(time);
      const curBook = activeBookRef.current;
      if (curBook && readingModeRef.current === "full_audio") {
        syncFullAudioToTime(curBook, time, true);
      }
    }
  };

  const handleToggleRate = () => {
    const rates = [0.8, 1, 1.25];
    const nextIdx = (rates.indexOf(fullAudioRate) + 1) % rates.length;
    const nextRate = rates[nextIdx];
    setFullAudioRate(nextRate);
    if (fullAudioRef.current) {
      fullAudioRef.current.playbackRate = nextRate;
    }
  };

  // 切换阅读模式（原地切换并保留当前页码）
  const handleSwitchReadingMode = (mode: "page_tts" | "full_audio") => {
    setReadingMode(mode);
    readingModeRef.current = mode;
    persistReadingMode(mode);
    setSyncedPageIndex(null);

    let targetRawIdx = currentPageIndexRef.current;
    if (mode === "page_tts" && skipNoSentencePagesRef.current && activeReadingBook?.pages?.length) {
      const readable = getReadablePageIndices(activeReadingBook);
      if (readable.length > 0 && !readable.includes(targetRawIdx)) {
        const nextReadable = readable.find((r) => r >= targetRawIdx) ?? readable[readable.length - 1];
        targetRawIdx = nextReadable;
        setCurrentPageIndex(targetRawIdx);
        currentPageIndexRef.current = targetRawIdx;
      }
    }

    if (activeReadingBook && activeReadingBook.pages?.length > 0) {
      updateBookProgress(activeReadingBook.id, (prev) => ({
        page: getReadableProgressPage(activeReadingBook, targetRawIdx),
        mode,
        finished: Boolean(prev?.finished),
        lastReadAt: Date.now(),
        shadowedPages: prev?.shadowedPages || [],
        lookupCount: prev?.lookupCount || 0,
      }));
    }

    if (mode === "full_audio") {
      if (pageAudioRef.current) {
        pageAudioRef.current.pause();
        pageAudioRef.current = null;
        setPageAudioPlaying(false);
        setPlayingPageNum(null);
      }
      if (activeReadingBook?.audioUrl) {
        setupFullAudio(activeReadingBook, false);
      }
    } else {
      if (fullAudioRef.current) {
        fullAudioRef.current.pause();
        setFullAudioPlaying(false);
      }
      if (autoPlayPageAudio && activeReadingBook) {
        const p = activeReadingBook.pages?.[targetRawIdx];
        if (p) setTimeout(() => playPageTtsAudio(p), 150);
      }
    }
  };

  const startReaderWaitTimer = useCallback(() => {
    if (readerLoadTimerRef.current) {
      clearTimeout(readerLoadTimerRef.current);
    }
    readerLoadTimerRef.current = setTimeout(() => {
      const cur = activeBookRef.current;
      if (cur && (!cur.pages || cur.pages.length === 0)) {
        setReaderLoadFailed(true);
      }
    }, 10000);
  }, []);

  const resolveInitialRawIndex = useCallback(
    (targetBook: OxfordStory, mode: "page_tts" | "full_audio", requestedOffset: number): number => {
      const pages = targetBook.pages || [];
      if (pages.length === 0) return Math.max(0, requestedOffset);
      if (mode === "page_tts" && skipNoSentencePagesRef.current) {
        const readable = getReadablePageIndices(targetBook);
        if (readable.length > 0) {
          const clampedR = Math.max(0, Math.min(requestedOffset, readable.length - 1));
          return readable[clampedR];
        }
      }
      if (mode === "full_audio" && requestedOffset > 0) {
        return fromProgressPageToRawIndex(targetBook, requestedOffset + 1);
      }
      return Math.max(0, Math.min(requestedOffset, pages.length - 1));
    },
    []
  );

  // 单本 pages 到达后填充正在等待的阅读器（仍是同一本书才填充，防关书/切书竞态）
  const applyFetchedBookToReader = useCallback(
    (fullBook: OxfordStory): boolean => {
      if (activeBookRef.current?.id !== fullBook.id) return false;
      if (readerLoadTimerRef.current) {
        clearTimeout(readerLoadTimerRef.current);
        readerLoadTimerRef.current = null;
      }
      const mode = readingModeRef.current;
      const clampedPage = resolveInitialRawIndex(
        fullBook,
        mode,
        pendingInitialOffsetRef.current
      );
      setActiveReadingBook(fullBook);
      setCurrentPageIndex(clampedPage);
      currentPageIndexRef.current = clampedPage;
      setReaderLoadingPages(false);
      setReaderLoadFailed(false);
      updateBookProgress(fullBook.id, (prev) => ({
        page: getReadableProgressPage(fullBook, clampedPage),
        mode,
        finished: Boolean(prev?.finished),
        lastReadAt: Date.now(),
        shadowedPages: prev?.shadowedPages || [],
        lookupCount: prev?.lookupCount || 0,
      }));
      if (mode === "full_audio") {
        // onlyIfNotStarted：slim 开书时已启动的同一本书不重复启动/打断
        if (fullBook.audioUrl) setupFullAudio(fullBook, true, true);
      } else if (autoPlayPageAudio && fullBook.pages?.[clampedPage]) {
        const page = fullBook.pages[clampedPage];
        pageAudioChainTimerRef.current = setTimeout(
          () => playPageTtsAudio(page),
          300
        );
      }
      return true;
    },
    [autoPlayPageAudio, resolveInitialRawIndex, setupFullAudio, updateBookProgress]
  );

  // 开启大屏沉浸阅读器（支持指定起始页 initialPage；无 pages 时手势内启原声并拉单本填充）
  const handleOpenBookReader = (
    book: OxfordStory,
    initialMode: "page_tts" | "full_audio" = "page_tts",
    initialPage = 0
  ) => {
    stopSampleAudio();
    stopAllReadingAudios();
    // 打开阅读器才触发词典加载（不空闲预拉，只拉一次）
    loadOxfordDict();
    if (readerLoadTimerRef.current) {
      clearTimeout(readerLoadTimerRef.current);
      readerLoadTimerRef.current = null;
    }

    let target = book;
    if (!book.pages || book.pages.length === 0) {
      const found =
        fetchedBooksRef.current.get(book.id) ||
        allStoriesRef.current.find(
          (s) => s.id === book.id && s.pages && s.pages.length > 0
        );
      if (found?.pages?.length) target = found;
    }

    const hasPages = Boolean(target.pages && target.pages.length > 0);
    pendingInitialOffsetRef.current = Math.max(0, initialPage);
    const clampedPage = hasPages
      ? resolveInitialRawIndex(target, initialMode, initialPage)
      : Math.max(0, initialPage);

    setActiveReadingBook(target);
    // 同步 ref：单本可能在下一次渲染前就返回，填充判断要认这本
    activeBookRef.current = target;
    setShowFinishCard(false);
    setSkipNoSentencePages(true);
    skipNoSentencePagesRef.current = true;
    setCurrentPageIndex(clampedPage);
    currentPageIndexRef.current = clampedPage;
    setSelectedWord(null);
    setReadingMode(initialMode);
    readingModeRef.current = initialMode;

    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setIsSpreadMode(false);
      isSpreadModeRef.current = false;
    }

    if (!hasPages) {
      setReaderLoadingPages(true);
      setReaderLoadFailed(false);
      startReaderWaitTimer();
      // slim 已有 audioUrl：原声在用户手势内立即启动，不等单本 pages 到达，
      // 否则到达后的非手势 play() 会被浏览器自动播放策略拦截而无声
      if (initialMode === "full_audio" && target.audioUrl) {
        setupFullAudio(target, true);
      }
      fetchBook(target).then((full) => {
        if (full) {
          applyFetchedBookToReader(full);
        } else if (activeBookRef.current?.id === target.id) {
          setReaderLoadingPages(false);
          setReaderLoadFailed(true);
        }
      });
      return;
    }

    setReaderLoadingPages(false);
    setReaderLoadFailed(false);
    updateBookProgress(target.id, (prev) => ({
      page: getReadableProgressPage(target, clampedPage),
      mode: initialMode,
      finished: Boolean(prev?.finished),
      lastReadAt: Date.now(),
      shadowedPages: prev?.shadowedPages || [],
      lookupCount: prev?.lookupCount || 0,
    }));

    if (initialMode === "full_audio") {
      if (target.audioUrl) {
        setupFullAudio(target, true);
      }
    } else {
      // 模式2逐页精读，若开启自动朗读则立即播放指定页
      if (autoPlayPageAudio && target.pages?.[clampedPage]) {
        const page = target.pages[clampedPage];
        pageAudioChainTimerRef.current = setTimeout(
          () => playPageTtsAudio(page),
          300
        );
      }
    }
  };

  // 阅读器内页加载失败重试：只重拉当前单本
  const handleRetryReaderLoad = () => {
    const current = activeBookRef.current;
    if (!current) return;
    setReaderLoadFailed(false);
    setReaderLoadingPages(true);
    startReaderWaitTimer();
    fetchBook(current).then((full) => {
      if (full) {
        applyFetchedBookToReader(full);
      } else if (activeBookRef.current?.id === current.id) {
        setReaderLoadingPages(false);
        setReaderLoadFailed(true);
      }
    });
  };

  const handleCloseBookReader = (reopenPreview = false) => {
    const currentBook = activeBookRef.current;
    if (readerLoadTimerRef.current) {
      clearTimeout(readerLoadTimerRef.current);
      readerLoadTimerRef.current = null;
    }
    stopAllReadingAudios();
    if (currentBook && currentBook.pages && currentBook.pages.length > 0) {
      updateBookProgress(currentBook.id, (prev) => ({
        page: getReadableProgressPage(currentBook, currentPageIndexRef.current),
        mode: readingModeRef.current,
        finished: Boolean(prev?.finished),
        lastReadAt: Date.now(),
        shadowedPages: prev?.shadowedPages || [],
        lookupCount: prev?.lookupCount || 0,
      }));
    }
    setActiveReadingBook(null);
    activeBookRef.current = null;
    lastRestoredKeyRef.current = "";
    setReaderLoadingPages(false);
    setReaderLoadFailed(false);
    setShowFinishCard(false);
    if (!reopenPreview) {
      try {
        const saved = sessionStorage.getItem("sb_last_read");
        if (saved) {
          const parsed = JSON.parse(saved);
          sessionStorage.setItem("sb_last_read", JSON.stringify({ ...parsed, closed: true }));
        }
      } catch (_) {}
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("bookId");
        next.delete("page");
        next.delete("shadowModal");
        return next;
      });
    } else if (currentBook) {
      setPreviewModalBook(currentBook);
    }
  };

  // 点击书卡：每次进书都弹模式选择窗
  const handleSelectBookCard = (book: OxfordStory) => {
    setPreviewModalBook(book);
  };

  // 实时记录当前阅读绘本、页码与模式到 sessionStorage，确保任意跳转或意外刷新都能精准返回
  useEffect(() => {
    if (activeReadingBook) {
      try {
        sessionStorage.setItem(
          "sb_last_read",
          JSON.stringify({
            bookId: activeReadingBook.id,
            slug: activeReadingBook.slug,
            pageNum: getReadableProgressPage(activeReadingBook, currentPageIndex),
            mode: readingMode,
            showShadowModal: Boolean(shadowSentenceModalData),
            closed: false,
          })
        );
      } catch (_) {}
    }
  }, [activeReadingBook, currentPageIndex, readingMode, shadowSentenceModalData]);

  // 从 URL 参数 (?bookId=...&page=...&shadowModal=true) 或 sessionStorage 恢复阅读状态：
  // 等 slim 目录到齐后按 id/slug 定位，再拉单本填充（目录里没有则直接按 id/slug 拉单本）
  useEffect(() => {
    if (!catalogLoaded) return;

    let targetBookId = searchParams.get("bookId");
    let targetPageStr = searchParams.get("page");
    let targetShadowModal = searchParams.get("shadowModal") === "true";
    let restoredMode: "page_tts" | "full_audio" = savedReadingMode || "page_tts";

    if (!targetBookId) {
      try {
        const saved = sessionStorage.getItem("sb_last_read");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (!parsed.closed) {
            targetBookId = parsed.bookId || parsed.slug;
            targetPageStr = String(parsed.pageNum || 1);
            targetShadowModal = Boolean(parsed.showShadowModal);
            if (parsed.mode === "full_audio" || parsed.mode === "page_tts") {
              restoredMode = parsed.mode;
            }
          }
        }
      } catch (_) {}
    }

    if (!targetBookId) return;
    const restoreKey = `${targetBookId}_${targetPageStr}_${targetShadowModal}`;
    if (lastRestoredKeyRef.current === restoreKey) return;

    const book = allStories.find(
      (b) =>
        b.id === targetBookId ||
        b.slug === targetBookId ||
        b.title === targetBookId ||
        b.title.includes(targetBookId)
    );
    // 阅读器已打开同一本书：不要重复恢复开书，
    // 否则 handleOpenBookReader 里的 stopAllReadingAudios 会打断正在播的原声并从头重播
    if (book && activeBookRef.current?.id === book.id) {
      lastRestoredKeyRef.current = restoreKey;
      return;
    }
    lastRestoredKeyRef.current = restoreKey;
    const pageIdx = targetPageStr ? Math.max(0, parseInt(targetPageStr, 10) - 1) : 0;

    const openRestored = (target: OxfordStory) => {
      if (activeBookRef.current?.id === target.id) return;
      handleOpenBookReader(target, restoredMode, pageIdx);
      if (targetShadowModal) {
        fetchBook(target).then((full) => {
          const p = (full || target).pages?.[pageIdx];
          if (p?.sentenceEn) {
            const clean = p.sentenceEn.trim();
            const sents = splitTextIntoSentences(clean);
            setShadowSentenceModalData({
              bookTitle: formatBookTitle(target.title),
              pageNum: pageIdx + 1,
              fullText: clean,
              sentences: sents.length > 1 ? sents : [clean],
            });
          }
        });
      }
    };

    if (book) {
      openRestored(book);
    } else {
      // slim 目录里没有（或标题对不上）：直接按 id/slug 拉单本
      fetchBook(targetBookId).then((full) => {
        if (full) openRestored(full);
      });
    }
    // handleOpenBookReader 为组件内普通函数，恢复只由目录到齐/参数变化触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogLoaded, allStories, searchParams, savedReadingMode, fetchBook]);

  // 翻页逻辑（精读默认跳过无句页；连读手动翻页不锁死，下次时间跨页自动重对齐）
  const handlePrevPage = () => {
    if (!activeReadingBook || !activeReadingBook.pages?.length) return;
    const navIndices = getNavIndicesForBook(
      activeReadingBook,
      readingMode,
      skipNoSentencePages
    );
    if (navIndices.length === 0) return;

    const curPos = navIndices.indexOf(currentPageIndex);
    const safePos = curPos >= 0 ? curPos : 0;
    const step = isSpreadMode ? 2 : 1;
    const nextPos = Math.max(0, safePos - step);
    if (nextPos === safePos && curPos >= 0) return;
    const nextIdx = navIndices[nextPos];

    // 清理逐页点读音频与连读定时器
    stopPageTtsAudioOnly();

    // 仅在非原声连读模式下停止全书长音频；原声连读模式(full_audio)下翻页音频连贯播放，不中断
    if (readingMode !== "full_audio") {
      if (fullAudioRef.current && fullAudioPlaying) {
        fullAudioRef.current.pause();
        setFullAudioPlaying(false);
      }
    }

    setShowFinishCard(false);
    setCurrentPageIndex(nextIdx);
    currentPageIndexRef.current = nextIdx;
    setSelectedWord(null);
    setSelectedWordTranslation(null);

    updateBookProgress(activeReadingBook.id, (prev) => ({
      page: getReadableProgressPage(activeReadingBook, nextIdx),
      mode: readingMode,
      finished: Boolean(prev?.finished),
      lastReadAt: Date.now(),
      shadowedPages: prev?.shadowedPages || [],
      lookupCount: prev?.lookupCount || 0,
    }));

    // 模式2逐页精读且开启自动伴读时，翻页自动朗读新页（仅朗读新页）
    if (readingMode === "page_tts" && autoPlayPageAudio) {
      const p = activeReadingBook.pages?.[nextIdx];
      if (p) {
        pageAudioChainTimerRef.current = setTimeout(() => playPageTtsAudio(p), 200);
      }
    }
  };

  const handleNextPage = () => {
    if (!activeReadingBook || !activeReadingBook.pages?.length) return;
    const navIndices = getNavIndicesForBook(
      activeReadingBook,
      readingMode,
      skipNoSentencePages
    );
    if (navIndices.length === 0) return;

    const curPos = navIndices.indexOf(currentPageIndex);
    const safePos = curPos >= 0 ? curPos : 0;
    const step = isSpreadMode ? 2 : 1;
    const nextPos = Math.min(navIndices.length - 1, safePos + step);
    const isAlreadyAtLastSpread = safePos >= navIndices.length - (isSpreadMode ? 2 : 1);

    if (isAlreadyAtLastSpread || (nextPos === safePos && curPos >= 0)) {
      if (readingMode === "page_tts" && !showFinishCard) {
        updateBookProgress(activeReadingBook.id, (prev) => ({
          page: getReadableProgressPage(activeReadingBook, currentPageIndex),
          mode: readingMode,
          finished: true,
          lastReadAt: Date.now(),
          shadowedPages: prev?.shadowedPages || [],
          lookupCount: prev?.lookupCount || 0,
        }));
        reportReadingFinished(activeReadingBook);
        setShowFinishCard(true);
      }
      return;
    }

    const nextIdx = navIndices[nextPos];

    // 清理逐页点读音频与连读定时器
    stopPageTtsAudioOnly();

    // 仅在非原声连读模式下停止全书长音频；原声连读模式(full_audio)下翻页音频连贯播放，不中断
    if (readingMode !== "full_audio") {
      if (fullAudioRef.current && fullAudioPlaying) {
        fullAudioRef.current.pause();
        setFullAudioPlaying(false);
      }
    }

    setCurrentPageIndex(nextIdx);
    currentPageIndexRef.current = nextIdx;
    setSelectedWord(null);
    setSelectedWordTranslation(null);

    const lastVisiblePos =
      nextPos + (isSpreadMode && nextPos + 1 < navIndices.length ? 1 : 0);
    const reachedEnd =
      readingMode === "page_tts" && lastVisiblePos >= navIndices.length - 1;

    updateBookProgress(activeReadingBook.id, (prev) => ({
      page: getReadableProgressPage(activeReadingBook, nextIdx),
      mode: readingMode,
      finished: Boolean(prev?.finished) || reachedEnd,
      lastReadAt: Date.now(),
      shadowedPages: prev?.shadowedPages || [],
      lookupCount: prev?.lookupCount || 0,
    }));

    if (reachedEnd) {
      reportReadingFinished(activeReadingBook);
      setShowFinishCard(true);
    } else if (readingMode === "page_tts" && autoPlayPageAudio) {
      // 模式2逐页精读且开启自动伴读时，翻页自动朗读新页（仅朗读新页）
      const p = activeReadingBook.pages?.[nextIdx];
      if (p) {
        pageAudioChainTimerRef.current = setTimeout(() => playPageTtsAudio(p), 200);
      }
    }
  };

  // 触控左右滑手势翻页（与点词、按钮点击不冲突：横向位移与方向比例阈值判定）
  const handleReaderTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, a, label, [data-no-swipe]")) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
    };
  };

  const handleReaderTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || showFinishCard || readerLoadingPages) return;
    if (e.changedTouches.length !== 1) return;

    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Date.now() - start.time;

    if (dt < 800 && Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      suppressWordClickUntilRef.current = Date.now() + 300;
      if (dx < 0) {
        handleNextPage();
      } else {
        handlePrevPage();
      }
    }
  };

  const handleReaderTouchCancel = () => {
    touchStartRef.current = null;
  };

  // 键盘快捷键监听
  useEffect(() => {
    if (!activeReadingBook) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        handlePrevPage();
      } else if (e.key === "ArrowRight") {
        handleNextPage();
      } else if (e.key === " " && e.target === document.body) {
        e.preventDefault();
        if (readingMode === "full_audio") {
          toggleFullAudio();
        } else {
          const curPageObj = activeReadingBook.pages?.[currentPageIndex];
          if (curPageObj) playPageTtsAudio(curPageObj);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeReadingBook, isSpreadMode, currentPageIndex, readingMode, autoPlayPageAudio, showFinishCard, skipNoSentencePages]);

  // Azure TTS 单词发音
  const playWordPronunciation = (cleanWord: string) => {
    if (!cleanWord) return;
    try {
      if (wordAudioRef.current) {
        wordAudioRef.current.pause();
        wordAudioRef.current = null;
      }
      const ttsUrl = `https://app.sunnybridge.qzz.io/api/ai/tts?text=${encodeURIComponent(cleanWord)}&voice=en-GB-SoniaNeural`;
      const audio = new Audio(ttsUrl);
      wordAudioRef.current = audio;
      audio.play().catch(() => {});
    } catch (_) {}
  };

  // 记录本册查词次数 +1
  const incrementBookLookupCount = (bookId?: string) => {
    if (!bookId) return;
    const curBook = activeBookRef.current;
    updateBookProgress(bookId, (prev) => ({
      page:
        prev?.page ||
        (curBook ? getReadableProgressPage(curBook, currentPageIndexRef.current) : 1),
      mode: prev?.mode || readingModeRef.current,
      finished: Boolean(prev?.finished),
      lastReadAt: Date.now(),
      shadowedPages: prev?.shadowedPages || [],
      lookupCount: (prev?.lookupCount || 0) + 1,
    }));
  };

  // 点词发音与中英释义查询
  const handleWordClick = async (word: string) => {
    if (Date.now() < suppressWordClickUntilRef.current) return;
    const clean = word.replace(/[^a-zA-Z]/g, "").toLowerCase();
    if (!clean) return;
    setSelectedWord(clean);
    playWordPronunciation(clean);
    const targetBookId = activeBookRef.current?.id;

    // 1. 如果内存缓存中已有释义，直接瞬时展示 (0 延迟)
    if (wordTranslationCacheRef.current[clean]) {
      const cached = wordTranslationCacheRef.current[clean];
      setSelectedWordTranslation(cached.translation);
      setSelectedWordPhonetic(cached.phonetic);
      setSelectedWordLoading(false);
      incrementBookLookupCount(targetBookId);
      return;
    }

    // 2. 如果本地牛津核心字典（1.9万高频词）收录，直接毫秒级秒出！
    if (localOxfordDictRef.current && localOxfordDictRef.current[clean]) {
      const [phonetic, trans] = localOxfordDictRef.current[clean];
      setSelectedWordPhonetic(phonetic || "");
      setSelectedWordTranslation(trans);
      setSelectedWordLoading(false);
      wordTranslationCacheRef.current[clean] = {
        translation: trans,
        phonetic: phonetic || "",
      };
      incrementBookLookupCount(targetBookId);
      return;
    }

    // 3. 异步查询服务端 77 万词 ECDICT 词典库
    setSelectedWordTranslation(null);
    setSelectedWordPhonetic(null);
    setSelectedWordLoading(true);
    try {
      const curPageObj = activeReadingBook?.pages?.[currentPageIndex];
      const context = curPageObj?.sentenceEn || "";
      const url = `https://app.sunnybridge.qzz.io/api/dictionary?word=${encodeURIComponent(clean)}&context=${encodeURIComponent(context)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const trans = data.translation || (data.data && data.data.translation) || "";
        const phonetic = data.phonetic || data.pronunciation || "";
        const formatted = trans || "常用词汇";
        wordTranslationCacheRef.current[clean] = {
          translation: formatted,
          phonetic,
        };
        setSelectedWordTranslation(formatted);
        setSelectedWordPhonetic(phonetic);
        incrementBookLookupCount(targetBookId);
      } else {
        setSelectedWordTranslation("常用词汇");
        setSelectedWordPhonetic("");
      }
    } catch (e) {
      setSelectedWordTranslation("常用词汇");
      setSelectedWordPhonetic("");
    } finally {
      setSelectedWordLoading(false);
    }
  };

  // 收藏到云端生词本
  const handleSaveToVocabulary = async (word: string) => {
    try {
      const curPageObj = activeReadingBook?.pages?.[currentPageIndex];
      const sentence = curPageObj?.sentenceEn || activeReadingBook?.title || "";

      const res = await fetch("https://app.sunnybridge.qzz.io/api/lookups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word,
          pronunciation: selectedWordPhonetic || "",
          translation: selectedWordTranslation || "",
          context: sentence,
          source_type: "oxford_reader",
        }),
      });

      if (res.ok) {
        toast.success(`已收藏「${word}」到生词本。`);
      } else {
        toast.success(`「${word}」已在生词本中。`);
      }
    } catch (e) {
      toast.success(`已在本地收藏「${word}」。`);
    }
    setSelectedWord(null);
  };

  // 原地唤起发音魔法纠错舱进行跟读评测
  const handleGoToPronunciation = (sentence: string, pageNum?: number) => {
    stopAllReadingAudios();

    const currentBook = activeReadingBook;
    const curPageNum = pageNum || curPage?.page || (currentPageIndex + 1);
    const targetBookId = currentBook?.id;

    const clean = (sentence || "")
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    const audioParam = clean
      ? `https://app.sunnybridge.qzz.io/api/ai/tts?text=${encodeURIComponent(clean)}&voice=en-GB-SoniaNeural&rate=-5%`
      : "";

    const pageObj =
      currentBook?.pages?.find((p) => p.page === curPageNum) ||
      currentBook?.pages?.[currentPageIndexRef.current];
    const translation = pageObj?.sentenceZh || "";

    openAssessment({
      referenceText: clean,
      audioUrl: audioParam,
      translation,
      source: "story",
      contextTitle: currentBook ? `《${formatBookTitle(currentBook.title)}》第 ${curPageNum} 页` : `第 ${curPageNum} 页`,
      bookMeta: currentBook ? {
        bookId: currentBook.id,
        bookTitle: formatBookTitle(currentBook.title),
        page: curPageNum,
        returnToModal: true,
      } : undefined,
      onSuccess: () => {
        toast.success("发音评测完成，报告已生成。");
        if (targetBookId) {
          updateBookProgress(targetBookId, (prev) => {
            const existing = prev?.shadowedPages || [];
            const nextPages = existing.includes(curPageNum)
              ? existing
              : [...existing, curPageNum];
            return {
              page:
                prev?.page ||
                (currentBook
                  ? getReadableProgressPage(currentBook, currentPageIndexRef.current)
                  : 1),
              mode: prev?.mode || readingModeRef.current,
              finished: Boolean(prev?.finished),
              lastReadAt: Date.now(),
              shadowedPages: nextPages,
              lookupCount: prev?.lookupCount || 0,
            };
          });
        }
      },
    });
  };

  // 触发跟读：根据短句或长文本自动分流
  const handleTriggerShadowing = (sentence: string, pageNum: number) => {
    if (!sentence) return;
    const clean = sentence.trim();
    const sentences = splitTextIntoSentences(clean);
    const wordCount = clean.split(/\s+/).filter(Boolean).length;

    // 低阶绘本或短句（<= 1 句且 <= 12 词）：直接直达 AI 评测，极致快捷
    if (sentences.length <= 1 && wordCount <= 12) {
      handleGoToPronunciation(clean, pageNum);
      return;
    }

    // 高阶长诗或多句段落：弹出逐句精练 / 整段挑战弹窗
    setShadowSentenceModalData({
      bookTitle: formatBookTitle(activeReadingBook?.title) || "牛津绘本",
      pageNum,
      fullText: clean,
      sentences: sentences.length > 1 ? sentences : [clean],
    });
  };

  const activeNavIndices = useMemo(
    () =>
      getNavIndicesForBook(
        activeReadingBook,
        readingMode,
        skipNoSentencePages
      ),
    [activeReadingBook, readingMode, skipNoSentencePages]
  );
  const activeNavPos = useMemo(() => {
    if (activeNavIndices.length === 0) return 0;
    const idx = activeNavIndices.indexOf(currentPageIndex);
    return idx >= 0 ? idx : 0;
  }, [activeNavIndices, currentPageIndex]);
  const curRawPageIndex = activeNavIndices[activeNavPos] ?? currentPageIndex;
  const nextRawPageIndex =
    isSpreadMode && activeNavPos + 1 < activeNavIndices.length
      ? activeNavIndices[activeNavPos + 1]
      : null;
  const curPage = activeReadingBook?.pages?.[curRawPageIndex];
  const nextPage =
    nextRawPageIndex !== null ? activeReadingBook?.pages?.[nextRawPageIndex] : null;
  const activeBookProgress = activeReadingBook ? progressMap[activeReadingBook.id] : undefined;
  const activePagesCount = activeNavIndices.length;
  const totalBookPagesCount = activeReadingBook?.pages?.length || 0;
  const readableBookPagesCount = getReadablePageCount(activeReadingBook);
  const skippedNonTextCount = Math.max(0, totalBookPagesCount - readableBookPagesCount);
  const parentTipsPages = useMemo(() => {
    if (!activeReadingBook?.stageId?.startsWith("home/")) return [];
    return (activeReadingBook.pages || []).filter(
      (p) => isTipsForReadingPage(p) && Boolean((p.sentenceEn || "").trim() || (p.tip || "").trim())
    );
  }, [activeReadingBook]);
  const isReaderAtLastSpread =
    activePagesCount > 0 &&
    activeNavPos >= activePagesCount - (isSpreadMode ? 2 : 1);
  const canTriggerFinishClick =
    readingMode === "page_tts" && isReaderAtLastSpread && !showFinishCard;

  return (
    <div className="w-full relative pb-16">
      {/* 顶部主横幅与搜索区（海洋青令牌，只保留一处 344 册） */}
      <div className="relative overflow-hidden bg-surface border-b border-hairline p-3.5 sm:px-5 sm:py-4 md:px-8 md:py-5">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 md:gap-6">
          <div className="flex items-center gap-3 md:gap-4 min-w-0">
            <div className="size-10 md:size-14 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm shrink-0">
              <BookOpenIcon className="size-5 md:size-7" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 md:gap-2 mb-0.5 md:mb-1">
                <h1 className="text-lg md:text-3xl font-black text-ink tracking-tight truncate">
                  牛津分级阅读 · 344 册
                </h1>
              </div>
              <p className="text-xs md:text-sm text-ink-muted leading-relaxed line-clamp-1 md:line-clamp-none">
                分级双语阅读 · 涵盖家庭版 1–5 级与学校版 1–16 级，支持整本原声连读与逐页精读跟读。
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            {/* 搜索框 */}
            <div className="relative flex-1 md:w-64">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-muted" aria-hidden="true" />
              <Input
                placeholder="搜索绘本书名、关键词..."
                className="pl-9 h-9 md:h-10 rounded-md bg-canvas border-hairline focus-visible:border-primary text-xs text-ink placeholder:text-ink-muted"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="placement-entry-btn"
              onClick={() => setPlacementOpen(true)}
              className="shrink-0 min-h-[44px] h-10 md:h-11 px-3.5 rounded-md font-black text-xs border-primary/50 text-primary hover:bg-primary/10 gap-1.5 cursor-pointer"
            >
              <CompassIcon className="size-4" aria-hidden="true" />
              <span>测一测适合读哪一级</span>
            </Button>
          </div>
        </div>
      </div>

      {/* 3. 页面核心内容区域 */}
      <div className="max-w-6xl mx-auto px-3 py-3 md:px-8 md:py-4 space-y-3 md:space-y-4">
        {/* 离线目录提示 */}
        {isOfflineCatalog && (
          <div
            data-testid="offline-catalog-notice"
            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-md bg-surface-muted border border-hairline text-[11px] font-bold text-ink"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-accent shrink-0" aria-hidden="true" />
              离线目录 · 当前展示本地缓存目录，联网后可重试更新
            </span>
            <button
              type="button"
              onClick={() => loadOxfordSlimCatalog()}
              className="text-primary underline hover:no-underline cursor-pointer shrink-0"
            >
              刷新
            </button>
          </div>
        )}

        {/* C 期：定级首次提示（可关闭、不强弹）/ 推荐级别小标 */}
        {!placementHintDismissed && !placementResult && !loading && (
          <div
            data-testid="placement-hint"
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-primary/5 border border-primary/25 text-xs font-bold text-ink"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <CompassIcon className="size-4 text-primary shrink-0" aria-hidden="true" />
              <span className="truncate">不知道从哪一级开始？跟读 3 句话测一测。</span>
            </span>
            <span className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPlacementOpen(true)}
                className="text-primary underline hover:no-underline cursor-pointer"
              >
                去测一测
              </button>
              <button
                type="button"
                aria-label="关闭定级提示"
                onClick={() => {
                  dismissPlacementHint(placementUid);
                  setPlacementHintDismissed(true);
                }}
                className="size-8 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            </span>
          </div>
        )}
        {placementResult && (
          <div
            data-testid="placement-recommendation"
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-surface border border-hairline text-xs font-bold text-ink"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <AwardIcon className="size-4 text-primary shrink-0" aria-hidden="true" />
              <span className="truncate">
                你的推荐级别：{placementResult.levelLabel}
              </span>
            </span>
            <span className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => handleJumpToPlacementStage(placementResult)}
                className="text-primary underline hover:no-underline cursor-pointer"
              >
                跳到这一级
              </button>
              <button
                type="button"
                onClick={() => setPlacementOpen(true)}
                className="text-ink-muted underline hover:no-underline hover:text-ink cursor-pointer"
              >
                重测
              </button>
            </span>
          </div>
        )}

        {/* 1. 核心系列切换 (Series Tabs) */}
        <div className="flex items-center gap-2 pb-2 border-b border-hairline overflow-x-auto whitespace-nowrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {SERIES_CATEGORIES.map((cat) => {
            const isActive = activeSeries === cat.id;
            return (
              <button
                key={cat.id}
                data-testid={`series-tab-${cat.id}`}
                onClick={() => handleSelectSeries(cat.id)}
                className={`shrink-0 flex items-center gap-1.5 md:gap-2 px-3.5 py-2 md:px-4 md:py-2.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-surface hover:bg-surface-muted text-ink-muted hover:text-ink border border-hairline"
                }`}
              >
                {renderShelfIcon(cat.iconKey, "size-4 shrink-0")}
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>

        {/* 1.5 继续阅读横排（最近读过且未读完的最多 3 本） */}
        {!loading && !catalogLoadError && continueReadingBooks.length > 0 && (
          <div data-testid="continue-reading-row" className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs md:text-sm font-black text-ink flex items-center gap-1.5">
                <BookOpenIcon className="size-3.5 md:size-4 text-primary" aria-hidden="true" />
                <span>继续阅读</span>
              </h2>
            </div>
            <div className="flex md:grid md:grid-cols-3 gap-2.5 md:gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {continueReadingBooks.map(({ book, progress }) => {
                const readableTotal = getReadablePageCount(book);
                const total = Math.max(
                  1,
                  readableTotal > 0 ? readableTotal : book.pageCount || book.pages?.length || 1
                );
                const pct = Math.min(100, Math.max(4, Math.round((progress.page / total) * 100)));
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => setPreviewModalBook(book)}
                    className="shrink-0 w-[230px] md:w-auto flex items-center gap-2.5 p-2 md:p-2.5 rounded-[14px] bg-surface border border-hairline hover:border-primary hover:bg-surface-muted/40 transition-all text-left cursor-pointer shadow-2xs"
                  >
                    <img
                      src={getOxfordCoverSrc(book)}
                      alt={formatBookTitle(book.title)}
                      loading="lazy"
                      decoding="async"
                      className="size-11 md:size-13 rounded-[10px] object-cover bg-surface-muted/40 outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 shrink-0"
                      onError={(e) => handleOxfordCoverError(e, book)}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-black text-ink truncate">
                        {formatBookTitle(book.title)}
                      </div>
                      <div className="text-[11px] font-bold text-primary tabular-nums">
                        读到第 {progress.page} 页
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. 绘本书架与检索内容展示 */}
        {loading ? (
          <ShelfSkeletonGrid />
        ) : catalogLoadError && allStories.length === 0 ? (
          <div
            data-testid="catalog-error"
            className="text-center py-14 px-6 rounded-[20px] bg-destructive/5 border border-destructive/30 space-y-3"
          >
            <p className="text-sm font-black text-ink">绘本目录加载失败</p>
            <p className="text-xs text-ink-muted">请检查网络连接后点击下方按钮重试</p>
            <Button
              size="sm"
              data-testid="catalog-retry-btn"
              onClick={() => loadOxfordSlimCatalog()}
              className="rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-bold gap-1.5 cursor-pointer"
            >
              <RefreshCwIcon className="size-3.5" aria-hidden="true" />
              <span>重试</span>
            </Button>
          </div>
        ) : searchKeyword.trim() ? (
          /* A. 搜索结果模式（跨家庭版 + 学校版全量检索，按系列/Stage/序号升序平铺） */
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-hairline">
              <div className="flex items-center gap-2">
                <SearchIcon className="size-4 text-primary" aria-hidden="true" />
                <h2 className="text-sm md:text-base font-black text-ink">
                  搜索 “{searchKeyword}” 的匹配绘本
                </h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary">
                  共 {displayedBooks.length} 册
                </span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSearchKeyword("")}
                className="text-xs text-ink-muted hover:text-ink h-8 cursor-pointer"
              >
                清除搜索返回书架
              </Button>
            </div>

            {displayedBooks.length === 0 ? (
              <div className="text-center py-20 bg-surface rounded-[20px] border border-dashed border-hairline p-6 space-y-3">
                <BookOpenIcon className="size-12 text-ink-muted/40 mx-auto" aria-hidden="true" />
                <p className="text-sm font-bold text-ink">未找到匹配 “{searchKeyword}” 的绘本</p>
                <p className="text-xs text-ink-muted">试试搜索“Floppy”或“Dragon”吧</p>
                <Button size="sm" variant="outline" onClick={() => setSearchKeyword("")}>
                  清除搜索条件
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
                {pagedDisplayedBooks.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    progress={progressMap[book.id]}
                    showSeriesTag={true}
                    onSelectBook={handleSelectBookCard}
                    onOpenModeModal={(b) => setPreviewModalBook(b)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          /* B. 系列书架展示：学校版按 Stage 1..16 分组（每组默认 4 本 + 展开全部）；家庭版平铺 30 本 */
          <div className="space-y-4 md:space-y-6">
            {/* 分类说明横幅 */}
            {(() => {
              const curCat = SERIES_CATEGORIES.find((c) => c.id === activeSeries);
              const titleText =
                activeSeries === "home"
                  ? "牛津树家庭版 · 分级双语阅读"
                  : "牛津树学校版 · 原版分级精读";
              const stagesText =
                activeSeries === "home" ? "家庭版 1–5 级" : "校园版 1–16 级";
              const descText =
                curCat?.desc || "支持整本原声连读与逐页精读跟读";
              return (
                <div className="px-3.5 py-2.5 md:p-5 rounded-[14px] md:rounded-[20px] bg-surface border border-hairline flex flex-row items-center justify-between gap-2 md:gap-4">
                  <div className="min-w-0 space-y-0.5 md:space-y-1">
                    <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                      <span className="text-primary shrink-0">
                        {renderShelfIcon(activeSeries === "home" ? "sprout" : "school", "size-4 md:size-5")}
                      </span>
                      <h2 className="text-xs md:text-lg font-black text-ink truncate">
                        {titleText}
                      </h2>
                      <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 shrink-0">
                        {stagesText}
                      </span>
                    </div>
                    <p className="hidden md:block text-xs text-ink-muted">
                      {descText}
                    </p>
                  </div>
                  <div className="text-[11px] md:text-xs font-bold text-ink-muted shrink-0 whitespace-nowrap tabular-nums">
                    共 {categoryFilteredBooks.length} 册
                  </div>
                </div>
              );
            })()}

            {displayedBooks.length === 0 ? (
              <div className="text-center py-16 bg-surface rounded-[20px] border border-dashed border-hairline p-6 space-y-3">
                <BookOpenIcon className="size-10 text-ink-muted/40 mx-auto" aria-hidden="true" />
                <p className="text-sm font-bold text-ink">暂无符合条件的绘本</p>
              </div>
            ) : activeSeries === "school" ? (
              /* 学校版分组书架：Stage 1..16，>6 册组收起态焦点卡片带 + 展开全部，<=6 册组直接网格 */
              <div className="space-y-5 md:space-y-6">
                {schoolPagedGroups.map((group) => {
                  const isBandGroup = pilotStageIds.has(group.stageId);
                  const isExpanded = Boolean(expandedStageGroups[group.stageId]);
                  const isPilotBand = isBandGroup && !isExpanded;
                  const visibleBooks = isExpanded || !isBandGroup ? group.books : group.books.slice(0, 4);
                  const canToggleExpand = isBandGroup;

                  return (
                    <section
                      key={group.stageId}
                      data-testid={`stage-group-${group.stageNum}`}
                      className="space-y-3.5 rounded-[20px] p-3.5 md:p-5 bg-surface border border-hairline"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-block size-2.5 rounded-full shrink-0 ${group.meta.bandColor}`}
                              aria-hidden="true"
                            />
                            <h3 className="text-sm md:text-base font-black text-ink tracking-tight">
                              Stage {group.stageNum} · {group.meta.oxfordLevel}
                            </h3>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-surface-muted text-ink-muted border border-hairline">
                              {group.meta.bookBand} · {group.meta.ukGrade}
                            </span>
                            <span className="text-[11px] font-bold text-primary tabular-nums">
                              {group.totalCount} 册
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted truncate">
                            {group.desc}
                          </p>
                        </div>

                        {canToggleExpand && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid={`stage-expand-${group.stageNum}`}
                            onClick={() => toggleStageGroup(group.stageId)}
                            className={`h-8 px-3 rounded-md text-xs font-bold gap-1 border-hairline hover:bg-surface-muted cursor-pointer shrink-0 ${
                              isExpanded ? "text-primary border-primary/50 bg-primary/5" : "text-ink"
                            }`}
                          >
                            <span>
                              {isExpanded ? "收起" : `展开全部 (${group.totalCount})`}
                            </span>
                            {isExpanded ? (
                              <ChevronUpIcon className="size-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                            )}
                          </Button>
                        )}
                      </div>

                      {isPilotBand ? (
                        <LazyStageBand
                          stageNum={group.stageNum}
                          books={group.books}
                          progressMap={progressMap}
                          onSelectBook={handleSelectBookCard}
                          onOpenModeModal={(b) => setPreviewModalBook(b)}
                        />
                      ) : (
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
                          {visibleBooks.map((book) => (
                            <BookCard
                              key={book.id}
                              book={book}
                              progress={progressMap[book.id]}
                              onSelectBook={handleSelectBookCard}
                              onOpenModeModal={(b) => setPreviewModalBook(b)}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            ) : (
              /* 家庭版维持平铺（30 本，按 Stage 与序号升序） */
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
                {pagedDisplayedBooks.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    progress={progressMap[book.id]}
                    onSelectBook={handleSelectBookCard}
                    onOpenModeModal={(b) => setPreviewModalBook(b)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* C 期：书架分页续批（搜索/家庭平铺与学校分组共用批次预算） */}
      {!loading && !catalogLoadError && displayedBooks.length > 0 && (
        <div className="max-w-6xl mx-auto px-3 md:px-8">
          <ShelfLoadMore
            shown={shelfShownCount}
            total={displayedBooks.length}
            onLoadMore={loadMoreShelfBooks}
          />
        </div>
      )}

      {/* ============================================================== */}
      {/* 绘本封面与阅读模式选择弹窗 (大封面 + 模板简介 + 模式教学提示) */}
      {/* ============================================================== */}
      <Dialog
        open={Boolean(previewModalBook)}
        onOpenChange={(open) => {
          if (!open) {
            stopSampleAudio();
            setPreviewModalBook(null);
          }
        }}
      >
        <DialogContent className="max-w-md w-[92vw] rounded-[20px] p-5 sm:p-6 bg-surface border border-hairline shadow-2xl">
          {previewModalBook && (() => {
            const modalProgress = progressMap[previewModalBook.id];
            const hasResumeProgress = Boolean(
              modalProgress && !modalProgress.finished && modalProgress.page >= 1
            );
            const isPlayingSample = playingAudioUrl === previewModalBook.audioUrl;
            const modalSignals = computeBookLevelSignals(previewModalBook);
            const modalIntro = buildBookIntroSentence(previewModalBook, modalSignals);

            return (
              <div className="space-y-3.5">
                <DialogHeader className="space-y-1.5 text-center">
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/25">
                      {formatBookLevel(previewModalBook.level)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-surface-muted text-ink-muted border border-hairline">
                      <BookOpenIcon className="size-3 shrink-0" aria-hidden="true" />
                      <span>{previewModalBook.pageCount} 页 · 可跟读 {getReadablePageCount(previewModalBook)} 页</span>
                    </span>
                  </div>
                  <DialogTitle className="text-lg md:text-xl font-black text-ink">
                    {formatBookTitle(previewModalBook.title)}
                  </DialogTitle>
                  <DialogDescription
                    data-testid="mode-modal-intro"
                    className="text-xs text-ink-muted leading-relaxed font-sans"
                  >
                    {modalIntro}
                  </DialogDescription>
                </DialogHeader>

                {/* 大封面图（3:4 统一比例 + 1px 黑/白低透明度描边） */}
                <div className="relative aspect-[3/4] w-[196px] sm:w-[216px] mx-auto rounded-[14px] overflow-hidden bg-surface-muted/40 flex items-center justify-center shadow-sm">
                  <img
                    src={getOxfordCoverSrc(previewModalBook)}
                    alt={formatBookTitle(previewModalBook.title)}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-top rounded-[14px] outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                    onError={(e) => handleOxfordCoverError(e, previewModalBook)}
                  />
                </div>

                {/* 试听原声按钮 */}
                {previewModalBook.audioUrl && (
                  <div className="flex justify-center">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="preview-sample-audio-btn"
                      onClick={() => handlePlaySampleAudio(previewModalBook.audioUrl)}
                      className="rounded-full h-8 px-4 text-xs font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary/10 cursor-pointer"
                    >
                      {isPlayingSample ? (
                        <>
                          <PauseIcon className="size-3.5 text-primary" aria-hidden="true" />
                          <span>停止试听</span>
                        </>
                      ) : (
                        <>
                          <Volume2Icon className="size-3.5 text-primary" aria-hidden="true" />
                          <span>试听原声</span>
                        </>
                      )}
                    </Button>
                  </div>
                )}

                {/* 模式教学提示（连读 / 精读各一句） */}
                <div
                  data-testid="mode-teaching-tips"
                  className="rounded-md bg-canvas border border-hairline px-3 py-2 text-[11px] text-ink-muted space-y-1 text-left"
                >
                  <p className="flex items-start gap-1.5 leading-snug">
                    <HeadphonesIcon className="size-3.5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-ink">原声连读：</strong>适合先听整本原声、培养语感与连贯听力。</span>
                  </p>
                  <p className="flex items-start gap-1.5 leading-snug">
                    <BookOpenIcon className="size-3.5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                    <span><strong className="text-ink">逐页精读：</strong>适合逐句跟读纠错、点词查词与音素拆解。</span>
                  </p>
                </div>

                {hasResumeProgress ? (
                  <div className="space-y-2.5 pt-1">
                    {/* 模式切换小胶囊 */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewSelectedMode("full_audio")}
                        className={`py-1.5 px-3 rounded-md text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          previewSelectedMode === "full_audio"
                            ? "bg-primary/10 border-primary text-primary"
                            : "bg-surface-muted/60 border-hairline text-ink-muted hover:text-ink"
                        }`}
                      >
                        <HeadphonesIcon className="size-3.5" aria-hidden="true" />
                        <span>原声连读</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewSelectedMode("page_tts")}
                        className={`py-1.5 px-3 rounded-md text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          previewSelectedMode === "page_tts"
                            ? "bg-primary/10 border-primary text-primary"
                            : "bg-surface-muted/60 border-hairline text-ink-muted hover:text-ink"
                        }`}
                      >
                        <BookOpenIcon className="size-3.5" aria-hidden="true" />
                        <span>逐页精读</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <Button
                        size="lg"
                        className="h-11 rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-black text-sm shadow-sm cursor-pointer"
                        onClick={() => {
                          const target = previewModalBook;
                          const mode = previewSelectedMode;
                          const resumePage = Math.max(0, (modalProgress?.page || 1) - 1);
                          persistReadingMode(mode);
                          setPreviewModalBook(null);
                          handleOpenBookReader(target, mode, resumePage);
                        }}
                      >
                        从第 {modalProgress?.page} 页继续
                      </Button>
                      <Button
                        variant="outline"
                        size="lg"
                        className="h-11 rounded-md border border-hairline hover:border-primary hover:bg-primary/5 text-ink font-black text-sm cursor-pointer"
                        onClick={() => {
                          const target = previewModalBook;
                          const mode = previewSelectedMode;
                          persistReadingMode(mode);
                          setPreviewModalBook(null);
                          handleOpenBookReader(target, mode, 0);
                        }}
                      >
                        从头开始
                      </Button>
                    </div>
                  </div>
                ) : (
                  /* 底部两大模式按钮并排 */
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <Button
                      variant="outline"
                      size="lg"
                      className="h-14 rounded-md flex flex-col items-center justify-center gap-0.5 border border-hairline hover:border-primary hover:bg-primary/5 text-ink font-black transition-all cursor-pointer"
                      onClick={() => {
                        const target = previewModalBook;
                        persistReadingMode("full_audio");
                        setPreviewModalBook(null);
                        handleOpenBookReader(target, "full_audio");
                      }}
                    >
                      <div className="flex items-center gap-1.5 text-sm font-black">
                        <HeadphonesIcon className="size-4 text-primary" aria-hidden="true" />
                        <span>原声连读</span>
                      </div>
                      <span className="text-[10px] text-ink-muted font-normal">
                        整本连贯播放原声
                      </span>
                    </Button>

                    <Button
                      size="lg"
                      className="h-14 rounded-md flex flex-col items-center justify-center gap-0.5 bg-primary hover:bg-primary-dark text-primary-foreground font-black transition-all shadow-sm cursor-pointer"
                      onClick={() => {
                        const target = previewModalBook;
                        persistReadingMode("page_tts");
                        setPreviewModalBook(null);
                        handleOpenBookReader(target, "page_tts");
                      }}
                    >
                      <div className="flex items-center gap-1.5 text-sm font-black">
                        <BookOpenIcon className="size-4" aria-hidden="true" />
                        <span>逐页精读</span>
                      </div>
                      <span className="text-[10px] text-primary-foreground/85 font-normal">
                        逐页跟读与点词查词
                      </span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ============================================================== */}
      {/* 4. 电脑 / iPad 专属大屏双模式翻页阅读器 (Grand Dual-Mode Reader) */}
      {/* ============================================================== */}
      <Dialog
        open={Boolean(activeReadingBook)}
        onOpenChange={(open) => {
          if (!open) {
            handleCloseBookReader(false);
          }
        }}
      >
        <DialogContent className="w-full sm:w-[94vw] max-w-5xl h-[100dvh] sm:h-[92dvh] max-h-[100dvh] sm:max-h-[92dvh] rounded-none sm:rounded-[20px] p-2.5 sm:p-4 flex flex-col overflow-hidden bg-surface border border-hairline shadow-2xl">
          {activeReadingBook && (() => {
            const readableTotalForBar =
              readableBookPagesCount > 0 ? readableBookPagesCount : Math.max(1, activePagesCount);
            const readableCurRawIdx =
              isSpreadMode && nextRawPageIndex !== null ? nextRawPageIndex : curRawPageIndex;
            const readableCurForBar =
              readableBookPagesCount > 0
                ? getReadableProgressPage(activeReadingBook, readableCurRawIdx)
                : Math.min(readableTotalForBar, activeNavPos + 1);
            const readerProgressPct = Math.min(
              100,
              Math.max(0, Math.round((readableCurForBar / Math.max(1, readableTotalForBar)) * 100))
            );

            const renderPageTextSection = (
              pageObj: OxfordPage,
              pageRawIdx: number,
              displayNum: number,
              slotKey: string,
              isSingle: boolean
            ) => {
              const typeMeta = getPageTypeBadgeMeta(activeReadingBook, pageObj);
              const hasReadable = isReadableStoryPage(pageObj);
              const isTips = typeMeta.kind === "parent_tips";
              const isSyncedHere =
                readingMode === "full_audio" && syncedPageIndex === pageRawIdx;
              const isTtsPlayingHere =
                readingMode === "page_tts" &&
                pageAudioPlaying &&
                playingPageNum === pageObj.page;
              const tipsContent = (pageObj.sentenceEn || pageObj.tip || "").trim();
              const shadowPageNum = pageObj.page || displayNum;

              return (
                <div
                  className={`${
                    isSingle
                      ? "mt-2 w-full max-w-2xl space-y-1.5 flex flex-col items-center text-center"
                      : "flex flex-col justify-between text-center space-y-1.5 w-full min-h-0"
                  }`}
                >
                  {isTips ? (
                    <div className="w-full rounded-md bg-surface-muted/70 p-2.5 sm:p-3 text-left space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full bg-primary text-primary-foreground">
                          <LightbulbIcon className="size-3 shrink-0" aria-hidden="true" />
                          <span>共读提示</span>
                        </span>
                        <span className="text-[11px] font-bold text-ink-muted">
                          第 {displayNum} 页
                        </span>
                      </div>
                      {tipsContent && (
                        <div className="text-xs sm:text-sm font-semibold text-ink leading-relaxed">
                          {tipsContent.split(/\s+/).map((word, wIdx) => {
                            const cleanToken = word.replace(/[^a-zA-Z]/g, "").toLowerCase();
                            const isSelected = Boolean(cleanToken && selectedWord === cleanToken);
                            return (
                              <Fragment key={wIdx}>
                                <span
                                  onClick={() => handleWordClick(word)}
                                  className={`inline-block py-1.5 px-1.5 rounded-lg underline decoration-primary/50 decoration-dotted underline-offset-4 cursor-pointer transition-colors ${
                                    isSelected
                                      ? "bg-accent/35 text-ink"
                                      : "hover:bg-primary/10"
                                  }`}
                                >
                                  {word}
                                </span>{" "}
                              </Fragment>
                            );
                          })}
                        </div>
                      )}
                      {showZhTranslation &&
                        isMeaningfulTranslation(pageObj.sentenceZh) &&
                        pageObj.sentenceZh && (
                          <ExpandableTranslation
                            text={pageObj.sentenceZh}
                            pageKey={`${activeReadingBook.id}-${pageRawIdx}-${slotKey}-tip`}
                            className="text-xs text-ink-muted"
                          />
                        )}
                    </div>
                  ) : hasReadable ? (
                    <div className="w-full space-y-1">
                      <div
                        className={`w-full transition-all duration-200 ${
                          isSyncedHere
                            ? "bg-primary/10 ring-1 ring-primary/50 rounded-md px-2.5 py-2"
                            : ""
                        }`}
                      >
                        <div
                          className={`${
                            isSingle
                              ? "text-sm md:text-base font-black leading-relaxed max-h-32 md:max-h-36 overflow-y-auto px-1"
                              : "text-xs md:text-sm font-bold leading-relaxed max-h-24 md:max-h-28 overflow-y-auto px-1"
                          } text-ink font-sans tracking-wide`}
                        >
                          {pageObj.sentenceEn.split(/\s+/).map((word, wIdx) => {
                            const cleanToken = word.replace(/[^a-zA-Z]/g, "").toLowerCase();
                            const isSelected = Boolean(cleanToken && selectedWord === cleanToken);
                            return (
                              <Fragment key={wIdx}>
                                <span
                                  onClick={() => handleWordClick(word)}
                                  className={`inline-block py-1.5 px-1.5 rounded-lg underline decoration-primary/50 decoration-dotted underline-offset-4 cursor-pointer transition-colors ${
                                    isSelected
                                      ? "bg-accent/35 text-ink"
                                      : "hover:bg-primary/15 active:bg-primary/25 hover:text-ink"
                                  }`}
                                >
                                  {word}
                                </span>{" "}
                              </Fragment>
                            );
                          })}
                        </div>
                      </div>

                      {showZhTranslation &&
                        isMeaningfulTranslation(pageObj.sentenceZh) &&
                        pageObj.sentenceZh && (
                          <ExpandableTranslation
                            text={pageObj.sentenceZh}
                            pageKey={`${activeReadingBook.id}-${pageRawIdx}-${slotKey}`}
                            className={
                              isSingle
                                ? "text-xs text-ink-muted"
                                : "text-[11px] md:text-xs text-ink-muted"
                            }
                          />
                        )}
                    </div>
                  ) : (
                    <div className="w-full py-2 px-3 rounded-md bg-surface-muted/70 flex flex-wrap items-center justify-center gap-2">
                      <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                        {typeMeta.label}
                      </span>
                      {pageObj.sentenceZh && (
                        <span className="text-xs text-ink-muted font-medium">
                          {pageObj.sentenceZh}
                        </span>
                      )}
                    </div>
                  )}

                  {readingMode === "page_tts" ? (
                    <div
                      className={`pt-1.5 flex items-center ${
                        isSingle
                          ? "justify-between gap-3 w-full px-1"
                          : "justify-between border-t border-hairline/70 w-full px-1"
                      }`}
                    >
                      <span className="text-[11px] text-ink-muted font-bold tabular-nums">
                        第 {displayNum} 页
                      </span>
                      {hasReadable && (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-[44px] min-w-[44px] h-11 px-3.5 rounded-full border-primary/50 hover:bg-primary/10 text-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                            onClick={() =>
                              handleTriggerShadowing(pageObj.sentenceEn, shadowPageNum)
                            }
                            title={`跟读纠音 (第 ${displayNum} 页)`}
                          >
                            <MicIcon className="size-4" aria-hidden="true" />
                            <span>跟读</span>
                          </Button>
                          <Button
                            size="sm"
                            aria-label={isTtsPlayingHere ? "暂停朗读本页" : "朗读本页"}
                            className={`min-h-[44px] min-w-[44px] size-11 rounded-full p-0 flex items-center justify-center transition-all shadow-sm cursor-pointer ${
                              isTtsPlayingHere
                                ? "bg-primary-dark text-white ring-4 ring-primary/30 animate-pulse scale-105"
                                : "bg-primary hover:bg-primary-dark text-primary-foreground active:scale-95"
                            }`}
                            onClick={() => playPageTtsAudio(pageObj)}
                            title={isTtsPlayingHere ? "暂停朗读" : "朗读本页"}
                          >
                            <Volume2Icon className="size-5" aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-2 pt-0.5 text-[11px] font-bold">
                      <span className="text-ink-muted tabular-nums">第 {displayNum} 页</span>
                      {isSyncedHere && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary/15 text-primary">
                          <Volume2Icon className="size-3 shrink-0" aria-hidden="true" />
                          <span>当前原声同步句</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            };

            const isRightSpreadActive = Boolean(
              nextPage &&
                ((readingMode === "full_audio" && syncedPageIndex === nextRawPageIndex) ||
                  (readingMode === "page_tts" &&
                    pageAudioPlaying &&
                    playingPageNum === nextPage.page))
            );

            return (
              <div className="flex flex-col h-full w-full min-h-0 space-y-2">
                {/* 弹窗顶部栏：移动端显式分两行（标题行 + 操作行），不挤压 */}
                <DialogHeader className="shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2 border-b border-hairline text-left">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 pr-10 md:pr-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCloseBookReader(true)}
                      className="min-h-[44px] min-w-[44px] h-11 px-2.5 sm:px-3 rounded-md text-xs font-black gap-1 border-hairline bg-surface hover:bg-surface-muted text-ink hover:text-primary transition-colors cursor-pointer shrink-0"
                      title="返回选择原声连读或逐页精读"
                    >
                      <ChevronLeftIcon className="size-4 text-primary" aria-hidden="true" />
                      <span className="hidden sm:inline">返回模式选择</span>
                      <span className="sm:hidden">返回</span>
                    </Button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="hidden sm:inline-flex text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/25 shrink-0">
                          {formatBookLevel(activeReadingBook.level)}
                        </span>
                        <DialogTitle className="text-sm sm:text-base md:text-lg font-black text-ink truncate">
                          {formatBookTitle(activeReadingBook.title)}
                        </DialogTitle>
                      </div>
                    </div>
                  </div>

                  {/* 操作行：移动端占满整行不挤压，桌面端保留右侧关闭按钮间距 */}
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 md:pr-10">
                    <button
                      type="button"
                      data-testid="toggle-zh-btn"
                      aria-pressed={showZhTranslation}
                      onClick={handleToggleZhTranslation}
                      className={`min-h-[44px] min-w-[44px] text-xs font-bold px-3 rounded-md border transition-colors cursor-pointer inline-flex items-center justify-center ${
                        showZhTranslation
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-surface-muted/70 text-ink-muted border-hairline hover:text-ink"
                      }`}
                      title={showZhTranslation ? "点击隐藏中文译文" : "点击显示中文译文"}
                    >
                      译文
                    </button>

                    {readingMode === "page_tts" && (
                      <label className="min-h-[44px] flex items-center gap-1.5 cursor-pointer text-xs select-none font-bold text-ink px-2.5 rounded-md bg-surface-muted/70 border border-hairline hover:border-primary/50 transition-colors">
                        <input
                          type="checkbox"
                          checked={autoPlayPageAudio}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setAutoPlayPageAudio(val);
                            try {
                              localStorage.setItem("sb_auto_play_page_audio", String(val));
                            } catch (_) {}
                          }}
                          className="size-4 accent-primary rounded cursor-pointer"
                        />
                        <span className="text-xs text-ink">自动朗读</span>
                      </label>
                    )}

                    {readingMode === "page_tts" && skippedNonTextCount > 0 && (
                      <button
                        type="button"
                        data-testid="toggle-skip-empty-btn"
                        aria-pressed={!skipNoSentencePages}
                        onClick={() => {
                          const nextSkip = !skipNoSentencePages;
                          setSkipNoSentencePages(nextSkip);
                          skipNoSentencePagesRef.current = nextSkip;
                          if (nextSkip && activeReadingBook?.pages?.length) {
                            const readable = getReadablePageIndices(activeReadingBook);
                            if (readable.length > 0 && !readable.includes(currentPageIndex)) {
                              const snapped =
                                readable.find((r) => r >= currentPageIndex) ??
                                readable[readable.length - 1];
                              setCurrentPageIndex(snapped);
                              currentPageIndexRef.current = snapped;
                            }
                          }
                        }}
                        className={`min-h-[44px] min-w-[44px] text-xs font-bold px-2.5 rounded-md border transition-colors cursor-pointer inline-flex items-center justify-center ${
                          !skipNoSentencePages
                            ? "bg-primary/15 text-primary border-primary/50"
                            : "bg-surface-muted/70 text-ink-muted border-hairline hover:text-ink"
                        }`}
                        title={
                          skipNoSentencePages
                            ? `精读已跳过 ${skippedNonTextCount} 页封面/无句页，点击查看全部页`
                            : "点击切回仅看可跟读句页"
                        }
                      >
                        {skipNoSentencePages ? `已跳 ${skippedNonTextCount} 无句页` : "全部页"}
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="reader-mode-toggle"
                      onClick={() =>
                        handleSwitchReadingMode(
                          readingMode === "full_audio" ? "page_tts" : "full_audio"
                        )
                      }
                      title="点击切换阅读模式"
                      className="min-h-[44px] min-w-[44px] text-xs font-bold px-3 rounded-md bg-primary/10 hover:bg-primary/15 text-primary border border-primary/30 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      {readingMode === "full_audio" ? (
                        <>
                          <HeadphonesIcon className="size-3.5 text-primary" aria-hidden="true" />
                          <span className="hidden sm:inline">原声连读</span>
                          <span className="sm:hidden">连读</span>
                        </>
                      ) : (
                        <>
                          <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
                          <span className="hidden sm:inline">逐页精读</span>
                          <span className="sm:hidden">精读</span>
                        </>
                      )}
                    </button>

                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-[44px] h-11 text-xs rounded-md hidden md:flex items-center gap-1 border-hairline hover:border-primary/50 hover:bg-surface-muted cursor-pointer text-ink"
                      onClick={() => setIsSpreadMode(!isSpreadMode)}
                    >
                      <Columns2Icon className="size-3.5 text-primary" aria-hidden="true" />
                      <span>{isSpreadMode ? "单页模式" : "双页对开"}</span>
                    </Button>
                  </div>
                </DialogHeader>

                {/* 核心阅读区：去掉三层嵌套边框，保留外层容器边框 + 表面色差与微阴影表层级 */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden overscroll-contain touch-pan-y py-1 flex flex-col justify-start md:justify-center relative"
                  onTouchStart={handleReaderTouchStart}
                  onTouchEnd={handleReaderTouchEnd}
                  onTouchCancel={handleReaderTouchCancel}
                >
                  {readerLoadingPages || !activeReadingBook.pages || activeReadingBook.pages.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 rounded-xl bg-canvas text-center space-y-3">
                      {readerLoadFailed ? (
                        <>
                          <p className="text-sm font-bold text-ink">这本书的内页暂时未能加载</p>
                          <Button
                            size="sm"
                            data-testid="reader-load-retry"
                            onClick={handleRetryReaderLoad}
                            className="min-h-[44px] h-11 px-4 rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-bold gap-1.5 cursor-pointer"
                          >
                            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                            <span>加载失败，点这里重试</span>
                          </Button>
                        </>
                      ) : (
                        <div data-testid="reader-loading" className="flex flex-col items-center gap-3">
                          <div className="size-9 border-3 border-primary border-t-transparent rounded-full animate-spin" />
                          <p className="text-sm font-bold text-ink-muted">正在加载这本书…</p>
                          {readingMode === "full_audio" &&
                            (fullAudioBuffering || fullAudioPlaying) && (
                              <p
                                data-testid="reader-audio-status"
                                className="text-xs font-semibold text-primary"
                              >
                                {fullAudioBuffering
                                  ? "原声缓冲中…"
                                  : "原声播放中，内页加载中…"}
                              </p>
                            )}
                        </div>
                      )}
                    </div>
                  ) : showFinishCard ? (
                    <div
                      data-testid="finish-card"
                      className="relative flex-1 flex flex-col items-center justify-center p-6 sm:p-8 rounded-xl bg-canvas text-center space-y-5"
                    >
                      <button
                        type="button"
                        aria-label="继续查看末页"
                        onClick={() => setShowFinishCard(false)}
                        title="继续查看末页"
                        className="absolute top-3 right-3 size-11 min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer"
                      >
                        <XIcon className="size-4" aria-hidden="true" />
                      </button>

                      <div className="size-14 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-md">
                        <AwardIcon className="size-7 text-accent" aria-hidden="true" />
                      </div>

                      <div className="space-y-1">
                        <h3 className="text-2xl font-black text-ink">读完啦！</h3>
                        <p className="text-xs sm:text-sm font-bold text-ink-muted">
                          《{formatBookTitle(activeReadingBook.title)}》
                        </p>
                      </div>

                      <div className="flex items-center justify-center gap-4 text-xs sm:text-sm font-bold">
                        <div className="px-4 py-2 rounded-md bg-surface shadow-xs text-primary">
                          跟读页数：{activeBookProgress?.shadowedPages?.length || 0} 页
                        </div>
                        <div className="px-4 py-2 rounded-md bg-surface shadow-xs text-ink">
                          查词数：{activeBookProgress?.lookupCount || 0} 次
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <Button
                          size="sm"
                          className="min-h-[44px] h-11 px-4 rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-bold gap-1.5 shadow-sm cursor-pointer"
                          onClick={() => {
                            const longest = getLongestBookSentence(activeReadingBook);
                            if (!longest.sentence) {
                              toast.info("本书暂无可跟读英文句子");
                              return;
                            }
                            handleGoToPronunciation(longest.sentence, longest.pageNum);
                          }}
                        >
                          <MicIcon className="size-4" aria-hidden="true" />
                          <span>跟读本册句子</span>
                        </Button>

                        {getOxfordQuiz(activeReadingBook.id) && (
                          <Button
                            size="sm"
                            variant="outline"
                            data-testid="finish-quiz-btn"
                            className="min-h-[44px] h-11 px-4 rounded-md font-bold border-primary/50 text-primary hover:bg-primary/10 gap-1.5 cursor-pointer"
                            onClick={() => setQuizOpen(true)}
                          >
                            <LightbulbIcon className="size-4" aria-hidden="true" />
                            <span>小问题</span>
                          </Button>
                        )}

                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-[44px] h-11 px-4 rounded-md font-bold border-hairline hover:border-primary hover:bg-surface-muted cursor-pointer"
                          onClick={() => {
                            setShowFinishCard(false);
                            const startRaw = resolveInitialRawIndex(
                              activeReadingBook,
                              readingMode,
                              0
                            );
                            setCurrentPageIndex(startRaw);
                            currentPageIndexRef.current = startRaw;
                            lastAutoSyncedMatchRef.current = -1;
                            setSyncedPageIndex(null);
                            if (readingMode === "full_audio" && fullAudioRef.current) {
                              fullAudioRef.current.currentTime = 0;
                              fullAudioRef.current
                                .play()
                                .then(() => setFullAudioPlaying(true))
                                .catch(() => {});
                            }
                          }}
                        >
                          再读一遍
                        </Button>

                        {nextUnfinishedBookInStage && (
                          <Button
                            size="sm"
                            variant="outline"
                            data-testid="finish-next-btn"
                            className="min-h-[44px] h-11 px-4 rounded-md font-bold border-primary/50 text-primary hover:bg-primary/10 gap-1 cursor-pointer"
                            onClick={() => {
                              const nextBook = nextUnfinishedBookInStage;
                              handleOpenBookReader(nextBook, readingMode, 0);
                            }}
                          >
                            <span>下一本</span>
                            <ChevronRightIcon className="size-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* 家庭版 "Tips for Reading Together" 有文本时显式展示为「共读提示」 */}
                      {parentTipsPages.length > 0 &&
                        readingMode === "page_tts" &&
                        skipNoSentencePages && (
                          <div
                            data-testid="parent-reading-tips-banner"
                            className="shrink-0 mb-2 p-2.5 rounded-md bg-surface-muted/80 text-left space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-[11px] font-black text-primary">
                                <LightbulbIcon className="size-3.5 shrink-0" aria-hidden="true" />
                                <span>共读提示</span>
                              </span>
                            </div>
                            <p className="text-xs text-ink/90 leading-relaxed line-clamp-3">
                              {(parentTipsPages[0].sentenceEn || parentTipsPages[0].tip || "").trim()}
                            </p>
                          </div>
                        )}

                      {isSpreadMode && nextPage ? (
                        // 双页对开布局：subgrid 使左右两页画幅与文本区等高对齐，且无多层嵌套边框
                        <div className="grid grid-cols-2 grid-rows-[minmax(0,1fr)_auto] gap-3 h-full min-h-0 p-2 sm:p-3 bg-canvas rounded-xl">
                          {/* 左页 */}
                          <div
                            {...(!isRightSpreadActive
                              ? {
                                  "data-testid": "sync-current-page",
                                  "data-page": String(curPage?.page ?? curRawPageIndex + 1),
                                  "aria-current": "page" as const,
                                }
                              : {})}
                            className={`row-span-2 grid grid-rows-[minmax(0,1fr)_auto] [grid-template-rows:subgrid] gap-2 p-2.5 md:p-3 bg-surface rounded-md shadow-[0_1px_3px_rgba(18,59,60,0.06)] transition-all duration-200 h-full min-h-0 ${
                              (readingMode === "full_audio" && syncedPageIndex === curRawPageIndex) ||
                              (readingMode === "page_tts" &&
                                pageAudioPlaying &&
                                playingPageNum === curPage?.page)
                                ? "ring-2 ring-primary"
                                : ""
                            }`}
                          >
                            <div className="w-full h-full min-h-0 flex items-center justify-center overflow-hidden rounded-2xl bg-surface-muted/30">
                              <img
                                src={curPage?.image || activeReadingBook.coverImage}
                                alt={`左页插画 · 第 ${activeNavPos + 1} 页`}
                                className="max-h-full max-w-full h-full w-full object-contain rounded-2xl outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                                loading="eager"
                              />
                            </div>
                            {curPage &&
                              renderPageTextSection(
                                curPage,
                                curRawPageIndex,
                                activeNavPos + 1,
                                "L",
                                false
                              )}
                          </div>

                          {/* 右页 */}
                          <div
                            {...(isRightSpreadActive
                              ? {
                                  "data-testid": "sync-current-page",
                                  "data-page": String(
                                    nextPage.page ?? (nextRawPageIndex ?? curRawPageIndex) + 1
                                  ),
                                  "aria-current": "page" as const,
                                }
                              : {})}
                            className={`row-span-2 grid grid-rows-[minmax(0,1fr)_auto] [grid-template-rows:subgrid] gap-2 p-2.5 md:p-3 bg-surface rounded-md shadow-[0_1px_3px_rgba(18,59,60,0.06)] transition-all duration-200 h-full min-h-0 ${
                              (readingMode === "full_audio" &&
                                syncedPageIndex === nextRawPageIndex) ||
                              (readingMode === "page_tts" &&
                                pageAudioPlaying &&
                                playingPageNum === nextPage?.page)
                                ? "ring-2 ring-primary"
                                : ""
                            }`}
                          >
                            <div className="w-full h-full min-h-0 flex items-center justify-center overflow-hidden rounded-2xl bg-surface-muted/30">
                              <img
                                src={nextPage.image}
                                alt={`右页插画 · 第 ${activeNavPos + 2} 页`}
                                className="max-h-full max-w-full h-full w-full object-contain rounded-2xl outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                                loading="eager"
                              />
                            </div>
                            {renderPageTextSection(
                              nextPage,
                              nextRawPageIndex ?? curRawPageIndex + 1,
                              activeNavPos + 2,
                              "R",
                              false
                            )}
                          </div>
                        </div>
                      ) : (
                        // 单页大图布局 (Single Page)：无多层嵌套边框，用色差与阴影表达层级
                        <div
                          data-testid="sync-current-page"
                          data-page={String(curPage?.page ?? curRawPageIndex + 1)}
                          aria-current="page"
                          className={`flex flex-col items-center md:justify-center p-2 sm:p-3 bg-canvas rounded-xl transition-all duration-200 md:h-full md:min-h-0 ${
                            (readingMode === "full_audio" &&
                              syncedPageIndex === curRawPageIndex) ||
                            (readingMode === "page_tts" &&
                              pageAudioPlaying &&
                              playingPageNum === curPage?.page)
                              ? "ring-2 ring-primary"
                              : ""
                          }`}
                        >
                          <div className="w-full md:flex-1 md:min-h-0 flex justify-center items-center overflow-hidden rounded-md bg-surface shadow-[0_1px_3px_rgba(18,59,60,0.06)] md:max-w-3xl p-1.5">
                            <img
                              src={curPage?.image || activeReadingBook.coverImage}
                              alt={`绘本第 ${activeNavPos + 1} 页插画`}
                              className="block w-auto h-auto max-w-full max-h-[38dvh] sm:max-h-[44dvh] md:max-h-full md:h-full md:w-full object-contain rounded-2xl mx-auto outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
                              loading="eager"
                            />
                          </div>
                          {curPage &&
                            renderPageTextSection(
                              curPage,
                              curRawPageIndex,
                              activeNavPos + 1,
                              "S",
                              true
                            )}
                        </div>
                      )}
                    </>
                  )}

                  {/* 点词查词浮条 */}
                  {selectedWord && (
                    <div
                      data-no-swipe="true"
                      className="shrink-0 mt-2 p-3 rounded-md bg-surface border border-hairline shadow-md flex flex-col gap-2.5 animate-in fade-in slide-in-from-bottom-2"
                    >
                      {/* 上层：单词、音标、释义、发音与生词本操作 */}
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                          <span className="text-xs font-bold text-ink shrink-0 flex items-center gap-1.5">
                            单词：
                            <span className="text-sm font-black underline text-primary">{selectedWord}</span>
                            {selectedWordPhonetic && (
                              <span className="text-xs font-mono font-medium text-ink-muted bg-surface-muted px-1.5 py-0.5 rounded">
                                [{selectedWordPhonetic}]
                              </span>
                            )}
                          </span>

                          {/* 中文翻译标签 */}
                          <span className="inline-flex items-center text-xs font-bold text-ink bg-surface-muted px-2.5 py-1 rounded-2xl max-w-xl">
                            {selectedWordLoading ? (
                              <span className="animate-pulse">词典查询中...</span>
                            ) : selectedWordTranslation ? (
                              <span className="line-clamp-2 leading-relaxed">释义：{selectedWordTranslation}</span>
                            ) : (
                              <span>词典查询中...</span>
                            )}
                          </span>

                          {/* 朗读发音 */}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="min-h-[44px] min-w-[44px] h-11 md:min-h-[32px] md:h-8 px-2.5 text-xs gap-1 text-primary hover:bg-primary/10 rounded-2xl cursor-pointer shrink-0"
                            onClick={() => playWordPronunciation(selectedWord)}
                            title="再次朗读单词整音"
                          >
                            <Volume2Icon className="size-3.5" aria-hidden="true" />
                            <span>读单词</span>
                          </Button>
                        </div>

                        {/* 右侧：存入生词本 与 关闭键 */}
                        <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
                          <Button
                            size="sm"
                            className="min-h-[44px] h-11 md:min-h-[32px] md:h-8 px-3 text-xs bg-primary hover:bg-primary-dark text-primary-foreground font-bold gap-1 rounded-md shadow-2xs cursor-pointer"
                            onClick={() => handleSaveToVocabulary(selectedWord)}
                          >
                            <StarIcon className="size-3.5 text-accent fill-accent" aria-hidden="true" />
                            <span>收藏到生词本</span>
                          </Button>

                          {/* 关闭键 */}
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="关闭查词浮条"
                            className="min-h-[44px] min-w-[44px] size-11 md:min-h-[32px] md:min-w-[32px] md:size-8 p-0 rounded-full text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
                            onClick={() => {
                              setSelectedWord(null);
                              setSelectedWordTranslation(null);
                              setSelectedWordPhonetic(null);
                            }}
                            title="关闭查词浮条"
                          >
                            <XIcon className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      {/* 下层：自然拼读音标积木 */}
                      {selectedWordPhonemeBlocks.length > 0 && (
                        <div className="pt-2 border-t border-hairline flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-black text-ink flex items-center gap-1 shrink-0">
                            <span>音素拆解（点击看口型舌位）：</span>
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {selectedWordPhonemeBlocks.map((block, idx) => (
                              <button
                                key={`${block.token}-${idx}`}
                                type="button"
                                onClick={() => handlePhonemeBlockClick(block)}
                                className="group inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-canvas hover:bg-primary hover:text-primary-foreground text-ink border border-hairline hover:border-primary shadow-2xs transition-all cursor-pointer font-mono text-xs font-black"
                                title={`试听纯正音素 /${block.token}/ 并查看矢状面解剖舌位图`}
                              >
                                <span className="text-primary group-hover:text-primary-foreground transition-colors">/</span>
                                <span>{block.item ? block.item.id : block.token}</span>
                                <span className="text-primary group-hover:text-primary-foreground transition-colors">/</span>
                                {block.item && (
                                  <span className="text-[10px] font-sans px-1 rounded font-normal bg-surface-muted text-ink-muted group-hover:bg-white/20 group-hover:text-primary-foreground transition-colors">
                                    {block.item.category.includes("元音") ? "元" : "辅"}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 弹窗底部导航控制栏：触控目标 ≥44px；精读模式带细进度条 */}
                {!readerLoadingPages && activePagesCount > 0 && (
                  <div className="shrink-0 pt-2 border-t border-hairline flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 md:gap-3">
                    {/* 左侧：上一页按钮 */}
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid="reader-prev-btn"
                      className="min-h-[44px] min-w-[44px] rounded-md h-11 px-3 sm:px-4 text-xs font-bold gap-1 shrink-0 border-hairline hover:bg-surface-muted text-ink cursor-pointer"
                      onClick={handlePrevPage}
                      disabled={activeNavPos === 0}
                    >
                      <ChevronLeftIcon className="size-4 text-primary" aria-hidden="true" />
                      <span>
                        上一页<span className="hidden md:inline"> (←)</span>
                      </span>
                    </Button>

                    {/* 中间核心区域：原声连读音频进度条 或 逐页精读细进度条 */}
                    {readingMode === "full_audio" ? (
                      <div className="w-full order-first sm:order-none sm:flex-1 max-w-2xl sm:mx-1 px-3 py-1.5 rounded-md bg-canvas border border-hairline flex items-center gap-2.5 sm:gap-3">
                        {/* 播放 / 暂停 */}
                        <Button
                          size="sm"
                          data-testid="full-audio-toggle"
                          aria-label={
                            fullAudioBuffering
                              ? "原声缓冲中"
                              : fullAudioPlaying
                                ? "暂停整本原声"
                                : "播放整本原声"
                          }
                          className="min-h-[44px] min-w-[44px] size-11 rounded-full bg-primary hover:bg-primary-dark text-primary-foreground p-0 shrink-0 shadow-xs cursor-pointer"
                          onClick={toggleFullAudio}
                          title={
                            fullAudioBuffering
                              ? "原声缓冲中"
                              : fullAudioPlaying
                                ? "暂停 (空格键)"
                                : "播放 (空格键)"
                          }
                        >
                          {fullAudioBuffering ? (
                            <span
                              data-testid="full-audio-buffering"
                              className="size-4 border-2 border-current border-t-transparent rounded-full animate-spin"
                              aria-hidden="true"
                            />
                          ) : fullAudioPlaying ? (
                            <PauseIcon className="size-4 fill-current" aria-hidden="true" />
                          ) : (
                            <PlayIcon className="size-4 fill-current ml-0.5" aria-hidden="true" />
                          )}
                        </Button>

                        {/* 进度信息与滑动条 */}
                        <div className="flex-1 flex flex-col gap-1 min-w-0">
                          <div className="flex items-center justify-between text-[11px] font-bold text-ink">
                            <span className="text-ink-muted font-semibold truncate tabular-nums">
                              第 {activeNavPos + 1} {isSpreadMode && nextPage ? `- ${activeNavPos + 2}` : ""} 页 / 共 {activePagesCount} 页
                            </span>
                            <span className="font-mono text-xs shrink-0 text-primary tabular-nums">
                              {fullAudioBuffering ? "缓冲中 · " : ""}
                              {formatAudioTime(fullAudioCurrentTime)} / {formatAudioTime(fullAudioDuration)}
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="音频播放进度"
                            min={0}
                            max={fullAudioDuration || 100}
                            step={0.1}
                            value={fullAudioCurrentTime}
                            onChange={(e) => handleSeekFullAudio(Number(e.target.value))}
                            className="w-full h-2 bg-surface-muted rounded-2xl appearance-none cursor-pointer accent-primary"
                          />
                        </div>

                        {/* 倍速切换 */}
                        <Button
                          size="sm"
                          variant="outline"
                          data-testid="reader-rate-btn"
                          className="min-h-[44px] min-w-[44px] h-11 px-2.5 text-xs rounded-md border-hairline font-bold text-primary shrink-0 hover:bg-surface-muted cursor-pointer tabular-nums"
                          onClick={handleToggleRate}
                          title="切换倍速"
                        >
                          {fullAudioRate}x
                        </Button>
                      </div>
                    ) : (
                      <div className="w-full order-first sm:order-none sm:flex-1 max-w-md flex flex-col items-center gap-1.5 py-0.5 px-2">
                        <div className="w-full flex items-center justify-between gap-2 text-xs font-bold text-ink-muted tabular-nums">
                          <span>
                            第 {activeNavPos + 1} {isSpreadMode && nextPage ? `- ${activeNavPos + 2}` : ""} 页 / 共 {activePagesCount} 页
                          </span>
                          <span className="text-[11px] text-primary font-bold">
                            可读页 {readableCurForBar} / {readableTotalForBar}
                          </span>
                        </div>
                        <div
                          data-testid="reader-progress-bar"
                          role="progressbar"
                          aria-valuenow={readerProgressPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`精读进度：可读页 ${readableCurForBar} / ${readableTotalForBar}`}
                          className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden"
                        >
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-300"
                            style={{ width: `${readerProgressPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* 右侧：下一页 / 完成阅读按钮 */}
                    <Button
                      size="sm"
                      data-testid="reader-next-btn"
                      className="min-h-[44px] min-w-[44px] rounded-md h-11 px-3 sm:px-4 text-xs font-bold bg-primary hover:bg-primary-dark text-primary-foreground gap-1 shadow-sm shrink-0 cursor-pointer"
                      onClick={handleNextPage}
                      disabled={isReaderAtLastSpread && !canTriggerFinishClick}
                    >
                      <span>
                        {canTriggerFinishClick ? (
                          "完成阅读"
                        ) : (
                          <>
                            下一页<span className="hidden md:inline"> (→)</span>
                          </>
                        )}
                      </span>
                      <ChevronRightIcon className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* 高阶长文本智能分句跟读面板 */}
      <Dialog
        open={Boolean(shadowSentenceModalData)}
        onOpenChange={(open) => {
          if (!open) setShadowSentenceModalData(null);
        }}
      >
        <DialogContent className="max-w-lg w-full max-h-[85vh] flex flex-col p-5 rounded-[20px] bg-surface border border-hairline">
          <DialogHeader className="shrink-0 pb-2 border-b border-hairline">
            <div className="flex items-center gap-2 text-primary font-bold text-xs">
              <SparklesIcon className="size-4" aria-hidden="true" />
              <span>第 {shadowSentenceModalData?.pageNum} 页跟读练习</span>
            </div>
            <DialogTitle className="text-lg font-black text-ink">
              {shadowSentenceModalData?.bookTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-ink-muted">
              可按句逐一跟读，也可直接朗读整页。
            </DialogDescription>
          </DialogHeader>

          {/* 分句列表 */}
          <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
            {shadowSentenceModalData?.sentences.map((sent, idx) => (
              <div
                key={idx}
                className="p-3 rounded-md bg-canvas hover:bg-surface-muted/60 border border-hairline hover:border-primary/50 transition-all flex items-start justify-between gap-3 group"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="size-5 rounded-full bg-primary text-primary-foreground text-[11px] font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-[11px] font-bold text-ink-muted">分句练习</span>
                  </div>
                  <p className="text-sm font-bold text-ink leading-relaxed">
                    {sent}
                  </p>
                </div>
                <Button
                  size="sm"
                  className="rounded-full h-8 px-3 text-xs font-bold bg-primary hover:bg-primary-dark text-primary-foreground shrink-0 gap-1 shadow-2xs cursor-pointer"
                  onClick={() => {
                    const text = sent;
                    const pNum = shadowSentenceModalData?.pageNum;
                    setShadowSentenceModalData(null);
                    handleGoToPronunciation(text, pNum);
                  }}
                >
                  <MicIcon className="size-3.5" aria-hidden="true" />
                  <span>跟读此句</span>
                </Button>
              </div>
            ))}
          </div>

          {/* 底部：整页进阶挑战 */}
          <div className="shrink-0 pt-3 border-t border-hairline flex items-center justify-between gap-3">
            <Button
              variant="outline"
              size="sm"
              className="rounded-md text-xs border-hairline"
              onClick={() => setShadowSentenceModalData(null)}
            >
              返回阅读
            </Button>
            <Button
              size="sm"
              className="rounded-md bg-primary hover:bg-primary-dark text-primary-foreground text-xs font-bold gap-1.5 shadow-sm cursor-pointer"
              onClick={() => {
                const full = shadowSentenceModalData?.fullText || "";
                const pNum = shadowSentenceModalData?.pageNum;
                setShadowSentenceModalData(null);
                handleGoToPronunciation(full, pNum);
              }}
            >
              <span>朗读整页</span>
              <ChevronRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 牛津绘本 ⟷ 39 音标工坊：音素点对点穿透弹窗 */}
      <Dialog
        open={Boolean(activePhonemeModal)}
        onOpenChange={(open) => {
          if (!open) setActivePhonemeModal(null);
        }}
      >
        <DialogContent className="max-w-4xl w-[94vw] max-h-[92vh] flex flex-col p-4 sm:p-6 rounded-[20px] bg-slate-950 text-slate-100 border border-slate-800 shadow-2xl overflow-y-auto">
          {activePhonemeModal && (
            <div className="space-y-4">
              {/* 弹窗顶部标头 */}
              <DialogHeader className="pb-3 border-b border-slate-800/80">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="size-12 rounded-xl bg-primary text-white font-black text-2xl flex items-center justify-center shadow-lg font-mono">
                      {activePhonemeModal.id}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <DialogTitle className="text-lg sm:text-xl font-black text-white">
                          音素指南 · /{activePhonemeModal.id}/
                        </DialogTitle>
                        <Badge className="bg-primary/20 text-teal-200 border-primary/40 text-xs font-bold">
                          {activePhonemeModal.groupName} · {activePhonemeModal.category}
                        </Badge>
                        {activePhonemeModal.voiced ? (
                          <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30 text-xs">
                            声带振动（浊音）
                          </Badge>
                        ) : (
                          <Badge className="bg-slate-800 text-slate-300 border-slate-700 text-xs">
                            声带不振（清音）
                          </Badge>
                        )}
                      </div>
                      <DialogDescription className="text-xs text-slate-400 mt-1">
                        源自绘本单词 “<span className="text-accent font-bold underline font-mono">{activePhonemeWord || activePhonemeModal.sampleWord}</span>”，点击直查口型与舌位机理
                      </DialogDescription>
                    </div>
                  </div>

                  {/* 试听真人纯原声 */}
                  <Button
                    size="sm"
                    className="h-9 px-3.5 rounded-md bg-primary hover:bg-primary-dark text-white font-black text-xs gap-1.5 shadow-md shrink-0 cursor-pointer self-start sm:self-center"
                    onClick={() => playPhonemeSound(activePhonemeModal.id)}
                  >
                    <Volume2Icon className="size-4" aria-hidden="true" />
                    <span>试听纯正原声 /{activePhonemeModal.id}/</span>
                  </Button>
                </div>
              </DialogHeader>

              {/* 轻量发音要点卡 */}
              <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="size-12 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
                    <Volume2Icon className="size-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5 text-left">
                    <div className="text-xs font-black text-teal-200">
                      发音要点 · /{activePhonemeModal.id}/
                    </div>
                    <div className="text-xs text-slate-300 font-medium">
                      单词 “<span className="font-bold text-accent font-mono">{activePhonemeWord || activePhonemeModal.sampleWord}</span>” 的核心发音点
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    size="sm"
                    onClick={() => playPhonemeSound(activePhonemeModal.id)}
                    className="flex-1 sm:flex-initial h-9 px-4 bg-primary hover:bg-primary-dark text-white font-black text-xs rounded-md gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Volume2Icon className="size-4" aria-hidden="true" />
                    <span>示范音</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const targetWord = activePhonemeWord || activePhonemeModal.sampleWord;
                      setActivePhonemeModal(null);
                      openAssessment({
                        referenceText: targetWord,
                        phonicsFocus: activePhonemeModal.symbol,
                        source: "story",
                        contextTitle: `单词发音评测 · ${targetWord}`,
                      });
                    }}
                    className="flex-1 sm:flex-initial h-9 px-4 text-xs font-bold rounded-md border-primary/50 hover:bg-primary/20 text-white cursor-pointer"
                  >
                    <MicIcon className="size-4 text-accent" aria-hidden="true" />
                    <span>跟读打分</span>
                  </Button>
                </div>
              </div>

              {/* 三步通关口诀与黄金秘籍 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="bg-slate-900/80 rounded-xl p-4 border border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 text-teal-300 font-black text-xs">
                    <span>3 步练习方法</span>
                  </div>
                  <div className="space-y-1.5 text-xs text-slate-300">
                    {activePhonemeModal.steps.map((st, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="size-4 rounded-full bg-primary/30 text-teal-200 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <span>{st}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-900/80 rounded-xl p-4 border border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 text-rose-400 font-black text-xs">
                    <span>常见误区与纠音建议</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <p className="text-rose-300/90 leading-relaxed">
                      <span className="font-bold text-rose-400">避坑提醒：</span>
                      {activePhonemeModal.mistake}
                    </p>
                    <p className="text-emerald-300/90 leading-relaxed">
                      <span className="font-bold text-emerald-400">名师支招：</span>
                      {activePhonemeModal.tip}
                    </p>
                  </div>
                </div>
              </div>

              {/* 底部联动导航条 */}
              <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto rounded-md text-xs border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  onClick={() => setActivePhonemeModal(null)}
                >
                  返回继续阅读绘本
                </Button>

                <Button
                  size="sm"
                  className="w-full sm:w-auto rounded-md bg-primary hover:bg-primary-dark text-white font-black text-xs gap-1.5 shadow-md cursor-pointer"
                  onClick={() => {
                    const slug = activePhonemeModal.slug;
                    setActivePhonemeModal(null);
                    navigate(`/phonemes/${slug}`);
                  }}
                >
                  <SparklesIcon className="size-4 text-accent" aria-hidden="true" />
                  <span>前往音素详情深度练习</span>
                  <ChevronRightIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* C 期：试读定级弹窗 */}
      <OxfordPlacementDialog
        open={placementOpen}
        onClose={() => setPlacementOpen(false)}
        books={allStories}
        uid={placementUid}
        openAssessment={openAssessment}
        onJumpToStage={handleJumpToPlacementStage}
        onStartBook={handleStartPlacementBook}
        onResultSaved={(result) => {
          setPlacementResult(result);
          setPlacementHintDismissed(true);
        }}
      />

      {/* C 期：理解题弹窗（收尾卡入口，无题的书不显示入口） */}
      <OxfordQuizDialog
        bookId={activeReadingBook?.id || null}
        bookTitle={activeReadingBook ? formatBookTitle(activeReadingBook.title) : ""}
        open={quizOpen}
        onClose={() => setQuizOpen(false)}
      />
    </div>
  );
};
