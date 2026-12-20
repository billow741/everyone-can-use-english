import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Layers, Music } from "lucide-react";
import { ALL_39_PHONEMES, getPhonemeMasteryMap } from "@renderer/lib/phoneme-data";
import { getRecommendedNextPhoneme } from "@renderer/lib/phonics-route-config";
import { getScopedKey } from "@renderer/lib/phoneme-cloud-sync";

// 自然拼读目录页（2026-12-20 Roger 定版）：三阶段等大入口，
// 字母歌 / 音素卡 / 词族不再串在字母歌页底，各页只做自己。
export default function PhonicsIndex() {
  const { alphaIdx, phonemeDone, familyDone, next } = useMemo(() => {
    let alphaIdx: number | null = null;
    try {
      const raw = localStorage.getItem("alphabet_song_last_index");
      if (raw != null) {
        const n = parseInt(raw, 10);
        if (Number.isFinite(n) && n >= 0 && n < 26) alphaIdx = n;
      }
    } catch {}
    const mastery = getPhonemeMasteryMap();
    const phonemeDone = ALL_39_PHONEMES.filter((p) => !!mastery[p.slug]).length;
    let familyDone = 0;
    try {
      const map = JSON.parse(
        localStorage.getItem(getScopedKey("sunnybridge_family_progress_v1")) || "{}"
      );
      familyDone = Object.values(map).filter(
        (v: any) => v && v.status === "learned"
      ).length;
    } catch {}
    return {
      alphaIdx,
      phonemeDone,
      familyDone,
      next: getRecommendedNextPhoneme(mastery),
    };
  }, []);

  const alphaLetter =
    alphaIdx == null ? null : `${"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[alphaIdx]}${"abcdefghijklmnopqrstuvwxyz"[alphaIdx]}`;

  const suggestion =
    alphaIdx == null
      ? { label: "字母歌 · 从 Aa 开始", to: "/phonics/alphabet-song" }
      : next
        ? {
            label: `音素卡 · ${next.letter} ${next.ipaSymbol}（${next.anchorWord}）`,
            to: `/phonemes/${next.ipaSlug}?anchor=${next.id}`,
          }
        : { label: "词族练习 · 五步拼读", to: "/families" };

  const entries = [
    {
      n: 1,
      name: "字母歌",
      desc: "26 个字母 · 逐个跟唱",
      progress: alphaLetter ? `上次练到 ${alphaLetter} · ${(alphaIdx ?? 0) + 1}/26` : "还没开始",
      pct: alphaIdx == null ? 0 : ((alphaIdx + 1) / 26) * 100,
      to: "/phonics/alphabet-song",
      testid: "phonics-entry-alphabet",
      Icon: Music,
    },
    {
      n: 2,
      name: "音素卡",
      desc: "39 个音素 · 随时点听",
      progress: `已达标 ${phonemeDone}/39`,
      pct: (phonemeDone / 39) * 100,
      to: "/phonemes",
      testid: "phonics-entry-phonemes",
      Icon: Layers,
    },
    {
      n: 3,
      name: "词族练习",
      desc: "82 个词族 · 五步拼读",
      progress: `已完成 ${familyDone}/82`,
      pct: (familyDone / 82) * 100,
      to: "/families",
      testid: "phonics-entry-families",
      Icon: BookOpen,
    },
  ];

  return (
    <div className="min-h-full px-4 pt-4 sm:py-6 pb-44 min-[1280px]:pb-8 lg:px-8 max-w-5xl mx-auto space-y-4">
      <h1 className="text-xl sm:text-2xl font-bold text-[#123B3C] dark:text-foreground">
        自然拼读
      </h1>

      <Link
        to={suggestion.to}
        data-testid="phonics-suggested-next"
        className="block rounded-[20px] bg-[#0F7B7A] text-white p-4 sm:p-5 focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-[3px]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold opacity-80">建议下一步</p>
            <p className="text-base sm:text-lg font-bold truncate">{suggestion.label}</p>
          </div>
          <ArrowRight aria-hidden="true" className="size-6 shrink-0" />
        </div>
      </Link>

      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        {entries.map(({ n, name, desc, progress, pct, to, testid, Icon }) => (
          <Link
            key={testid}
            to={to}
            data-testid={testid}
            className="block rounded-[20px] focus-visible:outline-2 focus-visible:outline-[#0F7B7A] focus-visible:outline-offset-[3px]"
          >
            <article className="h-full rounded-[20px] bg-white dark:bg-card border border-[#D3E4DE] hover:border-[#0F7B7A]/60 hover:bg-[#F3FAF8] p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(18,59,60,0.04),0_4px_12px_rgba(18,59,60,0.05)] transition-all">
              <div className="flex items-center gap-3">
                <span className="size-8 rounded-full bg-[#0F7B7A] text-white text-sm font-bold flex items-center justify-center shrink-0">
                  {n}
                </span>
                <Icon aria-hidden="true" className="size-5 text-[#0F7B7A] shrink-0" />
                <h2 className="text-base font-bold text-[#123B3C] dark:text-foreground">
                  {name}
                </h2>
                <ArrowRight aria-hidden="true" className="size-5 text-[#8AA8A5] ml-auto shrink-0" />
              </div>
              <p className="text-sm text-[#4E6B69] dark:text-muted-foreground">{desc}</p>
              <div className="h-1.5 rounded-full bg-[#E7F2EF] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#F5B84E]"
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              <p className="text-xs font-semibold text-[#4E6B69] dark:text-muted-foreground">
                {progress}
              </p>
            </article>
          </Link>
        ))}
      </div>
    </div>
  );
}
