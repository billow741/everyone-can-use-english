// 阳光桥少儿英语 · 伊索「每日一则」常驻位组件 (Daily Fable Section)
// 依据工单 C（决策 5）：落 UI 位与轮播壳，对接按日期取则的数据源接口壳
// 无数据时严格显示占位文案「筹备中」，不编造任何伊索内容

import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  BookOpenIcon,
  SparklesIcon,
  CalendarIcon,
  HeadphonesIcon,
  ChevronRightIcon,
  Lightbulb,
  CheckCircle2Icon,
  ClockIcon,
} from "lucide-react";
import { isChapterFinished, loadCatalog, loadChapterData } from "@renderer/lib/listening-sync";
import { LEVEL_DOT_CLASS, formatMmSs } from "@renderer/pages/listening/shelf-section";

export interface DailyFableItem {
  id: string;
  dateKey: string; // 'YYYY-MM-DD'
  titleEn: string;
  titleZh: string;
  level?: string;
  sentenceCount?: number;
  moralZh?: string;
  audioUrl?: string;
  coverUrl?: string;
  duration?: number;
}

export interface DailyFableDataSource {
  getFableByDate: (date: Date) => Promise<DailyFableItem | null>;
}

/**
 * 每日选则（写死，不可改）：当年 1 月 1 日为第 1 天，index = (dayOfYear - 1) % 143
 */
export function getDailyFableIndex(date: Date = new Date()): number {
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  const diffMs =
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() -
    startOfYear.getTime();
  const dayOfYear = Math.floor(diffMs / 86400000) + 1;
  return ((dayOfYear - 1) % 143 + 143) % 143;
}

/**
 * 缺省伊索数据源实现：对接 catalog 与 fable JSON
 * 每日选则以本地日期为准：当年 1 月 1 日为第 1 天，index = (dayOfYear - 1) % 143
 * 无数据时严格返回 null，触发规范的「筹备中」占位态
 */
export const defaultDailyFableDataSource: DailyFableDataSource = {
  getFableByDate: async (date: Date): Promise<DailyFableItem | null> => {
    try {
      const catalog = await loadCatalog();
      if (!catalog || !catalog.books) return null;
      const fablesBook = catalog.books.find((b) => b.book === "fables");
      if (!fablesBook || !fablesBook.chapters || fablesBook.chapters.length === 0) {
        return null;
      }

      const index = getDailyFableIndex(date);
      const targetChapter = fablesBook.chapters[index];
      if (!targetChapter) return null;

      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, "0");
      const d = String(date.getDate()).padStart(2, "0");
      const dateKey = `${y}-${m}-${d}`;

      let moralZh: string | undefined = undefined;
      try {
        const fableJson = await loadChapterData("fables", targetChapter.chapter);
        if (fableJson && (fableJson as any).moral_zh) {
          moralZh = (fableJson as any).moral_zh;
        }
      } catch (_) {}

      return {
        id: targetChapter.chapter,
        dateKey,
        titleEn: targetChapter.title_en,
        titleZh: targetChapter.title_zh,
        level: targetChapter.level,
        sentenceCount: targetChapter.sentence_count,
        moralZh,
        audioUrl: targetChapter.audio_url,
        duration: targetChapter.duration,
      };
    } catch (_) {
      return null;
    }
  },
};

export interface DailyFableCardProps {
  className?: string;
  dataSource?: DailyFableDataSource;
  ctaVariant?: "primary" | "secondary";
  layout?: "default" | "rail";
}

