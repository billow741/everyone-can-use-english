import { Fragment, useState, useContext, useRef, useEffect, useMemo, useCallback } from "react";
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
  LayersIcon,
  Columns2Icon,
  XIcon,
  AwardIcon,
  RefreshCwIcon,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppSettingsProviderContext, usePronunciationCoach } from "@renderer/context";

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
  coverEmoji: string;
  coverImage: string;
  audioUrl: string;
  sentenceEn: string;
  sentenceZh: string;
  tip: string;
  pageCount: number;
  readablePageCount?: number;
  pages: OxfordPage[];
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
const OXFORD_SLIM_CACHE_KEY = "sb_oxford_slim_v2";
const OXFORD_CONTENT_API_URL = "https://app.sunnybridge.qzz.io/api/oxford/content?all=true";

export const formatBookTitle = (title?: string): string => {
  if (!title) return "";
  return title.replace(/^\[.*?\]\s*/, "").trim() || title;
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
    return { kind: "parent_tips", label: "给家长的共读提示" };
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
  emoji: string;
  stages: string[];
  stagesText: string;
  ageBadge: string;
  desc: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  badgeBg: string;
  spineColor: string;
}

const SHELVES: ShelfMeta[] = [
  {
    id: "home",
    name: "牛津树家庭版 · 亲子启蒙伴读",
    shortName: "家庭版 (L1-L5)",
    emoji: "🌱",
    stages: ["home/01", "home/02", "home/03", "home/04", "home/05"],
    stagesText: "家庭版 1–5 级",
    ageBadge: "适合 3~7 岁",
    desc: "家庭版 1–5 级：日常亲子情景与基础拼读",
    accentBg: "from-emerald-500/10 via-teal-500/5 to-transparent",
    accentBorder: "border-emerald-300/40 dark:border-emerald-700/40",
    accentText: "text-emerald-700 dark:text-emerald-300",
    badgeBg: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/30",
    spineColor: "border-l-emerald-500",
  },
  {
    id: "school_basic",
    name: "学校版 · 基础拼读与校园日常",
    shortName: "校园拼读 (L1-L4)",
    emoji: "📖",
    stages: ["school/01", "school/02", "school/03", "school/04"],
    stagesText: "校园版 1–4 级",
    ageBadge: "适合 4~8 岁",
    desc: "校园版 1–4 级：起步拼读与校园日常短句",
    accentBg: "from-sky-500/10 via-blue-500/5 to-transparent",
    accentBorder: "border-sky-300/40 dark:border-sky-700/40",
    accentText: "text-sky-700 dark:text-sky-300",
    badgeBg: "bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/30",
    spineColor: "border-l-sky-500",
  },
  {
    id: "school_magic",
    name: "学校版 · 经典魔法钥匙大冒险",
    shortName: "魔法钥匙 (L5-L9)",
    emoji: "🗝️",
    stages: ["school/05", "school/06", "school/07", "school/08", "school/09"],
    stagesText: "校园版 5–9 级",
    ageBadge: "适合 7~11 岁",
    desc: "校园版 5–9 级：魔法钥匙系列章回冒险",
    accentBg: "from-amber-500/10 via-orange-500/5 to-transparent",
    accentBorder: "border-amber-300/40 dark:border-amber-700/40",
    accentText: "text-amber-700 dark:text-amber-300",
    badgeBg: "bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/30",
    spineColor: "border-l-amber-500",
  },
  {
    id: "school_high",
    name: "学校版 · 高阶百科与长篇素养",
    shortName: "高阶素养 (L10-L16)",
    emoji: "🚀",
    stages: ["school/10", "school/11", "school/12", "school/13", "school/14", "school/15", "school/16"],
    stagesText: "校园版 10–16 级",
    ageBadge: "适合 9~14 岁",
    desc: "校园版 10–16 级：自然百科与长篇名著改编",
    accentBg: "from-purple-500/10 via-fuchsia-500/5 to-transparent",
    accentBorder: "border-purple-300/40 dark:border-purple-700/40",
    accentText: "text-purple-700 dark:text-purple-300",
    badgeBg: "bg-purple-500/15 text-purple-800 dark:text-purple-200 border-purple-400/30",
    spineColor: "border-l-purple-500",
  },
];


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
      age: "少儿分级",
      ukGrade: "英国原版",
      bookBand: "Standard Band",
      bandColor: "bg-amber-500",
      spineBorder: "border-l-amber-500",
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
      badgeClass: "bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950 dark:text-teal-200",
      spineBorder: "border-l-teal-500",
      meta,
    };
  }

  return {
    isEFL: false,
    badge: `${meta.oxfordLevel}`,
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200",
    spineBorder: meta.spineBorder,
    meta,
  };
}

