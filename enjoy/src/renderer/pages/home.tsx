import { useIsDesktop } from "@renderer/hooks";
import { DesktopHome, SunnyBridgeDailySentence, CompanionHomeBanner } from "@renderer/components";
import React, { useContext, useMemo } from "react";
import { AppSettingsProviderContext, usePronunciationCoach } from "@renderer/context";
import { Button } from "@renderer/components/ui";
import { Link } from "react-router-dom";
import {
  SparklesIcon,
  AwardIcon,
  ChevronRightIcon,
  MessageCircleIcon,
  BookMarkedIcon,
  CheckCircle2Icon,
  ArrowRightIcon,
  HeadphonesIcon,
  MicIcon,
  PlayIcon,
} from "lucide-react";
import { useDailySentence } from "@renderer/lib/daily-sentence";
import { SectionEntryCards } from "@renderer/components/sections";
import { DailyFableCard } from "@renderer/components/levels/daily-fable-card";
import { HomeTaskCard, useHomeContinueData } from "@renderer/lib/home-continue";
import dayjs from "@renderer/lib/dayjs";

function getMobileTaskIcon(id: HomeTaskCard["id"]) {
  if (id === "phonics") return AwardIcon;
  if (id === "dialogues") return MessageCircleIcon;
  if (id === "vocabulary") return BookMarkedIcon;
  return HeadphonesIcon;
}

