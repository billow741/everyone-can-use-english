import { useIsDesktop } from "@renderer/hooks";
import { DesktopPlayer } from "@renderer/components";
import { CANVAS_WARM_PALETTE } from "@renderer/lib/canvas-palette";
// /listening/:book/:chapter — 跟读播放器页
// 实现工单二第 2 节所有功能：左图右文、波形条、逐句高亮、点词查词卡、收藏生词、学习文稿打印
import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useLayoutEffect,
} from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat1,
  Star,
  StarOff,
  BookOpen,
  Volume2,
  ChevronDown,
  ChevronUp,
  Printer,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Heart,
  HeartOff,
  X,
  Languages,
  Check,
  Lightbulb,
  Mic,
  Sparkles,
} from "lucide-react";
import { Button, Badge, Separator } from "@renderer/components/ui";
import { usePronunciationCoach } from "@renderer/context";
import { playStandardTts } from "@renderer/lib/phonetics-coach";
import { animateHighlightFollow, ChapterCelebration } from "@renderer/lib/motion";
import { saveRecentListening } from "@renderer/lib/desktop-data";
import {
  fetchCloudVoaShadowedMap,
  formatVoaChapterPosition,
  formatVoaTierLabel,
  getLocalVoaShadowedForChapter,
  getVoaLevelDotClass,
  recordVoaShadowSentence,
  VOA_SHADOW_UPDATED_EVENT,
  writeVoaLastVisit,
} from "@renderer/lib/voa-progress";
import {
  FablesQuizPanel,
  VoaBlindModePanel,
  VoaListenModeToggle,
  VoaQuizPanel,
  VoaWarmupVocab,
  type VoaListenMode,
} from "@renderer/components/voa/voa-lesson-panels";
import {
  FABLES_SHADOW_UPDATED_EVENT,
  fetchCloudFablesShadowedMap,
  findFableKeySentenceIndex,
  getLocalFablesShadowedForChapter,
  recordFablesShadowSentence,
  writeFablesLastVisit,
} from "@renderer/lib/fables-progress";
import {
  fetchWordDictionary,
  getCachedWordDictionary,
  resolvePhonetic,
  type WordDictionaryResult,
} from "@renderer/lib/ldoce-dictionary";
import {
  loadChapterData,
  loadCatalog,
  markChapterFinished,
  isChapterFinished,
  toggleFavSentence,
  isSentenceFaved,
  toggleFavWord,
  isWordFaved,
  fetchListeningProgressFromCloud,
  getFavSentencesLocal,
  getFavWordsLocal,
} from "@renderer/lib/listening-sync";
import {
  normalizeVocabDict,
  resolveChapterImage,
  type BookMeta,
  type CatalogEntry,
  type ListeningChapter,
  type ListeningSentence,
  type VocabEntry,
} from "./types";
import { ChapterCompletionCard } from "./completion-card";
import { LEVEL_DOT_CLASS, resolveBookChapterNav } from "./shelf-section";

// ---- 工具函数 ----

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function chapterKey(ch: ListeningChapter): string {
  return String(ch.chapter).padStart(2, "0");
}

const DEFAULT_BOOK_TITLES: Record<string, string> = {
  treasury_beatrixpotter_0910: "彼得兔合集",
  velveteenduet_librivox: "绒布小兔",
  world: "英美漫游",
};

const STORAGE_KEY_SHOW_ZH = "sunnybridge_player_show_zh_v1";

interface WordAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

