import {
  Button,
  Input,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Badge,
  toast,
} from "@renderer/components/ui";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PlusIcon,
  Trash2Icon,
  BookOpenIcon,
  SparklesIcon,
  ZapIcon,
  AwardIcon,
  LoaderIcon,
  PlayIcon,
  XIcon,
  ExternalLinkIcon,
  FilterIcon,
  LayersIcon,
  Volume2Icon,
  AlertTriangleIcon,
  SearchIcon,
  MicIcon,
} from "lucide-react";
import { Fragment, useState, useContext, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AppSettingsProviderContext,
  HotKeysSettingsProviderContext,
} from "@renderer/context";
import { LoaderSpin, MeaningMemorizingCard } from "@renderer/components";
import { VocabReviewSpeak } from "@renderer/components/meanings/vocab-review-speak";
import { useVocabularyCount } from "@renderer/lib/vocab-count";
import VocabRush, { isRushPlayable } from "@renderer/components/vocab-rush";
import {
  buildReviewQueue,
  countDueFromStore,
  countLeechFromStore,
  DAILY_NEW_LIMIT_EVENT,
  DAILY_NEW_LIMIT_OPTIONS,
  DailyNewLimitOption,
  formatInterval,
  getDailyNewLimit,
  getRemainingDailyNewLimit,
  getShelvedDaysLeft,
  getSrsStore,
  gradeMeaning,
  isLeechEntry,
  isShelvedEntry,
  removeSrsEntry,
  setDailyNewLimit,
  syncSrsFromCloud,
  SrsGrade,
  SrsEntry,
} from "@renderer/lib/vocab-srs";
import { playStandardTts } from "@renderer/lib/phonetics-coach";
import { useHotkeys } from "react-hotkeys-hook";
import { getFavWordsLocal, loadCatalog } from "@renderer/lib/listening-sync";
import { getDialoguePack, DialoguePack } from "@renderer/lib/dialogue-service";
import { mapDialogueLevel } from "@renderer/lib/level-registry";
import type { Catalog } from "./listening/types";

export interface AggregatedVocabItem {
  id: string;
  word: string;
  source: "dialogue" | "listening" | "companion" | "oxford" | "vocab";
  sourceLabel: string;
  sources?: Array<"dialogue" | "listening" | "companion" | "oxford" | "vocab">;
  sourceLabels?: Array<"对话课" | "听力" | "课后生词" | "牛津阅读" | "生词本">;
  levelLabel: string; // 'A1' | 'A2' | 'B1' | '未分级'
  originTitle: string;
  route: string;
  extra?: string;
  isLeech?: boolean;
  meaningId?: string;
  dueAt?: number;
  lapses?: number;
  shelvedDaysLeft?: number;
}

function splitWordIntoSyllables(word: string): string[] {
  const clean = word.trim();
  if (!clean) return [];
  const tokens = clean.split(/[\s-]+/).filter(Boolean);
  if (tokens.length > 1) {
    return tokens.flatMap((t) => splitWordIntoSyllables(t));
  }
  const token = tokens[0];
  const vowelRegex = /[aeiouy]+/gi;
  const nuclei: Array<{ start: number; end: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = vowelRegex.exec(token)) !== null) {
    nuclei.push({ start: match.index, end: match.index + match[0].length });
  }
  if (nuclei.length <= 1) return [token];

  const chunks: string[] = [];
  let cursor = 0;
  for (let i = 0; i < nuclei.length; i++) {
    const cur = nuclei[i];
    if (i < nuclei.length - 1) {
      const next = nuclei[i + 1];
      const between = token.slice(cur.end, next.start);
      const splitOffset = between.length >= 2 ? 1 : 0;
      const endIdx = cur.end + splitOffset;
      chunks.push(token.slice(cursor, endIdx));
      cursor = endIdx;
    } else {
      chunks.push(token.slice(cursor));
    }
  }
  return chunks.filter(Boolean);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pickMeaningGloss(m: MeaningType): string {
  const t = (m.translation || "").trim();
  const d = (m.definition || "").trim();
  const hasCjk = (s: string) => /[\u4e00-\u9fff]/.test(s);
  if (t && hasCjk(t)) return t;
  if (d && hasCjk(d)) return d;
  return t || d || "";
}

function formatDueStatus(
  entry: SrsEntry | undefined,
  now: number = Date.now()
): string {
  if (!entry || typeof entry.dueAt !== "number" || !Number.isFinite(entry.dueAt)) {
    return "新词待学";
  }
  if (entry.dueAt <= now) {
    return "已到期";
  }
  const d = new Date(now);
  const dayAfterStart = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + 2,
    0,
    0,
    0,
    0
  ).getTime();
  if (entry.dueAt < dayAfterStart) {
    return "明天到期";
  }
  const todayStart = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const dueDate = new Date(entry.dueAt);
  const dueDayStart = new Date(
    dueDate.getFullYear(),
    dueDate.getMonth(),
    dueDate.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const days = Math.max(2, Math.round((dueDayStart - todayStart) / 86400000));
  return `${days} 天后到期`;
}

function countTomorrowDueFromStore(
  store: Record<string, SrsEntry>,
  now: number = Date.now()
): number {
  const d = new Date(now);
  const tomorrowStart = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + 1,
    0,
    0,
    0,
    0
  ).getTime();
  const dayAfterStart = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + 2,
    0,
    0,
    0,
    0
  ).getTime();
  return Object.values(store || {}).filter(
    (entry) =>
      entry &&
      typeof entry.dueAt === "number" &&
      Number.isFinite(entry.dueAt) &&
      entry.dueAt >= tomorrowStart &&
      entry.dueAt < dayAfterStart
  ).length;
}

