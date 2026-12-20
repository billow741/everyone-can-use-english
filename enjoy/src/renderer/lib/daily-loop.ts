import { useState, useEffect } from "react";
import dayjs from "@renderer/lib/dayjs";

/** F 金句闭环：每日一句打卡（localStorage；评测本身已服务端存档，本期不新增接口） */
export const DAILY_LOOP_PASS_SCORE = 80;
const STORAGE_KEY = "sb_daily_loop_v1";
const CHANGE_EVENT = "sb-daily-loop-change";

type DayRecord = { score: number; sentenceId?: string };
type LoopState = { days: Record<string, DayRecord> };

const readState = (): LoopState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) { const p = JSON.parse(raw); if (p && typeof p.days === "object") return p; }
  } catch {}
  return { days: {} };
};

export const recordDailyLoop = (score: number, sentenceId?: string): boolean => {
  if (typeof score !== "number" || score < DAILY_LOOP_PASS_SCORE) return false;
  const today = dayjs().format("YYYY-MM-DD");
  const state = readState();
  const prev = state.days[today];
  if (!prev || score > prev.score) state.days[today] = { score, sentenceId };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  return true;
};

const computeStreak = (days: Record<string, DayRecord>): number => {
  let cursor = dayjs().startOf("day");
  if (!days[cursor.format("YYYY-MM-DD")]) cursor = cursor.subtract(1, "day");
  let streak = 0;
  while (days[cursor.format("YYYY-MM-DD")]) { streak++; cursor = cursor.subtract(1, "day"); }
  return streak;
};

export const useDailyLoop = () => {
  const [state, setState] = useState<LoopState>(readState);
  useEffect(() => {
    const refresh = () => setState(readState());
    window.addEventListener(CHANGE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => { window.removeEventListener(CHANGE_EVENT, refresh); window.removeEventListener("storage", refresh); };
  }, []);
  const today = dayjs().format("YYYY-MM-DD");
  const todayRecord = state.days[today];
  const monday = dayjs().startOf("day").subtract((dayjs().day() + 6) % 7, "day");
  const weekDays = ["一", "二", "三", "四", "五", "六", "日"].map((label, i) => {
    const d = monday.add(i, "day");
    const key = d.format("YYYY-MM-DD");
    return { label, date: key, done: !!state.days[key], isToday: key === today };
  });
  return {
    doneToday: !!todayRecord,
    todayScore: todayRecord?.score,
    streak: computeStreak(state.days),
    weekDays,
    weekDoneCount: weekDays.filter((d) => d.done).length,
  };
};
