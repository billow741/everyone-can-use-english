// 阳光桥少儿英语 · 「39 自然拼读通关岛」核心音素锚定体系 (Phonics Island Anchor System)
// 依据主流自然拼读教学法（Jolly Phonics / Letters & Sounds）与《39自然拼读通关岛-转译方案》：
// 1. 核心理念：字母优先，IPA 隐身。3~6岁孩子通过大字母、3D拟真图像与拟声口诀建立心智桥梁。
// 2. 4大岛区划分：辅音岛 (26) · 短元音湾 (5) · 长元音峰 (5) · r音谷 (3) = 39 颗拼读通关星。
// 3. 1236 拼读练习词库保持纯净拼读积木，图仅用于 39 个音素代言。

export type PhonicsIslandZone =
  | "all"
  | "consonants"
  | "short_vowels"
  | "long_vowels"
  | "r_controlled";

export interface PhonicsAnchorItem {
  id: string; // 唯一键，如 'm', 'c_k', 'sh', 'th_voiced', 'a', 'a_long', 'ar'
  letter: string; // 儿童视角大字母，如 'c / k', 'sh', 'a', 'ā', 'ar', 'qu', 'x'
  zone: PhonicsIslandZone;
  zoneName: string; // '辅音岛' | '短元音湾' | '长元音峰' | 'r 音谷'
  order: number; // 1 ~ 39
  anchorWord: string; // 'cat', 'ship', 'apple', etc.
  anchorZh: string; // '小猫', '轮船', '苹果', etc.
  mnemonic: string; // 少儿拟声口诀，如 '小火车开来嚓嚓嚓'
  imageFile: string; // 'anchor-cat.webp'
  imageUrl: string; // '/assets/phonics/anchors/anchor-cat.webp'
  colorBg: string; // 糖果渐变底色
  ipaSymbol: string; // 国际音标符号，家长模式呈现，如 '/k/', '/ʃ/'
  ipaSlug: string; // 对应 /phonemes/:slug 页面路径
  academicName: string; // 学术分类，如 '舌根清塞音', '清擦嘘音'
  voiced: boolean; // 声带是否震动
}

// 4 大岛区定义与中文描述
export const PHONICS_ISLAND_ZONES: {
  key: PhonicsIslandZone;
  name: string;
  count: number;
  icon: string;
  badge: string;
  description: string;
}[] = [
  {
    key: "all",
    name: "全部岛屿",
    count: 41,
    icon: "🗺️",
    badge: "39 音通关",
    description: "探索 4 大发音岛屿 · 点亮 39 颗拼读通关星",
  },
  {
    key: "consonants",
    name: "辅音岛",
    count: 26,
    icon: "🏝️",
    badge: "26 辅音",
    description: "认识拼读小护卫，双唇、牙齿与舌尖的奇妙小碰撞",
  },
  {
    key: "short_vowels",
    name: "短元音湾",
    count: 5,
    icon: "🏖️",
    badge: "5 短元音",
    description: "短促有力的小清泉，a, e, i, o, u 一口气吹出清脆音",
  },
  {
    key: "long_vowels",
    name: "长元音峰",
    count: 5,
    icon: "⛰️",
    badge: "5 长元音",
    description: "高高山峰唱长歌，ā, ē, ī, ō, ū 字母叫出自己的名字",
  },
  {
    key: "r_controlled",
    name: "r 音谷",
    count: 5,
    icon: "🌲",
    badge: "5 r音",
    description: "神秘卷舌森林，ar, er, ir, or, ur 舌头轻轻往后卷",
  },
];

