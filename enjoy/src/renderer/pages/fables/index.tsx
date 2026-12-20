// 阳光桥少儿英语 · 伊索寓言版块页 (/fables)
// 依据工单 G · IA 翻转：伊索寓言每天一则、四级之外
// 依据工单 D-04d + B 单闭环：全量 143 则接线（A1 73 / A2 70），搜索与只看未听完筛选、续听卡、三态进度、总进度条

import React, { useState, useEffect, useId, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ScrollIcon,
  ChevronRightIcon,
  ClockIcon,
  CheckCircle2Icon,
  Loader2Icon,
  MicIcon,
  PawPrintIcon,
  PlayIcon,
  SearchIcon,
  TagIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@renderer/components/ui";
import { DailyFableCard, getDailyFableIndex } from "@renderer/components/levels/daily-fable-card";
import {
  loadCatalog,
  isChapterFinished,
  fetchListeningProgressFromCloud,
  getFavSentencesLocal,
  getFavWordsLocal,
} from "@renderer/lib/listening-sync";
import { getRecentListeningForBook } from "@renderer/lib/desktop-data";
import {
  FABLES_SHADOW_UPDATED_EVENT,
  FABLES_THEMES,
  fetchCloudFablesShadowedMap,
  getFableCoverUrl,
  getLocalFablesShadowedMap,
  getTopFableAnimals,
  loadFablesTags,
  readFablesLastVisit,
  readFablesVisitedSet,
  type FablesLastVisitRecord,
  type FablesTagsMap,
} from "@renderer/lib/fables-progress";
import { LEVEL_DOT_CLASS } from "@renderer/pages/listening/shelf-section";
import type { CatalogEntry } from "@renderer/pages/listening/types";
import { useCardStagger } from "@renderer/lib/motion";

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

type FableProgressStatus = "done" | "in_progress" | "unstarted";

const HalfProgressIcon: React.FC<{ className?: string }> = ({ className = "size-4" }) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
    <path d="M8 1.75A6.25 6.25 0 0 0 8 14.25V1.75Z" fill="currentColor" />
  </svg>
);

const FableCoverThumb: React.FC<{
  chapter: string;
  title: string;
  level: string;
}> = ({ chapter, title, level }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [chapter]);

  if (failed) {
    return (
      <div
        data-testid={`fables-cover-${chapter}`}
        data-fallback="true"
        className="size-12 sm:size-14 rounded-md bg-gradient-to-br from-[#0F7B7A] to-[#0A5E5D] text-white p-1.5 flex flex-col items-center justify-center shrink-0 shadow-2xs"
        aria-label={title}
      >
        <span className="inline-flex items-center gap-1 text-[10px] font-black leading-none">
          <span
            className={`size-1.5 rounded-full shrink-0 ${LEVEL_DOT_CLASS[level] || "bg-[#4A90D9]"}`}
            aria-hidden="true"
          />
          <span>{level.toUpperCase()}</span>
        </span>
        <span className="mt-1 text-[9px] font-semibold text-white/85 leading-none">
          伊索
        </span>
      </div>
    );
  }

  return (
    <img
      src={getFableCoverUrl(chapter)}
      alt={title}
      loading="lazy"
      onError={() => setFailed(true)}
      data-testid={`fables-cover-${chapter}`}
      className="size-12 sm:size-14 rounded-md object-cover bg-surface-muted border border-hairline shrink-0"
    />
  );
};

interface FableTier {
  id: "a1" | "a2";
  code: string;
  name: string;
  subtitle: string;
  desc: string;
  badge: string;
  badgeBg: string;
}

const FABLE_TIERS: FableTier[] = [
  {
    id: "a1",
    code: "Level A1",
    name: "A1 基础寓言",
    subtitle: "经典短篇 · 基础句型 · 生动寓意",
    desc: "篇幅简短、句式清晰的基础寓言（73 则）。",
    badge: "A1 基础",
    badgeBg: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200",
  },
  {
    id: "a2",
    code: "Level A2",
    name: "A2 进阶寓言",
    subtitle: "情节丰富 · 复合语汇 · 哲理深长",
    desc: "含多角色对话与较长情节的进阶寓言（70 则）。",
    badge: "A2 进阶",
    badgeBg: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950 dark:text-sky-200",
  },
];

