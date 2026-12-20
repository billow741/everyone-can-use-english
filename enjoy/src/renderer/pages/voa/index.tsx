// 阳光桥少儿英语 · VOA听力版块分级页 (/voa)
// 依据工单 G · IA 翻转：VOA 播的是慢速英语学习材料、不是新闻，不叫“听新闻”，保留“VOA 听力”
// 依据工单 D-04b + VOA A+B 合并改造：海洋青令牌、续听卡、搜索/未听完筛选吸顶、中文副标题、闭环跟读信号、三态进度、桌面双列

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  ClockIcon,
  LayersIcon,
  MicIcon,
  PlayIcon,
  RadioIcon,
  SearchIcon,
  TagIcon,
  XIcon,
  ChevronRightIcon,
} from "lucide-react";
import { Button } from "@renderer/components/ui";
import { loadCatalog, isChapterFinished } from "@renderer/lib/listening-sync";
import { getRecentListeningForBook } from "@renderer/lib/desktop-data";
import {
  VOA_THEMES,
  VOA_TIERS,
  VOA_SHADOW_UPDATED_EVENT,
  compareVoaChapters,
  fetchCloudVoaShadowedMap,
  formatVoaTierLabel,
  getLocalVoaShadowedMap,
  getVoaLevelDotClass,
  loadVoaThemes,
  readVoaLastVisit,
  type VoaLastVisitRecord,
  type VoaThemesMap,
} from "@renderer/lib/voa-progress";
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

type LessonProgressStatus = "done" | "in_progress" | "unstarted";

