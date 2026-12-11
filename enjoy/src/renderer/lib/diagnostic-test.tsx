/**
 * SunnyBridge 诊断测 A0/A1 最小可用骨架（2026-12-11，队列6①）
 * 规格依据：《总体规划-双核心与四级入口》决策2——每级入口第一课、只测不锁，
 * 轻诊断（听辨→单词朗读→句子朗读）出红/黄/绿问题画像，不达标不拦学；
 * 《新架构草稿-资源先行》——诊断测按级别 A0/A1 各一套，题源复用最小对立对与课内句子。
 * 题源（不编造）：听辨对立对取自 lib/phoneme-data.ts 的 minimalPair 数据；
 * A0 听音选词/朗读词取自 components/phonics/family-sample.tsx 的词族词表；
 * A1 句子取自 data/tmm-curated-exercises.ts 的 Level 1 课内句（含原配音）。
 * 朗读分只认真实评测分（复用牛津定级的 extractPlacementScore，模拟分不计）；
 * 跳过朗读不计分、不编分。结果只存本机（按用户分桶），未接发音档案
 * （archiveContext 尚无 diagnostic source，待后端契约扩 source 后再接）。
 * 判定阈值为骨架口径（对齐总体规划出口标准量级），待真实学员数据校准。
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  toast,
} from "@renderer/components/ui";
import {
  AwardIcon,
  CheckCircle2Icon,
  MicIcon,
  RefreshCwIcon,
  StethoscopeIcon,
  Volume2Icon,
} from "lucide-react";
import { usePronunciationCoach } from "@renderer/context/pronunciation-coach-context";
import { getPhonemeUserId } from "@renderer/lib/phoneme-cloud-sync";
import {
  AssessmentScorePanel,
  extractPlacementScore,
} from "@renderer/lib/oxford-c-phase";

export type DiagnosticLevel = "A0" | "A1";
export type DiagnosticBand = "green" | "yellow" | "red" | "untested";

export interface DiagnosticDimension {
  key: "listening" | "wordChoice" | "reading";
  label: string;
  /** 听辨/选词为答对率 0-100；朗读为真实评测均分；未测为 null */
  score: number | null;
  detail: string;
  band: DiagnosticBand;
}

export interface DiagnosticResult {
  level: DiagnosticLevel;
  dimensions: DiagnosticDimension[];
  recommendation: string;
  advice: string;
  at: number;
}

const STORAGE_BASE_KEY = "sb_diagnostic_v1";

