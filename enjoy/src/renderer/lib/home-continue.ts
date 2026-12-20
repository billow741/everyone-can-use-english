import { useState, useEffect, useMemo } from "react";
import dayjs from "@renderer/lib/dayjs";
import {
  ALL_39_PHONEMES,
  getPhonemeMasteryMap,
  subscribePhonemeMastery,
} from "@renderer/lib/phoneme-data";
import {
  getDialoguePack,
  getDialogueProgress,
  subscribeDialogueProgress,
  DialoguePack,
  DialogueProgressMap,
} from "@renderer/lib/dialogue-service";
import { getFinishedLocal } from "@renderer/lib/listening-sync";
import { getRecentListening, RecentListeningItem } from "@renderer/lib/desktop-data";
import { useVocabularyCount } from "@renderer/lib/vocab-count";
import { getStoredAccount, ACCOUNT_CHANGED_EVENT } from "@renderer/lib/account-auth-service";
import {
  calculateLevelProgress,
  determineCurrentLevel,
  LEVEL_METAS,
  LevelKey,
  LevelProgressInfo,
  useLevelRegistry,
} from "@renderer/lib/level-registry";

export interface HomeTaskCard {
  id: "phonics" | "dialogues" | "listening" | "vocabulary";
  eyebrow: string;
  title: string;
  subtitle: string;
  link: string;
  tone: "amber" | "teal";
  hasProgress: boolean;
  priority: number;
}

export interface HeroPrimaryCta {
  kind: "assessment" | "link";
  label: string;
  link?: string;
}

export function isGuestAccount(user: UserType | null | undefined): boolean {
  // 已登录注册账号即非游客：本地练习身份的 isGuest 不再覆盖账号态（2026-12-20）。
  if (getStoredAccount()) return false;
  if (!user) return true;
  if (user.isGuest) return true;
  const id = String(user.id || "");
  if (!id || id === "sunnybridge_guest" || id.startsWith("guest_")) return true;
  return false;
}

