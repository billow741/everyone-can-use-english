// 阳光桥少儿英语 · 具象发音纠偏与音标教练知识库
// 提供针对中国英语学习者常见发音痛点的逐音素剖析、口型指导以及真人高保真 TTS 示范

import wordIpaData from "../../../assets/tmm-dialogues/word-ipa.json";
import { md5 } from "js-md5";
import { claimVoice, releaseVoice, type VoiceToken } from "./single-voice";

export interface PhonemeGuide {
  name: string;
  tip: string;
  mistake: string;
  mouthShape?: string;
}

export const PHONEME_COACHING_GUIDES: Record<string, PhonemeGuide> = {
  "p": {
    name: "双唇清塞音 (如 pen, apple, cup)",
    tip: "双唇紧闭阻断气流，瞬间喷薄而出，声带完全不振动，手心有强冷气流。",
    mistake: "声带误振动读成浊音 /b/，或爆破无力漏发",
    mouthShape: "双唇紧闭后瞬弹开",
  },
  "b": {
    name: "双唇浊塞音 (如 book, big, baby)",
    tip: "双唇紧闭阻断气流，弹开瞬间声带轻轻振动，不要拖长尾音。",
    mistake: "声带未振动发成清辅音 /p/，或误加尾音'波'",
    mouthShape: "双唇闭合瞬间弹开，声带振动",
  },
  "t": {
    name: "齿龈清塞音 (如 tea, ten, cat)",
    tip: "舌尖紧抵上牙龈，瞬间弹开爆破，清脆短促，声带不振动。",
    mistake: "爆破无力或拖长带出杂音",
    mouthShape: "舌尖抵上齿龈后弹开",
  },
  "d": {
    name: "齿龈浊塞音 (如 dog, duck, door)",
    tip: "舌尖紧贴上齿龈，弹开瞬间声带轻轻振动，清脆利落。",
    mistake: "拖长尾巴读成汉语'得'，或词尾漏发",
    mouthShape: "舌尖贴齿龈弹开，声带振动",
  },
  "k": {
    name: "软腭清塞音 (如 cat, kite, cup)",
    tip: "舌根抬高顶软腭，瞬间爆破送气，喉部声带不振动。",
    mistake: "声带误振发成 /g/，或爆破气流太弱",
    mouthShape: "舌根高抬紧顶软腭",
  },
  "g": {
    name: "软腭浊塞音 (如 go, girl, big)",
    tip: "舌根顶住软腭，弹开同时声带轻轻振动，低沉浑厚。",
    mistake: "误读为汉语轻声'哥'或丢失声带振动",
    mouthShape: "舌根抬贴软腭，声带振动",
  },
  "f": {
    name: "唇齿清擦音 (如 fish, face, foot)",
    tip: "上门牙轻触下嘴唇内侧，吹出平稳摩擦气流，声带安静。",
    mistake: "用双唇吹气误发成 /p/ 或 /h/",
    mouthShape: "上门牙轻触下唇内侧",
  },
  "v": {
    name: "唇齿浊擦音 (如 very, van, love)",
    tip: "上排门牙轻轻触碰下嘴唇内侧边缘，呼气并轻轻振动声带，绝不用双唇发成 /w/！",
    mistake: "常误用双唇读成 /w/",
    mouthShape: "上门牙轻触下唇内侧，声带振动",
  },
  "θ": {
    name: "齿间清擦音 (如 think, three, teeth)",
    tip: "舌尖轻抵上下门牙之间，微露舌尖，轻柔送气，声带不振动。千万别读成了汉字'四' (/s/) 哦！",
    mistake: "最常见错误是用 /s/ 或 /f/ 代替齿间音",
    mouthShape: "上下门牙微张，舌尖轻夹齿缝",
  },
  "ð": {
    name: "齿间浊擦音 (如 this, that, mother)",
    tip: "舌尖轻轻碰到上门牙后面，声带轻轻振动，气流从缝里漏出来。不要读成爆破音 /d/ (得) 或 /z/！",
    mistake: "常误读为 /d/ 或 /z/",
    mouthShape: "舌尖轻轻碰到上门牙后面，声带轻轻振动",
  },
  "s": {
    name: "齿龈清擦音 (如 see, sun, bus)",
    tip: "上下齿微合，舌尖极度贴近上齿龈留细缝，吹出清脆丝丝声，声带不振动。",
    mistake: "气流太弱、发成 /ʃ/ 或带浊音 /z/",
    mouthShape: "上下齿对齐留细隙，嘴角微展",
  },
  "z": {
    name: "齿龈浊擦音 (如 zoo, buzz, prize)",
    tip: "口型舌位与 /s/ 相同，送气同时声带剧烈振动，像小蜜蜂嗡嗡振翅。",
    mistake: "丢失声带振动发成 /s/，或发成汉语拼音 z",
    mouthShape: "上下齿对齐留细隙，声带振动",
  },
  "ʃ": {
    name: "齿龈后擦嘘音 (如 ship, fish, she)",
    tip: "双唇向前噘起呈小圆弧，舌面前部抬起靠近硬腭，轻轻吐气产生连续平稳的摩擦嘘声。",
    mistake: "嘴角过平或气流过于干涩",
    mouthShape: "双唇噘起微圆，舌面抬起",
  },
  "h": {
    name: "声门清擦音 (如 hat, hot, home)",
    tip: "口腔完全放松，喉咙深处平缓呼气，像冬日哈气取暖，声带不振动。",
    mistake: "喉头肌肉过紧导致声音干瘪发涩，或误读成汉语拼音 h",
    mouthShape: "口腔自然张开放松",
  },
  "tʃ": {
    name: "清破擦音 (如 chair, teacher, watch)",
    tip: "舌尖抵住上牙龈后部阻断气流，瞬间爆破并带出摩擦嘘声，动作干脆利落，声带不振动！",
    mistake: "爆破不够干脆或声带多余振动发成 /dʒ/",
    mouthShape: "双唇突出，瞬间破裂出气",
  },
  "dʒ": {
    name: "浊破擦音 (如 jump, job, orange)",
    tip: "舌尖抵上门牙后方，瞬间破裂的同时轻轻振动声带，声音结实浑厚。",
    mistake: "声带未振动发成清破擦音，或读成拼音'知'",
    mouthShape: "双唇微张微圆，声带结实振动",
  },
  "m": {
    name: "双唇鼻辅音 (如 moon, man, mom)",
    tip: "双唇闭合封口，声带振动，气流由鼻腔完全哼出，摸鼻梁有共鸣。",
    mistake: "双唇未闭合或气流走口腔丢失鼻音",
    mouthShape: "双唇紧闭，声带振动鼻共鸣",
  },
  "n": {
    name: "齿龈鼻辅音 (如 nose, nut, sun)",
    tip: "舌尖紧贴上齿龈封住口腔，声带振动走鼻音，词尾贴紧不松开。",
    mistake: "词尾收舌过快漏掉鼻音，或与 /l/ 混淆",
    mouthShape: "舌尖贴齿龈，鼻腔共鸣",
  },
  "ŋ": {
    name: "软腭后鼻音 (如 morning, singing, ring)",
    tip: "舌根部向后向上抬起，紧贴软腭闭合，气流全部从鼻腔发出共鸣！千万别漏掉鼻音读成前鼻音 /n/。",
    mistake: "漏读后鼻音，读成普通前鼻音 /n/",
    mouthShape: "嘴巴微张，舌根完全闭住咽腔走鼻音",
  },
  "l": {
    name: "舌尖中边音 (如 light, exactly, life)",
    tip: "发词首 /l/ 时舌尖紧抵上齿龈；发词尾辅音 /l/ (如 little 结尾) 时保持舌尖贴紧上牙龈，声音从两腮流出，不要收口太快！",
    mistake: "词尾漏读或混淆为 /w/ 或 /r/",
    mouthShape: "舌尖紧紧贴住上牙门后牙龈",
  },
  "r": {
    name: "词首卷舌音 (如 red, room, tree)",
    tip: "舌尖向上微微翘起，注意不要碰到上腭，双唇稍向前突出收圆，声带轻轻振动滑向后面的元音。",
    mistake: "舌尖碰到上腭变成汉语拼音 r，或与 /l/ 混淆",
    mouthShape: "双唇微突收圆，舌尖悬空微翘不碰上腭",
  },
  "w": {
    name: "双唇圆唇半元音 (如 water, we, win)",
    tip: "双唇收成一个小圆孔并向前突出，声带振动，随后肌肉迅速放松滑向后面的元音。",
    mistake: "唇形不够圆或误咬嘴唇变成 /v/",
    mouthShape: "双唇极度收圆突出呈小圆孔",
  },
  "j": {
    name: "硬腭半元音 (如 you, yes, your, year)",
    tip: "就像拼音『衣』开头的 y，舌头抬起来轻轻一滑就过去，不要在前面加『一』的音，声带轻轻振动。",
    mistake: "滑得太慢变成两个音节，或舌头抬得不够听不清",
    mouthShape: "嘴角向两侧微展，舌面抬高贴近硬腭",
  },
  "iː": {
    name: "微笑长元音 (如 tree, see, bee)",
    tip: "嘴角向两边像开怀微笑一样尽量拉开，声音清脆明亮并适当延长，注意与短元音 /ɪ/ 区分。",
    mistake: "时间过短导致与短元音混淆",
    mouthShape: "嘴角平拉微笑状",
  },
  "ɪ": {
    name: "短前元音 (如 sit, little, big)",
    tip: "嘴角自然微开放松，舌尖轻抵下齿，发音短促利落，不要拉长！",
    mistake: "发音时间拖沓或口型太扁变成 /iː/",
    mouthShape: "嘴巴放松微开，舌前部稍抬",
  },
  "ɛ": {
    name: "前短元音 (如 bed, pen, red)",
    tip: "上下牙距一指宽，嘴角自然微咧，舌尖抵下齿，发音短促清脆。",
    mistake: "嘴巴张太大误读成梅花音 /æ/，或太小发成 /ɪ/",
    mouthShape: "开口一指宽，嘴角微展",
  },
  "æ": {
    name: "梅花大口音 (如 apple, cat, bad)",
    tip: "口型尽量张大，能放进一根手指，舌位压低并前伸，发音饱满、稍长，与开口较小、舌位较高的 /ɛ/ 区分开。",
    mistake: "开口不够大或舌位太高，容易混成 /ɛ/",
    mouthShape: "上下颌大开、舌位压低，嘴角微展",
  },
  "ɑ": {
    name: "后开长元音 (如 hot, father, car)",
    tip: "下巴尽量下沉大开口，舌头平放，声音从喉咙深处自然呼出。",
    mistake: "嘴张得太小或误读成圆唇音 /ɔː/",
    mouthShape: "下巴大张，舌身平沉",
  },
  "ɔ": {
    name: "圆唇中后长元音 (如 water, talk, dog)",
    tip: "嘴巴尽量张大同时双唇用力收圆，舌后部微缩，发出深沉浑厚的长音。",
    mistake: "唇形不够圆，口型不够大",
    mouthShape: "双唇用力收圆向前，深沉长音",
  },
  "ʊ": {
    name: "短圆唇后元音 (如 book, look, good)",
    tip: "双唇稍稍收圆向前突出，但肌肉保持自然放松，声音短促深沉，不要读成汉字'乌'的长音。",
    mistake: "嘴唇过紧或时间过长变成 /uː/",
    mouthShape: "唇形微圆稍向前，短促有力",
  },
  "uː": {
    name: "长圆唇后元音 (如 blue, room, moon)",
    tip: "双唇紧紧收紧向前突出成一个小孔，舌后部大幅抬起，声音悠长圆润。",
    mistake: "双唇不够圆、声音不够饱满",
    mouthShape: "双唇高度收圆突出小孔",
  },
  "ʌ": {
    name: "中短元音 (如 cup, sun, love)",
    tip: "嘴巴半开，下巴稍向下沉，舌中部稍稍抬起，发出短促有力的中元音。",
    mistake: "嘴巴张太大变成 /ɑː/ 或太小变成 /ə/",
    mouthShape: "自然半开口，短促干脆",
  },
  "ɜ": {
    name: "卷舌/中长元音 (如 bird, girl, nurse)",
    tip: "舌身微抬、舌尖悬空微卷，保持舌根收紧，发出浑厚持久的卷舌长音。",
    mistake: "舌尖碰到硬腭或口型过扁",
    mouthShape: "双唇中性微张，舌身悬空卷起",
  },
  "ə": {
    name: "中央弱元音/施瓦音 (如 ago, banana, sofa)",
    tip: "全口腔肌肉完全放松，极其轻弱、短促地一晃而过，不要加重音！",
    mistake: "用力过猛或误读成汉语重音拼音 a/e",
    mouthShape: "嘴唇自然微启，完全松弛",
  },
  "eɪ": {
    name: "前合双元音 (如 day, play, cake)",
    tip: "由 /e/ 迅速滑向 /ɪ/，口型从半开自然合拢变小，前面音长且响亮，后面短促收尾。",
    mistake: "口型固定不动，只发了单音",
    mouthShape: "由半开口型滑动至微合微笑状",
  },
  "aɪ": {
    name: "开双元音 (如 my, nice, like)",
    tip: "由大口 /a/ 快速平滑地滑向 /ɪ/，滑动过程清晰，声音流畅饱满。",
    mistake: "起始口型不够大或结尾未收到位",
    mouthShape: "大开口滑向扁平小口",
  },
  "oʊ": {
    name: "后合双元音 (如 go, home, boat)",
    tip: "由半开的 /o/ 逐渐收圆滑向 /ʊ/，双唇越来越拢圆，充满弹性。",
    mistake: "嘴唇无滑动变化",
    mouthShape: "半开圆唇滑动到收紧小圆唇",
  },
  "ɔɪ": {
    name: "圆展双元音 (如 boy, toy, voice)",
    tip: "由圆圆的 /ɔ/ 迅速拉平嘴角滑向 /ɪ/，口型由圆变扁，对比鲜明。",
    mistake: "结尾口型没有拉开，声音含混",
    mouthShape: "圆圆喇叭嘴滑向展唇笑脸",
  },
  "aʊ": {
    name: "合双元音 (如 cow, house, now)",
    tip: "从大口 /a/ 迅速滑向小圆唇 /ʊ/，口型由极大变为极圆极小，弹性饱满。",
    mistake: "嘴唇未收圆，滑音不充分",
    mouthShape: "大开口滑向收紧圆唇",
  },
  "ɹ": {
    name: "词首卷舌音 (如 red, run)",
    tip: "舌尖向上微微翘起，注意不要碰到上腭，双唇稍收圆，声带轻轻振动滑向后面的元音。",
    mistake: "舌尖碰到上腭变成汉语拼音 r，或与 /l/ 混淆",
    mouthShape: "双唇微拢，舌尖悬空微翘不碰上腭",
  },
  "ɔː": {
    name: "长圆唇元音 (如 water, talk, bottle)",
    tip: "嘴巴尽量张大同时双唇用力收圆，舌后部微缩，发出深沉浑厚的长音。",
    mistake: "唇形不够圆，口型不够大",
    mouthShape: "双唇用力收圆向前，深沉长音",
  },
  "ɑː": {
    name: "后开长元音 (如 father, car)",
    tip: "下巴尽量下沉大开口，舌头平放，声音从喉咙深处自然呼出。",
    mistake: "嘴张得太小或误读成圆唇音 /ɔː/",
    mouthShape: "下巴大张，舌身平沉",
  },
  "ɜː": {
    name: "卷舌/中长元音 (如 bird, girl, nurse)",
    tip: "舌身微抬、舌尖悬空微卷，保持舌根收紧，发出浑厚持久的卷舌长音。",
    mistake: "舌尖碰到硬腭或口型过扁",
    mouthShape: "双唇中性微张，舌身悬空卷起",
  },
};