// 39 个自然拼读代言锚定卡全量配置
export const PHONICS_ISLAND_39_ANCHORS: PhonicsAnchorItem[] = [

  // ==========================================
  // 二、短元音湾 (Short Vowels Bay - 5 个)
  // ==========================================
  {
    id: "a",
    letter: "a",
    zone: "short_vowels",
    zoneName: "短元音湾",
    order: 1,
    anchorWord: "apple",
    anchorZh: "苹果",
    mnemonic: "大口咬苹果啊啊啊 a-a-a",
    imageFile: "anchor-apple.webp",
    imageUrl: "/assets/phonics/anchors/anchor-apple.webp",
    colorBg: "from-rose-100 to-red-200",
    ipaSymbol: "/æ/",
    ipaSlug: "ae",
    academicName: "前低不圆唇元音",
    voiced: true
  },

  // ==========================================
  // 三、长元音峰 (Long Vowels Peak - 5 个)
  // ==========================================
  {
    id: "a_long",
    letter: "ā",
    zone: "long_vowels",
    zoneName: "长元音峰",
    order: 2,
    anchorWord: "cake",
    anchorZh: "蛋糕",
    mnemonic: "甜甜大蛋糕 cake-ā-ā",
    imageFile: "anchor-cake.webp",
    imageUrl: "/assets/phonics/anchors/anchor-cake.webp",
    colorBg: "from-pink-100 to-purple-100",
    ipaSymbol: "/eɪ/",
    ipaSlug: "ey",
    academicName: "开尾双元音",
    voiced: true
  },

  // ==========================================
  // 四、r 音谷 (r-controlled Valley - 3 个)
  // ==========================================
  {
    id: "ar",
    letter: "ar",
    zone: "r_controlled",
    zoneName: "r 音谷",
    order: 3,
    anchorWord: "car",
    anchorZh: "汽车",
    mnemonic: "张大嘴巴长长啊 ar-ar-ar",
    imageFile: "anchor-car.webp",
    imageUrl: "/assets/phonics/anchors/anchor-car.webp",
    colorBg: "from-amber-100 to-orange-200",
    ipaSymbol: "/ɑːr/",
    ipaSlug: "ar",
    academicName: "开后卷舌元音",
    voiced: true
  },
  {
    id: "b",
    letter: "b",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 4,
    anchorWord: "ball",
    anchorZh: "皮球",
    mnemonic: "拍拍大皮球波波响 b-b-b",
    imageFile: "anchor-ball.webp",
    imageUrl: "/assets/phonics/anchors/anchor-ball.webp",
    colorBg: "from-blue-100 to-sky-200",
    ipaSymbol: "/b/",
    ipaSlug: "b",
    academicName: "双唇浊塞音",
    voiced: true
  },
  {
    id: "c_k",
    letter: "c / k",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 5,
    anchorWord: "cat",
    anchorZh: "小猫",
    mnemonic: "小猫吐气卡卡响 c-c-c",
    imageFile: "anchor-cat.webp",
    imageUrl: "/assets/phonics/anchors/anchor-cat.webp",
    colorBg: "from-amber-100 to-orange-100",
    ipaSymbol: "/k/",
    ipaSlug: "k",
    academicName: "舌根清塞音",
    voiced: false
  },
  {
    id: "ch",
    letter: "ch",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 6,
    anchorWord: "chair",
    anchorZh: "椅子",
    mnemonic: "小火车开来嚓嚓嚓 ch-ch-ch",
    imageFile: "anchor-chair.webp",
    imageUrl: "/assets/phonics/anchors/anchor-chair.webp",
    colorBg: "from-rose-100 to-orange-200",
    ipaSymbol: "/tʃ/",
    ipaSlug: "ch",
    academicName: "齿龈后清塞擦音",
    voiced: false
  },
  {
    id: "d",
    letter: "d",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 7,
    anchorWord: "dog",
    anchorZh: "小狗",
    mnemonic: "舌尖敲门哒哒哒 d-d-d",
    imageFile: "anchor-dog.webp",
    imageUrl: "/assets/phonics/anchors/anchor-dog.webp",
    colorBg: "from-yellow-100 to-amber-200",
    ipaSymbol: "/d/",
    ipaSlug: "d",
    academicName: "齿龈浊塞音",
    voiced: true
  },
  {
    id: "e",
    letter: "e",
    zone: "short_vowels",
    zoneName: "短元音湾",
    order: 8,
    anchorWord: "egg",
    anchorZh: "鸡蛋",
    mnemonic: "敲开小鸡蛋哎哎哎 e-e-e",
    imageFile: "anchor-egg.webp",
    imageUrl: "/assets/phonics/anchors/anchor-egg.webp",
    colorBg: "from-amber-100 to-yellow-200",
    ipaSymbol: "/ɛ/",
    ipaSlug: "eh",
    academicName: "前半开不圆唇元音",
    voiced: true
  },
  {
    id: "e_long",
    letter: "ē",
    zone: "long_vowels",
    zoneName: "长元音峰",
    order: 9,
    anchorWord: "tree",
    anchorZh: "大树",
    mnemonic: "绿绿大树笑眯眯 ē-ē-ē",
    imageFile: "anchor-tree.webp",
    imageUrl: "/assets/phonics/anchors/anchor-tree.webp",
    colorBg: "from-emerald-100 to-teal-100",
    ipaSymbol: "/iː/",
    ipaSlug: "i_long",
    academicName: "前闭不圆唇长元音",
    voiced: true
  },
  {
    id: "er",
    letter: "er",
    zone: "r_controlled",
    zoneName: "r 音谷",
    order: 10,
    anchorWord: "her",
    anchorZh: "她",
    mnemonic: "她的猫咪呼噜噜 er-er-er",
    imageFile: "anchor-her.webp",
    imageUrl: "/assets/phonics/anchors/anchor-her.webp",
    colorBg: "from-emerald-100 to-green-200",
    ipaSymbol: "/ɜːr/",
    ipaSlug: "er",
    academicName: "中卷舌元音",
    voiced: true
  },
  {
    id: "f",
    letter: "f",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 11,
    anchorWord: "fish",
    anchorZh: "鱼儿",
    mnemonic: "小鱼咬唇吐泡泡 f-f-f",
    imageFile: "anchor-fish.webp",
    imageUrl: "/assets/phonics/anchors/anchor-fish.webp",
    colorBg: "from-cyan-100 to-blue-200",
    ipaSymbol: "/f/",
    ipaSlug: "f",
    academicName: "唇齿清擦音",
    voiced: false
  },
  {
    id: "g",
    letter: "g",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 12,
    anchorWord: "goat",
    anchorZh: "山羊",
    mnemonic: "山羊喝水咯咯叫 g-g-g",
    imageFile: "anchor-goat.webp",
    imageUrl: "/assets/phonics/anchors/anchor-goat.webp",
    colorBg: "from-stone-100 to-amber-100",
    ipaSymbol: "/ɡ/",
    ipaSlug: "g",
    academicName: "舌根浊塞音",
    voiced: true
  },
  {
    id: "h",
    letter: "h",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 13,
    anchorWord: "hat",
    anchorZh: "帽子",
    mnemonic: "戴上小帽子呵口气 h-h-h",
    imageFile: "anchor-hat.webp",
    imageUrl: "/assets/phonics/anchors/anchor-hat.webp",
    colorBg: "from-pink-100 to-purple-100",
    ipaSymbol: "/h/",
    ipaSlug: "h",
    academicName: "声门清擦音",
    voiced: false
  },
  {
    id: "i",
    letter: "i",
    zone: "short_vowels",
    zoneName: "短元音湾",
    order: 14,
    anchorWord: "igloo",
    anchorZh: "冰屋",
    mnemonic: "小冰屋里冷依依 i-i-i",
    imageFile: "anchor-igloo.webp",
    imageUrl: "/assets/phonics/anchors/anchor-igloo.webp",
    colorBg: "from-sky-100 to-indigo-100",
    ipaSymbol: "/ɪ/",
    ipaSlug: "ih",
    academicName: "前次闭不圆唇元音",
    voiced: true
  },
  {
    id: "i_long",
    letter: "ī",
    zone: "long_vowels",
    zoneName: "长元音峰",
    order: 15,
    anchorWord: "ice",
    anchorZh: "冰块",
    mnemonic: "晶莹小冰块 ī-ī-ī",
    imageFile: "anchor-ice.webp",
    imageUrl: "/assets/phonics/anchors/anchor-ice.webp",
    colorBg: "from-sky-100 to-blue-200",
    ipaSymbol: "/aɪ/",
    ipaSlug: "ay",
    academicName: "开尾双元音",
    voiced: true
  },
  {
    id: "ir",
    letter: "ir",
    zone: "r_controlled",
    zoneName: "r 音谷",
    order: 40,
    anchorWord: "bird",
    anchorZh: "小鸟",
    mnemonic: "小鸟吱吱唱高歌 ir-ir-ir",
    imageFile: "anchor-bird.webp",
    imageUrl: "/assets/phonics/anchors/anchor-bird.webp",
    colorBg: "from-sky-100 to-emerald-200",
    ipaSymbol: "/ɜːr/",
    ipaSlug: "er",
    academicName: "中卷舌元音",
    voiced: true
  },
  {
    id: "j",
    letter: "j",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 16,
    anchorWord: "juice",
    anchorZh: "果汁",
    mnemonic: "吸管喝果汁吱吱吱 j-j-j",
    imageFile: "anchor-juice.webp",
    imageUrl: "/assets/phonics/anchors/anchor-juice.webp",
    colorBg: "from-orange-100 to-amber-200",
    ipaSymbol: "/dʒ/",
    ipaSlug: "jh",
    academicName: "齿龈后浊塞擦音",
    voiced: true
  },
  {
    id: "l",
    letter: "l",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 17,
    anchorWord: "lion",
    anchorZh: "狮子",
    mnemonic: "大狮子唱歌啦啦啦 l-l-l",
    imageFile: "anchor-lion.webp",
    imageUrl: "/assets/phonics/anchors/anchor-lion.webp",
    colorBg: "from-amber-100 to-orange-200",
    ipaSymbol: "/l/",
    ipaSlug: "l",
    academicName: "齿龈边通音",
    voiced: true
  },
  {
    id: "m",
    letter: "m",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 18,
    anchorWord: "moon",
    anchorZh: "月亮",
    mnemonic: "嘴巴闭紧哼小曲 m-m-m",
    imageFile: "anchor-moon.webp",
    imageUrl: "/assets/phonics/anchors/anchor-moon.webp",
    colorBg: "from-indigo-100 to-sky-200",
    ipaSymbol: "/m/",
    ipaSlug: "m",
    academicName: "双唇鼻音",
    voiced: true
  },
  {
    id: "n",
    letter: "n",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 19,
    anchorWord: "nose",
    anchorZh: "鼻子",
    mnemonic: "摸摸小鼻子嗯嗯嗯 n-n-n",
    imageFile: "anchor-nose.webp",
    imageUrl: "/assets/phonics/anchors/anchor-nose.webp",
    colorBg: "from-amber-100 to-stone-200",
    ipaSymbol: "/n/",
    ipaSlug: "n",
    academicName: "齿龈鼻音",
    voiced: true
  },
  {
    id: "ng",
    letter: "ng",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 20,
    anchorWord: "ring",
    anchorZh: "戒指",
    mnemonic: "金戒指闪亮叮叮当 ng-ng-ng",
    imageFile: "anchor-ring.webp",
    imageUrl: "/assets/phonics/anchors/anchor-ring.webp",
    colorBg: "from-amber-100 to-yellow-200",
    ipaSymbol: "/ŋ/",
    ipaSlug: "ng",
    academicName: "软腭鼻音",
    voiced: true
  },
  {
    id: "o",
    letter: "o",
    zone: "short_vowels",
    zoneName: "短元音湾",
    order: 21,
    anchorWord: "orange",
    anchorZh: "橙子",
    mnemonic: "圆圆大橙子噢噢噢 o-o-o",
    imageFile: "anchor-orange.webp",
    imageUrl: "/assets/phonics/anchors/anchor-orange.webp",
    colorBg: "from-orange-100 to-amber-200",
    ipaSymbol: "/ɔ/",
    ipaSlug: "aw",
    academicName: "后半开圆唇元音",
    voiced: true
  },
  {
    id: "o_long",
    letter: "ō",
    zone: "long_vowels",
    zoneName: "长元音峰",
    order: 22,
    anchorWord: "boat",
    anchorZh: "小船",
    mnemonic: "水上漂小船 ō-ō-ō",
    imageFile: "anchor-boat.webp",
    imageUrl: "/assets/phonics/anchors/anchor-boat.webp",
    colorBg: "from-amber-100 to-sky-200",
    ipaSymbol: "/oʊ/",
    ipaSlug: "ow",
    academicName: "合尾双元音",
    voiced: true
  },
  {
    id: "or",
    letter: "or",
    zone: "r_controlled",
    zoneName: "r 音谷",
    order: 23,
    anchorWord: "horse",
    anchorZh: "小马",
    mnemonic: "骏马张大嘴巴 or-or-or",
    imageFile: "anchor-horse.webp",
    imageUrl: "/assets/phonics/anchors/anchor-horse.webp",
    colorBg: "from-orange-100 to-amber-200",
    ipaSymbol: "/ɔːr/",
    ipaSlug: "or",
    academicName: "半闭卷舌元音",
    voiced: true
  },
  {
    id: "p",
    letter: "p",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 24,
    anchorWord: "pig",
    anchorZh: "小猪",
    mnemonic: "小猪吹气泡泡砰 p-p-p",
    imageFile: "anchor-pig.webp",
    imageUrl: "/assets/phonics/anchors/anchor-pig.webp",
    colorBg: "from-pink-100 to-rose-200",
    ipaSymbol: "/p/",
    ipaSlug: "p",
    academicName: "双唇清塞音",
    voiced: false
  },
  {
    id: "qu",
    letter: "qu",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 25,
    anchorWord: "queen",
    anchorZh: "女王",
    mnemonic: "美丽女王快快快 qu-qu-qu",
    imageFile: "anchor-queen.webp",
    imageUrl: "/assets/phonics/anchors/anchor-queen.webp",
    colorBg: "from-purple-100 to-pink-200",
    ipaSymbol: "/kw/",
    ipaSlug: "qu",
    academicName: "圆唇软腭复辅音",
    voiced: false
  },
  {
    id: "r",
    letter: "r",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 26,
    anchorWord: "rabbit",
    anchorZh: "兔子",
    mnemonic: "小狮子低声吼 r-r-r",
    imageFile: "anchor-rabbit.webp",
    imageUrl: "/assets/phonics/anchors/anchor-rabbit.webp",
    colorBg: "from-rose-100 to-pink-200",
    ipaSymbol: "/r/",
    ipaSlug: "r",
    academicName: "后齿龈卷舌通音",
    voiced: true
  },
  {
    id: "s",
    letter: "s",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 27,
    anchorWord: "sun",
    anchorZh: "太阳",
    mnemonic: "小蛇晒太阳吐丝 s-s-s",
    imageFile: "anchor-sun-transparent.png",
    imageUrl: "/assets/phonics/anchors/anchor-sun-transparent.png",
    colorBg: "from-amber-100 to-yellow-200",
    ipaSymbol: "/s/",
    ipaSlug: "s",
    academicName: "齿龈清擦音",
    voiced: false
  },
  {
    id: "sh",
    letter: "sh",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 28,
    anchorWord: "ship",
    anchorZh: "轮船",
    mnemonic: "大轮船开动嘘嘘嘘 sh-sh-sh",
    imageFile: "anchor-ship.webp",
    imageUrl: "/assets/phonics/anchors/anchor-ship.webp",
    colorBg: "from-sky-100 to-blue-200",
    ipaSymbol: "/ʃ/",
    ipaSlug: "sh",
    academicName: "齿龈后清擦音",
    voiced: false
  },
  {
    id: "t",
    letter: "t",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 29,
    anchorWord: "tiger",
    anchorZh: "老虎",
    mnemonic: "小闹钟滴答响 t-t-t",
    imageFile: "anchor-tiger.webp",
    imageUrl: "/assets/phonics/anchors/anchor-tiger.webp",
    colorBg: "from-orange-100 to-amber-200",
    ipaSymbol: "/t/",
    ipaSlug: "t",
    academicName: "齿龈清塞音",
    voiced: false
  },
  {
    id: "th_unvoiced",
    letter: "th (清)",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 30,
    anchorWord: "thumb",
    anchorZh: "拇指",
    mnemonic: "咬住舌尖吹仙气 th-th-th",
    imageFile: "anchor-thumb.webp",
    imageUrl: "/assets/phonics/anchors/anchor-thumb.webp",
    colorBg: "from-emerald-100 to-teal-100",
    ipaSymbol: "/θ/",
    ipaSlug: "th",
    academicName: "齿间清擦音",
    voiced: false
  },
  {
    id: "th_voiced",
    letter: "th (浊)",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 31,
    anchorWord: "feather",
    anchorZh: "羽毛",
    mnemonic: "咬舌轻吹轻羽毛 th-th-th",
    imageFile: "anchor-feather.webp",
    imageUrl: "/assets/phonics/anchors/anchor-feather.webp",
    colorBg: "from-amber-100 to-orange-100",
    ipaSymbol: "/ð/",
    ipaSlug: "dh",
    academicName: "齿间浊擦音",
    voiced: true
  },
  {
    id: "u",
    letter: "u",
    zone: "short_vowels",
    zoneName: "短元音湾",
    order: 32,
    anchorWord: "umbrella",
    anchorZh: "雨伞",
    mnemonic: "撑开小雨伞呃呃呃 u-u-u",
    imageFile: "anchor-umbrella.webp",
    imageUrl: "/assets/phonics/anchors/anchor-umbrella.webp",
    colorBg: "from-purple-100 to-indigo-200",
    ipaSymbol: "/ʌ/",
    ipaSlug: "wedge",
    academicName: "后半开不圆唇元音",
    voiced: true
  },
  {
    id: "u_long",
    letter: "ū",
    zone: "long_vowels",
    zoneName: "长元音峰",
    order: 33,
    anchorWord: "boot",
    anchorZh: "靴子",
    mnemonic: "穿上长筒靴 ū-ū-ū",
    imageFile: "anchor-boot.webp",
    imageUrl: "/assets/phonics/anchors/anchor-boot.webp",
    colorBg: "from-purple-100 to-pink-200",
    ipaSymbol: "/uː/",
    ipaSlug: "u_long",
    academicName: "后闭圆唇长元音",
    voiced: true
  },
  {
    id: "ur",
    letter: "ur",
    zone: "r_controlled",
    zoneName: "r 音谷",
    order: 41,
    anchorWord: "fur",
    anchorZh: "毛皮",
    mnemonic: "小猫毛皮软乎乎 ur-ur-ur",
    imageFile: "anchor-cat.webp",
    imageUrl: "/assets/phonics/anchors/anchor-cat.webp",
    colorBg: "from-amber-100 to-rose-100",
    ipaSymbol: "/ɜːr/",
    ipaSlug: "er",
    academicName: "中卷舌元音",
    voiced: true
  },
  {
    id: "v",
    letter: "v",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 34,
    anchorWord: "van",
    anchorZh: "面包车",
    mnemonic: "面包车嘟嘟麻麻开 v-v-v",
    imageFile: "anchor-van.webp",
    imageUrl: "/assets/phonics/anchors/anchor-van.webp",
    colorBg: "from-yellow-100 to-amber-200",
    ipaSymbol: "/v/",
    ipaSlug: "v",
    academicName: "唇齿浊擦音",
    voiced: true
  },
  {
    id: "w",
    letter: "w",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 35,
    anchorWord: "whale",
    anchorZh: "鲸鱼",
    mnemonic: "大鲸鱼喷水哇哇哇 w-w-w",
    imageFile: "anchor-whale.webp",
    imageUrl: "/assets/phonics/anchors/anchor-whale.webp",
    colorBg: "from-teal-100 to-cyan-200",
    ipaSymbol: "/w/",
    ipaSlug: "w",
    academicName: "圆唇软腭近音",
    voiced: true
  },
  {
    id: "wh",
    letter: "wh",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 36,
    anchorWord: "wheel",
    anchorZh: "车轮",
    mnemonic: "小车轮转动呼呼转 wh-wh-wh",
    imageFile: "anchor-wheel.webp",
    imageUrl: "/assets/phonics/anchors/anchor-wheel.webp",
    colorBg: "from-cyan-100 to-sky-200",
    ipaSymbol: "/w/",
    ipaSlug: "wh",
    academicName: "双唇清辅音",
    voiced: false
  },
  {
    id: "x",
    letter: "x",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 37,
    anchorWord: "box",
    anchorZh: "箱子",
    mnemonic: "大箱子扣上克斯克斯 ks-ks-ks",
    imageFile: "anchor-box.webp",
    imageUrl: "/assets/phonics/anchors/anchor-box.webp",
    colorBg: "from-stone-100 to-amber-200",
    ipaSymbol: "/ks/",
    ipaSlug: "x",
    academicName: "塞擦复辅音",
    voiced: false
  },
  {
    id: "y",
    letter: "y",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 38,
    anchorWord: "yoyo",
    anchorZh: "悠悠球",
    mnemonic: "悠悠球弹跳耶耶耶 y-y-y",
    imageFile: "anchor-yoyo.webp",
    imageUrl: "/assets/phonics/anchors/anchor-yoyo.webp",
    colorBg: "from-emerald-100 to-green-200",
    ipaSymbol: "/j/",
    ipaSlug: "j",
    academicName: "硬腭近音",
    voiced: true
  },
  {
    id: "z",
    letter: "z",
    zone: "consonants",
    zoneName: "辅音岛",
    order: 39,
    anchorWord: "zebra",
    anchorZh: "斑马",
    mnemonic: "小斑马跑过滋滋响 z-z-z",
    imageFile: "anchor-zebra.webp",
    imageUrl: "/assets/phonics/anchors/anchor-zebra.webp",
    colorBg: "from-slate-100 to-stone-200",
    ipaSymbol: "/z/",
    ipaSlug: "z",
    academicName: "齿龈浊擦音",
    voiced: true
  }
];

