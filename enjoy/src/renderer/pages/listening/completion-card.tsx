import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Mic,
  RotateCw,
  Volume2,
  X,
} from "lucide-react";
import { playStandardTts } from "@renderer/lib/phonetics-coach";
import {
  normalizeVocabDict,
  type CatalogEntry,
  type ListeningSentence,
  type VocabEntry,
} from "./types";

interface FlashcardItem {
  word: string;
  ipa: string;
  pos: string;
  meaning: string;
  contextHint: string;
}

interface ShadowCandidate {
  sentence: ListeningSentence;
  index: number;
}

export interface ChapterCompletionCardProps {
  open: boolean;
  bookTitle: string;
  chapterTitle: string;
  chapterPosition: number | null;
  totalChapters: number;
  positionLabel?: string | null;
  backShelfLabel?: string;
  isFables?: boolean;
  moralEn?: string;
  moralZh?: string;
  shadowedCount?: number;
  vocab: VocabEntry[];
  sentences: ListeningSentence[];
  nextChapter: CatalogEntry | null;
  onShadowSentence: (sentence: ListeningSentence, index: number) => void;
  onNavigateNext: (chapter: string) => void;
  onNavigateShelf: () => void;
  onClose: () => void;
}

function buildFlashcards(vocab: VocabEntry[]): FlashcardItem[] {
  const seen = new Set<string>();
  const items: FlashcardItem[] = [];
  for (const v of vocab) {
    const word = v?.w?.trim();
    if (!word) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const senses = normalizeVocabDict(v);
    const first = senses[0];
    const pos = first?.pos?.trim() || (v as { pos?: string }).pos?.trim() || "";
    const meaning =
      first?.def_cn?.trim() ||
      v.ctx?.trim() ||
      first?.def_en?.trim() ||
      "暂无中文释义";
    const contextHint =
      v.ctx?.trim() && v.ctx.trim() !== meaning ? v.ctx.trim() : "";

    items.push({
      word,
      ipa: v.ipa?.trim() || "",
      pos,
      meaning,
      contextHint,
    });
    if (items.length >= 8) break;
  }
  return items;
}