// 常见少儿高频词标准音标与拼读结构字典
export const COMMON_WORD_PHONETICS: Record<
  string,
  {
    ipa: string;
    translation: string;
    phonemes: Array<{ phoneme: string; isKeyVowel?: boolean; isConsonant?: boolean }>;
    coachingHint?: string;
  }
> = {
  look: {
    ipa: "/lʊk/",
    translation: "看",
    phonemes: [{ phoneme: "l" }, { phoneme: "ʊ", isKeyVowel: true }, { phoneme: "k" }],
    coachingHint: "核心在短元音 /ʊ/，发音要短促放松，结尾 /k/ 轻轻爆破，不要拖出'库'的杂音。",
  },
  cat: {
    ipa: "/kæt/",
    translation: "小猫",
    phonemes: [{ phoneme: "k" }, { phoneme: "æ", isKeyVowel: true }, { phoneme: "t" }],
    coachingHint: "重点抓梅花大口音 /æ/！嘴巴张大能放进一根手指，舌位压低并饱满稍长；词尾 /t/ 轻点齿龈即收。",
  },
  cute: {
    ipa: "/kjuːt/",
    translation: "可爱的",
    phonemes: [{ phoneme: "k" }, { phoneme: "j" }, { phoneme: "uː", isKeyVowel: true }, { phoneme: "t" }],
    coachingHint: "注意中间的双辅音过渡 /kj/ 紧接圆唇长元音 /uː/，口型要圆润饱满。",
  },
  little: {
    ipa: "/ˈlɪtl/",
    translation: "小巧的/小的",
    phonemes: [{ phoneme: "l" }, { phoneme: "ɪ", isKeyVowel: true }, { phoneme: "t" }, { phoneme: "l" }],
    coachingHint: "词尾是成音节 /tl/，舌尖抵住上牙龈不要松开，声音从两腮滑出，切忌读成'里头'。",
  },
  love: {
    ipa: "/lʌv/",
    translation: "喜爱",
    phonemes: [{ phoneme: "l" }, { phoneme: "ʌ", isKeyVowel: true }, { phoneme: "v" }],
    coachingHint: "尾音 /v/ 必须上门牙轻触下嘴唇并轻轻振动声带，千万不要念成无摩擦的 /w/。",
  },
  sweet: {
    ipa: "/swiːt/",
    translation: "甜甜的",
    phonemes: [{ phoneme: "s" }, { phoneme: "w" }, { phoneme: "iː", isKeyVowel: true }, { phoneme: "t" }],
    coachingHint: "长元音 /iː/ 像微笑一样嘴角向两边拉开，声音清亮悠长。",
  },
  apple: {
    ipa: "/ˈæpl/",
    translation: "苹果",
    phonemes: [{ phoneme: "æ", isKeyVowel: true }, { phoneme: "p" }, { phoneme: "l" }],
    coachingHint: "起音 /æ/ 务必大开口咧嘴！结尾 /l/ 舌尖紧抵上牙龈，不要漏发后半截尾音。",
  },
  apples: {
    ipa: "/ˈæplz/",
    translation: "苹果(复数)",
    phonemes: [{ phoneme: "æ", isKeyVowel: true }, { phoneme: "p" }, { phoneme: "l" }, { phoneme: "z" }],
    coachingHint: "复数词尾发浊辅音 /z/，声带需要微微振动。",
  },
  banana: {
    ipa: "/bəˈnænə/",
    translation: "香蕉",
    phonemes: [
      { phoneme: "b" },
      { phoneme: "ə" },
      { phoneme: "n" },
      { phoneme: "æ", isKeyVowel: true },
      { phoneme: "n" },
      { phoneme: "ə" },
    ],
    coachingHint: "重音在第二个音节 /næ/！第一个音节 /bə/ 轻微弱读，第二音节大口梅花音 /æ/ 饱满有力。",
  },
  bananas: {
    ipa: "/bəˈnænəz/",
    translation: "香蕉(复数)",
    phonemes: [
      { phoneme: "b" },
      { phoneme: "ə" },
      { phoneme: "n" },
      { phoneme: "æ", isKeyVowel: true },
      { phoneme: "n" },
      { phoneme: "ə" },
      { phoneme: "z" },
    ],
    coachingHint: "重音在 /næ/，尾音带轻微振动的 /z/。",
  },
  good: {
    ipa: "/ɡʊd/",
    translation: "好",
    phonemes: [{ phoneme: "ɡ" }, { phoneme: "ʊ", isKeyVowel: true }, { phoneme: "d" }],
    coachingHint: "中间短元音 /ʊ/ 放松短促，不要念成中文'咕'的长音。",
  },
  morning: {
    ipa: "/ˈmɔːrnɪŋ/",
    translation: "早晨",
    phonemes: [
      { phoneme: "m" },
      { phoneme: "ɔː", isKeyVowel: true },
      { phoneme: "r" },
      { phoneme: "n" },
      { phoneme: "ɪ" },
      { phoneme: "ŋ" },
    ],
    coachingHint: "圆唇长元音 /ɔː/ 紧接轻卷舌 /r/，结尾是后鼻音 /ŋ/，一定要把鼻腔共鸣送足。",
  },
  this: {
    ipa: "/ðɪs/",
    translation: "这个",
    phonemes: [{ phoneme: "ð" }, { phoneme: "ɪ", isKeyVowel: true }, { phoneme: "s" }],
    coachingHint: "起手是齿间浊擦音 /ð/！舌尖轻轻碰到上门牙后面，声带轻轻振动，千万别读成 /d/ (得)。",
  },
  that: {
    ipa: "/ðæt/",
    translation: "那个",
    phonemes: [{ phoneme: "ð" }, { phoneme: "æ", isKeyVowel: true }, { phoneme: "t" }],
    coachingHint: "咬舌音 /ð/ 配合大口梅花音 /æ/，是经典的难点双拼！舌尖先咬牙再迅速大开口。",
  },
  think: {
    ipa: "/θɪŋk/",
    translation: "思考/想",
    phonemes: [{ phoneme: "θ" }, { phoneme: "ɪ" }, { phoneme: "ŋ" }, { phoneme: "k" }],
    coachingHint: "清咬舌音 /θ/ 气流从齿缝呼出，接着后鼻音 /ŋk/，不要发成'sink'或者'fink'！",
  },
  sunny: {
    ipa: "/ˈsʌni/",
    translation: "阳光明媚的",
    phonemes: [{ phoneme: "s" }, { phoneme: "ʌ", isKeyVowel: true }, { phoneme: "n" }, { phoneme: "i" }],
    coachingHint: "首音节 /sʌ/ 短促清脆，口型半开，不要发成 /ɑː/ 的大口音。",
  },
  room: {
    ipa: "/ruːm/",
    translation: "房间",
    phonemes: [{ phoneme: "r" }, { phoneme: "uː", isKeyVowel: true }, { phoneme: "m" }],
    coachingHint: "卷舌起音 /r/ 双唇微突，中间是深度圆唇长音 /uː/，尾音闭唇收为 /m/。",
  },
  bottle: {
    ipa: "/ˈbɑːtl/",
    translation: "水杯/瓶子",
    phonemes: [{ phoneme: "b" }, { phoneme: "ɑː", isKeyVowel: true }, { phoneme: "t" }, { phoneme: "l" }],
    coachingHint: "美音中 /t/ 在两个元音之间会轻快化成闪音 (flap t)，舌尖轻弹齿龈，结尾 /l/ 保持舌位。",
  },
  blue: {
    ipa: "/bluː/",
    translation: "蓝色的",
    phonemes: [{ phoneme: "b" }, { phoneme: "l" }, { phoneme: "uː", isKeyVowel: true }],
    coachingHint: "双辅音连缀 /bl/ 要一气呵成，紧接着嘴唇用力收成小圆孔发长音 /uː/。",
  },
  monkey: {
    ipa: "/ˈmʌŋki/",
    translation: "猴子",
    phonemes: [{ phoneme: "m" }, { phoneme: "ʌ", isKeyVowel: true }, { phoneme: "ŋ" }, { phoneme: "k" }, { phoneme: "i" }],
    coachingHint: "注意中间的后鼻音 /ŋ/，气流从鼻腔走，然后轻巧爆破 /k/。",
  },
  tree: {
    ipa: "/triː/",
    translation: "树",
    phonemes: [{ phoneme: "t" }, { phoneme: "r" }, { phoneme: "iː", isKeyVowel: true }],
    coachingHint: "辅音连缀 /tr/ 舌尖悬空上卷轻爆破，后接长元音 /iː/，声音清亮悠长。",
  },
  together: {
    ipa: "/təˈɡeðər/",
    translation: "一起",
    phonemes: [
      { phoneme: "t" },
      { phoneme: "ə" },
      { phoneme: "ɡ" },
      { phoneme: "e" },
      { phoneme: "ð" },
      { phoneme: "ər", isKeyVowel: true },
    ],
    coachingHint: "第三音节是齿间音 /ð/ 与卷舌 /ər/，舌尖轻触上门牙后面并轻轻振动声带，滑向卷舌尾音。",
  },
  water: {
    ipa: "/ˈwɔːtər/",
    translation: "水",
    phonemes: [{ phoneme: "w" }, { phoneme: "ɔː", isKeyVowel: true }, { phoneme: "t" }, { phoneme: "ər" }],
    coachingHint: "圆唇起音 /w/ 嘴唇收圆突出，中间长音 /ɔː/ 饱满，美音结尾带卷舌 /ər/。",
  },
  very: {
    ipa: "/ˈveri/",
    translation: "非常",
    phonemes: [{ phoneme: "v" }, { phoneme: "e", isKeyVowel: true }, { phoneme: "r" }, { phoneme: "i" }],
    coachingHint: "上门牙轻触下唇发 /v/，严禁读成双唇的 /w/！",
  },
  youre: {
    ipa: "/jʊər/",
    translation: "你是/你们是",
    phonemes: [
      { phoneme: "j" },
      { phoneme: "ʊə", isKeyVowel: true },
      { phoneme: "r" }
    ],
    coachingHint: "以半元音 /j/ 清脆起音，嘴角向两侧微咧，顺滑过渡到饱满双元音。",
  },
  your: {
    ipa: "/jɔːr/",
    translation: "你的",
    phonemes: [
      { phoneme: "j" },
      { phoneme: "ɔː", isKeyVowel: true },
      { phoneme: "r" }
    ],
    coachingHint: "半元音 /j/ 起音，嘴唇由微笑微咧平滑过渡到收圆长音 /ɔː/。",
  },
  you: {
    ipa: "/juː/",
    translation: "你",
    phonemes: [
      { phoneme: "j" },
      { phoneme: "uː", isKeyVowel: true }
    ],
    coachingHint: "半元音 /j/ 起音滑向长圆唇 /uː/，双唇收小圆孔突出。",
  },
  welcome: {
    ipa: "/ˈwelkəm/",
    translation: "欢迎",
    phonemes: [
      { phoneme: "w" },
      { phoneme: "e", isKeyVowel: true },
      { phoneme: "l" },
      { phoneme: "k" },
      { phoneme: "ə" },
      { phoneme: "m" }
    ],
    coachingHint: "首音 /w/ 极度收圆突出，中间 /l/ 舌尖贴齿龈，尾音 /m/ 紧闭双唇发鼻音。",
  },
  new: {
    ipa: "/nuː/",
    translation: "新的",
    phonemes: [
      { phoneme: "n" },
      { phoneme: "uː", isKeyVowel: true }
    ],
    coachingHint: "鼻音 /n/ 舌尖贴上齿龈起音，顺畅滑向收圆长元音 /uː/，口型饱满突出。",
  },
  house: {
    ipa: "/haʊs/",
    translation: "房子/房屋",
    phonemes: [
      { phoneme: "h" },
      { phoneme: "aʊ", isKeyVowel: true },
      { phoneme: "s" }
    ],
    coachingHint: "声门擦音 /h/ 呼气起音，双元音 /aʊ/ 口型由大变小收圆，尾音 /s/ 清脆摩擦气流。",
  },
  is: {
    ipa: "/ɪz/",
    translation: "是",
    phonemes: [
      { phoneme: "ɪ", isKeyVowel: true },
      { phoneme: "z" }
    ],
    coachingHint: "前元音 /ɪ/ 短促放松，尾音 /z/ 舌尖轻贴上齿龈，声带轻轻振动。",
  },
  beautiful: {
    ipa: "/ˈbjuːtəfəl/",
    translation: "美丽的/漂亮的",
    phonemes: [
      { phoneme: "b" },
      { phoneme: "j" },
      { phoneme: "uː", isKeyVowel: true },
      { phoneme: "t" },
      { phoneme: "ə" },
      { phoneme: "f" },
      { phoneme: "ə" },
      { phoneme: "l" }
    ],
    coachingHint: "双唇爆破 /b/ 接半元音 /j/ 滑向重读长元音 /uː/，弱读音节轻快短促，结尾 /l/ 舌尖抵上牙龈。",
  },
};