export default function VocabularyPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(false);
  const [meanings, setMeanings] = useState<MeaningType[]>([]);
  const { webApi } = useContext(AppSettingsProviderContext);
  const { currentHotkeys, enabled } = useContext(
    HotKeysSettingsProviderContext
  );
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [nextPage, setNextPage] = useState(1);

  // Tab: 聚合清单 (aggregate) 还是 翻卡/复习 (cards)，有到期词时默认落翻卡页签
  const [mainTab, setMainTab] = useState<"aggregate" | "cards">(() =>
    countDueFromStore() > 0 ? "cards" : "aggregate"
  );
  const [allMeanings, setAllMeanings] = useState<MeaningType[] | null>(null);

  // New word creation state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [wordInput, setWordInput] = useState("");
  const [contextInput, setContextInput] = useState("");
  const [creating, setCreating] = useState(false);

  // ===== 聚合数据源（只读聚合，不改存储结构，不上云） =====
  const [dialoguePack, setDialoguePack] = useState<DialoguePack | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [srsStore, setSrsStore] = useState<Record<string, SrsEntry>>(() => getSrsStore());
  const [dailyNewLimit, setDailyNewLimitState] = useState<DailyNewLimitOption>(() =>
    getDailyNewLimit()
  );
  const [speakingLeech, setSpeakingLeech] = useState(false);
  const [favWordsMap, setFavWordsMap] = useState<Record<string, Record<string, string[]>>>(() =>
    getFavWordsLocal()
  );
  const [sourceFilter, setSourceFilter] = useState<
    "all" | "dialogue" | "listening" | "companion" | "oxford" | "vocab"
  >("all");
  const [aggSearch, setAggSearch] = useState("");
  const [aggSort, setAggSort] = useState<"due" | "az" | "leech">("due");
  const [expandedSplitIds, setExpandedSplitIds] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    let mounted = true;
    getDialoguePack().then((pack) => {
      if (mounted) setDialoguePack(pack);
    }).catch(() => {});

    loadCatalog().then((cat) => {
      if (mounted) setCatalog(cat);
    }).catch(() => {});

    const updateSrs = () => setSrsStore(getSrsStore());
    const updateDailyLimit = () => setDailyNewLimitState(getDailyNewLimit());
    const updateFav = () => setFavWordsMap(getFavWordsLocal());

    window.addEventListener("sunnybridge:vocab-srs-updated", updateSrs);
    window.addEventListener(DAILY_NEW_LIMIT_EVENT, updateDailyLimit);
    window.addEventListener("storage", updateFav);

    syncSrsFromCloud().catch(() => {});

    return () => {
      mounted = false;
      window.removeEventListener("sunnybridge:vocab-srs-updated", updateSrs);
      window.removeEventListener(DAILY_NEW_LIMIT_EVENT, updateDailyLimit);
      window.removeEventListener("storage", updateFav);
    };
  }, []);

  // 1. 对话课生词 & 学伴课后生词 SRS 派生条目
  const dialogueItems = useMemo<AggregatedVocabItem[]>(() => {
    const list: AggregatedVocabItem[] = [];
    const entries = Object.values(srsStore);
    const now = Date.now();

    for (const entry of entries) {
      const wordClean = (entry.word || "").trim();
      if (!wordClean) continue;
      const shelvedDaysLeft = isShelvedEntry(entry, now)
        ? getShelvedDaysLeft(entry, now)
        : undefined;
      const dueAt =
        typeof entry.dueAt === "number" && Number.isFinite(entry.dueAt)
          ? entry.dueAt
          : undefined;
      const lapses =
        typeof entry.lapses === "number" && Number.isFinite(entry.lapses)
          ? entry.lapses
          : 0;
      const extraStatus = shelvedDaysLeft
        ? `休息中 · ${shelvedDaysLeft} 天后回来`
        : formatDueStatus(entry, now);

      if (entry.source === "crm-class") {
        list.push({
          id: `companion-${entry.id || wordClean}`,
          word: wordClean,
          source: "companion",
          sourceLabel: "课后生词",
          levelLabel: "未分级",
          originTitle: "学伴课后生词",
          route: "/profile",
          extra: extraStatus,
          isLeech: isLeechEntry(entry),
          meaningId: entry.id,
          dueAt,
          lapses,
          shelvedDaysLeft,
        });
        continue;
      }

      // 按条目真实来源标注；无来源的存量条目归「生词本」，不再默认对话课
      const rawSource = String(entry.source || "").toLowerCase();
      if (rawSource === "oxford_reader" || rawSource === "oxford" || rawSource === "story") {
        list.push({
          id: `oxford-${entry.id || wordClean}`,
          word: wordClean,
          source: "oxford",
          sourceLabel: "牛津阅读",
          levelLabel: "未分级",
          originTitle: "牛津分级阅读",
          route: "/stories",
          extra: extraStatus,
          isLeech: isLeechEntry(entry),
          meaningId: entry.id,
          dueAt,
          lapses,
          shelvedDaysLeft,
        });
        continue;
      }
      if (rawSource === "listening") {
        list.push({
          id: `listening-srs-${entry.id || wordClean}`,
          word: wordClean,
          source: "listening",
          sourceLabel: "听力",
          levelLabel: "未分级",
          originTitle: "经典听读",
          route: "/listening",
          extra: extraStatus,
          isLeech: isLeechEntry(entry),
          meaningId: entry.id,
          dueAt,
          lapses,
          shelvedDaysLeft,
        });
        continue;
      }
      if (rawSource !== "dialogue") {
        list.push({
          id: `vocab-${entry.id || wordClean}`,
          word: wordClean,
          source: "vocab",
          sourceLabel: "生词本",
          levelLabel: "未分级",
          originTitle: "生词本",
          route: "/vocabulary",
          extra: extraStatus,
          isLeech: isLeechEntry(entry),
          meaningId: entry.id,
          dueAt,
          lapses,
          shelvedDaysLeft,
        });
        continue;
      }

      // 真对话课来源：匹配课包中的课时与级别（整词边界匹配，大小写不敏感）
      const wordRegex = new RegExp(`\\b${escapeRegExp(wordClean)}\\b`, "i");
      let matchedLesson: import("@renderer/lib/dialogue-service").DialogueLesson | null = null;
      if (dialoguePack?.lessons) {
        for (const lesson of dialoguePack.lessons) {
          const matchLine = lesson.lines.some((l) => wordRegex.test(l.text));
          if (matchLine) {
            matchedLesson = lesson;
            break;
          }
        }
      }

      let levelLabel = "未分级";
      let originTitle = "情景对话";
      let route = "/dialogues";

      if (matchedLesson) {
        const lvl = mapDialogueLevel(matchedLesson.level);
        levelLabel = lvl.toUpperCase();
        originTitle = matchedLesson.sceneZh || matchedLesson.scene || "对话课";
        route = `/dialogues/${matchedLesson.lessonId}`;
      }

      list.push({
        id: `dialogue-${entry.id || wordClean}`,
        word: wordClean,
        source: "dialogue",
        sourceLabel: "对话课",
        levelLabel,
        originTitle,
        route,
        extra: extraStatus,
        isLeech: isLeechEntry(entry),
        meaningId: entry.id,
        dueAt,
        lapses,
        shelvedDaysLeft,
      });
    }

    return list;
  }, [srsStore, dialoguePack]);

  // 2. 听力收藏词派生条目
  const listeningItems = useMemo<AggregatedVocabItem[]>(() => {
    const list: AggregatedVocabItem[] = [];
    const chapters = catalog?.chapters || [];

    for (const [book, chaptersMap] of Object.entries(favWordsMap)) {
      for (const [chapter, words] of Object.entries(chaptersMap || {})) {
        if (!Array.isArray(words)) continue;

        const chMeta = chapters.find(
          (c) => c.book === book && String(c.chapter) === String(chapter)
        );

        const levelLabel = chMeta?.level ? chMeta.level.toUpperCase() : "未分级";
        const originTitle = chMeta
          ? `${chMeta.title_zh || chMeta.title_en} · 第${chapter}章`
          : `${book} · ${chapter}`;
        const route = `/listening/${book}/${chapter}`;

        for (const w of words) {
          const clean = (w || "").trim();
          if (!clean) continue;
          list.push({
            id: `listening-${book}-${chapter}-${clean}`,
            word: clean,
            source: "listening",
            sourceLabel: "听力",
            levelLabel,
            originTitle,
            route,
          });
        }
      }
    }

    return list;
  }, [favWordsMap, catalog]);

  // 合并同词多来源（按 word 小写去重合并，保留首个来源的 route）
  const mergedAllItems = useMemo<AggregatedVocabItem[]>(() => {
    // 听力收藏在前：同词合并保留真实听力跳转，不被 SRS 条目影子覆盖
    const combined = [...listeningItems, ...dialogueItems];
    const byWord = new Map<string, AggregatedVocabItem>();

    for (const item of combined) {
      const key = item.word.trim().toLowerCase();
      if (!key) continue;
      const existing = byWord.get(key);
      const itemLabel = item.sourceLabel as "对话课" | "听力" | "课后生词" | "牛津阅读" | "生词本";
      if (!existing) {
        byWord.set(key, {
          ...item,
          sources: [item.source],
          sourceLabels: [itemLabel],
        });
        continue;
      }
      const nextSources = existing.sources ? [...existing.sources] : [existing.source];
      const nextLabels = existing.sourceLabels
        ? [...existing.sourceLabels]
        : [existing.sourceLabel as "对话课" | "听力" | "课后生词" | "牛津阅读" | "生词本"];
      if (!nextSources.includes(item.source)) {
        nextSources.push(item.source);
        nextLabels.push(itemLabel);
      }
      existing.sources = nextSources;
      existing.sourceLabels = nextLabels;
      existing.sourceLabel = nextLabels.join(" · ");
      if (!existing.meaningId && item.meaningId) existing.meaningId = item.meaningId;
      if (!existing.extra && item.extra) existing.extra = item.extra;
      if (item.isLeech) existing.isLeech = true;
      if (item.dueAt !== undefined) {
        existing.dueAt =
          existing.dueAt !== undefined
            ? Math.min(existing.dueAt, item.dueAt)
            : item.dueAt;
      }
      if (item.lapses !== undefined) {
        existing.lapses = Math.max(existing.lapses ?? 0, item.lapses);
      }
      if (item.shelvedDaysLeft && !existing.shelvedDaysLeft) {
        existing.shelvedDaysLeft = item.shelvedDaysLeft;
      }
    }

    return Array.from(byWord.values());
  }, [dialogueItems, listeningItems]);

  const dialogueOnlyItems = useMemo(
    () =>
      mergedAllItems.filter((item) =>
        (item.sources || [item.source]).includes("dialogue")
      ),
    [mergedAllItems]
  );
  const companionItems = useMemo(
    () =>
      mergedAllItems.filter((item) =>
        (item.sources || [item.source]).includes("companion")
      ),
    [mergedAllItems]
  );
  const listeningOnlyItems = useMemo(
    () =>
      mergedAllItems.filter((item) =>
        (item.sources || [item.source]).includes("listening")
      ),
    [mergedAllItems]
  );
  const oxfordItems = useMemo(
    () =>
      mergedAllItems.filter((item) =>
        (item.sources || [item.source]).includes("oxford")
      ),
    [mergedAllItems]
  );
  const vocabOnlyItems = useMemo(
    () =>
      mergedAllItems.filter((item) =>
        (item.sources || [item.source]).includes("vocab")
      ),
    [mergedAllItems]
  );

  // 聚合展示列表（来源筛选 + 搜索 + 展示排序，不动 SRS 调度）
  const aggregatedList = useMemo<AggregatedVocabItem[]>(() => {
    let list =
      sourceFilter === "all"
        ? [...mergedAllItems]
        : mergedAllItems.filter((item) =>
            (item.sources || [item.source]).includes(sourceFilter)
          );

    const q = aggSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((item) => item.word.toLowerCase().includes(q));
    }

    list.sort((a, b) => {
      if (aggSort === "az") {
        return a.word.toLowerCase().localeCompare(b.word.toLowerCase(), "en");
      }
      if (aggSort === "leech") {
        const diff = (b.lapses ?? 0) - (a.lapses ?? 0);
        if (diff !== 0) return diff;
        return a.word.toLowerCase().localeCompare(b.word.toLowerCase(), "en");
      }
      // 默认「到期优先」：无 SRS 条目新词在前，其次按 dueAt 升序
      const aHasDue = a.dueAt !== undefined;
      const bHasDue = b.dueAt !== undefined;
      if (!aHasDue && bHasDue) return -1;
      if (aHasDue && !bHasDue) return 1;
      if (aHasDue && bHasDue && a.dueAt !== b.dueAt) {
        return a.dueAt! - b.dueAt!;
      }
      return a.word.toLowerCase().localeCompare(b.word.toLowerCase(), "en");
    });

    return list;
  }, [mergedAllItems, sourceFilter, aggSearch, aggSort]);

  const meaningGlossMaps = useMemo(() => {
    const byId = new Map<string, string>();
    const byWord = new Map<string, string>();
    const sourceList = allMeanings ?? meanings;
    for (const m of sourceList) {
      const gloss = pickMeaningGloss(m);
      if (!gloss) continue;
      if (m.id && !byId.has(m.id)) byId.set(m.id, gloss);
      const key = (m.word || "").trim().toLowerCase();
      if (key && !byWord.has(key)) byWord.set(key, gloss);
    }
    return { byId, byWord };
  }, [allMeanings, meanings]);

  // ===== 半自动：按来源词加入翻卡复习 =====
  const [addingFlashIds, setAddingFlashIds] = useState<Record<string, boolean>>({});
  const [addingAllFlash, setAddingAllFlash] = useState(false);
  const flashWordSet = useMemo(() => {
    const set = new Set<string>();
    for (const m of allMeanings ?? meanings) {
      if (m.word) set.add(m.word.trim().toLowerCase());
      if (m.id) set.add(`id:${m.id}`);
    }
    return set;
  }, [allMeanings, meanings]);
  const isInFlashcards = (item: AggregatedVocabItem) =>
    flashWordSet.has(item.word.trim().toLowerCase()) ||
    Boolean(item.meaningId && flashWordSet.has(`id:${item.meaningId}`));
  const addToFlashcards = async (item: AggregatedVocabItem): Promise<boolean> => {
    if (isInFlashcards(item) || addingFlashIds[item.id]) return false;
    setAddingFlashIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const res = await webApi.lookup({
        word: item.word,
        context: "", // 空 context 让服务端自动 AI 生成例句+翻译
        sourceType: item.source,
      });
      if (res && res.meaning) {
        setMeanings((prev) =>
          prev.some((m) => m.id === res.meaning.id) ? prev : [res.meaning, ...prev]
        );
        setAllMeanings((prev) =>
          prev
            ? prev.some((m) => m.id === res.meaning.id)
              ? prev
              : [res.meaning, ...prev]
            : prev
        );
        return true;
      }
      return false;
    } finally {
      setAddingFlashIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };
  const handleAddOneFlash = async (item: AggregatedVocabItem) => {
    try {
      const ok = await addToFlashcards(item);
      if (ok) toast.success(`已将 "${item.word}" 加入翻卡复习`);
      else toast.error(`"${item.word}" 加入失败，请重试`);
    } catch (err: any) {
      toast.error(err?.message || "加入失败，请检查网络");
    }
  };
  const handleAddAllFlash = async () => {
    const pending = aggregatedList.filter((item) => !isInFlashcards(item));
    if (pending.length === 0) {
      toast.success("当前列表的词都已在翻卡复习中");
      return;
    }
    setAddingAllFlash(true);
    let okCount = 0;
    for (const item of pending) {
      try {
        if (await addToFlashcards(item)) okCount++;
      } catch {
        // 单个失败不中断，继续下一个
      }
    }
    setAddingAllFlash(false);
    toast.success(`已加入 ${okCount}/${pending.length} 个词到翻卡复习`);
  };

  // ===== 翻卡背词与原有 SRS 逻辑 =====
  const fetchMeanings = async (page: number = nextPage) => {
    if (!page) return;
    if (loading) return;

    setLoading(true);
    webApi
      .mineMeanings({ page, items: 10 })
      .then((response) => {
        const fetched = response?.meanings || [];
        if (page === 1) {
          setMeanings(fetched);
        } else {
          setMeanings((prev) => [...prev, ...fetched]);
        }
        setNextPage(response.next);
      })
      .catch((err) => {
        console.error("fetchMeanings error:", err);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const fetchAllMeanings = async (): Promise<MeaningType[]> => {
    if (!webApi) return [];
    let all: MeaningType[] = [];
    let page: number | null = 1;
    let guard = 0;
    while (page && guard < 10) {
      const res: any = await webApi.mineMeanings({ page, items: 50 });
      all = [...all, ...((res?.meanings || []) as MeaningType[])];
      page = res?.next ?? null;
      guard++;
    }
    return all;
  };

  const vocabTotal = useVocabularyCount();
  const [view, setView] = useState<"browse" | "review" | "rush">("browse");
  const [rushQueue, setRushQueue] = useState<MeaningType[]>([]);
  const [startingRush, setStartingRush] = useState(false);
  const [reviewQueue, setReviewQueue] = useState<MeaningType[]>([]);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [reviewDone, setReviewDone] = useState(0);
  const [reviewAgain, setReviewAgain] = useState(0);
  const [reviewFinished, setReviewFinished] = useState(false);
  const [startingReview, setStartingReview] = useState(false);
  const [suggestedGrade, setSuggestedGrade] = useState<SrsGrade | null>(null);
  const [reviewCardSide, setReviewCardSide] = useState<"front" | "back">("front");
  const [gradeHint, setGradeHint] = useState<string | null>(null);
  const [sessionLastGrades, setSessionLastGrades] = useState<
    Record<string, SrsGrade>
  >({});
  const [reinsertedCount, setReinsertedCount] = useState(0);
  const reinsertedIdsRef = useRef<Set<string>>(new Set());
  const learnedInSessionRef = useRef<Set<string>>(new Set());
  const [, setLearnStepVersion] = useState(0);
  const [sessionShelvedWords, setSessionShelvedWords] = useState<string[]>([]);
  const [speakingLearn, setSpeakingLearn] = useState(false);
  const [srsVersion, setSrsVersion] = useState(0);
  const effectiveTotal = vocabTotal > 0 ? vocabTotal : (allMeanings?.length ?? meanings.length);
  const learnedCount = Object.keys(srsStore).length;
  const shelfDenom = Math.max(effectiveTotal, learnedCount);
  const shelfProgressPct =
    shelfDenom > 0
      ? Math.max(0, Math.min(100, Math.round((learnedCount / shelfDenom) * 100)))
      : 0;
  const leechCount = countLeechFromStore(srsStore);
  const remainingDailyNew = getRemainingDailyNewLimit();
  const { dueCount, newQueueCount } = useMemo(() => {
    if (allMeanings === null) {
      return {
        dueCount: countDueFromStore(),
        newQueueCount: Math.min(
          Math.max(0, effectiveTotal - learnedCount),
          remainingDailyNew
        ),
      };
    }
    const latestStore = getSrsStore();
    const queue = buildReviewQueue(allMeanings, Date.now());
    let due = 0;
    let fresh = 0;
    for (const m of queue) {
      if (latestStore[m.id]) due += 1;
      else fresh += 1;
    }
    return { dueCount: due, newQueueCount: fresh };
  }, [
    allMeanings,
    effectiveTotal,
    learnedCount,
    remainingDailyNew,
    srsStore,
    dailyNewLimit,
    srsVersion,
  ]);

  const handleChangeDailyNewLimit = (limit: DailyNewLimitOption) => {
    const next = setDailyNewLimit(limit);
    setDailyNewLimitState(next);
  };

  const handleSpeakLeech = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    playStandardTts(clean, {
      onStart: () => setSpeakingLeech(true),
      onEnd: () => setSpeakingLeech(false),
    }).catch(() => setSpeakingLeech(false));
  };

  const startReview = async () => {
    setStartingReview(true);
    try {
      const all = await fetchAllMeanings();
      setAllMeanings(all);
      const queue = buildReviewQueue(all, Date.now());
      reinsertedIdsRef.current = new Set();
      learnedInSessionRef.current = new Set();
      setSessionShelvedWords([]);
      setReinsertedCount(0);
      setSessionLastGrades({});
      setGradeHint(null);
      setReviewCardSide("front");
      setReviewQueue(queue);
      setReviewIdx(0);
      setReviewDone(0);
      setReviewAgain(0);
      setSuggestedGrade(null);
      setReviewFinished(queue.length === 0);
      setView("review");
    } catch {
      toast.error("复习词表加载失败，请重试");
    } finally {
      setStartingReview(false);
    }
  };

  const startRush = async () => {
    setStartingRush(true);
    try {
      const all = await fetchAllMeanings();
      setAllMeanings(all);
      const queue = buildReviewQueue(all, Date.now())
        .filter(isRushPlayable)
        .slice(0, 20);
      if (queue.length === 0) {
        toast.error("暂时没有能用来极速挑战的词");
        return;
      }
      setRushQueue(queue);
      setView("rush");
    } catch {
      toast.error("词表加载失败，请重试");
    } finally {
      setStartingRush(false);
    }
  };

  const exitRush = () => {
    setView("browse");
    setSrsVersion((v) => v + 1);
  };

  const currentReview = reviewQueue[reviewIdx];
  const currentEntry = currentReview ? srsStore[currentReview.id] : undefined;
  const showLearnCard = Boolean(
    !reviewFinished &&
      currentReview &&
      !currentEntry &&
      !learnedInSessionRef.current.has(currentReview.id)
  );
  const isCurrentLeech = isLeechEntry(currentEntry);
  const leechWord = (currentReview?.word || "").trim();
  const leechLookup = currentReview?.lookups?.find(
    (l) => typeof l?.context === "string" && l.context.trim().length > 0
  );
  const leechExample = leechLookup?.context?.trim() || "";
  const leechExampleZh = leechLookup?.contextTranslation?.trim() || "";
  const hasLeechHint = Boolean(leechWord || leechExample);
  const currentBrowseMeaning = meanings[currentIndex];
  const currentBrowseEntry = currentBrowseMeaning
    ? srsStore[currentBrowseMeaning.id]
    : undefined;
  const isCurrentBrowseLeech = isLeechEntry(currentBrowseEntry);
  const currentBrowseShelvedDays = getShelvedDaysLeft(currentBrowseEntry);
  const shelvedEntries = useMemo(
    () => Object.values(srsStore).filter((e) => isShelvedEntry(e)),
    [srsStore]
  );

  useEffect(() => {
    setReviewCardSide("front");
  }, [reviewIdx, view, currentReview?.id]);

  const handleLearnDone = () => {
    if (!currentReview) return;
    learnedInSessionRef.current.add(currentReview.id);
    setGradeHint(null);
    setSuggestedGrade(null);
    setReviewCardSide("front");
    setReviewQueue((prev) => {
      if (reviewIdx < 0 || reviewIdx >= prev.length) return prev;
      const item = prev[reviewIdx];
      return [...prev.slice(0, reviewIdx), ...prev.slice(reviewIdx + 1), item];
    });
    setLearnStepVersion((v) => v + 1);
  };

  const handleGrade = (grade: SrsGrade) => {
    if (!currentReview || reviewCardSide !== "back") return;
    const lookupSource =
      (currentReview as any)?.lookups?.[0]?.sourceType ||
      (currentReview as any)?.lookups?.[0]?.source_type ||
      undefined;
    const entry = gradeMeaning(
      { ...currentReview, source: lookupSource },
      grade
    );
    if (isShelvedEntry(entry)) {
      setSessionShelvedWords((prev) =>
        prev.includes(currentReview.word) ? prev : [...prev, currentReview.word]
      );
    }
    setGradeHint(`已安排：${formatInterval(entry.intervalDays)}后再复习`);
    setSessionLastGrades((prev) => ({ ...prev, [currentReview.id]: grade }));
    setReviewDone((d) => d + 1);
    if (grade === "again") setReviewAgain((a) => a + 1);
    const shouldReinsert =
      grade === "again" && !reinsertedIdsRef.current.has(currentReview.id);
    const nextQueueLength = reviewQueue.length + (shouldReinsert ? 1 : 0);
    if (shouldReinsert) {
      reinsertedIdsRef.current.add(currentReview.id);
      setReinsertedCount((c) => c + 1);
      setReviewQueue((prev) => [...prev, currentReview]);
    }
    setSuggestedGrade(null);
    setSrsVersion((v) => v + 1);
    if (reviewIdx + 1 >= nextQueueLength) {
      setReviewFinished(true);
    } else {
      setReviewIdx(reviewIdx + 1);
    }
  };

  const finalAgainMeanings = useMemo(() => {
    const seen = new Set<string>();
    const list: MeaningType[] = [];
    for (const m of reviewQueue) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      if (sessionLastGrades[m.id] === "again") {
        list.push(m);
      }
    }
    return list;
  }, [reviewQueue, sessionLastGrades]);

  const handleRetryAgainWords = () => {
    if (finalAgainMeanings.length === 0) return;
    const retryQueue = [...finalAgainMeanings];
    reinsertedIdsRef.current = new Set();
    learnedInSessionRef.current = new Set();
    setSessionShelvedWords([]);
    setReinsertedCount(0);
    setSessionLastGrades({});
    setGradeHint(null);
    setReviewCardSide("front");
    setReviewQueue(retryQueue);
    setReviewIdx(0);
    setReviewDone(0);
    setReviewAgain(0);
    setSuggestedGrade(null);
    setReviewFinished(false);
    setView("review");
  };

  const tomorrowDueCount = useMemo(
    () => countTomorrowDueFromStore(getSrsStore()),
    [srsStore, reviewFinished, reviewDone]
  );

  useEffect(() => {
    if (!webApi) return;
    let mounted = true;
    fetchMeanings(1);
    fetchAllMeanings()
      .then((all) => {
        if (mounted) setAllMeanings(all);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [webApi]);

  const handleCreateWord = async () => {
    const trimmedWord = wordInput.trim();
    if (!trimmedWord) {
      toast.warning("请输入想要添加的英文单词");
      return;
    }

    setCreating(true);
    try {
      const res = await webApi.lookup({
        word: trimmedWord,
        context: contextInput.trim(),
        sourceType: "manual",
      });

      if (res && res.meaning) {
        setMeanings((prev) => [res.meaning, ...prev]);
        setAllMeanings((prev) => (prev ? [res.meaning, ...prev] : prev));
        setCurrentIndex(0);
        setWordInput("");
        setContextInput("");
        setDialogOpen(false);
        toast.success(`生词 "${trimmedWord}" 已成功收录！`);
      } else {
        toast.error("生词卡片生成失败，请重试");
      }
    } catch (err: any) {
      toast.error(err.message || "创建失败，请检查网络");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteCurrentWord = async () => {
    const current = meanings[currentIndex];
    if (!current) return;

    if (!confirm(`确定要将单词 "${current.word}" 从生词本中移除吗？`)) {
      return;
    }

    try {
      await webApi.deleteMeaning(current.id);
      removeSrsEntry(current.id);
      toast.success(`已将 "${current.word}" 移出生词本`);
      const nextList = meanings.filter((_, idx) => idx !== currentIndex);
      setMeanings(nextList);
      setAllMeanings((prev) =>
        prev ? prev.filter((m) => m.id !== current.id) : prev
      );
      if (currentIndex >= nextList.length) {
        setCurrentIndex(Math.max(0, nextList.length - 1));
      }
    } catch {
      removeSrsEntry(current.id);
      const nextList = meanings.filter((_, idx) => idx !== currentIndex);
      setMeanings(nextList);
      setAllMeanings((prev) =>
        prev ? prev.filter((m) => m.id !== current.id) : prev
      );
      if (currentIndex >= nextList.length) {
        setCurrentIndex(Math.max(0, nextList.length - 1));
      }
      toast.info(`已移除 "${current.word}"`);
    }
  };

  useHotkeys(
    [currentHotkeys.PlayPreviousSegment, currentHotkeys.PlayNextSegment],
    (keyboardEvent, hotkeyEvent) => {
      if (mainTab !== "cards") return;
      keyboardEvent.preventDefault();
      switch (hotkeyEvent.keys.join("")) {
        case currentHotkeys.PlayPreviousSegment.toLowerCase():
          document.getElementById("vocabulary-previous-button")?.click();
          break;
        case currentHotkeys.PlayNextSegment.toLowerCase():
          document.getElementById("vocabulary-next-button")?.click();
          break;
      }
    },
    { enabled },
    [mainTab]
  );

  return (
    <div className="h-[calc(100dvh-7.5rem)] min-[1280px]:h-[100dvh] flex flex-col bg-warm-paper dark:bg-slate-950">
      {/* 顶部标题栏与模式切换 */}
      <div className="border-b border-sand-border bg-white dark:bg-slate-900 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center space-x-3">
          <BookOpenIcon className="size-5 text-amber-500" />
          <h1 className="text-lg font-black text-slate-900 dark:text-slate-100">生词本</h1>
          
          {/* 主模式切换 Tab */}
          <div className="flex items-center rounded-2xl bg-warm-paper p-0.5 border border-sand-border text-xs font-bold">
            <button
              onClick={() => setMainTab("aggregate")}
              className={`px-3 py-1 rounded-lg transition-all ${
                mainTab === "aggregate"
                  ? "bg-sun-orange text-white font-bold shadow-none"
                  : "text-warm-muted hover:text-ink"
              }`}
            >
              按来源查看（{mergedAllItems.length}）
            </button>
            <button
              onClick={() => setMainTab("cards")}
              className={`px-3 py-1 rounded-lg transition-all ${
                mainTab === "cards"
                  ? "bg-sun-orange text-white font-bold shadow-none"
                  : "text-warm-muted hover:text-ink"
              }`}
            >
              翻卡复习（{dueCount + newQueueCount}）
            </button>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {/* 添加生词 Dialog */}
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5 shadow-none rounded-2xl font-bold bg-sun-orange hover:bg-sun-orange-hover text-white border-none">
                <PlusIcon className="size-4" />
                <span>添加生词</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md rounded-[20px] bg-white border border-sand-border">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <SparklesIcon className="size-5 text-amber-500" />
                  <span>添加新词到生词本</span>
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    英文单词 <span className="text-destructive">*</span>
                  </label>
                  <Input
                    placeholder="输入单词，例如: butterfly / explore"
                    value={wordInput}
                    onChange={(e) => setWordInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === "Enter" && !creating) handleCreateWord();
                    }}
                    autoFocus
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    语境例句 <span className="text-xs text-muted-foreground">(选填)</span>
                  </label>
                  <Input
                    placeholder="例如: A colorful butterfly is flying in the garden."
                    value={contextInput}
                    onChange={(e) => setContextInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === "Enter" && !creating) handleCreateWord();
                    }}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={creating}>
                    取消
                  </Button>
                  <Button onClick={handleCreateWord} disabled={creating || !wordInput.trim()} className="gap-2">
                    {creating && <LoaderIcon className="size-4 animate-spin" />}
                    <span>{creating ? "生成卡片中..." : "创建并收录"}</span>
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {mainTab === "cards" && meanings.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              title="将此词移出生词本"
              onClick={handleDeleteCurrentWord}
            >
              <Trash2Icon className="size-4 mr-1" />
              <span>移除</span>
            </Button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 模式 A：生词本展示层聚合（对话课生词 SRS + 听力收藏词，并列展示，只读聚合） */}
      {/* ========================================================================= */}
      {mainTab === "aggregate" ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 max-w-5xl mx-auto w-full space-y-5">
          {/* 聚合页复习横幅入口 */}
          {dueCount + newQueueCount > 0 && (
            <div
              data-testid="vocab-review-banner"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-sand-border bg-warm-paper dark:bg-slate-900 px-4 py-3 shadow-none"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-ink dark:text-slate-100 tabular-nums">
                <PlayIcon className="size-4 text-sun-orange shrink-0" />
                <span>{`今日待复习 ${dueCount} · 新词 ${newQueueCount}`}</span>
              </div>
              <Button
                size="sm"
                data-testid="vocab-review-banner-btn"
                disabled={startingReview}
                onClick={() => {
                  setMainTab("cards");
                  startReview();
                }}
                className="gap-1.5 rounded-2xl bg-sun-orange hover:bg-sun-orange-hover text-white font-bold shadow-none border-none"
              >
                {startingReview ? (
                  <LoaderIcon className="size-4 animate-spin" />
                ) : (
                  <PlayIcon className="size-4" />
                )}
                <span>开始复习</span>
              </Button>
            </div>
          )}

          {/* 筛选与汇总栏 */}
          <div className="space-y-3 p-4 rounded-[14px] bg-white dark:bg-slate-900 border border-sand-border dark:border-slate-800 shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-warm-muted dark:text-slate-300">
                  来源筛选:
                </span>
                <button
                  onClick={() => setSourceFilter("all")}
                  className={`px-3.5 py-2 rounded-2xl text-[13px] font-bold transition-all shadow-none ${
                    sourceFilter === "all"
                      ? "bg-sun-orange text-white"
                      : "bg-warm-paper text-ink border border-sand-border hover:bg-white"
                  }`}
                >
                  全部 ({mergedAllItems.length})
                </button>
                <button
                  onClick={() => setSourceFilter("dialogue")}
                  className={`px-3.5 py-2 rounded-2xl text-[13px] font-bold transition-all shadow-none ${
                    sourceFilter === "dialogue"
                      ? "bg-sun-orange text-white"
                      : "bg-warm-paper text-ink border border-sand-border hover:bg-white"
                  }`}
                >
                  对话课生词 ({dialogueOnlyItems.length})
                </button>
                <button
                  onClick={() => setSourceFilter("companion")}
                  data-testid="vocab-filter-companion"
                  className={`px-3.5 py-2 rounded-2xl text-[13px] font-bold transition-all shadow-none ${
                    sourceFilter === "companion"
                      ? "bg-sun-orange text-white"
                      : "bg-warm-paper text-ink border border-sand-border hover:bg-white"
                  }`}
                >
                  课后生词 ({companionItems.length})
                </button>
                <button
                  onClick={() => setSourceFilter("listening")}
                  className={`px-3.5 py-2 rounded-2xl text-[13px] font-bold transition-all shadow-none ${
                    sourceFilter === "listening"
                      ? "bg-sun-orange text-white"
                      : "bg-warm-paper text-ink border border-sand-border hover:bg-white"
                  }`}
                >
                  听力收藏词 ({listeningOnlyItems.length})
                </button>
                <button
                  onClick={() => setSourceFilter("oxford")}
                  className={`px-3.5 py-2 rounded-2xl text-[13px] font-bold transition-all shadow-none ${
                    sourceFilter === "oxford"
                      ? "bg-sun-orange text-white"
                      : "bg-warm-paper text-ink border border-sand-border hover:bg-white"
                  }`}
                >
                  牛津阅读 ({oxfordItems.length})
                </button>
                <button
                  onClick={() => setSourceFilter("vocab")}
                  className={`px-3.5 py-2 rounded-2xl text-[13px] font-bold transition-all shadow-none ${
                    sourceFilter === "vocab"
                      ? "bg-sun-orange text-white"
                      : "bg-warm-paper text-ink border border-sand-border hover:bg-white"
                  }`}
                >
                  生词本 ({vocabOnlyItems.length})
                </button>
              </div>

              <button
                type="button"
                data-testid="agg-add-all-flash"
                disabled={addingAllFlash}
                onClick={handleAddAllFlash}
                className="px-3.5 py-2 rounded-2xl text-[13px] font-bold bg-sun-orange text-white hover:bg-sun-orange-hover transition-colors disabled:opacity-50 shadow-none"
              >
                {addingAllFlash ? "加入中…" : "全部加入翻卡复习"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-sand-border/60 dark:border-slate-800">
              <div className="relative flex-1 min-w-[180px]">
                <label htmlFor="agg-search-input" className="sr-only">
                  搜索单词
                </label>
                <SearchIcon className="size-3.5 text-warm-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="agg-search-input"
                  data-testid="agg-search"
                  type="search"
                  value={aggSearch}
                  onChange={(e) => setAggSearch(e.target.value)}
                  placeholder="搜索英文单词..."
                  className="h-9 pl-8 text-xs rounded-2xl bg-warm-paper dark:bg-slate-800 border-sand-border"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="agg-sort-select"
                  className="text-xs font-bold text-warm-muted dark:text-slate-300 shrink-0"
                >
                  排序:
                </label>
                <select
                  id="agg-sort-select"
                  data-testid="agg-sort"
                  aria-label="排序方式"
                  value={aggSort}
                  onChange={(e) =>
                    setAggSort(e.target.value as "due" | "az" | "leech")
                  }
                  className="h-9 rounded-2xl border border-sand-border bg-warm-paper dark:bg-slate-800 px-2.5 text-xs font-bold text-ink dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sun-orange"
                >
                  <option value="due">到期优先</option>
                  <option value="az">字母 A–Z</option>
                  <option value="leech">难词优先</option>
                </select>
              </div>
            </div>
          </div>

          {/* 聚合词表列表 */}
          {mergedAllItems.length === 0 ? (
            <div className="rounded-[14px] border border-sand-border bg-card-muted dark:bg-slate-900/70 p-12 text-center space-y-3 shadow-none">
              <div className="size-14 rounded-full bg-white dark:bg-slate-800 text-sun-orange border border-sand-border flex items-center justify-center mx-auto">
                <BookOpenIcon className="size-7" />
              </div>
              <h3 className="text-base font-bold text-ink dark:text-slate-100">
                生词本还是空的
              </h3>
              <p className="text-xs text-warm-muted max-w-md mx-auto leading-relaxed">
                在经典听读、绘本或对话课里点击单词收藏，生词会自动收进这里；也可以点上方「添加生词」手动加入。
              </p>
              <div className="pt-2">
                <Button
                  size="sm"
                  data-testid="vocab-empty-goto-listening"
                  onClick={() => navigate("/listening")}
                  className="rounded-2xl bg-sun-orange hover:bg-sun-orange-hover text-white font-bold shadow-none border-none"
                >
                  去经典听读
                </Button>
              </div>
            </div>
          ) : aggregatedList.length === 0 ? (
            <div className="rounded-[14px] border border-sand-border bg-card-muted dark:bg-slate-900/70 p-10 text-center space-y-2.5 shadow-none">
              <h3 className="text-sm font-bold text-ink dark:text-slate-100">
                没有找到匹配的生词
              </h3>
              <p className="text-xs text-warm-muted">
                试试换个关键词，或切换来源筛选。
              </p>
              {aggSearch.trim() && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAggSearch("")}
                  className="rounded-2xl text-xs font-bold"
                >
                  清空搜索
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              {aggregatedList.map((item) => {
                const gloss =
                  (item.meaningId && meaningGlossMaps.byId.get(item.meaningId)) ||
                  meaningGlossMaps.byWord.get(item.word.trim().toLowerCase()) ||
                  "";
                const itemSources = item.sources || [item.source];
                const isSplitOpen = Boolean(expandedSplitIds[item.id]);
                const syllables = isSplitOpen
                  ? splitWordIntoSyllables(item.word)
                  : [];
                return (
                  <div
                    key={item.id}
                    onClick={() => navigate(item.route)}
                    className="group relative flex flex-col justify-between p-4 rounded-[14px] border border-sand-border dark:border-slate-800 bg-white dark:bg-slate-900 card-hover-lift hover:border-sun-orange transition-colors cursor-pointer shadow-none"
                  >
                    <div>
                      {/* 顶部标签行：来源标签 + 级别标签 */}
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex flex-wrap items-center gap-1">
                          {itemSources.map((src, idx) => {
                            const label =
                              (item.sourceLabels && item.sourceLabels[idx]) ||
                              (src === "dialogue"
                                ? "对话课"
                                : src === "companion"
                                  ? "课后生词"
                                  : "听力");
                            const badgeCls =
                              src === "dialogue"
                                ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950 dark:text-sky-300"
                                : src === "companion"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300"
                                  : "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300";
                            return (
                              <Fragment key={src}>
                                {idx > 0 && (
                                  <span className="text-[11px] font-black text-warm-muted">
                                    {" · "}
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-black border ${badgeCls}`}
                                >
                                  {label}
                                </span>
                              </Fragment>
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.isLeech && (
                            <span className="inline-flex items-center px-1.5 py-1 rounded-lg text-[11px] font-black border bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300">
                              难词
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-black border ${
                              item.levelLabel === "未分级"
                                ? "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400"
                                : "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950 dark:text-purple-300"
                            }`}
                          >
                            {item.levelLabel}
                          </span>
                        </div>
                      </div>

                      {/* 单词大标题 + 发音按钮 */}
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-lg font-black text-slate-900 dark:text-slate-100 group-hover:text-amber-600 transition-colors truncate">
                          {item.word}
                        </h4>
                        <button
                          type="button"
                          data-testid={`agg-speak-${item.word}`}
                          aria-label={`朗读 ${item.word}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            playStandardTts(item.word).catch(() => {});
                          }}
                          className="shrink-0 inline-flex items-center justify-center size-7 rounded-2xl border border-sand-border bg-warm-paper text-ink hover:bg-sun-orange hover:text-white hover:border-sun-orange transition-colors"
                        >
                          <Volume2Icon className="size-3.5" />
                        </button>
                      </div>

                      {/* 中文释义行 */}
                      {gloss && (
                        <p className="text-xs text-ink/80 dark:text-slate-300 truncate mt-1">
                          {gloss}
                        </p>
                      )}

                      {/* 出处课名/章名 */}
                      <p className="text-xs text-muted-foreground truncate mt-1">
                        来自：{item.originTitle}
                      </p>

                      {/* 难词干预区：拆音跟读 + 纠错舱入口 */}
                      {item.isLeech && (
                        <div
                          className="mt-2.5 space-y-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`agg-split-${item.word}`}
                              aria-expanded={isSplitOpen}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedSplitIds((prev) => ({
                                  ...prev,
                                  [item.id]: !prev[item.id],
                                }));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[11px] font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 transition-colors"
                            >
                              <LayersIcon className="size-3" />
                              <span>拆音跟读</span>
                              {isSplitOpen ? (
                                <ChevronUpIcon className="size-3" />
                              ) : (
                                <ChevronDownIcon className="size-3" />
                              )}
                            </button>
                            <Link
                              data-testid={`agg-cabin-${item.word}`}
                              to={`/pronunciation_assessments/new?text=${encodeURIComponent(
                                item.word
                              )}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200 transition-colors"
                            >
                              <MicIcon className="size-3" />
                              <span>去纠错舱练这个词</span>
                            </Link>
                          </div>

                          {isSplitOpen && (
                            <div
                              data-testid={`agg-split-panel-${item.word}`}
                              className="rounded-2xl border border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30 p-2 flex flex-wrap items-center gap-1.5"
                            >
                              {syllables.map((chunk, idx) => (
                                <Fragment key={`${chunk}-${idx}`}>
                                  {idx > 0 && (
                                    <span className="text-[11px] font-bold text-amber-700">
                                      -
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      playStandardTts(chunk, {
                                        rate: "-15%",
                                      }).catch(() => {
                                        playStandardTts(item.word).catch(
                                          () => {}
                                        );
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-xs font-mono font-bold text-slate-900 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                                  >
                                    <span>{chunk}</span>
                                    <Volume2Icon className="size-3 text-amber-700" />
                                  </button>
                                </Fragment>
                              ))}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  playStandardTts(item.word).catch(() => {});
                                }}
                                className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sun-orange text-white text-[11px] font-bold hover:bg-sun-orange-hover"
                              >
                                <Volume2Icon className="size-3" />
                                <span>整词</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 加入翻卡复习（半自动） */}
                    <div className="mt-3" onClick={(e) => e.stopPropagation()}>
                      {isInFlashcards(item) ? (
                        <button
                          type="button"
                          disabled
                          data-testid={`agg-flash-added-${item.word}`}
                          className="w-full px-3 py-1.5 rounded-2xl text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 cursor-default"
                        >
                          ✓ 已在翻卡复习
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(addingFlashIds[item.id])}
                          data-testid={`agg-flash-add-${item.word}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddOneFlash(item);
                          }}
                          className="w-full px-3 py-1.5 rounded-2xl text-xs font-bold border border-sun-orange bg-white text-sun-orange hover:bg-sun-orange hover:text-white dark:bg-slate-900 transition-colors disabled:opacity-50"
                        >
                          {addingFlashIds[item.id] ? "加入中…" : "＋ 加入翻卡复习"}
                        </button>
                      )}
                    </div>

                    {/* 底部跳转提示 */}
                    <div className="mt-3 pt-2.5 border-t border-amber-100/80 dark:border-slate-800 flex items-center justify-between text-[11px] font-black text-amber-700 dark:text-amber-400">
                      {item.shelvedDaysLeft ? (
                        <span
                          data-testid={`agg-shelved-${item.word}`}
                          className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {`休息中 · ${item.shelvedDaysLeft} 天后回来`}
                        </span>
                      ) : (
                        <span>{item.extra || "原课精学"}</span>
                      )}
                      <span className="inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                        <span>跳转</span>
                        <ExternalLinkIcon className="size-3" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ========================================================================= */
        /* 模式 B：原有翻卡背词、SRS 阶段复习与极速挑战 */
        /* ========================================================================= */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* U2c 继续复习货架 */}
          {meanings.length > 0 && view === "browse" && (
            <div className="border-b border-sand-border bg-warm-paper dark:bg-slate-900 px-4 sm:px-6 py-2.5 sm:py-3 shrink-0">
              <div className="mx-auto flex w-full max-w-screen-md flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-black text-amber-950 dark:text-amber-200">继续复习</span>
                  <span
                    data-testid="vocab-shelf-summary"
                    className="text-xs font-bold text-amber-900/75 dark:text-amber-400 tabular-nums"
                  >
                    {`今日待复习 ${dueCount} · 新词 ${newQueueCount} · 已学 ${learnedCount} 词`}
                  </span>
                  <span
                    data-testid="vocab-leech-count"
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      leechCount > 0
                        ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                        : "border-sand-border bg-white/70 text-warm-muted dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {leechCount > 0 && <AlertTriangleIcon className="size-3" />}
                    <span>难词 {leechCount}</span>
                  </span>
                  {shelvedEntries.length > 0 && (
                    <span
                      data-testid="vocab-shelved-pill"
                      className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {shelvedEntries.length === 1
                        ? `${shelvedEntries[0].word} · 休息中 · ${getShelvedDaysLeft(
                            shelvedEntries[0]
                          )} 天后回来`
                        : `${shelvedEntries.length} 词休息中 · ${Math.min(
                            ...shelvedEntries.map((e) => getShelvedDaysLeft(e))
                          )} 天后回来`}
                    </span>
                  )}
                  <div className="h-2 w-24 overflow-hidden rounded-full bg-amber-200/70 dark:bg-slate-800">
                    <div
                      className="h-full bg-emerald-400 transition-all"
                      style={{
                        width: `${shelfProgressPct}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex items-center gap-1.5"
                    role="group"
                    aria-label="每日新词上限"
                    data-testid="daily-new-limit-control"
                  >
                    <span className="text-[11px] font-bold text-amber-900/75 dark:text-amber-300">
                      每日新词
                    </span>
                    <div className="inline-flex items-center rounded-2xl border border-sand-border bg-white/80 p-0.5 dark:bg-slate-800">
                      {DAILY_NEW_LIMIT_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          aria-pressed={dailyNewLimit === opt}
                          data-testid={`daily-new-limit-${opt}`}
                          onClick={() => handleChangeDailyNewLimit(opt)}
                          className={`rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums transition-colors ${
                            dailyNewLimit === opt
                              ? "bg-sun-orange text-white"
                              : "text-warm-muted hover:text-ink dark:text-slate-300"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={startReview}
                    disabled={startingReview}
                    className="gap-1.5 rounded-2xl bg-sun-orange font-bold text-white shadow-none hover:bg-sun-orange-hover border-none"
                  >
                    {startingReview ? (
                      <LoaderIcon className="size-4 animate-spin" />
                    ) : (
                      <PlayIcon className="size-4" />
                    )}
                    <span>
                      开始复习
                      {dueCount + newQueueCount > 0 ? (
                        <>（<span className="tabular-nums">{dueCount + newQueueCount}</span>）</>
                      ) : null}
                    </span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={startRush}
                    disabled={
                      startingRush ||
                      dueCount + Math.max(0, effectiveTotal - learnedCount) < 5
                    }
                    className="gap-1.5 rounded-2xl border border-sun-orange bg-transparent font-bold text-sun-orange hover:bg-sun-orange/10 hover:text-sun-orange shadow-none"
                  >
                    {startingRush ? (
                      <LoaderIcon className="size-4 animate-spin" />
                    ) : (
                      <ZapIcon className="size-4" />
                    )}
                    <span>极速模式</span>
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 max-w-screen-md w-full mx-auto p-3 sm:p-4 flex flex-col overflow-y-auto">
            {view === "rush" ? (
              <VocabRush queue={rushQueue} onExit={exitRush} />
            ) : view === "review" ? (
              <div className="mx-auto flex w-full max-w-2xl flex-1 min-h-0 flex-col gap-2.5 sm:gap-4 py-1 sm:py-2">
                <div className="flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black">
                      间隔复习 ·{" "}
                      {reviewFinished
                        ? reviewQueue.length
                        : Math.min(reviewIdx + 1, reviewQueue.length)}{" "}
                      / {reviewQueue.length}
                    </span>
                    {!reviewFinished && isCurrentLeech && (
                      <Badge
                        data-testid="review-leech-badge"
                        variant="outline"
                        className="border-rose-300 bg-rose-50 text-rose-700 font-black gap-1 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                      >
                        <AlertTriangleIcon className="size-3" />
                        <span>难词</span>
                      </Badge>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSuggestedGrade(null);
                      setGradeHint(null);
                      setView("browse");
                    }}
                    className="gap-1 text-muted-foreground"
                  >
                    <XIcon className="size-4" />
                    <span>退出复习</span>
                  </Button>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted shrink-0">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{
                      width: `${
                        reviewQueue.length > 0
                          ? Math.round((reviewDone / reviewQueue.length) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>

                {reviewFinished ? (
                  <div className="my-auto rounded-[20px] border border-sand-border bg-white p-6 sm:p-10 text-center shadow-none">
                    <div className="mb-3 flex justify-center text-sun-orange">
                      <AwardIcon className="size-10" />
                    </div>
                    <h2 className="mb-2 text-xl font-bold">
                      {reviewQueue.length === 0
                        ? "现在没有要复习的词"
                        : "本次复习完成！"}
                    </h2>
                    <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
                      {reviewQueue.length === 0
                        ? "新词和到期词会按计划出现在这里。"
                        : finalAgainMeanings.length > 0
                          ? `本次共复习 ${reviewDone} 个词，其中 ${finalAgainMeanings.length} 个选了「忘了」，可在下方点「重练这些词」马上巩固。`
                          : reinsertedCount > 0
                            ? `本次共复习 ${reviewDone} 个词，其中 ${reinsertedCount} 个选了「忘了」已在本轮重练。按时复习，记得更牢。`
                            : `本次共复习 ${reviewDone} 个词。按时复习，记得更牢。`}
                    </p>
                    <div className="mb-5 flex justify-center">
                      <span
                        data-testid="review-tomorrow-forecast"
                        className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50/80 px-3.5 py-1.5 text-xs font-bold text-amber-900 tabular-nums dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                      >
                        明日到期 {tomorrowDueCount} 词
                      </span>
                    </div>
                    {sessionShelvedWords.length > 0 && (
                      <div
                        data-testid="review-shelved-notices"
                        className="mb-4 space-y-1 text-xs font-bold text-slate-600 dark:text-slate-300"
                      >
                        {sessionShelvedWords.map((w) => (
                          <p key={w}>{`${w} 先休息 7 天，之后再回来练`}</p>
                        ))}
                      </div>
                    )}
                    {finalAgainMeanings.length > 0 && (
                      <div
                        data-testid="review-again-list"
                        className="mb-5 rounded-xl border border-rose-200 bg-rose-50/60 p-4 text-left dark:border-rose-900 dark:bg-rose-950/30"
                      >
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-rose-800 dark:text-rose-200">
                            本轮待巩固（{finalAgainMeanings.length} 词）
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            data-testid="review-again-retry"
                            onClick={handleRetryAgainWords}
                            className="h-8 rounded-2xl bg-sun-orange hover:bg-sun-orange-hover text-white font-bold shadow-none border-none"
                          >
                            重练这些词
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {finalAgainMeanings.map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex items-center rounded-full border border-rose-200 bg-white px-2.5 py-1 text-xs font-bold text-rose-900 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-200"
                            >
                              {m.word}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    <Button onClick={() => setView("browse")}>返回生词本</Button>
                  </div>
                ) : currentReview && showLearnCard ? (
                  <div
                    data-testid="learn-card"
                    className="flex-1 min-h-0 flex flex-col justify-between rounded-xl border border-sand-border bg-white dark:bg-slate-900 p-5 sm:p-8 shadow-xl"
                  >
                    <div className="space-y-4 overflow-y-auto">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant="outline"
                          className="border-amber-300 bg-amber-50 text-amber-800 font-bold dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                        >
                          新词先学
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid="learn-speak-btn"
                          onClick={() => {
                            playStandardTts(currentReview.word, {
                              onStart: () => setSpeakingLearn(true),
                              onEnd: () => setSpeakingLearn(false),
                            }).catch(() => setSpeakingLearn(false));
                          }}
                          className="gap-1.5 rounded-2xl border-sand-border bg-warm-paper text-xs font-bold"
                        >
                          <Volume2Icon
                            className={`size-4 ${speakingLearn ? "animate-pulse" : ""}`}
                          />
                          <span>发音</span>
                        </Button>
                      </div>

                      <div className="text-center space-y-2 pt-2">
                        <h2 className="text-3xl sm:text-4xl font-black font-serif text-slate-900 dark:text-slate-100">
                          {currentReview.word}
                        </h2>
                        {currentReview.pronunciation && (
                          <p className="text-sm font-mono text-muted-foreground">
                            /{currentReview.pronunciation.replaceAll("/", "")}/
                          </p>
                        )}
                      </div>

                      {pickMeaningGloss(currentReview) && (
                        <div className="rounded-md border border-sand-border bg-warm-paper/60 dark:bg-slate-800/60 px-4 py-3 text-center">
                          <p className="text-base font-bold text-ink dark:text-slate-100">
                            {pickMeaningGloss(currentReview)}
                          </p>
                        </div>
                      )}

                      {currentReview.lookups?.[0]?.context?.trim() && (
                        <div className="rounded-md border border-sand-border/80 bg-white dark:bg-slate-950/40 px-4 py-3 space-y-1">
                          <div className="text-[11px] font-bold text-warm-muted">
                            语境例句
                          </div>
                          <p className="font-serif text-sm sm:text-base text-slate-800 dark:text-slate-200">
                            {currentReview.lookups[0].context.trim()}
                          </p>
                          {currentReview.lookups[0].contextTranslation?.trim() && (
                            <p className="text-xs text-muted-foreground">
                              {currentReview.lookups[0].contextTranslation.trim()}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-4 shrink-0 flex justify-center">
                      <Button
                        type="button"
                        data-testid="learn-done-btn"
                        onClick={handleLearnDone}
                        className="w-full sm:w-auto px-8 rounded-md bg-sun-orange hover:bg-sun-orange-hover text-white font-bold shadow-none border-none"
                      >
                        记住了，开始练习
                      </Button>
                    </div>
                  </div>
                ) : currentReview ? (
                  <>
                    <div
                      className={`flex-1 min-h-[160px] sm:flex-none flex flex-col overflow-hidden rounded-xl border bg-background p-4 sm:p-6 shadow-xl ${
                        isCurrentLeech && hasLeechHint ? "sm:h-[44vh]" : "sm:h-[52vh]"
                      }`}
                    >
                      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                        <MeaningMemorizingCard
                          key={`${currentReview.id}-${reviewIdx}`}
                          meaning={currentReview}
                          onSideChange={setReviewCardSide}
                        />
                      </div>
                      <VocabReviewSpeak
                        key={`speak-${currentReview.id}-${reviewIdx}`}
                        meaningId={currentReview.id}
                        word={currentReview.word}
                        onSuggestionChange={setSuggestedGrade}
                      />
                    </div>
                    {isCurrentLeech && hasLeechHint && (
                      <div
                        data-testid="leech-hint-panel"
                        className="shrink-0 rounded-md border border-rose-200 bg-rose-50/80 px-4 py-2 text-xs dark:border-rose-900 dark:bg-rose-950/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-bold text-rose-800 dark:text-rose-200">
                            <AlertTriangleIcon className="size-3.5 shrink-0" />
                            <span>难词额外提示（已忘 {currentEntry?.lapses ?? 0} 次）</span>
                            {currentReview.pronunciation && (
                              <span className="font-mono font-normal opacity-80">
                                /{currentReview.pronunciation.replaceAll("/", "")}/
                              </span>
                            )}
                          </div>
                          {leechWord && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              data-testid="leech-pronounce-btn"
                              onClick={() => handleSpeakLeech(leechWord)}
                              className="h-7 gap-1 rounded-2xl border-rose-300 bg-white px-2.5 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-200"
                            >
                              <Volume2Icon
                                className={`size-3.5 ${speakingLeech ? "animate-pulse" : ""}`}
                              />
                              <span>发音</span>
                            </Button>
                          )}
                        </div>
                        {leechExample && (
                          <div
                            data-testid="leech-example-box"
                            className="mt-1.5 border-t border-rose-200/70 pt-1.5 text-slate-700 dark:border-rose-900/60 dark:text-slate-200"
                          >
                            <p className="font-serif text-sm leading-snug">
                              例句：{leechExample}
                            </p>
                            {leechExampleZh && (
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {leechExampleZh}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="shrink-0 space-y-1 text-center">
                      {gradeHint && (
                        <p
                          data-testid="srs-grade-hint"
                          className="text-xs font-bold text-emerald-700 dark:text-emerald-300"
                        >
                          {gradeHint}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {reviewCardSide === "front"
                          ? "请先点击「背面」查看释义后再评分"
                          : "按记忆程度选择：忘了 / 模糊 / 记得 / 太简单"}
                      </p>
                    </div>
                    {isCurrentLeech && reviewCardSide === "back" && leechWord && (
                      <div className="shrink-0 flex justify-center">
                        <Link
                          data-testid="review-cabin-link"
                          to={`/pronunciation_assessments/new?text=${encodeURIComponent(
                            leechWord
                          )}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200 transition-colors"
                        >
                          <MicIcon className="size-3.5" />
                          <span>去纠错舱练这个词</span>
                        </Link>
                      </div>
                    )}
                    <div className="shrink-0 grid grid-cols-4 gap-2">
                      {(
                        [
                          {
                            g: "again" as SrsGrade,
                            label: "忘了",
                            cls: "border-rose-300 bg-rose-100 text-rose-900 hover:bg-rose-200",
                            suggestCls:
                              "ring-2 ring-rose-500 ring-offset-2 border-rose-500 bg-rose-200/90 shadow-sm",
                          },
                          {
                            g: "hard" as SrsGrade,
                            label: "模糊",
                            cls: "border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200",
                            suggestCls:
                              "ring-2 ring-amber-500 ring-offset-2 border-amber-500 bg-amber-200/90 shadow-sm",
                          },
                          {
                            g: "good" as SrsGrade,
                            label: "记得",
                            cls: "border-emerald-300 bg-emerald-100 text-emerald-900 hover:bg-emerald-200",
                            suggestCls:
                              "ring-2 ring-emerald-500 ring-offset-2 border-emerald-500 bg-emerald-200/90 shadow-sm",
                          },
                          {
                            g: "easy" as SrsGrade,
                            label: "太简单",
                            cls: "border-sky-300 bg-sky-100 text-sky-900 hover:bg-sky-200",
                            suggestCls:
                              "ring-2 ring-sky-500 ring-offset-2 border-sky-500 bg-sky-200/90 shadow-sm",
                          },
                        ]
                      ).map((b) => {
                        const isSuggested = suggestedGrade === b.g;
                        const disabled = reviewCardSide !== "back";
                        return (
                          <button
                            key={b.g}
                            type="button"
                            disabled={disabled}
                            data-testid={`srs-grade-${b.g}`}
                            data-suggested={isSuggested ? "true" : "false"}
                            onClick={() => handleGrade(b.g)}
                            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-2 py-2.5 sm:py-3 transition-all disabled:opacity-40 disabled:grayscale disabled:cursor-not-allowed ${
                              b.cls
                            } ${isSuggested ? b.suggestCls : ""}`}
                          >
                            {isSuggested && (
                              <span
                                data-testid="srs-grade-suggestion-badge"
                                className="rounded-full bg-white/95 px-1.5 py-0.5 text-[10px] font-black leading-none text-slate-900 shadow-2xs"
                              >
                                建议
                              </span>
                            )}
                            <span className="text-sm font-black">{b.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : null}
              </div>
            ) : meanings.length === 0 ? (
              <div className="bg-card-muted dark:bg-slate-900/70 border border-sand-border rounded-[14px] p-10 text-center shadow-none max-w-lg mx-auto my-auto">
                <div className="size-14 rounded-full bg-white dark:bg-slate-800 text-sun-orange border border-sand-border flex items-center justify-center mx-auto mb-4">
                  <BookOpenIcon className="size-7" />
                </div>
                <h2 className="text-2xl font-bold font-serif mb-2">生词本还是空的</h2>
                <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
                  在经典听读、绘本或对话课里点击单词收藏，生词会自动收进这里；也可以点上方「添加生词」手动加入。
                </p>
                <Button
                  size="sm"
                  data-testid="vocab-empty-goto-dialogues"
                  onClick={() => navigate("/dialogues")}
                  className="rounded-2xl bg-sun-orange hover:bg-sun-orange-hover text-white font-bold shadow-none border-none"
                >
                  去对话课
                </Button>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex items-stretch justify-between gap-3 sm:gap-6">
                <Button
                  variant="secondary"
                  size="icon"
                  className="rounded-full shadow-md shrink-0 size-11 self-center"
                  id="vocabulary-previous-button"
                  disabled={currentIndex <= 0}
                  onClick={() => {
                    if (currentIndex > 0) setCurrentIndex(currentIndex - 1);
                  }}
                >
                  <ChevronLeftIcon className="size-6" />
                </Button>

                <div className="bg-background flex-1 min-w-0 h-full max-h-[600px] my-auto border p-4 sm:p-6 rounded-xl shadow-xl flex flex-col overflow-hidden relative">
                  {(isCurrentBrowseLeech || currentBrowseShelvedDays > 0) && (
                    <div className="mb-2 flex justify-end gap-1.5 shrink-0">
                      {currentBrowseShelvedDays > 0 && (
                        <Badge
                          variant="outline"
                          data-testid="browse-shelved-badge"
                          className="border-slate-300 bg-slate-100 text-slate-700 font-bold dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {`休息中 · ${currentBrowseShelvedDays} 天后回来`}
                        </Badge>
                      )}
                      {isCurrentBrowseLeech && (
                        <Badge
                          variant="outline"
                          className="border-rose-300 bg-rose-50 text-rose-700 font-black gap-1 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                        >
                          <AlertTriangleIcon className="size-3" />
                          <span>难词</span>
                        </Badge>
                      )}
                    </div>
                  )}
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <MeaningMemorizingCard meaning={meanings[currentIndex]} />
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="icon"
                  className="rounded-full shadow-md shrink-0 size-11 self-center"
                  id="vocabulary-next-button"
                  disabled={currentIndex >= meanings.length - 1 && !nextPage}
                  onClick={() => {
                    if (currentIndex < meanings.length - 1) {
                      setCurrentIndex(currentIndex + 1);
                    }
                    if (currentIndex === meanings.length - 2 && nextPage) {
                      fetchMeanings(nextPage);
                    }
                  }}
                >
                  <ChevronRightIcon className="size-6" />
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