// 映射索引字典
const ANCHOR_BY_ID = new Map<string, PhonicsAnchorItem>();
const ANCHOR_BY_SLUG = new Map<string, PhonicsAnchorItem>();
const ANCHOR_BY_IPA = new Map<string, PhonicsAnchorItem>();
const ANCHOR_BY_LETTER = new Map<string, PhonicsAnchorItem>();

PHONICS_ISLAND_39_ANCHORS.forEach((item) => {
  ANCHOR_BY_ID.set(item.id, item);
  if (!ANCHOR_BY_SLUG.has(item.ipaSlug.toLowerCase())) {
    ANCHOR_BY_SLUG.set(item.ipaSlug.toLowerCase(), item);
  }
  ANCHOR_BY_LETTER.set(item.letter.toLowerCase(), item);
  const cleanIpa = item.ipaSymbol.replace(/[\/\[\]]/g, "");
  if (!ANCHOR_BY_IPA.has(cleanIpa)) {
    ANCHOR_BY_IPA.set(cleanIpa, item);
  }
});

// 向下兼容接口
export interface PhonemeAnchor {
  id: string;
  symbol: string;
  anchorWord: string;
  anchorZh: string;
  mnemonic: string;
  emoji: string;
  imageUrl?: string;
  colorBg: string;
}