const MULTI_IPA_PHONEMES = [
  "tʃ", "dʒ",
  "aʊ", "aɪ", "ɔɪ", "eɪ", "oʊ", "əʊ",
  "ɪə", "eə", "ʊə",
  "juː", "ju",
  "aɪə", "aʊə",
  "iː", "uː", "ɔː", "ɑː", "ɜː",
];

export const tokenizeIpa = (ipaStr: string): string[] => {
  if (!ipaStr) return [];
  let s = ipaStr.replace(/^\/+|\/+$/g, "").trim();
  s = s.replace(/\(ɹ\)/g, "r").replace(/ɹ/g, "r").replace(/[()]/g, "");
  s = s.replace(/[ˈˌ\.\s]/g, "");

  const tokens: string[] = [];
  let i = 0;
  const n = s.length;
  while (i < n) {
    let matched = false;
    for (const mp of MULTI_IPA_PHONEMES) {
      if (s.startsWith(mp, i)) {
        tokens.push(mp);
        i += mp.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const c = s[i];
    if (i + 1 < n && s[i + 1] === "ː") {
      tokens.push(c + "ː");
      i += 2;
      continue;
    }
    tokens.push(c);
    i += 1;
  }
  return tokens;
};

export const isLetterPhonemes = (
  phonemes: Array<any> | undefined | null,
  word: string
): boolean => {
  if (!phonemes || !Array.isArray(phonemes) || phonemes.length === 0) return false;
  const cleanWord = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!cleanWord) return false;

  const joined = phonemes
    .map((p) => (typeof p === "string" ? p : p?.phoneme ?? ""))
    .join("")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

  return cleanWord.length > 0 && joined === cleanWord;
};

export const isFakeIpa = (
  ipa: string | undefined | null,
  word: string
): boolean => {
  if (!ipa) return true;
  const cleanWord = word.toLowerCase().replace(/[^a-z]/g, "");
  const cleanIpa = ipa
    .replace(/[\/\[\]\sˈˌ\.]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return cleanWord.length > 0 && cleanIpa === cleanWord;
};

const VOWEL_PHONEMES = new Set([
  "a", "æ", "ɑ", "ɑː", "ɒ", "ɔ", "ɔː", "e", "ɛ",
  "i", "iː", "ɪ", "u", "uː", "ʊ", "ʌ", "ə", "ɜ", "ɜː", "ɚ", "ɝ",
  "aɪ", "aʊ", "ɔɪ", "eɪ", "oʊ", "əʊ", "ɪə", "eə", "ʊə", "ju", "juː"
]);

export const isVowelPhoneme = (ph: string): boolean => {
  const clean = ph.replace(/[\/\[\]ˈˌ]/g, "");
  return VOWEL_PHONEMES.has(clean) || VOWEL_PHONEMES.has(ph);
};

const VALID_IPA_PHONEMES = new Set([
  "p", "b", "t", "d", "k", "ɡ", "g", "m", "n", "ŋ",
  "f", "v", "θ", "ð", "s", "z", "ʃ", "ʒ", "h",
  "r", "ɹ", "l", "w", "j", "ʊɹ",
  "tʃ", "dʒ",
  "i", "iː", "ɪ", "e", "ɛ", "æ", "a", "ɑ", "ɑː", "ɔ", "ɔː", "ɒ",
  "ʊ", "u", "uː", "ʌ", "ə", "ɜ", "ɜː", "ɚ", "ɝ",
  "aɪ", "aʊ", "ɔɪ", "eɪ", "oʊ", "əʊ", "ɪə", "eə", "ʊə", "ju", "juː"
]);

export const looksLikeRealIpa = (phonemes: any[]): boolean => {
  if (!phonemes || !Array.isArray(phonemes) || phonemes.length === 0) return false;
  return phonemes.every((p) => {
    const sym = typeof p === "string" ? p : p?.phoneme;
    if (!sym || typeof sym !== "string") return false;
    const cleanSym = sym.replace(/[\/\[\]ˈˌ]/g, "").trim();
    return VALID_IPA_PHONEMES.has(cleanSym) || VALID_IPA_PHONEMES.has(sym);
  });
};

// 获取单词的音素拆解与释义（优先级：coach 词典 → word-ipa.json → 空/不显示）
export const getWordPhonetics = (rawWord: string) => {
  const cleanWord = rawWord.toLowerCase().replace(/[^a-z]/g, "");

  // 1. coach 词典
  if (COMMON_WORD_PHONETICS[cleanWord]) {
    return {
      word: cleanWord,
      ...COMMON_WORD_PHONETICS[cleanWord],
    };
  }

  // 2. word-ipa.json 兜底
  const rawIpa = (wordIpaData as Record<string, string>)[cleanWord];
  if (rawIpa) {
    const formattedIpa = rawIpa.startsWith("/") ? rawIpa : `/${rawIpa}/`;
    if (!isFakeIpa(formattedIpa, cleanWord)) {
      const tokens = tokenizeIpa(rawIpa);
      if (tokens.length > 0) {
        const firstVowelIdx = tokens.findIndex((t) => isVowelPhoneme(t));
        return {
          word: cleanWord,
          ipa: formattedIpa,
          translation: "单词",
          phonemes: tokens.map((tok, idx) => ({
            phoneme: tok,
            isKeyVowel: idx === firstVowelIdx,
          })),
          coachingHint: "仔细听标准发音示范，注意口型与音节节奏！",
        };
      }
    }
  }

  // 3. 无音素数据（绝不把字母当音素，绝不产生假音标）
  return {
    word: cleanWord,
    ipa: "",
    translation: "单词",
    phonemes: [] as Array<{ phoneme: string; isKeyVowel?: boolean }>,
    coachingHint: "仔细听标准发音示范，注意多音节节奏与重音位置！",
  };
};

const POST_VOCALIC_R_GUIDE: PhonemeGuide = {
  name: "元音后 r 色彩音 (如 car, they're)",
  tip: "发元音时舌头后部抬起、舌尖微卷，让元音带上 r 的颜色，不要单独再发一个 r。",
  mistake: "单独拖出一个额外的 r 音，或完全没卷舌丢失 r 色彩",
  mouthShape: "紧接前面的元音，舌头后部抬起、舌尖微卷",
};

// 获取某个音素的详细发音指导（支持 /ɹ/ 按词首/元音后位置分流）
export const getPhonemeCoach = (
  phoneme: string,
  context?: { word?: string; phonemeIndex?: number }
): PhonemeGuide => {
  const clean = phoneme.replace(/[\/\[\]ˈˌː]/g, "").trim();

  if (clean === "ɹ" || clean === "r") {
    const cleanWord = (context?.word || "").replace(/[^a-zA-Z]/g, "");
    const isWordInitial =
      typeof context?.phonemeIndex === "number"
        ? context.phonemeIndex === 0
        : cleanWord
        ? /^r/i.test(cleanWord)
        : true;
    if (!isWordInitial) {
      return POST_VOCALIC_R_GUIDE;
    }
    return PHONEME_COACHING_GUIDES["ɹ"];
  }

  if (PHONEME_COACHING_GUIDES[phoneme]) return PHONEME_COACHING_GUIDES[phoneme];
  if (PHONEME_COACHING_GUIDES[clean]) return PHONEME_COACHING_GUIDES[clean];

  return {
    name: `音素 /${phoneme}/`,
    tip: "注意听原声标准示范，保持发音器官放松，对齐唇形与舌位。",
    mistake: "发音不够饱满或时长控制不准",
  };
};

let currentStandardTtsAudio: HTMLAudioElement | null = null;
let currentStandardTtsKey = "";
let currentStandardTtsToken: VoiceToken | null = null;

// 停止当前正在播放的标准 TTS 示范音频与浏览器语音合成
export const stopStandardTts = (): void => {
  if (currentStandardTtsAudio) {
    try {
      currentStandardTtsAudio.pause();
      currentStandardTtsAudio.currentTime = 0;
    } catch (e) { void e; }
    currentStandardTtsAudio = null;
  }
  currentStandardTtsKey = "";
  releaseVoice(currentStandardTtsToken);
  currentStandardTtsToken = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) { void e; }
  }
};