export default function Home() {
  const isDesktop = useIsDesktop();
  if (isDesktop) {
    return <DesktopHome />;
  }

  const { user, EnjoyApp } = useContext(AppSettingsProviderContext);
  const { openAssessment } = usePronunciationCoach();
  const { sentence: currentSentence } = useDailySentence();

  const {
    isGuest,
    hasProgress,
    currentLevelMeta,
    todayPronunciationCount,
    continueCards,
    heroCta,
  } = useHomeContinueData(user);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 11) return "早上好";
    if (hour < 14) return "中午好";
    if (hour < 18) return "下午好";
    return "晚上好";
  }, []);

  const userName =
    user?.name || (isGuest ? "学习者" : `学员_${user?.id?.slice(-4) || ""}`);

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

  return (
    <div className="w-full relative pb-20 overflow-x-hidden">
      <div className="max-w-5xl mx-auto px-4 py-4 lg:px-8 space-y-4">
        {/* ========================================================================= */}
        {/* 1. 【Hero】：统一白底 + 圆形敢敢容器（不缩小）+ 唯一琥珀实心主行动 */}
        {/* ========================================================================= */}
        <div className="relative overflow-hidden rounded-[14px] bg-white dark:bg-slate-900 border border-[#D3E4DE] text-[#123B3C] p-4 sm:p-5 shadow-none">
          <div className="flex items-center justify-between gap-3.5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[22px] sm:text-2xl font-bold tracking-tight text-[#123B3C] dark:text-slate-100 leading-tight">
                  {greeting}，{userName}。
                </h1>
                <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
                  当前主修 · {currentLevelMeta.title}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#4E6B69] leading-relaxed">
                {!hasProgress
                  ? "先花 3 分钟体验跟读，轻松迈出第一步。"
                  : "今天从哪里开始练习？"}
              </p>

              <div className="pt-1">
                {heroCta.kind === "assessment" ? (
                  <button
                    type="button"
                    data-testid="hero-primary-cta"
                    onClick={handleHeroFollowRead}
                    className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-[12px] bg-[#F2A93B] hover:bg-[#D69128] active:scale-[0.98] text-[#123B3C] text-sm font-bold transition-colors cursor-pointer border-0 shadow-none"
                  >
                    <MicIcon className="size-4" />
                    <span>{heroCta.label}</span>
                    <ArrowRightIcon className="size-4" />
                  </button>
                ) : (
                  <Link
                    to={heroCta.link || "/phonemes/i_long"}
                    data-testid="hero-primary-cta"
                    className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-[12px] bg-[#F2A93B] hover:bg-[#D69128] active:scale-[0.98] text-[#123B3C] text-sm font-bold transition-colors shadow-none"
                  >
                    <PlayIcon className="size-4 fill-[#123B3C]" />
                    <span>{heroCta.label}</span>
                  </Link>
                )}
              </div>
            </div>

            <div className="size-16 sm:size-20 shrink-0 rounded-full border-2 border-[#D3E4DE] bg-[#E7F2EF] overflow-hidden">
              <img
                src="/assets/qiaobao_sunny240.png"
                alt="吉祥物敢敢"
                className="w-full h-full object-cover block"
              />
            </div>
          </div>
        </div>

        {/* 移动端首屏核心发音纠错入口 */}
        <Link
          to="/pronunciation_assessments"
          data-testid="mobile-pronunciation-entry"
          className="group flex items-center justify-between gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 px-4 py-3 shadow-none hover:border-[#0F7B7A] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E7F2EF] border border-[#D3E4DE] text-[#0F7B7A]">
              <MicIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#123B3C] dark:text-slate-100">
                  AI 发音纠错
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
                  {todayPronunciationCount > 0
                    ? `今日 ${todayPronunciationCount} 次`
                    : "核心工具"}
                </span>
              </div>
              <p className="text-xs text-[#4E6B69] truncate">
                逐词打分与音素纠音 · 随时开口练标准发音
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0F7B7A] shrink-0">
            <span>去练习</span>
            <ChevronRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>

        <CompanionHomeBanner />

        {/* ========================================================================= */}
        {/* 2. 【继续学 / 从第一步开始】：两端同口径三卡 */}
        {/* ========================================================================= */}
        <div data-testid="mobile-continue-section" className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="size-2.5 rounded-full bg-[#F2A93B] shrink-0" />
              <h2 className="text-base font-bold text-[#123B3C] dark:text-slate-100 truncate">
                {hasProgress ? "继续学 · 接着上次的地方" : "从第一步开始"}
              </h2>
            </div>
            <span className="text-xs font-semibold text-[#4E6B69] shrink-0">
              {hasProgress
                ? `当前级别：${currentLevelMeta.name} (${currentLevelMeta.code})`
                : "选一个 3 分钟小任务"}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {continueCards.map((card) => {
              const Icon = getMobileTaskIcon(card.id);
              const isAmber = card.tone === "amber";
              return (
                <Link
                  key={card.id}
                  to={card.link}
                  data-testid={`continue-card-${card.id}`}
                  className="group flex items-center gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 p-3.5 shadow-none card-hover-lift hover:border-[#0F7B7A]"
                >
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-md border ${
                      isAmber
                        ? "bg-[#F2A93B]/15 border-[#F2A93B]/35 text-[#96690A]"
                        : "bg-[#E7F2EF] border-[#D3E4DE] text-[#0F7B7A]"
                    }`}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-[11px] font-bold ${
                        isAmber ? "text-[#96690A]" : "text-[#0A5E5D]"
                      }`}
                    >
                      {card.eyebrow}
                    </span>
                    <span className="block truncate text-sm font-bold text-[#123B3C] dark:text-slate-100">
                      {card.title}
                    </span>
                    <span className="block text-xs text-[#4E6B69] truncate">
                      {card.subtitle}
                    </span>
                  </span>
                  <ChevronRightIcon className="size-4 shrink-0 text-[#4E6B69] group-hover:text-[#0F7B7A] transition-transform group-hover:translate-x-0.5" />
                </Link>
              );
            })}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 3. 【今日金句】：每日魔法金句跟读棚 */}
        {/* ========================================================================= */}
        <div id="daily-sentence-studio">
          <SunnyBridgeDailySentence />
        </div>

        {/* ========================================================================= */}
        {/* 4. 【学习版块】：七大核心资源目录 */}
        {/* ========================================================================= */}
        <SectionEntryCards grouped />

        {/* ========================================================================= */}
        {/* 5. 【伊索「每日一则」】 */}
        {/* ========================================================================= */}
        <DailyFableCard ctaVariant="secondary" />

        {/* ========================================================================= */}
        {/* 6. 【外教试听条】：降为次级描边按钮，仅游客态可见，正式学员态隐藏 */}
        {/* ========================================================================= */}
        {isGuest && (
          <div
            data-testid="mobile-trial-bar"
            className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-[14px] bg-white dark:bg-slate-900 border border-[#D3E4DE] text-xs shadow-none"
          >
            <div className="flex items-center gap-2.5 text-[#4E6B69] text-center sm:text-left">
              <CheckCircle2Icon className="size-4 text-[#0F7B7A] shrink-0" />
              <span className="font-semibold text-[#123B3C] dark:text-slate-100">
                SunnyBridge 英国牛津原版分级体系 · 1对1 专属固定欧美外教课后辅导与纠音
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                EnjoyApp?.shell?.openExternal
                  ? EnjoyApp.shell.openExternal("https://www.sunnybridge.qzz.io/apply.html")
                  : window.open("https://www.sunnybridge.qzz.io/apply.html", "_blank")
              }
              className="h-9 px-4 text-xs font-semibold border border-[#D3E4DE] bg-white hover:bg-[#E7F2EF] text-[#0F7B7A] rounded-[12px] shrink-0 cursor-pointer shadow-none"
            >
              <SparklesIcon className="size-3.5 mr-1 text-[#0F7B7A]" />
              预约外教试听
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