export default function FablesIndex() {
  const navigate = useNavigate();
  const searchInputId = useId();
  const [selectedTier, setSelectedTier] = useState<string>("all");
  const [selectedTheme, setSelectedTheme] = useState<string>("all");
  const [selectedAnimal, setSelectedAnimal] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [onlyUnfinished, setOnlyUnfinished] = useState<boolean>(false);
  const [chapters, setChapters] = useState<CatalogEntry[]>([]);
  const [tagsMap, setTagsMap] = useState<FablesTagsMap>({});
  const [loading, setLoading] = useState(true);
  const [lastVisit, setLastVisit] = useState<FablesLastVisitRecord | null>(() => readFablesLastVisit());
  const [visitedSet, setVisitedSet] = useState<Set<string>>(() => readFablesVisitedSet());
  const [shadowedMap, setShadowedMap] = useState<Record<string, Set<string>>>(() =>
    getLocalFablesShadowedMap()
  );
  const [syncTick, setSyncTick] = useState(0);
  const tiersRef = useRef<HTMLDivElement>(null);

  const recentListening = useMemo(() => getRecentListeningForBook("fables"), [chapters.length, syncTick]);

  const favMap = useMemo(() => {
    const sents = getFavSentencesLocal()?.fables || {};
    const words = getFavWordsLocal()?.fables || {};
    const set = new Set<string>();
    for (const [ch, list] of Object.entries(sents)) {
      if (Array.isArray(list) && list.length > 0) set.add(ch);
    }
    for (const [ch, list] of Object.entries(words)) {
      if (Array.isArray(list) && list.length > 0) set.add(ch);
    }
    return set;
  }, [chapters.length, syncTick]);

  useEffect(() => {
    let mounted = true;

    loadCatalog().then((cat) => {
      if (!mounted) return;
      if (cat) {
        const fablesBook = cat.books.find((b) => b.book === "fables");
        if (fablesBook?.chapters) {
          setChapters(fablesBook.chapters);
        } else {
          const fallback = (cat.chapters || []).filter((c) => c.book === "fables");
          setChapters(fallback);
        }
      }
      setLastVisit(readFablesLastVisit());
      setVisitedSet(readFablesVisitedSet());
      setShadowedMap(getLocalFablesShadowedMap());
      setLoading(false);
    });

    loadFablesTags().then((tags) => {
      if (mounted) {
        setTagsMap(tags);
      }
    });

    fetchListeningProgressFromCloud()
      .then(() => {
        if (mounted) setSyncTick((n) => n + 1);
      })
      .catch(() => {});

    fetchCloudFablesShadowedMap().then((cloudMap) => {
      if (!mounted || Object.keys(cloudMap).length === 0) return;
      setShadowedMap((prev) => {
        const merged: Record<string, Set<string>> = { ...prev };
        for (const [ch, setVal] of Object.entries(cloudMap)) {
          const existing = new Set(merged[ch] ?? []);
          setVal.forEach((s) => existing.add(s));
          merged[ch] = existing;
        }
        return merged;
      });
    });

    const onShadowUpdated = () => {
      if (mounted) {
        setShadowedMap(getLocalFablesShadowedMap());
      }
    };
    window.addEventListener(FABLES_SHADOW_UPDATED_EVENT, onShadowUpdated);

    return () => {
      mounted = false;
      window.removeEventListener(FABLES_SHADOW_UPDATED_EVENT, onShadowUpdated);
    };
  }, []);

  const totalCount = chapters.length || 143;
  const totalDoneCount = useMemo(
    () => chapters.filter((c) => isChapterFinished("fables", c.chapter)).length,
    [chapters, syncTick]
  );
  const totalProgressPct =
    totalCount > 0 ? Math.min(100, Math.round((totalDoneCount / totalCount) * 100)) : 0;

  // 续听卡信息（用 catalog 最新条目补全中英文标题与级别）
  const continueEntry = useMemo(() => {
    if (!lastVisit?.chapter) return null;
    const matched = chapters.find((c) => c.chapter === lastVisit.chapter);
    return {
      chapter: lastVisit.chapter,
      title_en: matched?.title_en || lastVisit.title_en || lastVisit.chapter,
      title_zh: matched?.title_zh || lastVisit.title_zh || "",
      level: (matched?.level || lastVisit.level || "a1").toLowerCase(),
      done: isChapterFinished("fables", lastVisit.chapter),
    };
  }, [lastVisit, chapters, syncTick]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasTags = useMemo(() => Object.keys(tagsMap).length > 0, [tagsMap]);
  const topAnimals = useMemo(() => getTopFableAnimals(tagsMap, 10), [tagsMap]);

  const displayedTierGroups = useMemo(() => {
    return FABLE_TIERS.filter((t) => selectedTier === "all" || t.id === selectedTier).map(
      (tier) => {
        const allInTier = chapters.filter((c) => c.level === tier.id);
        const filtered = allInTier.filter((ch) => {
          if (onlyUnfinished && isChapterFinished("fables", ch.chapter)) {
            return false;
          }
          if (hasTags && selectedTheme !== "all") {
            if (tagsMap[ch.chapter]?.theme !== selectedTheme) {
              return false;
            }
          }
          if (hasTags && selectedAnimal !== "all") {
            const animals = tagsMap[ch.chapter]?.animals;
            if (!Array.isArray(animals) || !animals.includes(selectedAnimal)) {
              return false;
            }
          }
          if (normalizedQuery) {
            const en = (ch.title_en || "").toLowerCase();
            const zh = (ch.title_zh || "").toLowerCase();
            if (!en.includes(normalizedQuery) && !zh.includes(normalizedQuery)) {
              return false;
            }
          }
          return true;
        });
        return { tier, allInTier, filtered };
      }
    );
  }, [
    chapters,
    selectedTier,
    selectedTheme,
    selectedAnimal,
    tagsMap,
    hasTags,
    onlyUnfinished,
    normalizedQuery,
    syncTick,
  ]);

  const visibleResultCount = useMemo(
    () => displayedTierGroups.reduce((sum, g) => sum + g.filtered.length, 0),
    [displayedTierGroups]
  );

  const hasActiveFilters =
    selectedTier !== "all" ||
    (hasTags && (selectedTheme !== "all" || selectedAnimal !== "all")) ||
    onlyUnfinished ||
    normalizedQuery.length > 0;

  const handleResetFilters = () => {
    setSelectedTier("all");
    setSelectedTheme("all");
    setSelectedAnimal("all");
    setOnlyUnfinished(false);
    setSearchQuery("");
  };

  const todayFableId = useMemo(() => {
    if (chapters.length === 0) return null;
    const idx = getDailyFableIndex(new Date());
    return chapters[idx]?.chapter ?? null;
  }, [chapters]);

  const getFableProgress = (
    ch: CatalogEntry
  ): { status: FableProgressStatus; shadowCount: number } => {
    const done = isChapterFinished("fables", ch.chapter);
    const shadowCount = shadowedMap[ch.chapter]?.size ?? 0;
    if (done) {
      return { status: "done", shadowCount };
    }
    const isLastVisit = lastVisit?.chapter === ch.chapter;
    const isVisited = visitedSet.has(ch.chapter);
    const isRecent =
      recentListening?.book === "fables" && recentListening?.chapter === ch.chapter;
    const hasFav = favMap.has(ch.chapter);
    if (isLastVisit || isVisited || isRecent || shadowCount > 0 || hasFav) {
      return { status: "in_progress", shadowCount };
    }
    return { status: "unstarted", shadowCount };
  };

  useCardStagger(tiersRef, "div[data-testid^='fables-tier-']", [
    loading,
    displayedTierGroups.length,
    visibleResultCount,
  ]);

  return (
    <div
      data-testid="fables-index-page"
      className="min-h-full max-w-5xl mx-auto px-4 py-3 sm:py-6 sm:px-6 lg:px-8 space-y-3.5 sm:space-y-6 pb-20"
    >
      {/* 顶部导航 */}
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("/")}
          className="flex items-center gap-1.5 font-bold text-ink-muted hover:bg-primary/10 hover:text-ink"
        >
          <ArrowLeftIcon className="size-4" />
          <span>返回主页</span>
        </Button>
      </div>

      {/* 顶部 Hero + 总进度条 */}
      <div className="relative overflow-hidden rounded-[20px] bg-surface border border-hairline text-ink p-3.5 sm:p-6 shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
          <div className="relative z-10 space-y-1 max-w-2xl">
            <h1 className="text-lg sm:text-3xl font-black tracking-tight text-ink">
              伊索寓言 · 143 则
            </h1>
            <p className="text-ink-muted text-xs sm:text-sm leading-relaxed font-medium">
              分级双语伊索寓言 · 盲听精听结合，每则配 3 题理解检验与重点句跟读。
            </p>
          </div>

          <div
            data-testid="fables-progress-bar"
            className="w-full lg:w-72 shrink-0 rounded-xl bg-canvas border border-hairline px-4 py-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="text-ink-muted">总进度</span>
              <span className="text-ink tabular-nums">
                已听完 <span className="text-primary">{totalDoneCount} / {totalCount}</span> 则
              </span>
            </div>
            <div
              className="h-2 rounded-full bg-surface-muted overflow-hidden"
              role="progressbar"
              aria-valuenow={totalProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`伊索寓言总进度：已听完 ${totalDoneCount} / ${totalCount} 则`}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${totalProgressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 续听卡（有 localStorage sunnybridge_fables_last_visit_v1 记录时显示） */}
      {!loading && continueEntry && (
        <Link
          to={`/listening/fables/${continueEntry.chapter}`}
          data-testid="fables-continue-card"
          className="group rounded-[14px] bg-surface border border-hairline hover:border-primary p-3.5 sm:p-4 flex items-center gap-3.5 transition-colors shadow-2xs"
        >
          <div className="size-11 sm:size-12 rounded-md bg-primary text-white flex flex-col items-center justify-center shrink-0">
            <span className="text-xs font-extrabold leading-none">
              {continueEntry.level.toUpperCase()}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold tracking-wide text-primary">
                上次听到
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-muted border border-hairline text-[11px] font-bold text-ink leading-none">
                <span
                  className={`size-1.5 rounded-full shrink-0 ${LEVEL_DOT_CLASS[continueEntry.level] || "bg-primary"}`}
                  aria-hidden="true"
                />
                <span>{continueEntry.level.toUpperCase()}</span>
              </span>
              {continueEntry.done ? (
                <span className="text-[11px] font-bold text-primary">已听完</span>
              ) : (
                <span className="text-[11px] font-bold text-ink-muted">听中</span>
              )}
            </div>

            <h2 className="mt-0.5 text-sm sm:text-base font-extrabold text-ink truncate group-hover:text-primary transition-colors">
              {continueEntry.title_zh
                ? `${continueEntry.title_zh} · ${continueEntry.title_en}`
                : continueEntry.title_en}
            </h2>
          </div>

          <span className="h-10 px-3.5 sm:px-4 rounded-md bg-accent group-hover:bg-accent/90 text-ink text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors">
            <PlayIcon className="size-3.5 fill-ink" aria-hidden="true" />
            <span>继续听</span>
            <ArrowRightIcon className="size-3.5 hidden sm:inline" aria-hidden="true" />
          </span>
        </Link>
      )}

      {/* 每日一则常驻卡（只作推荐，不打卡） */}
      <div>
        <DailyFableCard />
      </div>

      {/* 搜索 + 只看未听完 + 档位切换 Pills */}
      <div className="rounded-xl bg-surface dark:bg-slate-900 border border-hairline p-2.5 sm:p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <label htmlFor={searchInputId} className="sr-only">
              搜索伊索寓言
            </label>
            <SearchIcon
              className="size-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索英文名或中文名…"
              data-testid="fables-search-input"
              className="w-full h-10 pl-9 pr-8 rounded-md bg-canvas border border-hairline text-sm text-ink placeholder:text-ink-muted/70 focus:border-primary focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="清除搜索"
                className="absolute right-2 top-1/2 -translate-y-1/2 size-6 rounded-full flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            aria-pressed={onlyUnfinished}
            onClick={() => setOnlyUnfinished((prev) => !prev)}
            data-testid="fables-only-unfinished"
            className={`h-10 px-3.5 rounded-md text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 border transition-colors shrink-0 cursor-pointer ${
              onlyUnfinished
                ? "bg-primary border-primary text-white shadow-2xs"
                : "bg-surface border-hairline text-ink hover:bg-primary/5"
            }`}
          >
            <CheckCircle2Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>只看未听完</span>
          </button>

          <span
            className="text-xs font-bold text-ink-muted tabular-nums shrink-0 ml-auto sm:ml-0"
            aria-live="polite"
            data-testid="fables-result-count"
          >
            共 {visibleResultCount} 则
          </span>
        </div>

        <div
          role="group"
          aria-label="档位筛选"
          className="flex items-center gap-2 overflow-x-auto scrollbar-none"
        >
          <button
            type="button"
            aria-pressed={selectedTier === "all"}
            onClick={() => setSelectedTier("all")}
            className={`px-3 py-1.5 rounded-md text-xs font-black transition-all shrink-0 whitespace-nowrap cursor-pointer ${
              selectedTier === "all"
                ? "bg-accent text-accent-foreground shadow-xs"
                : "text-ink-muted hover:text-ink hover:bg-primary/10"
            }`}
          >
            全部档位 (2 档)
          </button>
          {FABLE_TIERS.map((t) => (
            <button
              type="button"
              key={t.id}
              aria-pressed={selectedTier === t.id}
              onClick={() => setSelectedTier(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-black transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                selectedTier === t.id
                  ? "bg-accent text-accent-foreground shadow-xs"
                  : "text-ink-muted hover:text-ink hover:bg-primary/10"
              }`}
            >
              <span
                className={`size-2 rounded-full shrink-0 ${LEVEL_DOT_CLASS[t.id] || "bg-primary"}`}
                aria-hidden="true"
              />
              <span>{t.code}</span>
            </button>
          ))}
        </div>

        {hasTags && (
          <div
            role="group"
            aria-label="主题筛选"
            data-testid="fables-theme-filter"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none"
          >
            <span className="text-xs font-bold text-ink-muted mr-0.5 inline-flex items-center gap-1 shrink-0">
              <TagIcon className="size-3.5 text-primary" aria-hidden="true" />
              <span>主题：</span>
            </span>
            <button
              type="button"
              aria-pressed={selectedTheme === "all"}
              onClick={() => setSelectedTheme("all")}
              data-testid="fables-theme-pill-all"
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                selectedTheme === "all"
                  ? "bg-primary text-white shadow-xs"
                  : "text-ink-muted hover:text-ink hover:bg-primary/10"
              }`}
            >
              全部
            </button>
            {FABLES_THEMES.map((theme) => {
              const active = selectedTheme === theme;
              return (
                <button
                  key={theme}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTheme(theme)}
                  data-testid={`fables-theme-pill-${theme}`}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-primary text-white shadow-xs"
                      : "text-ink-muted hover:text-ink hover:bg-primary/10"
                  }`}
                >
                  {theme}
                </button>
              );
            })}
          </div>
        )}

        {hasTags && topAnimals.length > 0 && (
          <div
            role="group"
            aria-label="动物筛选"
            data-testid="fables-animal-filter"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none"
          >
            <span className="text-xs font-bold text-ink-muted mr-0.5 inline-flex items-center gap-1 shrink-0">
              <PawPrintIcon className="size-3.5 text-primary" aria-hidden="true" />
              <span>动物：</span>
            </span>
            <button
              type="button"
              aria-pressed={selectedAnimal === "all"}
              onClick={() => setSelectedAnimal("all")}
              data-testid="fables-animal-pill-all"
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                selectedAnimal === "all"
                  ? "bg-primary text-white shadow-xs"
                  : "text-ink-muted hover:text-ink hover:bg-primary/10"
              }`}
            >
              全部
            </button>
            {topAnimals.map((animal) => {
              const active = selectedAnimal === animal;
              return (
                <button
                  key={animal}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedAnimal(animal)}
                  data-testid={`fables-animal-pill-${animal}`}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-primary text-white shadow-xs"
                      : "text-ink-muted hover:text-ink hover:bg-primary/10"
                  }`}
                >
                  {animal}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 两档分组陈列 / 空态 */}
      {loading ? (
        <div className="flex items-center justify-center h-48 gap-3">
          <Loader2Icon className="size-6 animate-spin text-primary" />
          <span className="text-muted-foreground text-sm font-medium">加载课程中…</span>
        </div>
      ) : visibleResultCount === 0 ? (
        <div
          data-testid="fables-empty-state"
          className="rounded-[14px] border border-hairline bg-surface p-10 text-center space-y-3"
        >
          <ScrollIcon className="size-8 text-primary/60 mx-auto" aria-hidden="true" />
          <p className="text-sm font-bold text-ink">
            {hasActiveFilters ? "没有符合当前筛选条件的寓言" : "暂无伊索寓言数据"}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 rounded-md bg-accent text-ink text-xs font-bold hover:bg-accent/90 transition-colors cursor-pointer"
            >
              重置筛选条件
            </button>
          )}
        </div>
      ) : (
        <div ref={tiersRef} className="space-y-5 sm:space-y-6">
          {displayedTierGroups.map(({ tier, allInTier, filtered }) => {
            if (selectedTier === "all" && filtered.length === 0) {
              return null;
            }
            const tierDoneCount = allInTier.filter((c) =>
              isChapterFinished("fables", c.chapter)
            ).length;

            return (
              <div
                key={tier.id}
                data-testid={`fables-tier-${tier.id}`}
                className="space-y-2.5 sm:space-y-3"
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`size-2.5 rounded-full shrink-0 ${LEVEL_DOT_CLASS[tier.id] || "bg-primary"}`}
                      aria-hidden="true"
                    />
                    <span className="text-sm sm:text-base font-black text-foreground">
                      {tier.name}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-ink-muted bg-canvas dark:bg-slate-800 px-2.5 py-0.5 rounded-full border border-hairline tabular-nums">
                    已听完 {tierDoneCount}/{allInTier.length} 则
                  </span>
                </div>

                {/* 档位卡 */}
                <div className="rounded-[14px] border border-hairline dark:border-slate-800 bg-surface dark:bg-slate-900 p-3.5 sm:p-5 space-y-3 sm:space-y-4">
                  <div className="flex items-center sm:items-start gap-3 sm:gap-4">
                    <div className="size-9 sm:size-11 rounded-md bg-canvas dark:bg-slate-800 border border-hairline text-primary flex items-center justify-center shrink-0">
                      <ScrollIcon className="size-4 sm:size-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-ink dark:text-slate-100">
                        {tier.subtitle}
                      </h3>
                      <p className="text-xs text-ink-muted leading-relaxed max-w-2xl font-medium">
                        {tier.desc}
                      </p>
                    </div>
                  </div>

                  {/* 寓言列表：移动端单列，桌面端双列网格 */}
                  <div
                    data-testid={`fables-tier-grid-${tier.id}`}
                    className="grid grid-cols-1 lg:grid-cols-2 gap-2.5"
                  >
                    {filtered.map((ch) => {
                      const { status, shadowCount } = getFableProgress(ch);
                      const isToday = ch.chapter === todayFableId;
                      const fableTheme = tagsMap[ch.chapter]?.theme;
                      return (
                        <Link
                          key={ch.chapter}
                          to={`/listening/fables/${ch.chapter}`}
                          data-testid={`fables-item-${ch.chapter}`}
                          className={`flex items-center gap-3 px-3.5 py-3 rounded-md border border-hairline dark:border-slate-800 bg-canvas/40 dark:bg-slate-900/60 hover:bg-primary/5 hover:border-primary/40 dark:hover:bg-slate-800/60 transition-colors group card-hover-lift ${
                            status === "done" ? "opacity-85" : ""
                          }`}
                        >
                          {/* 方形封面缩略图（失败回落海洋青排版封面） */}
                          <FableCoverThumb
                            chapter={ch.chapter}
                            title={ch.title_zh ? `${ch.title_zh} · ${ch.title_en}` : ch.title_en}
                            level={(ch.level || tier.id).toLowerCase()}
                          />

                          {/* 三态进度图标：已听完(对勾圆) / 听中(半满圆) / 未听(播放三角) */}
                          {status === "done" ? (
                            <span
                              data-testid={`fables-status-${ch.chapter}`}
                              data-status="done"
                              className="size-7 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0"
                              title="已听完"
                              aria-label="已听完"
                            >
                              <CheckCircle2Icon className="size-4" aria-hidden="true" />
                            </span>
                          ) : status === "in_progress" ? (
                            <span
                              data-testid={`fables-status-${ch.chapter}`}
                              data-status="in_progress"
                              className="size-7 rounded-2xl bg-accent/20 text-primary border border-accent/50 flex items-center justify-center shrink-0"
                              title="听中"
                              aria-label="听中"
                            >
                              <HalfProgressIcon className="size-4" />
                            </span>
                          ) : (
                            <span
                              data-testid={`fables-status-${ch.chapter}`}
                              data-status="unstarted"
                              className="size-7 rounded-2xl bg-surface-muted text-ink-muted flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-white transition-colors"
                              title="未听"
                              aria-label="未听"
                            >
                              <PlayIcon className="size-3.5 fill-current ml-0.5" aria-hidden="true" />
                            </span>
                          )}

                          {/* 章节信息 */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="text-sm font-bold line-clamp-1 text-ink dark:text-slate-100 group-hover:text-primary transition-colors">
                                {ch.title_zh ? `${ch.title_zh} · ${ch.title_en}` : ch.title_en}
                              </p>
                              {isToday && (
                                <span
                                  data-testid={`fable-today-badge-${ch.chapter}`}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-accent/25 text-accent-text border border-accent/50 text-[10px] font-black shrink-0"
                                >
                                  今日
                                </span>
                              )}
                            </div>
                            <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-ink-muted mt-0.5 font-medium tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <ClockIcon className="size-3" aria-hidden="true" />
                                <span>{formatDuration(ch.duration)}</span>
                              </span>
                              <span>·</span>
                              <span>{ch.sentence_count} 句</span>
                              {fableTheme && (
                                <span
                                  data-testid={`fables-theme-tag-${ch.chapter}`}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-muted border border-hairline text-ink-muted text-[10px] font-semibold"
                                >
                                  {fableTheme}
                                </span>
                              )}
                              {shadowCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-surface-muted text-primary text-[10px] font-bold">
                                  <MicIcon className="size-2.5" aria-hidden="true" />
                                  <span>已跟读 {shadowCount}/{ch.sentence_count}</span>
                                </span>
                              )}
                              {status === "unstarted" && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-muted text-ink-muted text-[10px] font-semibold">
                                  未听
                                </span>
                              )}
                              {status === "in_progress" && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-accent/25 text-ink text-[10px] font-bold">
                                  听中
                                </span>
                              )}
                              {status === "done" && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                                  已听完
                                </span>
                              )}
                            </div>
                          </div>

                          <ChevronRightIcon
                            className="size-4 text-ink-muted/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0"
                            aria-hidden="true"
                          />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
