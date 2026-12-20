import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import gsap from "gsap";
import { StarIcon } from "lucide-react";
import { playPhonemeSound } from "@renderer/lib/phoneme-data";
import { submitPronunciationArchive } from "@renderer/hooks/use-pronunciation-assessments";
import {
  getApiBase,
  getPhonemeAuthHeaders,
  getPhonemeUserId,
  getScopedKey,
} from "@renderer/lib/phoneme-cloud-sync";
import { getEvents } from "@renderer/lib/learning-events";

/**
 * 词族乐园 · 通用词族组件（量产打样：-am 已定版 / -at 打样中）
 * 参照教材图2：a+m=am 演示教学（不拼韵脚）→ 换首音拼整词 → 听辨点图 → 跟读 → 族内复习。
 * 教材风：白底、柔和色块、圆角软阴影；字母块点击即发音，不加喇叭徽标。
 * 纯内存状态，不写任何进度/掌握度/学习事件。
 */

export type ActiveFamilyGroupId = "short-vowel" | "ck" | "nasal" | "final";
export type FamilyGroupId =
  | ActiveFamilyGroupId
  | "long-vowel"
  | "blends"
  | "r-controlled";

export interface FamilyGroupConfig {
  id: FamilyGroupId;
  name: string;
  shortLabel: string;
  order: number;
  comingSoon?: boolean;
  stageLabel?: string;
}

export const GROUPS: FamilyGroupConfig[] = [
  { id: "short-vowel", name: "短元音组", shortLabel: "短元音", order: 1 },
  { id: "ck", name: "ck 组", shortLabel: "ck", order: 2 },
  { id: "nasal", name: "鼻音尾组", shortLabel: "鼻音尾", order: 3 },
  { id: "final", name: "尾音组", shortLabel: "尾音", order: 4 },
  {
    id: "long-vowel",
    name: "长元音组",
    shortLabel: "长元音",
    order: 5,
    stageLabel: "阶段七",
  },
  {
    id: "blends",
    name: "辅音丛组",
    shortLabel: "辅音丛",
    order: 6,
    stageLabel: "阶段八",
  },
  {
    id: "r-controlled",
    name: "R 控元音组",
    shortLabel: "R 控元音",
    order: 7,
    stageLabel: "阶段九",
  },
];

export interface FamilyConfig {
  id: string;
  rime: string;
  rimeLetters: [string, string];
  group: FamilyGroupId;
  badge: string;
  blurb: string;
  words: { word: string; onset: string; tail?: string }[];
  listenOrder: string[];
  repeatWords: string[];
  reviewRounds: { word: string; onset: string; tiles: string[] }[];
  sentences?: string[];
}

const AM_FAMILY: FamilyConfig = {
  id: "am",
  rime: "am",
  rimeLetters: ["a", "m"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "a + m = am · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "ram", onset: "r" },
    { word: "jam", onset: "j" },
    { word: "yam", onset: "y" },
    { word: "dam", onset: "d" },
  ],
  listenOrder: ["jam", "ram", "dam", "yam"],
  repeatWords: ["ram", "jam"],
  reviewRounds: [
    { word: "dam", onset: "d", tiles: ["y", "d", "r", "j"] },
    { word: "yam", onset: "y", tiles: ["d", "y", "j", "r"] },
  ],
};

const AT_FAMILY: FamilyConfig = {
  id: "at",
  rime: "at",
  rimeLetters: ["a", "t"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "a + t = at · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "cat", onset: "c" },
    { word: "hat", onset: "h" },
    { word: "bat", onset: "b" },
    { word: "mat", onset: "m" },
  ],
  listenOrder: ["hat", "cat", "mat", "bat"],
  repeatWords: ["cat", "hat"],
  reviewRounds: [
    { word: "bat", onset: "b", tiles: ["m", "b", "h", "c"] },
    { word: "mat", onset: "m", tiles: ["h", "m", "c", "b"] },
  ],
};

const AN_FAMILY: FamilyConfig = {
  id: "an",
  rime: "an",
  rimeLetters: ["a", "n"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "a + n = an · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "can", onset: "c" },
    { word: "man", onset: "m" },
    { word: "fan", onset: "f" },
    { word: "van", onset: "v" },
  ],
  listenOrder: ["man", "can", "van", "fan"],
  repeatWords: ["can", "man"],
  reviewRounds: [
    { word: "fan", onset: "f", tiles: ["v", "f", "c", "m"] },
    { word: "van", onset: "v", tiles: ["m", "v", "f", "c"] },
  ],
};

const AP_FAMILY: FamilyConfig = {
  id: "ap",
  rime: "ap",
  rimeLetters: ["a", "p"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "a + p = ap · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "cap", onset: "c" },
    { word: "map", onset: "m" },
    { word: "tap", onset: "t" },
    { word: "nap", onset: "n" },
  ],
  listenOrder: ["map", "cap", "nap", "tap"],
  repeatWords: ["cap", "map"],
  reviewRounds: [
    { word: "nap", onset: "n", tiles: ["t", "n", "c", "m"] },
    { word: "tap", onset: "t", tiles: ["c", "t", "m", "n"] },
  ],
};

const AD_FAMILY: FamilyConfig = {
  id: "ad",
  rime: "ad",
  rimeLetters: ["a", "d"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "a + d = ad · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "dad", onset: "d" },
    { word: "sad", onset: "s" },
    { word: "mad", onset: "m" },
    { word: "pad", onset: "p" },
  ],
  listenOrder: ["sad", "dad", "pad", "mad"],
  repeatWords: ["dad", "sad"],
  reviewRounds: [
    { word: "mad", onset: "m", tiles: ["s", "m", "d", "p"] },
    { word: "pad", onset: "p", tiles: ["d", "p", "m", "s"] },
  ],
};

const AG_FAMILY: FamilyConfig = {
  id: "ag",
  rime: "ag",
  rimeLetters: ["a", "g"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "a + g = ag · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "bag", onset: "b" },
    { word: "tag", onset: "t" },
    { word: "rag", onset: "r" },
    { word: "wag", onset: "w" },
  ],
  listenOrder: ["tag", "bag", "wag", "rag"],
  repeatWords: ["bag", "tag"],
  reviewRounds: [
    { word: "wag", onset: "w", tiles: ["r", "w", "b", "t"] },
    { word: "rag", onset: "r", tiles: ["b", "r", "t", "w"] },
  ],
};


const IT_FAMILY: FamilyConfig = {
  id: "it",
  rime: "it",
  rimeLetters: ["i", "t"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "i + t = it · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "sit", onset: "s" },
    { word: "hit", onset: "h" },
    { word: "bit", onset: "b" },
    { word: "pit", onset: "p" },
  ],
  listenOrder: ["bit", "sit", "pit", "hit"],
  repeatWords: ["sit", "hit"],
  reviewRounds: [
    { word: "pit", onset: "p", tiles: ["s", "p", "h", "b"] },
    { word: "bit", onset: "b", tiles: ["h", "b", "p", "s"] },
  ],
};

const IP_FAMILY: FamilyConfig = {
  id: "ip",
  rime: "ip",
  rimeLetters: ["i", "p"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "i + p = ip · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "sip", onset: "s" },
    { word: "lip", onset: "l" },
    { word: "dip", onset: "d" },
    { word: "zip", onset: "z" },
  ],
  listenOrder: ["zip", "sip", "dip", "lip"],
  repeatWords: ["sip", "lip"],
  reviewRounds: [
    { word: "dip", onset: "d", tiles: ["l", "d", "z", "s"] },
    { word: "zip", onset: "z", tiles: ["s", "z", "l", "d"] },
  ],
};

const IN_FAMILY: FamilyConfig = {
  id: "in",
  rime: "in",
  rimeLetters: ["i", "n"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "i + n = in · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "pin", onset: "p" },
    { word: "win", onset: "w" },
    { word: "fin", onset: "f" },
    { word: "bin", onset: "b" },
  ],
  listenOrder: ["fin", "pin", "bin", "win"],
  repeatWords: ["pin", "win"],
  reviewRounds: [
    { word: "fin", onset: "f", tiles: ["w", "f", "b", "p"] },
    { word: "bin", onset: "b", tiles: ["p", "b", "f", "w"] },
  ],
};

const IG_FAMILY: FamilyConfig = {
  id: "ig",
  rime: "ig",
  rimeLetters: ["i", "g"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "i + g = ig · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "pig", onset: "p" },
    { word: "big", onset: "b" },
    { word: "dig", onset: "d" },
    { word: "wig", onset: "w" },
  ],
  listenOrder: ["wig", "pig", "dig", "big"],
  repeatWords: ["pig", "big"],
  reviewRounds: [
    { word: "dig", onset: "d", tiles: ["b", "d", "w", "p"] },
    { word: "wig", onset: "w", tiles: ["p", "w", "d", "b"] },
  ],
};

const ID_FAMILY: FamilyConfig = {
  id: "id",
  rime: "id",
  rimeLetters: ["i", "d"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "i + d = id · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "kid", onset: "k" },
    { word: "lid", onset: "l" },
    { word: "hid", onset: "h" },
    { word: "mid", onset: "m" },
  ],
  listenOrder: ["mid", "kid", "hid", "lid"],
  repeatWords: ["kid", "lid"],
  reviewRounds: [
    { word: "hid", onset: "h", tiles: ["l", "h", "m", "k"] },
    { word: "mid", onset: "m", tiles: ["k", "m", "h", "l"] },
  ],
};

const IX_FAMILY: FamilyConfig = {
  id: "ix",
  rime: "ix",
  rimeLetters: ["i", "x"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "i + x = ix · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "six", onset: "s" },
    { word: "mix", onset: "m" },
    { word: "fix", onset: "f" },
  ],
  listenOrder: ["fix", "six", "mix"],
  repeatWords: ["six", "mix"],
  reviewRounds: [
    { word: "fix", onset: "f", tiles: ["m", "f", "s"] },
    { word: "mix", onset: "m", tiles: ["s", "m", "f"] },
  ],
};

const OT_FAMILY: FamilyConfig = {
id: "ot",
rime: "ot",
rimeLetters: ["o", "t"],
group: "short-vowel",
badge: "短元音",
blurb: "o + t = ot · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "hot", onset: "h"},
{ word: "pot", onset: "p"},
{ word: "dot", onset: "d"},
{ word: "cot", onset: "c"},
],
listenOrder: ["dot", "hot", "cot", "pot"],
repeatWords: ["hot", "pot"],
reviewRounds: [
{ word: "dot", onset: "d", tiles: ["h", "d", "c", "p"]},
{ word: "cot", onset: "c", tiles: ["p", "c", "d", "h"]},
],
};

const OP_FAMILY: FamilyConfig = {
id: "op",
rime: "op",
rimeLetters: ["o", "p"],
group: "short-vowel",
badge: "短元音",
blurb: "o + p = op · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "top", onset: "t"},
{ word: "mop", onset: "m"},
{ word: "hop", onset: "h"},
{ word: "pop", onset: "p"},
],
listenOrder: ["hop", "top", "pop", "mop"],
repeatWords: ["top", "mop"],
reviewRounds: [
{ word: "hop", onset: "h", tiles: ["m", "h", "p", "t"]},
{ word: "pop", onset: "p", tiles: ["t", "p", "h", "m"]},
],
};

const OG_FAMILY: FamilyConfig = {
id: "og",
rime: "og",
rimeLetters: ["o", "g"],
group: "short-vowel",
badge: "短元音",
blurb: "o + g = og · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "dog", onset: "d"},
{ word: "log", onset: "l"},
{ word: "hog", onset: "h"},
{ word: "fog", onset: "f"},
],
listenOrder: ["fog", "dog", "hog", "log"],
repeatWords: ["dog", "log"],
reviewRounds: [
{ word: "hog", onset: "h", tiles: ["l", "h", "f", "d"]},
{ word: "fog", onset: "f", tiles: ["d", "f", "h", "l"]},
],
};

const OB_FAMILY: FamilyConfig = {
id: "ob",
rime: "ob",
rimeLetters: ["o", "b"],
group: "short-vowel",
badge: "短元音",
blurb: "o + b = ob · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "job", onset: "j"},
{ word: "rob", onset: "r"},
{ word: "cob", onset: "c"},
{ word: "sob", onset: "s"},
],
listenOrder: ["sob", "job", "cob", "rob"],
repeatWords: ["job", "rob"],
reviewRounds: [
{ word: "cob", onset: "c", tiles: ["r", "c", "s", "j"]},
{ word: "sob", onset: "s", tiles: ["j", "s", "c", "r"]},
],
};

const OX_FAMILY: FamilyConfig = {
id: "ox",
rime: "ox",
rimeLetters: ["o", "x"],
group: "short-vowel",
badge: "短元音",
blurb: "o + x = ox · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "fox", onset: "f"},
{ word: "box", onset: "b"},
{ word: "ox", onset: ""},
],
listenOrder: ["box", "fox", "ox"],
repeatWords: ["fox", "box"],
reviewRounds: [
{ word: "fox", onset: "f", tiles: ["b", "f"]},
{ word: "box", onset: "b", tiles: ["f", "b"]},
],
};

const ET_FAMILY: FamilyConfig = {
id: "et",
rime: "et",
rimeLetters: ["e", "t"],
group: "short-vowel",
badge: "短元音",
blurb: "e + t = et · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "net", onset: "n"},
{ word: "wet", onset: "w"},
{ word: "pet", onset: "p"},
{ word: "jet", onset: "j"},
],
listenOrder: ["pet", "net", "jet", "wet"],
repeatWords: ["net", "wet"],
reviewRounds: [
{ word: "pet", onset: "p", tiles: ["j", "p", "w", "n"]},
{ word: "jet", onset: "j", tiles: ["n", "j", "p", "w"]},
],
};

const EN_FAMILY: FamilyConfig = {
id: "en",
rime: "en",
rimeLetters: ["e", "n"],
group: "short-vowel",
badge: "短元音",
blurb: "e + n = en · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "hen", onset: "h"},
{ word: "pen", onset: "p"},
{ word: "ten", onset: "t"},
{ word: "den", onset: "d"},
],
listenOrder: ["ten", "hen", "den", "pen"],
repeatWords: ["hen", "pen"],
reviewRounds: [
{ word: "ten", onset: "t", tiles: ["d", "t", "p", "h"]},
{ word: "den", onset: "d", tiles: ["h", "d", "t", "p"]},
],
};

const ED_FAMILY: FamilyConfig = {
id: "ed",
rime: "ed",
rimeLetters: ["e", "d"],
group: "short-vowel",
badge: "短元音",
blurb: "e + d = ed · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "bed", onset: "b"},
{ word: "red", onset: "r"},
{ word: "fed", onset: "f"},
{ word: "led", onset: "l"},
],
listenOrder: ["red", "bed", "led", "fed"],
repeatWords: ["bed", "red"],
reviewRounds: [
{ word: "fed", onset: "f", tiles: ["l", "f", "r", "b"]},
{ word: "led", onset: "l", tiles: ["b", "l", "f", "r"]},
],
};

const EG_FAMILY: FamilyConfig = {
id: "eg",
rime: "eg",
rimeLetters: ["e", "g"],
group: "short-vowel",
badge: "短元音",
blurb: "e + g = eg · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
words: [
{ word: "leg", onset: "l"},
{ word: "peg", onset: "p"},
{ word: "beg", onset: "b"},
],
listenOrder: ["peg", "leg", "beg"],
repeatWords: ["leg", "peg"],
reviewRounds: [
{ word: "beg", onset: "b", tiles: ["l", "b", "p"]},
{ word: "leg", onset: "l", tiles: ["p", "l", "b"]},
],
};

const UN_FAMILY: FamilyConfig = {
  id: "un",
  rime: "un",
  rimeLetters: ["u", "n"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "u + n = un · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "sun", onset: "s" },
    { word: "run", onset: "r" },
    { word: "bun", onset: "b" },
    { word: "fun", onset: "f" },
  ],
  listenOrder: ["run", "sun", "fun", "bun"],
  repeatWords: ["sun", "run"],
  reviewRounds: [
    { word: "fun", onset: "f", tiles: ["b", "f", "r", "s"] },
    { word: "bun", onset: "b", tiles: ["r", "b", "f", "s"] },
  ],
  sentences: [
    "The sun is fun.",
    "Run in the sun.",
    "The bun is hot.",
  ],
};

const UT_FAMILY: FamilyConfig = {
  id: "ut",
  rime: "ut",
  rimeLetters: ["u", "t"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "u + t = ut · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "nut", onset: "n" },
    { word: "cut", onset: "c" },
    { word: "hut", onset: "h" },
    { word: "but", onset: "b" },
  ],
  listenOrder: ["cut", "nut", "but", "hut"],
  repeatWords: ["nut", "cut"],
  reviewRounds: [
    { word: "hut", onset: "h", tiles: ["c", "h", "n", "b"] },
    { word: "but", onset: "b", tiles: ["n", "b", "c", "h"] },
  ],
  sentences: [
    "Cut the nut.",
    "Sit in the hut.",
    "The hut is wet, but it is fun.",
  ],
};

const UG_FAMILY: FamilyConfig = {
  id: "ug",
  rime: "ug",
  rimeLetters: ["u", "g"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "u + g = ug · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "bug", onset: "b" },
    { word: "rug", onset: "r" },
    { word: "hug", onset: "h" },
    { word: "mug", onset: "m" },
  ],
  listenOrder: ["hug", "bug", "mug", "rug"],
  repeatWords: ["bug", "rug"],
  reviewRounds: [
    { word: "hug", onset: "h", tiles: ["r", "h", "b", "m"] },
    { word: "mug", onset: "m", tiles: ["b", "m", "h", "r"] },
  ],
  sentences: [
    "The bug is on the rug.",
    "The mug is hot.",
    "Hug the big dog.",
  ],
};