// 全局高保真 TTS 示范播放器 (首选云端微软 Edge Neural Sonia 纯正英音女声，兜底 Web Speech API)

// TTS 静态缓存直出（2026-12-11）：与服务端 get_edge_tts_audio 同算法算 md5 键，
// 先拼静态 URL（nginx immutable 长缓存），404 回落 /api/ai/tts 合成并落盘。
export const ttsStaticUrl = (text: string, voice: string, rate: string): string => {
  const clean = text
    .replace(/[\u{10000}-\u{10ffff}]/gu, "")
    .replace(/[*_#`~]/g, "")
    .trim();
  if (!clean) return "";
  const effectiveVoice = /^[A-Za-z][A-Za-z'\-.]*$/.test(clean)
    ? "en-US-JennyNeural"
    : voice;
  return `/oxford/tts_cache/${md5(`${clean}_${effectiveVoice}_${rate}`)}.mp3`;
};

export const playStandardTts = (
  text: string,
  options?: {
    rate?: string;
    voice?: string;
    onStart?: () => void;
    onEnd?: () => void;
    onTimeUpdate?: (currentTime: number, duration: number) => void;
  }
): Promise<void> => {
  return new Promise((resolve) => {
    const {
      rate = "-5%",
      voice = "en-GB-SoniaNeural",
      onStart,
      onEnd,
      onTimeUpdate,
    } = options || {};

    // 同一文案加载中/播放中去重（arm 双声实测：加载中 paused=true，旧去重漏过）
    const dedupeKey = `tts|${text}|${voice}|${rate}`;
    if (currentStandardTtsAudio && currentStandardTtsKey === dedupeKey) {
      resolve();
      return;
    }
    // 停旧声（含其他组件的示范声），保证同一点击只出一声
    stopStandardTts();

    const apiUrl = `/api/ai/tts?text=${encodeURIComponent(
      text
    )}&voice=${encodeURIComponent(voice)}&rate=${encodeURIComponent(rate)}`;
    const staticUrl = ttsStaticUrl(text, voice, rate);
    const audio = new Audio(staticUrl || apiUrl);
    currentStandardTtsAudio = audio;
    currentStandardTtsKey = dedupeKey;

    let finished = false;
    let started = false;
    // 回落状态机：static -> api -> speech，每级只推进一次。
    // arm 根因：静态 404 时 onerror 与 play().catch 先后触发，旧代码两处都
    // 调回落，第一下切到 API、第二下在 API 出声前又切到 speechSynthesis，
    // 于是浏览器女声 + Sonia 前后两声。按 src 记已处理失败，双触发只认一次。
    const handledFailures = new Set<string>();
    let stage: "static" | "api" | "speech" = staticUrl ? "static" : "api";

    const token = claimVoice(dedupeKey, () => {
      try { audio.pause(); } catch (e) { void e; }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch (e) { void e; }
      }
      cleanup();
    });
    if (!token) {
      // 同 key 已有声在播（其他入口刚 claim），本次去重
      if (currentStandardTtsAudio === audio) {
        currentStandardTtsAudio = null;
        currentStandardTtsKey = "";
      }
      resolve();
      return;
    }
    currentStandardTtsToken = token;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      if (currentStandardTtsAudio === audio) {
        currentStandardTtsAudio = null;
        currentStandardTtsKey = "";
      }
      if (currentStandardTtsToken === token) currentStandardTtsToken = null;
      releaseVoice(token);
      onEnd?.();
      resolve();
    };

    onStart?.();
    audio.onplaying = () => { started = true; };
    audio.ontimeupdate = () => {
      if (audio.currentTime > 0.05) started = true;
      if (finished) return;
      if (onTimeUpdate && Number.isFinite(audio.duration) && audio.duration > 0) {
        onTimeUpdate(audio.currentTime, audio.duration);
      }
    };
    audio.onended = cleanup;

    const handleFailure = (failedSrc: string) => {
      if (finished || currentStandardTtsAudio !== audio) {
        cleanup();
        return;
      }
      // 已出声绝不回落第二声源
      if (started || audio.currentTime > 0.05) {
        cleanup();
        return;
      }
      // 同一 src 的 onerror + play().catch 双触发只处理一次。
      // 注意两处拿到的 src 形式不同（相对路径 vs currentSrc 绝对 URL），
      // 必须归一化到 pathname+search 再去重，否则仍会连推两级（实测）。
      let failKey = failedSrc || stage;
      try {
        const u = new URL(failedSrc, window.location.href);
        failKey = u.pathname + u.search;
      } catch (e) { void e; }
      // 已推进到下一级后到达的上一级迟到失败，直接忽略
      if (stage === "api" && failKey.includes("tts_cache")) return;
      if (stage === "static" && failKey.includes("/api/ai/tts")) return;
      if (handledFailures.has(failKey)) return;
      handledFailures.add(failKey);

      if (stage === "static") {
        // 静态未命中（404，含浏览器缓存的旧 404）：回落 API 合成
        stage = "api";
        audio.src = apiUrl;
        audio.play().catch(() => handleFailure(apiUrl));
        return;
      }
      if (stage === "api") {
        stage = "speech";
        // 降级使用 Web SpeechSynthesis，锁定英音 Sonia / en-GB
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = "en-GB";
          u.rate = rate.includes("-") ? 0.82 : 0.9;
          const voices = window.speechSynthesis.getVoices();
          const v =
            voices.find((vo) => vo.name.toLowerCase().includes("sonia")) ||
            voices.find(
              (vo) =>
                vo.lang.toLowerCase() === "en-gb" &&
                (vo.name.includes("Natural") ||
                  vo.name.includes("George") ||
                  vo.name.includes("Hazel") ||
                  vo.name.includes("Susan"))
            ) ||
            voices.find((vo) => vo.lang.toLowerCase().startsWith("en-gb")) ||
            voices.find((vo) => vo.lang.startsWith("en"));
          if (v) u.voice = v;
          u.onend = cleanup;
          u.onerror = cleanup;
          window.speechSynthesis.speak(u);
        } else {
          cleanup();
        }
        return;
      }
      cleanup();
    };

    audio.onerror = () => handleFailure(audio.currentSrc || audio.src);
    const firstSrc = staticUrl || apiUrl;
    audio.play().catch(() => handleFailure(firstSrc));
  });
};