export function getTodayPronunciationCount(): number {
  if (typeof window === "undefined") return 0;
  try {
    const key = "sb_daily_assessments_" + dayjs().format("YYYY-MM-DD");
    const val = localStorage.getItem(key);
    const num = val ? parseInt(val, 10) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function hasAnyRealProgress(params?: {
  masteryMap?: Record<string, boolean>;
  dialogueProgress?: DialogueProgressMap;
  recentListening?: RecentListeningItem | null;
  vocabCount?: number;
  todayPronunciationCount?: number;
}): boolean {
  const masteryMap = params?.masteryMap ?? getPhonemeMasteryMap();
  const masteredCount = ALL_39_PHONEMES.filter((p) => !!masteryMap[p.slug]).length;
  if (masteredCount > 0) return true;

  const dialogueProgress = params?.dialogueProgress ?? getDialogueProgress();
  for (const prog of Object.values(dialogueProgress || {})) {
    if (!prog) continue;
    if ((prog.stars || 0) > 0) return true;
    if (prog.bestScores && Object.keys(prog.bestScores).length > 0) return true;
  }

  const recent = params?.recentListening !== undefined ? params.recentListening : getRecentListening();
  if (recent && recent.progressPercent > 0) return true;

  const finishedMap = getFinishedLocal();
  for (const bookMap of Object.values(finishedMap || {})) {
    if (bookMap && typeof bookMap === "object") {
      if (Object.values(bookMap).some(Boolean)) return true;
    }
  }

  if ((params?.vocabCount ?? 0) > 0) return true;
  if ((params?.todayPronunciationCount ?? getTodayPronunciationCount()) > 0) return true;

  return false;
}

export function useHomeContinueData(user: UserType | null | undefined) {
  const [, setAccountTick] = useState(0);
  useEffect(() => {
    const onChange = () => setAccountTick((t) => t + 1);
    window.addEventListener(ACCOUNT_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, onChange);
  }, []);
  const isGuest = isGuestAccount(user);
  const vocabCount = useVocabularyCount();
  const { resources } = useLevelRegistry();

  const [masteryMap, setMasteryMap] = useState<Record<string, boolean>>(() =>
    getPhonemeMasteryMap()
  );
  const [dialogueProgress, setDialogueProgress] = useState<DialogueProgressMap>(() =>
    getDialogueProgress()
  );
  const [dialoguePack, setDialoguePack] = useState<DialoguePack | null>(null);
  const [todayPronunciationCount, setTodayPronunciationCount] = useState<number>(() =>
    getTodayPronunciationCount()
  );

  useEffect(() => {
    const unsubP = subscribePhonemeMastery((state) => {
      if (state?.masteryMap) setMasteryMap(state.masteryMap);
    });
    const unsubD = subscribeDialogueProgress((prog) => {
      setDialogueProgress(prog);
    });
    let mounted = true;
    getDialoguePack()
      .then((data) => {
        if (mounted) setDialoguePack(data);
      })
      .catch(() => {});

    const refreshToday = () => setTodayPronunciationCount(getTodayPronunciationCount());
    window.addEventListener("storage", refreshToday);

    return () => {
      mounted = false;
      unsubP();
      unsubD();
      window.removeEventListener("storage", refreshToday);
    };
  }, []);

  const recentListening = useMemo<RecentListeningItem | null>(() => {
    return getRecentListening();
  }, []);

  const masteredPhonemesCount = useMemo(
    () => ALL_39_PHONEMES.filter((p) => !!masteryMap[p.slug]).length,
    [masteryMap]
  );

  const nextPhoneme = useMemo(
    () => ALL_39_PHONEMES.find((p) => !masteryMap[p.slug]) || null,
    [masteryMap]
  );

  const dialogueTarget = useMemo(() => {
    if (!dialoguePack?.lessons?.length) return null;
    for (const lesson of dialoguePack.lessons) {
      const prog = dialogueProgress[lesson.lessonId];
      if (!prog || prog.stars === 0) {
        const practiced = prog ? Object.keys(prog.bestScores || {}).length : 0;
        return {
          lesson,
          practiced,
          total: lesson.lines.length,
          allDone: false,
        };
      }
    }
    return { lesson: null, practiced: 0, total: 0, allDone: true };
  }, [dialoguePack, dialogueProgress]);

  const dialogueDoneCount = useMemo(
    () => Object.values(dialogueProgress).filter((v) => (v?.stars || 0) > 0).length,
    [dialogueProgress]
  );

  const currentLevel = useMemo(() => {
    const map: Record<LevelKey, LevelProgressInfo> = {
      a0: calculateLevelProgress("a0", resources, { masteryMap, dialogueProgress }),
      a1: calculateLevelProgress("a1", resources, { masteryMap, dialogueProgress }),
      a2: calculateLevelProgress("a2", resources, { masteryMap, dialogueProgress }),
      b1: calculateLevelProgress("b1", resources, { masteryMap, dialogueProgress }),
    };
    return determineCurrentLevel(map);
  }, [resources, masteryMap, dialogueProgress]);

  const currentLevelMeta = LEVEL_METAS[currentLevel];

  const hasProgress = useMemo(
    () =>
      hasAnyRealProgress({
        masteryMap,
        dialogueProgress,
        recentListening,
        vocabCount,
        todayPronunciationCount,
      }),
    [masteryMap, dialogueProgress, recentListening, vocabCount, todayPronunciationCount]
  );

  const continueCards = useMemo<HomeTaskCard[]>(() => {
    const firstPhoneme = ALL_39_PHONEMES[0];
    const targetPhoneme = nextPhoneme || firstPhoneme;

    // 1. 自然拼读任务卡（全 0 进度时作为第一步卡：第一个音素 + 预计时长 + 低门槛入口）
    const phonicsCard: HomeTaskCard =
      masteredPhonemesCount === 0
        ? {
            id: "phonics",
            eyebrow: "自然拼读 · 第 1 步",
            title: `音素 ${targetPhoneme.symbol} · ${targetPhoneme.sampleWord}`,
            subtitle: "约 3 分钟 · 听音跟读点亮第一颗星",
            link: `/phonemes/${targetPhoneme.slug}`,
            tone: "amber",
            hasProgress: false,
            priority: 10,
          }
        : nextPhoneme
        ? {
            id: "phonics",
            eyebrow: "自然拼读",
            title: `练习音素 ${nextPhoneme.symbol} · ${nextPhoneme.sampleWord}`,
            subtitle: `已掌握 ${masteredPhonemesCount}/39 个音素 · 约 3 分钟`,
            link: `/phonemes/${nextPhoneme.slug}`,
            tone: "amber",
            hasProgress: true,
            priority: 2,
          }
        : {
            id: "phonics",
            eyebrow: "自然拼读",
            title: "39 个音素全部通关",
            subtitle: "已掌握 39/39 个音素 · 随时复习巩固",
            link: "/phonemes",
            tone: "amber",
            hasProgress: true,
            priority: 8,
          };

    // 2. 情景对话任务卡
    const firstLesson = dialogueTarget?.lesson || dialoguePack?.lessons?.[0] || null;
    const dialogueInProgress = Boolean(
      dialogueTarget && !dialogueTarget.allDone && dialogueTarget.practiced > 0
    );
    const dialogueHasAny = dialogueInProgress || dialogueDoneCount > 0;

    const dialogueCard: HomeTaskCard = !dialogueHasAny
      ? {
          id: "dialogues",
          eyebrow: "情景对话 · 第 2 步",
          title: firstLesson ? `《${firstLesson.sceneZh}》` : "日常问候对话",
          subtitle: firstLesson
            ? `约 5 分钟 · ${firstLesson.lines.length} 句情景跟读`
            : "约 5 分钟 · 五步口语体验",
          link: firstLesson ? `/dialogues/${firstLesson.lessonId}` : "/dialogues",
          tone: "teal",
          hasProgress: false,
          priority: 20,
        }
      : dialogueTarget && !dialogueTarget.allDone && dialogueTarget.lesson
      ? {
          id: "dialogues",
          eyebrow: "情景对话",
          title: `《${dialogueTarget.lesson.sceneZh}》`,
          subtitle:
            dialogueTarget.practiced > 0
              ? `进行中 · 已练 ${dialogueTarget.practiced}/${dialogueTarget.total} 句`
              : `已完成 ${dialogueDoneCount} 课 · 下一课 ${dialogueTarget.total} 句`,
          link: `/dialogues/${dialogueTarget.lesson.lessonId}`,
          tone: "teal",
          hasProgress: true,
          priority: dialogueInProgress ? 0 : 4,
        }
      : {
          id: "dialogues",
          eyebrow: "情景对话",
          title: "情景对话已全部通关",
          subtitle: `已完成 ${dialogueDoneCount} 课 · 可随时复练`,
          link: "/dialogues",
          tone: "teal",
          hasProgress: true,
          priority: 9,
        };

    // 3. 第 3 张任务卡：优先显示待复习生词或进行中的听故事，全 0 进度时显示听故事入门任务
    let thirdCard: HomeTaskCard;
    if (vocabCount > 0) {
      thirdCard = {
        id: "vocabulary",
        eyebrow: "生词复习",
        title: `${vocabCount} 个生词待复习`,
        subtitle: "约 3 分钟 · 翻翻卡片记牢词汇",
        link: "/vocabulary",
        tone: "teal",
        hasProgress: true,
        priority: 3,
      };
    } else if (recentListening && recentListening.progressPercent < 100) {
      thirdCard = {
        id: "listening",
        eyebrow: "经典听读 · 续听",
        title: `《${recentListening.title}》`,
        subtitle: `进行中 · 已听 ${recentListening.progressPercent}%`,
        link: `/listening/${recentListening.book}/${recentListening.chapter}`,
        tone: "teal",
        hasProgress: true,
        priority: 1,
      };
    } else {
      thirdCard = {
        id: "listening",
        eyebrow: "经典听读 · 第 3 步",
        title: "原版故事磨耳入门",
        subtitle: "约 5 分钟 · 逐句听读经典故事",
        link: "/listening",
        tone: "teal",
        hasProgress: false,
        priority: 30,
      };
    }

    const cards = [phonicsCard, dialogueCard, thirdCard];
    cards.sort((a, b) => a.priority - b.priority);
    return cards;
  }, [
    nextPhoneme,
    masteredPhonemesCount,
    dialogueTarget,
    dialoguePack,
    dialogueDoneCount,
    vocabCount,
    recentListening,
  ]);

  const heroCta = useMemo<HeroPrimaryCta>(() => {
    if (isGuest) {
      return {
        kind: "assessment",
        label: "开始跟读",
      };
    }

    // 正式学员：带任务名的继续学习
    if (dialogueTarget && !dialogueTarget.allDone && dialogueTarget.practiced > 0 && dialogueTarget.lesson) {
      return {
        kind: "link",
        label: `继续学：情景对话《${dialogueTarget.lesson.sceneZh}》`,
        link: `/dialogues/${dialogueTarget.lesson.lessonId}`,
      };
    }

    if (recentListening && recentListening.progressPercent < 100) {
      return {
        kind: "link",
        label: `继续学：${recentListening.title}`,
        link: `/listening/${recentListening.book}/${recentListening.chapter}`,
      };
    }

    const targetPhoneme = nextPhoneme || ALL_39_PHONEMES[0];
    return {
      kind: "link",
      label: `继续学：自然拼读 ${targetPhoneme.symbol}`,
      link: `/phonemes/${targetPhoneme.slug}`,
    };
  }, [isGuest, dialogueTarget, recentListening, nextPhoneme]);

  return {
    isGuest,
    hasProgress,
    currentLevel,
    currentLevelMeta,
    masteredPhonemesCount,
    nextPhoneme,
    todayPronunciationCount,
    continueCards,
    heroCta,
  };
}
