// 阳光桥少儿英语 · 七大资源版块卡陈列组件 (Section Entry Cards)
// 复用于主页 (home.tsx) 与 课程页 (courses/index.tsx)
// 依据工单 G · IA 翻转：资源先行七版块（Roger 2026-11-12 亲批）

import React, { useRef } from "react";
import { Link } from "react-router-dom";
import {
  ORDERED_SECTIONS,
  SECTION_METAS,
  SectionKey,
  useSectionStats,
} from "@renderer/lib/section-registry";
import { useCardStagger } from "@renderer/lib/motion";
import {
  SparklesIcon,
  HeadphonesIcon,
  CompassIcon,
  MessageCircleIcon,
  RadioIcon,
  ScrollIcon,
  BookOpenIcon,
  ChevronRightIcon,
  LayersIcon,
} from "lucide-react";

const ICON_MAP = {
  Sparkles: SparklesIcon,
  Headphones: HeadphonesIcon,
  Compass: CompassIcon,
  MessageCircle: MessageCircleIcon,
  Radio: RadioIcon,
  Scroll: ScrollIcon,
  BookOpen: BookOpenIcon,
};

export interface SectionEntryCardsProps {
  className?: string;
}

export const SectionEntryCards: React.FC<SectionEntryCardsProps> = ({
  className = "",
}) => {
  const stats = useSectionStats();
  const cardsRef = useRef<HTMLDivElement>(null);
  useCardStagger(cardsRef, "a[data-testid^='section-card-']", []);

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-[#0F7B7A]" />
          <h2 className="text-base font-bold text-[#123B3C] dark:text-slate-100">
            学习版块
          </h2>
        </div>
        <span className="text-xs font-semibold text-[#4E6B69]">
          七大核心资源目录
        </span>
      </div>

      <div ref={cardsRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {ORDERED_SECTIONS.map((key) => {
          const meta = SECTION_METAS[key];
          const IconComponent = ICON_MAP[meta.iconName] || BookOpenIcon;
          const stat = stats[key];
          const isPreparing = meta.status === "preparing";

          return (
            <Link
              key={key}
              to={meta.route}
              data-testid={`section-card-${key}`}
              className="group relative flex flex-col justify-between rounded-[14px] border p-4 sm:p-5 transition-all duration-200 bg-white dark:bg-slate-900 shadow-none card-hover-lift border-[#D3E4DE] dark:border-slate-800 hover:border-[#0F7B7A]"
            >
              <div>
                {/* 顶部标签行：两色图标 + 版块名 + 去色统一标签 */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`size-8 rounded-lg border flex items-center justify-center shrink-0 ${
                        key === "phonics"
                          ? "bg-[#F2A93B]/15 border-[#F2A93B]/35 text-[#96690A]"
                          : "bg-[#E7F2EF] border-[#D3E4DE] text-[#0F7B7A]"
                      }`}
                    >
                      <IconComponent className="size-4" />
                    </div>
                    <span className="text-base font-bold text-[#123B3C] dark:text-slate-100 group-hover:text-[#0F7B7A] transition-colors">
                      {meta.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border bg-[#E7F2EF] text-[#0A5E5D] border-[#D3E4DE]">
                      {meta.badge}
                    </span>
                    {isPreparing && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-200/80 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                        {meta.statusLabel || "筹备中"}
                      </span>
                    )}
                  </div>
                </div>

                {/* 版块练什么一句话（目录口径） */}
                <div className="my-2 rounded-[10px] bg-[#F3FAF8] dark:bg-slate-800/60 p-2.5 border border-[#D3E4DE] dark:border-slate-700/60">
                  <p className="text-xs font-semibold text-[#123B3C] dark:text-slate-100 leading-relaxed">
                    {meta.dimension}
                  </p>
                </div>

                {/* 版块内部分级说明 */}
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4E6B69] dark:text-slate-300 mt-2">
                  <LayersIcon className="size-3.5 text-[#0F7B7A] shrink-0" />
                  <span className="truncate">{meta.levelStructure}</span>
                </div>
              </div>

              {/* 底部资源状态与进入按钮 */}
              <div className="mt-3 pt-2.5 border-t border-[#D3E4DE] dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] font-semibold text-[#4E6B69] leading-snug">
                  {stat?.label || meta.summary}
                </span>

                <span className="inline-flex items-center gap-0.5 font-bold text-[#0F7B7A] group-hover:translate-x-1 transition-transform shrink-0">
                  <span>进入目录</span>
                  <ChevronRightIcon className="size-3.5" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};
