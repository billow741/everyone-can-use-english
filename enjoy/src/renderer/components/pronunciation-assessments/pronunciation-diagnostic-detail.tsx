import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Volume2Icon,
  CheckCircle2Icon,
  AlertTriangleIcon,
  SparklesIcon,
  HelpCircleIcon,
  RepeatIcon,
  PlayIcon,
  FlameIcon,
  Share2Icon,
  CopyIcon,
  CheckIcon,
  AwardIcon,
  XIcon,
} from "lucide-react";
import { Button, Badge, toast } from "@renderer/components/ui";
import {
  getWordPhonetics,
  playStandardTts,
} from "@renderer/lib/phonetics-coach";
import { claimVoice, releaseVoice } from "@renderer/lib/single-voice";
import {
  analyzeAssessmentWords,
  WORD_PASS_THRESHOLD,
} from "@renderer/lib/assessment-analysis";
import {
  fetchWordIpa,
  getCachedWordIpa,
  WordIpaResult,
} from "@renderer/lib/ldoce-dictionary";
import { PitchContourOverlay } from "./pitch-contour-overlay";
import { ArticulatoryTongueVisualizer } from "./articulatory-tongue-visualizer";
import { TMM_CURATED_EXERCISES } from "@renderer/data/tmm-curated-exercises";

