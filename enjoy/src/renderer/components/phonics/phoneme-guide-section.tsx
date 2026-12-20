import React, { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Volume2Icon,
  ExternalLinkIcon,
  RocketIcon,
} from "lucide-react";
import {
  Button,
  Separator,
} from "@renderer/components/ui";
import {
  PhonicsAnchorItem,
} from "@renderer/lib/phoneme-anchors";
import {
  PHONEME_COACHING_GUIDES,
  playStandardTts,
} from "@renderer/lib/phonetics-coach";
import {
  getDecodableWordsForIpaSlug,
  getDecodableWordsForGrapheme,
  displayPhonicsToken,
  PhonicsWord,
} from "@renderer/lib/open-phonics-service";
import { PhonicsWordBlendingModal } from "@renderer/components/phonics/phonics-word-blending-modal";

function useCoachingGuide(anchor: PhonicsAnchorItem) {
  return useMemo(() => {
    const clean = anchor.ipaSymbol.replace(/[\/\[\]]/g, "");
    return (
      PHONEME_COACHING_GUIDES[clean] ||
      PHONEME_COACHING_GUIDES[anchor.ipaSlug] ||
      PHONEME_COACHING_GUIDES[anchor.id]
    );
  }, [anchor]);
}

export function PhonemeGuideCard({ anchor }: { anchor: PhonicsAnchorItem }) {
  const coachingGuide = useCoachingGuide(anchor);
  return (
          <div className="p-5 sm:p-6 rounded-3xl bg-card border-2 border-border shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="size-16 rounded-[14px] bg-[#0F7B7A] text-white flex flex-col items-center justify-center font-black shadow-xs">
                  <span className="text-2xl font-mono">{anchor.letter}</span>
                  <span className="text-[10px] opacity-90">{anchor.ipaSymbol}</span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-black text-foreground">
                      {anchor.anchorWord} · {anchor.anchorZh}
                    </h2>
                  </div>
                </div>
              </div>

            </div>

            <Separator />

            {/* 专业发音指导锦囊 */}
            <div className="space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <span className="font-black text-foreground shrink-0">👅 口腔口型:</span>
                <span className="text-muted-foreground font-medium">
                  {coachingGuide?.mouthShape || "自然张开发音部位，注意唇齿配合"}
                </span>
              </div>
            </div>
          </div>
  );
}

export function PhonemeParentTips({ anchor }: { anchor: PhonicsAnchorItem }) {
  const coachingGuide = useCoachingGuide(anchor);
  return (
    <div className="p-5 sm:p-6 rounded-[20px] bg-[#F3FAF8] border border-[#D3E4DE] space-y-3">
      <h3 className="text-sm font-black text-[#123B3C]">辅导提示</h3>
      <div className="space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <span className="font-black text-[#123B3C] shrink-0">辅导要点:</span>
                <span className="text-[#4E6B69] font-medium">
                  {coachingGuide?.tip || anchor.mnemonic}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="font-black text-[#D9553F] shrink-0">易错提醒:</span>
                <span className="text-[#D9553F] font-medium">
                  {coachingGuide?.mistake || "注意声带是否误振动或发成汉语拼音相似音"}
                </span>
              </div>
      </div>
    </div>
  );
}

export function PhonemeLinkageCard({ anchor }: { anchor: PhonicsAnchorItem }) {
  const [decodableWords, setDecodableWords] = useState<PhonicsWord[]>([]);
  const [linkageLoaded, setLinkageLoaded] = useState(false);
  const [activeBlendingWord, setActiveBlendingWord] = useState<PhonicsWord | null>(null);

  useEffect(() => {
    let mounted = true;
    setLinkageLoaded(false);
    const GRAPHEME_ANCHORS = new Set(["qu", "x", "wh"]);
    const fetcher = GRAPHEME_ANCHORS.has(anchor.id)
      ? getDecodableWordsForGrapheme(anchor.id, 16)
      : getDecodableWordsForIpaSlug(anchor.ipaSlug, 16);
    fetcher
      .then((words) => {
        if (mounted) setDecodableWords(words);
      })
      .catch(() => {
        if (mounted) setDecodableWords([]);
      })
      .finally(() => {
        if (mounted) setLinkageLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, [anchor.id, anchor.ipaSlug]);

  // 加载完仍无联动词：整卡隐藏，不留永久「加载中…」（th 清音卡实测）
  if (linkageLoaded && decodableWords.length === 0) return null;

  return (
    <div>
          {/* 🔗 与 1236 拼读练习词库联动推荐专区 */}
          <div className="p-4 sm:p-5 rounded-[20px] bg-white dark:bg-card border border-[#D3E4DE] shadow-none">
            <h3 className="text-sm font-black text-[#123B3C] dark:text-foreground mb-3">
              练习词
            </h3>
            {/* 联动单词积木卡片列表 */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {decodableWords.slice(0, 9).map((w) => {
                return (
                <div
                  key={w.word}
                  className="p-2.5 rounded-[14px] bg-[#F3FAF8] dark:bg-slate-900/50 border border-[#D3E4DE] hover:border-[#0F7B7A] transition-all flex flex-col justify-between group select-none"
                >
                  <div className="flex items-center justify-end mb-0.5">
                    <button
                      type="button"
                      onClick={() => playStandardTts(w.word)}
                      aria-label={`播放练习词 ${w.word}`}
                      title="点击发音"
                      className="min-h-[44px] min-w-[44px] rounded-full bg-white hover:bg-[#E7F2EF] text-[#0F7B7A] border border-[#D3E4DE] flex items-center justify-center transition-all cursor-pointer"
                    >
                      <Volume2Icon className="size-4" />
                    </button>
                  </div>

                  {/* 单词与音素拆解 */}
                  <div className="text-center my-0.5">
                    <div className="text-lg font-black font-mono text-[#123B3C] dark:text-foreground group-hover:text-[#0F7B7A] transition-colors">
                      {w.word}
                    </div>
                    <div className="text-xs font-mono font-semibold text-[#4E6B69]">
                      {w.sounds.map(displayPhonicsToken).join(" - ")}
                    </div>
                  </div>

                  {/* 火箭滑读按钮 */}
                  <button
                    type="button"
                    onClick={() => setActiveBlendingWord(w)}
                    className="w-full min-h-[44px] mt-1.5 py-2 rounded-[10px] bg-[#E7F2EF] hover:bg-[#0F7B7A] text-[#0A5E5D] hover:text-white border border-[#D3E4DE] text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <RocketIcon className="size-3.5" />
                    <span>火箭滑读</span>
                  </button>
                </div>
                );
              })}

              {!linkageLoaded && decodableWords.length === 0 && (
                <div className="col-span-full py-8 text-center text-xs text-[#4E6B69] font-semibold">
                  加载中…
                </div>
              )}
            </div>
          </div>

      {/* 火箭滑读弹窗 */}
      <PhonicsWordBlendingModal
        word={activeBlendingWord}
        open={Boolean(activeBlendingWord)}
        onOpenChange={(open) => {
          if (!open) setActiveBlendingWord(null);
        }}
      />
    </div>
  );
}
