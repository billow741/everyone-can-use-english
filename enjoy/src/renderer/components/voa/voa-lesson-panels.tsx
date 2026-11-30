// VOA 听力教学闭环共享组件：盲听/精听模式切换、生词预热（先认几个词）、理解检验（小测一下）
import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Headphones,
  Mic,
  Sparkles,
  Star,
  Volume2,
  XCircle,
} from "lucide-react";
import { playStandardTts } from "@renderer/lib/phonetics-coach";
import { isWordFaved, toggleFavWord } from "@renderer/lib/listening-sync";
import { normalizeVocabDict, type VocabEntry } from "@renderer/pages/listening/types";
import {
  getVoaQuizCompletion,
  loadVoaQuizForChapter,
  saveVoaQuizCompletion,
  type VoaQuizQuestion,
} from "@renderer/lib/voa-progress";
import {
  getFablesQuizCompletion,
  loadFablesQuizForChapter,
  saveFablesQuizCompletion,
  type FablesQuizQuestion,
} from "@renderer/lib/fables-progress";

export type VoaListenMode = "blind" | "intensive";

interface VoaListenModeToggleProps {
  mode: VoaListenMode;
  onChange: (mode: VoaListenMode) => void;
  compact?: boolean;
  testIdPrefix?: string;
}

export const VoaListenModeToggle: React.FC<VoaListenModeToggleProps> = ({
  mode,
  onChange,
  compact = false,
  testIdPrefix = "voa",
}) => {
  return (
    <div
      role="group"
      aria-label="听读模式"
      data-testid={`${testIdPrefix}-mode-toggle`}
      className="inline-flex items-center rounded-full border border-[#D3E4DE] bg-[#F3FAF8] p-0.5 shrink-0"
    >
      <button
        type="button"
        aria-pressed={mode === "blind"}
        data-testid={`${testIdPrefix}-mode-blind`}
        onClick={() => onChange("blind")}
        className={`rounded-full font-bold transition-colors whitespace-nowrap cursor-pointer ${
          compact ? "min-h-[34px] px-3 text-xs" : "h-8 md:h-9 px-3.5 text-xs md:text-sm"
        } ${
          mode === "blind"
            ? "bg-[#0F7B7A] text-white shadow-xs"
            : "text-[#4E6B69] hover:text-[#123B3C]"
        }`}
      >
        盲听
      </button>
      <button
        type="button"
        aria-pressed={mode === "intensive"}
        data-testid={`${testIdPrefix}-mode-intensive`}
        onClick={() => onChange("intensive")}
        className={`rounded-full font-bold transition-colors whitespace-nowrap cursor-pointer ${
          compact ? "min-h-[34px] px-3 text-xs" : "h-8 md:h-9 px-3.5 text-xs md:text-sm"
        } ${
          mode === "intensive"
            ? "bg-[#0F7B7A] text-white shadow-xs"
            : "text-[#4E6B69] hover:text-[#123B3C]"
        }`}
      >
        精听
      </button>
    </div>
  );
};

interface VoaBlindModePanelProps {
  onSwitchToIntensive: () => void;
  testIdPrefix?: string;
  description?: string;
  onShadowCurrent?: () => void;
  shadowCurrentLabel?: string;
}

