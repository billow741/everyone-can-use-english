import { useIsDesktop } from "@renderer/hooks";
import { DesktopHome, CompanionHomeEntry } from "@renderer/components";
import React, { useContext, useMemo } from "react";
import { AppSettingsProviderContext, usePronunciationCoach } from "@renderer/context";
import { Button, toast } from "@renderer/components/ui";
import dayjs from "@renderer/lib/dayjs";
import { Link } from "react-router-dom";
import {
  SparklesIcon,
  CheckCircle2Icon,
  MicIcon,
  PlayIcon,
  CheckIcon,
  SunIcon,
} from "lucide-react";
import { useDailySentence } from "@renderer/lib/daily-sentence";
import { useDailyLoop, recordDailyLoop, DAILY_LOOP_PASS_SCORE } from "@renderer/lib/daily-loop";
import { useHomeContinueData } from "@renderer/lib/home-continue";
import { getAccountUsername } from "@renderer/lib/account-auth-service";
import { playSingleAudio } from "@renderer/lib/single-voice";

export default function Home() {
  const isDesktop = useIsDesktop();
  if (isDesktop) {
    return <DesktopHome />;
  }

  const { user, EnjoyApp } = useContext(AppSettingsProviderContext);
  const { index: dailyIndex, sentence: dailySentence } = useDailySentence();
  const { doneToday, streak, weekDays, weekDoneCount } = useDailyLoop();
  const { openAssessment } = usePronunciationCoach();
  const startTodayShadow = () => {
    const todayDate = dayjs().format("YYYY-MM-DD");
    openAssessment({
      referenceText: dailySentence.text,
      translation: dailySentence.translation,
      audioUrl: dailySentence.audioUrl,
      phonicsFocus: dailySentence.phonicsFocus,
      source: "quote",
      contextTitle: "每日一句跟读",
      archiveContext: { source: "quote", contextRef: dailySentence.id ? `${dailySentence.id}#${todayDate}` : `quote#${todayDate}` },
      onSuccess: (assessment: any) => {
        const result = typeof assessment?.result === "string" ? (() => { try { return JSON.parse(assessment.result); } catch { return null; } })() : assessment?.result;
        if (result?.evaluationSource !== "simulated-fallback") {
          const score = assessment?.pronunciationScore;
          if (recordDailyLoop(score, dailySentence.id)) toast.success(`打卡完成！${Math.round(score)} 分，今日金句闭环达成`);
          else if (typeof score === "number") toast.info(`本次 ${Math.round(score)} 分，达到 ${DAILY_LOOP_PASS_SCORE} 分即可打卡，再试一次`);
        }
      },
    });
  };

  const {
    isGuest,
    hasProgress,
    currentLevelMeta,
    todayPronunciationCount,
    continueCards,
  } = useHomeContinueData(user);

  const displayName =
    getAccountUsername() || user?.name?.trim() || (isGuest ? "学习者" : "学员");

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 11) return "早上好";
    if (hour < 14) return "中午好";
    if (hour < 18) return "下午好";
    return "晚上好";
  }, []);

  return (
    <div className="w-full relative pb-20 overflow-x-hidden">
      <div className="max-w-5xl mx-auto px-4 py-4 lg:px-8 space-y-3">
        {/* ========================================================================= */}
        {/* 1. 【Hero】：统一白底 + 圆形敢敢容器（不缩小）+ 唯一琥珀实心主行动 */}
        {/* ========================================================================= */}
        <div className="relative text-[#123B3C] px-1 pt-1">
          <div className="flex items-center justify-between gap-3.5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 truncate text-[22px] sm:text-2xl font-bold tracking-tight text-[#123B3C] dark:text-slate-100 leading-tight">
                  {greeting}，{displayName}
                </h1>
                <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
                  {currentLevelMeta.title}
                </span>
              </div>

            </div>

            <div className="size-14 sm:size-16 shrink-0 rounded-full bg-[#E7F2EF] overflow-hidden">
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

        <div className="grid grid-cols-2 gap-3">
        <Link
          to="/pronunciation_assessments"
          data-testid="mobile-pronunciation-entry"
          className="group flex min-h-[104px] flex-col items-start justify-between gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 px-4 py-3.5 shadow-none hover:border-[#0F7B7A] transition-colors"
        >
          <div className="flex flex-col items-start gap-2.5 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E7F2EF] border border-[#D3E4DE] text-[#0F7B7A]">
              <MicIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-[#123B3C] dark:text-slate-100">
                  AI 发音纠错
                </span>
                {todayPronunciationCount > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
                    今日 {todayPronunciationCount} 次
                  </span>
                )}
              </div>
            </div>
          </div>
        </Link>

        {/* 继续学：一行入口，点进二级页再展开（首页不展开） */}
        <Link
          to="/continue"
          data-testid="mobile-continue-entry"
          className="group flex min-h-[104px] flex-col items-start justify-between gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 px-4 py-3.5 hover:border-[#0F7B7A] transition-colors"
        >
          <span className="size-2.5 rounded-full bg-[#F2A93B] shrink-0" />
          <span className="text-sm font-bold text-[#123B3C] dark:text-slate-100 shrink-0">
            {hasProgress ? "继续学" : "从第一步开始"}
          </span>
          <span className="w-full min-w-0 truncate text-xs font-semibold text-[#4E6B69]">
            {continueCards[0]?.title}
          </span>
        </Link>
        </div>

        {/* 今日一句：真实句库+外教原声，直达跟读打卡 */}
        <section data-testid="mobile-today-sentence" className="rounded-[14px] border border-[#F3DFAE] bg-[#FFF7E8] dark:bg-slate-900 dark:border-slate-800 p-4">
          <div className="flex items-center gap-1.5">
            <SunIcon className="size-4 text-[#D97A16]" />
            <h2 className="text-sm font-bold text-[#8A5A12] dark:text-amber-300">今日一句</h2>
            <span className="ml-auto text-[11px] font-semibold text-[#B07D2B]">第 {dailyIndex + 1} 句{doneToday ? " · 今日已打卡" : ""}</span>
          </div>
          <p className="mt-2.5 text-[19px] font-bold leading-snug text-[#123B3C] dark:text-slate-100">{dailySentence.text}</p>
          {dailySentence.translation && <p className="mt-1.5 text-[13px] text-[#4E6B69] dark:text-slate-400">{dailySentence.translation}</p>}
          <div className="mt-3.5 flex gap-2.5">
            <button type="button" aria-label="听原声" data-testid="mobile-today-sentence-play"
              onClick={() => { if (dailySentence.audioUrl) playSingleAudio(dailySentence.audioUrl); }}
              className="flex size-[46px] shrink-0 items-center justify-center rounded-full border border-[#F3DFAE] bg-white text-[#D97A16] cursor-pointer">
              <PlayIcon className="size-5" />
            </button>
            <button type="button" onClick={startTodayShadow} data-testid="mobile-today-sentence-shadow"
              className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-[#F2A93B] text-[15px] font-extrabold text-[#123B3C] cursor-pointer">
              <MicIcon className="size-4" /> 开始跟读
            </button>
          </div>
        </section>

        {/* 本周打卡：每日一句打卡真实记录 */}
        <section data-testid="mobile-week-checkin" className="rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 dark:border-slate-800 p-4">
          <div className="flex items-baseline">
            <h2 className="text-sm font-bold text-[#123B3C] dark:text-slate-100">本周打卡</h2>
            <span className="ml-auto text-xs font-semibold text-[#4E6B69]">已学 <b className="text-sm text-[#0F7B7A]">{weekDoneCount}</b> 天 · 连打卡 {streak} 天</span>
          </div>
          <div className="mt-3.5 flex justify-between text-center">
            {weekDays.map((d) => (
              <div key={d.date} className="flex flex-col items-center gap-1.5">
                <small className={`text-[11px] font-semibold ${d.isToday ? "text-[#D97A16]" : "text-[#7A8B89]"}`}>{d.label}</small>
                <span className={`flex size-[34px] items-center justify-center rounded-full text-sm ${
                  d.done ? "bg-[#0F7B7A] text-white" : d.isToday ? "bg-[#F2A93B] font-extrabold text-[#123B3C] ring-[3px] ring-[#FBE3B9]" : "bg-[#EDF3F1] text-[#B9C8C5] dark:bg-slate-800"
                }`}>{d.done ? <CheckIcon className="size-4" /> : d.isToday ? "今" : "·"}</span>
              </div>
            ))}
          </div>
        </section>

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
