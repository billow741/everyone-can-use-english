// 阳光桥少儿英语 · 八大资源版块总注册表 (Section Registry)
// 单一数据源：统一登记 自然拼读 / 听故事 / 环球漫游 / 情景对话 / VOA听力 / 伊索寓言 / 绘本 / 跟读练习（2026-12-20 Roger 定新增，无级别体系，每日一句并入打卡）
// 依据《工单 G · IA 翻转：资源先行七版块》（Roger 2026-11-12 亲批）

import { useState, useEffect } from "react";
import { getPhonemeMasteryMap, ALL_39_PHONEMES } from "./phoneme-data";
import { getDialogueProgress } from "./dialogue-service";
import { getFinishedLocal } from "./listening-sync";

export type SectionKey =
  | "phonics"
  | "listening"
  | "world"
  | "dialogues"
  | "voa"
  | "fables"
  | "stories"
  | "shadowing";

export interface SectionVisual {
  image?: string;
  collage?: string[];
  gradient: string;
  glyph?: string;
}

export interface SectionMeta {
  id: SectionKey;
  name: string;
  route: string;
  dimension: string; // 孩子在这里练什么
  levelStructure: string; // 各版块内部分级
  badge: string;
  badgeBg: string;
  iconName: "Sparkles" | "Headphones" | "Compass" | "MessageCircle" | "Radio" | "Scroll" | "BookOpen" | "Mic";
  status: "active" | "preparing";
  statusLabel?: string;
  summary: string;
  visual: SectionVisual;
}

/**
 * 版块元数据配置（七版块依据工单 G 定案；跟读练习 2026-12-20 Roger 定新增）
 */
export const SECTION_METAS: Record<SectionKey, SectionMeta> = {
  phonics: {
    id: "phonics",
    name: "自然拼读",
    route: "/phonics/alphabet-song",
    dimension: "听得出、拼得出，见词能读的地基功夫",
    levelStructure: "A0 专属（39 音素 · 82 词族）",
    badge: "A0 地基",
    badgeBg: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-200",
    iconName: "Sparkles",
    status: "active",
    summary: "39 音素 · 82 词族 · 3D 口型示范",
    visual: { gradient: "from-[#F9D48A] via-[#F5B84E] to-[#14918E]", glyph: "Aa" },
  },
  listening: {
    id: "listening",
    name: "经典听读",
    route: "/listening",
    dimension: "原版经典长篇，逐句听读、跟读积累。",
    levelStructure: "7 本书 · 共 94 章（A1 / A2 / B1）",
    badge: "分级进阶",
    badgeBg: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200",
    iconName: "Headphones",
    status: "active",
    summary: "7 本经典原版故事 · 94 章原声伴读",
    visual: { image: "/assets/covers/treasury-cover.jpg", gradient: "from-[#0F7B7A] to-[#123B3C]" },
  },
  world: {
    id: "world",
    name: "英美漫游",
    route: "/world",
    dimension: "英美名胜与风土短文，边听边读、测验打卡。",
    levelStructure: "79 站（A2 34 站 · B1 45 站）",
    badge: "打卡探索",
    badgeBg: "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950 dark:text-indigo-200",
    iconName: "Compass",
    status: "active",
    summary: "79 站英美风土短文 · 答题收集旅行邮戳",
    visual: { image: "/assets/tmm/culture/images/cul_7001.webp", gradient: "from-[#2B4C7E] to-[#123B3C]" },
  },
  dialogues: {
    id: "dialogues",
    name: "情景对话",
    route: "/dialogues",
    dimension: "从听懂到开口演，日常场景整段对话",
    levelStructure: "L1/1+ (A1) · L2/2+ (A2) · L3 (B1)",
    badge: "角色扮演",
    badgeBg: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950 dark:text-sky-200",
    iconName: "MessageCircle",
    status: "active",
    summary: "12 课日常情景会话 · 五步练习闭环",
    visual: { image: "/assets/tmm-dialogues/images/cover-01-family.webp", gradient: "from-[#0F7B7A] to-[#2B4C7E]" },
  },
  voa: {
    id: "voa",
    name: "VOA 慢速听力",
    route: "/voa",
    dimension: "美国之音慢速原声，泛听磨耳、逐句跟读。",
    levelStructure: "原生三档（L1 52 · L2 29 · Anna 15）",
    badge: "逐句精读",
    badgeBg: "bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950 dark:text-teal-200",
    iconName: "Radio",
    status: "active",
    summary: "96 课慢速听力 · 原生三档（L1 52 · L2 29 · Anna 15）",
    visual: { gradient: "from-[#12807D] via-[#17A29B] to-[#2E6E7E]", glyph: "VOA" },
  },
  fables: {
    id: "fables",
    name: "伊索寓言",
    route: "/fables",
    dimension: "原版双语寓言，每天听一则、学一个道理。",
    levelStructure: "143 则独立短篇（A1 73 · A2 70）",
    badge: "双语听读",
    badgeBg: "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950 dark:text-purple-200",
    iconName: "Scroll",
    status: "active",
    summary: "143 则双语寓言 · A1 73 · A2 70",
    visual: { gradient: "from-[#7A68B0] via-[#55779B] to-[#17A29B]" },
  },
  stories: {
    id: "stories",
    name: "牛津分级阅读",
    route: "/stories",
    dimension: "牛津树原版分级绘本，支持原声连读与逐页跟读。",
    levelStructure: "家庭版 1–5 级（30 册）· 校园版 1–16 级（314 册）",
    badge: "344 册全库",
    badgeBg: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950 dark:text-orange-200",
    iconName: "BookOpen",
    status: "active",
    summary: "344 册牛津树原版绘本 · 家庭 5 级 / 校园 16 级",
    visual: {
      collage: [
        "https://app.sunnybridge.qzz.io/oxford/home/01/1a-funny-fish/cover.webp",
        "https://app.sunnybridge.qzz.io/oxford/school/02/the-lost-puppy/cover.webp",
        "https://app.sunnybridge.qzz.io/oxford/school/05/scarecrows/cover.webp",
        "https://app.sunnybridge.qzz.io/oxford/school/11/dangerous-trainers/cover.webp",
      ],
      gradient: "from-[#F2A93B] to-[#0F7B7A]",
    },
  },
  shadowing: {
    id: "shadowing",
    name: "跟读练习",
    route: "/shadowing",
    dimension: "听原声、开口跟读，每天一句打卡。",
    levelStructure: "860 句外教原声 · 无级别",
    badge: "每日打卡",
    badgeBg: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-200",
    iconName: "Mic",
    status: "active",
    summary: "860 句原声 · 每日一句打卡",
    visual: { gradient: "from-[#F2A93B] via-[#E8833A] to-[#0F7B7A]" },
  },
};