export const readDiagnosticResult = (
  level: DiagnosticLevel
): DiagnosticResult | null => {
  try {
    const raw = localStorage.getItem(
      `${STORAGE_BASE_KEY}:${getPhonemeUserId()}:${level}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.level === level && Array.isArray(parsed.dimensions)) {
      return parsed as DiagnosticResult;
    }
  } catch (_) {}
  return null;
};

const writeDiagnosticResult = (result: DiagnosticResult) => {
  try {
    localStorage.setItem(
      `${STORAGE_BASE_KEY}:${getPhonemeUserId()}:${result.level}`,
      JSON.stringify(result)
    );
  } catch (_) {}
};

/* ================= 题目（固定卷骨架，后续可扩题库抽题） ================= */

interface DiagnosticQuestion {
  kind: "listen" | "wordChoice" | "read";
  dimension: DiagnosticDimension["key"];
  promptZh: string;
  focus: string;
  /** listen/wordChoice：要听的词；read：要读的词或句 */
  target: string;
  options?: string[];
  /** 示范音：课内句用原配音，其余走 TTS（同牛津定级口径） */
  audioUrl?: string;
}

const ttsUrl = (text: string) =>
  `https://app.sunnybridge.qzz.io/api/ai/tts?text=${encodeURIComponent(text)}&voice=en-GB-SoniaNeural&rate=-5%`;

const QUESTIONS: Record<DiagnosticLevel, DiagnosticQuestion[]> = {
  A0: [
    // 听辨：phoneme-data minimalPair（长短元音 / 短元音对立）
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "长短元音 /iː/–/ɪ/", target: "ship", options: ["sheep", "ship"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "短元音 /æ/–/e/", target: "bad", options: ["bed", "bad"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "短元音 /ɑː/–/ʌ/", target: "hut", options: ["hot", "hut"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "长短元音 /iː/–/ɪ/", target: "seat", options: ["seat", "sit"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "短元音 /æ/–/e/", target: "man", options: ["men", "man"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "长短元音 /ʊ/–/uː/", target: "look", options: ["look", "Luke"] },
    // 听音选词：词族词表（拼读认词）
    { kind: "wordChoice", dimension: "wordChoice", promptZh: "听一听，选出你听到的词的拼写", focus: "-at 词族", target: "cat", options: ["cat", "cap", "can"] },
    { kind: "wordChoice", dimension: "wordChoice", promptZh: "听一听，选出你听到的词的拼写", focus: "-ig 词族", target: "pig", options: ["big", "pig", "dig"] },
    { kind: "wordChoice", dimension: "wordChoice", promptZh: "听一听，选出你听到的词的拼写", focus: "-un 词族", target: "sun", options: ["sit", "sip", "sun"] },
    { kind: "wordChoice", dimension: "wordChoice", promptZh: "听一听，选出你听到的词的拼写", focus: "-ed 词族", target: "bed", options: ["bad", "bed", "bag"] },
    { kind: "wordChoice", dimension: "wordChoice", promptZh: "听一听，选出你听到的词的拼写", focus: "-ish 词族", target: "fish", options: ["dish", "wish", "fish"] },
    { kind: "wordChoice", dimension: "wordChoice", promptZh: "听一听，选出你听到的词的拼写", focus: "-ake 词族", target: "cake", options: ["cake", "cap", "cat"] },
    // 单词朗读：词族词，查词尾完整（A0 出口标准）
    { kind: "read", dimension: "reading", promptZh: "读出这个词，注意把词尾读完整", focus: "词尾 /t/", target: "cat" },
    { kind: "read", dimension: "reading", promptZh: "读出这个词，注意把词尾读完整", focus: "词尾 /g/", target: "pig" },
    { kind: "read", dimension: "reading", promptZh: "读出这个词，注意把词尾读完整", focus: "词尾 /n/", target: "sun" },
    { kind: "read", dimension: "reading", promptZh: "读出这个词，注意把词尾读完整", focus: "词尾 /ʃ/", target: "fish" },
  ],
  A1: [
    // 听辨：/θ/、/v/、长短元音、词尾鼻音（A1 发音目标）
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "/θ/–/s/", target: "think", options: ["think", "sink"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "/f/–/v/", target: "van", options: ["fan", "van"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "/v/–/w/", target: "vest", options: ["vest", "west"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "长短元音 /iː/–/ɪ/", target: "sheep", options: ["ship", "sheep"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "/l/–/r/", target: "right", options: ["light", "right"] },
    { kind: "listen", dimension: "listening", promptZh: "听一听，你听到的是哪个词？", focus: "词尾 /n/–/ŋ/", target: "thin", options: ["thin", "thing"] },
    // 单词朗读：/v/、/θ/、长元音+词尾
    { kind: "read", dimension: "reading", promptZh: "读出这个词，注意把词尾读完整", focus: "/v/ + 词尾 /n/", target: "van" },
    { kind: "read", dimension: "reading", promptZh: "读出这个词，注意把词尾读完整", focus: "/θ/ + 词尾 /k/", target: "think" },
    { kind: "read", dimension: "reading", promptZh: "读出这个词，注意把词尾读完整", focus: "长元音 /iː/ + 词尾 /p/", target: "sheep" },
    // 句子朗读：TMM Level 1 课内句（原配音，id 见注释）
    { kind: "read", dimension: "reading", promptZh: "听一听示范，再跟读这句话", focus: "课内句 dlg-D004-M01-005-2-01", target: "Do you have a dog, Mia?", audioUrl: "https://app.sunnybridge.qzz.io/assets/tmm-dialogues/audio/sb-m01-005-2-01.mp3" },
    { kind: "read", dimension: "reading", promptZh: "听一听示范，再跟读这句话", focus: "课内句 dlg-D004-M01-004-07", target: "We're in the same class.", audioUrl: "https://app.sunnybridge.qzz.io/assets/tmm-dialogues/audio/sb-m01-004-07.mp3" },
    { kind: "read", dimension: "reading", promptZh: "听一听示范，再跟读这句话", focus: "课内句 dlg-D004-M01-005-2-20", target: "My favorite animal is the giraffe.", audioUrl: "https://app.sunnybridge.qzz.io/assets/tmm-dialogues/audio/sb-m01-005-2-20.mp3" },
  ],
};

/* ================= 判定（骨架阈值，待真实数据校准） ================= */

const bandForRate = (rate: number): DiagnosticBand =>
  rate >= 85 ? "green" : rate >= 60 ? "yellow" : "red";
const bandForReading = (score: number): DiagnosticBand =>
  score >= 75 ? "green" : score >= 60 ? "yellow" : "red";

export const computeDiagnosticResult = (
  level: DiagnosticLevel,
  correct: Record<string, { right: number; total: number }>,
  readScores: number[]
): DiagnosticResult => {
  const dimensions: DiagnosticDimension[] = [];
  const rateDim = (
    key: DiagnosticDimension["key"],
    label: string
  ): DiagnosticDimension | null => {
    const c = correct[key];
    if (!c || c.total === 0) return null;
    const rate = Math.round((c.right / c.total) * 100);
    return {
      key,
      label,
      score: rate,
      detail: `答对 ${c.right}/${c.total} 题`,
      band: bandForRate(rate),
    };
  };
  const listening = rateDim("listening", "听辨");
  if (listening) dimensions.push(listening);
  const wordChoice = rateDim("wordChoice", "听音选词");
  if (wordChoice) dimensions.push(wordChoice);
  const readingAvg =
    readScores.length > 0
      ? Math.round(readScores.reduce((a, b) => a + b, 0) / readScores.length)
      : null;
  dimensions.push({
    key: "reading",
    label: level === "A0" ? "单词朗读" : "朗读",
    score: readingAvg,
    detail:
      readingAvg === null
        ? "本次未测（跳过不计分）"
        : `真实评测 ${readScores.length} 项均分`,
    band: readingAvg === null ? "untested" : bandForReading(readingAvg),
  });

  let recommendation: string;
  let advice: string;
  if (level === "A0") {
    const l = listening?.score ?? 0;
    const w = wordChoice?.score ?? 0;
    if (l >= 85 && w >= 85 && (readingAvg === null || readingAvg >= 75)) {
      recommendation = "建议从 A1 初级起步";
      advice = "听辨和拼读认词已达 A0 出口量级，可以去情景对话 A1 课程开始学，音素卡留作查漏。";
    } else if (l >= 60 && w >= 60) {
      recommendation = "建议从 A0 自然拼读后段起步";
      advice = "基础已立住，重点补短元音对立听辨和词尾完整，词族练习里多跟读。";
    } else {
      recommendation = "建议从 A0 自然拼读起步";
      advice = "先把 39 个音素和词族拼读打牢，再进入对话课，进步会更稳。";
    }
  } else {
    const l = listening?.score ?? 0;
    if (readingAvg === null) {
      recommendation =
        l >= 85 ? "听辨已达标，朗读待补测" : "建议从 A1 初级起步";
      advice = "这次没有朗读分，不下完整结论；方便时补测朗读，再确认是否可进 A2。";
    } else if (l >= 85 && readingAvg >= 80) {
      recommendation = "A1 已达标，可试 A2 中级";
      advice = "听辨与朗读均达 A1 出口量级，可以开始 A2 对话课，留意词尾 -ed/-s。";
    } else if (l >= 60 && readingAvg >= 60) {
      recommendation = "建议继续 A1 初级";
      advice = "重点练 /θ/、/v/、长短元音和词尾完整，对话课跟读是主战场。";
    } else {
      recommendation = "建议先回 A0 补拼读，再进 A1";
      advice = "听辨或朗读还在起步段，先用音素卡和词族把声音立住，不拦学、随时可回来。";
    }
  }
  return { level, dimensions, recommendation, advice, at: Date.now() };
};

/* ================= 弹窗流程 ================= */

const BAND_STYLE: Record<DiagnosticBand, { dot: string; text: string; label: string }> = {
  green: { dot: "bg-[#3FA46A]", text: "text-[#2E7D52]", label: "达标" },
  yellow: { dot: "bg-[#E8930C]", text: "text-[#96690A]", label: "接近" },
  red: { dot: "bg-[#D9553F]", text: "text-[#B23A28]", label: "待加强" },
  untested: { dot: "bg-[#B9C6C2]", text: "text-[#4E6B69]", label: "未测" },
};

export const DiagnosticDialog = ({
  level,
  open,
  onClose,
  onSaved,
}: {
  level: DiagnosticLevel;
  open: boolean;
  onClose: () => void;
  onSaved?: (result: DiagnosticResult) => void;
}) => {
  const { openAssessment } = usePronunciationCoach();
  const questions = useMemo(() => QUESTIONS[level], [level]);
  const [step, setStep] = useState<"intro" | "quiz" | "result">("intro");
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [lastScore, setLastScore] = useState<number | null>(null);
  const [result, setResult] = useState<DiagnosticResult | null>(null);
  const correctRef = useRef<Record<string, { right: number; total: number }>>({});
  const readScoresRef = useRef<number[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const reset = () => {
    setStep("intro");
    setIdx(0);
    setPicked(null);
    setNotice("");
    setLastScore(null);
    setResult(null);
    correctRef.current = {};
    readScoresRef.current = [];
  };

  useEffect(() => {
    if (open) reset();
    else if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, level]);

  const current = questions[idx];

  const playDemo = (q: DiagnosticQuestion) => {
    try {
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(q.audioUrl || ttsUrl(q.target));
      audioRef.current = audio;
      audio.play().catch(() =>
        toast.info("示范音播放失败，请检查网络后重试")
      );
    } catch (_) {
      toast.info("示范音播放失败，请检查网络后重试");
    }
  };

  const advance = () => {
    setPicked(null);
    setNotice("");
    setLastScore(null);
    if (idx + 1 < questions.length) {
      setIdx(idx + 1);
    } else {
      const finalResult = computeDiagnosticResult(
        level,
        correctRef.current,
        readScoresRef.current
      );
      writeDiagnosticResult(finalResult);
      setResult(finalResult);
      setStep("result");
      onSaved?.(finalResult);
    }
  };

  const pickOption = (option: string) => {
    if (picked !== null || !current) return;
    setPicked(option);
    const bucket =
      correctRef.current[current.dimension] || { right: 0, total: 0 };
    bucket.total += 1;
    if (option === current.target) bucket.right += 1;
    correctRef.current[current.dimension] = bucket;
    window.setTimeout(advance, 650);
  };

  const startReading = () => {
    if (!current) return;
    setNotice("");
    openAssessment({
      referenceText: current.target,
      audioUrl: current.audioUrl || ttsUrl(current.target),
      source: "custom",
      contextTitle: `${level} 诊断测`,
      stayInPlace: true,
      quotaExempt: true,
      onSuccess: (assessment: any) => {
        const score = extractPlacementScore(assessment);
        if (score === null) {
          setNotice(
            "这次没有拿到真实评测分（可能是模拟评测或识别不可用），不计入诊断，请再读一次或跳过。"
          );
          return;
        }
        readScoresRef.current = [...readScoresRef.current, score];
        // 先停留显示本次分数，用户点「下一题」再推进
        setLastScore(score);
      },
      onCancel: () => {
        setNotice("已取消本次朗读，可以听一听示范再试，或跳过（跳过不计分）。");
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg w-[94vw] max-h-[92dvh] overflow-y-auto rounded-[20px] p-5 sm:p-6 bg-surface border border-hairline shadow-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black text-ink">
            <StethoscopeIcon className="size-5 text-primary" aria-hidden="true" />
            {level} 级别诊断测
          </DialogTitle>
          <DialogDescription className="text-xs text-ink-muted">
            只测不锁：结果只用来推荐起点，不达标不拦学。
          </DialogDescription>
        </DialogHeader>

        {step === "intro" && (
          <div className="space-y-4" data-testid="diagnostic-intro">
            <p className="text-sm text-ink leading-relaxed">
              {level === "A0"
                ? "共 16 题：听辨 6 题、听音选词 6 题、单词朗读 4 个，大约 3 分钟。"
                : "共 12 题：听辨 6 题、单词朗读 3 个、句子朗读 3 句，大约 4 分钟。"}
              朗读题需要麦克风，也可以跳过——跳过不计分，不会编造分数。
            </p>
            <Button
              type="button"
              data-testid="diagnostic-start-btn"
              onClick={() => setStep("quiz")}
              className="w-full min-h-[48px] rounded-[14px] font-black bg-[#F2A93B] hover:bg-[#E0A02E] text-[#123B3C]"
            >
              开始诊断
            </Button>
          </div>
        )}

        {step === "quiz" && current && (
          <div className="space-y-4" data-testid="diagnostic-quiz">
            <div className="flex items-center justify-between text-[11px] font-black text-ink-muted">
              <span>
                第 {idx + 1} / {questions.length} 题
              </span>
              <span>{current.kind === "read" ? "朗读" : "听辨"}</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#E7F2EF] overflow-hidden">
              <div
                className="h-full bg-[#0F7B7A] transition-all"
                style={{ width: `${((idx + 1) / questions.length) * 100}%` }}
              />
            </div>
            <p className="text-sm font-bold text-ink">{current.promptZh}</p>

            {current.kind !== "read" && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="diagnostic-play-btn"
                  onClick={() => playDemo(current)}
                  className="min-h-[48px] px-5 rounded-[14px] font-black border-hairline"
                >
                  <Volume2Icon className="size-5 mr-2" aria-hidden="true" />
                  播放发音
                </Button>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(current.options || []).map((option) => {
                    const isPicked = picked === option;
                    const isRight = option === current.target;
                    return (
                      <button
                        key={option}
                        type="button"
                        data-testid="diagnostic-option"
                        onClick={() => pickOption(option)}
                        className={`min-h-[52px] rounded-[14px] border px-4 text-lg font-black transition-colors ${
                          picked === null
                            ? "border-hairline bg-white text-ink hover:border-[#0F7B7A]"
                            : isRight
                              ? "border-[#3FA46A] bg-[#EAF5EE] text-[#2E7D52]"
                              : isPicked
                                ? "border-[#D9553F] bg-[#FBEDEA] text-[#B23A28]"
                                : "border-hairline bg-white text-ink-muted"
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {current.kind === "read" && (
              <>
                <div
                  data-testid="diagnostic-read-target"
                  className="rounded-[14px] border border-hairline bg-white px-4 py-5 text-center text-2xl font-black text-ink"
                >
                  {current.target}
                </div>
                {notice && (
                  <p className="text-xs font-bold text-[#96690A]" data-testid="diagnostic-notice">
                    {notice}
                  </p>
                )}
                {lastScore !== null ? (
                  <AssessmentScorePanel
                    score={lastScore}
                    nextLabel={
                      idx + 1 < questions.length ? "下一题" : "查看诊断结果"
                    }
                    onNext={advance}
                  />
                ) : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="diagnostic-demo-btn"
                    onClick={() => playDemo(current)}
                    className="min-h-[48px] px-4 rounded-[14px] font-black border-hairline"
                  >
                    <Volume2Icon className="size-5 mr-2" aria-hidden="true" />
                    听示范
                  </Button>
                  <Button
                    type="button"
                    data-testid="diagnostic-read-btn"
                    onClick={startReading}
                    className="min-h-[48px] px-5 rounded-[14px] font-black bg-[#F2A93B] hover:bg-[#E0A02E] text-[#123B3C]"
                  >
                    <MicIcon className="size-5 mr-2" aria-hidden="true" />
                    跟读评测
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    data-testid="diagnostic-skip-btn"
                    onClick={advance}
                    className="min-h-[48px] px-4 rounded-[14px] font-bold text-ink-muted"
                  >
                    跳过
                  </Button>
                </div>
                )}
              </>
            )}
          </div>
        )}

        {step === "result" && result && (
          <div className="space-y-4" data-testid="diagnostic-result">
            <div className="text-center space-y-1">
              <AwardIcon className="size-10 mx-auto text-[#96690A]" aria-hidden="true" />
              <h3 className="text-lg font-black text-ink">{result.recommendation}</h3>
              <p className="text-xs text-ink-muted leading-relaxed">{result.advice}</p>
            </div>
            <div className="space-y-2">
              {result.dimensions.map((dim) => {
                const style = BAND_STYLE[dim.band];
                return (
                  <div
                    key={dim.key}
                    className="flex items-center justify-between rounded-[14px] border border-hairline bg-white px-4 py-3"
                  >
                    <span className="flex items-center gap-2 text-sm font-black text-ink">
                      <span className={`size-2.5 rounded-full ${style.dot}`} />
                      {dim.label}
                      <span className={`text-[11px] ${style.text}`}>{style.label}</span>
                    </span>
                    <span className="text-xs font-bold text-ink-muted">
                      {dim.score === null ? dim.detail : `${dim.score} 分 · ${dim.detail}`}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              结果已存本机。判定阈值为骨架口径，后续用真实学员数据校准；只测不锁，任何级别都可以直接学。
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                data-testid="diagnostic-retest-btn"
                onClick={reset}
                className="min-h-[48px] px-4 rounded-[14px] font-black border-hairline"
              >
                <RefreshCwIcon className="size-4 mr-2" aria-hidden="true" />
                再测一次
              </Button>
              <Button
                type="button"
                data-testid="diagnostic-done-btn"
                onClick={onClose}
                className="flex-1 min-h-[48px] rounded-[14px] font-black bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white"
              >
                <CheckCircle2Icon className="size-5 mr-2" aria-hidden="true" />
                知道了
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
