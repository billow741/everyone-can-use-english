import {
  DIALOGUE_REVIEW_PASS_SCORE,
  DialogueLesson,
  DialogueLine,
  DialogueProgressMap,
  LessonProgress,
} from "@renderer/lib/dialogue-service";
import { mapDialogueLevel } from "@renderer/lib/level-registry";

export type DialogueLevelKey = "a1" | "a2" | "b1";

export interface DialogueLevelGroupMeta {
  key: DialogueLevelKey;
  /** 孩子能懂的梯度名（P1）：内部 a1/a2/b1 代号与 ageBand 都不上屏 */
  label: string;
  hint: string;
  dotClass: string;
}

export const DIALOGUE_LEVEL_GROUPS: DialogueLevelGroupMeta[] = [
  { key: "a1", label: "入门", hint: "句子短，先从这里开口", dotClass: "bg-[#4A90D9]" },
  { key: "a2", label: "进阶", hint: "句子变长，话题更丰富", dotClass: "bg-[#3FA46A]" },
  { key: "b1", label: "挑战", hint: "接近真实聊天，含 Pro 挑战句", dotClass: "bg-[#7C6BD9]" },
];

export function dialogueLevelLabel(key: DialogueLevelKey): string {
  return DIALOGUE_LEVEL_GROUPS.find((g) => g.key === key)?.label || "入门";
}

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
  运动: "⚽",
  宠物: "🐶",
  天气: "🌦️",
  交通: "🚌",
  科技: "💻",
  图书馆: "📚",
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

export interface DialogueReviewItem {
  line: DialogueLine;
  score: number;
}

export interface DialogueReviewGroup {
  lesson: DialogueLesson;
  items: DialogueReviewItem[];
}

/**
 * 跨课待复习句（P1 闭环）：汇总本机 bestScores 中最好分 < 75 的已练句子，
 * 按课分组（课序与句序与课包一致）。练到达标（≥75）后 bestScores 更新，
 * 该句自然不再出现——「达标移出」不需要额外队列状态。
 * 旁白行不进队列；未练过的句子不算待复习。
 */
export function collectDialogueReviewGroups(
  lessons: DialogueLesson[],
  progress: DialogueProgressMap
): { groups: DialogueReviewGroup[]; total: number } {
  const groups: DialogueReviewGroup[] = [];
  let total = 0;
  for (const lesson of lessons) {
    const bestScores = progress[lesson.lessonId]?.bestScores;
    if (!bestScores) continue;
    const items: DialogueReviewItem[] = [];
    for (const line of lesson.lines) {
      if (line.lineType === "narration") continue;
      const score = bestScores[line.seq];
      if (typeof score === "number" && score < DIALOGUE_REVIEW_PASS_SCORE) {
        items.push({ line, score });
      }
    }
    if (items.length > 0) {
      groups.push({ lesson, items });
      total += items.length;
    }
  }
  return { groups, total };
}

export const DIALOGUE_LEGEND_TEXT =
  "星级：完成五步并答完角色台词点亮（完成 1★ · 均分 ≥70 分 2★ · ≥85 分 3★）｜ 奖牌：独立通关 🥉 2 次 · 🥈 5 次 · 🥇 10 次";