export function getPhonemeAnchor(idOrSlug: string): PhonemeAnchor {
  const clean = idOrSlug.replace(/[\/\[\]]/g, "").trim();
  const matched =
    ANCHOR_BY_ID.get(clean) ||
    ANCHOR_BY_IPA.get(clean) ||
    ANCHOR_BY_SLUG.get(clean.toLowerCase()) ||
    ANCHOR_BY_LETTER.get(clean.toLowerCase());

  if (matched) {
    return {
      id: matched.id,
      symbol: matched.ipaSymbol,
      anchorWord: matched.anchorWord,
      anchorZh: matched.anchorZh,
      mnemonic: matched.mnemonic,
      emoji: "🌟",
      imageUrl: matched.imageUrl,
      colorBg: matched.colorBg,
    };
  }

  return {
    id: clean,
    symbol: `/${clean}/`,
    anchorWord: clean,
    anchorZh: "发音通关",
    mnemonic: "跟着敢敢大声读",
    emoji: "🌟",
    colorBg: "from-amber-100 to-orange-100",
  };
}

export interface IslandBadge {
  id: string;
  name: string;
  title: string;
  zone: PhonicsIslandZone | "all";
  icon: string;
  badgeLevel: string;
  requiredCount: number;
  description: string;
  rewardStars: number;
}