export const ORDERED_SECTIONS: SectionKey[] = [
  "phonics",
  "listening",
  "stories",
  "dialogues",
  "voa",
  "fables",
  "world",
  "shadowing",
];

/** 首页板块分组（网格与移动端列表用，侧栏不加） */
export const SECTION_GROUPS: { title: string; keys: SectionKey[] }[] = [
  { title: "打基础 · 听读输入", keys: ["phonics", "listening", "stories"] },
  { title: "练听说 · 每日积累", keys: ["dialogues", "voa", "fables", "shadowing"] },
  { title: "读世界 · 文化拓展", keys: ["world"] },
];

export interface SectionProgressInfo {
  completed: number;
  total: number;
  label: string;
  sublabel?: string;
}

/**
 * 响应式统计 Hook：获取各版块真实进度与资源数量
 */
export function useSectionStats() {
  const [stats, setStats] = useState<Record<SectionKey, SectionProgressInfo>>(() => ({
    phonics: { completed: 0, total: 39, label: "39 音素 · 82 词族" },
    listening: { completed: 0, total: 94, label: "94 章故事" },
    world: { completed: 0, total: 79, label: "79 站漫游" },
    dialogues: { completed: 0, total: 12, label: "12 课日常对话" },
    voa: { completed: 0, total: 96, label: "已听完 0/96 课（L1 52 · L2 29 · Anna 15）" },
    fables: { completed: 0, total: 143, label: "已听完 0/143 则（A1 73 · A2 70）" },
    stories: { completed: 0, total: 344, label: "344 册牛津全量" },
    shadowing: { completed: 0, total: 1, label: "每日一句打卡 · 860 句" },
  }));

  useEffect(() => {
    try {
      // 1. 音素进度
      const masteryMap = getPhonemeMasteryMap();
      const phonemeDone = ALL_39_PHONEMES.filter((p) => !!masteryMap[p.slug]).length;

      // 2. 对话课进度
      const dialProg = getDialogueProgress();
      const dialDone = Object.values(dialProg).filter((v) => (v?.stars || 0) > 0).length;

      // 3. 听力进度
      const finList = getFinishedLocal();
      let listeningDone = 0;
      let worldDone = 0;
      let voaDone = 0;
      let fablesDone = 0;
      for (const b in finList) {
        const count = Object.values(finList[b] || {}).filter(Boolean).length;
        if (b === "world") {
          worldDone += count;
        } else if (b === "voa") {
          voaDone += count;
        } else if (b === "fables") {
          fablesDone += count;
        } else {
          listeningDone += count;
        }
      }

      // 4. 跟读练习：今日打卡状态（与每日一句同一打卡账本）
      let shadowingDone = false;
      try {
        const raw = localStorage.getItem("sb_daily_loop_v1");
        const now = new Date();
        const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        shadowingDone = !!JSON.parse(raw || "{}")?.days?.[todayKey];
      } catch { shadowingDone = false; }

      setStats({
        phonics: {
          completed: phonemeDone,
          total: 39,
          label: `已达标 ${phonemeDone}/39 音素 · 82 词族`,
        },
        listening: {
          completed: listeningDone,
          total: 94,
          label: `已听完 ${listeningDone}/94 章（A1–B1）`,
        },
        world: {
          completed: worldDone,
          total: 79,
          label: `已打卡 ${worldDone}/79 站（A2 34 · B1 45）`,
        },
        dialogues: {
          completed: dialDone,
          total: 12,
          label: `已完成 ${dialDone}/12 课（A1–B1）`,
        },
        voa: {
          completed: voaDone,
          total: 96,
          label: `已听完 ${voaDone}/96 课（L1 52 · L2 29 · Anna 15）`,
        },
        fables: {
          completed: fablesDone,
          total: 143,
          label: `已听完 ${fablesDone}/143 则（A1 73 · A2 70）`,
        },
        stories: {
          completed: 0,
          total: 344,
          label: "344 册（家庭 30 · 校园 314）",
        },
        shadowing: {
          completed: shadowingDone ? 1 : 0,
          total: 1,
          label: shadowingDone ? "今日已打卡 · 860 句" : "今日待打卡 · 860 句",
        },
      });
    } catch (e) {
      console.warn("Error computing section stats:", e);
    }
  }, []);

  return stats;
}
