/**
 * 牛津分级阅读 C 期先行部分（2026-12-11，规格 stories-expert-review/C-spec-2026-12-11.md）
 * 隔离新文件：书架分页续批哨兵 / 试读定级 / 理解题框架。
 * 主文件 stories.tsx 只做接线，不承载本期逻辑。
 */
import { useEffect, useMemo, useRef, useState } from "react";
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
  ChevronRightIcon,
  CompassIcon,
  LightbulbIcon,
  MicIcon,
  RefreshCwIcon,
  Volume2Icon,
} from "lucide-react";
import quizPilotData from "./oxford-quiz-pilot.json";
import { playSingleAudio } from "./single-voice";

/* ================= 通用类型（结构化，避免与 stories.tsx 循环依赖） ================= */

export interface CPhaseBookLike {
  id: string;
  title: string;
  stageId: string;
  sentenceEn?: string;
  pages?: Array<{ page: number; sentenceEn?: string; sentenceZh?: string }>;
}

export const SHELF_PAGE_SIZE = 24;

/* ================= 1. 书架分页续批（IntersectionObserver + 按钮） ================= */

export const ShelfLoadMore = ({
  shown,
  total,
  onLoadMore,
}: {
  shown: number;
  total: number;
  onLoadMore: () => void;
}) => {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;
  const hasMore = shown < total;
  // 首屏不链式续批：用户滚动后才启用 IO 自动续批（按钮始终可用），保证首批 24 本稳定
  const [userScrolled, setUserScrolled] = useState(false);
  useEffect(() => {
    if (userScrolled) return;
    const mark = () => setUserScrolled(true);
    window.addEventListener("scroll", mark, { passive: true, capture: true });
    window.addEventListener("wheel", mark, { passive: true });
    window.addEventListener("touchmove", mark, { passive: true });
    return () => {
      window.removeEventListener("scroll", mark, { capture: true });
      window.removeEventListener("wheel", mark);
      window.removeEventListener("touchmove", mark);
    };
  }, [userScrolled]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || !userScrolled || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onLoadMoreRef.current();
        }
      },
      { rootMargin: "480px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, shown, userScrolled]);

  if (!hasMore) return null;
  return (
    <div
      ref={sentinelRef}
      data-testid="shelf-load-more"
      className="flex flex-col items-center gap-2 py-4"
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-testid="shelf-load-more-btn"
        onClick={onLoadMore}
        className="min-h-[44px] h-11 px-5 rounded-md font-bold border-hairline hover:border-primary hover:bg-surface-muted cursor-pointer"
      >
        加载更多绘本
      </Button>
      <span className="text-[11px] font-bold text-ink-muted tabular-nums">
        已显示 {shown} / 共 {total} 册
      </span>
    </div>
  );
};

/* ================= 3. 理解题框架（试点 3 本静态数据） ================= */

export interface OxfordQuizQuestion {
  questionEn: string;
  questionZh: string;
  options: Array<{ text: string; zh: string }>;
  answerIndex: number;
  /** 阅读器精读模式显示序页码（跳过无句页后） */
  page: number;
  sourcePage?: number;
}

export interface OxfordQuizBook {
  title: string;
  questions: OxfordQuizQuestion[];
}

const QUIZ_BOOKS = (quizPilotData as { books: Record<string, OxfordQuizBook> }).books;

export const getOxfordQuiz = (bookId?: string | null): OxfordQuizBook | null => {
  if (!bookId) return null;
  const quiz = QUIZ_BOOKS[bookId];
  return quiz && quiz.questions.length > 0 ? quiz : null;
};