const UB_FAMILY: FamilyConfig = {
  id: "ub",
  rime: "ub",
  rimeLetters: ["u", "b"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "u + b = ub · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "tub", onset: "t" },
    { word: "cub", onset: "c" },
    { word: "rub", onset: "r" },
    { word: "sub", onset: "s" },
  ],
  listenOrder: ["cub", "tub", "sub", "rub"],
  repeatWords: ["tub", "cub"],
  reviewRounds: [
    { word: "rub", onset: "r", tiles: ["c", "r", "t", "s"] },
    { word: "sub", onset: "s", tiles: ["t", "s", "c", "r"] },
  ],
  sentences: [
    "The cub is in the tub.",
    "Rub the cub.",
    "The sub is big.",
  ],
};

const UM_FAMILY: FamilyConfig = {
  id: "um",
  rime: "um",
  rimeLetters: ["u", "m"],
  group: "short-vowel",
  badge: "短元音",
  blurb: "u + m = um · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "gum", onset: "g" },
    { word: "hum", onset: "h" },
    { word: "sum", onset: "s" },
  ],
  listenOrder: ["hum", "gum", "sum"],
  repeatWords: ["gum", "hum"],
  reviewRounds: [
    { word: "sum", onset: "s", tiles: ["h", "s", "g"] },
    { word: "hum", onset: "h", tiles: ["g", "h", "s"] },
  ],
  sentences: [
    "The gum is red.",
    "Hum in the sun.",
    "Ten is the sum.",
  ],
};

const ACK_FAMILY: FamilyConfig = {
  id: "ack",
  rime: "ack",
  rimeLetters: ["a", "ck"],
  group: "ck",
  badge: "ck",
  blurb: "a + ck = ack · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "back", onset: "b" },
    { word: "pack", onset: "p" },
    { word: "sack", onset: "s" },
  ],
  listenOrder: ["pack", "back", "sack"],
  repeatWords: ["back", "pack"],
  reviewRounds: [
    { word: "sack", onset: "s", tiles: ["b", "p", "s"] },
    { word: "back", onset: "b", tiles: ["p", "b", "s"] },
  ],
  sentences: [
    "I pack a big bag.",
    "The cat is in the sack.",
    "Pat the dog on the back.",
  ],
};

const ICK_FAMILY: FamilyConfig = {
  id: "ick",
  rime: "ick",
  rimeLetters: ["i", "ck"],
  group: "ck",
  badge: "ck",
  blurb: "i + ck = ick · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "pick", onset: "p" },
    { word: "sick", onset: "s" },
    { word: "kick", onset: "k" },
    { word: "lick", onset: "l" },
  ],
  listenOrder: ["kick", "pick", "lick", "sick"],
  repeatWords: ["pick", "kick"],
  reviewRounds: [
    { word: "lick", onset: "l", tiles: ["p", "s", "k", "l"] },
    { word: "sick", onset: "s", tiles: ["k", "s", "p", "l"] },
  ],
  sentences: [
    "Pick a red hat.",
    "Kick the tin can.",
    "The dog is sick, but it can lick the jam.",
  ],
};

const OCK_FAMILY: FamilyConfig = {
  id: "ock",
  rime: "ock",
  rimeLetters: ["o", "ck"],
  group: "ck",
  badge: "ck",
  blurb: "o + ck = ock · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "rock", onset: "r" },
    { word: "sock", onset: "s" },
    { word: "lock", onset: "l" },
  ],
  listenOrder: ["sock", "rock", "lock"],
  repeatWords: ["rock", "sock"],
  reviewRounds: [
    { word: "lock", onset: "l", tiles: ["r", "s", "l"] },
    { word: "rock", onset: "r", tiles: ["s", "r", "l"] },
  ],
  sentences: [
    "The red sock is on the bed.",
    "Sit on the big rock.",
    "Lock the red box.",
  ],
};

const UCK_FAMILY: FamilyConfig = {
  id: "uck",
  rime: "uck",
  rimeLetters: ["u", "ck"],
  group: "ck",
  badge: "ck",
  blurb: "u + ck = uck · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "duck", onset: "d" },
    { word: "luck", onset: "l" },
    { word: "buck", onset: "b" },
  ],
  listenOrder: ["luck", "duck", "buck"],
  repeatWords: ["duck", "luck"],
  reviewRounds: [
    { word: "buck", onset: "b", tiles: ["d", "l", "b"] },
    { word: "duck", onset: "d", tiles: ["l", "d", "b"] },
  ],
  sentences: [
    "The duck is in the tub.",
    "The buck can run.",
    "I had bad luck.",
  ],
};

const ING_FAMILY: FamilyConfig = {
  id: "ing",
  rime: "ing",
  rimeLetters: ["i", "ng"],
  group: "nasal",
  badge: "鼻音尾",
  blurb: "i + ng = ing · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "sing", onset: "s" },
    { word: "ring", onset: "r" },
    { word: "king", onset: "k" },
    { word: "wing", onset: "w" },
  ],
  listenOrder: ["king", "sing", "wing", "ring"],
  repeatWords: ["sing", "ring"],
  reviewRounds: [
    { word: "wing", onset: "w", tiles: ["s", "r", "k", "w"] },
    { word: "ring", onset: "r", tiles: ["k", "r", "s", "w"] },
  ],
  sentences: [
    "I can sing a song.",
    "The king has a ring.",
    "The wing is big.",
  ],
};

const ANG_FAMILY: FamilyConfig = {
  id: "ang",
  rime: "ang",
  rimeLetters: ["a", "ng"],
  group: "nasal",
  badge: "鼻音尾",
  blurb: "a + ng = ang · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "sang", onset: "s" },
    { word: "bang", onset: "b" },
    { word: "hang", onset: "h" },
    { word: "rang", onset: "r" },
  ],
  listenOrder: ["hang", "sang", "rang", "bang"],
  repeatWords: ["sang", "bang"],
  reviewRounds: [
    { word: "rang", onset: "r", tiles: ["s", "b", "h", "r"] },
    { word: "bang", onset: "b", tiles: ["h", "b", "s", "r"] },
  ],
  sentences: [
    "The bell rang.",
    "I sang a song.",
    "Hang the hat up.",
  ],
};

const ONG_FAMILY: FamilyConfig = {
  id: "ong",
  rime: "ong",
  rimeLetters: ["o", "ng"],
  group: "nasal",
  badge: "鼻音尾",
  blurb: "o + ng = ong · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "song", onset: "s" },
    { word: "long", onset: "l" },
    { word: "gong", onset: "g" },
  ],
  listenOrder: ["long", "song", "gong"],
  repeatWords: ["song", "long"],
  reviewRounds: [
    { word: "gong", onset: "g", tiles: ["s", "l", "g"] },
    { word: "song", onset: "s", tiles: ["l", "s", "g"] },
  ],
  sentences: [
    "I sing a song.",
    "The song is long.",
    "Hit the gong.",
  ],
};

const UNG_FAMILY: FamilyConfig = {
  id: "ung",
  rime: "ung",
  rimeLetters: ["u", "ng"],
  group: "nasal",
  badge: "鼻音尾",
  blurb: "u + ng = ung · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "sung", onset: "s" },
    { word: "rung", onset: "r" },
    { word: "hung", onset: "h" },
  ],
  listenOrder: ["rung", "sung", "hung"],
  repeatWords: ["sung", "rung"],
  reviewRounds: [
    { word: "hung", onset: "h", tiles: ["s", "r", "h"] },
    { word: "sung", onset: "s", tiles: ["r", "s", "h"] },
  ],
  sentences: [
    "The song was sung.",
    "The bell was rung.",
    "It was hung up.",
  ],
};

const ISH_FAMILY: FamilyConfig = {
  id: "ish",
  rime: "ish",
  rimeLetters: ["i", "sh"],
  group: "final",
  badge: "尾音",
  blurb: "i + sh = ish · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "fish", onset: "f" },
    { word: "wish", onset: "w" },
    { word: "dish", onset: "d" },
  ],
  listenOrder: ["wish", "fish", "dish"],
  repeatWords: ["fish", "wish"],
  reviewRounds: [
    { word: "dish", onset: "d", tiles: ["f", "w", "d"] },
    { word: "fish", onset: "f", tiles: ["w", "f", "d"] },
  ],
  sentences: [
    "The fish is big.",
    "I wish I had a fish.",
    "The dish is hot.",
  ],
};

const ASH_FAMILY: FamilyConfig = {
  id: "ash",
  rime: "ash",
  rimeLetters: ["a", "sh"],
  group: "final",
  badge: "尾音",
  blurb: "a + sh = ash · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "cash", onset: "c" },
    { word: "dash", onset: "d" },
    { word: "mash", onset: "m" },
  ],
  listenOrder: ["dash", "cash", "mash"],
  repeatWords: ["cash", "dash"],
  reviewRounds: [
    { word: "mash", onset: "m", tiles: ["c", "d", "m"] },
    { word: "cash", onset: "c", tiles: ["d", "c", "m"] },
  ],
  sentences: [
    "The cash is in the bag.",
    "Dash to the mat.",
    "Mash the yam.",
  ],
};

const ATH_FAMILY: FamilyConfig = {
  id: "ath",
  rime: "ath",
  rimeLetters: ["a", "th"],
  group: "final",
  badge: "尾音",
  blurb: "a + th = ath · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "bath", onset: "b" },
    { word: "math", onset: "m" },
    { word: "path", onset: "p" },
  ],
  listenOrder: ["math", "bath", "path"],
  repeatWords: ["bath", "math"],
  reviewRounds: [
    { word: "path", onset: "p", tiles: ["b", "m", "p"] },
    { word: "bath", onset: "b", tiles: ["m", "b", "p"] },
  ],
  sentences: [
    "The bath is hot.",
    "Math is fun.",
    "The path is long.",
  ],
};

const ATCH_FAMILY: FamilyConfig = {
  id: "atch",
  rime: "atch",
  rimeLetters: ["a", "tch"],
  group: "final",
  badge: "尾音",
  blurb: "a + tch = atch · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "catch", onset: "c" },
    { word: "match", onset: "m" },
    { word: "batch", onset: "b" },
  ],
  listenOrder: ["match", "catch", "batch"],
  repeatWords: ["catch", "match"],
  reviewRounds: [
    { word: "batch", onset: "b", tiles: ["c", "m", "b"] },
    { word: "catch", onset: "c", tiles: ["m", "c", "b"] },
  ],
  sentences: [
    "Catch it!",
    "The match is lit.",
    "Mix a batch.",
  ],
};

const ITCH_FAMILY: FamilyConfig = {
  id: "itch",
  rime: "itch",
  rimeLetters: ["i", "tch"],
  group: "final",
  badge: "尾音",
  blurb: "i + tch = itch · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "ditch", onset: "d" },
    { word: "pitch", onset: "p" },
    { word: "witch", onset: "w" },
  ],
  listenOrder: ["pitch", "ditch", "witch"],
  repeatWords: ["ditch", "pitch"],
  reviewRounds: [
    { word: "witch", onset: "w", tiles: ["d", "p", "w"] },
    { word: "ditch", onset: "d", tiles: ["p", "d", "w"] },
  ],
  sentences: [
    "Dig a ditch.",
    "Pitch it to me.",
    "The witch has a hat.",
  ],
};

const INK_FAMILY: FamilyConfig = {
  id: "ink",
  rime: "ink",
  rimeLetters: ["i", "nk"],
  group: "final",
  badge: "尾音",
  blurb: "i + nk = ink · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "pink", onset: "p" },
    { word: "sink", onset: "s" },
    { word: "link", onset: "l" },
  ],
  listenOrder: ["sink", "pink", "link"],
  repeatWords: ["pink", "sink"],
  reviewRounds: [
    { word: "link", onset: "l", tiles: ["p", "s", "l"] },
    { word: "pink", onset: "p", tiles: ["s", "p", "l"] },
  ],
  sentences: [
    "The pink pig is big.",
    "The sink is wet.",
    "The link is pink.",
  ],
};

const ANK_FAMILY: FamilyConfig = {
  id: "ank",
  rime: "ank",
  rimeLetters: ["a", "nk"],
  group: "final",
  badge: "尾音",
  blurb: "a + nk = ank · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "bank", onset: "b" },
    { word: "tank", onset: "t" },
    { word: "rank", onset: "r" },
  ],
  listenOrder: ["tank", "bank", "rank"],
  repeatWords: ["bank", "tank"],
  reviewRounds: [
    { word: "rank", onset: "r", tiles: ["b", "t", "r"] },
    { word: "bank", onset: "b", tiles: ["t", "b", "r"] },
  ],
  sentences: [
    "The bank is big.",
    "The tank is red.",
    "I rank the fish.",
  ],
};

const UNK_FAMILY: FamilyConfig = {
  id: "unk",
  rime: "unk",
  rimeLetters: ["u", "nk"],
  group: "final",
  badge: "尾音",
  blurb: "u + nk = unk · 五步流程：学韵脚 → 拼词 → 听辨 → 跟读 → 复习",
  words: [
    { word: "sunk", onset: "s" },
    { word: "dunk", onset: "d" },
    { word: "bunk", onset: "b" },
  ],
  listenOrder: ["dunk", "sunk", "bunk"],
  repeatWords: ["sunk", "dunk"],
  reviewRounds: [
    { word: "bunk", onset: "b", tiles: ["s", "d", "b"] },
    { word: "sunk", onset: "s", tiles: ["d", "s", "b"] },
  ],
  sentences: [
    "It sunk in the mud.",
    "Dunk it in.",
    "The bunk is soft.",
  ],
};