const SERIES_CATEGORIES = [
  { id: "home", name: "家庭版 (Home 01–05)", shortName: "家庭版", emoji: "🌱", desc: "家庭版 1–5 级 · 30 册精选", count: 30 },
  { id: "school", name: "学校版 (School 01–16)", shortName: "学校版", emoji: "🏫", desc: "校园版 1–16 级 · 314 册原版分级绘本", count: 314 },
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
        className="flex flex-col p-3 rounded-3xl bg-card border border-border/50 space-y-2.5 animate-pulse"
      >
        <div className="aspect-[3/4] rounded-2xl bg-muted/70 w-full" />
        <div className="space-y-1.5 pb-1">
          <div className="h-4 w-3/4 rounded-md bg-muted/70" />
          <div className="h-3 w-1/2 rounded-md bg-muted/50" />
          <div className="h-3 w-full rounded-md bg-muted/40" />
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
  spineColor?: string;
}) => {
  const classification = getBookClassification(book);
  const { meta, badge, badgeClass, spineBorder } = classification;
  const cleanTitle = formatBookTitle(book.title);
  const seriesLabel = book.stageId?.startsWith("home/") ? "家庭版" : "学校版";
  const totalPages = book.pageCount || book.pages?.length || 0;
  const readablePages = getReadablePageCount(book);

  return (
    <div
      onClick={() => onSelectBook(book)}
      data-testid={`oxford-book-${book.id}`}
      className={`group relative flex flex-col justify-between p-2.5 md:p-3 rounded-3xl bg-card border border-border/60 hover:border-amber-400/80 transition-all duration-300 hover:shadow-xl hover:-translate-y-1.5 cursor-pointer overflow-hidden ${spineBorder} border-l-[5px]`}
    >
      <div className="space-y-2">
        {/* 封面图片：3D 精装拟物感 · 竖版 3:4 适配原版绘本完整封面 */}
        <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-muted/20 border border-border/40 shadow-inner flex items-center justify-center">
          <img
            src={book.coverImage}
            alt={cleanTitle}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (book.pages && book.pages[0]?.image && target.src !== book.pages[0].image) {
                target.src = book.pages[0].image;
              } else {
                target.src = "/assets/qiaobao_sunny240.png";
              }
            }}
          />

          {/* 页码胶囊（总页数 · 可跟读页数双口径） */}
          <div className="absolute bottom-2 right-2 max-w-[calc(100%-1rem)] truncate bg-black/60 backdrop-blur-md text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs">
            📖 {totalPages} 页 · 可跟读 {readablePages} 页
          </div>

          {/* 等级签（EFL 标官方 CEFR；牛津树标 Oxford Level，不标 CEFR） */}
          <div className={`absolute top-2 left-2 text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs border ${badgeClass}`}>
            {badge}
          </div>

          {/* 阅读状态角标 */}
          {progress?.finished ? (
            <div
              data-testid={`book-progress-${book.id}`}
              className="absolute top-2 right-2 inline-flex items-center gap-0.5 bg-emerald-600/90 backdrop-blur-md text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs"
            >
              <CheckCircle2Icon className="size-3" />
              <span>已读完</span>
            </div>
          ) : progress && progress.page >= 1 ? (
            <div
              data-testid={`book-progress-${book.id}`}
              className="absolute top-2 right-2 bg-amber-500/95 backdrop-blur-md text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs"
            >
              第 {progress.page} 页
            </div>
          ) : null}
        </div>

        {/* 书名与配书元信息（Oxford Level、年龄、英国年级、Book Band） */}
        <div className="space-y-1 pb-0.5">
          <div className="flex items-center justify-between gap-1">
            <h3 className="font-black text-sm text-foreground group-hover:text-amber-600 transition-colors line-clamp-1 tracking-tight">
              {cleanTitle}
            </h3>
            {showSeriesTag && (
              <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground border border-border/50">
                {seriesLabel}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className={`inline-block size-2 rounded-full shrink-0 ${meta.bandColor}`} />
              <span className="truncate">{meta.bookBand}</span>
              <span>·</span>
              <span className="shrink-0">{meta.ukGrade}</span>
            </div>
            {onOpenModeModal && (
              <button
                type="button"
                data-testid={`book-mode-btn-${book.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenModeModal(book);
                }}
                className="shrink-0 text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:underline px-1.5 py-0.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 cursor-pointer"
              >
                换个读法
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground line-clamp-1 italic font-sans">
            {book.sentenceEn || "Pure British authentic reading"}
          </p>
        </div>
      </div>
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
  const [activeSeries, setActiveSeries] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(OXFORD_SERIES_STORAGE_KEY);
      if (saved === "home" || saved === "school") return saved;
    } catch (_) {}
    return "school";
  });
  const [selectedStage, setSelectedStage] = useState<string>("all");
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

  // 各书架折叠/展开状态（默认显示精选4本，可一键展开全部）
  const [expandedShelves, setExpandedShelves] = useState<Record<string, boolean>>({
    home: false,
    school_basic: false,
    school_magic: false,
    school_high: false,
  });

  const toggleShelf = (shelfId: string) => {
    setExpandedShelves((prev) => ({
      ...prev,
      [shelfId]: !prev[shelfId],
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
  const isFetchingLibraryRef = useRef<boolean>(false);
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

  // 异步预加载本地高频词典文件
  useEffect(() => {
    fetch("/assets/oxford_dict.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === "object") {
          localOxfordDictRef.current = data;
        }
      })
      .catch(() => {});
  }, []);

  // 高阶长文本智能分句跟读面板状态
  const [shadowSentenceModalData, setShadowSentenceModalData] = useState<{
    bookTitle: string;
    pageNum: number;
    fullText: string;
    sentences: string[];
  } | null>(null);

  // 1. 加载云端 344 册牛津全量绘本
  const loadOxfordLibrary = useCallback(async () => {
    if (isFetchingLibraryRef.current) return;
    isFetchingLibraryRef.current = true;

    // 清理可能导致浏览器存储爆仓的旧大体积缓存键
    try {
      localStorage.removeItem("sb_oxford_library_cache_v1");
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
          // 过滤掉纯标题分割卡，提取纯书籍
          const pure = data.stories.filter(
            (s: any) => !String(s.id).startsWith("divider_") && s.pageCount > 0
          );
          if (pure.length > 0) {
            setAllStories(pure);
            setIsOfflineCatalog(false);
            setCatalogLoadError(false);
            setLoading(false);

            // 安全写入轻量元数据索引，绝不抛出 Quota 异常打断业务
            try {
              const slim = pure.map((b: any) => ({
                id: b.id,
                slug: b.slug,
                title: b.title,
                stageId: b.stageId,
                level: b.level,
                coverEmoji: b.coverEmoji,
                coverImage: b.coverImage,
                audioUrl: b.audioUrl,
                sentenceEn: b.sentenceEn,
                sentenceZh: b.sentenceZh,
                tip: b.tip,
                pageCount: b.pageCount,
                readablePageCount: getReadablePageCount(b),
              }));
              localStorage.setItem(OXFORD_SLIM_CACHE_KEY, JSON.stringify(slim));
            } catch (_) {}
            return;
          }
        }
      }
      if (hasCache) {
        setIsOfflineCatalog(true);
      } else {
        setCatalogLoadError(true);
      }
    } catch (err) {
      console.warn("Fetch oxford library network error:", err);
      if (hasCache) {
        setIsOfflineCatalog(true);
      } else {
        setCatalogLoadError(true);
      }
    } finally {
      isFetchingLibraryRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOxfordLibrary();
  }, [loadOxfordLibrary]);

  // 2. 依据大类归类筛选（home/school 两套切换：home 01–05 共 30 册、school 01–16 共 314 册）
  const categoryFilteredBooks = useMemo(() => {
    return allStories.filter((book) => {
      const stage = book.stageId || "";
      if (activeSeries === "home") {
        return stage.startsWith("home/");
      } else if (activeSeries === "school") {
        return stage.startsWith("school/");
      }
      return true;
    });
  }, [allStories, activeSeries]);

  // 3. 计算当前类别下所有可选阶段 Pills（配 Oxford Levels 1–20）
  const availableStages = useMemo(() => {
    const stageMap = new Map<string, number>();
    categoryFilteredBooks.forEach((b) => {
      const st = b.stageId;
      if (st) {
        stageMap.set(st, (stageMap.get(st) || 0) + 1);
      }
    });

    const list = Array.from(stageMap.entries()).map(([stageId, count]) => {
      const isHome = stageId.startsWith("home");
      const num = parseInt(stageId.split("/")[1] || "1", 10);
      const meta = getStageMeta(stageId);
      const label = `${isHome ? "家庭版" : "学校版"} Stage ${num} (${meta.oxfordLevel})`;
      return { stageId, count, label, meta };
    });

    list.sort((a, b) => a.stageId.localeCompare(b.stageId));
    return list;
  }, [categoryFilteredBooks]);

  // 4. 二次过滤：有关键词时跨 home+school 全量搜索；否则按系列+阶段过滤
  const displayedBooks = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    if (kw) {
      return allStories.filter((book) => {
        const t = (book.title || "").toLowerCase();
        const en = (book.sentenceEn || "").toLowerCase();
        const zh = (book.sentenceZh || "").toLowerCase();
        return t.includes(kw) || en.includes(kw) || zh.includes(kw);
      });
    }
    return categoryFilteredBooks.filter((book) => {
      if (selectedStage !== "all" && book.stageId !== selectedStage) {
        return false;
      }
      return true;
    });
  }, [allStories, categoryFilteredBooks, selectedStage, searchKeyword]);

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
    const stageBooks = allStories.filter((b) => b.stageId === activeReadingBook.stageId);
    if (stageBooks.length <= 1) return null;
    const curIdx = stageBooks.findIndex((b) => b.id === activeReadingBook.id);
    const ordered =
      curIdx >= 0
        ? [...stageBooks.slice(curIdx + 1), ...stageBooks.slice(0, curIdx)]
        : stageBooks;
    return ordered.find((b) => b.id !== activeReadingBook.id && !progressMap[b.id]?.finished) || null;
  }, [allStories, activeReadingBook, progressMap]);

  // 切换系列时重置阶段选择并记住偏好
  const handleSelectSeries = (seriesId: string) => {
    setActiveSeries(seriesId);
    setSelectedStage("all");
    try {
      localStorage.setItem(OXFORD_SERIES_STORAGE_KEY, seriesId);
    } catch (_) {}
  };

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
    (book: OxfordStory, autoPlay: boolean) => {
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
        const audio = new Audio(targetUrl);
        fullAudioRef.current = audio;
        audio.playbackRate = fullAudioRate;
        audio.ontimeupdate = () => {
          setFullAudioCurrentTime(audio.currentTime);
          const curBook = activeBookRef.current;
          if (curBook && readingModeRef.current === "full_audio") {
            syncFullAudioToTime(curBook, audio.currentTime, false);
          }
        };
        audio.onloadedmetadata = () => {
          setFullAudioDuration(audio.duration || 0);
        };
        audio.onended = () => {
          setFullAudioPlaying(false);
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
          setShowFinishCard(true);
        };
        audio.onerror = () => {
          setFullAudioPlaying(false);
          toast.error("原版长音频加载失败，请检查网络");
        };
      }

      if (autoPlay) {
        fullAudioRef.current
          ?.play()
          .then(() => {
            setFullAudioPlaying(true);
          })
          .catch((e) => {
            console.warn("Full audio play error:", e);
            setFullAudioPlaying(false);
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

    if (fullAudioPlaying) {
      fullAudioRef.current?.pause();
      setFullAudioPlaying(false);
    } else {
      setupFullAudio(activeReadingBook, true);
    }
  };

  const handleSeekFullAudio = (time: number) => {
    if (fullAudioRef.current) {
      lastAutoSyncedMatchRef.current = -1;
      fullAudioRef.current.currentTime = time;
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

  // 开启大屏沉浸阅读器（支持指定起始页 initialPage 与缺页竞态加载兜底）
  const handleOpenBookReader = (
    book: OxfordStory,
    initialMode: "page_tts" | "full_audio" = "page_tts",
    initialPage = 0
  ) => {
    stopSampleAudio();
    stopAllReadingAudios();
    if (readerLoadTimerRef.current) {
      clearTimeout(readerLoadTimerRef.current);
      readerLoadTimerRef.current = null;
    }

    let target = book;
    if (!book.pages || book.pages.length === 0) {
      const found = allStoriesRef.current.find(
        (s) => s.id === book.id && s.pages && s.pages.length > 0
      );
      if (found) target = found;
    }

    const hasPages = Boolean(target.pages && target.pages.length > 0);
    pendingInitialOffsetRef.current = Math.max(0, initialPage);
    const clampedPage = hasPages
      ? resolveInitialRawIndex(target, initialMode, initialPage)
      : Math.max(0, initialPage);

    setActiveReadingBook(target);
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
      loadOxfordLibrary();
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
        pageAudioChainTimerRef.current = setTimeout(
          () => playPageTtsAudio(target.pages[clampedPage]),
          300
        );
      }
    }
  };

  // 全量 API 数据到达后自动填充正在等待 pages 的阅读器
  useEffect(() => {
    if (!activeReadingBook) return;
    if (activeReadingBook.pages && activeReadingBook.pages.length > 0) return;

    const fullBook = allStories.find(
      (s) => s.id === activeReadingBook.id && s.pages && s.pages.length > 0
    );
    if (!fullBook) return;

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
      if (fullBook.audioUrl) setupFullAudio(fullBook, true);
    } else if (autoPlayPageAudio && fullBook.pages?.[clampedPage]) {
      pageAudioChainTimerRef.current = setTimeout(
        () => playPageTtsAudio(fullBook.pages[clampedPage]),
        300
      );
    }
  }, [allStories, activeReadingBook, autoPlayPageAudio, resolveInitialRawIndex, setupFullAudio, updateBookProgress]);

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

  // 点击书卡：有历史模式记忆则跳过弹窗直入阅读器，无历史则弹模式选择窗
  const handleSelectBookCard = (book: OxfordStory) => {
    if (savedReadingMode) {
      const prog = progressMapRef.current[book.id];
      const initialPage = prog && !prog.finished && prog.page >= 1 ? prog.page - 1 : 0;
      handleOpenBookReader(book, savedReadingMode, initialPage);
    } else {
      setPreviewModalBook(book);
    }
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

  // 从 URL 参数 (?bookId=...&page=...&shadowModal=true) 或 sessionStorage 恢复阅读状态
  const lastRestoredKeyRef = useRef<string>("");
  useEffect(() => {
    if (allStories.length === 0) return;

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

    if (targetBookId) {
      const book = allStories.find(
        (b) =>
          b.id === targetBookId ||
          b.slug === targetBookId ||
          b.title === targetBookId ||
          b.title.includes(targetBookId)
      );

      // 若当前只有封面元数据，等待全量 pages 加载后再执行恢复，确保页码与分句内容完备
      if (!book || !book.pages || book.pages.length === 0) {
        return;
      }

      const restoreKey = `${targetBookId}_${targetPageStr}_${targetShadowModal}_${book.pages.length}`;
      if (lastRestoredKeyRef.current === restoreKey) return;
      lastRestoredKeyRef.current = restoreKey;

      const pageIdx = targetPageStr ? Math.max(0, parseInt(targetPageStr, 10) - 1) : 0;
      handleOpenBookReader(book, restoredMode, pageIdx);

      if (targetShadowModal) {
        setTimeout(() => {
          const p = book.pages?.[pageIdx];
          if (p?.sentenceEn) {
            const clean = p.sentenceEn.trim();
            const sents = splitTextIntoSentences(clean);
            setShadowSentenceModalData({
              bookTitle: formatBookTitle(book.title),
              pageNum: pageIdx + 1,
              fullText: clean,
              sentences: sents.length > 1 ? sents : [clean],
            });
          }
        }, 350);
      }
    }
  }, [allStories, searchParams, savedReadingMode]);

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
      {/* 顶部主横幅与统计指标 */}
      <div className="relative overflow-hidden bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-yellow-500/15 border-b border-amber-300/40 p-3.5 sm:p-5 md:p-8">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 md:gap-6">
          <div className="flex items-center gap-3 md:gap-4 min-w-0">
            <div className="size-10 md:size-16 rounded-2xl md:rounded-3xl bg-amber-500 text-white flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
              <BookOpenIcon className="size-5 md:size-8" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 md:gap-2 mb-0.5 md:mb-1.5">
                <h1 className="text-lg md:text-3xl font-black text-foreground tracking-tight truncate">
                  牛津树分级绘本 · 344 册
                </h1>
                <span className="inline-flex items-center gap-1 text-[10px] md:text-[11px] font-bold px-2 md:px-3 py-0.5 md:py-1 rounded-full bg-amber-500 text-white shadow-xs shrink-0">
                  <SparklesIcon className="size-2.5 md:size-3" />
                  344 册
                </span>
              </div>
              <p className="text-xs md:text-sm text-muted-foreground leading-relaxed line-clamp-1 md:line-clamp-none">
                家庭版 1–5 级与校园版 1–16 级，支持整本原声连读、逐页精读跟读。
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            {/* 搜索框 */}
            <div className="relative flex-1 md:w-64">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                placeholder="搜索绘本书名、关键词..."
                className="pl-9 h-9 md:h-10 rounded-2xl bg-background/80 border-amber-300/60 text-xs"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. 页面核心内容区域 */}
      <div className="max-w-6xl mx-auto px-3 py-3 md:px-8 md:py-6 space-y-3 md:space-y-6">
        {/* 离线目录提示 */}
        {isOfflineCatalog && (
          <div
            data-testid="offline-catalog-notice"
            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-300/40 text-[11px] font-bold text-amber-800 dark:text-amber-200"
          >
            <span>离线目录 · 当前展示本地缓存目录，联网后可重试更新</span>
            <button
              type="button"
              onClick={() => loadOxfordLibrary()}
              className="underline hover:no-underline cursor-pointer shrink-0"
            >
              刷新
            </button>
          </div>
        )}

        {/* 1. 核心系列切换 (Series Tabs) */}
        <div className="flex items-center gap-2 pb-2 border-b border-border/50 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {SERIES_CATEGORIES.map((cat) => {
            const isActive = activeSeries === cat.id;
            return (
              <button
                key={cat.id}
                data-testid={`series-tab-${cat.id}`}
                onClick={() => handleSelectSeries(cat.id)}
                className={`shrink-0 flex items-center gap-1.5 md:gap-2 px-3 py-1.5 md:px-4 md:py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? "bg-amber-500 text-white shadow-md shadow-amber-500/20 scale-[1.02]"
                    : "bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/40"
                }`}
              >
                <span>{cat.emoji}</span>
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>

        {/* 1.5 继续阅读横排（最近读过且未读完的最多 3 本） */}
        {!loading && !catalogLoadError && continueReadingBooks.length > 0 && (
          <div data-testid="continue-reading-row" className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs md:text-sm font-black text-foreground flex items-center gap-1.5">
                <BookOpenIcon className="size-3.5 md:size-4 text-amber-500" />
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
                    onClick={() =>
                      handleOpenBookReader(
                        book,
                        progress.mode || savedReadingMode || "page_tts",
                        Math.max(0, (progress.page || 1) - 1)
                      )
                    }
                    className="shrink-0 w-[230px] md:w-auto flex items-center gap-2.5 p-2 md:p-2.5 rounded-2xl bg-card border border-amber-300/50 hover:border-amber-500 hover:bg-amber-500/5 transition-all text-left cursor-pointer shadow-2xs"
                  >
                    <img
                      src={book.coverImage}
                      alt={formatBookTitle(book.title)}
                      className="size-11 md:size-13 rounded-xl object-cover bg-muted/20 border border-border/40 shrink-0"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "/assets/qiaobao_sunny240.png";
                      }}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-black text-foreground truncate">
                        {formatBookTitle(book.title)}
                      </div>
                      <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        读到第 {progress.page} 页
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-500 transition-all"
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

        {/* 2. 细分阶段胶囊选择器 (Sub-Stage Pills) - 移动端单行横向滚动，桌面端可换行 */}
        {availableStages.length > 1 && (
          <div className="flex items-center gap-1.5 md:gap-2 p-2 md:p-3 rounded-2xl bg-muted/30 border border-border/40 overflow-x-auto whitespace-nowrap md:flex-wrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <span className="shrink-0 text-xs font-bold text-muted-foreground mr-1 flex items-center gap-1 whitespace-nowrap">
              <LayersIcon className="size-3.5 text-amber-500" />
              按阶段筛选：
            </span>
            <button
              onClick={() => setSelectedStage("all")}
              className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                selectedStage === "all"
                  ? "bg-amber-500 text-white shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground border border-transparent"
              }`}
            >
              全部 ({categoryFilteredBooks.length})
            </button>
            {availableStages.map((st) => (
              <button
                key={st.stageId}
                onClick={() => setSelectedStage(st.stageId)}
                className={`shrink-0 whitespace-nowrap px-3 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  selectedStage === st.stageId
                    ? "bg-amber-500 text-white shadow-xs"
                    : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground border border-transparent"
                }`}
              >
                {st.label} ({st.count})
              </button>
            ))}
          </div>
        )}

        {/* 3. 绘本书架与检索内容展示 */}
        {loading ? (
          <ShelfSkeletonGrid />
        ) : catalogLoadError && allStories.length === 0 ? (
          <div
            data-testid="catalog-error"
            className="text-center py-14 px-6 rounded-3xl bg-destructive/5 border border-destructive/30 space-y-3"
          >
            <p className="text-sm font-black text-foreground">绘本目录加载失败</p>
            <p className="text-xs text-muted-foreground">请检查网络连接后点击下方按钮重试</p>
            <Button
              size="sm"
              data-testid="catalog-retry-btn"
              onClick={() => loadOxfordLibrary()}
              className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold gap-1.5 cursor-pointer"
            >
              <RefreshCwIcon className="size-3.5" />
              <span>重试</span>
            </Button>
          </div>
        ) : searchKeyword.trim() ? (
          /* A. 搜索结果模式（跨家庭版 + 学校版全量检索） */
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border/50">
              <div className="flex items-center gap-2">
                <SearchIcon className="size-4 text-amber-500" />
                <h2 className="text-sm md:text-base font-black text-foreground">
                  搜索 “{searchKeyword}” 的匹配绘本
                </h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  共 {displayedBooks.length} 册
                </span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSearchKeyword("")}
                className="text-xs text-muted-foreground hover:text-foreground h-8"
              >
                清除搜索返回书房
              </Button>
            </div>

            {displayedBooks.length === 0 ? (
              <div className="text-center py-20 bg-muted/20 rounded-3xl border border-dashed border-border p-6 space-y-3">
                <BookOpenIcon className="size-12 text-muted-foreground/40 mx-auto" />
                <p className="text-sm font-bold text-foreground">未找到匹配 “{searchKeyword}” 的绘本</p>
                <p className="text-xs text-muted-foreground">试试搜索“Floppy”或“Dragon”吧</p>
                <Button size="sm" variant="outline" onClick={() => setSearchKeyword("")}>
                  清除搜索条件
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
                {displayedBooks.map((book) => (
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
        ) : activeSeries !== "all" ? (
          /* B. 单一分类深度模式 */
          <div className="space-y-3 md:space-y-5">
            {/* 分类说明横幅（移动端收起为紧凑单行） */}
            {(() => {
              const curShelf =
                SHELVES.find((s) => s.id === activeSeries) ||
                (activeSeries === "school"
                  ? {
                      id: "school",
                      name: "牛津树学校版 · 校园原版分级精读",
                      emoji: "🏫",
                      stagesText: "校园版 1–16 级",
                      desc: "校园版 1–16 级：从自然拼读启蒙到高阶章回名著改编",
                      accentBg: "from-sky-500/10 via-blue-500/5 to-transparent",
                      accentBorder: "border-sky-300/40 dark:border-sky-700/40",
                      badgeBg: "bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/30",
                      spineColor: "border-l-sky-500",
                    }
                  : null);
              if (!curShelf) return null;
              return (
                <div className={`px-3 py-2 md:p-5 rounded-2xl md:rounded-3xl bg-gradient-to-r ${curShelf.accentBg} border ${curShelf.accentBorder} flex flex-row items-center justify-between gap-2 md:gap-4`}>
                  <div className="min-w-0 space-y-0.5 md:space-y-1">
                    <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                      <span className="text-base md:text-xl shrink-0">{curShelf.emoji}</span>
                      <h2 className="text-xs md:text-lg font-black text-foreground truncate">
                        {curShelf.name}
                      </h2>
                      <span className={`hidden sm:inline-flex text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${curShelf.badgeBg}`}>
                        {curShelf.stagesText}
                      </span>
                    </div>
                    <p className="hidden md:block text-xs text-muted-foreground">
                      {curShelf.desc}
                    </p>
                  </div>
                  <div className="text-[11px] md:text-xs font-bold text-muted-foreground shrink-0 whitespace-nowrap">
                    当前筛选 {displayedBooks.length} 册
                  </div>
                </div>
              );
            })()}

            {displayedBooks.length === 0 ? (
              <div className="text-center py-16 bg-muted/20 rounded-3xl border border-dashed border-border p-6 space-y-3">
                <BookOpenIcon className="size-10 text-muted-foreground/40 mx-auto" />
                <p className="text-sm font-bold text-foreground">暂无符合条件的绘本</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
                {displayedBooks.map((book) => {
                  const curShelf = SHELVES.find((s) => s.id === activeSeries);
                  return (
                    <BookCard
                      key={book.id}
                      book={book}
                      progress={progressMap[book.id]}
                      onSelectBook={handleSelectBookCard}
                      onOpenModeModal={(b) => setPreviewModalBook(b)}
                      spineColor={curShelf?.spineColor}
                    />
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* C. 方案 A 核心落地：四大主题书架进阶流 (All Curated Shelves) */
          <div className="space-y-10">
            {SHELVES.map((shelf) => {
              const shelfBooks = allStories.filter((b) => shelf.stages.includes(b.stageId || ""));
              if (shelfBooks.length === 0) return null;
              const isExpanded = Boolean(expandedShelves[shelf.id]);
              const visibleBooks = isExpanded ? shelfBooks : shelfBooks.slice(0, 4);

              return (
                <section
                  key={shelf.id}
                  className="space-y-4 rounded-3xl p-5 md:p-6 bg-gradient-to-b from-muted/20 via-background to-background border border-border/60 transition-all duration-300 hover:border-border"
                >
                  {/* 书架头部 Banner */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-border/50">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xl md:text-2xl">{shelf.emoji}</span>
                        <h2 className="text-base md:text-lg font-black text-foreground tracking-tight">
                          {shelf.name}
                        </h2>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${shelf.badgeBg}`}>
                          {shelf.stagesText}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {shelf.desc}
                      </p>
                    </div>

                    {/* 折叠/展开按钮 */}
                    <div className="flex items-center gap-2.5 self-end md:self-auto">
                      <span className="text-xs font-bold text-muted-foreground">
                        共 {shelfBooks.length} 册
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleShelf(shelf.id)}
                        className={`h-8 px-3 rounded-xl text-xs font-bold gap-1 border-border/80 hover:bg-muted ${
                          isExpanded ? "text-amber-600 dark:text-amber-400 border-amber-300" : ""
                        }`}
                      >
                        <span>{isExpanded ? "收起" : `展开全部 ${shelfBooks.length} 册`}</span>
                        {isExpanded ? (
                          <ChevronUpIcon className="size-3.5" />
                        ) : (
                          <ChevronDownIcon className="size-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* 绘本书架陈列网格 */}
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
                    {visibleBooks.map((book) => (
                      <BookCard
                        key={book.id}
                        book={book}
                        progress={progressMap[book.id]}
                        onSelectBook={handleSelectBookCard}
                        onOpenModeModal={(b) => setPreviewModalBook(b)}
                        spineColor={shelf.spineColor}
                      />
                    ))}
                  </div>

                  {/* 未展开时的快速展开通栏 */}
                  {!isExpanded && shelfBooks.length > 4 && (
                    <div className="pt-2 text-center">
                      <button
                        onClick={() => toggleShelf(shelf.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-amber-600 transition-colors py-2 px-4 rounded-full hover:bg-amber-500/10"
                      >
                        <span>点击展开查看该阶段其余 {shelfBooks.length - 4} 册绘本</span>
                        <ChevronDownIcon className="size-3.5" />
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 绘本封面与阅读模式选择弹窗 (图2：大封面 + 原声连播 / 逐页精读) */}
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
        <DialogContent className="max-w-md w-[92vw] rounded-3xl p-6 bg-card border border-border/80 shadow-2xl">
          {previewModalBook && (() => {
            const modalProgress = progressMap[previewModalBook.id];
            const hasResumeProgress = Boolean(
              modalProgress && !modalProgress.finished && modalProgress.page >= 1
            );
            const isPlayingSample = playingAudioUrl === previewModalBook.audioUrl;

            return (
              <div className="space-y-4">
                <DialogHeader className="space-y-1.5 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/40">
                      {previewModalBook.level}
                    </span>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/50">
                      📖 {previewModalBook.pageCount} 页 · 可跟读 {getReadablePageCount(previewModalBook)} 页
                    </span>
                  </div>
                  <DialogTitle className="text-lg md:text-xl font-black text-foreground">
                    {formatBookTitle(previewModalBook.title)}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground italic line-clamp-1 font-sans">
                    {previewModalBook.sentenceEn || "Pure British authentic reading"}
                  </DialogDescription>
                </DialogHeader>

                {/* 大封面图 (图2：居中大封面 · 竖版 3:4 完整呈现) */}
                <div className="relative aspect-[3/4] max-h-[340px] w-full mx-auto rounded-2xl overflow-hidden bg-muted/20 border border-border/60 shadow-lg flex items-center justify-center">
                  <img
                    src={previewModalBook.coverImage}
                    alt={formatBookTitle(previewModalBook.title)}
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (previewModalBook.pages?.[0]?.image && target.src !== previewModalBook.pages[0].image) {
                        target.src = previewModalBook.pages[0].image;
                      } else {
                        target.src = "/assets/qiaobao_sunny240.png";
                      }
                    }}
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
                      className="rounded-full h-8 px-4 text-xs font-bold gap-1.5 border-amber-300 hover:bg-amber-500/10 cursor-pointer"
                    >
                      {isPlayingSample ? (
                        <>
                          <PauseIcon className="size-3.5 text-amber-500" />
                          <span>停止试听</span>
                        </>
                      ) : (
                        <>
                          <Volume2Icon className="size-3.5 text-amber-500" />
                          <span>试听原声</span>
                        </>
                      )}
                    </Button>
                  </div>
                )}

                {hasResumeProgress ? (
                  <div className="space-y-2.5 pt-1">
                    {/* 模式切换小胶囊 */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewSelectedMode("full_audio")}
                        className={`py-1.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          previewSelectedMode === "full_audio"
                            ? "bg-amber-500/15 border-amber-400 text-amber-800 dark:text-amber-200"
                            : "bg-muted/40 border-border/50 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <HeadphonesIcon className="size-3.5" />
                        <span>原声连读</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewSelectedMode("page_tts")}
                        className={`py-1.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          previewSelectedMode === "page_tts"
                            ? "bg-amber-500/15 border-amber-400 text-amber-800 dark:text-amber-200"
                            : "bg-muted/40 border-border/50 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <BookOpenIcon className="size-3.5" />
                        <span>逐页精读</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <Button
                        size="lg"
                        className="h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black text-sm shadow-md shadow-amber-500/20 cursor-pointer"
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
                        className="h-12 rounded-2xl border-2 border-border/80 hover:border-amber-400 hover:bg-amber-500/10 text-foreground font-black text-sm cursor-pointer"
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
                  /* 底部两大模式按钮并排 (图2：原声连播 | 逐页精读) */
                  <div className="grid grid-cols-2 gap-3.5 pt-2">
                    <Button
                      variant="outline"
                      size="lg"
                      className="h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 border-2 border-border/80 hover:border-amber-400 hover:bg-amber-500/10 text-foreground font-black transition-all hover:scale-[1.02] shadow-xs cursor-pointer"
                      onClick={() => {
                        const target = previewModalBook;
                        persistReadingMode("full_audio");
                        setPreviewModalBook(null);
                        handleOpenBookReader(target, "full_audio");
                      }}
                    >
                      <div className="flex items-center gap-1.5 text-sm font-black">
                        <HeadphonesIcon className="size-4 text-amber-500" />
                        <span>原声连读</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-normal">
                        整本连贯播放原声
                      </span>
                    </Button>

                    <Button
                      size="lg"
                      className="h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 bg-amber-500 hover:bg-amber-600 text-white font-black transition-all hover:scale-[1.02] shadow-md shadow-amber-500/20 cursor-pointer"
                      onClick={() => {
                        const target = previewModalBook;
                        persistReadingMode("page_tts");
                        setPreviewModalBook(null);
                        handleOpenBookReader(target, "page_tts");
                      }}
                    >
                      <div className="flex items-center gap-1.5 text-sm font-black">
                        <BookOpenIcon className="size-4" />
                        <span>逐页精读</span>
                      </div>
                      <span className="text-[10px] text-white/80 font-normal">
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
        <DialogContent className="w-full sm:w-[94vw] max-w-5xl h-[100dvh] sm:h-[92dvh] max-h-[100dvh] sm:max-h-[92dvh] rounded-none sm:rounded-3xl p-2.5 sm:p-4 flex flex-col overflow-hidden">
          {activeReadingBook && (() => {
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
                      : "mt-2 text-center space-y-1.5 w-full shrink-0"
                  }`}
                >
                  {isTips ? (
                    <div className="w-full rounded-2xl bg-emerald-500/10 border border-emerald-400/50 p-2.5 sm:p-3 text-left space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full bg-emerald-500 text-white">
                          👨‍👩‍👧 给家长的共读提示
                        </span>
                        <span className="text-[11px] font-bold text-emerald-800/80 dark:text-emerald-200/80">
                          第 {displayNum} 页
                        </span>
                      </div>
                      {tipsContent && (
                        <div className="text-xs sm:text-sm font-semibold text-foreground leading-relaxed">
                          {tipsContent.split(/\s+/).map((word, wIdx) => {
                            const cleanToken = word.replace(/[^a-zA-Z]/g, "").toLowerCase();
                            const isSelected = Boolean(cleanToken && selectedWord === cleanToken);
                            return (
                              <Fragment key={wIdx}>
                                <span
                                  onClick={() => handleWordClick(word)}
                                  className={`inline-block py-1.5 px-1.5 rounded-md underline decoration-emerald-500/60 decoration-dotted underline-offset-4 cursor-pointer transition-colors ${
                                    isSelected
                                      ? "bg-amber-300/90 text-amber-950"
                                      : "hover:bg-emerald-200/60"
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
                            className="text-xs text-muted-foreground"
                          />
                        )}
                    </div>
                  ) : hasReadable ? (
                    <>
                      <div
                        className={`w-full transition-all duration-200 ${
                          isSyncedHere
                            ? "bg-amber-500/15 border border-amber-400 ring-2 ring-amber-400/50 rounded-2xl px-2.5 py-2 shadow-xs"
                            : ""
                        }`}
                      >
                        <div
                          className={`${
                            isSingle
                              ? "text-sm md:text-base font-black leading-relaxed max-h-32 md:max-h-36 overflow-y-auto px-1"
                              : "text-xs md:text-sm font-bold leading-relaxed max-h-24 md:max-h-28 overflow-y-auto px-1"
                          } text-foreground font-sans tracking-wide`}
                        >
                          {pageObj.sentenceEn.split(/\s+/).map((word, wIdx) => {
                            const cleanToken = word.replace(/[^a-zA-Z]/g, "").toLowerCase();
                            const isSelected = Boolean(cleanToken && selectedWord === cleanToken);
                            return (
                              <Fragment key={wIdx}>
                                <span
                                  onClick={() => handleWordClick(word)}
                                  className={`inline-block py-1.5 px-1.5 rounded-md underline decoration-amber-400/80 decoration-dotted underline-offset-4 cursor-pointer transition-colors ${
                                    isSelected
                                      ? "bg-amber-300 text-amber-950"
                                      : "hover:bg-amber-200/90 active:bg-amber-300 hover:text-amber-950"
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
                                ? "text-xs text-muted-foreground"
                                : "text-[11px] md:text-xs text-muted-foreground"
                            }
                          />
                        )}
                    </>
                  ) : (
                    <div className="w-full py-2 px-3 rounded-2xl bg-muted/40 border border-border/50 flex flex-wrap items-center justify-center gap-2">
                      <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-400/30">
                        {typeMeta.label}
                      </span>
                      {pageObj.sentenceZh && (
                        <span className="text-xs text-muted-foreground font-medium">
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
                          : "justify-between border-t border-border/30 w-full px-1"
                      }`}
                    >
                      <span className="text-[11px] text-muted-foreground font-bold">
                        第 {displayNum} 页
                      </span>
                      {hasReadable && (
                        <div className="flex items-center gap-2.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-[44px] min-w-[44px] h-11 px-4 rounded-full border-orange-400/80 hover:bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all hover:scale-105"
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
                                ? "bg-amber-600 text-white ring-4 ring-amber-400/50 animate-pulse scale-105 shadow-md"
                                : "bg-amber-500 hover:bg-amber-600 text-white hover:scale-105 active:scale-95"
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
                      <span className="text-muted-foreground">第 {displayNum} 页</span>
                      {isSyncedHere && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-400/40">
                          🔊 当前原声同步句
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
                {/* 弹窗顶部栏：返回模式选择与工具按钮（触控目标 ≥44px） */}
                <DialogHeader className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-2 border-b border-border/50 text-left pr-10">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCloseBookReader(true)}
                      className="min-h-[44px] min-w-[44px] h-11 px-2.5 sm:px-3 rounded-xl text-xs font-black gap-1 border-amber-300/80 bg-background hover:bg-amber-500/10 text-foreground hover:text-amber-700 dark:hover:text-amber-300 transition-all shadow-2xs cursor-pointer shrink-0"
                      title="返回选择原声连读或逐页精读"
                    >
                      <ChevronLeftIcon className="size-4 text-amber-500" aria-hidden="true" />
                      <span className="hidden sm:inline">返回模式选择</span>
                      <span className="sm:hidden">返回</span>
                    </Button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="hidden sm:inline-flex text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-400/40 shrink-0">
                          {activeReadingBook.level}
                        </span>
                        <DialogTitle className="text-sm sm:text-base md:text-lg font-black text-foreground truncate">
                          {formatBookTitle(activeReadingBook.title)}
                        </DialogTitle>
                      </div>
                    </div>
                  </div>

                  {/* 工具控制区：自适应换行，所有按钮保证 ≥44px 触控热区 */}
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="toggle-zh-btn"
                      aria-pressed={showZhTranslation}
                      onClick={handleToggleZhTranslation}
                      className={`min-h-[44px] min-w-[44px] text-xs font-bold px-3 rounded-xl border transition-colors shadow-2xs cursor-pointer inline-flex items-center justify-center ${
                        showZhTranslation
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-muted/60 text-muted-foreground border-border/50 hover:text-foreground"
                      }`}
                      title={showZhTranslation ? "点击隐藏中文译文" : "点击显示中文译文"}
                    >
                      译文
                    </button>

                    {readingMode === "page_tts" && (
                      <label className="min-h-[44px] flex items-center gap-1.5 cursor-pointer text-xs select-none font-bold text-foreground px-2.5 rounded-xl bg-amber-500/10 border border-amber-300/40 hover:bg-amber-500/20 transition-colors shadow-2xs">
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
                          className="size-4 accent-amber-500 rounded cursor-pointer"
                        />
                        <span className="text-xs text-foreground">自动朗读</span>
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
                        className={`min-h-[44px] min-w-[44px] text-xs font-bold px-2.5 rounded-xl border transition-colors shadow-2xs cursor-pointer inline-flex items-center justify-center ${
                          !skipNoSentencePages
                            ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-400"
                            : "bg-muted/50 text-muted-foreground border-border/50 hover:text-foreground"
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
                      className="min-h-[44px] min-w-[44px] text-xs font-bold px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-300/40 flex items-center justify-center gap-1 shadow-2xs cursor-pointer transition-colors"
                    >
                      {readingMode === "full_audio" ? (
                        <>
                          <HeadphonesIcon className="size-3.5 text-amber-500" aria-hidden="true" />
                          <span className="hidden sm:inline">原声连读</span>
                          <span className="sm:hidden">连读</span>
                        </>
                      ) : (
                        <>
                          <SparklesIcon className="size-3.5 text-amber-500" aria-hidden="true" />
                          <span className="hidden sm:inline">逐页精读</span>
                          <span className="sm:hidden">精读</span>
                        </>
                      )}
                    </button>

                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-[44px] h-11 text-xs rounded-xl hidden md:flex items-center gap-1 border-amber-300 hover:bg-amber-500/10 cursor-pointer"
                      onClick={() => setIsSpreadMode(!isSpreadMode)}
                    >
                      <Columns2Icon className="size-3.5 text-amber-600" aria-hidden="true" />
                      <span>{isSpreadMode ? "单页模式" : "双页对开"}</span>
                    </Button>
                  </div>
                </DialogHeader>

                {/* 核心阅读区：移动端支持垂直滚动与左右滑翻页；桌面端保持双页/单页全屏适配 */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden overscroll-contain touch-pan-y py-1 flex flex-col justify-start md:justify-center relative"
                  onTouchStart={handleReaderTouchStart}
                  onTouchEnd={handleReaderTouchEnd}
                  onTouchCancel={handleReaderTouchCancel}
                >
                  {readerLoadingPages || !activeReadingBook.pages || activeReadingBook.pages.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 rounded-2xl bg-amber-500/5 border border-amber-300/40 text-center space-y-3">
                      {readerLoadFailed ? (
                        <>
                          <p className="text-sm font-bold text-foreground">这本书的内页暂时未能加载</p>
                          <Button
                            size="sm"
                            data-testid="reader-load-retry"
                            onClick={() => {
                              setReaderLoadFailed(false);
                              startReaderWaitTimer();
                              loadOxfordLibrary();
                            }}
                            className="min-h-[44px] h-11 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold gap-1.5 cursor-pointer"
                          >
                            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                            <span>加载失败，点这里重试</span>
                          </Button>
                        </>
                      ) : (
                        <div data-testid="reader-loading" className="flex flex-col items-center gap-3">
                          <div className="size-9 border-3 border-amber-500 border-t-transparent rounded-full animate-spin" />
                          <p className="text-sm font-bold text-muted-foreground">正在加载这本书…</p>
                        </div>
                      )}
                    </div>
                  ) : showFinishCard ? (
                    <div
                      data-testid="finish-card"
                      className="relative flex-1 flex flex-col items-center justify-center p-6 sm:p-8 rounded-2xl md:rounded-3xl bg-gradient-to-b from-amber-500/10 via-background to-background border border-amber-300/50 text-center space-y-5"
                    >
                      <button
                        type="button"
                        aria-label="继续查看末页"
                        onClick={() => setShowFinishCard(false)}
                        title="继续查看末页"
                        className="absolute top-3 right-3 size-11 min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                      >
                        <XIcon className="size-4" aria-hidden="true" />
                      </button>

                      <div className="size-14 rounded-3xl bg-amber-500 text-white flex items-center justify-center shadow-lg shadow-amber-500/25">
                        <AwardIcon className="size-7" aria-hidden="true" />
                      </div>

                      <div className="space-y-1">
                        <h3 className="text-2xl font-black text-foreground">读完啦！</h3>
                        <p className="text-xs sm:text-sm font-bold text-muted-foreground">
                          《{formatBookTitle(activeReadingBook.title)}》
                        </p>
                      </div>

                      <div className="flex items-center justify-center gap-4 text-xs sm:text-sm font-bold">
                        <div className="px-4 py-2 rounded-2xl bg-amber-500/10 border border-amber-300/40 text-amber-800 dark:text-amber-200">
                          跟读页数：{activeBookProgress?.shadowedPages?.length || 0} 页
                        </div>
                        <div className="px-4 py-2 rounded-2xl bg-muted/60 border border-border/50 text-foreground">
                          查词数：{activeBookProgress?.lookupCount || 0} 次
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <Button
                          size="sm"
                          className="min-h-[44px] h-11 px-4 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold gap-1.5 shadow-sm cursor-pointer"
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

                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-[44px] h-11 px-4 rounded-2xl font-bold border-amber-300 hover:bg-amber-500/10 cursor-pointer"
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
                            className="min-h-[44px] h-11 px-4 rounded-2xl font-bold border-emerald-400/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 gap-1 cursor-pointer"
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
                      {/* 家庭版 "Tips for Reading Together" 有文本时显式展示为「给家长的共读提示」 */}
                      {parentTipsPages.length > 0 &&
                        readingMode === "page_tts" &&
                        skipNoSentencePages && (
                          <div
                            data-testid="parent-reading-tips-banner"
                            className="shrink-0 mb-2 p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/40 text-left space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-black text-emerald-800 dark:text-emerald-200">
                                👨‍👩‍👧 给家长的共读提示
                              </span>
                            </div>
                            <p className="text-xs text-foreground/90 leading-relaxed line-clamp-3">
                              {(parentTipsPages[0].sentenceEn || parentTipsPages[0].tip || "").trim()}
                            </p>
                          </div>
                        )}

                      {isSpreadMode && nextPage ? (
                        // 双页对开布局 (Book Spread)
                        <div className="grid grid-cols-2 gap-3 h-full min-h-0 p-2 bg-amber-500/5 rounded-2xl md:rounded-3xl border border-amber-300/40">
                          {/* 左页 */}
                          <div
                            {...(!isRightSpreadActive
                              ? {
                                  "data-testid": "sync-current-page",
                                  "data-page": String(curPage?.page ?? curRawPageIndex + 1),
                                  "aria-current": "page" as const,
                                }
                              : {})}
                            className={`flex flex-col items-center justify-between p-2 md:p-3 bg-background rounded-2xl shadow-xs border transition-all duration-300 h-full min-h-0 ${
                              (readingMode === "full_audio" && syncedPageIndex === curRawPageIndex) ||
                              (readingMode === "page_tts" &&
                                pageAudioPlaying &&
                                playingPageNum === curPage?.page)
                                ? "ring-2 ring-amber-400 border-amber-400 bg-amber-500/5"
                                : "border-border/40"
                            }`}
                          >
                            <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden rounded-xl bg-muted/10 border border-border/20 p-1">
                              <img
                                src={curPage?.image || activeReadingBook.coverImage}
                                alt={`左页插画 · 第 ${activeNavPos + 1} 页`}
                                className="max-h-full max-w-full h-full w-full object-contain rounded-xl"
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
                            className={`flex flex-col items-center justify-between p-2 md:p-3 bg-background rounded-2xl shadow-xs border transition-all duration-300 h-full min-h-0 ${
                              (readingMode === "full_audio" &&
                                syncedPageIndex === nextRawPageIndex) ||
                              (readingMode === "page_tts" &&
                                pageAudioPlaying &&
                                playingPageNum === nextPage?.page)
                                ? "ring-2 ring-amber-400 border-amber-400 bg-amber-500/5"
                                : "border-border/40"
                            }`}
                          >
                            <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden rounded-xl bg-muted/10 border border-border/20 p-1">
                              <img
                                src={nextPage.image}
                                alt={`右页插画 · 第 ${activeNavPos + 2} 页`}
                                className="max-h-full max-w-full h-full w-full object-contain rounded-xl"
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
                        // 单页大图布局 (Single Page)：移动端自然宽高比展示，句子+跟读直接进入首屏
                        <div
                          data-testid="sync-current-page"
                          data-page={String(curPage?.page ?? curRawPageIndex + 1)}
                          aria-current="page"
                          className={`flex flex-col items-center md:justify-center p-2 md:p-3 bg-amber-500/5 rounded-2xl md:rounded-3xl border transition-all duration-300 md:h-full md:min-h-0 ${
                            (readingMode === "full_audio" &&
                              syncedPageIndex === curRawPageIndex) ||
                            (readingMode === "page_tts" &&
                              pageAudioPlaying &&
                              playingPageNum === curPage?.page)
                              ? "border-amber-400 ring-2 ring-amber-400/50"
                              : "border-amber-300/40"
                          }`}
                        >
                          <div className="w-full md:flex-1 md:min-h-0 flex justify-center items-center overflow-hidden rounded-2xl bg-white dark:bg-black/20 border border-amber-300/40 shadow-sm md:max-w-3xl p-1">
                            <img
                              src={curPage?.image || activeReadingBook.coverImage}
                              alt={`绘本第 ${activeNavPos + 1} 页插画`}
                              className="block w-auto h-auto max-w-full max-h-[38dvh] sm:max-h-[44dvh] md:max-h-full md:h-full md:w-full object-contain rounded-xl mx-auto"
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
                      className="shrink-0 mt-2 p-3 rounded-2xl bg-amber-500/10 border border-amber-400/50 flex flex-col gap-2.5 animate-in fade-in slide-in-from-bottom-2 shadow-xs"
                    >
                      {/* 上层：单词、音标、释义、发音与生词本操作 */}
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                          <span className="text-xs font-bold text-amber-900 dark:text-amber-200 shrink-0 flex items-center gap-1.5">
                            单词：
                            <span className="text-sm font-black underline text-amber-800 dark:text-amber-100">{selectedWord}</span>
                            {selectedWordPhonetic && (
                              <span className="text-xs font-mono font-medium text-amber-700/90 dark:text-amber-300/90 bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-400/30">
                                [{selectedWordPhonetic}]
                              </span>
                            )}
                          </span>

                          {/* 中文翻译标签 */}
                          <span className="inline-flex items-center text-xs font-bold text-amber-900 dark:text-amber-100 bg-amber-500/20 dark:bg-amber-500/30 px-2.5 py-1 rounded-lg border border-amber-400/40 max-w-xl">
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
                            className="min-h-[44px] min-w-[44px] h-11 md:min-h-[32px] md:h-8 px-2.5 text-xs gap-1 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 rounded-lg cursor-pointer shrink-0"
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
                            className="min-h-[44px] h-11 md:min-h-[32px] md:h-8 px-3 text-xs bg-amber-500 hover:bg-amber-600 text-white font-bold gap-1 rounded-xl shadow-2xs cursor-pointer"
                            onClick={() => handleSaveToVocabulary(selectedWord)}
                          >
                            <StarIcon className="size-3.5 fill-current" aria-hidden="true" />
                            <span>收藏到生词本</span>
                          </Button>

                          {/* 关闭键 */}
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="关闭查词浮条"
                            className="min-h-[44px] min-w-[44px] size-11 md:min-h-[32px] md:min-w-[32px] md:size-8 p-0 rounded-full text-amber-800/70 dark:text-amber-200/70 hover:text-amber-950 dark:hover:text-white hover:bg-amber-500/20 cursor-pointer shrink-0"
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

                      {/* 下层：🧩 自然拼读音标积木 (点音标直查舌位解剖图与真人口型) */}
                      {selectedWordPhonemeBlocks.length > 0 && (
                        <div className="pt-2 border-t border-amber-400/25 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-black text-amber-950 dark:text-amber-200 flex items-center gap-1 shrink-0">
                            <span>音素拆解（点击看口型舌位）：</span>
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {selectedWordPhonemeBlocks.map((block, idx) => (
                              <button
                                key={`${block.token}-${idx}`}
                                type="button"
                                onClick={() => handlePhonemeBlockClick(block)}
                                className="group inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/95 hover:bg-gradient-to-r hover:from-amber-500 hover:to-orange-500 hover:text-slate-950 text-amber-950 dark:text-amber-100 border border-amber-400/40 hover:border-amber-500 shadow-2xs hover:shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer font-mono text-xs font-black"
                                title={`试听纯正音素 /${block.token}/ 并查看矢状面解剖舌位图`}
                              >
                                <span className="text-amber-500 group-hover:text-slate-950 transition-colors">/</span>
                                <span>{block.item ? block.item.id : block.token}</span>
                                <span className="text-amber-500 group-hover:text-slate-950 transition-colors">/</span>
                                {block.item && (
                                  <span className={`text-[10px] font-sans px-1 py-0.2 rounded font-normal transition-colors ${
                                    block.item.category.includes("元音")
                                      ? "bg-purple-500/15 text-purple-700 dark:text-purple-300 group-hover:bg-black/10 group-hover:text-slate-950"
                                      : "bg-blue-500/15 text-blue-700 dark:text-blue-300 group-hover:bg-black/10 group-hover:text-slate-950"
                                  }`}>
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

                {/* 弹窗底部导航控制栏：触控目标 ≥44px；移动端连读进度条置于翻页行上方 */}
                {!readerLoadingPages && activePagesCount > 0 && (
                  <div className="shrink-0 pt-2 border-t border-border/50 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 md:gap-3">
                    {/* 左侧：上一页按钮 */}
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid="reader-prev-btn"
                      className="min-h-[44px] min-w-[44px] rounded-2xl h-11 px-3 sm:px-4 text-xs font-bold gap-1 shrink-0 shadow-2xs hover:bg-amber-500/10 cursor-pointer"
                      onClick={handlePrevPage}
                      disabled={activeNavPos === 0}
                    >
                      <ChevronLeftIcon className="size-4 text-amber-500" aria-hidden="true" />
                      <span>
                        上一页<span className="hidden md:inline"> (←)</span>
                      </span>
                    </Button>

                    {/* 中间核心区域：原声连读音频进度条 或 逐页精读页码指示 */}
                    {readingMode === "full_audio" ? (
                      <div className="w-full order-first sm:order-none sm:flex-1 max-w-2xl sm:mx-1 px-3 py-1.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border border-amber-300/50 flex items-center gap-2.5 sm:gap-3 shadow-2xs">
                        {/* 播放 / 暂停 */}
                        <Button
                          size="sm"
                          aria-label={fullAudioPlaying ? "暂停整本原声" : "播放整本原声"}
                          className="min-h-[44px] min-w-[44px] size-11 rounded-full bg-amber-500 hover:bg-amber-600 text-white p-0 shrink-0 shadow-xs cursor-pointer"
                          onClick={toggleFullAudio}
                          title={fullAudioPlaying ? "暂停 (空格键)" : "播放 (空格键)"}
                        >
                          {fullAudioPlaying ? (
                            <PauseIcon className="size-4 fill-current" aria-hidden="true" />
                          ) : (
                            <PlayIcon className="size-4 fill-current ml-0.5" aria-hidden="true" />
                          )}
                        </Button>

                        {/* 进度信息与滑动条 */}
                        <div className="flex-1 flex flex-col gap-1 min-w-0">
                          <div className="flex items-center justify-between text-[11px] font-bold text-amber-900 dark:text-amber-200">
                            <span className="text-muted-foreground font-semibold truncate">
                              第 {activeNavPos + 1} {isSpreadMode && nextPage ? `- ${activeNavPos + 2}` : ""} 页 / 共 {activePagesCount} 页
                            </span>
                            <span className="font-mono text-xs shrink-0 text-amber-800 dark:text-amber-300">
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
                            className="w-full h-2 bg-amber-200 dark:bg-amber-900/60 rounded-lg appearance-none cursor-pointer accent-amber-500"
                          />
                        </div>

                        {/* 倍速切换 */}
                        <Button
                          size="sm"
                          variant="outline"
                          data-testid="reader-rate-btn"
                          className="min-h-[44px] min-w-[44px] h-11 px-2.5 text-xs rounded-xl border-amber-300/80 font-bold text-amber-800 dark:text-amber-200 shrink-0 hover:bg-amber-500/15 cursor-pointer"
                          onClick={handleToggleRate}
                          title="切换倍速"
                        >
                          {fullAudioRate}x
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center py-1">
                        <span className="text-xs font-bold text-muted-foreground px-3 py-1 rounded-full bg-muted/40 border border-border/30 shadow-2xs">
                          第 {activeNavPos + 1} {isSpreadMode && nextPage ? `- ${activeNavPos + 2}` : ""} 页 / 共 {activePagesCount} 页
                        </span>
                      </div>
                    )}

                    {/* 右侧：下一页 / 完成阅读按钮 */}
                    <Button
                      size="sm"
                      data-testid="reader-next-btn"
                      className="min-h-[44px] min-w-[44px] rounded-2xl h-11 px-3 sm:px-4 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white gap-1 shadow-sm shrink-0 cursor-pointer"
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
        <DialogContent className="max-w-lg w-full max-h-[85vh] flex flex-col p-5 rounded-3xl">
          <DialogHeader className="shrink-0 pb-2 border-b border-border/40">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
              <SparklesIcon className="size-4" />
              <span>第 {shadowSentenceModalData?.pageNum} 页跟读练习</span>
            </div>
            <DialogTitle className="text-lg font-black text-foreground">
              {shadowSentenceModalData?.bookTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              可按句逐一跟读，也可直接朗读整页。
            </DialogDescription>
          </DialogHeader>

          {/* 分句列表 */}
          <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
            {shadowSentenceModalData?.sentences.map((sent, idx) => (
              <div
                key={idx}
                className="p-3 rounded-2xl bg-muted/40 hover:bg-amber-500/10 border border-border/40 hover:border-amber-300 transition-all flex items-start justify-between gap-3 group"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="size-5 rounded-full bg-amber-500 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-[11px] font-bold text-muted-foreground">分句练习</span>
                  </div>
                  <p className="text-sm font-bold text-foreground leading-relaxed">
                    {sent}
                  </p>
                </div>
                <Button
                  size="sm"
                  className="rounded-full h-8 px-3 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shrink-0 gap-1 shadow-2xs group-hover:scale-105 cursor-pointer"
                  onClick={() => {
                    const text = sent;
                    const pNum = shadowSentenceModalData?.pageNum;
                    setShadowSentenceModalData(null);
                    handleGoToPronunciation(text, pNum);
                  }}
                >
                  <MicIcon className="size-3.5" />
                  <span>跟读此句</span>
                </Button>
              </div>
            ))}
          </div>

          {/* 底部：整页进阶挑战 */}
          <div className="shrink-0 pt-3 border-t border-border/40 flex items-center justify-between gap-3">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl text-xs"
              onClick={() => setShadowSentenceModalData(null)}
            >
              返回阅读
            </Button>
            <Button
              size="sm"
              className="rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold gap-1.5 shadow-sm cursor-pointer"
              onClick={() => {
                const full = shadowSentenceModalData?.fullText || "";
                const pNum = shadowSentenceModalData?.pageNum;
                setShadowSentenceModalData(null);
                handleGoToPronunciation(full, pNum);
              }}
            >
              <span>朗读整页</span>
              <ChevronRightIcon className="size-3.5" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 🧩 牛津绘本 ⟷ 39 音标工坊：矢状面解剖舌位图与音素点对点穿透弹窗 */}
      <Dialog
        open={Boolean(activePhonemeModal)}
        onOpenChange={(open) => {
          if (!open) setActivePhonemeModal(null);
        }}
      >
        <DialogContent className="max-w-4xl w-[94vw] max-h-[92vh] flex flex-col p-4 sm:p-6 rounded-3xl bg-slate-950 text-slate-100 border border-slate-800 shadow-2xl overflow-y-auto">
          {activePhonemeModal && (
            <div className="space-y-4">
              {/* 弹窗顶部标头 */}
              <DialogHeader className="pb-3 border-b border-slate-800/80">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="size-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 text-slate-950 font-black text-2xl flex items-center justify-center shadow-lg shadow-amber-500/20 font-mono">
                      {activePhonemeModal.id}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <DialogTitle className="text-lg sm:text-xl font-black text-white">
                          音素指南 · /{activePhonemeModal.id}/
                        </DialogTitle>
                        <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/30 text-xs font-bold">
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
                        源自绘本单词 “<span className="text-amber-400 font-bold underline font-mono">{activePhonemeWord || activePhonemeModal.sampleWord}</span>”，点击直查口型与舌位机理
                      </DialogDescription>
                    </div>
                  </div>

                  {/* 试听真人纯原声 */}
                  <Button
                    size="sm"
                    className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs gap-1.5 shadow-md shadow-amber-500/20 shrink-0 cursor-pointer self-start sm:self-center"
                    onClick={() => playPhonemeSound(activePhonemeModal.id)}
                  >
                    <Volume2Icon className="size-4" />
                    <span>试听纯正原声 /{activePhonemeModal.id}/</span>
                  </Button>
                </div>
              </DialogHeader>

              {/* 敢敢轻量发音伴读卡（消除沉重 3D 解剖中断感，提供秒级发音口诀与原声） */}
              <div className="rounded-2xl bg-amber-500/10 border-2 border-amber-300/40 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="size-12 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center font-black text-xl shadow-2xs shrink-0">
                    🦁
                  </div>
                  <div className="space-y-0.5 text-left">
                    <div className="text-xs font-black text-amber-900 dark:text-amber-200">
                      发音要点 · /{activePhonemeModal.id}/
                    </div>
                    <div className="text-xs text-muted-foreground font-medium">
                      单词 “<span className="font-bold text-amber-600 dark:text-amber-400 font-mono">{activePhonemeWord || activePhonemeModal.sampleWord}</span>” 的核心发音点
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    size="sm"
                    onClick={() => playPhonemeSound(activePhonemeModal.id)}
                    className="flex-1 sm:flex-initial h-9 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Volume2Icon className="size-4" />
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
                    className="flex-1 sm:flex-initial h-9 px-4 text-xs font-bold rounded-xl border-amber-400/60 hover:bg-amber-500/20 text-foreground cursor-pointer"
                  >
                    <MicIcon className="size-4 text-orange-500" />
                    <span>跟读打分</span>
                  </Button>
                </div>
              </div>

              {/* 三步通关口诀与黄金秘籍 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {/* 黄金口诀 */}
                <div className="bg-slate-900/80 rounded-2xl p-4 border border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 text-amber-400 font-black text-xs">
                    <span>3 步练习方法</span>
                  </div>
                  <div className="space-y-1.5 text-xs text-slate-300">
                    {activePhonemeModal.steps.map((st, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="size-4 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <span>{st}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 避坑秘籍 */}
                <div className="bg-slate-900/80 rounded-2xl p-4 border border-slate-800 space-y-2">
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
                  className="w-full sm:w-auto rounded-xl text-xs border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  onClick={() => setActivePhonemeModal(null)}
                >
                  返回继续阅读绘本
                </Button>

                <Button
                  size="sm"
                  className="w-full sm:w-auto rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs gap-1.5 shadow-lg shadow-amber-500/25 cursor-pointer"
                  onClick={() => {
                    const slug = activePhonemeModal.slug;
                    setActivePhonemeModal(null);
                    navigate(`/phonemes/${slug}`);
                  }}
                >
                  <SparklesIcon className="size-4" />
                  <span>前往音素详情深度练习 →</span>
                  <ChevronRightIcon className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
