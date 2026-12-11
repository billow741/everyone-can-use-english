import React, { useContext, useMemo, useRef } from "react";
import { SunnyBridgeDailySentence } from "../sunnybridge-daily-sentence";
import { CompanionHomeBanner } from "../companion-home-banner";
import { Link } from "react-router-dom";
import dayjs from "dayjs";
import {
  Calendar,
  Play,
  BookOpen,
  Headphones,
  Compass,
  MessageCircle,
  Radio,
  Scroll,
  BookMarked,
  Mic,
  ArrowRight,
  Award,
  BookOpenCheck,
  ChevronRight,
} from "lucide-react";
import { AppSettingsProviderContext, usePronunciationCoach } from "@renderer/context";
import { DesktopSidebar } from "./desktop-sidebar";
import { DesktopFooter } from "./desktop-footer";
import {
  SECTION_GROUPS,
  SECTION_METAS,
  SectionKey,
  useSectionStats,
} from "@renderer/lib/section-registry";
import { DailyFableCard } from "@renderer/components/levels/daily-fable-card";
import { useCardStagger } from "@renderer/lib/motion";
import { useDailySentence } from "@renderer/lib/daily-sentence";
import { HomeTaskCard, useHomeContinueData } from "@renderer/lib/home-continue";

const DESKTOP_SECTION_ICONS: Record<SectionKey, React.ComponentType<any>> = {
  phonics: BookOpen,
  listening: Headphones,
  world: Compass,
  dialogues: MessageCircle,
  voa: Radio,
  fables: Scroll,
  stories: BookMarked,
};

function getTaskCardIcon(id: HomeTaskCard["id"]) {
  if (id === "phonics") return Award;
  if (id === "dialogues") return MessageCircle;
  if (id === "vocabulary") return BookOpenCheck;
  return Headphones;
}