function collectShadowCandidates(
  sentences: ListeningSentence[],
  vocab: VocabEntry[]
): ShadowCandidate[] {
  if (!sentences.length) return [];

  const vocabSet = new Set<string>();
  for (const v of vocab) {
    if (v?.w) vocabSet.add(v.w.trim().toLowerCase());
    for (const f of v?.forms ?? []) {
      if (f) vocabSet.add(f.trim().toLowerCase());
    }
  }

  const allValid: ShadowCandidate[] = [];
  const withVocabLong: ShadowCandidate[] = [];
  const withVocabAny: ShadowCandidate[] = [];
  const longFallback: ShadowCandidate[] = [];

  sentences.forEach((sentence, index) => {
    const text = sentence?.text?.trim();
    if (!text) return;
    const candidate = { sentence, index };
    allValid.push(candidate);

    const hasVocab =
      vocabSet.size > 0 &&
      text
        .split(/\s+/)
        .some((token) =>
          vocabSet.has(token.replace(/[^a-zA-Z'-]/g, "").toLowerCase())
        );

    if (hasVocab) {
      withVocabAny.push(candidate);
      if (text.length >= 12) {
        withVocabLong.push(candidate);
      }
    } else if (text.length >= 12) {
      longFallback.push(candidate);
    }
  });

  if (withVocabLong.length > 0) return withVocabLong;
  if (withVocabAny.length > 0) return withVocabAny;
  if (longFallback.length > 0) return longFallback;
  return allValid;
}

/**
 * 听完收尾卡：章节播完或点击「标记听完」后弹出
 * 含三件套：生词快闪回顾（最多 8 个）、跟读一句（优先带 vocab 的句子）、下一章直达 / 回书架
 */
export const ChapterCompletionCard: React.FC<ChapterCompletionCardProps> = ({
  open,
  bookTitle,
  chapterTitle,
  chapterPosition,
  totalChapters,
  positionLabel,
  backShelfLabel = "回书架",
  isFables = false,
  moralEn,
  moralZh,
  shadowedCount = 0,
  vocab,
  sentences,
  nextChapter,
  onShadowSentence,
  onNavigateNext,
  onNavigateShelf,
  onClose,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [pickedShadow, setPickedShadow] = useState<ShadowCandidate | null>(null);

  const flashcards = useMemo(() => buildFlashcards(vocab), [vocab]);
  const shadowCandidates = useMemo(
    () => collectShadowCandidates(sentences, vocab),
    [sentences, vocab]
  );

  // 打开收尾卡时重置卡片进度并抽取一句跟读句
  useEffect(() => {
    if (!open) return;
    setCardIdx(0);
    setFlipped(false);
    if (shadowCandidates.length > 0) {
      const idx = Math.floor(Math.random() * shadowCandidates.length);
      setPickedShadow(shadowCandidates[idx]);
    } else {
      setPickedShadow(null);
    }
  }, [open, chapterTitle, shadowCandidates]);

  // 同步原生 <dialog> top-layer 模态开关
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // closedby="any" 渐进增强：不支持 closedBy 的浏览器补充点击卡片外关闭
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      if (dialog.open) pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dialog.open && pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  const currentCard = flashcards[cardIdx] ?? null;

  const handlePrevCard = () => {
    if (flashcards.length <= 1) return;
    setCardIdx((prev) => (prev - 1 + flashcards.length) % flashcards.length);
    setFlipped(false);
  };

  const handleNextCard = () => {
    if (flashcards.length <= 1) return;
    setCardIdx((prev) => (prev + 1) % flashcards.length);
    setFlipped(false);
  };

  const closeDialogAndNotify = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    onClose();
  };

  const handleShadowClick = () => {
    if (!pickedShadow) return;
    closeDialogAndNotify();
    onShadowSentence(pickedShadow.sentence, pickedShadow.index);
  };

  const handleNextOrShelfClick = () => {
    closeDialogAndNotify();
    if (nextChapter) {
      onNavigateNext(nextChapter.chapter);
    } else {
      onNavigateShelf();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        if (open) onClose();
      }}
      data-testid="chapter-completion-card"
      className="sb-completion-dialog m-auto w-[min(460px,calc(100vw-24px))] max-h-[calc(100dvh-32px)] overflow-y-auto rounded-3xl border border-[#D3E4DE] bg-white p-0 text-[#123B3C] shadow-2xl"
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="p-5 sm:p-6 space-y-4">
        {/* 头部：完成标题 + 章节位置 + 关闭按钮 */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#2C7A4F] text-xs font-bold">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>已听完</span>
            </div>
            <h1
              id={titleId}
              className="text-lg sm:text-xl font-extrabold text-[#123B3C] leading-snug text-balance"
            >
              {isFables ? "本则已听完！" : "本章已听完！"}
            </h1>
            <p className="text-xs sm:text-sm text-[#4E6B69] leading-relaxed">
              《{bookTitle}》 · {chapterTitle}
              {(positionLabel || (chapterPosition !== null && totalChapters > 0)) && (
                <span className="ml-1.5 font-semibold text-[#0F7B7A] tabular-nums whitespace-nowrap inline-block">
                  （{positionLabel || `第 ${chapterPosition} 章 / 共 ${totalChapters} 章`}）
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={closeDialogAndNotify}
            aria-label="关闭收尾卡"
            title="关闭"
            data-testid="completion-close-btn"
            className="min-w-[44px] min-h-[44px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-full text-[#4E6B69] hover:bg-[#E7F2EF] hover:text-[#123B3C] transition-colors shrink-0 cursor-pointer"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* 0. 本则寓意（仅伊索寓言） */}
        {isFables && (moralEn || moralZh) && (
          <section
            aria-label="本则寓意"
            data-testid="completion-moral-section"
            className="rounded-2xl border border-[#D3E4DE] bg-[#F3FAF8] p-3.5 space-y-1.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F7B7A]">
              <Lightbulb className="size-4 shrink-0" aria-hidden="true" />
              <span>本则寓意</span>
            </div>
            {moralEn && (
              <p className="font-serif text-sm font-bold text-[#123B3C] leading-relaxed">
                {moralEn}
              </p>
            )}
            {moralZh && (
              <p className="text-xs sm:text-sm text-[#4E6B69] leading-relaxed">
                {moralZh}
              </p>
            )}
          </section>
        )}

        {/* 0.5 本则跟读汇总（仅伊索寓言） */}
        {isFables && sentences.length > 0 && (
          <section
            aria-label="本则跟读汇总"
            data-testid="completion-shadow-summary"
            className="rounded-2xl border border-[#D3E4DE] bg-[#F3FAF8]/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#123B3C]"
          >
            <span className="inline-flex items-center gap-1.5 text-[#4E6B69]">
              <Mic className="size-4 text-[#0F7B7A] shrink-0" aria-hidden="true" />
              <span>本则跟读汇总</span>
            </span>
            <span className="tabular-nums text-[#0F7B7A]">
              已跟读 {Math.min(sentences.length, Math.max(0, shadowedCount))} 句 / 共 {sentences.length} 句
            </span>
          </section>
        )}

        {/* 1. 本章/本则生词快闪回顾（无 vocab 时不渲染） */}
        {currentCard && (
          <section
            aria-label={isFables ? "本则生词回顾" : "本章生词回顾"}
            data-testid="completion-vocab-section"
            className="rounded-2xl border border-[#D3E4DE] bg-[#F3FAF8]/70 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#4E6B69]">
              <span>{isFables ? "本则生词回顾" : "本章生词回顾"}</span>
              <span className="tabular-nums text-[#0F7B7A]" data-testid="completion-vocab-counter">
                {cardIdx + 1} / {flashcards.length}
              </span>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                aria-pressed={flipped}
                data-testid="completion-vocab-card"
                className="w-full min-h-[124px] rounded-xl border border-[#D3E4DE] bg-white px-4 py-4 pr-12 text-left flex flex-col justify-center gap-1.5 shadow-2xs hover:border-[#0F7B7A] transition-colors cursor-pointer"
              >
                {!flipped ? (
                  <>
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-serif text-xl sm:text-2xl font-bold text-[#123B3C]">
                        {currentCard.word}
                      </span>
                      {currentCard.ipa && (
                        <span className="text-xs font-mono text-[#4E6B69] bg-[#E7F2EF] px-2 py-0.5 rounded">
                          {currentCard.ipa}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-[#4E6B69]">点卡翻面看中文释义</span>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-serif text-base font-bold text-[#123B3C]">
                        {currentCard.word}
                      </span>
                      {currentCard.ipa && (
                        <span className="text-xs font-mono text-[#4E6B69]">
                          {currentCard.ipa}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      {currentCard.pos && (
                        <span className="text-xs italic text-[#4E6B69] font-medium">
                          {currentCard.pos}
                        </span>
                      )}
                      <span className="text-base font-bold text-[#0F7B7A]">
                        {currentCard.meaning}
                      </span>
                    </div>
                    {currentCard.contextHint && (
                      <p className="text-xs text-[#4E6B69] line-clamp-2">
                        {currentCard.contextHint}
                      </p>
                    )}
                    <span className="text-[11px] text-[#4E6B69]/80">点卡翻回单词</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => playStandardTts(currentCard.word)}
                aria-label={`朗读生词 ${currentCard.word}`}
                title="朗读单词"
                className="absolute top-2 right-2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full text-[#0F7B7A] hover:bg-[#E7F2EF] transition-colors cursor-pointer"
              >
                <Volume2 className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handlePrevCard}
                disabled={flashcards.length <= 1}
                data-testid="completion-vocab-prev"
                className="min-h-[44px] px-3 rounded-xl border border-[#D3E4DE] bg-white text-xs font-semibold text-[#4E6B69] hover:text-[#123B3C] hover:border-[#0F7B7A] disabled:opacity-40 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:cursor-default"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                <span>上一个</span>
              </button>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                data-testid="completion-vocab-flip"
                className="min-h-[44px] px-3 rounded-xl border border-[#D3E4DE] bg-white text-xs font-semibold text-[#123B3C] hover:border-[#0F7B7A] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCw className="size-3.5 text-[#0F7B7A]" aria-hidden="true" />
                <span>翻面</span>
              </button>

              <button
                type="button"
                onClick={handleNextCard}
                disabled={flashcards.length <= 1}
                data-testid="completion-vocab-next"
                className="min-h-[44px] px-3 rounded-xl border border-[#D3E4DE] bg-white text-xs font-semibold text-[#0F7B7A] hover:bg-[#E7F2EF] disabled:opacity-40 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:cursor-default"
              >
                <span>下一个</span>
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {/* 2. 跟读一句（优先带 vocab 的句子） */}
        {pickedShadow && (
          <section
            aria-label="精选跟读一句"
            className="rounded-2xl border border-[#D3E4DE] bg-white p-3.5 space-y-2.5"
          >
            <div className="text-xs font-bold text-[#4E6B69]">选一句跟读巩固</div>
            <p className="font-serif text-sm text-[#123B3C] leading-relaxed line-clamp-2">
              {pickedShadow.sentence.text}
            </p>
            <button
              type="button"
              onClick={handleShadowClick}
              data-testid="completion-shadow-btn"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-[#0F7B7A] bg-[#E7F2EF] text-[#0F7B7A] hover:bg-[#0F7B7A] hover:text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Mic className="size-4 shrink-0" aria-hidden="true" />
              <span>跟读一句</span>
            </button>
          </section>
        )}

        {/* 3. 下一章直达 / 已是最后一章回书架 */}
        <div className="pt-1 flex flex-col gap-2">
          <button
            type="button"
            autoFocus
            onClick={handleNextOrShelfClick}
            data-testid={nextChapter ? "completion-next-chapter-btn" : "completion-back-shelf-btn"}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
          >
            {nextChapter ? (
              <>
                <span>{isFables ? "下一则" : "下一章"}</span>
                <span className="text-xs font-medium text-white/85 truncate max-w-[200px]">
                  · {nextChapter.title_en}
                </span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </>
            ) : (
              <>
                <BookOpen className="size-4 shrink-0" aria-hidden="true" />
                <span>{backShelfLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
};
