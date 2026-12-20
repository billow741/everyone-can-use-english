import { useIsDesktop } from "@renderer/hooks";
import { DesktopHome, CompanionHomeEntry } from "@renderer/components";
import React, { useContext, useMemo } from "react";
import { AppSettingsProviderContext, usePronunciationCoach } from "@renderer/context";
import { Button } from "@renderer/components/ui";
import { Link } from "react-router-dom";
import {
  SparklesIcon,
  ChevronRightIcon,
  BookMarkedIcon,
  CheckCircle2Icon,
  ArrowRightIcon,
  HeadphonesIcon,
  MicIcon,
  PlayIcon,
} from "lucide-react";
import { useDailySentence } from "@renderer/lib/daily-sentence";
import { useDailyLoop } from "@renderer/lib/daily-loop";
import { useHomeContinueData } from "@renderer/lib/home-continue";
import dayjs from "@renderer/lib/dayjs";

export default function Home() {
  const isDesktop = useIsDesktop();
  if (isDesktop) {
    return <DesktopHome />;
  }

  const { user, EnjoyApp } = useContext(AppSettingsProviderContext);
  const { openAssessment } = usePronunciationCoach();
  const { sentence: currentSentence, index: dailyIndex, totalCount: dailyTotal } = useDailySentence();
  const { doneToday } = useDailyLoop();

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
                  {greeting}
                </h1>
                <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
                  {currentLevelMeta.title}
                </span>
              </div>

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

        {/* 课后练习：学伴核心功能，首页显眼常驻入口，点进 /companion 展开 */}
        <CompanionHomeEntry />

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
            </div>
          </div>
          <ChevronRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>

        {/* 继续学：一行入口，点进二级页再展开（首页不展开） */}
        <Link
          to="/continue"
          data-testid="mobile-continue-entry"
          className="group flex items-center gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 px-4 py-3.5 hover:border-[#0F7B7A] transition-colors"
        >
          <span className="size-2.5 rounded-full bg-[#F2A93B] shrink-0" />
          <span className="text-sm font-bold text-[#123B3C] dark:text-slate-100 shrink-0">
            {hasProgress ? "继续学" : "从第一步开始"}
          </span>
          <span className="min-w-0 flex-1 truncate text-right text-xs font-semibold text-[#4E6B69]">
            {continueCards[0]?.title}
          </span>
          <ChevronRightIcon className="size-5 shrink-0 text-[#4E6B69] transition-transform group-hover:translate-x-0.5" />
        </Link>

        {/* 每日一句：一行入口，原声/换一句/跟读在二级页 */}
        <Link
          to="/daily-sentence"
          data-testid="mobile-daily-entry"
          className="group flex items-center gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 px-4 py-3.5 hover:border-[#0F7B7A] transition-colors"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E7F2EF] border border-[#D3E4DE] text-[#0F7B7A]">
            <HeadphonesIcon className="size-5" />
          </span>
          <span className="text-sm font-bold text-[#123B3C] dark:text-slate-100 shrink-0">每日一句</span>
          <span className="min-w-0 flex-1 truncate text-right text-xs font-semibold text-[#4E6B69]">
            {doneToday ? "今日已打卡" : "今日待打卡"} · {dailyIndex + 1}/{dailyTotal}
          </span>
          <ChevronRightIcon className="size-5 shrink-0 text-[#4E6B69] transition-transform group-hover:translate-x-0.5" />
        </Link>

        {/* 伊索寓言：一行入口 */}
        <Link
          to="/fables"
          data-testid="mobile-fable-entry"
          className="group flex items-center gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 px-4 py-3.5 hover:border-[#0F7B7A] transition-colors"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E7F2EF] border border-[#D3E4DE] text-[#0F7B7A]">
            <BookMarkedIcon className="size-5" />
          </span>
          <span className="text-sm font-bold text-[#123B3C] dark:text-slate-100 shrink-0">伊索寓言</span>
          <span className="min-w-0 flex-1 truncate text-right text-xs font-semibold text-[#4E6B69]">每日一则</span>
          <ChevronRightIcon className="size-5 shrink-0 text-[#4E6B69] transition-transform group-hover:translate-x-0.5" />
        </Link>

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
                1对1 固定外教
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
