import React, { useState, useRef, useEffect } from "react";
import dayjs from "@renderer/lib/dayjs";
import { usePronunciationCoach } from "@renderer/context";
import { Button, toast } from "@renderer/components/ui";
import { useDailyLoop, recordDailyLoop, DAILY_LOOP_PASS_SCORE } from "@renderer/lib/daily-loop";
import { useDailySentence } from "@renderer/lib/daily-sentence";
import { playStandardTts } from "@renderer/lib/phonetics-coach";
import { claimVoice, releaseVoice } from "@renderer/lib/single-voice";
import {
  RotateCwIcon,
  Volume2Icon,
  CheckCircle2Icon,
  MicIcon,
  ArrowRightIcon,
} from "lucide-react";

export interface SunnyBridgeDailySentenceProps {
  className?: string;
  onAssessmentSuccess?: () => void;
  variant?: "default" | "pronunciation" | "rail";
  ipa?: string;
}


/**
 * 今日金句跟读与声学评测组件
 * 句源口径：860 句外教原声 TMM 库（TMM_CURATED_EXERCISES，按年积日轮换，换一句在 860 句内循环；2026-12-11 Roger 定移除 279 条情景对话 TTS 配音）
 * 评测参数：referenceText, translation, audioUrl, phonicsFocus, source: "quote"
 * W6b 状态：onSentenceDone 已移除，不恢复
 */