export const OxfordQuizDialog = ({
  bookId,
  bookTitle,
  open,
  onClose,
}: {
  bookId: string | null;
  bookTitle: string;
  open: boolean;
  onClose: () => void;
}) => {
  const quiz = getOxfordQuiz(bookId);
  // 每题状态：null 未答 / 选项下标（答对锁定，答错可重试）
  const [picked, setPicked] = useState<Array<number | null>>([]);
  const [wrongTried, setWrongTried] = useState<Array<number[]>>([]);

  useEffect(() => {
    if (open && quiz) {
      setPicked(quiz.questions.map((): number | null => null));
      setWrongTried(quiz.questions.map((): number[] => []));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bookId]);

  const correctCount = quiz
    ? quiz.questions.filter((q, i) => picked[i] === q.answerIndex).length
    : 0;
  const allCorrect = Boolean(quiz) && correctCount === quiz?.questions.length;

  useEffect(() => {
    if (allCorrect) {
      document
        .querySelector('[data-testid="quiz-complete"]')
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [allCorrect]);

  if (!quiz) return null;

  const handlePick = (qIdx: number, optIdx: number) => {
    const q = quiz.questions[qIdx];
    if (picked[qIdx] === q.answerIndex) return; // 已答对锁定
    if (optIdx === q.answerIndex) {
      setPicked((prev) => prev.map((v, i) => (i === qIdx ? optIdx : v)));
    } else {
      setWrongTried((prev) =>
        prev.map((arr, i) =>
          i === qIdx && !arr.includes(optIdx) ? [...arr, optIdx] : arr
        )
      );
      setPicked((prev) => prev.map((v, i) => (i === qIdx ? optIdx : v)));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg w-[94vw] max-h-[92dvh] overflow-y-auto rounded-[20px] p-5 sm:p-6 bg-surface border border-hairline shadow-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black text-ink">
            <LightbulbIcon className="size-5 text-primary" aria-hidden="true" />
            小问题 · 《{bookTitle}》
          </DialogTitle>
          <DialogDescription className="text-xs text-ink-muted">
            读完来答 3 道小题，答错了可以回看那一页再试一次。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5" data-testid="oxford-quiz">
          {quiz.questions.map((q, qIdx) => {
            const isCorrect = picked[qIdx] === q.answerIndex;
            const showHint =
              picked[qIdx] !== null && !isCorrect;
            return (
              <div key={qIdx} className="space-y-2" data-testid={`quiz-q-${qIdx}`}>
                <p className="text-sm font-black text-ink leading-relaxed">
                  {qIdx + 1}. {q.questionEn}
                  {q.questionZh ? (
                    <span className="block text-xs font-bold text-ink-muted mt-0.5">
                      {q.questionZh}
                    </span>
                  ) : null}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, optIdx) => {
                    const isPicked = picked[qIdx] === optIdx;
                    const isWrongPick =
                      (wrongTried[qIdx] || []).includes(optIdx) && !isCorrect;
                    const stateClass =
                      isCorrect && isPicked
                        ? "border-primary bg-primary/15 text-ink font-black"
                        : isWrongPick
                          ? "border-destructive/50 bg-destructive/5 text-ink-muted line-through decoration-destructive/50"
                          : "border-hairline bg-canvas hover:border-primary/60 text-ink";
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        data-testid={`quiz-q-${qIdx}-opt-${optIdx}`}
                        disabled={isCorrect}
                        onClick={() => handlePick(qIdx, optIdx)}
                        className={`w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-md border text-sm font-bold transition-all cursor-pointer disabled:cursor-default disabled:opacity-100 ${stateClass}`}
                      >
                        <span className="mr-2 font-black">
                          {String.fromCharCode(65 + optIdx)}.
                        </span>
                        {opt.text}
                        {opt.zh ? (
                          <span className="block text-[11px] font-semibold text-ink-muted mt-0.5 pl-6">
                            {opt.zh}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {isCorrect ? (
                  <p className="flex items-center gap-1.5 text-xs font-bold text-primary">
                    <CheckCircle2Icon className="size-4" aria-hidden="true" />
                    答对啦！
                  </p>
                ) : showHint ? (
                  <p
                    className="text-xs font-bold text-destructive"
                    data-testid={`quiz-q-${qIdx}-hint`}
                  >
                    再想想，可以回看精读第 {q.page} 页找找答案，然后重新选一次。
                  </p>
                ) : null}
              </div>
            );
          })}

          {allCorrect ? (
            <div
              data-testid="quiz-complete"
              className="flex flex-col items-center gap-2 rounded-xl bg-primary/10 border border-primary/30 px-4 py-5 text-center"
            >
              <AwardIcon className="size-8 text-primary" aria-hidden="true" />
              <p className="text-base font-black text-ink">3 道题全答对，太棒了！</p>
              <p className="text-xs font-bold text-ink-muted">
                你已经读懂《{bookTitle}》啦。
              </p>
              <Button
                type="button"
                size="sm"
                onClick={onClose}
                className="mt-1 min-h-[44px] h-11 px-5 rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-bold cursor-pointer"
              >
                完成
              </Button>
            </div>
          ) : (
            <p className="text-center text-[11px] font-bold text-ink-muted tabular-nums">
              已答对 {correctCount} / {quiz.questions.length} 题
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ================= 2. 试读定级 ================= */

export interface PlacementResult {
  /** 展示文案，如「学校版 Stage 4」/「家庭版 L2/L3」 */
  levelLabel: string;
  series: "home" | "school";
  stageId: string;
  scores: number[];
  passed: boolean[];
  at: number;
}

const PLACEMENT_BASE_KEY = "sb_oxford_placement_v1";
const PLACEMENT_HINT_BASE_KEY = "sb_oxford_placement_hint_v1";
export const PLACEMENT_PASS_SCORE = 75;

export const readPlacementResult = (uid: string): PlacementResult | null => {
  try {
    const raw = localStorage.getItem(`${PLACEMENT_BASE_KEY}:${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.levelLabel === "string" && parsed.stageId) {
      return parsed as PlacementResult;
    }
  } catch (_) {}
  return null;
};

const writePlacementResult = (uid: string, result: PlacementResult) => {
  try {
    localStorage.setItem(`${PLACEMENT_BASE_KEY}:${uid}`, JSON.stringify(result));
  } catch (_) {}
};

export const isPlacementHintDismissed = (uid: string): boolean => {
  try {
    return localStorage.getItem(`${PLACEMENT_HINT_BASE_KEY}:${uid}`) === "1";
  } catch (_) {
    return true;
  }
};

export const dismissPlacementHint = (uid: string) => {
  try {
    localStorage.setItem(`${PLACEMENT_HINT_BASE_KEY}:${uid}`, "1");
  } catch (_) {}
};

/** 定级算法（骨架口径，阈值待 Roger 确认）：每句校准分 ≥75 通过 */
export const computePlacement = (
  scores: number[]
): Omit<PlacementResult, "scores" | "passed" | "at"> & { passed: boolean[] } => {
  const passed = scores.map((s) => s >= PLACEMENT_PASS_SCORE);
  if (passed[0] && passed[1] && passed[2]) {
    return { levelLabel: "学校版 Stage 7", series: "school", stageId: "school/07", passed };
  }
  if (passed[0] && passed[1]) {
    return { levelLabel: "学校版 Stage 4", series: "school", stageId: "school/04", passed };
  }
  if (passed[0]) {
    return { levelLabel: "家庭版 L2/L3", series: "home", stageId: "home/02", passed };
  }
  return { levelLabel: "家庭版 L1", series: "home", stageId: "home/01", passed };
};

interface PlacementSentence {
  stageId: string;
  stageLabel: string;
  sentence: string;
  bookId: string;
  bookTitle: string;
  minWords: number;
  maxWords: number;
}

const PLACEMENT_STAGES: Array<{
  stageId: string;
  stageLabel: string;
  minWords: number;
  maxWords: number;
}> = [
  { stageId: "home/02", stageLabel: "家庭版 L2", minWords: 4, maxWords: 8 },
  { stageId: "school/04", stageLabel: "学校版 Stage 4", minWords: 7, maxWords: 12 },
  { stageId: "school/07", stageLabel: "学校版 Stage 7", minWords: 12, maxWords: 20 },
];

const cleanSentenceCandidate = (raw: string): string =>
  raw
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const isCleanPlacementSentence = (
  sentence: string,
  minWords: number,
  maxWords: number
): boolean => {
  const words = sentence.split(/\s+/).filter(Boolean);
  if (words.length < minWords || words.length > maxWords) return false;
  // 只留干净英文句：字母/空格/常见标点，首字母大写，句末标点，无全大写词（避开 OCR 脏文本）
  if (!/^[A-Z][A-Za-z'’ ,.!?\-"]+$/.test(sentence)) return false;
  if (!/[.!?]["']?$/.test(sentence)) return false;
  if (words.some((w) => w.length > 2 && w === w.toUpperCase() && /[A-Z]/.test(w))) {
    return false;
  }
  if (sentence.includes('"')) return false; // 避开对话引号句，朗读更干净
  return true;
};

const splitSentences = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => cleanSentenceCandidate(s))
    .filter(Boolean);

/** 从现有书数据选 3 句代表句（长度递增）；离线瘦目录无 pages 时回落 sentenceEn */
export const pickPlacementSentences = (
  books: CPhaseBookLike[]
): PlacementSentence[] => {
  const result: PlacementSentence[] = [];
  for (const stage of PLACEMENT_STAGES) {
    const stageBooks = books.filter((b) => b.stageId === stage.stageId);
    let found: PlacementSentence | null = null;
    for (const book of stageBooks) {
      const pageTexts = (book.pages || [])
        .map((p) => p.sentenceEn || "")
        .filter((t) => t.trim() && !t.trim().startsWith("[") && !t.trim().startsWith("【"));
      const candidates = [
        ...pageTexts.flatMap((t) => splitSentences(t)),
        ...splitSentences(book.sentenceEn || ""),
      ];
      const hit = candidates.find((s) =>
        isCleanPlacementSentence(s, stage.minWords, stage.maxWords)
      );
      if (hit) {
        found = {
          stageId: stage.stageId,
          stageLabel: stage.stageLabel,
          sentence: hit,
          bookId: book.id,
          bookTitle: book.title.replace(/^\[.*?\]\s*/, "").trim(),
          minWords: stage.minWords,
          maxWords: stage.maxWords,
        };
        break;
      }
    }
    if (found) result.push(found);
  }
  return result;
};

/** 从评测结果提取校准分；模拟分/缺分返回 null（不编分、不计数） */
export const extractPlacementScore = (assessment: any): number | null => {
  if (!assessment) return null;
  let result = assessment.result;
  if (typeof result === "string") {
    try {
      result = JSON.parse(result);
    } catch (_) {
      result = null;
    }
  }
  if (result?.evaluationSource === "simulated-fallback") return null;
  const score =
    typeof assessment.pronunciationScore === "number"
      ? assessment.pronunciationScore
      : typeof result?.pronunciationAssessment?.pronScore === "number"
        ? result.pronunciationAssessment.pronScore
        : null;
  if (score === null || Number.isNaN(score) || score <= 0) return null;
  return Math.round(score);
};

/** 评测回填后停留显示分数（诊断测/牛津定级共用）：大分数+达标判定+合格线，手动点下一题 */
export const AssessmentScorePanel = ({
  score,
  passScore = PLACEMENT_PASS_SCORE,
  nextLabel,
  onNext,
}: {
  score: number;
  passScore?: number;
  nextLabel: string;
  onNext: () => void;
}) => {
  const passed = score >= passScore;
  return (
    <div
      data-testid="assessment-score-panel"
      className={`rounded-[14px] border px-4 py-5 text-center space-y-2 ${
        passed
          ? "border-[#3FA46A] bg-[#EAF5EE]"
          : "border-[#E0A02E] bg-[#FDF3E0]"
      }`}
    >
      <p className="text-xs font-black text-ink-muted">本次得分</p>
      <p
        className={`text-5xl font-black tabular-nums leading-none ${
          passed ? "text-[#2E7D52]" : "text-[#96690A]"
        }`}
        data-testid="assessment-score-value"
      >
        {score}
        <span className="text-lg font-black ml-1">分</span>
      </p>
      <p className="text-sm font-black text-ink">
        {passed
          ? `达标！合格线 ${passScore} 分，读得很棒`
          : `还差 ${passScore - score} 分达标（合格线 ${passScore} 分），继续加油`}
      </p>
      <Button
        type="button"
        data-testid="assessment-score-next-btn"
        onClick={onNext}
        className="min-h-[48px] px-6 rounded-[14px] font-black bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white"
      >
        {nextLabel}
      </Button>
    </div>
  );
};

export const OxfordPlacementDialog = ({
  open,
  onClose,
  books,
  uid,
  openAssessment,
  onJumpToStage,
  onStartBook,
  onResultSaved,
}: {
  open: boolean;
  onClose: () => void;
  books: CPhaseBookLike[];
  uid: string;
  openAssessment: (options: any) => void;
  onJumpToStage: (result: PlacementResult) => void;
  onStartBook: (result: PlacementResult) => void;
  onResultSaved: (result: PlacementResult) => void;
}) => {
  const sentences = useMemo(
    () => (open ? pickPlacementSentences(books) : []),
    [open, books]
  );
  const [step, setStep] = useState<"intro" | "reading" | "result">("intro");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const [lastScore, setLastScore] = useState<number | null>(null);
  const [notice, setNotice] = useState<string>("");
  const [result, setResult] = useState<PlacementResult | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (open) {
      setStep("intro");
      setCurrentIdx(0);
      setScores([]);
      setLastScore(null);
      setNotice("");
      setResult(null);
    } else if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }, [open]);

  const current = sentences[currentIdx];

  const playDemo = (sentence: string) => {
    try {
      const url = `https://app.sunnybridge.qzz.io/api/ai/tts?text=${encodeURIComponent(sentence)}&voice=en-GB-SoniaNeural&rate=-5%`;
      const audio = playSingleAudio(url, {
        onError: () => toast.info("示范音播放失败，请检查网络后重试"),
      });
      audioRef.current = audio;
    } catch (_) {
      toast.info("示范音播放失败，请检查网络后重试");
    }
  };

  const startShadowing = () => {
    if (!current) return;
    setNotice("");
    openAssessment({
      referenceText: current.sentence,
      audioUrl: `https://app.sunnybridge.qzz.io/api/ai/tts?text=${encodeURIComponent(current.sentence)}&voice=en-GB-SoniaNeural&rate=-5%`,
      source: "story",
      stayInPlace: true,
      quotaExempt: true,
      contextTitle: `试读定级 · ${current.stageLabel}`,
      onSuccess: (assessment: any) => {
        const score = extractPlacementScore(assessment);
        if (score === null) {
          // 模拟分不计 / 识别不可用：不编分，留在本句重试
          setNotice("这次没有拿到真实评测分（可能是模拟评测或识别不可用），不计入定级，请再跟读一次。");
          return;
        }
        // 先停留显示本次分数，用户点「下一句/查看结果」再推进
        setLastScore(score);
        setNotice("");
      },
      onCancel: () => {
        setNotice("已取消本次跟读，可以听一听示范再试。");
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg w-[94vw] max-h-[92dvh] overflow-y-auto rounded-[20px] p-5 sm:p-6 bg-surface border border-hairline shadow-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black text-ink">
            <CompassIcon className="size-5 text-primary" aria-hidden="true" />
            测一测适合读哪一级
          </DialogTitle>
          <DialogDescription className="text-xs text-ink-muted">
            跟读 3 句话，大约 1 分钟，就能找到适合你的级别。
          </DialogDescription>
        </DialogHeader>

        {sentences.length < 3 ? (
          <div className="space-y-3 text-center py-4" data-testid="placement-unavailable">
            <p className="text-sm font-bold text-ink">绘本目录还没加载好</p>
            <p className="text-xs text-ink-muted">
              等书架加载完成后，再来测一测吧。
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onClose}
              className="min-h-[44px] h-11 px-5 rounded-md font-bold border-hairline cursor-pointer"
            >
              知道了
            </Button>
          </div>
        ) : step === "intro" ? (
          <div className="space-y-4" data-testid="placement-intro">
            <div className="space-y-2">
              {sentences.map((s, i) => (
                <div
                  key={s.stageId}
                  className="flex items-center gap-3 rounded-md bg-canvas border border-hairline px-3.5 py-2.5"
                >
                  <span className="size-7 shrink-0 rounded-full bg-primary/10 text-primary text-xs font-black flex items-center justify-center tabular-nums">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-ink">{s.stageLabel}</p>
                    <p className="text-[11px] font-semibold text-ink-muted truncate">
                      出自《{s.bookTitle}》
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              每句先听示范，再开口跟读打分。每句 {PLACEMENT_PASS_SCORE} 分以上算通过，
              读得越顺，推荐级别越高。
            </p>
            <Button
              type="button"
              data-testid="placement-start-btn"
              onClick={() => setStep("reading")}
              className="w-full min-h-[44px] h-11 rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-black cursor-pointer"
            >
              开始跟读
            </Button>
          </div>
        ) : step === "reading" && current ? (
          <div className="space-y-4" data-testid="placement-reading">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                第 {currentIdx + 1} / {sentences.length} 句 · {current.stageLabel}
              </span>
              {scores.length > 0 && (
                <span className="text-[11px] font-bold text-ink-muted tabular-nums">
                  已得 {scores.join(" · ")} 分
                </span>
              )}
            </div>
            <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${(currentIdx / sentences.length) * 100}%` }}
              />
            </div>
            <p
              className="text-lg sm:text-xl font-black text-ink leading-relaxed text-center px-2 py-3"
              data-testid="placement-sentence"
            >
              {current.sentence}
            </p>
            <p className="text-center text-[11px] font-semibold text-ink-muted">
              出自《{current.bookTitle}》
            </p>
            {notice ? (
              <p
                className="text-xs font-bold text-destructive text-center leading-relaxed"
                data-testid="placement-notice"
              >
                {notice}
              </p>
            ) : null}
            {lastScore !== null ? (
              <AssessmentScorePanel
                score={lastScore}
                nextLabel={
                  currentIdx + 1 < sentences.length ? "下一句" : "查看定级结果"
                }
                onNext={() => {
                  const nextScores = [...scores, lastScore];
                  setScores(nextScores);
                  setLastScore(null);
                  if (currentIdx + 1 < sentences.length) {
                    setCurrentIdx(currentIdx + 1);
                    setNotice("");
                  } else {
                    const computed = computePlacement(nextScores);
                    const finalResult: PlacementResult = {
                      levelLabel: computed.levelLabel,
                      series: computed.series,
                      stageId: computed.stageId,
                      scores: nextScores,
                      passed: computed.passed,
                      at: Date.now(),
                    };
                    writePlacementResult(uid, finalResult);
                    dismissPlacementHint(uid);
                    setResult(finalResult);
                    setStep("result");
                    onResultSaved(finalResult);
                  }
                }}
              />
            ) : (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="placement-demo-btn"
                onClick={() => playDemo(current.sentence)}
                className="min-h-[44px] h-11 px-4 rounded-md font-bold border-hairline hover:border-primary hover:bg-surface-muted gap-1.5 cursor-pointer"
              >
                <Volume2Icon className="size-4" aria-hidden="true" />
                听示范
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="placement-shadow-btn"
                onClick={startShadowing}
                className="min-h-[44px] h-11 px-5 rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-black gap-1.5 shadow-sm cursor-pointer"
              >
                <MicIcon className="size-4" aria-hidden="true" />
                跟读打分
              </Button>
            </div>
            )}
          </div>
        ) : step === "result" && result ? (
          <div className="space-y-4 text-center" data-testid="placement-result">
            <div className="size-14 mx-auto rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-md">
              <AwardIcon className="size-7 text-accent" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-ink-muted">你的推荐级别</p>
              <p className="text-2xl font-black text-ink">{result.levelLabel}</p>
              <p className="text-xs font-bold text-ink-muted tabular-nums">
                三句得分 {result.scores.join(" · ")} 分
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                size="sm"
                data-testid="placement-start-book-btn"
                onClick={() => {
                  onClose();
                  onStartBook(result);
                }}
                className="min-h-[44px] h-11 px-5 rounded-md bg-primary hover:bg-primary-dark text-primary-foreground font-black gap-1 cursor-pointer"
              >
                从推荐书开始
                <ChevronRightIcon className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="placement-jump-btn"
                onClick={() => {
                  onClose();
                  onJumpToStage(result);
                }}
                className="min-h-[44px] h-11 px-4 rounded-md font-bold border-hairline hover:border-primary hover:bg-surface-muted cursor-pointer"
              >
                跳到这一级书架
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                data-testid="placement-retest-btn"
                onClick={() => {
                  setStep("intro");
                  setCurrentIdx(0);
                  setScores([]);
                  setResult(null);
                  setNotice("");
                }}
                className="min-h-[44px] h-11 px-3 rounded-md font-bold text-ink-muted hover:text-ink gap-1.5 cursor-pointer"
              >
                <RefreshCwIcon className="size-4" aria-hidden="true" />
                重测
              </Button>
            </div>
          </div>
        ) : null}

      </DialogContent>
    </Dialog>
  );
};