export const DesktopHome: React.FC = () => {
  const { user } = useContext(AppSettingsProviderContext);
  const { openAssessment } = usePronunciationCoach();
  const { sentence: currentSentence } = useDailySentence();
  const sectionStats = useSectionStats();
  const sectionGridRef = useRef<HTMLDivElement>(null);
  useCardStagger(sectionGridRef, ".sb-cell", []);

  const {
    isGuest,
    hasProgress,
    currentLevelMeta,
    continueCards,
    heroCta,
  } = useHomeContinueData(user);

  const todayStr = useMemo(() => {
    const d = dayjs();
    const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    return `${d.format("M月D日")} ${weekdays[d.day()]}`;
  }, []);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 11) return "早上好";
    if (hour < 14) return "中午好";
    if (hour < 18) return "下午好";
    return "晚上好";
  }, []);

  const displayName = user?.name?.trim() || (isGuest ? "学习者" : "学员");

  const handleHeroFollowRead = () => {
    const todayDate = dayjs().format("YYYY-MM-DD");
    const quoteRef = currentSentence.id
      ? `${currentSentence.id}#${todayDate}`
      : `quote#${todayDate}`;
    openAssessment({
      referenceText: currentSentence.text,
      translation: currentSentence.translation,
      audioUrl: currentSentence.audioUrl,
      phonicsFocus: currentSentence.phonicsFocus,
      source: "quote",
      contextTitle: "每日一句跟读",
      archiveContext: {
        source: "quote",
        contextRef: quoteRef,
      },
    });
  };


  const renderSectionCard = (key: SectionKey) => {
    const meta = SECTION_METAS[key];
    const IconComponent = DESKTOP_SECTION_ICONS[key] || BookOpen;
    const isWide = key === "stories"; // 宽卡只留牛津分级阅读，占2格（Roger 定版）
    const isHalf = key === "phonics" || key === "listening"; // 首行两卡各占1.5格与下方对齐
    const visual = meta.visual;
    return (
      <Link
        key={key}
        to={meta.route}
        className={`sb-card sb-cell sb-cell-bg ${isWide ? "wide" : ""} ${isHalf ? "sb-span-3" : ""} ${key === "world" ? "sb-cell-bg--world" : ""}`}
        data-testid={`section-card-${key}`}
      >
        <div
          className={`sb-cell-bg-layer bg-gradient-to-br ${visual.gradient}`}
          aria-hidden="true"
        >
          {visual.collage ? (
            <div className="sb-cell-collage">
              {visual.collage.map((src) => (
                <img key={src} src={src} alt="" loading="lazy" />
              ))}
            </div>
          ) : visual.image ? (
            <img src={visual.image} alt="" loading="lazy" className="sb-cell-bg-img" />
          ) : (
            <span className="sb-cell-bg-glyph">
              {visual.glyph || <IconComponent className="size-24" strokeWidth={1} />}
            </span>
          )}
        </div>
        <div className="sb-cell-bg-shade" aria-hidden="true" />
        <div className="sb-cell-bg-top">
          <span className="sb-cell-bg-icon">
            <IconComponent className="size-5" strokeWidth={2} />
          </span>
          <span className="sb-cell-bg-badge">{meta.badge}</span>
        </div>
        <div className="sb-cell-bg-body">
          <h3>{meta.name}</h3>
          <p className="sb-cell-bg-dimension">{meta.dimension}</p>
          <div className="sb-cell-bg-meta">
            <span>{meta.levelStructure}</span>
            <span className="sb-cell-bg-stat">
              {sectionStats[key]?.label || meta.summary}
            </span>
          </div>
        </div>
      </Link>
    );
  };

  return (
    <div className="desktop-shell">
      <DesktopSidebar activeTab="home" />

      <main className="sb-main">
        {/* 顶栏 */}
        <div className="sb-topbar">
          <div className="left">
            <span className="sb-date">
              <Calendar className="size-4 text-[#0F7B7A]" />
              <span>{todayStr}</span>
            </span>
          </div>
          <div className="right" />
        </div>

        {/* 内容区 */}
        <div className="sb-content">
          {/* 中栏：Hero → 继续学 → 今日金句 → 学习版块 */}
          <div className="sb-col-mid">
            <div className="sb-stack">
              {/* 1. Hero 问候卡（瘦身 + 唯一琥珀实心主行动 + 保留敢敢不缩小） */}
              <div className="sb-card sb-greet">
                <div className="txt">
                  <h1>{greeting}，{displayName}。</h1>
                  <p>
                    {!hasProgress
                      ? "先花 3 分钟体验跟读，轻松迈出第一步。"
                      : "今天从哪里开始练习？"}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                    {heroCta.kind === "assessment" ? (
                      <button
                        type="button"
                        data-testid="hero-primary-cta"
                        onClick={handleHeroFollowRead}
                        className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-[12px] bg-[#F2A93B] hover:bg-[#D69128] active:scale-[0.98] text-[#123B3C] text-sm font-bold transition-colors cursor-pointer border-0 shadow-none"
                      >
                        <Mic className="size-4" />
                        <span>{heroCta.label}</span>
                        <ArrowRight className="size-4" />
                      </button>
                    ) : (
                      <Link
                        to={heroCta.link || "/phonemes/i_long"}
                        data-testid="hero-primary-cta"
                        className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-[12px] bg-[#F2A93B] hover:bg-[#D69128] active:scale-[0.98] text-[#123B3C] text-sm font-bold transition-colors no-underline shadow-none"
                      >
                        <Play className="size-4 fill-[#123B3C]" />
                        <span>{heroCta.label}</span>
                      </Link>
                    )}
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE] text-xs font-semibold">
                      当前主修 · {currentLevelMeta.title}
                    </span>
                  </div>
                </div>
                <div className="sb-avatar">
                  <img src="/assets/gangan/gangan_avatar240.png" alt="敢敢" />
                </div>
              </div>

              <CompanionHomeBanner />

              {/* 2. 继续学 / 从第一步开始（两端同口径三卡：任务口径） */}
              <div data-testid="desktop-continue-section" className="space-y-3">
                <div className="sb-section-head">
                  <div className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full bg-[#F2A93B]" />
                    <h2>{hasProgress ? "继续学 · 接着上次的地方" : "从第一步开始"}</h2>
                  </div>
                  <span className="text-xs font-semibold text-[#4E6B69]">
                    {hasProgress
                      ? `当前级别：${currentLevelMeta.name} (${currentLevelMeta.code})`
                      : "新手起步 · 选一个 3 分钟小任务"}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {continueCards.map((card) => {
                    const Icon = getTaskCardIcon(card.id);
                    const isAmber = card.tone === "amber";
                    return (
                      <Link
                        key={card.id}
                        to={card.link}
                        data-testid={`continue-card-${card.id}`}
                        className="sb-card group flex flex-col justify-between gap-2 p-3.5 no-underline hover:border-[#0F7B7A]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`flex size-8 shrink-0 items-center justify-center rounded-2xl border ${
                                isAmber
                                  ? "bg-[#F2A93B]/15 border-[#F2A93B]/35 text-[#96690A]"
                                  : "bg-[#E7F2EF] border-[#D3E4DE] text-[#0F7B7A]"
                              }`}
                            >
                              <Icon className="size-4" />
                            </span>
                            <span
                              className={`text-[11px] font-bold truncate ${
                                isAmber ? "text-[#96690A]" : "text-[#0A5E5D]"
                              }`}
                            >
                              {card.eyebrow}
                            </span>
                          </div>
                          <ChevronRight className="size-4 shrink-0 text-[#4E6B69] group-hover:text-[#0F7B7A] group-hover:translate-x-0.5 transition-all" />
                        </div>

                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-[#123B3C]">
                            {card.title}
                          </div>
                          <div className="mt-0.5 text-xs text-[#4E6B69] leading-snug">
                            {card.subtitle}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* 3. 学习资源（分组网格 · 宽卡牛津分级阅读占两列） */}
              <div>
                <div className="sb-section-head">
                  <div className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full bg-[#0F7B7A]" />
                    <h2>学习资源</h2>
                  </div>
                  <Link to="/courses">查看全部资源 →</Link>
                </div>
                <div ref={sectionGridRef} className="sb-grid-6">
                  {/* 6列统一网格：拼读/听读各3列，牛津4列(2格)+情景对话2列(1格)，
                      VOA/寓言/英美各2列，行行填满对齐（Roger：牛津占2格） */}
                  <div className="sb-group-title sb-group-title-full">
                    {SECTION_GROUPS[0].title}
                  </div>
                  {SECTION_GROUPS[0].keys.map(renderSectionCard)}
                  {renderSectionCard(SECTION_GROUPS[1].keys[0])}
                  <div className="sb-group-title sb-group-title-full">
                    练听说 · 读世界
                  </div>
                  {SECTION_GROUPS[1].keys.slice(1).map(renderSectionCard)}
                  {SECTION_GROUPS[2].keys.map(renderSectionCard)}
                </div>
              </div>
            </div>
          </div>

          {/* 右栏：今日练习栏（每日一句核心练习 + 每日寓言轻量卡，sticky） */}
          <div className="sb-col-right">
            <div className="sb-stack">
              <div className="text-[11px] font-bold tracking-[0.18em] text-[#4E6B69] px-1">
                今日练习
              </div>
              <div id="daily-sentence-studio">
                <SunnyBridgeDailySentence variant="rail" />
              </div>
              <DailyFableCard ctaVariant="secondary" layout="rail" />
            </div>
          </div>
        </div>

        {/* 页脚 */}
        <DesktopFooter />
      </main>
    </div>
  );
};