export const VoaBlindModePanel: React.FC<VoaBlindModePanelProps> = ({
  onSwitchToIntensive,
  testIdPrefix = "voa",
  description = "当前隐藏句子与译文，专注用耳朵听懂大意。音频播完后将自动进入逐句精听与跟读，也可随时手动切换。",
  onShadowCurrent,
  shadowCurrentLabel = "跟读当前句",
}) => {
  return (
    <div
      data-testid={`${testIdPrefix}-blind-panel`}
      className="rounded-2xl border border-[#D3E4DE] bg-white p-6 sm:p-8 text-center space-y-4 shadow-sm"
    >
      <div className="mx-auto size-14 rounded-2xl bg-[#E7F2EF] text-[#0F7B7A] flex items-center justify-center">
        <Headphones className="size-7" aria-hidden="true" />
      </div>
      <div className="space-y-1.5 max-w-md mx-auto">
        <h2 className="text-lg sm:text-xl font-extrabold text-[#123B3C]">
          先盲听一遍
        </h2>
        <p className="text-xs sm:text-sm text-[#4E6B69] leading-relaxed">
          {description}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          data-testid={`${testIdPrefix}-blind-to-intensive-btn`}
          onClick={onSwitchToIntensive}
          className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-full bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white text-sm font-bold shadow-sm active:scale-95 transition-all cursor-pointer"
        >
          听完了，去精听
        </button>
        {onShadowCurrent && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-blind-shadow-btn`}
            onClick={onShadowCurrent}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-full border border-[#0F7B7A] bg-[#F3FAF8] hover:bg-[#E7F2EF] text-[#0F7B7A] text-sm font-bold active:scale-95 transition-all cursor-pointer"
          >
            <Mic className="size-4 shrink-0" aria-hidden="true" />
            <span>{shadowCurrentLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
};

function truncateDefCn(text: string, maxLen = 20): string {
  const clean = text.trim();
  if (!clean) return "";
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

interface VoaWarmupVocabProps {
  vocab?: VocabEntry[];
  book?: string;
  chapter?: string;
  enableFav?: boolean;
  testIdPrefix?: string;
  favVersion?: number;
  onFavChange?: () => void;
}

export const VoaWarmupVocab: React.FC<VoaWarmupVocabProps> = ({
  vocab,
  book,
  chapter,
  enableFav = false,
  testIdPrefix = "voa",
  favVersion,
  onFavChange,
}) => {
  const [isOpen, setIsOpen] = useState(true);
  const [playingWord, setPlayingWord] = useState<string | null>(null);
  const [, setLocalFavTick] = useState(0);
  const canFav = Boolean(enableFav && book && chapter);

  // 订阅外部 favVersion 变化以保持与查词卡收藏状态同步
  useEffect(() => {
    if (favVersion !== undefined) {
      setLocalFavTick((n) => n + 1);
    }
  }, [favVersion]);

  const items = useMemo(() => {
    if (!Array.isArray(vocab) || vocab.length === 0) return [];
    return vocab
      .filter((entry) => entry && typeof entry.w === "string" && entry.w.trim().length > 0)
      .slice(0, 6)
      .map((entry) => {
        const senses = normalizeVocabDict(entry);
        const firstDefCn = senses[0]?.def_cn ? truncateDefCn(senses[0].def_cn, 20) : "";
        return {
          word: entry.w.trim(),
          ipa: entry.ipa?.trim() || "",
          defCn: firstDefCn,
        };
      });
  }, [vocab]);

  if (items.length === 0) return null;

  const handleSpeak = (word: string) => {
    playStandardTts(word, {
      onStart: () => setPlayingWord(word),
      onEnd: () => setPlayingWord((cur) => (cur === word ? null : cur)),
    }).catch(() => {
      setPlayingWord((cur) => (cur === word ? null : cur));
    });
  };

  const handleToggleFav = (word: string) => {
    if (!book || !chapter) return;
    toggleFavWord(book, chapter, word);
    setLocalFavTick((n) => n + 1);
    onFavChange?.();
  };

  return (
    <div
      data-testid={`${testIdPrefix}-warmup-vocab`}
      className="rounded-2xl border border-[#D3E4DE] bg-[#F3FAF8] p-4 shadow-2xs"
    >
      <details
        open={isOpen}
        onToggle={(e) => setIsOpen(e.currentTarget.open)}
      >
        <summary className="list-none [&::-webkit-details-marker]:hidden flex items-center justify-between gap-2 cursor-pointer select-none">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#123B3C]">
            <ChevronDown
              className={`size-4 text-[#0F7B7A] shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
                isOpen ? "rotate-0" : "-rotate-90"
              }`}
              aria-hidden="true"
            />
            <BookOpen className="size-4 text-[#0F7B7A] shrink-0" aria-hidden="true" />
            <span>先认几个词</span>
          </span>
          <span className="text-[11px] font-semibold text-[#4E6B69]">
            {canFav ? `前 ${items.length} 词 · 点词发音可收藏` : `前 ${items.length} 词 · 点词听发音`}
          </span>
        </summary>

        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {items.map((item, idx) => {
            const isSpeaking = playingWord === item.word;
            const faved = canFav ? isWordFaved(book!, chapter!, item.word) : false;
            return (
              <div key={`${item.word}-${idx}`} className="relative">
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-warmup-word-${idx}`}
                  onClick={() => handleSpeak(item.word)}
                  aria-label={`朗读生词 ${item.word}`}
                  className={`w-full text-left min-h-[44px] rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
                    canFav ? "pr-11" : ""
                  } ${
                    isSpeaking
                      ? "border-[#0F7B7A] bg-[#E7F2EF]"
                      : "border-[#D3E4DE] bg-white hover:border-[#0F7B7A] hover:bg-white/90"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5 min-w-0 flex-wrap">
                      <span className="text-sm font-extrabold text-[#123B3C] truncate">
                        {item.word}
                      </span>
                      {item.ipa && (
                        <span className="text-[11px] font-mono text-[#0F7B7A] shrink-0">
                          {item.ipa}
                        </span>
                      )}
                    </div>
                    <Volume2
                      className={`size-3.5 shrink-0 ${
                        isSpeaking ? "text-[#0F7B7A] animate-pulse" : "text-[#4E6B69]"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  {item.defCn && (
                    <p className="mt-1 text-xs text-[#4E6B69] truncate">
                      {item.defCn}
                    </p>
                  )}
                </button>
                {canFav && (
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-warmup-fav-${idx}`}
                    onClick={() => handleToggleFav(item.word)}
                    aria-label={faved ? `取消收藏生词 ${item.word}` : `收藏生词 ${item.word}`}
                    aria-pressed={faved}
                    title={faved ? "取消收藏生词" : "收藏生词"}
                    className="absolute top-1.5 right-1.5 size-8 rounded-full inline-flex items-center justify-center hover:bg-[#E7F2EF] transition-colors cursor-pointer"
                  >
                    <Star
                      className={`size-4 ${
                        faved ? "text-amber-500 fill-amber-400" : "text-[#4E6B69]"
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
};

interface VoaQuizPanelProps {
  chapter: string;
  onAllCorrect: () => void;
}

export const VoaQuizPanel: React.FC<VoaQuizPanelProps> = ({
  chapter,
  onAllCorrect,
}) => {
  const [questions, setQuestions] = useState<VoaQuizQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;
    setQuestions(null);
    setAnswers({});
    setCompleted(false);

    if (!chapter) return;

    loadVoaQuizForChapter(chapter).then((items) => {
      if (!active || !items || items.length === 0) return;
      setQuestions(items);

      const saved = getVoaQuizCompletion(chapter);
      if (saved && saved.correct >= items.length) {
        const prefilled: Record<number, number> = {};
        items.forEach((item, idx) => {
          prefilled[idx] = item.answer;
        });
        setAnswers(prefilled);
        setCompleted(true);
      }
    });

    return () => {
      active = false;
    };
  }, [chapter]);

  if (!questions || questions.length === 0) {
    return null;
  }

  const correctCount = questions.reduce((sum, item, idx) => {
    return sum + (answers[idx] === item.answer ? 1 : 0);
  }, 0);

  const handleSelectOption = (qIdx: number, optIdx: number) => {
    if (completed) return;
    const target = questions[qIdx];
    if (!target) return;
    if (answers[qIdx] === target.answer) return;

    const nextAnswers = { ...answers, [qIdx]: optIdx };
    setAnswers(nextAnswers);

    const allSolved = questions.every((item, idx) => nextAnswers[idx] === item.answer);
    if (allSolved) {
      saveVoaQuizCompletion(chapter, questions.length);
      setCompleted(true);
      onAllCorrect();
    }
  };

  return (
    <section
      aria-label="小测一下"
      data-testid="voa-quiz-panel"
      className="rounded-2xl border border-[#D3E4DE] bg-white p-4 sm:p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7F2EF]">
        <div className="flex items-center gap-2">
          <span className="size-8 rounded-xl bg-[#E7F2EF] text-[#0F7B7A] flex items-center justify-center shrink-0">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-[#123B3C]">小测一下</h2>
            <p className="text-xs text-[#4E6B69]">
              {questions.length} 题理解检验 · 全部答对自动标记本课听完
            </p>
          </div>
        </div>

        <span
          data-testid="voa-quiz-status"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${
            completed
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-[#F3FAF8] text-[#0F7B7A] border border-[#D3E4DE]"
          }`}
        >
          {completed ? (
            <>
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>已完成 ({questions.length}/{questions.length})</span>
            </>
          ) : (
            <span>已答对 {correctCount}/{questions.length} 题</span>
          )}
        </span>
      </div>

      {completed && (
        <div
          data-testid="voa-quiz-completed"
          className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="size-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>已完成理解检验（{questions.length}/{questions.length} 题全对），本课已标记听完！</span>
        </div>
      )}

      <div className="space-y-4">
        {questions.map((item, qIdx) => {
          const picked = answers[qIdx];
          const isSolved = picked === item.answer;
          const isWrong = picked !== undefined && picked !== item.answer;

          return (
            <div
              key={`${chapter}-q-${qIdx}`}
              data-testid={`voa-quiz-question-${qIdx}`}
              className="rounded-xl border border-[#E7F2EF] bg-[#F3FAF8]/50 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-[#123B3C] leading-snug">
                  {qIdx + 1}. {item.q}
                </p>
                {isWrong && (
                  <span className="text-[11px] font-bold text-red-600 shrink-0">
                    再试一次
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                {item.options.map((opt, optIdx) => {
                  const isPicked = picked === optIdx;
                  const isRightPicked = isPicked && optIdx === item.answer;
                  const isWrongPicked = isPicked && optIdx !== item.answer;

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={completed || isSolved}
                      data-testid={`voa-quiz-q${qIdx}-opt${optIdx}`}
                      onClick={() => handleSelectOption(qIdx, optIdx)}
                      className={`w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
                        isRightPicked
                          ? "border-emerald-500 bg-emerald-50 text-emerald-800 font-bold"
                          : isWrongPicked
                          ? "border-red-400 bg-red-50 text-red-700 font-bold cursor-pointer"
                          : completed || isSolved
                          ? "border-[#D3E4DE] bg-white/70 text-[#4E6B69] cursor-default"
                          : "border-[#D3E4DE] bg-white text-[#123B3C] hover:border-[#0F7B7A] hover:bg-[#F3FAF8] cursor-pointer"
                      }`}
                    >
                      <span className="flex-1 min-w-0">{opt}</span>
                      {isRightPicked && (
                        <CheckCircle2 className="size-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      )}
                      {isWrongPicked && (
                        <XCircle className="size-4 text-red-500 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};


interface FablesQuizPanelProps {
  chapter: string;
  onAllCorrect: () => void;
}

export const FablesQuizPanel: React.FC<FablesQuizPanelProps> = ({
  chapter,
  onAllCorrect,
}) => {
  const [questions, setQuestions] = useState<FablesQuizQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<number, number> | null>(null);
  const [completed, setCompleted] = useState(false);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setQuestions(null);
    setAnswers({});
    setSubmittedAnswers(null);
    setCompleted(false);
    setSubmitNotice(null);

    if (!chapter) return;

    loadFablesQuizForChapter(chapter).then((items) => {
      if (!active || !items || items.length === 0) return;
      setQuestions(items);

      const saved = getFablesQuizCompletion(chapter);
      if (saved && saved.correct >= items.length) {
        const prefilled: Record<number, number> = {};
        items.forEach((item, idx) => {
          prefilled[idx] = item.answer;
        });
        setAnswers(prefilled);
        setSubmittedAnswers(prefilled);
        setCompleted(true);
      }
    });

    return () => {
      active = false;
    };
  }, [chapter]);

  if (!questions || questions.length === 0) {
    return null;
  }

  const gradedCorrectCount = submittedAnswers
    ? questions.reduce((sum, item, idx) => {
        return sum + (submittedAnswers[idx] === item.answer ? 1 : 0);
      }, 0)
    : 0;

  const answeredCount = questions.reduce((sum, _, idx) => {
    return sum + (answers[idx] !== undefined ? 1 : 0);
  }, 0);

  const handleSelectOption = (qIdx: number, optIdx: number) => {
    if (completed) return;
    setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
    setSubmitNotice(null);
    if (submittedAnswers) {
      setSubmittedAnswers((prev) => {
        if (!prev) return null;
        const next = { ...prev };
        delete next[qIdx];
        return next;
      });
    }
  };

  const handleSubmit = () => {
    if (completed) return;
    const allAnswered = questions.every((_, idx) => answers[idx] !== undefined);
    if (!allAnswered) {
      setSubmitNotice(`请先作答全部 ${questions.length} 题再提交`);
      return;
    }

    const snapshot = { ...answers };
    setSubmittedAnswers(snapshot);

    const allSolved = questions.every((item, idx) => snapshot[idx] === item.answer);
    if (allSolved) {
      saveFablesQuizCompletion(chapter, questions.length);
      setCompleted(true);
      setSubmitNotice(null);
      onAllCorrect();
    } else {
      const rightCount = questions.reduce(
        (sum, item, idx) => sum + (snapshot[idx] === item.answer ? 1 : 0),
        0
      );
      setSubmitNotice(`已答对 ${rightCount}/${questions.length} 题，标红题目可修改后重新提交`);
    }
  };

  return (
    <section
      aria-label="理解检验"
      data-testid="fables-quiz-panel"
      className="rounded-2xl border border-[#D3E4DE] bg-white p-4 sm:p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E7F2EF]">
        <div className="flex items-center gap-2">
          <span className="size-8 rounded-xl bg-[#E7F2EF] text-[#0F7B7A] flex items-center justify-center shrink-0">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-[#123B3C]">理解小测</h2>
            <p className="text-xs text-[#4E6B69]">
              {questions.length} 题理解检验 · 全对自动标记本则听完并揭晓寓意
            </p>
          </div>
        </div>

        <span
          data-testid="fables-quiz-status"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${
            completed
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-[#F3FAF8] text-[#0F7B7A] border border-[#D3E4DE]"
          }`}
        >
          {completed ? (
            <>
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>已完成 ({questions.length}/{questions.length})</span>
            </>
          ) : submittedAnswers ? (
            <span>已答对 {gradedCorrectCount}/{questions.length} 题</span>
          ) : (
            <span>已选 {answeredCount}/{questions.length} 题</span>
          )}
        </span>
      </div>

      {completed && (
        <div
          data-testid="fables-quiz-completed"
          className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="size-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>已完成理解检验（{questions.length}/{questions.length} 题全对），本则已标记听完！</span>
        </div>
      )}

      <div className="space-y-4">
        {questions.map((item, qIdx) => {
          const currentPicked = answers[qIdx];
          const gradedPick = submittedAnswers?.[qIdx];
          const isGraded = gradedPick !== undefined;
          const isWrong = isGraded && gradedPick !== item.answer;

          return (
            <div
              key={`${chapter}-fq-${qIdx}`}
              data-testid={`fables-quiz-question-${qIdx}`}
              className="rounded-xl border border-[#E7F2EF] bg-[#F3FAF8]/50 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-[#123B3C] leading-snug">
                  {qIdx + 1}. {item.q}
                </p>
                {isWrong && (
                  <span className="text-[11px] font-bold text-red-600 shrink-0">
                    再试一次
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                {item.options.map((opt, optIdx) => {
                  const isSelected = currentPicked === optIdx;
                  const isRightGraded = isGraded && gradedPick === optIdx && optIdx === item.answer;
                  const isWrongGraded = isGraded && gradedPick === optIdx && optIdx !== item.answer;

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={completed}
                      aria-pressed={isSelected}
                      data-testid={`fables-quiz-option-${qIdx}-${optIdx}`}
                      onClick={() => handleSelectOption(qIdx, optIdx)}
                      className={`w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
                        isRightGraded
                          ? "border-emerald-500 bg-emerald-50 text-emerald-800 font-bold"
                          : isWrongGraded
                          ? "border-red-400 bg-red-50 text-red-700 font-bold cursor-pointer"
                          : isSelected
                          ? "border-[#0F7B7A] bg-[#E7F2EF] text-[#123B3C] font-bold cursor-pointer"
                          : completed
                          ? "border-[#D3E4DE] bg-white/70 text-[#4E6B69] cursor-default"
                          : "border-[#D3E4DE] bg-white text-[#123B3C] hover:border-[#0F7B7A] hover:bg-[#F3FAF8] cursor-pointer"
                      }`}
                    >
                      <span className="flex-1 min-w-0">{opt}</span>
                      {isRightGraded && (
                        <CheckCircle2 className="size-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      )}
                      {isWrongGraded && (
                        <XCircle className="size-4 text-red-500 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {submitNotice ? (
          <p className="text-xs font-semibold text-amber-700">{submitNotice}</p>
        ) : (
          <span className="text-xs text-[#4E6B69]">
            {completed ? "全部答对，可随时重温故事" : "选好全部答案后点击提交"}
          </span>
        )}
        <button
          type="button"
          disabled={completed}
          data-testid="fables-quiz-submit"
          onClick={handleSubmit}
          className={`min-h-[44px] px-5 py-2 rounded-xl text-sm font-bold transition-all shrink-0 ${
            completed
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
              : "bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white shadow-sm active:scale-95 cursor-pointer"
          }`}
        >
          {completed ? "已完成" : "提交答案"}
        </button>
      </div>
    </section>
  );
};
