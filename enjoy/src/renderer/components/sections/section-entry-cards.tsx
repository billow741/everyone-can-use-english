// 阳光桥少儿英语 · 八大资源版块卡陈列组件 (Section Entry Cards)
// 复用于主页 (home.tsx) 与 课程页 (courses/index.tsx)
// 依据工单 G · IA 翻转：资源先行七版块（Roger 2026-11-12 亲批）

import React, { useRef } from "react";
import { Link } from "react-router-dom";
import {
  ORDERED_SECTIONS,
  SECTION_GROUPS,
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
  MicIcon,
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
  Mic: MicIcon,
};

export interface SectionEntryCardsProps {
  className?: string;
  grouped?: boolean;
  variant?: "cards" | "tiles";
}

export const SectionEntryCards: React.FC<SectionEntryCardsProps> = ({
  className = "",
  grouped = false,
  variant = "cards",
}) => {
  const stats = useSectionStats();
  const cardsRef = useRef<HTMLDivElement>(null);
  useCardStagger(cardsRef, "a[data-testid^='section-card-']", []);

  if (variant === "tiles") {
    return (
      <div
        ref={cardsRef}
        className={`grid grid-cols-2 md:grid-cols-3 gap-3 ${className}`}
      >
        {ORDERED_SECTIONS.map((key, idx) => {
          const meta = SECTION_METAS[key];
          const IconComponent = ICON_MAP[meta.iconName] || BookOpenIcon;
          const stat = stats[key];
          return (
            <Link
              key={key}
              to={meta.route}
              data-testid={`section-card-${key}`}
              className={`group relative flex flex-col justify-between gap-3 min-h-[104px] rounded-[14px] overflow-hidden p-3.5 bg-gradient-to-br ${meta.visual.gradient} text-white card-hover-lift ${
                idx === 0 || key === "shadowing" ? "col-span-2 md:col-span-1" : ""
              }`}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="flex size-8 items-center justify-center rounded-2xl bg-white/[0.55] border border-white/65 text-[#0F7B7A]">
                  <IconComponent className="size-4" />
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/[0.55] border border-white/65 text-[#33514F]">
                  {meta.badge}
                </span>
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-base font-extrabold drop-shadow-sm">
                  {meta.name}
                  <ChevronRightIcon className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="mt-0.5 block truncate text-[11px] font-bold text-white/90">
                  {stat?.label || meta.summary}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-[#0F7B7A]" />
          <h2 className="text-base font-bold text-[#123B3C] dark:text-slate-100">
            学习资源
          </h2>
        </div>
        <span className="text-xs font-semibold text-[#4E6B69]">
          资源目录 · 按学习链条排布
        </span>
      </div>

      {(() => {
        const renderCard = (key: SectionKey) => {
          const meta = SECTION_METAS[key];
          const IconComponent = ICON_MAP[meta.iconName] || BookOpenIcon;
          const stat = stats[key];
          const isPreparing = meta.status === "preparing";

          return (
            <Link
              key={key}
              to={meta.route}
              data-testid={`section-card-${key}`}
              className="group relative flex flex-col justify-end min-h-[168px] rounded-[14px] overflow-hidden outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10 card-hover-lift"
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${meta.visual.gradient}`} aria-hidden="true">
                {meta.visual.collage ? (
                  <div className="grid grid-cols-4 h-full">
                    {meta.visual.collage.map((src) => (
                      <img key={src} src={src} alt="" loading="lazy" style={{ filter: "brightness(1.05) saturate(1.08)" }} className="w-full h-full object-cover object-top block transition-transform duration-500 group-hover:scale-105" />
                    ))}
                  </div>
                ) : meta.visual.image ? (
                  <img src={meta.visual.image} alt="" loading="lazy" style={{ filter: meta.id === "world" ? "brightness(1.18) saturate(1.1)" : "brightness(1.05) saturate(1.08)" }} className="absolute inset-0 w-full h-full object-cover block transition-transform duration-500 group-hover:scale-105" />
                ) : (
                  <span className="absolute right-1 -top-4 text-[92px] font-black leading-none text-white/30">
                    {meta.visual.glyph || <IconComponent className="size-20" strokeWidth={1} />}
                  </span>
                )}
              </div>
              <div className="absolute inset-0 pointer-events-none" style={{ background: "linear-gradient(to bottom, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 22%)" }} aria-hidden="true" />
              <div className="absolute top-3 left-3 right-3 flex items-start justify-between z-[2]">
                <span className="flex size-8 items-center justify-center rounded-2xl bg-white/[0.55] border border-white/65 text-[#0F7B7A] backdrop-blur-[10px]">
                  <IconComponent className="size-4" />
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border bg-white/[0.55] border-white/65 text-[#33514F] backdrop-blur-[10px]">
                  {meta.badge}
                </span>
              </div>
              <div className="relative z-[2] m-2.5 rounded-md border border-white/70 bg-white/[0.55] backdrop-blur-[14px] p-3.5 text-[#173F3E] transition-colors duration-300 group-hover:bg-white/[0.46]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-extrabold">
                    {meta.name}
                  </span>
                  {isPreparing && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-200/90 text-amber-900">
                      {meta.statusLabel || "筹备中"}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs font-medium text-[#4E6B69] leading-relaxed">
                  {meta.dimension}
                </p>
                <div className="mt-2.5 pt-2 border-t border-[#123B3C]/15 flex items-center justify-between gap-2 text-[11px] font-bold text-[#33514F]">
                  <span className="truncate">{stat?.label || meta.summary}</span>
                  <span className="inline-flex items-center gap-0.5 shrink-0 text-[#0F7B7A]">
                    进入目录
                    <ChevronRightIcon className="size-3.5" />
                  </span>
                </div>
              </div>
            </Link>
          );
        };
        if (!grouped) {
          return (
            <div ref={cardsRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {ORDERED_SECTIONS.map(renderCard)}
            </div>
          );
        }
        return (
          <div ref={cardsRef} className="space-y-5">
            {SECTION_GROUPS.map((group) => (
              <div key={group.title} className="space-y-2.5">
                <div className="flex items-center gap-2.5 px-1">
                  <h3 className="text-xs font-bold tracking-[0.14em] text-[#4E6B69] dark:text-slate-400 shrink-0">
                    {group.title}
                  </h3>
                  <span className="flex-1 h-px bg-[#D3E4DE] dark:bg-slate-800" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {group.keys.map(renderCard)}
                </div>
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
};
