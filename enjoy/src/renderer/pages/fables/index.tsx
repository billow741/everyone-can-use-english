// 阳光桥少儿英语 · 伊索寓言版块页 (/fables)
// 依据工单 G · IA 翻转：伊索寓言每天一则、四级之外
// 依据工单 D-04d：全量 143 则接线（A1 73 / A2 70），仿 VOA 档位结构，点则进通用播放器

import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeftIcon,
  ScrollIcon,
  ChevronRightIcon,
  ClockIcon,
  CheckCircle2Icon,
  Loader2Icon,
  PlayIcon,
} from "lucide-react";
import { Button } from "@renderer/components/ui";
import { DailyFableCard, getDailyFableIndex } from "@renderer/components/levels/daily-fable-card";
import { loadCatalog, isChapterFinished } from "@renderer/lib/listening-sync";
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
  const [selectedTier, setSelectedTier] = useState<string>("all");
  const [chapters, setChapters] = useState<CatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const tiersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadCatalog().then((cat) => {
      if (cat) {
        const fablesBook = cat.books.find((b) => b.book === "fables");
        if (fablesBook) {
          setChapters(fablesBook.chapters);
        }
      }
      setLoading(false);
    });
  }, []);

  const displayedTiers = FABLE_TIERS.filter(
    (t) => selectedTier === "all" || t.id === selectedTier
  );

  const todayFableId = useMemo(() => {
    if (chapters.length === 0) return null;
    const idx = getDailyFableIndex(new Date());
    return chapters[idx]?.chapter ?? null;
  }, [chapters]);

  useCardStagger(tiersRef, "div[data-testid^='fables-tier-']", [loading, displayedTiers.length]);

  return (
    <div
      data-testid="fables-index-page"
      className="min-h-full max-w-5xl mx-auto px-4 py-3 sm:py-6 sm:px-6 lg:px-8 space-y-3.5 sm:space-y-6 pb-20"
    >
      {/* 顶部导航（去除重复 pill） */}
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

      {/* 顶部 Hero 提示（移动端收紧，让首屏露出至少 1 则列表） */}
      <div className="relative overflow-hidden rounded-[20px] bg-surface border border-hairline text-ink p-3.5 sm:p-6 shadow-none">
        <div className="relative z-10 space-y-1 max-w-2xl">
          <h1 className="text-lg sm:text-3xl font-black tracking-tight text-ink">
            伊索寓言 · 143 则
          </h1>
          <p className="text-ink-muted text-xs sm:text-sm leading-relaxed font-medium">
            分级双语伊索寓言 · 每天一则独立短篇，随时可听可读。
          </p>
        </div>
      </div>

      {/* 每日一则常驻卡与展示位 */}
      <div>
        <DailyFableCard />
      </div>

      {/* 两档切换 Pills（横向单行不换行） */}
      <div
        role="group"
        aria-label="档位筛选"
        className="flex items-center gap-2 overflow-x-auto scrollbar-none p-2 sm:p-2.5 rounded-2xl bg-surface dark:bg-slate-900 border border-hairline"
      >
        <button
          type="button"
          aria-pressed={selectedTier === "all"}
          onClick={() => setSelectedTier("all")}
          className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all shrink-0 whitespace-nowrap cursor-pointer ${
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
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black transition-all shrink-0 whitespace-nowrap cursor-pointer ${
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

      {/* 两档分组陈列 */}
      {loading ? (
        <div className="flex items-center justify-center h-48 gap-3">
          <Loader2Icon className="size-6 animate-spin text-primary" />
          <span className="text-muted-foreground text-sm font-medium">加载课程中…</span>
        </div>
      ) : (
        <div ref={tiersRef} className="space-y-5 sm:space-y-6">
          {displayedTiers.map((tier) => {
            const tierChapters = chapters.filter((c) => c.level === tier.id);
            const tierDoneCount = tierChapters.filter((c) =>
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
                    已听完 {tierDoneCount}/{tierChapters.length} 则
                  </span>
                </div>

                {/* 档位卡 */}
                <div className="rounded-[14px] border border-hairline dark:border-slate-800 bg-surface dark:bg-slate-900 p-3.5 sm:p-5 space-y-3 sm:space-y-4">
                  <div className="flex items-center sm:items-start gap-3 sm:gap-4">
                    <div className="size-9 sm:size-11 rounded-xl bg-canvas dark:bg-slate-800 border border-hairline text-primary flex items-center justify-center shrink-0">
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
                    {tierChapters.map((ch) => {
                      const done = isChapterFinished("fables", ch.chapter);
                      const isToday = ch.chapter === todayFableId;
                      return (
                        <Link
                          key={ch.chapter}
                          to={`/listening/fables/${ch.chapter}`}
                          className="flex items-center gap-3 px-3.5 py-3 rounded-xl border border-hairline dark:border-slate-800 bg-canvas/40 dark:bg-slate-900/60 hover:bg-primary/5 hover:border-primary/40 dark:hover:bg-slate-800/60 transition-colors group card-hover-lift"
                        >
                          {/* 听完状态：未听完播放三角，已听完青色对勾 */}
                          {done ? (
                            <span
                              className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0"
                              title="已听完"
                              aria-label="已听完"
                            >
                              <CheckCircle2Icon className="size-4" aria-hidden="true" />
                            </span>
                          ) : (
                            <span
                              className="size-7 rounded-lg bg-surface-muted text-primary flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-white transition-colors"
                              title="去听"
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
                            <div className="flex items-center gap-2 text-xs text-ink-muted mt-0.5 font-medium tabular-nums">
                              <ClockIcon className="size-3" aria-hidden="true" />
                              <span>{formatDuration(ch.duration)}</span>
                              <span>·</span>
                              <span>{ch.sentence_count} 句</span>
                            </div>
                          </div>

                          <ChevronRightIcon className="size-4 text-ink-muted/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" aria-hidden="true" />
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