export const PHONICS_ISLAND_BADGES: IslandBadge[] = [
  {
    id: "badge_consonants",
    name: "辅音小船长",
    title: "辅音岛大圆满",
    zone: "consonants",
    icon: "🎖️",
    badgeLevel: "铜盾进阶",
    requiredCount: 26,
    description: "成功征服辅音岛！掌握全部 26 个辅音拼读音素！",
    rewardStars: 50,
  },
  {
    id: "badge_short_vowels",
    name: "元音泉水守护者",
    title: "短元音湾大圆满",
    zone: "short_vowels",
    icon: "💧",
    badgeLevel: "银盾进阶",
    requiredCount: 5,
    description: "成功探索短元音湾！点亮 a, e, i, o, u 5 大清泉通关星！",
    rewardStars: 30,
  },
  {
    id: "badge_long_vowels",
    name: "长音攀登勇士",
    title: "长元音峰大圆满",
    zone: "long_vowels",
    icon: "🏔️",
    badgeLevel: "金盾进阶",
    requiredCount: 5,
    description: "成功登顶长元音峰！攻克 ā, ē, ī, ō, ū 5 大长音通关星！",
    rewardStars: 30,
  },
  {
    id: "badge_r_controlled",
    name: "卷舌森林探险家",
    title: "r 音谷大圆满",
    zone: "r_controlled",
    icon: "🌲",
    badgeLevel: "翡翠进阶",
    requiredCount: 3,
    description: "成功穿越 r 音谷！集齐 ar, er, or 3 大卷舌奇趣星！",
    rewardStars: 20,
  },
  {
    id: "badge_grand_master",
    name: "39拼读全岛大满贯大师",
    title: "通关岛至尊荣誉",
    zone: "all",
    icon: "👑",
    badgeLevel: "至尊殿堂",
    requiredCount: 39,
    description: "点亮全部 39 颗自然拼读通关星，晋升阳光桥顶级拼读小大师！",
    rewardStars: 100,
  },
];