export default function VoaIndex() {
  const navigate = useNavigate();
  const searchInputId = useId();
  const [selectedTier, setSelectedTier] = useState<string>("all");
  const [selectedTheme, setSelectedTheme] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [onlyUnfinished, setOnlyUnfinished] = useState<boolean>(false);
  const [chapters, setChapters] = useState<CatalogEntry[]>([]);
  const [themeMap, setThemeMap] = useState<VoaThemesMap>({});
  const [loading, setLoading] = useState(true);
  const [lastVisit, setLastVisit] = useState<VoaLastVisitRecord | null>(() => readVoaLastVisit());
  const [shadowedMap, setShadowedMap] = useState<Record<string, Set<string>>>(() =>
    getLocalVoaShadowedMap()
  );
  const tiersRef = useRef<HTMLDivElement>(null);

  const recentListening = useMemo(() => getRecentListeningForBook("voa"), [chapters.length]);

  useEffect(() => {
    let mounted = true;
    loadCatalog().then((cat) => {
      if (!mounted) return;
      if (cat) {
        const voaBook = cat.books.find((b) => b.book === "voa");
        if (voaBook?.chapters) {
          setChapters(voaBook.chapters);
        } else {
          const fallback = (cat.chapters || []).filter((c) => c.book === "voa");
          setChapters(fallback);
        }
      }
      setLastVisit(readVoaLastVisit());
      setShadowedMap(getLocalVoaShadowedMap());
      setLoading(false);
    });

    loadVoaThemes().then((themes) => {
      if (mounted) {
        setThemeMap(themes);
      }
    });

    fetchCloudVoaShadowedMap().then((cloudMap) => {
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
        setShadowedMap(getLocalVoaShadowedMap());
      }
    };
    window.addEventListener(VOA_SHADOW_UPDATED_EVENT, onShadowUpdated);

    return () => {
      mounted = false;
      window.removeEventListener(VOA_SHADOW_UPDATED_EVENT, onShadowUpdated);
    };
  }, []);

  // 按档位分组并排序（保证课号稳定）
  const chaptersByTier = useMemo(() => {
    const map: Record<string, CatalogEntry[]> = { l1: [], l2: [], anna: [] };
    for (const ch of chapters) {
      const lv = String(ch.level || "").trim().toLowerCase();
      if (map[lv]) {
        map[lv].push(ch);
      }
    }
    for (const key of Object.keys(map)) {
      map[key].sort(compareVoaChapters);
    }
    return map;
  }, [chapters]);

  // 课内序号映射（如 01..52）
  const lessonIndexMap = useMemo(() => {
    const idxMap: Record<string, number> = {};
    for (const list of Object.values(chaptersByTier)) {
      list.forEach((ch, idx) => {
        idxMap[ch.chapter] = idx + 1;
      });
    }
    return idxMap;
  }, [chaptersByTier]);

  const totalCount = chapters.length || 96;
  const totalDoneCount = useMemo(
    () => chapters.filter((c) => isChapterFinished("voa", c.chapter)).length,
    [chapters]
  );
  const totalProgressPct =
    totalCount > 0 ? Math.min(100, Math.round((totalDoneCount / totalCount) * 100)) : 0;

  // 续听卡信息（用 catalog 最新条目补全中英文标题与档位）
  const continueEntry = useMemo(() => {
    if (!lastVisit?.chapter) return null;
    const matched = chapters.find((c) => c.chapter === lastVisit.chapter);
    return {
      chapter: lastVisit.chapter,
      title_en: matched?.title_en || lastVisit.title_en || lastVisit.chapter,
      title_zh: matched?.title_zh || lastVisit.title_zh || "",
      level: matched?.level || lastVisit.level || "l1",
      sentence_count: matched?.sentence_count ?? 0,
      done: isChapterFinished("voa", lastVisit.chapter),
      shadowCount: shadowedMap[lastVisit.chapter]?.size ?? 0,
    };
  }, [lastVisit, chapters, shadowedMap]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // 过滤后各档课程
  const displayedTiers = useMemo(() => {
    const activeTiers = VOA_TIERS.filter(
      (t) => selectedTier === "all" || t.id === selectedTier
    );
    return activeTiers.map((tier) => {
      const allInTier = chaptersByTier[tier.id] || [];
      const filtered = allInTier.filter((ch) => {
        if (onlyUnfinished && isChapterFinished("voa", ch.chapter)) {
          return false;
        }
        if (selectedTheme !== "all" && themeMap[ch.chapter] !== selectedTheme) {
          return false;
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
    });
  }, [selectedTier, selectedTheme, themeMap, chaptersByTier, onlyUnfinished, normalizedQuery]);

  const visibleResultCount = useMemo(
    () => displayedTiers.reduce((sum, group) => sum + group.filtered.length, 0),
    [displayedTiers]
  );

  const hasActiveFilters =
    selectedTier !== "all" ||
    selectedTheme !== "all" ||
    onlyUnfinished ||
    normalizedQuery.length > 0;

  const handleResetFilters = () => {
    setSelectedTier("all");
    setSelectedTheme("all");
    setOnlyUnfinished(false);
    setSearchQuery("");
  };

  useCardStagger(tiersRef, "div[data-testid^='voa-tier-']", [loading, displayedTiers.length]);

  const getLessonProgress = (ch: CatalogEntry): {
    status: LessonProgressStatus;
    shadowCount: number;
  } => {
    const done = isChapterFinished("voa", ch.chapter);
    const shadowCount = shadowedMap[ch.chapter]?.size ?? 0;
    if (done) {
      return { status: "done", shadowCount };
    }
    const isLastVisit = lastVisit?.chapter === ch.chapter;
    const isRecent =
      recentListening?.book === "voa" && recentListening?.chapter === ch.chapter;
    if (isLastVisit || isRecent || shadowCount > 0) {
      return { status: "in_progress", shadowCount };
    }
    return { status: "unstarted", shadowCount };
  };

  return (
    <div
      data-testid="voa-index-page"
      className="min-h-full max-w-5xl xl:max-w-none mx-auto px-4 py-5 sm:px-6 xl:px-0 xl:py-0 space-y-5 pb-24 xl:pb-10"
    >
      {/* 顶部返回导航（桌面与移动统一，已删除重复徽章） */}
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

      {/* 顶部 Hero + 总进度（去重：只保留标题 + 一句精听跟读定位 + 总进度条） */}
      <section className="relative overflow-hidden rounded-[20px] bg-surface border border-hairline text-ink p-4 sm:p-6">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h1 className="text-xl sm:text-3xl font-black tracking-tight text-ink">
              VOA 慢速听力
            </h1>
            <p className="text-ink-muted text-xs sm:text-sm leading-relaxed font-medium">
              96 课慢速英语 · 逐句精听跟读
            </p>
          </div>

          {/* 顶部总进度卡：已听完 X/96 课 + 进度条 */}
          <div
            data-testid="voa-total-progress"
            className="w-full xl:w-72 shrink-0 rounded-xl bg-canvas border border-hairline px-4 py-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="text-ink-muted">总进度</span>
              <span className="text-ink tabular-nums">
                已听完 <span className="text-primary">{totalDoneCount}/{totalCount}</span> 课
              </span>
            </div>
            <div
              className="h-2 rounded-full bg-surface-muted overflow-hidden"
              role="progressbar"
              aria-valuenow={totalProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`VOA 总进度：已听完 ${totalDoneCount}/${totalCount} 课`}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${totalProgressPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 续听卡（有 localStorage sunnybridge_voa_last_visit_v1 记录时显示） */}
      {!loading && continueEntry && (
        <Link
          to={`/listening/voa/${continueEntry.chapter}`}
          data-testid="voa-continue-card"
          className="group rounded-[14px] bg-surface border border-hairline hover:border-primary p-3.5 sm:p-4 flex items-center gap-3.5 transition-colors shadow-2xs"
        >
          <div className="size-12 sm:size-14 rounded-md bg-primary text-white flex flex-col items-center justify-center shrink-0">
            <span className="text-xs font-extrabold leading-none">
              {formatVoaTierLabel(continueEntry.level)}
            </span>
            <span className="text-[10px] text-white/80 mt-1 tabular-nums">
              #{String(lessonIndexMap[continueEntry.chapter] ?? 1).padStart(2, "0")}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold tracking-wide text-primary">
                上次听到
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-muted border border-hairline text-[11px] font-bold text-ink leading-none">
                <span
                  className={`size-1.5 rounded-full shrink-0 ${getVoaLevelDotClass(continueEntry.level)}`}
                  aria-hidden="true"
                />
                <span>{formatVoaTierLabel(continueEntry.level)}</span>
              </span>
              {continueEntry.done ? (
                <span className="text-[11px] font-bold text-primary">已听完</span>
              ) : (
                <span className="text-[11px] font-bold text-ink-muted">进行中</span>
              )}
            </div>

            <h2 className="mt-0.5 text-sm sm:text-base font-extrabold text-ink truncate group-hover:text-primary transition-colors">
              {continueEntry.title_en}
            </h2>
            {continueEntry.title_zh && (
              <p className="mt-0.5 text-xs text-ink-muted truncate">
                {continueEntry.title_zh}
              </p>
            )}
          </div>

          <span className="h-10 px-3.5 sm:px-4 rounded-md bg-accent group-hover:bg-accent/90 text-ink text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors">
            <PlayIcon className="size-3.5 fill-ink" aria-hidden="true" />
            <span>继续听</span>
            <ArrowRightIcon className="size-3.5 hidden sm:inline" aria-hidden="true" />
          </span>
        </Link>
      )}

      {/* 吸顶筛选区：搜索框 + 只看未听完 + 结果计数 + 三档 pills */}
      <div
        data-testid="voa-filter-bar"
        className="sticky top-14 min-[1280px]:top-0 z-20 rounded-xl bg-surface/95 backdrop-blur-sm border border-hairline p-3 space-y-2.5 shadow-2xs"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <label htmlFor={searchInputId} className="sr-only">
              搜索 VOA 课程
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
              placeholder="搜索英文或中文课名…"
              data-testid="voa-search-input"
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
            data-testid="voa-unfinished-toggle"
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
            data-testid="voa-result-count"
          >
            共 {visibleResultCount} 课
          </span>
        </div>

        {/* 档位筛选 pills + 主题筛选 pills */}
        <div className="flex flex-col xl:flex-row xl:items-center gap-2 xl:gap-4">
          <div
            role="group"
            aria-label="档位筛选"
            className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none shrink-0"
          >
            <span className="text-xs font-bold text-ink-muted mr-0.5 inline-flex items-center gap-1 shrink-0">
              <LayersIcon className="size-3.5 text-primary" aria-hidden="true" />
              <span>档位：</span>
            </span>
            <button
              type="button"
              aria-pressed={selectedTier === "all"}
              onClick={() => setSelectedTier("all")}
              data-testid="voa-tier-pill-all"
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                selectedTier === "all"
                  ? "bg-accent text-ink shadow-xs"
                  : "text-ink-muted hover:text-ink hover:bg-primary/10"
              }`}
            >
              全部档位 (3 档)
            </button>
            {VOA_TIERS.map((t) => {
              const active = selectedTier === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTier(t.id)}
                  data-testid={`voa-tier-pill-${t.id}`}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-accent text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink hover:bg-primary/10"
                  }`}
                >
                  <span
                    className={`size-2 rounded-full shrink-0 ${t.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{t.code}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="主题筛选"
            data-testid="voa-theme-filter"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none flex-1 min-w-0"
          >
            <span className="text-xs font-bold text-ink-muted mr-0.5 inline-flex items-center gap-1 shrink-0">
              <TagIcon className="size-3.5 text-primary" aria-hidden="true" />
              <span>主题：</span>
            </span>
            <button
              type="button"
              aria-pressed={selectedTheme === "all"}
              onClick={() => setSelectedTheme("all")}
              data-testid="voa-theme-pill-all"
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                selectedTheme === "all"
                  ? "bg-primary text-white shadow-xs"
                  : "text-ink-muted hover:text-ink hover:bg-primary/10"
              }`}
            >
              全部主题
            </button>
            {VOA_THEMES.map((theme) => {
              const active = selectedTheme === theme;
              return (
                <button
                  key={theme}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTheme(theme)}
                  data-testid={`voa-theme-pill-${theme}`}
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
        </div>
      </div>

      {/* 三档分组陈列 */}
      {loading ? (
        <div className="space-y-4" aria-label="加载课程中">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="rounded-[14px] border border-hairline bg-surface p-5 space-y-3 animate-pulse"
            >
              <div className="h-5 w-48 rounded bg-surface-muted" />
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                <div className="h-16 rounded-md bg-canvas" />
                <div className="h-16 rounded-md bg-canvas" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleResultCount === 0 ? (
        <div
          data-testid="voa-empty-state"
          className="rounded-[14px] border border-hairline bg-surface p-10 text-center space-y-3"
        >
          <RadioIcon className="size-8 text-primary/60 mx-auto" aria-hidden="true" />
          <p className="text-sm font-bold text-ink">
            {hasActiveFilters ? "没有符合当前筛选条件的课程" : "暂无 VOA 课程数据"}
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
        <div ref={tiersRef} className="space-y-6">
          {displayedTiers.map(({ tier, allInTier, filtered }) => {
            if (selectedTier === "all" && filtered.length === 0) {
              return null;
            }
            const tierDoneCount = allInTier.filter((c) =>
              isChapterFinished("voa", c.chapter)
            ).length;
            const tierPct =
              allInTier.length > 0
                ? Math.min(100, Math.round((tierDoneCount / allInTier.length) * 100))
                : 0;

            return (
              <div
                key={tier.id}
                data-testid={`voa-tier-${tier.id}`}
                className="space-y-3"
              >
                {/* 档位头 */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-ink">
                      {tier.name}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-hairline bg-surface-muted text-ink">
                      <span
                        className={`size-2 rounded-full shrink-0 ${tier.dotClass}`}
                        aria-hidden="true"
                      />
                      <span>{tier.badge}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="hidden sm:block w-20 h-1.5 rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${tierPct}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold text-ink-muted bg-canvas px-2.5 py-0.5 rounded-full border border-hairline tabular-nums">
                      已听完 {tierDoneCount}/{allInTier.length} 课
                    </span>
                  </div>
                </div>

                {/* 档位卡 */}
                <div className="rounded-[14px] border border-hairline bg-surface p-4 sm:p-5 space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="size-10 sm:size-11 rounded-md bg-canvas border border-hairline text-primary flex items-center justify-center shrink-0">
                      <RadioIcon className="size-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <h2 className="text-sm sm:text-base font-black text-ink line-clamp-1">
                        {tier.subtitle}
                      </h2>
                      <p className="text-xs text-ink-muted leading-relaxed font-medium">
                        {tier.desc}
                      </p>
                    </div>
                  </div>

                  {/* 课程列表：移动端单列，桌面端 ≥1280px (xl:) 双列网格 */}
                  {filtered.length === 0 ? (
                    <div className="rounded-md border border-hairline bg-canvas/50 p-6 text-center text-xs font-medium text-ink-muted">
                      这一档没有符合条件的课程
                    </div>
                  ) : (
                    <div
                      data-testid={`voa-tier-grid-${tier.id}`}
                      className="grid grid-cols-1 xl:grid-cols-2 gap-2.5"
                    >
                      {filtered.map((ch) => {
                        const { status, shadowCount } = getLessonProgress(ch);
                        const lessonNum = lessonIndexMap[ch.chapter] ?? 1;

                        return (
                          <Link
                            key={ch.chapter}
                            to={`/listening/voa/${ch.chapter}`}
                            data-testid={`voa-lesson-${ch.chapter}`}
                            className={`flex items-center gap-3 px-3.5 py-3 rounded-md border border-hairline bg-canvas/40 hover:bg-primary/5 hover:border-primary/40 transition-colors group card-hover-lift ${
                              status === "done" ? "opacity-80" : ""
                            }`}
                          >
                            {/* 三态进度标识：已听完 / 进行中 / 未听 */}
                            {status === "done" ? (
                              <span
                                className="size-7 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0"
                                title="已听完"
                                aria-label="已听完"
                              >
                                <CheckCircle2Icon className="size-4" aria-hidden="true" />
                              </span>
                            ) : status === "in_progress" ? (
                              <span
                                className="size-7 rounded-2xl bg-accent/25 text-ink border border-accent/50 flex items-center justify-center shrink-0 text-[11px] font-black tabular-nums"
                                title="进行中"
                                aria-label="进行中"
                              >
                                {String(lessonNum).padStart(2, "0")}
                              </span>
                            ) : (
                              <span
                                className="size-7 rounded-2xl bg-surface-muted text-ink-muted flex items-center justify-center shrink-0 text-[11px] font-bold tabular-nums"
                                title="未听"
                                aria-label="未听"
                              >
                                {String(lessonNum).padStart(2, "0")}
                              </span>
                            )}

                            {/* 章节信息：英文标题 + 中文副标题 + 时长 + 闭环跟读信号 + 三态标签 */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="text-sm font-bold line-clamp-1 text-ink group-hover:text-primary transition-colors">
                                  {ch.title_en}
                                </p>
                              </div>
                              {ch.title_zh && (
                                <p className="text-xs text-ink-muted line-clamp-1 mt-0.5">
                                  {ch.title_zh}
                                </p>
                              )}
                              <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-ink-muted mt-1 font-medium tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <ClockIcon className="size-3" aria-hidden="true" />
                                  <span>{formatDuration(ch.duration)}</span>
                                </span>
                                <span>·</span>
                                <span
                                  data-testid={`voa-shadow-badge-${ch.chapter}`}
                                  className="inline-flex items-center gap-1 text-primary font-semibold"
                                >
                                  <MicIcon className="size-3" aria-hidden="true" />
                                  <span>可跟读 {ch.sentence_count} 句</span>
                                </span>
                                {shadowCount > 0 && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-muted text-ink text-[10px] font-bold">
                                    已跟读 {shadowCount}/{ch.sentence_count}
                                  </span>
                                )}
                                {themeMap[ch.chapter] && (
                                  <span
                                    data-testid={`voa-theme-badge-${ch.chapter}`}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-muted border border-hairline text-ink text-[10px] font-semibold"
                                  >
                                    {themeMap[ch.chapter]}
                                  </span>
                                )}
                                {status === "unstarted" && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-muted text-ink-muted text-[10px] font-semibold">
                                    未听
                                  </span>
                                )}
                                {status === "in_progress" && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                                    进行中
                                  </span>
                                )}
                                {status === "done" && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-muted text-primary text-[10px] font-bold">
                                    已听完
                                  </span>
                                )}
                              </div>
                            </div>

                            <ChevronRightIcon
                              className="size-4 text-ink-muted/60 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0"
                              aria-hidden="true"
                            />
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