// ===== 阶段七：长元音（15 族）=====
const AKE_FAMILY: FamilyConfig = {
  id: "ake",
  rime: "ake",
  rimeLetters: ["a", "ke"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "a_e = /eɪ/ · a + ke = ake（字母 e 不发音、把 a 读长）",
  words: [
    { word: "cake", onset: "c" },
    { word: "make", onset: "m" },
    { word: "take", onset: "t" },
    { word: "lake", onset: "l" },
  ],
  listenOrder: ["make", "cake", "lake", "take"],
  repeatWords: ["cake", "make"],
  reviewRounds: [
    { word: "take", onset: "t", tiles: ["m", "t", "l", "c"] },
    { word: "lake", onset: "l", tiles: ["c", "l", "t", "m"] },
  ],
};

const AME_FAMILY: FamilyConfig = {
  id: "ame",
  rime: "ame",
  rimeLetters: ["a", "me"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "a_e = /eɪ/ · a + me = ame（与 -ake 同音、尾音换 m）",
  words: [
    { word: "game", onset: "g" },
    { word: "came", onset: "c" },
    { word: "name", onset: "n" },
    { word: "same", onset: "s" },
  ],
  listenOrder: ["came", "game", "same", "name"],
  repeatWords: ["game", "came"],
  reviewRounds: [
    { word: "name", onset: "n", tiles: ["s", "n", "g", "c"] },
    { word: "same", onset: "s", tiles: ["g", "s", "c", "n"] },
  ],
};

const ATE_FAMILY: FamilyConfig = {
  id: "ate",
  rime: "ate",
  rimeLetters: ["a", "te"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "a_e = /eɪ/ · a + te = ate（与 -ake 同音、尾音换 t）",
  words: [
    { word: "gate", onset: "g" },
    { word: "late", onset: "l" },
    { word: "mate", onset: "m" },
    { word: "date", onset: "d" },
  ],
  listenOrder: ["late", "gate", "date", "mate"],
  repeatWords: ["gate", "late"],
  reviewRounds: [
    { word: "mate", onset: "m", tiles: ["d", "m", "l", "g"] },
    { word: "date", onset: "d", tiles: ["l", "d", "g", "m"] },
  ],
};

const EED_FAMILY: FamilyConfig = {
  id: "eed",
  rime: "eed",
  rimeLetters: ["ee", "d"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "ee = /iː/ · ee + d = eed（双 e 发长音 /iː/）",
  words: [
    { word: "feed", onset: "f" },
    { word: "seed", onset: "s" },
    { word: "weed", onset: "w" },
    { word: "need", onset: "n" },
  ],
  listenOrder: ["seed", "feed", "need", "weed"],
  repeatWords: ["feed", "seed"],
  reviewRounds: [
    { word: "weed", onset: "w", tiles: ["n", "w", "s", "f"] },
    { word: "need", onset: "n", tiles: ["f", "n", "w", "s"] },
  ],
};

const EEK_FAMILY: FamilyConfig = {
  id: "eek",
  rime: "eek",
  rimeLetters: ["ee", "k"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "ee = /iː/ · ee + k = eek（与 -eed 同音、尾音换 k）",
  words: [
    { word: "peek", onset: "p" },
    { word: "seek", onset: "s" },
    { word: "week", onset: "w" },
    { word: "meek", onset: "m" },
  ],
  listenOrder: ["seek", "peek", "meek", "week"],
  repeatWords: ["peek", "seek"],
  reviewRounds: [
    { word: "week", onset: "w", tiles: ["m", "w", "p", "s"] },
    { word: "meek", onset: "m", tiles: ["s", "m", "w", "p"] },
  ],
};

const ICE_FAMILY: FamilyConfig = {
  id: "ice",
  rime: "ice",
  rimeLetters: ["i", "ce"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "i_e = /aɪ/ · i + ce = ice（e 不发音把 i 读长，c 在 e 前发 /s/）",
  words: [
    { word: "rice", onset: "r" },
    { word: "mice", onset: "m" },
    { word: "nice", onset: "n" },
    { word: "dice", onset: "d" },
  ],
  listenOrder: ["mice", "rice", "dice", "nice"],
  repeatWords: ["rice", "mice"],
  reviewRounds: [
    { word: "nice", onset: "n", tiles: ["d", "n", "m", "r"] },
    { word: "dice", onset: "d", tiles: ["m", "d", "r", "n"] },
  ],
};

const IDE_FAMILY: FamilyConfig = {
  id: "ide",
  rime: "ide",
  rimeLetters: ["i", "de"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "i_e = /aɪ/ · i + de = ide（与 -ice 同音、尾音换 d）",
  words: [
    { word: "hide", onset: "h" },
    { word: "ride", onset: "r" },
    { word: "side", onset: "s" },
    { word: "wide", onset: "w" },
  ],
  listenOrder: ["ride", "hide", "wide", "side"],
  repeatWords: ["hide", "ride"],
  reviewRounds: [
    { word: "side", onset: "s", tiles: ["w", "s", "r", "h"] },
    { word: "wide", onset: "w", tiles: ["r", "w", "h", "s"] },
  ],
};

const IKE_FAMILY: FamilyConfig = {
  id: "ike",
  rime: "ike",
  rimeLetters: ["i", "ke"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "i_e = /aɪ/ · i + ke = ike（与 -ide 同音、尾音换 k）",
  words: [
    { word: "bike", onset: "b" },
    { word: "like", onset: "l" },
    { word: "hike", onset: "h" },
    { word: "pike", onset: "p" },
  ],
  listenOrder: ["like", "bike", "pike", "hike"],
  repeatWords: ["bike", "like"],
  reviewRounds: [
    { word: "hike", onset: "h", tiles: ["p", "h", "l", "b"] },
    { word: "pike", onset: "p", tiles: ["l", "p", "b", "h"] },
  ],
};

const OKE_FAMILY: FamilyConfig = {
  id: "oke",
  rime: "oke",
  rimeLetters: ["o", "ke"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "o_e = /oʊ/ · o + ke = oke（字母 e 不发音、把 o 读长）",
  words: [
    { word: "joke", onset: "j" },
    { word: "woke", onset: "w" },
    { word: "poke", onset: "p" },
    { word: "coke", onset: "c" },
  ],
  listenOrder: ["woke", "joke", "coke", "poke"],
  repeatWords: ["joke", "woke"],
  reviewRounds: [
    { word: "poke", onset: "p", tiles: ["c", "p", "w", "j"] },
    { word: "coke", onset: "c", tiles: ["w", "c", "j", "p"] },
  ],
};

const ONE_FAMILY: FamilyConfig = {
  id: "one",
  rime: "one",
  rimeLetters: ["o", "ne"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "o_e = /oʊ/ · o + ne = one（与 -oke 同音、尾音换 n）",
  words: [
    { word: "bone", onset: "b" },
    { word: "cone", onset: "c" },
    { word: "lone", onset: "l" },
    { word: "tone", onset: "t" },
  ],
  listenOrder: ["cone", "bone", "tone", "lone"],
  repeatWords: ["bone", "cone"],
  reviewRounds: [
    { word: "lone", onset: "l", tiles: ["t", "l", "c", "b"] },
    { word: "tone", onset: "t", tiles: ["c", "t", "b", "l"] },
  ],
};

const OPE_FAMILY: FamilyConfig = {
  id: "ope",
  rime: "ope",
  rimeLetters: ["o", "pe"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "o_e = /oʊ/ · o + pe = ope（与 -one 同音、尾音换 p）",
  words: [
    { word: "hope", onset: "h" },
    { word: "rope", onset: "r" },
    { word: "mope", onset: "m" },
    { word: "cope", onset: "c" },
  ],
  listenOrder: ["rope", "hope", "cope", "mope"],
  repeatWords: ["hope", "rope"],
  reviewRounds: [
    { word: "mope", onset: "m", tiles: ["c", "m", "r", "h"] },
    { word: "cope", onset: "c", tiles: ["r", "c", "h", "m"] },
  ],
};

const UTE_FAMILY: FamilyConfig = {
  id: "ute",
  rime: "ute",
  rimeLetters: ["u", "te"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "u_e = /uː/ · u + te = ute（字母 e 不发音、把 u 读长）",
  words: [
    { word: "cute", onset: "c" },
    { word: "mute", onset: "m" },
    { word: "lute", onset: "l" },
  ],
  listenOrder: ["mute", "cute", "lute"],
  repeatWords: ["cute", "mute"],
  reviewRounds: [
    { word: "lute", onset: "l", tiles: ["m", "l", "c"] },
    { word: "mute", onset: "m", tiles: ["c", "m", "l"] },
  ],
};

const UNE_FAMILY: FamilyConfig = {
  id: "une",
  rime: "une",
  rimeLetters: ["u", "ne"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "u_e = /uː/ · u + ne = une（与 -ute 同音、尾音换 n）",
  words: [
    { word: "tune", onset: "t" },
    { word: "dune", onset: "d" },
    { word: "rune", onset: "r" },
  ],
  listenOrder: ["dune", "tune", "rune"],
  repeatWords: ["tune", "dune"],
  reviewRounds: [
    { word: "rune", onset: "r", tiles: ["d", "r", "t"] },
    { word: "dune", onset: "d", tiles: ["t", "d", "r"] },
  ],
};

const EEP_FAMILY: FamilyConfig = {
  id: "eep",
  rime: "eep",
  rimeLetters: ["ee", "p"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "ee = /iː/ · ee + p = eep（与 -eed/-eek 同音、尾音换 p）",
  words: [
    { word: "deep", onset: "d" },
    { word: "keep", onset: "k" },
    { word: "seep", onset: "s" },
    { word: "peep", onset: "p" },
  ],
  listenOrder: ["keep", "deep", "peep", "seep"],
  repeatWords: ["deep", "keep"],
  reviewRounds: [
    { word: "seep", onset: "s", tiles: ["p", "s", "k", "d"] },
    { word: "peep", onset: "p", tiles: ["k", "p", "d", "s"] },
  ],
};

const OSE_FAMILY: FamilyConfig = {
  id: "ose",
  rime: "ose",
  rimeLetters: ["o", "se"],
  group: "long-vowel",
  badge: "长元音",
  blurb: "o_e = /oʊ/ · o + se = ose（e 不发音把 o 读长，s 发 /z/）",
  words: [
    { word: "nose", onset: "n" },
    { word: "rose", onset: "r" },
    { word: "pose", onset: "p" },
    { word: "hose", onset: "h" },
  ],
  listenOrder: ["rose", "nose", "hose", "pose"],
  repeatWords: ["nose", "rose"],
  reviewRounds: [
    { word: "pose", onset: "p", tiles: ["h", "p", "r", "n"] },
    { word: "hose", onset: "h", tiles: ["r", "h", "n", "p"] },
  ],
};

// ===== 阶段八：辅音丛（20 族）=====
const ST_FAMILY: FamilyConfig = {
  id: "st",
  rime: "st",
  rimeLetters: ["s", "t"],
  group: "blends",
  badge: "辅音丛",
  blurb: "s + t = st · 两个音连读不停顿；st + op = stop",
  words: [
    { word: "stop", onset: "st" },
    { word: "stick", onset: "st" },
    { word: "stone", onset: "st" },
    { word: "stuck", onset: "st" },
  ],
  listenOrder: ["stick", "stop", "stuck", "stone"],
  repeatWords: ["stop", "stick"],
  reviewRounds: [
    { word: "stone", onset: "st", tiles: ["s", "t", "p", "k"] },
    { word: "stuck", onset: "st", tiles: ["t", "s", "b", "l"] },
  ],
};

const BL_FAMILY: FamilyConfig = {
  id: "bl",
  rime: "bl",
  rimeLetters: ["b", "l"],
  group: "blends",
  badge: "辅音丛",
  blurb: "b + l = bl · 两个音连读不停顿；bl + ack = black",
  words: [
    { word: "black", onset: "bl" },
    { word: "blink", onset: "bl" },
    { word: "blip", onset: "bl" },
    { word: "blot", onset: "bl" },
  ],
  listenOrder: ["blink", "black", "blot", "blip"],
  repeatWords: ["black", "blink"],
  reviewRounds: [
    { word: "blip", onset: "bl", tiles: ["b", "l", "c", "r"] },
    { word: "blot", onset: "bl", tiles: ["l", "b", "s", "t"] },
  ],
};

const CL_FAMILY: FamilyConfig = {
  id: "cl",
  rime: "cl",
  rimeLetters: ["c", "l"],
  group: "blends",
  badge: "辅音丛",
  blurb: "c + l = cl（c 发 /k/）· cl + ock = clock",
  words: [
    { word: "clock", onset: "cl" },
    { word: "clap", onset: "cl" },
    { word: "clip", onset: "cl" },
    { word: "club", onset: "cl" },
  ],
  listenOrder: ["clap", "clock", "club", "clip"],
  repeatWords: ["clock", "clap"],
  reviewRounds: [
    { word: "clip", onset: "cl", tiles: ["c", "l", "b", "r"] },
    { word: "club", onset: "cl", tiles: ["l", "c", "f", "g"] },
  ],
};

const FL_FAMILY: FamilyConfig = {
  id: "fl",
  rime: "fl",
  rimeLetters: ["f", "l"],
  group: "blends",
  badge: "辅音丛",
  blurb: "f + l = fl · 两个音连读不停顿；fl + ag = flag",
  words: [
    { word: "flag", onset: "fl" },
    { word: "flip", onset: "fl" },
    { word: "flop", onset: "fl" },
    { word: "flat", onset: "fl" },
  ],
  listenOrder: ["flip", "flag", "flat", "flop"],
  repeatWords: ["flag", "flip"],
  reviewRounds: [
    { word: "flop", onset: "fl", tiles: ["f", "l", "c", "b"] },
    { word: "flat", onset: "fl", tiles: ["l", "f", "g", "p"] },
  ],
};

const GL_FAMILY: FamilyConfig = {
  id: "gl",
  rime: "gl",
  rimeLetters: ["g", "l"],
  group: "blends",
  badge: "辅音丛",
  blurb: "g + l = gl · 两个音连读不停顿；gl + ad = glad",
  words: [
    { word: "glad", onset: "gl" },
    { word: "glob", onset: "gl" },
    { word: "glum", onset: "gl" },
    { word: "glide", onset: "gl" },
  ],
  listenOrder: ["glob", "glad", "glide", "glum"],
  repeatWords: ["glad", "glob"],
  reviewRounds: [
    { word: "glum", onset: "gl", tiles: ["g", "l", "b", "r"] },
    { word: "glide", onset: "gl", tiles: ["l", "g", "c", "f"] },
  ],
};

const PL_FAMILY: FamilyConfig = {
  id: "pl",
  rime: "pl",
  rimeLetters: ["p", "l"],
  group: "blends",
  badge: "辅音丛",
  blurb: "p + l = pl · 两个音连读不停顿；pl + an = plan",
  words: [
    { word: "plan", onset: "pl" },
    { word: "plum", onset: "pl" },
    { word: "plug", onset: "pl" },
    { word: "plot", onset: "pl" },
  ],
  listenOrder: ["plum", "plan", "plot", "plug"],
  repeatWords: ["plan", "plum"],
  reviewRounds: [
    { word: "plug", onset: "pl", tiles: ["p", "l", "g", "b"] },
    { word: "plot", onset: "pl", tiles: ["l", "p", "c", "f"] },
  ],
};

const BR_FAMILY: FamilyConfig = {
  id: "br",
  rime: "br",
  rimeLetters: ["b", "r"],
  group: "blends",
  badge: "辅音丛",
  blurb: "b + r = br · 与 bl- 对比：第二个音是 /r/ 不是 /l/",
  words: [
    { word: "brick", onset: "br" },
    { word: "bring", onset: "br" },
    { word: "brag", onset: "br" },
    { word: "brat", onset: "br" },
  ],
  listenOrder: ["bring", "brick", "brat", "brag"],
  repeatWords: ["brick", "bring"],
  reviewRounds: [
    { word: "brag", onset: "br", tiles: ["b", "r", "c", "l"] },
    { word: "brat", onset: "br", tiles: ["r", "b", "f", "g"] },
  ],
};

const CR_FAMILY: FamilyConfig = {
  id: "cr",
  rime: "cr",
  rimeLetters: ["c", "r"],
  group: "blends",
  badge: "辅音丛",
  blurb: "c + r = cr（c 发 /k/）· cr + ack = crack",
  words: [
    { word: "crack", onset: "cr" },
    { word: "crop", onset: "cr" },
    { word: "crash", onset: "cr" },
    { word: "cram", onset: "cr" },
  ],
  listenOrder: ["crop", "crack", "cram", "crash"],
  repeatWords: ["crack", "crop"],
  reviewRounds: [
    { word: "crash", onset: "cr", tiles: ["c", "r", "b", "l"] },
    { word: "cram", onset: "cr", tiles: ["r", "c", "f", "g"] },
  ],
};

const DR_FAMILY: FamilyConfig = {
  id: "dr",
  rime: "dr",
  rimeLetters: ["d", "r"],
  group: "blends",
  badge: "辅音丛",
  blurb: "d + r = dr · 两个音连读不停顿；dr + ag = drag",
  words: [
    { word: "drag", onset: "dr" },
    { word: "drip", onset: "dr" },
    { word: "drum", onset: "dr" },
    { word: "drop", onset: "dr" },
  ],
  listenOrder: ["drip", "drag", "drop", "drum"],
  repeatWords: ["drag", "drip"],
  reviewRounds: [
    { word: "drum", onset: "dr", tiles: ["d", "r", "c", "b"] },
    { word: "drop", onset: "dr", tiles: ["r", "d", "f", "l"] },
  ],
};

const FR_FAMILY: FamilyConfig = {
  id: "fr",
  rime: "fr",
  rimeLetters: ["f", "r"],
  group: "blends",
  badge: "辅音丛",
  blurb: "f + r = fr · 两个音连读不停顿；fr + og = frog",
  words: [
    { word: "frog", onset: "fr" },
    { word: "fret", onset: "fr" },
    { word: "frock", onset: "fr" },
    { word: "frank", onset: "fr" },
  ],
  listenOrder: ["fret", "frog", "frank", "frock"],
  repeatWords: ["frog", "fret"],
  reviewRounds: [
    { word: "frock", onset: "fr", tiles: ["f", "r", "b", "c"] },
    { word: "frank", onset: "fr", tiles: ["r", "f", "g", "l"] },
  ],
};

const GR_FAMILY: FamilyConfig = {
  id: "gr",
  rime: "gr",
  rimeLetters: ["g", "r"],
  group: "blends",
  badge: "辅音丛",
  blurb: "g + r = gr · 两个音连读不停顿；gr + in = grin",
  words: [
    { word: "grin", onset: "gr" },
    { word: "grip", onset: "gr" },
    { word: "gram", onset: "gr" },
    { word: "grub", onset: "gr" },
  ],
  listenOrder: ["grip", "grin", "grub", "gram"],
  repeatWords: ["grin", "grip"],
  reviewRounds: [
    { word: "gram", onset: "gr", tiles: ["g", "r", "c", "b"] },
    { word: "grub", onset: "gr", tiles: ["r", "g", "f", "l"] },
  ],
};

const PR_FAMILY: FamilyConfig = {
  id: "pr",
  rime: "pr",
  rimeLetters: ["p", "r"],
  group: "blends",
  badge: "辅音丛",
  blurb: "p + r = pr · 两个音连读不停顿；pr + op = prop",
  words: [
    { word: "prop", onset: "pr" },
    { word: "prick", onset: "pr" },
    { word: "prank", onset: "pr" },
    { word: "press", onset: "pr" },
  ],
  listenOrder: ["prick", "prop", "press", "prank"],
  repeatWords: ["prop", "prick"],
  reviewRounds: [
    { word: "prank", onset: "pr", tiles: ["p", "r", "b", "c"] },
    { word: "press", onset: "pr", tiles: ["r", "p", "g", "l"] },
  ],
};

const SK_FAMILY: FamilyConfig = {
  id: "sk",
  rime: "sk",
  rimeLetters: ["s", "k"],
  group: "blends",
  badge: "辅音丛",
  blurb: "s + k = sk · 两个音连读不停顿；sk + in = skin",
  words: [
    { word: "skin", onset: "sk" },
    { word: "skip", onset: "sk" },
    { word: "skunk", onset: "sk" },
    { word: "skid", onset: "sk" },
  ],
  listenOrder: ["skip", "skin", "skid", "skunk"],
  repeatWords: ["skin", "skip"],
  reviewRounds: [
    { word: "skunk", onset: "sk", tiles: ["s", "k", "b", "l"] },
    { word: "skid", onset: "sk", tiles: ["k", "s", "t", "p"] },
  ],
};

const SL_FAMILY: FamilyConfig = {
  id: "sl",
  rime: "sl",
  rimeLetters: ["s", "l"],
  group: "blends",
  badge: "辅音丛",
  blurb: "s + l = sl · 两个音连读不停顿；sl + ed = sled",
  words: [
    { word: "sled", onset: "sl" },
    { word: "slip", onset: "sl" },
    { word: "slug", onset: "sl" },
    { word: "slam", onset: "sl" },
  ],
  listenOrder: ["slip", "sled", "slam", "slug"],
  repeatWords: ["sled", "slip"],
  reviewRounds: [
    { word: "slug", onset: "sl", tiles: ["s", "l", "c", "r"] },
    { word: "slam", onset: "sl", tiles: ["l", "s", "b", "p"] },
  ],
};

const SM_FAMILY: FamilyConfig = {
  id: "sm",
  rime: "sm",
  rimeLetters: ["s", "m"],
  group: "blends",
  badge: "辅音丛",
  blurb: "s + m = sm · 两个音连读不停顿；sm + ile = smile",
  words: [
    { word: "smile", onset: "sm" },
    { word: "smoke", onset: "sm" },
    { word: "smash", onset: "sm" },
    { word: "smug", onset: "sm" },
  ],
  listenOrder: ["smoke", "smile", "smug", "smash"],
  repeatWords: ["smile", "smoke"],
  reviewRounds: [
    { word: "smash", onset: "sm", tiles: ["s", "m", "c", "l"] },
    { word: "smug", onset: "sm", tiles: ["m", "s", "t", "b"] },
  ],
};

const SN_FAMILY: FamilyConfig = {
  id: "sn",
  rime: "sn",
  rimeLetters: ["s", "n"],
  group: "blends",
  badge: "辅音丛",
  blurb: "s + n = sn · 两个音连读不停顿；sn + ake = snake",
  words: [
    { word: "snake", onset: "sn" },
    { word: "snap", onset: "sn" },
    { word: "snip", onset: "sn" },
    { word: "snug", onset: "sn" },
  ],
  listenOrder: ["snap", "snake", "snug", "snip"],
  repeatWords: ["snake", "snap"],
  reviewRounds: [
    { word: "snip", onset: "sn", tiles: ["s", "n", "b", "r"] },
    { word: "snug", onset: "sn", tiles: ["n", "s", "c", "l"] },
  ],
};

const SP_FAMILY: FamilyConfig = {
  id: "sp",
  rime: "sp",
  rimeLetters: ["s", "p"],
  group: "blends",
  badge: "辅音丛",
  blurb: "s + p = sp · 两个音连读不停顿；sp + in = spin",
  words: [
    { word: "spin", onset: "sp" },
    { word: "spot", onset: "sp" },
    { word: "sped", onset: "sp" },
    { word: "spun", onset: "sp" },
  ],
  listenOrder: ["spot", "spin", "spun", "sped"],
  repeatWords: ["spin", "spot"],
  reviewRounds: [
    { word: "sped", onset: "sp", tiles: ["s", "p", "b", "l"] },
    { word: "spun", onset: "sp", tiles: ["p", "s", "c", "r"] },
  ],
};

const SW_FAMILY: FamilyConfig = {
  id: "sw",
  rime: "sw",
  rimeLetters: ["s", "w"],
  group: "blends",
  badge: "辅音丛",
  blurb: "s + w = sw · 两个音连读不停顿；sw + ing = swing",
  words: [
    { word: "swing", onset: "sw" },
    { word: "swam", onset: "sw" },
    { word: "swan", onset: "sw" },
    { word: "swum", onset: "sw" },
  ],
  listenOrder: ["swam", "swing", "swum", "swan"],
  repeatWords: ["swing", "swam"],
  reviewRounds: [
    { word: "swan", onset: "sw", tiles: ["s", "w", "b", "l"] },
    { word: "swum", onset: "sw", tiles: ["w", "s", "c", "t"] },
  ],
};

const TR_FAMILY: FamilyConfig = {
  id: "tr",
  rime: "tr",
  rimeLetters: ["t", "r"],
  group: "blends",
  badge: "辅音丛",
  blurb: "t + r = tr · 两个音连读不停顿；tr + ip = trip",
  words: [
    { word: "trip", onset: "tr" },
    { word: "trap", onset: "tr" },
    { word: "truck", onset: "tr" },
    { word: "trot", onset: "tr" },
  ],
  listenOrder: ["trap", "trip", "trot", "truck"],
  repeatWords: ["trip", "trap"],
  reviewRounds: [
    { word: "truck", onset: "tr", tiles: ["t", "r", "b", "l"] },
    { word: "trot", onset: "tr", tiles: ["r", "t", "c", "p"] },
  ],
};

const TW_FAMILY: FamilyConfig = {
  id: "tw",
  rime: "tw",
  rimeLetters: ["t", "w"],
  group: "blends",
  badge: "辅音丛",
  blurb: "t + w = tw · 两个音连读不停顿；tw + in = twin",
  words: [
    { word: "twin", onset: "tw" },
    { word: "twig", onset: "tw" },
    { word: "twang", onset: "tw" },
    { word: "tweed", onset: "tw" },
  ],
  listenOrder: ["twig", "twin", "tweed", "twang"],
  repeatWords: ["twin", "twig"],
  reviewRounds: [
    { word: "twang", onset: "tw", tiles: ["t", "w", "b", "l"] },
    { word: "tweed", onset: "tw", tiles: ["w", "t", "c", "r"] },
  ],
};

// ===== 阶段九：R 控元音（5 族）=====
const AR_FAMILY: FamilyConfig = {
  id: "ar",
  rime: "ar",
  rimeLetters: ["a", "r"],
  group: "r-controlled",
  badge: "R 控元音",
  blurb: "ar = /ɑːr/ · a + r = ar（r 把 a 的音拉长卷舌）",
  words: [
    { word: "car", onset: "c" },
    { word: "star", onset: "st" },
    { word: "farm", onset: "f", tail: "m" },
    { word: "hard", onset: "h", tail: "d" },
  ],
  listenOrder: ["star", "car", "hard", "farm"],
  repeatWords: ["car", "star"],
  reviewRounds: [
    { word: "farm", onset: "f", tiles: ["c", "st", "f", "h"] },
    { word: "hard", onset: "h", tiles: ["h", "f", "st", "c"] },
  ],
};

const OR_FAMILY: FamilyConfig = {
  id: "or",
  rime: "or",
  rimeLetters: ["o", "r"],
  group: "r-controlled",
  badge: "R 控元音",
  blurb: "or = /ɔːr/ · o + r = or（与 -ar 对比：嘴型更圆、舌位更高）",
  words: [
    { word: "for", onset: "f" },
    { word: "horn", onset: "h", tail: "n" },
    { word: "fork", onset: "f", tail: "k" },
    { word: "corn", onset: "c", tail: "n" },
  ],
  listenOrder: ["horn", "for", "corn", "fork"],
  repeatWords: ["for", "horn"],
  reviewRounds: [
    { word: "fork", onset: "f", tiles: ["c", "f", "h", "p"] },
    { word: "corn", onset: "c", tiles: ["h", "c", "f", "p"] },
  ],
};

const ER_FAMILY: FamilyConfig = {
  id: "er",
  rime: "er",
  rimeLetters: ["e", "r"],
  group: "r-controlled",
  badge: "R 控元音",
  blurb: "er = /ɜːr/ · e + r = er（舌尖卷起、音发在口腔中央）",
  words: [
    { word: "her", onset: "h" },
    { word: "fern", onset: "f", tail: "n" },
    { word: "term", onset: "t", tail: "m" },
    { word: "verb", onset: "v", tail: "b" },
  ],
  listenOrder: ["fern", "her", "verb", "term"],
  repeatWords: ["her", "fern"],
  reviewRounds: [
    { word: "term", onset: "t", tiles: ["v", "t", "f", "h"] },
    { word: "verb", onset: "v", tiles: ["f", "v", "h", "t"] },
  ],
};

const IR_FAMILY: FamilyConfig = {
  id: "ir",
  rime: "ir",
  rimeLetters: ["i", "r"],
  group: "r-controlled",
  badge: "R 控元音",
  blurb: "ir = /ɜːr/ · 与 -er 同音、拼写不同（视觉记忆 ir）",
  words: [
    { word: "bird", onset: "b", tail: "d" },
    { word: "girl", onset: "g", tail: "l" },
    { word: "first", onset: "f", tail: "st" },
    { word: "shirt", onset: "sh", tail: "t" },
  ],
  listenOrder: ["girl", "bird", "shirt", "first"],
  repeatWords: ["bird", "girl"],
  reviewRounds: [
    { word: "first", onset: "f", tiles: ["sh", "f", "g", "b"] },
    { word: "shirt", onset: "sh", tiles: ["b", "sh", "f", "g"] },
  ],
};

const UR_FAMILY: FamilyConfig = {
  id: "ur",
  rime: "ur",
  rimeLetters: ["u", "r"],
  group: "r-controlled",
  badge: "R 控元音",
  blurb: "ur = /ɜːr/ · 与 -er/-ir 同音、拼写不同（视觉记忆 ur）",
  words: [
    { word: "fur", onset: "f" },
    { word: "turn", onset: "t", tail: "n" },
    { word: "burn", onset: "b", tail: "n" },
    { word: "hurt", onset: "h", tail: "t" },
  ],
  listenOrder: ["turn", "fur", "hurt", "burn"],
  repeatWords: ["fur", "turn"],
  reviewRounds: [
    { word: "burn", onset: "b", tiles: ["h", "b", "t", "f"] },
    { word: "hurt", onset: "h", tiles: ["t", "h", "f", "b"] },
  ],
};

const FAMILIES: FamilyConfig[] = [
  AM_FAMILY,
  AT_FAMILY,
  AN_FAMILY,
  AP_FAMILY,
  AD_FAMILY,
  AG_FAMILY,
  IT_FAMILY,
  IP_FAMILY,
  IN_FAMILY,
  IG_FAMILY,
  ID_FAMILY,
  IX_FAMILY,
  OT_FAMILY,
  OP_FAMILY,
  OG_FAMILY,
  OB_FAMILY,
  OX_FAMILY,
  ET_FAMILY,
  EN_FAMILY,
  ED_FAMILY,
  EG_FAMILY,
  UN_FAMILY,
  UT_FAMILY,
  UG_FAMILY,
  UB_FAMILY,
  UM_FAMILY,
  ACK_FAMILY,
  ICK_FAMILY,
  OCK_FAMILY,
  UCK_FAMILY,
  ING_FAMILY,
  ANG_FAMILY,
  ONG_FAMILY,
  UNG_FAMILY,
  ISH_FAMILY,
  ASH_FAMILY,
  ATH_FAMILY,
  ATCH_FAMILY,
  ITCH_FAMILY,
  INK_FAMILY,
  ANK_FAMILY,
  UNK_FAMILY,
  AKE_FAMILY,
  AME_FAMILY,
  ATE_FAMILY,
  EED_FAMILY,
  EEK_FAMILY,
  ICE_FAMILY,
  IDE_FAMILY,
  IKE_FAMILY,
  OKE_FAMILY,
  ONE_FAMILY,
  OPE_FAMILY,
  UTE_FAMILY,
  UNE_FAMILY,
  EEP_FAMILY,
  OSE_FAMILY,
  ST_FAMILY,
  BL_FAMILY,
  CL_FAMILY,
  FL_FAMILY,
  GL_FAMILY,
  PL_FAMILY,
  BR_FAMILY,
  CR_FAMILY,
  DR_FAMILY,
  FR_FAMILY,
  GR_FAMILY,
  PR_FAMILY,
  SK_FAMILY,
  SL_FAMILY,
  SM_FAMILY,
  SN_FAMILY,
  SP_FAMILY,
  SW_FAMILY,
  TR_FAMILY,
  TW_FAMILY,
  AR_FAMILY,
  OR_FAMILY,
  ER_FAMILY,
  IR_FAMILY,
  UR_FAMILY,
];
// 字母 → 音素库 ID：音素库按 IPA 索引，字母 j 的拼读音是 /dʒ/、字母 y 是 /j/；
// 直传字母会让 y 无声、j 串成 y 的音（2026-11-05 Roger 试玩抓到）
const PHONEME_ID: Record<string, string> = {
  a: "æ",
  i: "ɪ",
  o: "ɑ",
  e: "ɛ",
  u: "ʌ",
  ee: "iː",
  m: "m",
  r: "r",
  j: "dʒ",
  y: "j",
  d: "d",
  c: "k",
  h: "h",
  b: "b",
  t: "t",
  f: "f",
  v: "v",
  p: "p",
  n: "n",
  s: "s",
  g: "g",
  w: "w",
  l: "l",
  z: "z",
  k: "k",
  x: "ks",
  ck: "k",
  ng: "ŋ",
  sh: "ʃ",
  th: "θ",
  tch: "tʃ",
  nk: "ŋ",
  ke: "k",
  me: "m",
  te: "t",
  ce: "s",
  de: "d",
  ne: "n",
  pe: "p",
  se: "z",
};
const LONG_VOWEL_PHONEME_ID: Record<string, string> = {
  a: "eɪ",
  ee: "iː",
  i: "aɪ",
  o: "oʊ",
  u: "uː",
};
const BLEND_CHUNKS = new Set([
  "st", "bl", "cl", "fl", "gl", "pl",
  "br", "cr", "dr", "fr", "gr", "pr",
  "sk", "sl", "sm", "sn", "sp", "sw", "tr", "tw",
]);
const AVAILABLE_RIME_AUDIO = new Set([
  "am", "at", "an", "ap", "ad", "ag",
  "it", "ip", "in", "ig", "id", "ix",
  "ot", "op", "og", "ob", "ox",
  "et", "en", "ed", "eg",
  "un", "ut", "ug", "ub", "um",
  "ack", "ick", "ock", "uck",
  "ing", "ang", "ong", "ung",
  "ish", "ash", "ath", "atch", "itch", "ink", "ank", "unk",
  "ake", "ame", "ate", "eed", "eek", "ice", "ide", "ike",
  "oke", "one", "ope", "ute", "une", "eep", "ose",
  "ar", "er", "ir", "or", "ur",
]);
const ONSET_COLORS: Record<string, string> = {
  r: "#C2185B",
  j: "#007B83",
  y: "#96690A",
  d: "#5E35B1",
  c: "#C62828",
  h: "#3949AB",
  b: "#0F7B7A",
  m: "#BF360C",
  f: "#2E7D32",
  v: "#AD1457",
  p: "#283593",
  n: "#5D4037",
  s: "#0277BD",
  g: "#7A5900",
  w: "#6D4C41",
  t: "#455A64",
  l: "#6A1B9A",
  z: "#A84300",
  k: "#0A5E5D",
  st: "#0277BD",
  sh: "#00838F",
  bl: "#0F7B7A",
  cl: "#C62828",
  fl: "#2E7D32",
  gl: "#7A5900",
  pl: "#283593",
  br: "#0F7B7A",
  cr: "#C62828",
  dr: "#5E35B1",
  fr: "#2E7D32",
  gr: "#7A5900",
  pr: "#283593",
  sk: "#0277BD",
  sl: "#0277BD",
  sm: "#0277BD",
  sn: "#0277BD",
  sp: "#0277BD",
  sw: "#0277BD",
  tr: "#455A64",
  tw: "#455A64",
};
const TEACH_COLORS: Record<string, string> = {
  a: "#C2185B",
  i: "#C2185B",
  o: "#C2185B",
  e: "#C2185B",
  u: "#C2185B",
  ee: "#C2185B",
  m: "#0277BD",
  t: "#0277BD",
  n: "#0277BD",
  p: "#0277BD",
  d: "#0277BD",
  g: "#0277BD",
  x: "#0277BD",
  b: "#0277BD",
  s: "#0277BD",
  l: "#6A1B9A",
  c: "#C62828",
  f: "#2E7D32",
  r: "#C2185B",
  k: "#0A5E5D",
  w: "#6D4C41",
  ck: "#0277BD",
  ng: "#7B1FA2",
  sh: "#00838F",
  th: "#5D4037",
  tch: "#C62828",
  nk: "#4527A0",
  ke: "#0277BD",
  me: "#0277BD",
  te: "#0277BD",
  ce: "#0277BD",
  de: "#0277BD",
  ne: "#0277BD",
  pe: "#0277BD",
  se: "#0277BD",
};

const NEW_WORD_VISUALS: Record<string, { emoji: string; labelZh: string }> = {
  cake: { emoji: "🎂", labelZh: "蛋糕" },
  make: { emoji: "🛠️", labelZh: "做" },
  take: { emoji: "🤲", labelZh: "拿" },
  lake: { emoji: "🏞️", labelZh: "湖" },
  game: { emoji: "🎮", labelZh: "游戏" },
  came: { emoji: "🚶", labelZh: "来了" },
  name: { emoji: "🏷️", labelZh: "名字" },
  same: { emoji: "👯", labelZh: "相同的" },
  gate: { emoji: "🚪", labelZh: "大门" },
  late: { emoji: "⏰", labelZh: "迟的" },
  mate: { emoji: "🤝", labelZh: "伙伴" },
  date: { emoji: "📅", labelZh: "日期" },
  feed: { emoji: "🥣", labelZh: "喂" },
  seed: { emoji: "🌱", labelZh: "种子" },
  weed: { emoji: "🌿", labelZh: "杂草" },
  need: { emoji: "🙋", labelZh: "需要" },
  peek: { emoji: "👀", labelZh: "偷看" },
  seek: { emoji: "🔍", labelZh: "寻找" },
  week: { emoji: "📆", labelZh: "周" },
  meek: { emoji: "🐑", labelZh: "温顺的" },
  rice: { emoji: "🍚", labelZh: "米饭" },
  mice: { emoji: "🐭", labelZh: "老鼠" },
  nice: { emoji: "😊", labelZh: "好的" },
  dice: { emoji: "🎲", labelZh: "骰子" },
  hide: { emoji: "🙈", labelZh: "躲藏" },
  ride: { emoji: "🚲", labelZh: "骑" },
  side: { emoji: "↔️", labelZh: "旁边" },
  wide: { emoji: "📏", labelZh: "宽的" },
  bike: { emoji: "🚲", labelZh: "自行车" },
  like: { emoji: "❤️", labelZh: "喜欢" },
  hike: { emoji: "🥾", labelZh: "远足" },
  pike: { emoji: "🐟", labelZh: "梭鱼" },
  joke: { emoji: "😄", labelZh: "笑话" },
  woke: { emoji: "⏰", labelZh: "醒来" },
  poke: { emoji: "👉", labelZh: "戳" },
  coke: { emoji: "🪨", labelZh: "焦炭" },
  bone: { emoji: "🦴", labelZh: "骨头" },
  cone: { emoji: "🍦", labelZh: "锥体" },
  lone: { emoji: "🧍", labelZh: "单独的" },
  tone: { emoji: "🎵", labelZh: "音调" },
  hope: { emoji: "🌟", labelZh: "希望" },
  rope: { emoji: "🪢", labelZh: "绳子" },
  mope: { emoji: "😔", labelZh: "闷闷不乐" },
  cope: { emoji: "💪", labelZh: "应付" },
  cute: { emoji: "🥰", labelZh: "可爱的" },
  mute: { emoji: "🔇", labelZh: "沉默的" },
  lute: { emoji: "🪕", labelZh: "鲁特琴" },
  tune: { emoji: "🎶", labelZh: "曲调" },
  dune: { emoji: "🏜️", labelZh: "沙丘" },
  rune: { emoji: "🪨", labelZh: "卢恩字母" },
  deep: { emoji: "🌊", labelZh: "深的" },
  keep: { emoji: "🤲", labelZh: "保留" },
  seep: { emoji: "💧", labelZh: "渗出" },
  peep: { emoji: "🐣", labelZh: "窥看" },
  nose: { emoji: "👃", labelZh: "鼻子" },
  rose: { emoji: "🌹", labelZh: "玫瑰" },
  pose: { emoji: "📸", labelZh: "姿势" },
  hose: { emoji: "🚿", labelZh: "水管" },
  stop: { emoji: "🛑", labelZh: "停" },
  stick: { emoji: "🪵", labelZh: "棍子" },
  stone: { emoji: "🪨", labelZh: "石头" },
  stuck: { emoji: "📌", labelZh: "卡住" },
  black: { emoji: "⬛", labelZh: "黑色的" },
  blink: { emoji: "😉", labelZh: "眨眼" },
  blip: { emoji: "📡", labelZh: "嘀声" },
  blot: { emoji: "🖋️", labelZh: "墨迹" },
  clock: { emoji: "🕰️", labelZh: "时钟" },
  clap: { emoji: "👏", labelZh: "拍手" },
  clip: { emoji: "📎", labelZh: "夹子" },
  club: { emoji: "🏠", labelZh: "俱乐部" },
  flag: { emoji: "🚩", labelZh: "旗" },
  flip: { emoji: "🔄", labelZh: "翻转" },
  flop: { emoji: "💥", labelZh: "扑通倒下" },
  flat: { emoji: "➖", labelZh: "平的" },
  glad: { emoji: "😄", labelZh: "高兴的" },
  glob: { emoji: "🫧", labelZh: "球体" },
  glum: { emoji: "😞", labelZh: "闷闷不乐的" },
  glide: { emoji: "🪂", labelZh: "滑行" },
  plan: { emoji: "📝", labelZh: "计划" },
  plum: { emoji: "🍑", labelZh: "李子" },
  plug: { emoji: "🔌", labelZh: "插头" },
  plot: { emoji: "📖", labelZh: "情节" },
  brick: { emoji: "🧱", labelZh: "砖" },
  bring: { emoji: "🎁", labelZh: "带来" },
  brag: { emoji: "🗣️", labelZh: "吹嘘" },
  brat: { emoji: "😈", labelZh: "淘气鬼" },
  crack: { emoji: "⚡", labelZh: "裂缝" },
  crop: { emoji: "🌾", labelZh: "庄稼" },
  crash: { emoji: "💥", labelZh: "碰撞" },
  cram: { emoji: "📚", labelZh: "塞满" },
  drag: { emoji: "🧲", labelZh: "拖" },
  drip: { emoji: "💧", labelZh: "滴" },
  drum: { emoji: "🥁", labelZh: "鼓" },
  drop: { emoji: "💧", labelZh: "掉落" },
  frog: { emoji: "🐸", labelZh: "青蛙" },
  fret: { emoji: "😟", labelZh: "烦恼" },
  frock: { emoji: "👗", labelZh: "连衣裙" },
  frank: { emoji: "💬", labelZh: "坦率的" },
  grin: { emoji: "😁", labelZh: "咧嘴笑" },
  grip: { emoji: "✊", labelZh: "紧握" },
  gram: { emoji: "⚖️", labelZh: "克" },
  grub: { emoji: "🐛", labelZh: "幼虫" },
  prop: { emoji: "🪵", labelZh: "支撑" },
  prick: { emoji: "📍", labelZh: "刺" },
  prank: { emoji: "🃏", labelZh: "恶作剧" },
  press: { emoji: "👇", labelZh: "按压" },
  skin: { emoji: "🧴", labelZh: "皮肤" },
  skip: { emoji: "⏭️", labelZh: "跳跃" },
  skunk: { emoji: "🦨", labelZh: "臭鼬" },
  skid: { emoji: "🛞", labelZh: "打滑" },
  sled: { emoji: "🛷", labelZh: "雪橇" },
  slip: { emoji: "🍌", labelZh: "滑倒" },
  slug: { emoji: "🐌", labelZh: "蛞蝓" },
  slam: { emoji: "🚪", labelZh: "猛关" },
  smile: { emoji: "😊", labelZh: "微笑" },
  smoke: { emoji: "💨", labelZh: "烟" },
  smash: { emoji: "💥", labelZh: "砸碎" },
  smug: { emoji: "😏", labelZh: "自鸣得意的" },
  snake: { emoji: "🐍", labelZh: "蛇" },
  snap: { emoji: "👌", labelZh: "啪地折断" },
  snip: { emoji: "✂️", labelZh: "剪断" },
  snug: { emoji: "🛋️", labelZh: "舒适温暖" },
  spin: { emoji: "🌀", labelZh: "旋转" },
  spot: { emoji: "🔴", labelZh: "斑点" },
  sped: { emoji: "💨", labelZh: "飞奔" },
  spun: { emoji: "🧶", labelZh: "纺纱" },
  swing: { emoji: "🎡", labelZh: "秋千" },
  swam: { emoji: "🏊", labelZh: "游泳(过去式)" },
  swan: { emoji: "🦢", labelZh: "天鹅" },
  swum: { emoji: "🏊", labelZh: "游过" },
  trip: { emoji: "🧳", labelZh: "旅行" },
  trap: { emoji: "🪤", labelZh: "陷阱" },
  truck: { emoji: "🚚", labelZh: "卡车" },
  trot: { emoji: "🐎", labelZh: "小跑" },
  twin: { emoji: "👯", labelZh: "双胞胎" },
  twig: { emoji: "🌿", labelZh: "小树枝" },
  twang: { emoji: "🎸", labelZh: "拨弦声" },
  tweed: { emoji: "🧥", labelZh: "粗花呢" },
  car: { emoji: "🚗", labelZh: "汽车" },
  star: { emoji: "⭐", labelZh: "星星" },
  farm: { emoji: "🚜", labelZh: "农场" },
  hard: { emoji: "🪨", labelZh: "困难的" },
  for: { emoji: "🎁", labelZh: "为" },
  horn: { emoji: "📯", labelZh: "号角" },
  fork: { emoji: "🍴", labelZh: "叉子" },
  corn: { emoji: "🌽", labelZh: "玉米" },
  her: { emoji: "👧", labelZh: "她" },
  fern: { emoji: "🌿", labelZh: "蕨类" },
  term: { emoji: "📅", labelZh: "学期" },
  verb: { emoji: "📖", labelZh: "动词" },
  bird: { emoji: "🐦", labelZh: "鸟" },
  girl: { emoji: "👧", labelZh: "女孩" },
  first: { emoji: "🥇", labelZh: "第一" },
  shirt: { emoji: "👕", labelZh: "衬衫" },
  fur: { emoji: "🐾", labelZh: "毛皮" },
  turn: { emoji: "🔄", labelZh: "转动" },
  burn: { emoji: "🔥", labelZh: "燃烧" },
  hurt: { emoji: "🩹", labelZh: "伤害" },
};

const FlashcardVisual: React.FC<{
  word: string;
  group: FamilyGroupId;
  heightClass: string;
}> = ({ word, heightClass }) => {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [word]);
  const useStaticWebp = !imgFailed;

  if (useStaticWebp) {
    return (
      <img
        src={`/assets/phonics/flashcards/flashcard-${word}.webp`}
        alt={word}
        onError={() => setImgFailed(true)}
        className={`${heightClass} w-full object-contain rounded-[8px] pointer-events-none`}
        draggable={false}
      />
    );
  }

  const vis = NEW_WORD_VISUALS[word] || { emoji: "✨", labelZh: word };
  return (
    <div
      className={`${heightClass} w-full rounded-[12px] bg-gradient-to-br from-[#F3FAF8] to-[#E3F2FD] border border-[#D3E4DE]/60 flex flex-col items-center justify-center gap-2 px-3 select-none`}
      aria-label={vis.labelZh}
    >
      <span className="text-5xl sm:text-6xl leading-none" aria-hidden="true">
        {vis.emoji}
      </span>
      <span className="text-sm sm:text-base font-black text-[#123B3C]">
        {vis.labelZh}
      </span>
    </div>
  );
};

type Step = "rime" | "build" | "listen" | "repeat" | "review" | "done";
const STEP_LABEL: Record<Step, string> = {
  rime: "第 1 步 · 学韵脚",
  build: "第 2 步 · 换首音拼词",
  listen: "第 3 步 · 听辨点图",
  repeat: "第 4 步 · 跟读",
  review: "第 5 步 · 复习填字",
  done: "完成",
};

function playWord(word: string, mark?: (w: string) => void) {
  try {
    const audio = new Audio(
      `/api/ai/tts?text=${encodeURIComponent(word)}&voice=en-US-AriaNeural&rate=-5%`
    );
    audio.play().catch(() => {});
  } catch (e) {}
  if (mark) mark(word);
}

// 韵脚 / 声母组合音频走预生成的静态文件（Azure 按 IPA 合成）：单词 TTS 会把 ap/ag 这类非词字母串读成字母名（2026-11-06 实测）
function playRime(rime: string, mark?: (w: string) => void, isBlend = false) {
  try {
    const dir = isBlend ? "blends" : "rimes";
    const audio = new Audio(`/assets/phonics/${dir}/${rime}-v2.mp3`);
    audio.play().catch(() => {});
  } catch (e) {}
  if (mark) mark(rime);
}

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 跟读识别走自家后端（Azure STT）：浏览器自带识别依赖 Google 服务、国内不可用，已弃用（2026-11-06 实测 Roger 的 Chrome 无星）
async function recognizeWord(
  target: string,
  blob: Blob
): Promise<{ stars: number; heard: string; raw?: any } | null> {
  try {
    const dataUrl: string = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result as string);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), 12000);
    const resp = await fetch("/api/speech/recognize-word", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio: dataUrl.split(",")[1] || "" }),
      signal: ctl.signal,
    });
    window.clearTimeout(timer);
    if (!resp.ok) return null;
    const j = await resp.json();
    const alts = (j.alternatives || [])
      .map((a: any) => a.text)
      .filter(Boolean);
    const scored = scoreHeard(target, alts);
    return scored ? { ...scored, raw: j } : null;
  } catch (e) {
    return null;
  }
}

function editDistance(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = Array(b.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

// 跟读简单识别打分（2026-11-06 Roger 拍板加入）：识别文本与目标词比对——3 星读对、2 星差一点、1 星录到了但没读准；无可用识别结果返回 null（不打分、不编分）
function scoreHeard(
  target: string,
  alternatives: string[]
): { stars: number; heard: string } | null {
  let best: { stars: number; heard: string } | null = null;
  for (const alt of alternatives) {
    const t = alt.toLowerCase().replace(/[^a-z'\s]/g, "").trim();
    if (!t) continue;
    let stars = 1;
    if (t.split(/\s+/).includes(target)) stars = 3;
    else if (editDistance(t, target) <= 1) stars = 2;
    if (!best || stars > best.stars) best = { stars, heard: t };
  }
  return best;
}

function speakLetter(
  letter: string,
  mark?: (pid: string) => void,
  longVowel = false
) {
  if (BLEND_CHUNKS.has(letter)) {
    if (mark) mark(letter);
    try {
      const audio = new Audio(`/assets/phonics/blends/${letter}-v2.mp3`);
      audio.play().catch(() => {});
    } catch (e) {}
    return;
  }
  const pid =
    (longVowel && LONG_VOWEL_PHONEME_ID[letter]) || PHONEME_ID[letter];
  if (!pid) return;
  if (mark) mark(pid);
  playPhonemeSound(pid).catch(() => {});
}

function hitSlot(
  refs: (HTMLDivElement | null)[],
  x: number,
  y: number
): number {
  let hit = -1;
  refs.forEach((el, i) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) hit = i;
  });
  return hit;
}

interface DragBind {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
  onPointerCancel: () => void;
  style?: React.CSSProperties;
}

function useDrag(
  onTap: (tileKey: string, letter: string) => void,
  onDropAt: (tileKey: string, letter: string, x: number, y: number) => void
) {
  const ref = useRef<{
    tileKey: string;
    letter: string;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [drag, setDrag] = useState<{
    tileKey: string;
    dx: number;
    dy: number;
  } | null>(null);

  const callbacksRef = useRef({ onTap, onDropAt });
  callbacksRef.current = { onTap, onDropAt };

  const listenersRef = useRef<{
    move: (e: PointerEvent) => void;
    up: (e: PointerEvent) => void;
    cancel: (e: PointerEvent) => void;
  } | null>(null);

  const removeWindowListeners = () => {
    const ls = listenersRef.current;
    if (!ls || typeof window === "undefined") return;
    window.removeEventListener("pointermove", ls.move);
    window.removeEventListener("pointerup", ls.up);
    window.removeEventListener("pointercancel", ls.cancel);
    listenersRef.current = null;
  };

  useEffect(() => {
    return () => {
      removeWindowListeners();
      ref.current = null;
    };
  }, []);

  const noop = () => {};

  const bind = (tileKey: string, letter: string, locked: boolean): DragBind => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (locked) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch (err) {}
      removeWindowListeners();
      ref.current = {
        tileKey,
        letter,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      setDrag({ tileKey, dx: 0, dy: 0 });

      if (typeof window !== "undefined") {
        const handleMove = (ev: PointerEvent) => {
          const d = ref.current;
          if (!d || d.tileKey !== tileKey) return;
          const dx = ev.clientX - d.startX;
          const dy = ev.clientY - d.startY;
          if (Math.abs(dx) + Math.abs(dy) > 8) d.moved = true;
          setDrag({ tileKey: d.tileKey, dx, dy });
        };
        const handleUp = (ev: PointerEvent) => {
          const d = ref.current;
          removeWindowListeners();
          if (!d || d.tileKey !== tileKey) return;
          ref.current = null;
          setDrag(null);
          if (!d.moved) callbacksRef.current.onTap(d.tileKey, d.letter);
          else
            callbacksRef.current.onDropAt(
              d.tileKey,
              d.letter,
              ev.clientX,
              ev.clientY
            );
        };
        const handleCancel = () => {
          removeWindowListeners();
          if (ref.current && ref.current.tileKey === tileKey) {
            ref.current = null;
            setDrag(null);
          }
        };
        listenersRef.current = {
          move: handleMove,
          up: handleUp,
          cancel: handleCancel,
        };
        window.addEventListener("pointermove", handleMove);
        window.addEventListener("pointerup", handleUp);
        window.addEventListener("pointercancel", handleCancel);
      }
    },
    onPointerMove: noop,
    onPointerUp: noop,
    onPointerCancel: noop,
    style:
      drag && drag.tileKey === tileKey
        ? {
            transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(-3deg) scale(1.05)`,
            zIndex: 50,
            position: "relative",
          }
        : undefined,
  });

  return { bind };
}

const TILE_BASE =
  "w-[76px] h-[76px] rounded-[20px] shadow-[0_8px_18px_rgba(18,59,60,0.18)] flex items-center justify-center text-4xl font-black text-white select-none touch-none cursor-grab active:cursor-grabbing";
const CELL_BASE =
  "w-[72px] h-[72px] rounded-[20px] flex items-center justify-center text-4xl font-black select-none";
const NEXT_BTN_CLS =
  "min-h-[48px] font-black text-lg px-9 py-3 rounded-full bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white shadow-[0_8px_20px_rgba(15,123,122,0.3)] active:translate-y-0.5 animate-in fade-in";

const FAMILY_PROGRESS_STORAGE_KEY = "sunnybridge_family_progress_v1";

export type FamilyCardStatus = "unstarted" | "in_progress" | "learned";

interface FamilyLocalProgressItem {
  status: FamilyCardStatus;
  lastStep?: Step;
  repeatStars?: Record<string, number>;
  updatedAt: number;
}

interface FamilyStatusSummary {
  status: FamilyCardStatus;
  avgStars: number | null;
}

function readLocalFamilyProgressMap(): Record<string, FamilyLocalProgressItem> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(getScopedKey(FAMILY_PROGRESS_STORAGE_KEY));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalFamilyProgress(
  famId: string,
  patch: {
    status?: FamilyCardStatus;
    lastStep?: Step;
    repeatStars?: Record<string, number>;
  }
): void {
  if (typeof window === "undefined" || !famId) return;
  try {
    const map = readLocalFamilyProgressMap();
    const prev = map[famId];
    const mergedStars: Record<string, number> = { ...(prev?.repeatStars || {}) };
    if (patch.repeatStars) {
      for (const [w, s] of Object.entries(patch.repeatStars)) {
        if (typeof s === "number" && s > 0) {
          mergedStars[w] = Math.max(mergedStars[w] || 0, s);
        }
      }
    }
    const nextStatus: FamilyCardStatus =
      prev?.status === "learned" || patch.status === "learned"
        ? "learned"
        : patch.status || prev?.status || "in_progress";

    map[famId] = {
      status: nextStatus,
      lastStep: patch.lastStep || prev?.lastStep,
      repeatStars: Object.keys(mergedStars).length > 0 ? mergedStars : prev?.repeatStars,
      updatedAt: Date.now(),
    };
    localStorage.setItem(getScopedKey(FAMILY_PROGRESS_STORAGE_KEY), JSON.stringify(map));
  } catch {}
}

export interface FamilyGameProps {
  family: FamilyConfig;
  onExit: () => void;
}

export const FamilyGame: React.FC<FamilyGameProps> = ({ family, onExit }) => {
  const RIME = family.rime;
  const RIME_LETTERS = family.rimeLetters;
  const WORDS = family.words;
  const isBlend = family.group === "blends";
  const isLongVowel = family.group === "long-vowel";
  const isRControlled = family.group === "r-controlled";
  const hasSpellingContrast =
    family.id === "er" || family.id === "ir" || family.id === "ur";
  const onsetOf = (word: string) =>
    WORDS.find((w) => w.word === word)?.onset ?? word[0];
  const tailOf = (word: string) =>
    WORDS.find((w) => w.word === word)?.tail ?? "";
  const renderSplitWord = (word: string) => {
    const onset = onsetOf(word);
    if (isBlend) {
      return (
        <>
          <span className="text-[#B81D56]">{onset}</span>
          <span className="text-[#1565C0]">{word.slice(onset.length)}</span>
        </>
      );
    }
    if (isRControlled) {
      const tail = tailOf(word);
      return (
        <>
          <span className="text-[#B81D56]">{onset}</span>
          <span className="text-[#1565C0]">{RIME}</span>
          {tail ? <span className="text-[#0F7B7A]">{tail}</span> : null}
        </>
      );
    }
    return (
      <>
        <span className="text-[#B81D56]">{onset}</span>
        <span className="text-[#1565C0]">{RIME}</span>
      </>
    );
  };
  const LISTEN_ORDER = family.listenOrder;
  const REPEAT_WORDS = family.repeatWords;
  const REVIEW_ROUNDS = family.reviewRounds;
  const [step, setStep] = useState<Step>("rime");
  const [sweepKey, setSweepKey] = useState(0);
  const [shakeKey, setShakeKey] = useState<string | null>(null);
  const [lastPhoneme, setLastPhoneme] = useState<string | null>(null);
  const [lastWordPlayed, setLastWordPlayed] = useState<string | null>(null);

  // 学韵脚（演示教学：点字母听单音，点 am 听合成）
  const [tapped, setTapped] = useState<string[]>([]);
  const [blendPlayed, setBlendPlayed] = useState(false);

  // 换首音
  const [buildIdx, setBuildIdx] = useState(0);
  const [rimePlaced, setRimePlaced] = useState(false);
  const [buildRevealed, setBuildRevealed] = useState(false);
  const [wordsBuilt, setWordsBuilt] = useState<string[]>([]);
  const buildSlotRefs = useRef<(HTMLDivElement | null)[]>([]);

  // 听辨
  const [listenIdx, setListenIdx] = useState(0);
  const [listenHits, setListenHits] = useState(0);
  const [listenMisses, setListenMisses] = useState(0);
  const [foundWords, setFoundWords] = useState<string[]>([]);
  // 听辨出现顺序随机（2026-11-06 Roger 拍板）：目标词顺序每次进入本族洗一次，图卡位置每轮重洗
  const [listenOrder, setListenOrder] = useState<string[]>(() => shuffled(LISTEN_ORDER));
  const [cardOrder, setCardOrder] = useState<string[]>(() =>
    shuffled(WORDS.map((w) => w.word))
  );

  // 跟读
  const [recState, setRecState] = useState<Record<string, string>>({});
  const [recUrls, setRecUrls] = useState<Record<string, string>>({});
  const [repeatDone, setRepeatDone] = useState<string[]>([]);
  const [micError, setMicError] = useState(false);
  const [repeatScores, setRepeatScores] = useState<
    Record<string, { stars: number; heard: string }>
  >({});
  const [repeatAttempts, setRepeatAttempts] = useState<Record<string, number>>({});
  const [scoringWord, setScoringWord] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // 复习
  const [reviewIdx, setReviewIdx] = useState(0);
  const [reviewPlaced, setReviewPlaced] = useState(false);
  const [reviewOnsetPlaced, setReviewOnsetPlaced] = useState<string[]>([]);
  const [spellingPhase, setSpellingPhase] = useState(false);
  const [spellingPlaced, setSpellingPlaced] = useState(false);
  const [reviewMisses, setReviewMisses] = useState(0);
  const reviewSlotRefs = useRef<(HTMLDivElement | null)[]>([]);

  const doShake = (key: string) => {
    setShakeKey(key);
    window.setTimeout(() => setShakeKey(null), 350);
  };

  // 听辨每轮自动播一次目标词
  useEffect(() => {
    if (step !== "listen") return;
    if (listenIdx >= listenOrder.length) return;
    const t = window.setTimeout(
      () => playWord(listenOrder[listenIdx], setLastWordPlayed),
      500
    );
    return () => window.clearTimeout(t);
  }, [step, listenIdx]);

  // 仅在用户实际推进步骤/产生跟读星级时写入真实进度，绝不预填充假数据
  useEffect(() => {
    const starsOnly: Record<string, number> = {};
    for (const [w, val] of Object.entries(repeatScores)) {
      if (val && typeof val.stars === "number" && val.stars > 0) {
        starsOnly[w] = val.stars;
      }
    }
    const hasRepeatScores = Object.keys(starsOnly).length > 0;
    if (step === "done") {
      saveLocalFamilyProgress(family.id, {
        status: "learned",
        lastStep: "done",
        repeatStars: starsOnly,
      });
    } else if (step !== "rime" || hasRepeatScores) {
      saveLocalFamilyProgress(family.id, {
        status: "in_progress",
        lastStep: step,
        repeatStars: starsOnly,
      });
    }
  }, [family.id, step, repeatScores]);

  // 验收探针
  useEffect(() => {
    (window as any).__familySampleProbe = {
      family: family.id,
      step,
      rimeBuilt: blendPlayed,
      rimeMisses: 0,
      tapped,
      wordsBuilt,
      listenTarget: step === "listen" ? listenOrder[listenIdx] : null,
      listenHits,
      listenMisses,
      repeatDone,
      repeatScores,
      repeatAttempts,
      reviewMisses,
      lastPhoneme,
      lastWordPlayed,
    };
  }, [
    step,
    blendPlayed,
    tapped,
    wordsBuilt,
    listenIdx,
    listenHits,
    listenMisses,
    repeatDone,
    repeatScores,
    repeatAttempts,
    reviewMisses,
    lastPhoneme,
    lastWordPlayed,
  ]);

  const tapTeachLetter = (letter: string) => {
    speakLetter(letter, setLastPhoneme, isLongVowel);
    setTapped((prev) => (prev.includes(letter) ? prev : [...prev, letter]));
  };

  const tapBlend = () => {
    setSweepKey((k) => k + 1);
    window.setTimeout(() => {
      playRime(RIME, setLastWordPlayed, isBlend);
      setBlendPlayed(true);
    }, 450);
  };

  const placeBuildRime = () => {
    const cur = WORDS[buildIdx];
    if (rimePlaced) return;
    setRimePlaced(true);
    setSweepKey((k) => k + 1);
    window.setTimeout(() => {
      playWord(cur.word, setLastWordPlayed);
      setBuildRevealed(true);
      setWordsBuilt((prev) =>
        prev.includes(cur.word) ? prev : [...prev, cur.word]
      );
    }, 500);
  };

  const placeReviewTile = (letter: string) => {
    const round = REVIEW_ROUNDS[reviewIdx];
    if (isBlend) {
      const expected = [round.onset[0], round.onset[1]];
      const nextIdx = reviewOnsetPlaced.length;
      if (
        !reviewPlaced &&
        nextIdx < expected.length &&
        letter === expected[nextIdx]
      ) {
        const nextPlaced = [...reviewOnsetPlaced, letter];
        setReviewOnsetPlaced(nextPlaced);
        if (nextPlaced.length >= expected.length) {
          setReviewPlaced(true);
          playWord(round.word, setLastWordPlayed);
        } else {
          speakLetter(letter, setLastPhoneme);
        }
        return;
      }
      setReviewMisses((m) => m + 1);
      doShake(`rev-${reviewIdx}-${letter}`);
      return;
    }
    if (!reviewPlaced && letter === round.onset) {
      setReviewPlaced(true);
      // 声音规则与拼词步对齐：拖起/点选只发首音、落位只发整词音
      playWord(round.word, setLastWordPlayed);
      return;
    }
    setReviewMisses((m) => m + 1);
    doShake(`rev-${reviewIdx}-${letter}`);
  };

  const buildDrag = useDrag(
    (_key, _letter) => {
      playRime(RIME, setLastWordPlayed, isBlend);
    },
    (_key, _letter, x, y) => {
      const hit = hitSlot(buildSlotRefs.current, x, y);
      if (hit === 0 && !rimePlaced) {
        placeBuildRime();
        return;
      }
      doShake("build-rime");
    }
  );

  const reviewDrag = useDrag(
    (_key, letter) => {
      speakLetter(letter, setLastPhoneme);
    },
    (_key, letter, x, y) => {
      const hit = hitSlot(reviewSlotRefs.current, x, y);
      if (hit >= 0) {
        placeReviewTile(letter);
        return;
      }
      setReviewMisses((m) => m + 1);
      doShake(`rev-${reviewIdx}-${letter}`);
    }
  );

  const handleListenPick = (word: string) => {
    const target = listenOrder[listenIdx];
    if (foundWords.includes(word)) return;
    if (word === target) {
      setFoundWords((prev) => [...prev, word]);
      setListenHits((h) => h + 1);
      window.setTimeout(() => {
        setCardOrder(shuffled(WORDS.map((w) => w.word)));
        setListenIdx((i) => i + 1);
      }, 650);
    } else {
      setListenMisses((m) => m + 1);
      doShake(`listen-${word}`);
    }
  };

  const toggleRecord = async (word: string) => {
    if (recState[word] === "recording") {
      if (recRef.current) recRef.current.stop();
      return;
    }
    const attempt = (repeatAttempts[word] || 0) + 1;
    setRepeatAttempts((prev) => ({ ...prev, [word]: attempt }));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const url = URL.createObjectURL(
          new Blob(chunksRef.current, { type: "audio/webm" })
        );
        setRecUrls((prev) => ({ ...prev, [word]: url }));
        setRecState((prev) => ({ ...prev, [word]: "recorded" }));
        // 录音送后端识别打分（Azure STT）；识别失败/无结果时按原口径完成（只回放、不编分）
        const blob = new Blob(chunksRef.current, {
          type: mr.mimeType || "audio/webm",
        });
        setScoringWord(word);
        recognizeWord(word, blob).then((sc) => {
          setScoringWord((w) => (w === word ? null : w));
          if (sc) {
            // 工单 E · E2-A 口径：词族 STT 结果入档（只记词级尝试，不记音素归属，不产生音素 attempts/errors，不污染 A0 证据星）
            submitPronunciationArchive({
              archiveContext: {
                source: "family",
                contextRef: `${family.id}#${word}`,
              },
              reference: word,
              scores: {
                accuracy: null,
                fluency: null,
                completeness: null,
                prosody: null,
                overall: null,
              },
              words: [
                {
                  word,
                  accuracy: null,
                  error_type: sc.stars === 3 ? "None" : "Mispronunciation",
                  phonemes: [],
                },
              ],
              raw: sc.raw || {},
            }).catch(() => {});

            setRepeatScores((prev) => {
              const old = prev[word];
              return old && old.stars >= sc.stars
                ? prev
                : { ...prev, [word]: sc };
            });
            if (sc.stars >= 2 || attempt >= 2) {
              setRepeatDone((prev) =>
                prev.includes(word) ? prev : [...prev, word]
              );
            }
          } else {
            setRepeatDone((prev) =>
              prev.includes(word) ? prev : [...prev, word]
            );
          }
        });
      };
      recRef.current = mr;
      mr.start();
      setRecState((prev) => ({ ...prev, [word]: "recording" }));
    } catch (e) {
      setMicError(true);
    }
  };

  const playRecording = (word: string) => {
    const url = recUrls[word];
    if (!url) return;
    try {
      new Audio(url).play().catch(() => {});
    } catch (e) {}
  };

  const resetAll = () => {
    setStep("rime");
    setTapped([]);
    setBlendPlayed(false);
    setBuildIdx(0);
    setRimePlaced(false);
    setBuildRevealed(false);
    setWordsBuilt([]);
    setListenIdx(0);
    setListenHits(0);
    setListenMisses(0);
    setFoundWords([]);
    setRecState({});
    setRecUrls({});
    setRepeatDone([]);
    setRepeatScores({});
    setScoringWord(null);
    setRepeatAttempts({});
    setListenOrder(shuffled(LISTEN_ORDER));
    setCardOrder(shuffled(WORDS.map((w) => w.word)));
    setMicError(false);
    setReviewIdx(0);
    setReviewPlaced(false);
    setReviewOnsetPlaced([]);
    setSpellingPhase(false);
    setSpellingPlaced(false);
    setReviewMisses(0);
    setLastPhoneme(null);
    setLastWordPlayed(null);
  };

  const blendBar = (
    <div className="mx-auto mt-5 w-full max-w-[430px]">
      <div className="h-[14px] rounded-full bg-[#EDF3F9] overflow-hidden">
        {sweepKey > 0 && (
          <div
            key={sweepKey}
            className="h-full rounded-full"
            style={{
              background: "linear-gradient(90deg,#F49AC1,#57B6E5)",
              animation: "blendsweep .9s ease forwards",
            }}
          />
        )}
      </div>
    </div>
  );

  const rimeCells = (
    <>
      {RIME_LETTERS.map((letter) => (
        <div key={letter} className={`${CELL_BASE} bg-[#E3F2FD] text-[#1565C0]`}>
          {letter}
        </div>
      ))}
    </>
  );

  const onsetCell = (letter: string | null, placed: boolean) =>
    placed && letter ? (
      <div className={`${CELL_BASE} bg-[#FDE7EF] text-[#B81D56]`}>{letter}</div>
    ) : (
      <div className="w-[72px] h-[72px] rounded-[20px] border-[3px] border-dashed border-[#D6336C]/40 bg-[#FFF5F9]" />
    );

  return (
    <div className="rounded-[20px] bg-[#F3FAF8] p-4 sm:p-6">
      <style>{`@keyframes dragshake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}@keyframes blendsweep{from{width:0}to{width:100%}}`}</style>

      <div className="flex items-center justify-between gap-2 mb-4">
        <span className="text-sm font-black px-3.5 py-2 rounded-full bg-[#E3F2FD] text-[#1565C0]">
          {step === "done"
            ? "本族练习完成！"
            : step === "rime" && isBlend
            ? "第 1 步 · 学声母组合"
            : STEP_LABEL[step]}
        </span>
        <button
          onClick={onExit}
          className="min-h-[44px] text-sm font-black px-4 py-2 rounded-full bg-[#FDE7EF] text-[#B81D56] active:translate-y-0.5 cursor-pointer"
        >
          退出任务
        </button>
      </div>

      {step === "rime" && (
        <div>
          <div className="mt-3 flex flex-col items-center">
            <div className="flex items-center justify-center gap-3">
              {RIME_LETTERS.map((letter, i) => (
                <React.Fragment key={letter}>
                  {i > 0 && (
                    <span className="text-3xl font-black text-[#4E6B69]">+</span>
                  )}
                  <button
                    data-tile={letter}
                    onClick={() => tapTeachLetter(letter)}
                    className="w-[64px] h-[64px] rounded-[20px] shadow-[0_8px_18px_rgba(18,59,60,0.18)] flex items-center justify-center text-4xl font-black text-white select-none active:scale-95 transition-transform cursor-pointer"
                    style={{ background: TEACH_COLORS[letter] || "#0277BD" }}
                  >
                    {letter}
                  </button>
                </React.Fragment>
              ))}
            </div>
            <div className="my-2 text-[26px] leading-none font-light text-[#4E6B69] select-none">
              ↓
            </div>
            <button
              type="button"
              data-blend={RIME}
              onClick={tapBlend}
              aria-label={isBlend ? `合成声母组合 ${RIME}` : `合成韵脚 ${RIME}`}
              className="flex items-center justify-center rounded-[20px] bg-white border border-[#D3E4DE] px-8 py-4 cursor-pointer select-none shadow-[0_8px_20px_rgba(18,59,60,0.10)]"
            >
              <span
                className="text-[65px] leading-none font-black"
                style={{ color: TEACH_COLORS[RIME_LETTERS[0]] || "#C2185B" }}
              >
                {RIME_LETTERS[0]}
              </span>
              <span
                className="text-[65px] leading-none font-black"
                style={{ color: TEACH_COLORS[RIME_LETTERS[1]] || "#0277BD" }}
              >
                {RIME_LETTERS[1]}
              </span>
            </button>
            {isBlend && WORDS[0] && (
              <button
                type="button"
                data-blend-word={WORDS[0].word}
                onClick={() => playWord(WORDS[0].word, setLastWordPlayed)}
                className="mt-4 min-h-[44px] inline-flex items-center gap-2 rounded-full bg-white border border-[#D3E4DE] px-5 py-2 text-lg font-black shadow-xs hover:bg-[#E7F2EF]/50 cursor-pointer"
              >
                <span className="text-[#B81D56]">{WORDS[0].onset}</span>
                <span className="text-[#4E6B69]">+</span>
                <span className="text-[#1565C0]">
                  {WORDS[0].word.slice(WORDS[0].onset.length)}
                </span>
                <span className="text-[#4E6B69]">=</span>
                <span className="text-[#123B3C]">{WORDS[0].word}</span>
              </button>
            )}
            <p className="mt-3 text-center text-xs sm:text-sm font-bold text-[#4E6B69] max-w-[460px]">
              {family.blurb}
            </p>
          </div>
          {blendBar}
          <div className="mt-6 flex justify-center min-h-[52px]">
            {blendPlayed && (
              <button className={NEXT_BTN_CLS} onClick={() => setStep("build")}>
                下一步
              </button>
            )}
          </div>
        </div>
      )}

      {step === "build" && (
        <div>
          <p className="text-center text-sm font-black text-[#4E6B69]">
            拼词 {buildIdx + 1} / {WORDS.length}
          </p>
          {!buildRevealed ? (
            <div>
              <div className="mt-6 flex items-stretch justify-center gap-3">
                {isBlend ? (
                  <>
                    <div
                      data-slot={0}
                      ref={(el) => {
                        buildSlotRefs.current[0] = el;
                      }}
                      className={`w-[152px] h-[72px] rounded-[20px] flex items-center justify-center text-4xl font-black select-none ${
                        rimePlaced
                          ? "bg-[#FDE7EF] text-[#B81D56]"
                          : "border-[3px] border-dashed border-[#C2185B]/40 bg-white text-transparent"
                      }`}
                    >
                      {rimePlaced ? RIME : "·"}
                    </div>
                    {(() => {
                      const cur = WORDS[buildIdx];
                      const wordRime = cur.word.slice(cur.onset.length);
                      return (
                        <button
                          type="button"
                          aria-label={`听韵脚 ${wordRime}`}
                          className="min-w-[96px] px-4 h-[72px] rounded-[20px] flex items-center justify-center text-4xl font-black select-none bg-[#E3F2FD] text-[#1565C0] cursor-pointer"
                          onClick={() => {
                            if (AVAILABLE_RIME_AUDIO.has(wordRime)) {
                              playRime(wordRime, setLastWordPlayed, false);
                            } else {
                              playWord(cur.word, setLastWordPlayed);
                            }
                          }}
                        >
                          {wordRime}
                        </button>
                      );
                    })()}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label={`听首音 ${WORDS[buildIdx].onset}`}
                      className={`${CELL_BASE} bg-[#FDE7EF] text-[#B81D56] cursor-pointer`}
                      onClick={() =>
                        speakLetter(WORDS[buildIdx].onset, setLastPhoneme)
                      }
                    >
                      {WORDS[buildIdx].onset}
                    </button>
                    <div
                      data-slot={0}
                      ref={(el) => {
                        buildSlotRefs.current[0] = el;
                      }}
                      className={`w-[152px] h-[72px] rounded-[20px] flex items-center justify-center text-4xl font-black select-none ${
                        rimePlaced
                          ? "bg-[#E3F2FD] text-[#1565C0]"
                          : "border-[3px] border-dashed border-[#0277BD]/40 bg-white text-transparent"
                      }`}
                    >
                      {rimePlaced ? RIME : "·"}
                    </div>
                    {WORDS[buildIdx].tail && (
                      <button
                        type="button"
                        aria-label={`听尾音 ${WORDS[buildIdx].tail}`}
                        className={`${CELL_BASE} bg-[#DFF5E9] text-[#0A5E5D] cursor-pointer`}
                        onClick={() =>
                          speakLetter(WORDS[buildIdx].tail!, setLastPhoneme)
                        }
                      >
                        {WORDS[buildIdx].tail}
                      </button>
                    )}
                  </>
                )}
              </div>
              {blendBar}
              <div className="mt-8 flex items-center justify-center gap-4 min-h-[84px]">
                {!rimePlaced &&
                  (() => {
                    const key = "build-rime";
                    const b = buildDrag.bind(key, RIME, false);
                    return (
                      <button
                        type="button"
                        key={key}
                        data-tile={RIME}
                        aria-label={
                          isBlend
                            ? `点选或拖拽声母组合 ${RIME} 完成拼词`
                            : `点选或拖拽韵脚 ${RIME} 完成拼词`
                        }
                        className="w-[152px] h-[76px] rounded-[20px] shadow-[0_8px_18px_rgba(18,59,60,0.18)] flex items-center justify-center text-4xl font-black text-white select-none touch-none cursor-grab active:cursor-grabbing"
                        onPointerDown={b.onPointerDown}
                        onPointerMove={b.onPointerMove}
                        onPointerUp={b.onPointerUp}
                        onPointerCancel={b.onPointerCancel}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            playRime(RIME, setLastWordPlayed, isBlend);
                            placeBuildRime();
                          }
                        }}
                        style={{
                          ...b.style,
                          background: isBlend ? "#C2185B" : "#0277BD",
                          animation:
                            shakeKey === key ? "dragshake .3s ease" : undefined,
                        }}
                      >
                        {RIME}
                      </button>
                    );
                  })()}
              </div>
              <div className="mt-6 min-h-[52px]" />
            </div>
          ) : (
            <div className="animate-in fade-in">
              <div className="mx-auto mt-4 w-full max-w-[560px] rounded-[20px] bg-white border border-[#D3E4DE] shadow-[0_8px_20px_rgba(18,59,60,0.08)] p-3">
                <FlashcardVisual
                  word={WORDS[buildIdx].word}
                  group={family.group}
                  heightClass="h-[210px]"
                />
                <p className="mt-1 pb-1 text-center text-4xl font-black">
                  {renderSplitWord(WORDS[buildIdx].word)}
                </p>
              </div>
              <div className="mt-6 flex justify-center min-h-[52px]">
                {buildIdx < WORDS.length - 1 ? (
                  <button
                    className={NEXT_BTN_CLS}
                    onClick={() => {
                      setBuildIdx(buildIdx + 1);
                      setRimePlaced(false);
                      setBuildRevealed(false);
                    }}
                  >
                    下一个词
                  </button>
                ) : (
                  <button className={NEXT_BTN_CLS} onClick={() => setStep("listen")}>
                    下一步
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {step === "listen" && (
        <div>
          <div className="flex justify-center">
            <button
              onClick={() => {
                if (listenIdx < listenOrder.length)
                  playWord(listenOrder[listenIdx], setLastWordPlayed);
              }}
              className="min-h-[44px] font-black px-7 py-3 rounded-full bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] shadow-sm active:translate-y-0.5 cursor-pointer"
            >
              听一听 {Math.min(listenIdx + 1, LISTEN_ORDER.length)} / {LISTEN_ORDER.length}
            </button>
          </div>
          <div className="mx-auto mt-5 grid grid-cols-2 gap-4 max-w-[560px]">
            {cardOrder.map((word) => {
              const found = foundWords.includes(word);
              return (
                <div
                  key={word}
                  data-word={word}
                  onClick={() => handleListenPick(word)}
                  className={`relative rounded-[20px] p-3 cursor-pointer select-none bg-white border transition-shadow ${
                    found
                      ? "border-[#0F7B7A] ring-2 ring-[#0F7B7A]/30 shadow-sm"
                      : "border-[#D3E4DE] shadow-[0_6px_16px_rgba(18,59,60,0.06)]"
                  }`}
                  style={{
                    animation:
                      shakeKey === `listen-${word}`
                        ? "dragshake .3s ease"
                        : undefined,
                  }}
                >
                  <FlashcardVisual
                    word={word}
                    group={family.group}
                    heightClass="h-[130px]"
                  />
                  <p className="h-7 text-center text-xl font-black">
                    {found ? renderSplitWord(word) : ""}
                  </p>
                  {found && (
                    <span className="absolute top-2 right-2 text-sm font-black px-2 py-0.5 rounded-full bg-[#DFF5E9] text-[#0A5E5D]">
                      ✓
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-6 flex justify-center min-h-[52px]">
            {listenIdx >= LISTEN_ORDER.length && (
              <button className={NEXT_BTN_CLS} onClick={() => setStep("repeat")}>
                下一步
              </button>
            )}
          </div>
        </div>
      )}

      {step === "repeat" && (
        <div>
          <div className="mx-auto grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-[560px]">
            {REPEAT_WORDS.map((word) => {
              const state = recState[word] || "idle";
              const isDone = repeatDone.includes(word);
              return (
                <div
                  key={word}
                  className="rounded-[20px] bg-white border border-[#D3E4DE] shadow-[0_8px_20px_rgba(18,59,60,0.08)] p-3 flex flex-col items-center"
                >
                  <FlashcardVisual
                    word={word}
                    group={family.group}
                    heightClass="h-[120px]"
                  />
                  <p className="mt-1 text-2xl font-black">
                    {renderSplitWord(word)}
                  </p>
                  <div className="mt-2 flex flex-wrap justify-center gap-2">
                    <button
                      onClick={() => playWord(word, setLastWordPlayed)}
                      className="min-h-[44px] text-sm font-black px-4 py-2 rounded-full bg-[#E3F2FD] text-[#1565C0] active:translate-y-0.5 cursor-pointer"
                    >
                      听原声
                    </button>
                    <button
                      data-record={word}
                      onClick={() => toggleRecord(word)}
                      className={`min-h-[44px] text-sm font-black px-4 py-2 rounded-full text-white active:translate-y-0.5 cursor-pointer ${
                        state === "recording" ? "bg-[#C62828]" : "bg-[#C2185B]"
                      }`}
                    >
                      {state === "recording"
                        ? "停止录音"
                        : isDone
                        ? "再录一次"
                        : "按此录音"}
                    </button>
                    {recUrls[word] && (
                      <button
                        onClick={() => playRecording(word)}
                        className="min-h-[44px] text-sm font-black px-4 py-2 rounded-full bg-[#DFF5E9] text-[#0A5E5D] active:translate-y-0.5 cursor-pointer"
                      >
                        播放我的录音
                      </button>
                    )}
                  </div>
                  {isDone && (
                    <span className="mt-2 text-xs font-black px-2.5 py-1 rounded-full bg-[#DFF5E9] text-[#0A5E5D]">
                      ✓ 已跟读
                    </span>
                  )}
                  {scoringWord === word && (
                    <span className="mt-2 text-xs font-black text-[#4E6B69]">
                      识别中…
                    </span>
                  )}
                  {repeatScores[word] && (
                    <div className="mt-2 flex flex-col items-center gap-0.5">
                      <span className="text-base tracking-[2px]">
                        {"⭐".repeat(repeatScores[word].stars)}
                        <span className="opacity-25">
                          {"⭐".repeat(3 - repeatScores[word].stars)}
                        </span>
                      </span>
                      <span className="text-xs font-black text-[#96690A]">
                        {repeatScores[word].stars >= 3
                          ? "读对了。"
                          : repeatScores[word].stars === 2
                          ? "很接近，再试一次。"
                          : "已录音，听一遍原声后再试一次。"}
                      </span>
                      <span className="text-[11px] font-bold text-[#4E6B69]">
                        我听到的是：{repeatScores[word].heard}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-center text-xs font-bold text-[#4E6B69]">
            基础跟读识别（精准逐音诊断请前往「发音纠错」）
          </p>
          {micError && (
            <div className="mt-2 flex justify-center">
              <button
                onClick={() => setRepeatDone([...REPEAT_WORDS])}
                className="min-h-[44px] text-sm font-black px-4 py-2 rounded-full bg-white border border-[#D3E4DE] text-[#123B3C] shadow-xs active:translate-y-0.5 cursor-pointer"
              >
                没有麦克风，先跳过跟读
              </button>
            </div>
          )}
          <div className="mt-5 flex justify-center min-h-[52px]">
            {repeatDone.length >= REPEAT_WORDS.length && (
              <button className={NEXT_BTN_CLS} onClick={() => setStep("review")}>
                下一步
              </button>
            )}
          </div>
        </div>
      )}

      {step === "review" && (
        <div>
          {hasSpellingContrast && spellingPhase ? (
            (() => {
              const targetObj = WORDS[1] || WORDS[0];
              const spellingOptions = ["er", "ir", "ur"] as const;
              return (
                <div data-spelling-contrast={family.id}>
                  <p className="text-center text-sm font-black text-[#4E6B69] mb-3">
                    同音拼写对比（/ɜːr/）：看图选出正确拼写（不靠听音）
                  </p>
                  <div className="mx-auto w-full max-w-[430px] h-[180px] rounded-[20px] p-3 bg-white border border-[#D3E4DE] shadow-[0_8px_20px_rgba(18,59,60,0.08)] overflow-hidden">
                    <FlashcardVisual
                      word={targetObj.word}
                      group={family.group}
                      heightClass="h-full"
                    />
                  </div>
                  <div className="mt-5 flex items-stretch justify-center gap-3">
                    <div className={`${CELL_BASE} bg-[#FDE7EF] text-[#B81D56]`}>
                      {targetObj.onset}
                    </div>
                    <div
                      data-slot="spelling"
                      className={`w-[120px] h-[72px] rounded-[20px] flex items-center justify-center text-4xl font-black select-none ${
                        spellingPlaced
                          ? "bg-[#E3F2FD] text-[#1565C0]"
                          : "border-[3px] border-dashed border-[#0277BD]/40 bg-white text-transparent"
                      }`}
                    >
                      {spellingPlaced ? RIME : "·"}
                    </div>
                    {targetObj.tail && (
                      <div className={`${CELL_BASE} bg-[#DFF5E9] text-[#0A5E5D]`}>
                        {targetObj.tail}
                      </div>
                    )}
                  </div>
                  <div className="mt-8 flex items-center justify-center gap-4 min-h-[84px]">
                    {!spellingPlaced &&
                      spellingOptions.map((opt) => (
                        <button
                          type="button"
                          key={opt}
                          data-spelling-tile={opt}
                          aria-label={`选择拼写块 ${opt}`}
                          onClick={() => {
                            if (opt === RIME) {
                              setSpellingPlaced(true);
                              playWord(targetObj.word, setLastWordPlayed);
                            } else {
                              setReviewMisses((m) => m + 1);
                              doShake(`spell-${opt}`);
                            }
                          }}
                          className="w-[88px] h-[76px] rounded-[20px] shadow-[0_8px_18px_rgba(18,59,60,0.18)] flex items-center justify-center text-3xl font-black text-white select-none cursor-pointer bg-[#0277BD] hover:bg-[#01579B] active:scale-95 transition-transform"
                          style={{
                            animation:
                              shakeKey === `spell-${opt}`
                                ? "dragshake .3s ease"
                                : undefined,
                          }}
                        >
                          {opt}
                        </button>
                      ))}
                  </div>
                  <div className="mt-6 flex justify-center min-h-[52px]">
                    {spellingPlaced && (
                      <button
                        className={NEXT_BTN_CLS}
                        onClick={() => setStep("done")}
                      >
                        完成
                      </button>
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            (() => {
              const round = REVIEW_ROUNDS[reviewIdx];
              const roundTail = tailOf(round.word);
              const blendRimeTail = isBlend
                ? round.word.slice(round.onset.length)
                : "";
              const remainingTiles = isBlend
                ? round.tiles.filter((t) => !reviewOnsetPlaced.includes(t))
                : round.tiles;
              return (
                <div>
                  <div className="mx-auto w-full max-w-[430px] h-[180px] rounded-[20px] p-3 bg-white border border-[#D3E4DE] shadow-[0_8px_20px_rgba(18,59,60,0.08)] overflow-hidden">
                    <FlashcardVisual
                      word={round.word}
                      group={family.group}
                      heightClass="h-full"
                    />
                  </div>
                  <div className="mt-5 flex items-stretch justify-center gap-3">
                    {isBlend ? (
                      <>
                        <div
                          data-slot={0}
                          ref={(el) => {
                            reviewSlotRefs.current[0] = el;
                          }}
                          className="rounded-[20px]"
                        >
                          {onsetCell(
                            reviewOnsetPlaced[0] || null,
                            reviewOnsetPlaced.length >= 1
                          )}
                        </div>
                        <div
                          data-slot={1}
                          ref={(el) => {
                            reviewSlotRefs.current[1] = el;
                          }}
                          className="rounded-[20px]"
                        >
                          {onsetCell(
                            reviewOnsetPlaced[1] || null,
                            reviewOnsetPlaced.length >= 2
                          )}
                        </div>
                        <div className="min-w-[96px] px-4 h-[72px] rounded-[20px] flex items-center justify-center text-4xl font-black select-none bg-[#E3F2FD] text-[#1565C0]">
                          {blendRimeTail}
                        </div>
                      </>
                    ) : (
                      <>
                        <div
                          data-slot={0}
                          ref={(el) => {
                            reviewSlotRefs.current[0] = el;
                          }}
                          className="rounded-[20px]"
                        >
                          {onsetCell(round.onset, reviewPlaced)}
                        </div>
                        {rimeCells}
                        {roundTail && (
                          <div
                            className={`${CELL_BASE} bg-[#DFF5E9] text-[#0A5E5D]`}
                          >
                            {roundTail}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  <div className="mt-8 flex items-center justify-center gap-4 min-h-[84px]">
                    {!reviewPlaced &&
                      remainingTiles.map((letter) => {
                        const key = `rev-${reviewIdx}-${letter}`;
                        const b = reviewDrag.bind(key, letter, false);
                        return (
                          <button
                            type="button"
                            key={key}
                            data-tile={letter}
                            aria-label={`选择首字母 ${letter}`}
                            className={TILE_BASE}
                            onPointerDown={b.onPointerDown}
                            onPointerMove={b.onPointerMove}
                            onPointerUp={b.onPointerUp}
                            onPointerCancel={b.onPointerCancel}
                            onClick={(e) => {
                              if (e.detail === 0) {
                                speakLetter(letter, setLastPhoneme);
                                placeReviewTile(letter);
                              }
                            }}
                            style={{
                              ...b.style,
                              background: ONSET_COLORS[letter] || "#0277BD",
                              animation:
                                shakeKey === key
                                  ? "dragshake .3s ease"
                                  : undefined,
                            }}
                          >
                            {letter}
                          </button>
                        );
                      })}
                  </div>
                  <div className="mt-6 flex justify-center min-h-[52px]">
                    {reviewPlaced &&
                      (reviewIdx < REVIEW_ROUNDS.length - 1 ? (
                        <button
                          className={NEXT_BTN_CLS}
                          onClick={() => {
                            setReviewIdx(reviewIdx + 1);
                            setReviewPlaced(false);
                            setReviewOnsetPlaced([]);
                          }}
                        >
                          下一个
                        </button>
                      ) : hasSpellingContrast ? (
                        <button
                          className={NEXT_BTN_CLS}
                          onClick={() => setSpellingPhase(true)}
                        >
                          下一步 · 拼写对比
                        </button>
                      ) : (
                        <button
                          className={NEXT_BTN_CLS}
                          onClick={() => setStep("done")}
                        >
                          完成
                        </button>
                      ))}
                  </div>
                  {family.sentences && family.sentences.length > 0 && (
                    <div
                      data-family-sentences={family.id}
                      className="mt-6 pt-5 border-t border-[#D3E4DE] max-w-[560px] mx-auto"
                    >
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="text-sm font-black text-[#123B3C]">
                          拼读短句
                        </span>
                        <span className="text-xs font-bold text-[#4E6B69]">
                          仅含已学音素 · 点击听整句
                        </span>
                      </div>
                      <div className="flex flex-col gap-2.5">
                        {family.sentences.map((sentence) => (
                          <button
                            key={sentence}
                            type="button"
                            data-sentence-item={sentence}
                            onClick={() => playWord(sentence, setLastWordPlayed)}
                            className="min-h-[44px] w-full flex items-center justify-between gap-3 rounded-[14px] bg-white border border-[#D3E4DE] px-4 py-2.5 text-left hover:bg-[#E7F2EF]/50 active:translate-y-0.5 transition-colors cursor-pointer"
                          >
                            <span className="text-base sm:text-lg font-bold text-[#123B3C]">
                              {sentence}
                            </span>
                            <span className="shrink-0 text-xs font-black px-2.5 py-1 rounded-full bg-[#E3F2FD] text-[#1565C0]">
                              听一听
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}

      {step === "done" && (
        <div>
          <div className="flex flex-col gap-2.5 max-w-[560px] mx-auto">
            {[
              {
                label: isBlend ? `学声母组合 ${RIME}-` : `学韵脚 ${RIME}`,
                badge: "已学会",
              },
              {
                label: "换首音拼词",
                badge: `${wordsBuilt.length} / ${WORDS.length} 词`,
              },
              {
                label: "听辨点图",
                badge: listenMisses === 0 ? "全对" : `错 ${listenMisses} 次`,
              },
              {
                label: "跟读",
                badge: `${repeatDone.length} / ${REPEAT_WORDS.length} 词`,
              },
              {
                label: "复习填字",
                badge: reviewMisses === 0 ? "全对" : `错 ${reviewMisses} 次`,
              },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between rounded-[14px] bg-white border border-[#D3E4DE] px-4 py-3"
              >
                <span className="font-black text-[#123B3C]">{row.label}</span>
                <span className="text-sm font-black px-3 py-1 rounded-full bg-[#DFF5E9] text-[#0A5E5D]">
                  {row.badge}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex justify-center gap-3">
            <button
              onClick={resetAll}
              className="min-h-[44px] font-bold px-6 py-2.5 rounded-[12px] bg-[#F2A93B] text-[#123B3C] shadow-none hover:bg-[#D69128] cursor-pointer"
            >
              再来一遍
            </button>
            <button
              onClick={onExit}
              className="min-h-[44px] font-bold px-6 py-2.5 rounded-[12px] bg-white text-[#123B3C] border border-[#D3E4DE] shadow-none hover:bg-[#E7F2EF] cursor-pointer"
            >
              返回
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const FamilySampleSection: React.FC = () => {
  const [openId, setOpenId] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const phonemeFilter = (searchParams.get("phoneme") || "").trim();
  const zoneFilter = (searchParams.get("zone") || "").trim();
  const visibleFamilies = useMemo(() => {
    if (!phonemeFilter) return FAMILIES;
    const norm = (v: string) => v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
    const key = norm(phonemeFilter.split("/")[0]);
    if (!key) return FAMILIES;
    const zoneGroup: Record<string, string> = { short_vowels: "short-vowel", long_vowels: "long-vowel", r_controlled: "r-controlled" };
    const grp = zoneGroup[zoneFilter];
    const hit = FAMILIES.filter((f) => (!grp || f.group === grp) && (norm(f.rime).includes(key) || f.words.some((w) => norm(w.onset) === key)));
    return hit.length ? hit : FAMILIES;
  }, [phonemeFilter, zoneFilter]);
  const openFamily = FAMILIES.find((f) => f.id === openId) || null;
  const sectionRef = useRef<HTMLElement | null>(null);

  const [localProgressMap, setLocalProgressMap] = useState<Record<string, FamilyLocalProgressItem>>(() =>
    readLocalFamilyProgressMap()
  );
  const [backendFamilyStars, setBackendFamilyStars] = useState<Record<string, Record<string, number>>>({});
  const [backendFamilyWords, setBackendFamilyWords] = useState<Record<string, string[]>>({});

  // 每次返回词族卡片列表时刷新真实本地进度（无数据时保持空对象，绝不编造）
  useEffect(() => {
    if (!openFamily) {
      setLocalProgressMap(readLocalFamilyProgressMap());
    }
  }, [openFamily]);

  // 拉取已有的词族跟读档案（source = "family" | "word-family"），无数据或离线时静默维持空态
  useEffect(() => {
    let mounted = true;
    try {
      const uid = getPhonemeUserId();
      const apiBase = getApiBase();
      const headers = getPhonemeAuthHeaders(uid);
      fetch(
        `${apiBase}/api/v1/pronunciation/assessments?user_id=${encodeURIComponent(uid)}&limit=100`,
        { headers: { Accept: "application/json", ...headers } }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!mounted || !data?.assessments || !Array.isArray(data.assessments)) return;
          const starsByFam: Record<string, Record<string, number>> = {};
          const wordsByFam: Record<string, Set<string>> = {};

          for (const item of data.assessments) {
            if (item?.source !== "family" && item?.source !== "word-family") continue;
            const ctx = String(item.context_ref || "");
            const [rawFamId, rawWord] = ctx.split("#");
            const famId = (rawFamId || "").trim().toLowerCase();
            if (!famId) continue;

            const wordText = (
              rawWord ||
              item.words?.[0]?.word ||
              item.ref_text ||
              ""
            )
              .trim()
              .toLowerCase();
            if (!wordsByFam[famId]) wordsByFam[famId] = new Set();
            if (wordText) wordsByFam[famId].add(wordText);

            const w = item.words?.[0];
            let stars: number | null = null;
            if (typeof w?.accuracy === "number") {
              stars = w.accuracy >= 80 ? 3 : w.accuracy >= 50 ? 2 : 1;
            } else if (typeof item.scores?.overall === "number") {
              stars = item.scores.overall >= 80 ? 3 : item.scores.overall >= 50 ? 2 : 1;
            } else if (w?.error_type === "None") {
              stars = 3;
            } else if (w?.error_type === "Mispronunciation") {
              stars = 2;
            }

            if (stars !== null && wordText) {
              if (!starsByFam[famId]) starsByFam[famId] = {};
              starsByFam[famId][wordText] = Math.max(starsByFam[famId][wordText] || 0, stars);
            }
          }

          const wordsOut: Record<string, string[]> = {};
          for (const [k, s] of Object.entries(wordsByFam)) {
            wordsOut[k] = Array.from(s);
          }
          setBackendFamilyStars(starsByFam);
          setBackendFamilyWords(wordsOut);
        })
        .catch(() => {});
    } catch {}
    return () => {
      mounted = false;
    };
  }, [openFamily]);

  const familyEvents = useMemo(() => {
    try {
      return getEvents({ skill: "family" });
    } catch {
      return [];
    }
  }, [openFamily]);

  const familyStatusMap = useMemo(() => {
    const out: Record<string, FamilyStatusSummary> = {};
    for (const fam of FAMILIES) {
      const local = localProgressMap[fam.id];
      const backWords = new Set(backendFamilyWords[fam.id] || []);
      const mergedStars: Record<string, number> = {
        ...(backendFamilyStars[fam.id] || {}),
        ...(local?.repeatStars || {}),
      };
      const starValues = Object.values(mergedStars).filter((n) => typeof n === "number" && n > 0);
      const avgStars =
        starValues.length > 0
          ? Math.round((starValues.reduce((a, b) => a + b, 0) / starValues.length) * 10) / 10
          : null;

      const allRepeatArchived =
        fam.repeatWords.length > 0 &&
        fam.repeatWords.every((rw) => backWords.has(rw.toLowerCase()));

      const hasEvent = familyEvents.some(
        (e) =>
          e.levelId === fam.id ||
          (e.word && fam.words.some((w) => w.word === e.word?.toLowerCase()))
      );

      let status: FamilyCardStatus = "unstarted";
      if (local?.status === "learned" || allRepeatArchived) {
        status = "learned";
      } else if (
        local?.status === "in_progress" ||
        backWords.size > 0 ||
        starValues.length > 0 ||
        hasEvent
      ) {
        status = "in_progress";
      }

      out[fam.id] = { status, avgStars };
    }
    return out;
  }, [localProgressMap, backendFamilyStars, backendFamilyWords, familyEvents]);

  const learnedCount = useMemo(
    () => FAMILIES.filter((f) => familyStatusMap[f.id]?.status === "learned").length,
    [familyStatusMap]
  );
  const inProgressCount = useMemo(
    () => FAMILIES.filter((f) => familyStatusMap[f.id]?.status === "in_progress").length,
    [familyStatusMap]
  );

  // 韵脚字母入场出现动画（Motion Prompt #001 Pop-in + #130 Wave text）
  useEffect(() => {
    if (openFamily || !sectionRef.current) return;
    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const letters = sectionRef.current.querySelectorAll<HTMLElement>("[data-family-letter]");
    if (letters.length > 0) {
      if (isReduced) {
        gsap.fromTo(letters, { opacity: 0.7 }, { opacity: 1, duration: 0.2, stagger: 0.005, ease: "none" });
      } else {
        gsap.fromTo(
          letters,
          { opacity: 0.35, y: 6, scale: 0.94 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.22,
            stagger: 0.006,
            ease: "power2.out",
          }
        );
      }
    }
  }, [openFamily]);

  // 整卡点按抬升/翻转反馈（Motion Prompt #081 Hover lift + #021 Flip + #153 3D tilt）
  const handleCardClick = (e: React.MouseEvent<HTMLElement>, famId: string) => {
    const card = e.currentTarget;
    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced) {
      gsap.fromTo(card, { opacity: 0.6 }, { opacity: 1, duration: 0.15, onComplete: () => setOpenId(famId) });
      return;
    }

    gsap.timeline({
      onComplete: () => {
        gsap.set(card, { clearProps: "all" });
        setOpenId(famId);
      },
    })
      .to(card, {
        scale: 1.05,
        y: -8,
        rotateY: 8,
        rotateX: -3,
        boxShadow: "0 12px 24px rgba(245,130,11,0.2)",
        duration: 0.16,
        ease: "power2.out",
      })
      .to(card, {
        scale: 1,
        y: -2,
        rotateY: 0,
        rotateX: 0,
        duration: 0.12,
        ease: "power1.inOut",
      });
  };

  return (
    <section ref={sectionRef} className="relative z-10 my-6 rounded-[20px] bg-white p-4 sm:p-5 border border-sand-border shadow-none">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xl sm:text-2xl font-black text-[#123B3C]">
            词族练习 · {visibleFamilies.length} 族
          </h2>
          <span
            data-testid="families-progress-summary"
            className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE] font-mono tabular-nums"
          >
            已完成 {learnedCount}/{FAMILIES.length}
            {inProgressCount > 0 ? ` · 进行中 ${inProgressCount}` : ""}
          </span>
        </div>

        {/* 统一状态图例（所有边框/状态徽标皆有清晰图例对应，无无图例标记） */}
        <div
          data-testid="families-status-legend"
          className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#4E6B69]"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#0F7B7A]" aria-hidden="true" />
            <span>已完成</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#F2A93B]" aria-hidden="true" />
            <span>进行中</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#D3E4DE]" aria-hidden="true" />
            <span>未开始</span>
          </span>
        </div>
      </div>
      {phonemeFilter && !openFamily && (<div data-testid="families-phoneme-filter" className="mb-4 flex items-center gap-3 text-sm font-bold text-[#0A5E5D]"><span>含 {phonemeFilter} 的词族 · {visibleFamilies.length} 族</span><Link to="/families" className="min-h-[44px] inline-flex items-center underline">看全部</Link></div>)}
      {!openFamily ? (
        <div className="flex flex-col gap-7">
          {[...GROUPS]
            .sort((a, b) => a.order - b.order)
            .map((grp) => {
              if (grp.comingSoon) {
                return (
                  <div
                    key={grp.id}
                    data-family-group={grp.id}
                    data-coming-soon="true"
                    className="rounded-[14px] border border-dashed border-[#D3E4DE] bg-[#F3FAF8]/60 px-4 py-3.5"
                  >
                    <h3 className="text-base sm:text-lg font-black text-[#4E6B69]">
                      {grp.name}
                      {grp.stageLabel ? `（${grp.stageLabel}）` : ""}
                    </h3>
                    <p className="mt-1 text-xs font-medium text-[#4E6B69]">
                      即将上线
                    </p>
                  </div>
                );
              }

              const groupFamilies = visibleFamilies.filter((f) => f.group === grp.id);
              if (!groupFamilies.length) return null;
              const groupLearnedCount = groupFamilies.filter(
                (f) => familyStatusMap[f.id]?.status === "learned"
              ).length;
              const groupInProgressCount = groupFamilies.filter(
                (f) => familyStatusMap[f.id]?.status === "in_progress"
              ).length;

              return (
                <div key={grp.id} data-family-group={grp.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-base sm:text-lg font-black text-[#123B3C]">
                      {grp.name} · {groupFamilies.length} 族
                    </h3>
                    <span
                      data-testid={`group-progress-${grp.id}`}
                      className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE] font-mono tabular-nums"
                    >
                      已完成 {groupLearnedCount}/{groupFamilies.length}
                      {groupInProgressCount > 0
                        ? ` · 进行中 ${groupInProgressCount}`
                        : ""}
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4"
                    style={{ perspective: 1000 }}
                  >
                    {groupFamilies.map((fam) => {
                      const st = familyStatusMap[fam.id] || {
                        status: "unstarted",
                        avgStars: null,
                      };
                      const cardCls =
                        st.status === "learned"
                          ? "border-[#0F7B7A] bg-[#E7F2EF]/35 [@media(hover:hover)]:hover:border-[#0A5E5D]"
                          : st.status === "in_progress"
                          ? "border-[#F2A93B] bg-[#F2A93B]/10 [@media(hover:hover)]:hover:border-[#D69128]"
                          : "border-[#D3E4DE] bg-white [@media(hover:hover)]:hover:bg-[#F3FAF8]";

                      return (
                        <button
                          type="button"
                          key={fam.id}
                          data-family-card={fam.id}
                          data-family-status={st.status}
                          data-enter={fam.id}
                          aria-label={`进入词族 ${
                            fam.group === "blends" ? `${fam.rime}-` : `-${fam.rime}`
                          }（${fam.badge}），${
                            st.status === "learned"
                              ? st.avgStars !== null
                                ? `已完成，平均 ${st.avgStars} 星`
                                : "已完成"
                              : st.status === "in_progress"
                              ? "进行中"
                              : "未开始"
                          }`}
                          onClick={(e) => handleCardClick(e, fam.id)}
                          className={`rounded-[14px] border py-6 sm:py-7 px-3 shadow-none transition-colors cursor-pointer flex flex-col items-center justify-center gap-3 select-none will-change-transform focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-2 ${cardCls}`}
                        >
                          <div className="flex items-baseline justify-center">
                            {fam.group !== "blends" && (
                              <span
                                data-family-letter
                                className="text-2xl sm:text-3xl font-black text-[#4E6B69] leading-none select-none inline-block"
                              >
                                -
                              </span>
                            )}
                            <span
                              data-family-letter
                              className="text-2xl sm:text-3xl font-black text-[#C2185B] leading-none inline-block"
                            >
                              {fam.rime.slice(0, 1)}
                            </span>
                            <span
                              data-family-letter
                              className="text-2xl sm:text-3xl font-black text-[#0277BD] leading-none inline-block"
                            >
                              {fam.rime.slice(1)}
                            </span>
                            {fam.group === "blends" && (
                              <span
                                data-family-letter
                                className="text-2xl sm:text-3xl font-black text-[#4E6B69] leading-none select-none inline-block"
                              >
                                -
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            {st.status === "learned" ? (
                              <>
                                <span className="px-2 py-0.5 rounded-full bg-[#0F7B7A] text-white text-[10px] font-black leading-tight">
                                  已完成
                                </span>
                                {st.avgStars !== null ? (
                                  <span
                                    data-testid={`family-stars-${fam.id}`}
                                    className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-[#96690A] tabular-nums"
                                  >
                                    <StarIcon
                                      className="size-3 fill-[#F2A93B] text-[#96690A]"
                                      aria-hidden="true"
                                    />
                                    <span>{st.avgStars}/3</span>
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold text-[#0A5E5D]">
                                    共 5 步
                                  </span>
                                )}
                              </>
                            ) : st.status === "in_progress" ? (
                              <>
                                <span className="px-2 py-0.5 rounded-full bg-[#F2A93B]/20 text-[#96690A] border border-[#F2A93B]/40 text-[10px] font-black leading-tight">
                                  进行中
                                </span>
                                {st.avgStars !== null && (
                                  <span
                                    data-testid={`family-stars-${fam.id}`}
                                    className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-[#96690A] tabular-nums"
                                  >
                                    <StarIcon
                                      className="size-3 fill-[#F2A93B] text-[#96690A]"
                                      aria-hidden="true"
                                    />
                                    <span>{st.avgStars}/3</span>
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-[#F3FAF8] text-[#4E6B69] border border-[#D3E4DE] text-[10px] font-semibold leading-tight">
                                未开始
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
        </div>
      ) : (
        <FamilyGame
          key={openFamily.id}
          family={openFamily}
          onExit={() => setOpenId(null)}
        />
      )}
    </section>
  );
};