export const SunnyBridgeDailySentence: React.FC<SunnyBridgeDailySentenceProps> = ({
  className,
  onAssessmentSuccess,
  variant = "default",
  ipa,
}) => {
  const { openAssessment } = usePronunciationCoach();
  const [isPlaying, setIsPlaying] = useState(false);
  const [collected, setCollected] = useState<Set<string>>(new Set());
  const { doneToday, streak } = useDailyLoop();
  const {
    index: currentIndex,
    sentence: currentSentence,
    nextSentence: handleNext,
    totalCount,
  } = useDailySentence();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceTokenRef = useRef<ReturnType<typeof claimVoice>>(null);
  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
      audioRef.current = null;
    }
    releaseVoice(voiceTokenRef.current);
    voiceTokenRef.current = null;
    setIsPlaying(false);
  };
  // 换一句/卸载时停掉上一句原声，避免旧音频串到新句上
  useEffect(() => { stopAudio(); }, [currentIndex]);
  useEffect(() => () => { audioRef.current?.pause(); }, []);

  const handlePlayAudio = () => {
    if (isPlaying) {
      stopAudio();
      return;
    }
    stopAudio();
    if (currentSentence.audioUrl) {
      const audio = new Audio(currentSentence.audioUrl);
      audioRef.current = audio;
      setIsPlaying(true);
      let started = false;
      let fallbackDone = false;
      const doFallback = () => {
        // onerror 与 play().catch 双触发只回落一次；已出声绝不回落第二声
        if (fallbackDone || started || audio.currentTime > 0.05) {
          if (started && audioRef.current === audio) stopAudio();
          return;
        }
        fallbackDone = true;
        releaseVoice(voiceTokenRef.current);
        voiceTokenRef.current = null;
        if (audioRef.current === audio) fallbackSpeech();
      };
      voiceTokenRef.current = claimVoice(`daily|${currentSentence.audioUrl}`, () => stopAudio());
      if (!voiceTokenRef.current) { setIsPlaying(false); return; }
      audio.onplaying = () => { started = true; };
      audio.ontimeupdate = () => { if (audio.currentTime > 0.05) started = true; };
      audio.onended = () => { if (audioRef.current === audio) stopAudio(); };
      audio.onerror = doFallback;
      audio.play().catch(doFallback);
    } else {
      fallbackSpeech();
    }
  };

  const fallbackSpeech = () => {
    toast.info("示范音加载失败，已改用合成音");
    setIsPlaying(true);
    playStandardTts(currentSentence.text, {
      voice: "en-GB-SoniaNeural",
      rate: "-5%",
      onEnd: () => setIsPlaying(false),
    }).catch(() => setIsPlaying(false));
  };

  const handleStartAssessment = () => {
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
      onSuccess: (assessment: any) => {
        const result = typeof assessment?.result === "string" ? (() => { try { return JSON.parse(assessment.result); } catch { return null; } })() : assessment?.result;
        if (result?.evaluationSource !== "simulated-fallback") {
          const score = assessment?.pronunciationScore;
          if (recordDailyLoop(score, currentSentence.id)) {
            toast.success(`打卡完成！${Math.round(score)} 分，今日金句闭环达成`);
          } else if (typeof score === "number") {
            toast.info(`本次 ${Math.round(score)} 分，达到 ${DAILY_LOOP_PASS_SCORE} 分即可打卡，再试一次`);
          }
        }
        onAssessmentSuccess?.();
      },
    });
  };

  const handleCollectWord = async (raw: string) => {
    const word = raw.replace(/[^A-Za-z'-]/g, "").toLowerCase();
    if (!word || collected.has(word)) return;
    try {
      const res = await fetch("https://app.sunnybridge.qzz.io/api/lookups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word, pronunciation: "", translation: "", context: "", source_type: "daily_sentence" }),
      });
      if (res.ok) {
        setCollected((prev) => new Set(prev).add(word));
        toast.success(`已收藏「${word}」到生词本`);
      } else {
        toast.info(`「${word}」已在生词本中`);
        setCollected((prev) => new Set(prev).add(word));
      }
    } catch {
      toast.error("收藏失败，请检查网络后重试");
    }
  };

  const isRail = variant === "rail";
  // 池内只留外教原声（2026-12-11 Roger 定移除情景对话 TTS 配音），标签统一原声示范
  const demoLabel = "原声示范";

  return (
    <div
      className={`rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 shadow-none ${
        isRail ? "p-4" : "p-4 sm:p-5"
      } ${className || ""}`}
    >
      <div className="flex items-center justify-between mb-3 gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {isRail && (
                <img
                  src="/assets/gangan/gangan_avatar240.png"
                  alt="敢敢"
                  className="size-9 rounded-full border border-[#D3E4DE] object-cover shrink-0"
                />
              )}
              <h3 className="text-base font-bold text-[#123B3C] dark:text-slate-100 leading-snug">
                每日一句
              </h3>
              {isRail ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#0F7B7A] text-white shrink-0">
                  核心练习
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] dark:text-amber-200 border border-[#D3E4DE] shrink-0">
                  {demoLabel}
                </span>
              )}
              <span data-testid="daily-loop-badge" className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 border ${doneToday ? "bg-emerald-500 text-white border-transparent" : "bg-white text-[#4E6B69] border-[#D3E4DE]"}`}>
                {doneToday ? `✓ 今日已打卡` : "今日待打卡"}{streak > 0 ? ` · 连续 ${streak} 天` : ""}
              </span>
            </div>
            {!isRail && (
              <p className="text-xs font-semibold text-muted-foreground mt-0.5 leading-relaxed">
                听原声示范，跟着大声跟读。
              </p>
            )}
          </div>
        </div>

        <Button
          size="sm"
          variant="ghost"
          onClick={handleNext}
          className="h-8 text-xs font-bold text-muted-foreground hover:text-foreground rounded-full px-3 gap-1.5 cursor-pointer border border-border/80 shrink-0"
        >
          <RotateCwIcon className="size-3.5" />
          <span>换一句 ({currentIndex + 1}/{totalCount})</span>
        </Button>
      </div>

      <div className={`${isRail ? "p-4" : "p-4 sm:p-5"} rounded-[14px] bg-[#F3FAF8] dark:bg-slate-800/60 border border-[#D3E4DE] dark:border-slate-700 mb-4`}>
        <div className={`flex flex-col ${isRail ? "" : "sm:flex-row sm:items-center"} justify-between gap-4`}>
          <div className="space-y-1.5 flex-1">
            {currentSentence.topic && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-700 border border-[#D3E4DE] text-[#0A5E5D] dark:text-amber-200">
                  {currentSentence.topic}
                </span>
              </div>
            )}
            <div className={`${isRail ? "text-[18px]" : "text-lg sm:text-xl"} font-bold text-[#123B3C] dark:text-slate-100 font-serif tracking-normal leading-snug`}>
              &ldquo;{currentSentence.text.split(/(\s+)/).map((part, i) =>
                  /^\s+$/.test(part) || !/[A-Za-z]/.test(part) ? (
                    <span key={i}>{part}</span>
                  ) : (
                    <button key={i} type="button" data-testid="daily-word" title="收藏到生词本"
                      onClick={() => handleCollectWord(part)}
                      className={`cursor-pointer rounded px-0.5 -mx-0.5 hover:bg-[#0F7B7A]/10 ${collected.has(part.replace(/[^A-Za-z'-]/g, "").toLowerCase()) ? "text-emerald-600 underline decoration-emerald-400 underline-offset-4" : ""}`}>
                      {part}
                    </button>
                  )
                )}&rdquo;
            </div>
            {variant === "pronunciation" && ipa && (
              <div className="ipa text-base sm:text-lg font-normal text-[#4E6B69] dark:text-amber-200/80 tracking-wide font-sans">
                {ipa}
              </div>
            )}
            <div className="text-sm font-bold text-muted-foreground">
              {currentSentence.translation}
            </div>
          </div>

          <Button
            size="sm"
            onClick={handlePlayAudio}
            className={`rounded-xl shrink-0 cursor-pointer h-11 px-5 font-black text-xs transition-all shadow-xs border-2 ${isRail ? "w-full" : ""} ${
              isPlaying
                ? "border-primary text-primary animate-pulse bg-primary/10"
                : "bg-white hover:bg-primary/5 text-foreground border-border"
            }`}
          >
            <Volume2Icon className="size-4 mr-1.5 text-primary" />
            <span>{isPlaying ? "播放中…" : "听原声"}</span>
          </Button>
        </div>
      </div>

      {variant === "pronunciation" ? (
        <div className="space-y-5">
          {/* 录音按钮：点按开弹窗 */}
          <div className="flex flex-col items-center justify-center">
            <div
              className="sb-record"
              onClick={handleStartAssessment}
            >
              <button
                type="button"
                className="btn"
                title="开始跟读"
                aria-label="开始跟读"
              >
                <MicIcon className="size-8 text-[#123B3C] stroke-[2.2]" />
              </button>
              <span>开始跟读</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs font-bold text-muted-foreground pt-3 border-t border-sand-border/40">
            <CheckCircle2Icon className="size-4 text-emerald-500 shrink-0" />
            <span>{demoLabel}</span>
          </div>
        </div>
      ) : (
        <div className={`flex flex-col ${isRail ? "items-stretch" : "sm:flex-row items-stretch sm:items-center"} justify-between gap-3`}>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#4E6B69]">
            <CheckCircle2Icon className="size-4 text-[#0F7B7A] shrink-0" />
            <span>{demoLabel} · AI 逐词打分</span>
          </div>

          <Button
            size="sm"
            data-testid="daily-sentence-cta"
            onClick={handleStartAssessment}
            className={`w-full ${isRail ? "" : "sm:w-auto"} h-10 px-5 font-bold rounded-[12px] gap-2 shadow-none transition-all cursor-pointer text-sm ${
              isRail
                ? "bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white border border-transparent"
                : "bg-[#E7F2EF] hover:bg-[#D3E4DE] text-[#0A5E5D] border border-[#0F7B7A]/35"
            }`}
          >
            <MicIcon className={`size-4 ${isRail ? "text-white" : "text-[#0F7B7A]"}`} />
            <span>跟读＋AI 纠错</span>
            <ArrowRightIcon className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
};