// ---- 查词卡组件（含 LDOCE 字典异步兜底） ----
function WordCard({
  word,
  vocabMap,
  phrasesForSentence,
  book,
  chapter,
  onClose,
  onFavChange,
  sentenceEn,
  anchorRect,
}: {
  word: string;
  vocabMap: Map<string, VocabEntry>;
  phrasesForSentence: Array<{ en: string; zh: string }>;
  book: string;
  chapter: string;
  onClose: () => void;
  onFavChange?: () => void;
  sentenceEn?: string;
  anchorRect?: WordAnchorRect | null;
}) {
  const cleanWord = word.trim();
  const entry = vocabMap.get(cleanWord.toLowerCase()) ?? vocabMap.get(cleanWord);
  const senses = normalizeVocabDict(entry);
  const hasDict = senses.length > 0;
  const [faved, setFaved] = useState(() => isWordFaved(book, chapter, cleanWord));

  // 查词卡字典兜底状态（仅在无精读词条或 dict 为空时触发）
  const [dictResult, setDictResult] = useState<WordDictionaryResult | null>(() => {
    if (hasDict) return null;
    return getCachedWordDictionary(cleanWord);
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (hasDict) return false;
    return !getCachedWordDictionary(cleanWord);
  });

  useEffect(() => {
    if (hasDict) {
      setLoading(false);
      setDictResult(null);
      return;
    }
    const cached = getCachedWordDictionary(cleanWord);
    if (cached) {
      setDictResult(cached);
      setLoading(false);
      return;
    }
    setLoading(true);
    setDictResult(null);
    let active = true;
    fetchWordDictionary(cleanWord, sentenceEn)
      .then((res) => {
        if (active) {
          setDictResult(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setDictResult(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [cleanWord, sentenceEn, hasDict]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleFav = () => {
    const newState = toggleFavWord(book, chapter, cleanWord);
    setFaved(newState);
    onFavChange?.();
  };

  const matchedPhrases = phrasesForSentence.filter((p) =>
    p.en.toLowerCase().includes(cleanWord.toLowerCase())
  );

  // 首条字典释义（按 ； 或换行切分第一条）
  const firstTranslation = (dictResult?.translation || "").split(/；|\n/)[0]?.trim() || "";

  // 音标显示：有精读词条用 entry.ipa；无词条用兜底音标回落规则（us -> uk -> phonetic）
  const displayIpa = entry?.ipa || (dictResult ? resolvePhonetic(dictResult) : "");

  // 词性显示：兜底 pos 仅在非默认 "word" 且未在首释义前缀重复时显示
  const displayPos =
    dictResult?.pos &&
    dictResult.pos !== "word" &&
    !firstTranslation.startsWith(dictResult.pos)
      ? dictResult.pos
      : "";

  const hasDefinition = !!firstTranslation;
  const hasPhonetic = !!displayIpa;

  const cardStyle = React.useMemo<React.CSSProperties>(() => {
    if (!anchorRect || typeof window === "undefined") {
      return { bottom: 184, left: "50%", transform: "translateX(-50%)" };
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(320, vw - 24);
    const left = Math.max(12, Math.min(anchorRect.left, vw - cardW - 12));
    const bottomSafe = vw < 1280 ? 184 : 24;
    if (anchorRect.top - 12 >= 240) {
      const bottomOffset = Math.max(bottomSafe, vh - anchorRect.top + 8);
      return { bottom: Math.min(bottomOffset, vh - 80), left };
    }
    const top = Math.min(anchorRect.bottom + 8, Math.max(68, vh - bottomSafe - 240));
    return { top, left };
  }, [anchorRect]);

  return (
    <div
      style={cardStyle}
      className="fixed z-50 w-80 max-w-[90vw] max-h-[calc(100dvh-12rem)] overflow-y-auto overscroll-contain bg-white border border-sand-border rounded-[14px] shadow-xl p-4 space-y-3"
    >
      {/* 词头 */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-lg">{cleanWord}</span>
          {displayIpa && (
            <span className="text-xs text-muted-foreground font-mono">{displayIpa}</span>
          )}
          {displayPos && (
            <span className="text-xs text-muted-foreground italic">{displayPos}</span>
          )}
          <button
            type="button"
            onClick={() => playStandardTts(cleanWord)}
            className="text-primary hover:text-primary/80 transition-colors"
            title="听发音"
            aria-label="听发音"
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleFav}
            title={faved ? "取消收藏生词" : "收藏生词"}
            aria-label={faved ? "取消收藏生词" : "收藏生词"}
          >
            {faved ? (
              <Star className="w-4 h-4 text-yellow-500 fill-yellow-400" aria-hidden="true" />
            ) : (
              <Star className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭"
            aria-label="关闭"
          >
            <X className="w-4 h-4 text-muted-foreground hover:text-foreground" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 1. 句中含义 */}
      {entry?.ctx && (
        <div className="text-sm space-y-0.5">
          <p className="text-xs text-muted-foreground font-medium">句中含义</p>
          <p>{entry.ctx}</p>
        </div>
      )}

      {/* 2. 短语搭配 */}
      {matchedPhrases.length > 0 && (
        <div className="text-sm space-y-1">
          <p className="text-xs text-muted-foreground font-medium">短语搭配</p>
          {matchedPhrases.map((p, i) => (
            <div key={i} className="bg-muted rounded px-2 py-1">
              <span className="font-medium">{p.en}</span>
              <span className="text-muted-foreground ml-2 text-xs">{p.zh}</span>
            </div>
          ))}
        </div>
      )}
      {entry?.phrase && matchedPhrases.length === 0 && (
        <div className="text-sm space-y-1">
          <p className="text-xs text-muted-foreground font-medium">短语搭配</p>
          <div className="bg-muted rounded px-2 py-1 text-xs">{entry.phrase}</div>
        </div>
      )}

      {/* 3. 字典释义 / 查询中加载态 / 兜底提示 */}
      {senses.length > 0 ? (
        <div className="text-sm space-y-1">
          <p className="text-xs text-muted-foreground font-medium">字典释义</p>
          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
            {senses.map((sense, idx) => (
              <div
                key={idx}
                className={`space-y-0.5 text-xs ${
                  idx > 0 ? "pt-2 border-t border-border/40" : ""
                }`}
              >
                {(sense.pos || sense.def_cn) && (
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    {sense.pos && (
                      <span className="text-xs italic text-muted-foreground font-medium shrink-0">
                        {sense.pos}
                      </span>
                    )}
                    {sense.def_cn && (
                      <span className="text-sm text-foreground font-normal">
                        {sense.def_cn}
                      </span>
                    )}
                  </div>
                )}
                {sense.def_en && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {sense.def_en}
                  </p>
                )}
                {(sense.example_en || sense.example_cn) && (
                  <div className="text-[11px] text-muted-foreground leading-relaxed pl-2 border-l-2 border-muted">
                    {sense.example_en && <p>{sense.example_en}</p>}
                    {sense.example_cn && <p>{sense.example_cn}</p>}
                  </div>
                )}
                {sense.audio_href && (
                  <p className="text-[10px] text-muted-foreground/70 truncate font-mono">
                    {sense.audio_href}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : loading ? (
        <p className="text-xs text-muted-foreground italic">查询中…</p>
      ) : hasDefinition ? (
        <div className="text-sm space-y-0.5">
          <p className="text-xs text-muted-foreground font-medium">字典释义</p>
          <p className="text-foreground leading-relaxed">{firstTranslation}</p>
        </div>
      ) : (
        !hasPhonetic && (
          <p className="text-xs text-muted-foreground italic">
            本章暂无该词精读释义，可收藏至生词本复习。
          </p>
        )
      )}
    </div>
  );
}

// ---- 主播放器 ----
export default function ListeningPlayer() {
  const isDesktop = useIsDesktop();
  if (isDesktop) {
    return <DesktopPlayer />;
  }

  const { book, chapter } = useParams<{ book: string; chapter: string }>();
  const navigate = useNavigate();
  const { openAssessment } = usePronunciationCoach();

  const [chapterData, setChapterData] = useState<ListeningChapter | null>(null);
  const [catalogBooks, setCatalogBooks] = useState<Record<string, string>>(DEFAULT_BOOK_TITLES);
  const [catalogData, setCatalogData] = useState<{
    books?: BookMeta[];
    chapters?: CatalogEntry[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 播放状态
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopSingle, setLoopSingle] = useState(false);
  const [currentSentIdx, setCurrentSentIdx] = useState(0);

  // UI 状态
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [selectedSentIdx, setSelectedSentIdx] = useState<number | null>(null);
  const [wordAnchorRect, setWordAnchorRect] = useState<WordAnchorRect | null>(null);
  const [showZh, setShowZh] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SHOW_ZH);
      return saved === "true";
    } catch {
      return false;
    }
  });
  const [expandedSents, setExpandedSents] = useState<Set<number>>(() => new Set());

  const [isDone, setIsDone] = useState(false);
  const [showCompletionCard, setShowCompletionCard] = useState(false);
  const [coverImgError, setCoverImgError] = useState(false);
  const [voaShadowedSet, setVoaShadowedSet] = useState<Set<string>>(() => new Set());
  const [fablesShadowedSet, setFablesShadowedSet] = useState<Set<string>>(() => new Set());
  const [voaListenMode, setVoaListenMode] = useState<VoaListenMode>(() =>
    (book === "voa" || book === "fables") && chapter
      ? isChapterFinished(book, chapter)
        ? "intensive"
        : "blind"
      : "intensive"
  );
  const [favUpdateVer, forceUpdate] = useState(0);

  // 高亮底衬 ref 与完成庆祝状态
  const highlightBackdropRef = useRef<HTMLDivElement | null>(null);
  const isFirstHighlightRef = useRef(true);
  const [showCelebration, setShowCelebration] = useState(false);
  const celebratedChaptersRef = useRef<Set<string>>(new Set());

  const sentenceRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const triggerWordRef = useRef<HTMLElement | null>(null);
  const playerDockRef = useRef<HTMLDivElement | null>(null);
  const scrollAnchorRef = useRef<{ idx: number; viewportTop: number } | null>(null);

  const chapterDataRef = useRef(chapterData);
  chapterDataRef.current = chapterData;

  const currentSentIdxRef = useRef(currentSentIdx);
  currentSentIdxRef.current = currentSentIdx;

  const loopSingleRef = useRef(loopSingle);
  loopSingleRef.current = loopSingle;

  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;

  const singlePlayEndRef = useRef<number | null>(null);

  const captureScrollAnchor = useCallback(() => {
    const activeEl = sentenceRefs.current[currentSentIdxRef.current];
    if (!activeEl) {
      scrollAnchorRef.current = null;
      return;
    }
    const topBound = 56;
    const bottomBound =
      playerDockRef.current?.getBoundingClientRect().top ?? window.innerHeight - 172;
    const aRect = activeEl.getBoundingClientRect();
    if (aRect.bottom > topBound && aRect.top < bottomBound) {
      scrollAnchorRef.current = {
        idx: currentSentIdxRef.current,
        viewportTop: aRect.top,
      };
    } else {
      scrollAnchorRef.current = null;
    }
  }, []);

  const handleToggleShowZh = useCallback(() => {
    captureScrollAnchor();
    setShowZh((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY_SHOW_ZH, String(next));
      } catch (err) {
        console.warn("Failed to save show_zh to localStorage", err);
      }
      if (!next) {
        setExpandedSents(new Set());
      }
      return next;
    });
  }, [captureScrollAnchor]);

  const isBlindModeActiveRef = useRef(false);
  isBlindModeActiveRef.current =
    (book === "voa" || book === "fables") && voaListenMode === "blind";

  const handleToggleSentenceZh = useCallback(
    (idx: number) => {
      if (showZh && !isBlindModeActiveRef.current) return;
      captureScrollAnchor();
      setExpandedSents((prev) => {
        const next = new Set(prev);
        if (next.has(idx)) {
          next.delete(idx);
        } else {
          next.add(idx);
        }
        return next;
      });
    },
    [showZh, captureScrollAnchor]
  );

  // 章节切换时重置初次高亮快照、逐句展开状态与收尾卡状态
  useEffect(() => {
    isFirstHighlightRef.current = true;
    setExpandedSents(new Set());
    setShowCompletionCard(false);
    const supportsBlind = book === "voa" || book === "fables";
    const doneNow = supportsBlind && chapter ? isChapterFinished(book, chapter) : true;
    setVoaListenMode(supportsBlind ? (doneNow ? "intensive" : "blind") : "intensive");
  }, [book, chapter]);

  const handleVoaModeChange = useCallback((nextMode: VoaListenMode) => {
    if (nextMode === "intensive") {
      isFirstHighlightRef.current = true;
    }
    setVoaListenMode(nextMode);
  }, []);

  // 加载绘本书单（用于面包屑精准书名映射与章节位置/下一章导航）
  useEffect(() => {
    loadCatalog().then((cat) => {
      if (cat) {
        setCatalogData(cat);
      }
      if (cat?.books) {
        const bookMap: Record<string, string> = { ...DEFAULT_BOOK_TITLES };
        for (const b of cat.books) {
          bookMap[b.book] = b.title_zh || b.title_en || b.book;
        }
        setCatalogBooks(bookMap);
      }
    });
  }, []);

  // 加载章节数据
  useEffect(() => {
    if (!book || !chapter) return;
    setLoading(true);
    setChapterData(null);
    setError(null);
    fetchListeningProgressFromCloud().catch(() => {});
    loadChapterData(book, chapter).then((data) => {
      if (!data) {
        setError("无法加载章节数据，请检查网络或稍后重试。");
      } else {
        setChapterData(data);
        const done = isChapterFinished(book, chapter);
        setIsDone(done);
        const supportsBlind =
          book === "voa" || data.book === "voa" || book === "fables" || data.book === "fables";
        setVoaListenMode(supportsBlind ? (done ? "intensive" : "blind") : "intensive");
        if (done) {
          // 页面加载时已是已听完，记入已庆祝，不播庆祝
          celebratedChaptersRef.current.add(`${book}/${chapter}`);
        }
      }
      setLoading(false);
    });
  }, [book, chapter]);

  // 高亮底衬跟随滑动 (复用 Motion Prompt #057 / #060 模式，约 0.24s power2.out)
  useLayoutEffect(() => {
    if (!highlightBackdropRef.current || !chapterData?.sentences?.length) return;
    const targetEl = sentenceRefs.current[currentSentIdx];
    if (!targetEl) return;

    if (isFirstHighlightRef.current) {
      isFirstHighlightRef.current = false;
      animateHighlightFollow(highlightBackdropRef.current, targetEl, { duration: 0, popLine: false });
    } else {
      animateHighlightFollow(highlightBackdropRef.current, targetEl);
    }
  }, [currentSentIdx, chapterData, voaListenMode]);

  // 译文展开/折叠后同步高亮底衬高度，并锚定当前句位置防止跳出视口
  useLayoutEffect(() => {
    const targetEl = sentenceRefs.current[currentSentIdxRef.current];
    if (highlightBackdropRef.current && targetEl) {
      animateHighlightFollow(highlightBackdropRef.current, targetEl, {
        duration: 0,
        popLine: false,
      });
    }
    const anchor = scrollAnchorRef.current;
    scrollAnchorRef.current = null;
    const scroller = document.getElementById("main-panel-content");
    if (anchor && scroller) {
      const anchorEl = sentenceRefs.current[anchor.idx];
      if (anchorEl) {
        const aRect = anchorEl.getBoundingClientRect();
        const delta = aRect.top - anchor.viewportTop;
        if (Math.abs(delta) > 0.5) {
          scroller.scrollTop += delta;
        }
        const bottomBound =
          playerDockRef.current?.getBoundingClientRect().top ?? window.innerHeight - 172;
        const updatedRect = anchorEl.getBoundingClientRect();
        if (updatedRect.bottom > bottomBound - 12) {
          scroller.scrollTop += updatedRect.bottom - (bottomBound - 12);
        }
      }
    }
  }, [showZh, expandedSents]);

  function findCurrentSentence(sentences: ListeningSentence[], t: number): number {
    for (let i = sentences.length - 1; i >= 0; i--) {
      if (t >= sentences[i].start) return i;
    }
    return 0;
  }

  // 音频事件监听（随 audio 挂载注册，与 currentSentIdx/loopSingle 解耦，避免闭包旧值与连带重载）
  useEffect(() => {
    if (loading || !chapterData) return;
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      const t = audio.currentTime;
      setCurrentTime(t);

      const cd = chapterDataRef.current;
      if (!cd) return;

      // 1. 单句模式检测：到句尾停播
      if (singlePlayEndRef.current !== null) {
        if (t >= singlePlayEndRef.current - 0.1 || audio.ended) {
          audio.pause();
          singlePlayEndRef.current = null;
          setIsPlaying(false);
          return;
        }
      }

      // 2. 单句循环检测：到句尾回跳本句开头
      if (loopSingleRef.current) {
        const sent = cd.sentences[currentSentIdxRef.current];
        if (sent && t >= sent.end - 0.1) {
          audio.currentTime = sent.start;
          setCurrentTime(sent.start);
          return;
        }
      }

      // 3. 计算当前句并高亮 / 自动滚动居中
      const idx = findCurrentSentence(cd.sentences, t);
      if (idx !== currentSentIdxRef.current) {
        currentSentIdxRef.current = idx;
        setCurrentSentIdx(idx);
        sentenceRefs.current[idx]?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }

      // 保存本地最近收听进度
      if (book && chapter) {
        saveRecentListening({
          book,
          chapter,
          title: cd.title,
          level: cd.level,
          sentenceCount: cd.sentences.length,
          duration: cd.duration || audio.duration || 1,
          currentTime: t,
        });
      }
    };

    const onDuration = () => {
      setDuration(audio.duration || 0);
      if (playbackRateRef.current) {
        audio.playbackRate = playbackRateRef.current;
      }
    };

    const onEnded = () => {
      if (loopSingleRef.current) {
        const cd = chapterDataRef.current;
        if (cd) {
          const sent = cd.sentences[currentSentIdxRef.current];
          if (sent) {
            audio.currentTime = sent.start;
            audio.play().catch(() => {});
            return;
          }
        }
      }
      setIsPlaying(false);
      if (book && chapter) {
        markChapterFinished(book, chapter, true);
        setIsDone(true);
        if (
          book === "voa" ||
          chapterDataRef.current?.book === "voa" ||
          book === "fables" ||
          chapterDataRef.current?.book === "fables"
        ) {
          setVoaListenMode("intensive");
        }
        setShowCompletionCard(true);
        const key = `${book}/${chapter}`;
        if (!celebratedChaptersRef.current.has(key)) {
          celebratedChaptersRef.current.add(key);
          setShowCelebration(true);
        }
      }
    };

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onDuration);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);

    if (audio.readyState >= 1 && audio.duration) {
      onDuration();
    }

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onDuration);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
    };
  }, [book, chapter, loading, chapterData]);

  // 音频加载（随 book/chapter/loading/chapterData 变化且元素挂载后执行，与 currentSentIdx、loopSingle 解耦）
  useEffect(() => {
    if (loading || !chapterData || !book || !chapter) return;
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = `/listening-data/v2/${book}/${chapter}.mp3`;
    audio.load();
    setIsPlaying(false);
    setCurrentTime(0);
    setCurrentSentIdx(0);
    currentSentIdxRef.current = 0;
    singlePlayEndRef.current = null;
  }, [book, chapter, loading, chapterData]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    singlePlayEndRef.current = null;
    if (audio.paused) {
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, []);

  const seekToSentence = useCallback(
    (idx: number) => {
      const audio = audioRef.current;
      const cd = chapterDataRef.current;
      if (!audio || !cd) return;
      const sent = cd.sentences[idx];
      if (!sent) return;
      singlePlayEndRef.current = null;
      currentSentIdxRef.current = idx;
      setCurrentSentIdx(idx);
      audio.currentTime = sent.start;
      setCurrentTime(sent.start);
      sentenceRefs.current[idx]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      if (audio.paused) {
        audio.play().then(() => setIsPlaying(true)).catch(() => {});
      }
    },
    []
  );

  const playSingleSentence = useCallback(
    (idx: number) => {
      const audio = audioRef.current;
      const cd = chapterDataRef.current;
      if (!audio || !cd) return;
      const sent = cd.sentences[idx];
      if (!sent) return;
      singlePlayEndRef.current = sent.end;
      currentSentIdxRef.current = idx;
      setCurrentSentIdx(idx);
      audio.currentTime = sent.start;
      setCurrentTime(sent.start);
      sentenceRefs.current[idx]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    },
    []
  );

  const prevSentence = useCallback(() => {
    const idx = Math.max(0, currentSentIdxRef.current - 1);
    seekToSentence(idx);
  }, [seekToSentence]);

  const nextSentence = useCallback(() => {
    const cd = chapterDataRef.current;
    if (!cd) return;
    const idx = Math.min(cd.sentences.length - 1, currentSentIdxRef.current + 1);
    seekToSentence(idx);
  }, [seekToSentence]);

  const handleSeek = useCallback((t: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    singlePlayEndRef.current = null;
    audio.currentTime = t;
    setCurrentTime(t);
    const cd = chapterDataRef.current;
    if (cd) {
      const idx = findCurrentSentence(cd.sentences, t);
      currentSentIdxRef.current = idx;
      setCurrentSentIdx(idx);
    }
  }, []);

  const changeRate = useCallback(() => {
    const rates = [0.75, 1, 1.25];
    const idx = rates.indexOf(playbackRateRef.current);
    const next = rates[(idx + 1) % rates.length];
    setPlaybackRate(next);
    playbackRateRef.current = next;
    if (audioRef.current) audioRef.current.playbackRate = next;
  }, []);

  const handleMarkDone = useCallback(() => {
    if (!book || !chapter || isDone) return;
    markChapterFinished(book, chapter, true);
    setIsDone(true);
    if (
      book === "voa" ||
      chapterDataRef.current?.book === "voa" ||
      book === "fables" ||
      chapterDataRef.current?.book === "fables"
    ) {
      setVoaListenMode("intensive");
    }
    setShowCompletionCard(true);
    forceUpdate((n) => n + 1);
    const key = `${book}/${chapter}`;
    if (!celebratedChaptersRef.current.has(key)) {
      celebratedChaptersRef.current.add(key);
      setShowCelebration(true);
    }
  }, [book, chapter, isDone]);

  const handleVoaQuizAllCorrect = useCallback(() => {
    if (!book || !chapter) return;
    markChapterFinished(book, chapter, true);
    setIsDone(true);
    forceUpdate((n) => n + 1);
    const key = `${book}/${chapter}`;
    if (!celebratedChaptersRef.current.has(key)) {
      celebratedChaptersRef.current.add(key);
      setShowCelebration(true);
    }
  }, [book, chapter]);

  // 构建 vocabMap
  const vocabMap = React.useMemo(() => {
    const m = new Map<string, VocabEntry>();
    if (!chapterData) return m;
    for (const v of chapterData.vocab ?? []) {
      m.set(v.w.toLowerCase(), v);
      for (const f of v.forms ?? []) m.set(f.toLowerCase(), v);
    }
    return m;
  }, [chapterData]);

  // 点词处理
  const handleWordClick = useCallback(
    (word: string, sentIdx: number, triggerEl?: HTMLElement | null) => {
      const clean = word.replace(/[^a-zA-Z'-]/g, "");
      if (!clean) return;
      if (triggerEl) {
        triggerWordRef.current = triggerEl;
        const rect = triggerEl.getBoundingClientRect();
        setWordAnchorRect({ top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right });
      } else {
        setWordAnchorRect(null);
      }
      setSelectedWord(clean);
      setSelectedSentIdx(sentIdx);
    },
    []
  );

  const handleCloseWordCard = useCallback(() => {
    setSelectedWord(null);
    setSelectedSentIdx(null);
    setWordAnchorRect(null);
    setTimeout(() => {
      triggerWordRef.current?.focus();
    }, 0);
  }, []);

  const isVoa = book === "voa" || chapterData?.book === "voa";
  const isFables = book === "fables" || chapterData?.book === "fables";
  const rawBookTitle =
    (book && catalogBooks[book]) ||
    (chapterData?.book && catalogBooks[chapterData.book]) ||
    chapterData?.book ||
    book ||
    "";
  const bookTitle = isVoa ? "VOA 慢速听力" : isFables ? "伊索寓言" : rawBookTitle;
  const { chapterPosition, totalChapters, nextChapter } = React.useMemo(
    () => resolveBookChapterNav(catalogData, book || "", chapter || ""),
    [catalogData, book, chapter]
  );

  const voaCatalogEntry = React.useMemo(() => {
    if (!isVoa || !catalogData || !chapter) return undefined;
    const voaBook = catalogData.books?.find((b) => b.book === "voa");
    return (
      voaBook?.chapters?.find((c) => c.chapter === chapter) ||
      catalogData.chapters?.find((c) => c.book === "voa" && c.chapter === chapter)
    );
  }, [isVoa, catalogData, chapter]);

  const fablesCatalogEntry = React.useMemo(() => {
    if (!isFables || !catalogData || !chapter) return undefined;
    const fablesBook = catalogData.books?.find((b) => b.book === "fables");
    return (
      fablesBook?.chapters?.find((c) => c.chapter === chapter) ||
      catalogData.chapters?.find((c) => c.book === "fables" && c.chapter === chapter)
    );
  }, [isFables, catalogData, chapter]);

  const voaLevel = (voaCatalogEntry?.level || chapterData?.level || "").trim().toLowerCase();
  const voaTierLabel = formatVoaTierLabel(voaLevel);
  const voaTitleZh = voaCatalogEntry?.title_zh?.trim() || chapterData?.title_zh?.trim() || "";
  const voaPositionLabel = isVoa
    ? formatVoaChapterPosition(voaLevel, chapterPosition, totalChapters)
    : null;

  const fablesLevel = (fablesCatalogEntry?.level || chapterData?.level || "a1").trim().toLowerCase();
  const fablesTitleZh = fablesCatalogEntry?.title_zh?.trim() || chapterData?.title_zh?.trim() || "";
  const fablesPositionLabel =
    isFables && chapterPosition !== null && totalChapters > 0
      ? `第 ${chapterPosition} 则 / 共 ${totalChapters} 则`
      : null;
  const positionBadgeLabel = voaPositionLabel || fablesPositionLabel;

  // 进入 VOA 章节时写入续听记录 sunnybridge_voa_last_visit_v1
  useEffect(() => {
    if (!isVoa || !chapterData || !chapter) return;
    writeVoaLastVisit({
      chapter,
      title_en: voaCatalogEntry?.title_en || chapterData.title || "",
      title_zh: voaTitleZh,
      level: voaLevel,
      at: Date.now(),
    });
  }, [isVoa, chapter, chapterData, voaCatalogEntry, voaTitleZh, voaLevel]);

  // 聚合 VOA 当前课已跟读句数（本地 + 云端历史）
  useEffect(() => {
    if (!isVoa || !chapter) {
      setVoaShadowedSet(new Set());
      return;
    }
    let mounted = true;
    setVoaShadowedSet(getLocalVoaShadowedForChapter(chapter));

    fetchCloudVoaShadowedMap().then((cloudMap) => {
      if (!mounted) return;
      const cloudSet = cloudMap[chapter];
      if (cloudSet && cloudSet.size > 0) {
        setVoaShadowedSet((prev) => {
          const merged = new Set(prev);
          cloudSet.forEach((s) => merged.add(s));
          return merged;
        });
      }
    });

    const onUpdated = () => {
      if (mounted) {
        setVoaShadowedSet(getLocalVoaShadowedForChapter(chapter));
      }
    };
    window.addEventListener(VOA_SHADOW_UPDATED_EVENT, onUpdated);
    return () => {
      mounted = false;
      window.removeEventListener(VOA_SHADOW_UPDATED_EVENT, onUpdated);
    };
  }, [isVoa, chapter]);

  // 进入伊索章节时写入续听记录 sunnybridge_fables_last_visit_v1
  useEffect(() => {
    if (!isFables || !chapterData || !chapter) return;
    writeFablesLastVisit({
      chapter,
      title_en: fablesCatalogEntry?.title_en || chapterData.title || "",
      title_zh: fablesTitleZh,
      level: fablesLevel,
      at: Date.now(),
    });
  }, [isFables, chapter, chapterData, fablesCatalogEntry, fablesTitleZh, fablesLevel]);

  // 聚合伊索当前则已跟读句数（本地 + 云端历史）
  useEffect(() => {
    if (!isFables || !chapter) {
      setFablesShadowedSet(new Set());
      return;
    }
    let mounted = true;
    setFablesShadowedSet(getLocalFablesShadowedForChapter(chapter));

    fetchCloudFablesShadowedMap().then((cloudMap) => {
      if (!mounted) return;
      const cloudSet = cloudMap[chapter];
      if (cloudSet && cloudSet.size > 0) {
        setFablesShadowedSet((prev) => {
          const merged = new Set(prev);
          cloudSet.forEach((s) => merged.add(s));
          return merged;
        });
      }
    });

    const onUpdated = () => {
      if (mounted) {
        setFablesShadowedSet(getLocalFablesShadowedForChapter(chapter));
      }
    };
    window.addEventListener(FABLES_SHADOW_UPDATED_EVENT, onUpdated);
    return () => {
      mounted = false;
      window.removeEventListener(FABLES_SHADOW_UPDATED_EVENT, onUpdated);
    };
  }, [isFables, chapter]);

  const coverUrl = resolveChapterImage(chapterData, currentSentIdx);

  useEffect(() => {
    setCoverImgError(false);
  }, [chapter, coverUrl]);

  // A3: 当前句打开纠错舱跟读
  const handleShadowSentence = useCallback(
    (sent: ListeningSentence, idx: number) => {
      if (!chapterData || !book || !chapter) return;
      const chapterAudioUrl = (chapterData as any)?.audio_url?.startsWith("http")
        ? (chapterData as any).audio_url
        : `/listening-data/v2/${book}/${chapter}.mp3`;
      const sentenceAudioUrl =
        (sent as any)?.audio_url || (sent as any)?.audioUrl || chapterAudioUrl;
      const hasStandaloneSentenceAudio = Boolean(
        (sent as any)?.audio_url || (sent as any)?.audioUrl
      );
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      const sentRef = sent.i ?? idx + 1;
      openAssessment({
        referenceText: sent.text,
        audioUrl: sentenceAudioUrl,
        ...(hasStandaloneSentenceAudio
          ? {}
          : { audioStart: sent.start, audioEnd: sent.end }),
        source: "listening",
        contextTitle: `${bookTitle} · ${chapterData.title}`,
        archiveContext: {
          source: "listening",
          contextRef: `${book}/${chapter}/${sentRef}`,
        },
        ...(isVoa
          ? {
              onSuccess: () => {
                recordVoaShadowSentence(chapter, sentRef);
                setVoaShadowedSet((prev) => {
                  const next = new Set(prev);
                  next.add(String(sentRef));
                  return next;
                });
              },
            }
          : isFables
          ? {
              onSuccess: () => {
                recordFablesShadowSentence(chapter, sentRef);
                setFablesShadowedSet((prev) => {
                  const next = new Set(prev);
                  next.add(String(sentRef));
                  return next;
                });
              },
            }
          : {}),
      });
    },
    [book, chapter, bookTitle, chapterData, isVoa, isFables, openAssessment]
  );

  // 跟读伊索寓意
  const handleShadowMoral = useCallback(() => {
    if (!chapterData?.moral_en || !book || !chapter) return;
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    openAssessment({
      referenceText: chapterData.moral_en,
      translation: chapterData.moral_zh,
      source: "listening",
      contextTitle: `${bookTitle} · ${chapterData.title} · 寓意`,
      archiveContext: {
        source: "listening",
        contextRef: `${book}/${chapter}/moral`,
      },
    });
  }, [book, chapter, bookTitle, chapterData, openAssessment]);

  // 打印文稿
  const handlePrint = useCallback(() => {
    if (!chapterData || !book || !chapter) return;
    const favSentencesMap = getFavSentencesLocal();
    const favSentSet = new Set<number>(favSentencesMap[book]?.[chapter] ?? []);

    const favWordsMap = getFavWordsLocal();
    const favWordSet = new Set<string>(favWordsMap[book]?.[chapter] ?? []);

    const hasZh = chapterData.sentences.some((s) => s.zh);
    const html = `<!DOCTYPE html><html><head><title>${chapterData.title} · 学习文稿</title>
<style>
  body{font-family:serif;max-width:700px;margin:auto;padding:2rem;line-height:1.8;color:var(--foreground, ${CANVAS_WARM_PALETTE.ink})}
  h1{font-size:1.4rem;margin-bottom:0.5rem}
  .meta{color:#666;font-size:0.85rem;margin-bottom:1.5rem}
  .summary{background:var(--warm-paper, ${CANVAS_WARM_PALETTE.warmPaper});border-left:3px solid var(--sun-orange, CANVAS_WARM_PALETTE.sunOrange);padding:0.75rem 1rem;margin-bottom:1.5rem;font-size:0.9rem}
  .sent{margin-bottom:0.75rem}
  .sent.faved{background:var(--parchment-light, ${CANVAS_WARM_PALETTE.parchmentLight});border-left:2px solid var(--amber-gold, ${CANVAS_WARM_PALETTE.amberGold});padding-left:0.5rem}
  .en{font-size:1rem}
  .zh{color:#666;font-size:0.88rem}
  .fav-section{margin-top:2rem;border-top:1px solid #ddd;padding-top:1rem}
  .vocab-item{display:inline-block;margin:0.25rem;background:var(--sand-border, ${CANVAS_WARM_PALETTE.sandBorder});border-radius:4px;padding:0.1rem 0.5rem;font-size:0.85rem}
  @media print{body{max-width:100%}}
</style></head><body>
<h1>${chapterData.title}</h1>
<div class="meta">${bookTitle} · 第 ${chapterData.chapter} 章 · ${Math.round(chapterData.duration / 60)} 分钟</div>
${chapterData.summary_zh || chapterData.zh_full ? `<div class="summary">${chapterData.summary_zh ?? chapterData.zh_full}</div>` : ""}
<div class="sentences">
${chapterData.sentences
  .map(
    (s, i) =>
      `<div class="sent${favSentSet.has(i) ? " faved" : ""}">
  <div class="en">${s.text}</div>
  ${hasZh && s.zh ? `<div class="zh">${s.zh}</div>` : ""}
</div>`
  )
  .join("")}
</div>
${
  favWordSet.size > 0
    ? `<div class="fav-section"><h3>收藏词汇</h3><div>
${[...favWordSet]
  .map((w) => {
    const e = vocabMap.get(w.toLowerCase());
    const senses = normalizeVocabDict(e);
    const first = senses[0];
    const desc = first?.def_cn
      ? " — " + first.def_cn
      : first?.def_en
      ? " — " + first.def_en
      : "";
    return `<span class="vocab-item">${w}${desc}</span>`;
  })
  .join("")}
</div></div>`
    : ""
}
${
  favSentSet.size > 0
    ? `<div class="fav-section"><h3>收藏句子</h3>
${chapterData.sentences
  .filter((_, i) => favSentSet.has(i))
  .map(
    (s) => `<div class="sent faved"><div class="en">${s.text}</div>${s.zh ? `<div class="zh">${s.zh}</div>` : ""}</div>`
  )
  .join("")}
</div>`
    : ""
}
</body></html>`;

    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.print();
  }, [chapterData, book, chapter, bookTitle, vocabMap]);

  // ---- 渲染 ----

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span className="text-muted-foreground text-sm">加载章节中…</span>
      </div>
    );
  }

  if (error || !chapterData) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3 text-destructive">
        <AlertCircle className="w-7 h-7" />
        <p className="text-sm">{error ?? "未知错误"}</p>
        <button className="text-sm text-primary underline" onClick={() => navigate(-1)}>
          返回
        </button>
      </div>
    );
  }

  const hasZh = chapterData.sentences.some((s) => s.zh);
  const hasOverview = !!(chapterData.summary_zh || chapterData.zh_full);
  const isWorld = chapterData.book === "world";
  const isVoaBlindMode = isVoa && voaListenMode === "blind";
  const isFablesBlindMode = isFables && voaListenMode === "blind";
  const isBlindMode = isVoaBlindMode || isFablesBlindMode;
  const keySentenceIdx = isFables
    ? findFableKeySentenceIndex(chapterData.sentences, chapterData.vocab)
    : null;
  const fablesShadowedCount = Math.min(chapterData.sentences.length, fablesShadowedSet.size);

  const currentSent = chapterData.sentences[currentSentIdx];
  const sentPhrasesRaw = currentSent
    ? chapterData.phrases?.[String(currentSent.i)] ?? []
    : [];

  return (
    <div className="no-text-boost max-w-5xl mx-auto px-4 pt-4 pb-[calc(14rem+env(safe-area-inset-bottom,0px))] min-[1280px]:pb-4 space-y-4">
      {/* 隐藏音频元素 */}
      <audio ref={audioRef} preload="metadata" />

      {/* 面包屑 + 章节位置感 */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
        {isVoa ? (
          <>
            <Link to="/voa" className="hover:text-foreground flex items-center gap-1 shrink-0 min-h-[44px] py-2 font-medium">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>VOA 慢速听力</span>
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium truncate">{chapterData.title}</span>
          </>
        ) : isFables ? (
          <>
            <Link to="/fables" className="hover:text-foreground flex items-center gap-1 shrink-0 min-h-[44px] py-2 font-medium">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>伊索寓言</span>
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium truncate">{chapterData.title}</span>
          </>
        ) : (
          <>
            <Link to="/listening" className="hover:text-foreground flex items-center gap-1 shrink-0 min-h-[44px] py-2">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>书架</span>
            </Link>
            <span>/</span>
            <Link
              to={`/listening/${chapterData.book}`}
              className="hover:text-foreground shrink-0 min-h-[44px] inline-flex items-center py-2"
            >
              {bookTitle}
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium truncate">{chapterData.title}</span>
          </>
        )}
        {(positionBadgeLabel || (chapterPosition !== null && totalChapters > 0)) && (
          <span
            data-testid="chapter-position-badge"
            className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#E7F2EF] text-[#0F7B7A] text-xs font-bold tabular-nums shrink-0 whitespace-nowrap"
          >
            {positionBadgeLabel || `第 ${chapterPosition} 章 / 共 ${totalChapters} 章`}
          </span>
        )}
        {isVoa && (
          <span
            data-testid="voa-shadow-progress-badge"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E7F2EF] text-[#123B3C] border border-[#D3E4DE] text-xs font-bold tabular-nums shrink-0 whitespace-nowrap"
          >
            <Mic className="w-3 h-3 text-[#0F7B7A]" aria-hidden="true" />
            <span>已跟读 {voaShadowedSet.size}/{chapterData.sentences.length} 句</span>
          </span>
        )}
      </div>

      {/* 章节标题 + 操作 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">{chapterData.title}</h1>
          {chapterData.title_zh && (
            <p className="text-sm text-muted-foreground">{chapterData.title_zh}</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {isVoa && (
            <VoaListenModeToggle
              mode={voaListenMode}
              onChange={handleVoaModeChange}
              compact
            />
          )}
          {isFables && (
            <VoaListenModeToggle
              mode={voaListenMode}
              onChange={handleVoaModeChange}
              testIdPrefix="fables"
              compact
            />
          )}
          {hasZh && !isBlindMode && (
            <button
              type="button"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] py-1.5 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-2 rounded-full shrink-0"
              onClick={handleToggleShowZh}
              title={showZh ? "关闭全显中文翻译" : "开启全显中文翻译"}
              aria-pressed={showZh}
            >
              <span
                className={`h-8 px-2.5 border rounded-full text-xs font-semibold flex items-center gap-1 transition-all whitespace-nowrap ${
                  showZh
                    ? "border-[#0F7B7A] bg-[#0F7B7A] text-white hover:bg-[#0A5E5D]"
                    : "border-[#D3E4DE] bg-white text-[#4E6B69] hover:bg-[#F3FAF8]"
                }`}
              >
                {showZh ? (
                  <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" aria-hidden="true" />
                ) : (
                  <Languages className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>中文翻译</span>
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={isDone}
            onClick={handleMarkDone}
            title={isDone ? "已听完" : "标记听完"}
            aria-disabled={isDone}
            data-testid="player-mark-done-btn"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] py-1.5 bg-transparent border-0 cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-2 rounded-full shrink-0"
          >
            <span
              className={`h-8 px-3 border rounded-full text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors shadow-sm ${
                isDone
                  ? "border-[#3FA46A]/40 bg-[#E7F2EF]/70 text-[#2C7A4F] opacity-85"
                  : "border-[#D3E4DE] bg-white text-[#123B3C] hover:bg-[#F3FAF8]"
              }`}
            >
              {!isDone && <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{isDone ? "已听完" : "标记听完"}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            title="打印文稿"
            aria-label="打印文稿"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] py-1.5 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-2 rounded-full shrink-0"
          >
            <span className="h-8 px-3 border border-input bg-transparent hover:bg-muted rounded-full text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shadow-sm transition-colors">
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>文稿</span>
            </span>
          </button>
        </div>
      </div>

      {/* 伊索寓言轻量任务路径提示（不做打卡/连听天数） */}
      {isFables && (
        <div
          data-testid="fables-task-hint"
          className="rounded-md border border-[#D3E4DE] bg-[#F3FAF8] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#123B3C]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5 text-[#0F7B7A] shrink-0" aria-hidden="true" />
            <span>先听一遍 → 跟读重点句 → 看寓意</span>
          </span>
          <span className="text-[11px] text-[#0F7B7A] font-bold tabular-nums shrink-0">
            已跟读 {fablesShadowedCount}/{chapterData.sentences.length} 句
          </span>
        </div>
      )}

      {/* B1/world 梗概卡（无逐句 zh 时在页顶展示） */}
      {hasOverview && !hasZh && (
        <div className="bg-muted/60 border rounded-md p-4 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            {isWorld ? "导览" : "章节梗概"}
          </p>
          <p className="text-sm leading-relaxed">
            {chapterData.summary_zh ?? chapterData.zh_full}
          </p>
        </div>
      )}

      {/* 主体：左图右文 */}
      <div className="flex flex-col md:flex-row gap-6">
        {/* 左：封面图（有 image_url/scenes 优先显示真图；VOA/伊索无图用海洋青排版封面，其他书无图用占位框） */}
        <div className="md:w-48 flex-shrink-0">
          {coverUrl && !(isFables && coverImgError) ? (
            <img
              src={coverUrl}
              alt={chapterData.title}
              data-testid={isFables ? "fables-cover-img" : undefined}
              onError={isFables ? () => setCoverImgError(true) : undefined}
              className={
                isFables
                  ? "w-44 h-44 md:w-48 md:h-48 object-cover rounded-md shadow mx-auto md:mx-0"
                  : "w-full md:w-48 h-36 md:h-64 object-cover rounded-md shadow"
              }
            />
          ) : isVoa ? (
            <div
              data-testid="voa-typographic-cover"
              className="w-full md:w-48 min-h-[112px] md:h-64 rounded-md bg-gradient-to-br from-[#0F7B7A] to-[#0A5E5D] text-white p-4 flex flex-col justify-between shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-xs font-bold text-white">
                  <span
                    className={`size-2 rounded-full ${getVoaLevelDotClass(voaLevel)}`}
                    aria-hidden="true"
                  />
                  <span>{voaTierLabel}</span>
                </span>
                <span className="text-[11px] font-semibold text-white/80">VOA 慢速听力</span>
              </div>
              <div className="space-y-1 mt-3">
                <div className="font-serif text-base md:text-lg font-bold leading-snug line-clamp-2 text-white">
                  {chapterData.title}
                </div>
                {voaTitleZh && (
                  <div className="text-xs font-medium text-white/85 line-clamp-1">
                    {voaTitleZh}
                  </div>
                )}
              </div>
            </div>
          ) : isFables ? (
            <div
              data-testid="fables-typographic-cover"
              className="w-full md:w-48 rounded-md bg-gradient-to-br from-[#0F7B7A] to-[#0A5E5D] text-white px-3.5 py-2.5 md:p-4 flex items-center md:flex-col md:items-stretch justify-between gap-2.5 shadow-sm"
            >
              <div className="min-w-0 flex-1 space-y-0.5 md:order-2 md:mt-2">
                <div className="font-serif text-sm md:text-base font-bold leading-snug line-clamp-1 md:line-clamp-2 text-white">
                  {chapterData.title}
                </div>
                {fablesTitleZh && (
                  <div className="text-xs font-medium text-white/85 line-clamp-1">
                    {fablesTitleZh}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end md:justify-between gap-2 shrink-0 md:order-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-xs font-bold text-white">
                  <span
                    className={`size-2 rounded-full ${LEVEL_DOT_CLASS[fablesLevel] || "bg-[#4A90D9]"}`}
                    aria-hidden="true"
                  />
                  <span>{fablesLevel.toUpperCase()}</span>
                </span>
                <span className="hidden md:inline text-[11px] font-semibold text-white/80">伊索寓言</span>
              </div>
            </div>
          ) : (
            <div className="w-full md:w-48 h-36 md:h-64 bg-muted rounded-md flex items-center justify-center">
              <BookOpen className="w-12 h-12 text-muted-foreground/30" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* 右：VOA 盲听显示提示卡；伊索盲听隐藏原文但保留逐句音频/跟读/折叠译文；精听显示生词预热 + 原文逐句 + 寓意/小测 */}
        {isVoaBlindMode ? (
          <div className="flex-1">
            <VoaBlindModePanel
              onSwitchToIntensive={() => handleVoaModeChange("intensive")}
            />
          </div>
        ) : (
          <div className="flex-1 space-y-4">
            {isFablesBlindMode && (
              <VoaBlindModePanel
                testIdPrefix="fables"
                description="当前隐藏英文原文，专注用耳朵听懂故事大意。译文默认折叠，点句跟读不受影响，播完或随时切至精听。"
                onSwitchToIntensive={() => handleVoaModeChange("intensive")}
                onShadowCurrent={
                  currentSent
                    ? () => handleShadowSentence(currentSent, currentSentIdx)
                    : undefined
                }
                shadowCurrentLabel="跟读当前句"
              />
            )}
            {isVoa && (
              <VoaWarmupVocab key={chapter} vocab={chapterData.vocab} />
            )}
            {isFables && !isFablesBlindMode && (
              <VoaWarmupVocab
                key={`fables-${chapter}`}
                vocab={chapterData.vocab}
                book={book}
                chapter={chapter}
                enableFav
                testIdPrefix="fables"
                favVersion={favUpdateVer}
                onFavChange={() => forceUpdate((n) => n + 1)}
              />
            )}

            <div className="space-y-1.5 relative">
          {/* 高亮滑动底衬 (Motion Prompt #057 / #060) */}
          <div
            ref={highlightBackdropRef}
            className="sb-line-indicator pointer-events-none absolute left-0 right-0 z-0 rounded-2xl bg-warm-paper ring-1 ring-sun-orange border border-sand-border"
            aria-hidden="true"
            style={{
              top: 0,
              height: 0,
              opacity: 0,
            }}
          />
          {chapterData.sentences.map((sent, idx) => {
            const isActive = idx === currentSentIdx;
            const isPast = idx < currentSentIdx;
            const favSent = isSentenceFaved(book!, chapter!, idx);
            const isZhVisible = isFablesBlindMode
              ? !!sent.zh && expandedSents.has(idx)
              : !!sent.zh && (showZh || expandedSents.has(idx));
            const sentRefKey = String(sent.i ?? idx + 1);
            const isSentShadowed =
              (isVoa && voaShadowedSet.has(sentRefKey)) ||
              (isFables && fablesShadowedSet.has(sentRefKey));
            const isKeySentence = isFables && keySentenceIdx === idx;

            return (
              <div
                key={sent.i}
                ref={(el) => { sentenceRefs.current[idx] = el; }}
                data-testid={isKeySentence ? "fables-key-sentence" : undefined}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    seekToSentence(idx);
                  }
                }}
                className={`group flex items-start gap-2 rounded-2xl px-2.5 py-2.5 cursor-pointer transition-colors relative z-10 scroll-mt-16 scroll-mb-56 ${
                  isActive
                    ? "now text-ink !bg-transparent !ring-0 !border-transparent"
                    : isPast
                    ? "text-warm-muted/60 hover:bg-warm-paper/50"
                    : "hover:bg-warm-paper/50"
                }`}
                onClick={() => seekToSentence(idx)}
              >
                {/* 行首 ▶ 只播本句 */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playSingleSentence(idx);
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                  }}
                  className={`mt-1 text-primary flex-shrink-0 transition-opacity ${
                    isActive ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  }`}
                  title="播放本句"
                  aria-label="播放本句"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <div className="flex-1 min-w-0 space-y-1">
                  {isKeySentence && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F2A93B]/20 text-[#9A5B00] border border-[#F2A93B]/50">
                        重点句
                      </span>
                    </div>
                  )}

                  {/* 英文句（盲听隐藏原文；精听可点词） */}
                  {isFablesBlindMode ? (
                    <p className={`text-sm leading-relaxed ${isActive ? "text-ink font-semibold" : "text-muted-foreground"}`}>
                      第 {idx + 1} 句 · 盲听中（原文已隐藏）
                    </p>
                  ) : (
                    <p className={`text-base leading-relaxed font-serif ${isActive ? "text-ink font-semibold" : "text-ink/90"}`}>
                      {sent.text.split(/(\s+)/).map((token, ti) => {
                        const clean = token.replace(/[^a-zA-Z'-]/g, "");
                        if (!clean) return <span key={ti}>{token}</span>;
                        const inVocab = vocabMap.has(clean.toLowerCase());
                        return (
                          <span
                            key={ti}
                            role="button"
                            tabIndex={isActive ? 0 : -1}
                            aria-label={`查词：${clean}`}
                            title={inVocab ? "查看生词释义卡" : "查词"}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleWordClick(clean, idx, e.currentTarget);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                handleWordClick(clean, idx, e.currentTarget);
                              }
                            }}
                            className={`cursor-pointer hover:underline hover:decoration-dotted ${
                              inVocab
                                ? isFables
                                  ? "text-primary font-semibold underline decoration-dashed decoration-primary/60 underline-offset-4"
                                  : "text-primary font-semibold"
                                : ""
                            }`}
                          >
                            {token}
                          </span>
                        );
                      })}
                    </p>
                  )}

                  {/* 译文行（默认折叠，受全局开关或逐句「译」控制；盲听下仅逐句折叠） */}
                  {isZhVisible && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {sent.zh}
                    </p>
                  )}

                  {/* A3 / 重点句跟读挑战：当前句「跟读」 + 重点句「跟读挑战」 + 盲听下保留逐句跟读入口 */}
                  {(isActive || isKeySentence || isFablesBlindMode) && (
                    <div className="pt-0.5 flex items-center gap-2 flex-wrap">
                      {isKeySentence && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleShadowSentence(sent, idx);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          title="跟读挑战重点句"
                          aria-label="跟读挑战"
                          data-testid="fables-key-sentence-btn"
                          className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-bold bg-[#0F7B7A] text-white hover:bg-[#0A5E5D] active:scale-95 transition-all shadow-2xs cursor-pointer"
                        >
                          <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>跟读挑战</span>
                        </button>
                      )}
                      {isActive ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleShadowSentence(sent, idx);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          title="跟读本句"
                          aria-label="跟读本句"
                          data-testid="player-shadow-btn"
                          className="inline-flex items-center justify-start min-h-[44px] min-w-[44px] py-2 pr-2 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-2 rounded-full"
                        >
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-[#0F7B7A] text-white hover:bg-[#0A5E5D] active:scale-95 transition-all shadow-2xs">
                            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>跟读</span>
                          </span>
                        </button>
                      ) : (
                        isFablesBlindMode &&
                        !isKeySentence && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleShadowSentence(sent, idx);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            title="跟读本句"
                            aria-label="跟读本句"
                            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-full text-xs font-bold border border-[#0F7B7A]/40 bg-white text-[#0F7B7A] hover:bg-[#E7F2EF] active:scale-95 transition-all cursor-pointer"
                          >
                            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>跟读</span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* 行尾：已跟读标记 + 逐句「译」开关 + 收藏句 */}
                <div className="flex items-center gap-1.5 pt-0.5 flex-shrink-0">
                  {isSentShadowed && (
                    <span
                      data-testid={isVoa ? `voa-sent-shadowed-${idx}` : `fables-sent-shadowed-${idx}`}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E7F2EF] text-[#0F7B7A] border border-[#D3E4DE] shrink-0"
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                      <span>已跟读</span>
                    </span>
                  )}
                  {sent.zh && (
                    <button
                      type="button"
                      disabled={!isFablesBlindMode && showZh}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSentenceZh(idx);
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                      }}
                      title={
                        !isFablesBlindMode && showZh
                          ? "全局译文已开启"
                          : expandedSents.has(idx)
                          ? "收起译文"
                          : "展开译文"
                      }
                      aria-label={expandedSents.has(idx) ? "收起译文" : "展开译文"}
                      aria-expanded={isZhVisible}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                        !isFablesBlindMode && showZh
                          ? "border-[#0F7B7A]/30 bg-[#E7F2EF] text-[#0F7B7A]/70 cursor-default"
                          : expandedSents.has(idx)
                          ? "border-[#0F7B7A] bg-[#0F7B7A] text-white"
                          : "border-[#D3E4DE] bg-white text-[#4E6B69] hover:border-[#0F7B7A] hover:text-[#0F7B7A]"
                      }`}
                    >
                      译
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavSentence(book!, chapter!, idx);
                      forceUpdate((n) => n + 1);
                    }}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                    }}
                    title={favSent ? "取消收藏句子" : "收藏句子"}
                    aria-label={favSent ? "取消收藏句子" : "收藏句子"}
                    className={`p-1 transition-opacity ${
                      isActive || favSent
                        ? "opacity-100"
                        : "opacity-80 md:opacity-0 md:group-hover:opacity-100"
                    }`}
                  >
                    {favSent ? (
                      <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-400" aria-hidden="true" />
                    ) : (
                      <Heart className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
            </div>

            {isFables && (chapterData.moral_en || chapterData.moral_zh) && (
              isDone ? (
                <section
                  aria-label="本则寓意"
                  data-testid="fables-moral-card"
                  className="rounded-xl border border-[#D3E4DE] bg-[#F3FAF8] p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F7B7A]">
                      <Lightbulb className="size-4 shrink-0" aria-hidden="true" />
                      <span>本则寓意</span>
                    </div>
                    {chapterData.moral_en && (
                      <button
                        type="button"
                        onClick={handleShadowMoral}
                        data-testid="fables-moral-shadow-btn"
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-bold bg-[#0F7B7A] text-white hover:bg-[#0A5E5D] active:scale-95 transition-all shadow-2xs cursor-pointer"
                      >
                        <Mic className="size-3.5" aria-hidden="true" />
                        <span>跟读寓意</span>
                      </button>
                    )}
                  </div>
                  {chapterData.moral_en && (
                    <p className="font-serif text-base font-bold text-[#123B3C] leading-relaxed">
                      {chapterData.moral_en}
                    </p>
                  )}
                  {chapterData.moral_zh && (
                    <p className="text-xs sm:text-sm text-[#4E6B69] leading-relaxed">
                      {chapterData.moral_zh}
                    </p>
                  )}
                </section>
              ) : (
                <div
                  data-testid="fables-moral-locked"
                  className="rounded-xl border border-dashed border-[#D3E4DE] bg-white/80 px-4 py-3 flex items-center gap-2 text-xs font-semibold text-[#4E6B69]"
                >
                  <Lightbulb className="size-4 text-[#0F7B7A] shrink-0" aria-hidden="true" />
                  <span>听完揭晓寓意</span>
                </div>
              )
            )}

            {isFables && chapter && (
              <FablesQuizPanel
                key={`fables-quiz-${chapter}`}
                chapter={chapter}
                onAllCorrect={handleVoaQuizAllCorrect}
              />
            )}

            {isVoa && chapter && (
              <VoaQuizPanel
                key={chapter}
                chapter={chapter}
                onAllCorrect={handleVoaQuizAllCorrect}
              />
            )}
          </div>
        )}
      </div>

      {/* 固定底部播放控制坞：置于 MobileTabBar 之上，留 ≥12px 分隔与独立背景层级，播放键不跨层压线 */}
      <div
        ref={playerDockRef}
        className="fixed left-0 right-0 bottom-[calc(59px+env(safe-area-inset-bottom,0px))] z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-[#D3E4DE] dark:border-slate-800 shadow-[0_-6px_20px_rgba(18,59,60,0.08)] px-4 pt-2 pb-3.5"
      >
        <div className="max-w-5xl mx-auto">
          {/* 细线进度轨道（与桌面播放器对齐） */}
          {(() => {
            const effectiveDuration = duration > 0 ? duration : chapterData.duration || 0;
            const playedFraction = effectiveDuration > 0 ? currentTime / effectiveDuration : 0;
            return (
              <div>
                <div
                  className="sb-progress-track relative py-2 cursor-pointer select-none group"
                  onClick={(e) => {
                    if (effectiveDuration <= 0) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    handleSeek(frac * effectiveDuration);
                  }}
                  title="点击跳转播放进度"
                  role="slider"
                  aria-label="播放进度"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(effectiveDuration)}
                  aria-valuenow={Math.round(currentTime || 0)}
                  aria-valuetext={`${fmt(currentTime)} / ${fmt(effectiveDuration)}`}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (effectiveDuration <= 0) return;
                    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                      e.preventDefault();
                      handleSeek(Math.max(0, currentTime - 5));
                    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                      e.preventDefault();
                      handleSeek(Math.min(effectiveDuration, currentTime + 5));
                    } else if (e.key === "Home") {
                      e.preventDefault();
                      handleSeek(0);
                    } else if (e.key === "End") {
                      e.preventDefault();
                      handleSeek(effectiveDuration);
                    }
                  }}
                >
                  <div className="relative h-[5px] w-full rounded-full bg-[#D3E4DE]">
                    <div
                      className="h-full rounded-full bg-[#0F7B7A] transition-[width] duration-200 ease-linear motion-reduce:transition-none"
                      style={{ width: `${Math.min(100, Math.max(0, playedFraction * 100))}%` }}
                    />
                    <div
                      className="sb-progress-thumb absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-2.5 rounded-full bg-[#0F7B7A] pointer-events-none shadow-sm transition-[left] duration-200 ease-linear motion-reduce:transition-none"
                      style={{ left: `${Math.min(100, Math.max(0, playedFraction * 100))}%` }}
                    />
                  </div>
                </div>
                <div className="flex justify-between text-xs text-muted-foreground mt-0.5 px-0.5 tabular-nums">
                  <span>{fmt(currentTime)}</span>
                  <span>{fmt(effectiveDuration)}</span>
                </div>
              </div>
            );
          })()}

          {/* 播放控制栏（移动端热区 ≥44px） */}
          <div className="flex items-center justify-center gap-3 pt-1">
            {/* 倍速 */}
            <button
              type="button"
              onClick={changeRate}
              data-testid="player-rate-btn"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] py-1.5 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-2 rounded-full"
              title={`倍速 ${playbackRate}×（切换 0.75× / 1× / 1.25×）`}
              aria-label={`倍速 ${playbackRate}×`}
            >
              <span
                className={`inline-flex items-center justify-center text-xs font-mono w-11 h-8 text-center border rounded-full transition-colors ${
                  playbackRate !== 1
                    ? "bg-[#0F7B7A] border-[#0F7B7A] text-white"
                    : "bg-white border-[#D3E4DE] text-[#4E6B69] hover:text-foreground"
                }`}
              >
                {playbackRate}×
              </span>
            </button>

            {/* 上一句 */}
            <Button
              variant="ghost"
              size="icon"
              onClick={prevSentence}
              data-testid="player-prev-btn"
              className="min-w-[44px] min-h-[44px] h-11 w-11 p-2.5 rounded-full"
              title="上一句"
              aria-label="上一句"
            >
              <SkipBack className="w-5 h-5" aria-hidden="true" />
            </Button>

            {/* 播放/暂停 */}
            <Button
              variant="default"
              size="icon"
              onClick={togglePlay}
              data-testid="player-play-btn"
              className="w-12 h-12 min-w-[44px] min-h-[44px] rounded-full bg-sun-orange hover:bg-sun-orange-hover text-white shadow-none border-none"
              title={isPlaying ? "暂停" : "播放"}
              aria-label={isPlaying ? "暂停" : "播放"}
            >
              {isPlaying ? (
                <Pause className="w-6 h-6" aria-hidden="true" />
              ) : (
                <Play className="w-6 h-6" aria-hidden="true" />
              )}
            </Button>

            {/* 下一句 */}
            <Button
              variant="ghost"
              size="icon"
              onClick={nextSentence}
              data-testid="player-next-btn"
              className="min-w-[44px] min-h-[44px] h-11 w-11 p-2.5 rounded-full"
              title="下一句"
              aria-label="下一句"
            >
              <SkipForward className="w-5 h-5" aria-hidden="true" />
            </Button>

            {/* 单句循环 */}
            <button
              type="button"
              onClick={() => setLoopSingle((v) => !v)}
              data-testid="player-loop-btn"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] py-0.5 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-2 rounded-full"
              title="单句循环"
              aria-label="单句循环"
              aria-pressed={loopSingle}
            >
              <span
                className={`inline-flex items-center justify-center p-2 rounded-full border transition-colors ${
                  loopSingle
                    ? "bg-[#0F7B7A] border-[#0F7B7A] text-white"
                    : "bg-white border-[#D3E4DE] text-[#4E6B69] hover:text-foreground"
                }`}
              >
                <Repeat1 className="w-5 h-5" aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* 查词卡 */}
      {selectedWord && (
        <WordCard
          word={selectedWord}
          vocabMap={vocabMap}
          phrasesForSentence={
            selectedSentIdx !== null && chapterData.phrases
              ? chapterData.phrases[
                  String(chapterData.sentences[selectedSentIdx]?.i)
                ] ?? []
              : []
          }
          book={book!}
          chapter={chapter!}
          sentenceEn={
            selectedSentIdx !== null && chapterData.sentences[selectedSentIdx]?.text
              ? chapterData.sentences[selectedSentIdx].text
              : undefined
          }
          anchorRect={wordAnchorRect}
          onClose={handleCloseWordCard}
          onFavChange={() => forceUpdate((n) => n + 1)}
        />
      )}
      {/* 完成庆祝动效层 */}
      {showCelebration && (
        <ChapterCelebration onComplete={() => setShowCelebration(false)} />
      )}
      {/* 听完收尾卡 */}
      <ChapterCompletionCard
        open={showCompletionCard}
        bookTitle={bookTitle}
        chapterTitle={chapterData.title}
        chapterPosition={chapterPosition}
        totalChapters={totalChapters}
        positionLabel={positionBadgeLabel}
        backShelfLabel={isVoa ? "回 VOA 列表" : isFables ? "回伊索寓言" : "回书架"}
        isFables={isFables}
        moralEn={chapterData.moral_en}
        moralZh={chapterData.moral_zh}
        shadowedCount={isFables ? fablesShadowedCount : undefined}
        vocab={chapterData.vocab || []}
        sentences={chapterData.sentences || []}
        nextChapter={nextChapter}
        onShadowSentence={handleShadowSentence}
        onNavigateNext={(nextCh) => navigate(`/listening/${book}/${nextCh}`)}
        onNavigateShelf={() => navigate(isVoa ? "/voa" : isFables ? "/fables" : "/listening")}
        onClose={() => setShowCompletionCard(false)}
      />
    </div>
  );
}