export const DailyFableCard: React.FC<DailyFableCardProps> = ({
  className = "",
  dataSource = defaultDailyFableDataSource,
  ctaVariant = "primary",
  layout = "default",
}) => {
  const isRail = layout === "rail";
  const [fable, setFable] = useState<DailyFableItem | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    dataSource
      .getFableByDate(new Date())
      .then((data) => {
        if (mounted) {
          setFable(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) {
          setFable(null);
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [dataSource]);

  const todayStr = new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(new Date());

  const isDone = fable ? isChapterFinished("fables", fable.id) : false;
  const fableLevel = (fable?.level || "").trim().toLowerCase();

  return (
    <div className={`space-y-2 sm:space-y-3 ${className}`}>
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-[#F2A93B]" />
          <h2 className="text-base font-bold text-[#123B3C] dark:text-slate-100">
            {isRail ? "每日寓言" : "伊索寓言 · 每日一则"}
          </h2>
        </div>
        {!isRail && (
          <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
            <CalendarIcon className="size-3.5 text-accent-text" aria-hidden="true" />
            <span>{todayStr}</span>
          </div>
        )}
      </div>

      <div className="relative overflow-hidden rounded-[14px] border border-[#D3E4DE] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-none">
        {loading ? (
          <div className="flex items-center justify-center py-5 text-xs text-muted-foreground font-bold">
            <span>加载每日寓言中…</span>
          </div>
        ) : fable ? (
          <div className={`flex flex-col ${isRail ? "" : "sm:flex-row sm:items-center"} justify-between gap-3 sm:gap-4`}>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[11px] font-black text-accent-text bg-accent/20 border border-accent/40 px-2 py-0.5 rounded-full">
                  {isRail ? "今日一则" : "今日故事"}
                </span>
                {fableLevel && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-muted border border-hairline text-[11px] font-bold text-ink">
                    <span
                      className={`size-1.5 rounded-full ${LEVEL_DOT_CLASS[fableLevel] || "bg-primary"}`}
                      aria-hidden="true"
                    />
                    <span>{fableLevel.toUpperCase()}</span>
                  </span>
                )}
                {(typeof fable.duration === "number" || typeof fable.sentenceCount === "number") && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted tabular-nums">
                    {typeof fable.duration === "number" && (
                      <span className="inline-flex items-center gap-1">
                        <ClockIcon className="size-3" aria-hidden="true" />
                        <span>{formatMmSs(fable.duration)}</span>
                      </span>
                    )}
                    {typeof fable.duration === "number" && typeof fable.sentenceCount === "number" && (
                      <span>·</span>
                    )}
                    {typeof fable.sentenceCount === "number" && (
                      <span>{fable.sentenceCount} 句</span>
                    )}
                  </span>
                )}
              </div>
              <h3 className="text-sm sm:text-base font-black text-ink dark:text-slate-100 leading-snug">
                {fable.titleZh ? `${fable.titleZh} · ${fable.titleEn}` : fable.titleEn}
              </h3>
              {fable.moralZh && (
                <p className="text-xs text-ink-muted dark:text-slate-300 flex items-start gap-1.5 line-clamp-1 sm:line-clamp-2">
                  <Lightbulb className="size-3.5 shrink-0 mt-0.5 text-primary" aria-hidden="true" />
                  <span>寓意：{fable.moralZh}</span>
                </p>
              )}
            </div>
            <Link
              to={`/listening/fables/${fable.id}`}
              data-testid="daily-fable-cta"
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[12px] text-xs font-bold transition-colors shadow-none shrink-0 ${isRail ? "w-full" : "self-start sm:self-center"} ${
                ctaVariant === "secondary"
                  ? "border border-[#0F7B7A]/35 bg-[#E7F2EF] hover:bg-[#D3E4DE] text-[#0A5E5D]"
                  : "bg-accent hover:bg-accent/90 text-accent-foreground"
              }`}
            >
              {isDone ? (
                <>
                  <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                  <span>已听完 · 再听一遍</span>
                </>
              ) : (
                <>
                  <HeadphonesIcon className="size-3.5" aria-hidden="true" />
                  <span>去听今日寓言</span>
                </>
              )}
              <ChevronRightIcon className="size-3.5" aria-hidden="true" />
            </Link>
            {isRail && (
              <Link
                to="/fables"
                className="text-xs font-bold text-[#0F7B7A] hover:text-[#0A5E5D] self-end"
              >
                全部 143 则 →
              </Link>
            )}
          </div>
        ) : (
          /* 严格执行工单规范：无数据时显示占位文案「筹备中」，不编造任何假内容 */
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-2">
            <div className="flex items-center gap-4 text-center sm:text-left">
              <div className="size-12 rounded-2xl bg-warm-paper dark:bg-slate-800 border border-sand-border text-primary flex items-center justify-center shrink-0 card-img-lift">
                <BookOpenIcon className="size-6" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100">
                    伊索寓言 · 每日一则
                  </h3>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-accent/25 text-accent-text dark:bg-amber-900/60 dark:text-amber-200">
                    筹备中
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-relaxed">
                  分级双语伊索寓言正在整理上线中。
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-black text-accent-text dark:text-amber-400 bg-white/80 dark:bg-slate-800/80 px-3.5 py-1.5 rounded-md border border-accent/40 dark:border-slate-700 shadow-2xs">
              <SparklesIcon className="size-3.5 text-accent" />
              <span>敬请期待</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