export const PronunciationDiagnosticDetail = (props: {
  words?: any[];
  referenceText?: string;
  recordingSrc?: string;
  teacherAudioSrc?: string;
  className?: string;
}) => {
  const { words = [], referenceText = "", recordingSrc, teacherAudioSrc, className = "" } = props;
  const navigate = useNavigate();
  const [playingWord, setPlayingWord] = useState<string | null>(null);
  const [playingSlowWord, setPlayingSlowWord] = useState<string | null>(null);
  const [playingMyAudio, setPlayingMyAudio] = useState<string | null>(null);
  const [playingSentence, setPlayingSentence] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeVisualizerPhoneme, setActiveVisualizerPhoneme] = useState<string | null>(null);

  const [ldoceMap, setLdoceMap] = useState<Record<string, WordIpaResult>>(() => {
    const initial: Record<string, WordIpaResult> = {};
    for (const item of words) {
      const clean = (item.word || "").replace(/[^a-zA-Z]/g, "").toLowerCase();
      if (clean) {
        const cached = getCachedWordIpa(clean);
        if (cached) initial[clean] = cached;
      }
    }
    return initial;
  });

  useEffect(() => {
    let isMounted = true;
    const cleanWords = Array.from(
      new Set(
        words
          .map((item) => (item.word || "").replace(/[^a-zA-Z]/g, "").toLowerCase())
          .filter(Boolean)
      )
    );

    cleanWords.forEach((clean) => {
      fetchWordIpa(clean, referenceText).then((res) => {
        if (isMounted && res) {
          setLdoceMap((prev) => {
            if (prev[clean] === res) return prev;
            return { ...prev, [clean]: res };
          });
        }
      });
    });

    return () => {
      isMounted = false;
    };
  }, [words, referenceText]);

  // 1. 结构化分析所有单词的发音状况与具体出错音素（共享分析逻辑，缺失分一律 null）
  const analyzedWords = analyzeAssessmentWords(words, { ldoceMap });

  const issueWords = analyzedWords.filter((w) => w.hasIssue);
  const excellentWords = analyzedWords.filter((w) => !w.hasIssue);

  // 匹配 44.1kHz 母语原声切片
  const tmmMatch = referenceText
    ? TMM_CURATED_EXERCISES.find(
        (ex) => ex.text.trim().toLowerCase() === referenceText.trim().toLowerCase()
      )
    : null;
  const effectiveTeacherAudio =
    teacherAudioSrc ||
    tmmMatch?.audioUrl ||
    `/api/ai/tts?text=${encodeURIComponent(referenceText)}&voice=en-GB-SoniaNeural&rate=-5%`;
  const isTmmNative = Boolean(
    effectiveTeacherAudio &&
      (effectiveTeacherAudio.includes("/tmm/") || effectiveTeacherAudio.includes("/tmm-dialogues/"))
  );
  const isNativeAudio = Boolean(effectiveTeacherAudio && !effectiveTeacherAudio.includes("/tts"));

  // 播放单词标准英音示范 (统一使用 GB 纯正英音)
  const handlePlayTts = async (text: string, isSlow: boolean = false) => {
    if (isSlow) {
      setPlayingSlowWord(text);
      await playStandardTts(text, {
        rate: "-30%",
        voice: "en-GB-SoniaNeural",
        onEnd: () => setPlayingSlowWord(null),
      });
    } else {
      setPlayingWord(text);
      await playStandardTts(text, {
        rate: "-10%",
        voice: "en-GB-SoniaNeural",
        onEnd: () => setPlayingWord(null),
      });
    }
  };

  // 播放整句示范：优先播放 44.1kHz 母语真人切片原声
  const handlePlaySentence = async () => {
    if (!referenceText) return;
    setPlayingSentence(true);
    if (isNativeAudio) {
      const audio = new Audio(effectiveTeacherAudio);
      let started = false;
      let fallbackDone = false;
      const doFallback = () => {
        if (fallbackDone || started || audio.currentTime > 0.05) {
          if (started) setPlayingSentence(false);
          return;
        }
        fallbackDone = true;
        releaseVoice(voiceToken);
        playStandardTts(referenceText, {
          rate: "-5%",
          voice: "en-GB-SoniaNeural",
          onEnd: () => setPlayingSentence(false),
        });
      };
      const voiceToken = claimVoice(`diag-sentence|${effectiveTeacherAudio}`, () => {
        try { audio.pause(); } catch {}
        setPlayingSentence(false);
      });
      if (!voiceToken) { setPlayingSentence(false); return; }
      audio.onplaying = () => { started = true; };
      audio.ontimeupdate = () => { if (audio.currentTime > 0.05) started = true; };
      audio.onended = () => { releaseVoice(voiceToken); setPlayingSentence(false); };
      audio.onerror = doFallback;
      audio.play().catch(doFallback);
    } else {
      await playStandardTts(referenceText, {
        rate: "-5%",
        voice: "en-GB-SoniaNeural",
        onEnd: () => setPlayingSentence(false),
      });
    }
  };

  // 播放学生录音切片
  const handlePlayMyRecording = (offset?: number, duration?: number, wordId?: string) => {
    if (!recordingSrc) return;
    setPlayingMyAudio(wordId || "my");

    const audio = new Audio(recordingSrc);
    if (typeof offset === "number" && typeof duration === "number" && duration > 0) {
      const startTime = offset / 1e7;
      const endTime = (offset + duration) / 1e7;
      audio.currentTime = startTime;
      const onTimeUpdate = () => {
        if (audio.currentTime >= endTime) {
          audio.pause();
          audio.removeEventListener("timeupdate", onTimeUpdate);
          setPlayingMyAudio(null);
        }
      };
      audio.addEventListener("timeupdate", onTimeUpdate);
    }

    audio.onended = () => setPlayingMyAudio(null);
    audio.onerror = () => setPlayingMyAudio(null);
    audio.play().catch(() => setPlayingMyAudio(null));
  };

  return (
    <div className={`space-y-4 my-6 ${className}`}>
      {/* 模块头部：明确的具象诊断标识 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent border border-amber-500/20">
        <div>
          <div className="flex items-center gap-2">
            <span className="size-6 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-xs font-bold shadow-xs">
              🎯
            </span>
            <h3 className="text-base font-bold text-foreground tracking-tight">
              敢敢发音具象诊断室 · 逐词逐音精准纠错
            </h3>
            {issueWords.length === 0 ? (
              <Badge className="bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold gap-1">
                <CheckCircle2Icon className="size-3" /> 暂无待纠词
              </Badge>
            ) : (
              <Badge variant="destructive" className="text-xs font-bold gap-1">
                <AlertTriangleIcon className="size-3" /> 待纠错 {issueWords.length} 词
              </Badge>
            )}
          </div>
          {issueWords.length === 0 && (
            <p className="text-xs text-muted-foreground mt-1 pl-8">
              {analyzedWords.length > 0 && analyzedWords.some((w) => typeof w.accuracy === "number")
                ? "本次发音清晰自然，未检测到需要重点纠偏的单词。"
                : "这次没测到有效数据，重新读一遍"}
            </p>
          )}
        </div>

        {/* 整句标准示范播放按钮 */}
        {referenceText && (
          <Button
            size="sm"
            variant="outline"
            className={`rounded-md text-xs gap-1.5 h-8 border-amber-500/40 bg-background/80 hover:bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold shrink-0 ${
              playingSentence ? "ring-2 ring-amber-500 bg-amber-500/20" : ""
            }`}
            onClick={handlePlaySentence}
          >
            <Volume2Icon
              className={`size-3.5 ${
                playingSentence ? "animate-bounce text-amber-600" : ""
              }`}
            />
            <span>
              {playingSentence
                ? "正在示范整句..."
                : isTmmNative
                ? "听外教母语原声 (44.1kHz)"
                : "听整句标准示范"}
            </span>
          </Button>
        )}
      </div>

      {/* 阶段三赋能：双轨语调走势叠图对比 (Pitch Contour Overlay) */}
      {recordingSrc && effectiveTeacherAudio && referenceText && (
        <PitchContourOverlay
          teacherAudioSrc={effectiveTeacherAudio}
          studentAudioSrc={recordingSrc}
          referenceText={referenceText}
          height={130}
        />
      )}

      {/* 核心板块 1：重点待纠错词与音标清单 */}
      {issueWords.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200 pl-1">
            <FlameIcon className="size-4 text-orange-500" />
            <span>需重点纠偏的单词及错音诊断：</span>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {issueWords.map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-card border-2 border-amber-500/30 shadow-xs hover:shadow-md transition-all"
              >
                {/* 单词标题、释义与打分 */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xl font-bold font-serif tracking-wide text-foreground">
                      {item.word}
                    </span>
                    {item.ipa && (
                      <span className="text-xs font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded-lg">
                        {item.ipa}
                      </span>
                    )}
                    {item.translation && (
                      <span className="text-xs text-muted-foreground">
                        ({item.translation})
                      </span>
                    )}
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                        item.errorType === "Omission" || typeof item.accuracy !== "number"
                          ? "bg-muted text-muted-foreground"
                          : item.accuracy >= WORD_PASS_THRESHOLD
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-red-500/15 text-red-700 dark:text-red-300"
                      }`}
                    >
                      {item.errorType === "Omission" || typeof item.accuracy !== "number"
                        ? "没读出来"
                        : `准确度: ${item.accuracy}分`}
                    </span>
                    {item.errorType !== "None" && item.errorTypeLabel && (
                      <Badge variant="outline" className="text-[11px] text-red-600 border-red-300">
                        {item.errorTypeLabel}
                      </Badge>
                    )}
                  </div>

                  {/* 发音示范按钮群 */}
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    <Button
                      size="sm"
                      className={`h-7 px-2.5 text-xs rounded-2xl gap-1 bg-[#0F7B7A] hover:bg-[#0c6665] text-white font-bold ${
                        playingWord === item.cleanWord ? "ring-2 ring-[#0F7B7A]/50" : ""
                      }`}
                      onClick={() => handlePlayTts(item.cleanWord, false)}
                    >
                      <Volume2Icon
                        className={`size-3 ${
                          playingWord === item.cleanWord ? "animate-bounce" : ""
                        }`}
                      />
                      <span>{playingWord === item.cleanWord ? "播放中..." : "听示范"}</span>
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      className={`h-7 px-2 text-xs rounded-2xl gap-0.5 text-muted-foreground hover:text-foreground ${
                        playingSlowWord === item.cleanWord ? "bg-muted font-bold" : ""
                      }`}
                      onClick={() => handlePlayTts(item.cleanWord, true)}
                      title="慢速慢听，便于仔细分辨口型与音标"
                    >
                      <span>🐢 慢速</span>
                    </Button>

                    {recordingSrc && item.offset > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className={`h-7 px-2 text-xs rounded-2xl gap-1 text-muted-foreground hover:text-foreground ${
                          playingMyAudio === item.cleanWord ? "bg-muted font-bold text-foreground" : ""
                        }`}
                        onClick={() =>
                          handlePlayMyRecording(item.offset, item.duration, item.cleanWord)
                        }
                      >
                        <PlayIcon className="size-3" />
                        <span>听我的</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* 逐音素剖析条：仅在有真实音素数据时展示 */}
                {item.phonemes.length > 0 && (
                  <div className="mb-3 p-3 rounded-md bg-muted/40 border border-border/50">
                    <div className="text-[11px] font-bold text-muted-foreground mb-2 flex items-center justify-between">
                      <span>音标分解诊断（标红即发音有偏差的音素）：</span>
                      <span className="text-[11px] text-muted-foreground">
                        达标（≥75） · 待改进（&lt;75）
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {item.phonemes.map((ph, pIdx) => {
                        const isBad = ph.isError;
                        return (
                          <div
                            key={pIdx}
                            className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-md border text-center transition-all ${
                              isBad
                                ? "bg-red-500/15 border-red-500/40 text-red-700 dark:text-red-300 ring-2 ring-red-500/20 shadow-xs"
                                : "bg-background border-border text-foreground/80"
                            }`}
                          >
                            <span className="font-mono text-sm font-bold">
                              /{ph.phoneme}/
                            </span>
                            <span
                              className={`text-[11px] font-bold mt-0.5 ${
                                isBad ? "text-red-600 dark:text-red-400 font-extrabold" : "text-muted-foreground"
                              }`}
                            >
                              {typeof ph.score === "number"
                                ? isBad
                                  ? `⚠️ ${ph.score}分`
                                  : `${ph.score}分`
                                : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 针对错音的具体口型与发音指导（漏读词与无音素证据低分词走词级提示卡） */}
                <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/20 space-y-1.5 text-xs text-amber-900 dark:text-amber-100">
                  {item.errorType === "Omission" ? (
                    <p className="leading-relaxed text-foreground/90 font-medium">
                      这个词没读出来。先听示范，跟着慢慢读一遍，把每个词都读完整
                    </p>
                  ) : item.wrongPhonemes.length > 0 ? (
                    item.wrongPhonemes.map((wp, wIdx) => (
                      <div key={wIdx} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 font-bold text-amber-800 dark:text-amber-200 flex-wrap">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 font-mono text-xs shrink-0">
                              /{wp.phoneme}/
                            </span>
                            <span className="break-words">{wp.guide.name} 发音指导：</span>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px] rounded-2xl border-amber-400/80 bg-background hover:bg-amber-500 hover:text-white text-amber-800 dark:text-amber-200 cursor-pointer font-bold gap-1 shrink-0 shadow-2xs"
                            onClick={() =>
                              setActiveVisualizerPhoneme(
                                activeVisualizerPhoneme === `${item.cleanWord}_${wp.phoneme}`
                                  ? null
                                  : `${item.cleanWord}_${wp.phoneme}`
                              )
                            }
                          >
                            <span>👄</span>
                            <span>
                              {activeVisualizerPhoneme === `${item.cleanWord}_${wp.phoneme}`
                                ? "收起发音动画"
                                : "查看发音动画"}
                            </span>
                          </Button>
                        </div>
                        {activeVisualizerPhoneme === `${item.cleanWord}_${wp.phoneme}` && (
                          <div className="pt-1.5 pb-1 animate-in fade-in zoom-in-[0.98] duration-200">
                            <ArticulatoryTongueVisualizer
                              phoneme={wp.phoneme}
                              word={item.cleanWord}
                              compact
                              onClose={() => setActiveVisualizerPhoneme(null)}
                              onStartAssessment={() =>
                                navigate(
                                  `/pronunciation_assessments/new?text=${encodeURIComponent(
                                    item.cleanWord || referenceText || ""
                                  )}`
                                )
                              }
                            />
                          </div>
                        )}
                        <p className="leading-relaxed pl-2 text-foreground/90">
                          💡 <span className="font-semibold">发音秘籍：</span>
                          {wp.guide.tip}
                        </p>
                        {wp.guide.mouthShape && (
                          <p className="pl-2 text-muted-foreground">
                            👄 <span className="font-semibold">口型要领：</span>
                            {wp.guide.mouthShape}
                          </p>
                        )}
                        {wp.guide.mistake && (
                          <p className="pl-2 text-red-600/90 dark:text-red-400">
                            ⚠️ <span className="font-semibold">常见误区：</span>
                            {wp.guide.mistake}
                          </p>
                        )}
                      </div>
                    ))
                  ) : (
                    <div>
                      <p className="font-bold text-amber-800 dark:text-amber-200 mb-1">
                        整词再练一遍
                      </p>
                      <p className="leading-relaxed text-foreground/90">
                        {item.coachingHint || "先听上面的标准示范，注意重音和节奏，跟着完整读出来。"}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 核心板块 2：发音达标单词微复习 */}
      {excellentWords.length > 0 && (
        <div className="p-3 rounded-xl bg-muted/20 border border-border/60">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
            <span className="flex items-center gap-1.5 font-medium">
              <CheckCircle2Icon className="size-3.5 text-emerald-600" />
              <span>发音达标单词 ({excellentWords.length} 词)：点击亦可听纯正示范</span>
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {excellentWords.map((item, idx) => (
              <Button
                key={idx}
                size="sm"
                variant="outline"
                className={`h-7 px-2.5 rounded-2xl text-xs gap-1.5 bg-background border-border/80 text-foreground hover:bg-muted ${
                  playingWord === item.cleanWord ? "ring-2 ring-emerald-500 bg-emerald-500/10 font-bold" : ""
                }`}
                onClick={() => handlePlayTts(item.cleanWord, false)}
              >
                <span className="font-serif">{item.word}</span>
                <span className="text-[11px] text-emerald-600 font-bold">
                  {typeof item.accuracy === "number" ? `${item.accuracy}分` : "—"}
                </span>
                <Volume2Icon className="size-3 text-muted-foreground" />
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* 核心板块 3：今日纠音成就打卡海报 (M4.1 裂变闭环) */}
      <div className="pt-2 flex items-center justify-between border-t border-border/60">
        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
          <AwardIcon className="size-4 text-amber-500" />
          <span>跟读进步看得见，一键生成微信打卡成果卡片</span>
        </div>
        <Button
          size="sm"
          onClick={() => setShowShareModal(true)}
          className="rounded-md bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold text-xs gap-1.5 shadow-xs"
        >
          <Share2Icon className="size-3.5" />
          <span>今日打卡成果</span>
        </Button>
      </div>

      {/* 打卡成果弹窗 */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-foreground">今日发音练习成就卡</h3>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 rounded-full"
                onClick={() => setShowShareModal(false)}
              >
                <XIcon className="size-4" />
              </Button>
            </div>

            <div className="rounded-xl p-4 bg-gradient-to-b from-amber-500/10 via-orange-500/5 to-transparent border border-amber-300/40 space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/qiaobao_sunny240.png"
                  alt="敢敢"
                  className="size-12 rounded-xl border border-amber-300 bg-white p-0.5"
                />
                <div>
                  <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                    SunnyBridge 阳光桥英语
                  </div>
                  <div className="text-sm font-black text-foreground">
                    SunnyBridge 发音练习记录
                  </div>
                </div>
              </div>

              <div className="bg-background/80 p-3 rounded-md border border-border/70">
                <div className="text-xs text-muted-foreground mb-1">今日挑战朗读英文：</div>
                <div className="text-sm font-bold font-serif text-foreground">
                  &ldquo;{referenceText}&rdquo;
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-background/80 p-2 rounded-md border border-border/60">
                  <div className="text-[10px] text-muted-foreground">总评单词</div>
                  <div className="text-base font-black text-foreground">{words.length} 词</div>
                </div>
                <div className="bg-background/80 p-2 rounded-md border border-border/60">
                  <div className="text-[10px] text-muted-foreground">发音达标</div>
                  <div className="text-base font-black text-emerald-600">{excellentWords.length} 词</div>
                </div>
                <div className="bg-background/80 p-2 rounded-md border border-border/60">
                  <div className="text-[10px] text-muted-foreground">掌握音标</div>
                  <div className="text-base font-black text-orange-600">
                    {Math.max(1, words.length * 3 - issueWords.length)} 个
                  </div>
                </div>
              </div>

              {issueWords.length > 0 && (
                <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-md border border-amber-200 dark:border-amber-900/40 flex items-center gap-2">
                  <SparklesIcon className="size-4 shrink-0 text-amber-500" />
                  <span>
                    今天重点练了 {issueWords.map((w) => w.word).join("、")}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Button
                className="w-full rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold gap-2 py-5 text-sm shadow-md"
                onClick={() => {
                  const shareText = `【SunnyBridge 阳光桥英语】今日完成《${referenceText}》跟读练习，可点击查看发音练习记录：https://app.sunnybridge.qzz.io/pronunciation_assessments`;
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(shareText);
                    setCopied(true);
                    toast.success("已复制到剪贴板。");
                    setTimeout(() => setCopied(false), 3000);
                  }
                }}
              >
                {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
                <span>{copied ? "已复制" : "复制打卡分享内容"}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