export interface AnchorWordBlock {
  letters: string;
  sound: string;
}

// 39 个代表词的自然拼读积木预设拆解（专为 3~6 岁拼读直觉设计）
export const ANCHOR_WORD_BLOCKS: Record<string, AnchorWordBlock[]> = {
  moon: [{ letters: "m", sound: "m" }, { letters: "oo", sound: "uː" }, { letters: "n", sound: "n" }],
  sun: [{ letters: "s", sound: "s" }, { letters: "u", sound: "ʌ" }, { letters: "n", sound: "n" }],
  tiger: [{ letters: "t", sound: "t" }, { letters: "i", sound: "aɪ" }, { letters: "ger", sound: "ɡər" }],
  pig: [{ letters: "p", sound: "p" }, { letters: "i", sound: "ɪ" }, { letters: "g", sound: "ɡ" }],
  nose: [{ letters: "n", sound: "n" }, { letters: "o_e", sound: "oʊ" }, { letters: "s", sound: "z" }],
  dog: [{ letters: "d", sound: "d" }, { letters: "o", sound: "ɔ" }, { letters: "g", sound: "ɡ" }],
  goat: [{ letters: "g", sound: "ɡ" }, { letters: "oa", sound: "oʊ" }, { letters: "t", sound: "t" }],
  cat: [{ letters: "c", sound: "k" }, { letters: "a", sound: "æ" }, { letters: "t", sound: "t" }],
  hat: [{ letters: "h", sound: "h" }, { letters: "a", sound: "æ" }, { letters: "t", sound: "t" }],
  rabbit: [{ letters: "r", sound: "r" }, { letters: "a", sound: "æ" }, { letters: "bbit", sound: "bɪt" }],
  fish: [{ letters: "f", sound: "f" }, { letters: "i", sound: "ɪ" }, { letters: "sh", sound: "ʃ" }],
  ball: [{ letters: "b", sound: "b" }, { letters: "all", sound: "ɔːl" }],
  lion: [{ letters: "l", sound: "l" }, { letters: "i", sound: "aɪ" }, { letters: "on", sound: "ən" }],
  juice: [{ letters: "j", sound: "dʒ" }, { letters: "ui", sound: "uː" }, { letters: "ce", sound: "s" }],
  van: [{ letters: "v", sound: "v" }, { letters: "a", sound: "æ" }, { letters: "n", sound: "n" }],
  whale: [{ letters: "wh", sound: "w" }, { letters: "a_e", sound: "eɪ" }, { letters: "le", sound: "l" }],
  box: [{ letters: "b", sound: "b" }, { letters: "o", sound: "ɔ" }, { letters: "x", sound: "ks" }],
  yoyo: [{ letters: "yo", sound: "joʊ" }, { letters: "yo", sound: "joʊ" }],
  zebra: [{ letters: "z", sound: "z" }, { letters: "e", sound: "iː" }, { letters: "bra", sound: "brə" }],
  queen: [{ letters: "qu", sound: "kw" }, { letters: "ee", sound: "iː" }, { letters: "n", sound: "n" }],
  ship: [{ letters: "sh", sound: "ʃ" }, { letters: "i", sound: "ɪ" }, { letters: "p", sound: "p" }],
  chair: [{ letters: "ch", sound: "tʃ" }, { letters: "air", sound: "ɛər" }],
  feather: [{ letters: "f", sound: "f" }, { letters: "ea", sound: "ɛ" }, { letters: "ther", sound: "ðər" }],
  thumb: [{ letters: "th", sound: "θ" }, { letters: "u", sound: "ʌ" }, { letters: "mb", sound: "m" }],
  ring: [{ letters: "r", sound: "r" }, { letters: "i", sound: "ɪ" }, { letters: "ng", sound: "ŋ" }],
  wheel: [{ letters: "wh", sound: "w" }, { letters: "ee", sound: "iː" }, { letters: "l", sound: "l" }],
  apple: [{ letters: "a", sound: "æ" }, { letters: "pp", sound: "p" }, { letters: "le", sound: "l" }],
  egg: [{ letters: "e", sound: "ɛ" }, { letters: "gg", sound: "ɡ" }],
  igloo: [{ letters: "i", sound: "ɪ" }, { letters: "g", sound: "ɡ" }, { letters: "loo", sound: "luː" }],
  orange: [{ letters: "o", sound: "ɔ" }, { letters: "ran", sound: "rɪn" }, { letters: "ge", sound: "dʒ" }],
  umbrella: [{ letters: "u", sound: "ʌ" }, { letters: "m", sound: "m" }, { letters: "bre", sound: "bre" }, { letters: "lla", sound: "lə" }],
  cake: [{ letters: "c", sound: "k" }, { letters: "a_e", sound: "eɪ" }, { letters: "k", sound: "k" }],
  tree: [{ letters: "t", sound: "t" }, { letters: "r", sound: "r" }, { letters: "ee", sound: "iː" }],
  ice: [{ letters: "i_e", sound: "aɪ" }, { letters: "ce", sound: "s" }],
  boat: [{ letters: "b", sound: "b" }, { letters: "oa", sound: "oʊ" }, { letters: "t", sound: "t" }],
  boot: [{ letters: "b", sound: "b" }, { letters: "oo", sound: "uː" }, { letters: "t", sound: "t" }],
  her: [{ letters: "h", sound: "h" }, { letters: "er", sound: "ɜːr" }],
  unicorn: [{ letters: "u", sound: "juː" }, { letters: "ni", sound: "nɪ" }, { letters: "corn", sound: "kɔːrn" }],
  car: [{ letters: "c", sound: "k" }, { letters: "ar", sound: "ɑːr" }],
  fern: [{ letters: "f", sound: "f" }, { letters: "er", sound: "ɜːr" }, { letters: "n", sound: "n" }],
  bird: [{ letters: "b", sound: "b" }, { letters: "ir", sound: "ɜːr" }, { letters: "d", sound: "d" }],
  fur: [{ letters: "f", sound: "f" }, { letters: "ur", sound: "ɜːr" }],
  horse: [{ letters: "h", sound: "h" }, { letters: "or", sound: "ɔːr" }, { letters: "se", sound: "s" }],
};

export const getAnchorBlocks = (word: string): AnchorWordBlock[] => {
  const clean = word.toLowerCase().trim();
  if (ANCHOR_WORD_BLOCKS[clean]) return ANCHOR_WORD_BLOCKS[clean];
  return clean.split("").map((c) => ({ letters: c, sound: c }));
};

