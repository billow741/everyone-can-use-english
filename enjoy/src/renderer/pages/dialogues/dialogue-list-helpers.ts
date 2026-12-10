import {
  DialogueLesson,
  DialogueProgressMap,
  LessonProgress,
} from "@renderer/lib/dialogue-service";
import { mapDialogueLevel } from "@renderer/lib/level-registry";

export type DialogueLevelKey = "a1" | "a2" | "b1";

export interface DialogueLevelGroupMeta {
  key: DialogueLevelKey;
  label: string;
  dotClass: string;
}

export const DIALOGUE_LEVEL_GROUPS: DialogueLevelGroupMeta[] = [
  { key: "a1", label: "A1 初级", dotClass: "bg-[#4A90D9]" },
  { key: "a2", label: "A2 中级", dotClass: "bg-[#3FA46A]" },
  { key: "b1", label: "B1 高级", dotClass: "bg-[#7C6BD9]" },
];

export const THEME_ICONS: Record<string, string> = {
  家庭: "🏡",
  朋友: "🎈",
  物品与动物: "🐾",
  旅行: "✈️",
  食物: "🥪",
  描述: "🎨",
  数字与字母: "🔢",
  时间: "⏰",
  自然: "🌊",
};

export function getThemeIcon(theme?: string): string {
  if (!theme) return "💬";
  return THEME_ICONS[theme] || "💬";
}

export function formatDialoguePartLabel(lesson: DialogueLesson): string | null {
  if (!lesson.parts || lesson.parts <= 1) return null;
  if (lesson.part === 1) return "上篇";
  if (lesson.part === 2) return "下篇";
  return `第${lesson.part}部分`;
}

/**
 * 按句数估算预计时长（每句约 30 秒，四舍五入到分钟，最少 1 分钟）
 */
export function estimateDialogueMinutes(lineCount: number): number {
  if (lineCount <= 0) return 0;
  return Math.max(1, Math.round((lineCount * 30) / 60));
}

export function groupLessonsByLevel(
  lessons: DialogueLesson[]
): Record<DialogueLevelKey, DialogueLesson[]> {
  const groups: Record<DialogueLevelKey, DialogueLesson[]> = {
    a1: [],
    a2: [],
    b1: [],
  };

  for (const lesson of lessons) {
    const lvl = mapDialogueLevel(lesson.level);
    if (lvl === "a1") groups.a1.push(lesson);
    else if (lvl === "a2") groups.a2.push(lesson);
    else if (lvl === "b1") groups.b1.push(lesson);
  }

  return groups;
}

export interface ContinueLearningTarget {
  lesson: DialogueLesson;
  levelKey: DialogueLevelKey;
  practiced: number;
  totalLines: number;
  progressPct: number;
}

function getProgressTimestamp(prog?: LessonProgress): number {
  if (!prog?.completedAt) return -1;
  const parsed = Date.parse(prog.completedAt);
  return Number.isNaN(parsed) ? -1 : parsed;
}

/**
 * 查找最近有进度且未完成的课（有进度记录、未达完成 stars === 0 且已练句数 > 0）。
 * 存在多条时优先取最近更新时间（completedAt），否则按课表顺序取第一条。
 */
export function findContinueLearningTarget(
  lessons: DialogueLesson[],
  progress: DialogueProgressMap
): ContinueLearningTarget | null {
  let best: {
    lesson: DialogueLesson;
    practiced: number;
    totalLines: number;
    ts: number;
  } | null = null;

  for (const lesson of lessons) {
    const totalLines = lesson.lines.length;
    if (totalLines <= 0) continue;

    const prog = progress[lesson.lessonId];
    if (!prog || (prog.stars || 0) > 0) continue;

    const practiced = Object.keys(prog.bestScores || {}).length;
    if (practiced <= 0) continue;

    const ts = getProgressTimestamp(prog);
    if (!best || ts > best.ts) {
      best = { lesson, practiced, totalLines, ts };
    }
  }

  if (!best) return null;

  const rawLvl = mapDialogueLevel(best.lesson.level);
  const levelKey: DialogueLevelKey =
    rawLvl === "a2" || rawLvl === "b1" ? rawLvl : "a1";
  const progressPct = Math.min(
    100,
    Math.round((best.practiced / best.totalLines) * 100)
  );

  return {
    lesson: best.lesson,
    levelKey,
    practiced: best.practiced,
    totalLines: best.totalLines,
    progressPct,
  };
}

export const DIALOGUE_LEGEND_TEXT =
  "星级：完成五步并答完角色台词点亮（完成 1★ · 均分 ≥70 分 2★ · ≥85 分 3★）｜ 奖牌：独立通关 🥉 2 次 · 🥈 5 次 · 🥇 10 次";
