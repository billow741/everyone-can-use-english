import React, { useState, useMemo, useEffect } from "react";
import { PHONICS_ISLAND_39_ANCHORS } from "@renderer/lib/phoneme-anchors";
import {
  getPhonemeMasteryMap,
  subscribePhonemeMastery,
  fetchPhonemesCloudProgress,
} from "@renderer/lib/phoneme-data";
import { countDecodableWithMastered } from "@renderer/lib/open-phonics-service";
import {
  getPhonemeUserId,
  getPhonemeAuthHeaders,
  getScopedKey,
} from "@renderer/lib/phoneme-cloud-sync";
import {
  EVIDENCE_STAR_MIN_ATTEMPTS,
  EVIDENCE_STAR_MAX_ERROR_RATE,
} from "@renderer/lib/level-registry";
import {
  getEvents,
  WORD_EXPOSURE_STORAGE_KEY,
} from "@renderer/lib/learning-events";
import { getClearCounts } from "@renderer/lib/clear-counts";

export default function ParentDashboardSection() {
  const [masteryMap, setMasteryMap] = useState<Record<string, boolean>>(() =>
    getPhonemeMasteryMap()
  );
  const [decodableCount, setDecodableCount] = useState<number | null>(null);
  const [evidenceStats, setEvidenceStats] = useState<any[]>([]);

  useEffect(() => {
    const unsub = subscribePhonemeMastery((state) => {
      setMasteryMap(state.masteryMap);
    });
    fetchPhonemesCloudProgress().then((state) => {
      setMasteryMap(state.masteryMap);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let mounted = true;
    try {
      const uid = getPhonemeUserId();
      const apiBase =
        typeof window !== "undefined" && window.location.origin.includes("sunnybridge.qzz.io")
          ? ""
          : "https://app.sunnybridge.qzz.io";
      const headers = getPhonemeAuthHeaders(uid);
      fetch(`${apiBase}/api/v1/pronunciation/phoneme-stats?user_id=${encodeURIComponent(uid)}`, {
        headers,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (mounted && data?.phonemes && Array.isArray(data.phonemes)) {
            setEvidenceStats(data.phonemes);
          }
        })
        .catch(() => {});
    } catch {}
    return () => {
      mounted = false;
    };
  }, []);

  const evidenceMap = useMemo(() => {
    const m = new Map<string, any>();
    for (const s of evidenceStats) {
      if (s && s.phoneme) {
        const raw = String(s.phoneme).toLowerCase().trim();
        m.set(raw, s);
        m.set(raw.replace(/[\/\[\]]/g, ""), s);
      }
    }
    return m;
  }, [evidenceStats]);

  // 轨 1：自评计数（孩子/家长手动点亮，不与证据/曝光混算）
  const selfRatedAnchors = useMemo(() => {
    return PHONICS_ISLAND_39_ANCHORS.filter(
      (p) => masteryMap[p.id] || (p.ipaSlug && masteryMap[p.ipaSlug])
    );
  }, [masteryMap]);
  const selfRatedCount = selfRatedAnchors.length;

  // 轨 2：证据计数（系统评测 ≥5 次且错误率 ≤50%）
  const { evidenceLitCount, evidenceInProgressCount } = useMemo(() => {
    let lit = 0;
    let inProg = 0;
    for (const item of PHONICS_ISLAND_39_ANCHORS) {
      const cleanIpa = item.ipaSymbol.replace(/[\/\[\]]/g, "").toLowerCase().trim();
      const slug = (item.ipaSlug || "").toLowerCase().trim();
      const id = (item.id || "").toLowerCase().trim();
      const stat = evidenceMap.get(cleanIpa) || evidenceMap.get(slug) || evidenceMap.get(id);
      const attempts = stat?.attempts ?? 0;
      const errorRate = stat?.error_rate ?? 0;
      if (attempts >= EVIDENCE_STAR_MIN_ATTEMPTS && errorRate <= EVIDENCE_STAR_MAX_ERROR_RATE) {
        lit++;
      } else if (attempts > 0) {
        inProg++;
      }
    }
    return {
      evidenceLitCount: lit,
      evidenceInProgressCount: inProg,
    };
  }, [evidenceMap]);

  // 轨 3：曝光计数（学习事件 / 评测尝试 / 通关练习 / 词级曝光，严格读现有真实数据，无数据即为 0）
  const { exposedPhonemeCount, totalExposureInteractions, exposedWordsCount } = useMemo(() => {
    const events = getEvents();
    const clearCounts = getClearCounts();
    let wordExpCount = 0;
    try {
      const raw = localStorage.getItem(getScopedKey(WORD_EXPOSURE_STORAGE_KEY));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          wordExpCount = Object.values(parsed).filter(
            (r: any) => r && Number(r.exposures || r.seen || 0) > 0
          ).length;
        }
      }
    } catch {}

    const eventPhonemes = new Set<string>();
    for (const e of events) {
      if (e.phoneme) eventPhonemes.add(e.phoneme.toLowerCase().trim());
    }

    let exposedAnchors = 0;
    let apiAttemptsTotal = 0;
    let clearTotal = 0;
    for (const item of PHONICS_ISLAND_39_ANCHORS) {
      const cleanIpa = item.ipaSymbol.replace(/[\/\[\]]/g, "").toLowerCase().trim();
      const slug = (item.ipaSlug || "").toLowerCase().trim();
      const id = (item.id || "").toLowerCase().trim();
      const stat = evidenceMap.get(cleanIpa) || evidenceMap.get(slug) || evidenceMap.get(id);
      const attempts = stat?.attempts ?? 0;
      const clearN = clearCounts.phonemes[item.ipaSlug || item.id] || 0;
      apiAttemptsTotal += attempts;
      clearTotal += clearN;
      const hasEvent =
        eventPhonemes.has(id) || eventPhonemes.has(slug) || eventPhonemes.has(cleanIpa);
      if (attempts > 0 || clearN > 0 || hasEvent) {
        exposedAnchors++;
      }
    }

    return {
      exposedPhonemeCount: exposedAnchors,
      totalExposureInteractions: events.length + apiAttemptsTotal + clearTotal,
      exposedWordsCount: wordExpCount,
    };
  }, [evidenceMap]);


  useEffect(() => {
    let mounted = true;
    const slugs = new Set(selfRatedAnchors.map((a) => a.ipaSlug));
    countDecodableWithMastered(slugs).then((n) => {
      if (mounted) setDecodableCount(n);
    });
    return () => {
      mounted = false;
    };
  }, [selfRatedAnchors]);


  return (
    <div
      data-testid="parent-dashboard-section"
      className="mt-6 rounded-[20px] border border-trust-blue/20 bg-white dark:bg-card p-4 sm:p-5 space-y-4 shadow-none"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap px-3.5 py-2.5 rounded-[12px] bg-trust-blue text-white">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-white">学情报告摘要</span>
          <span className="text-[11px] text-white/85 font-normal">
            自评、证据、接触三轨分计，客观反映真实掌握度。
          </span>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded bg-white/15 text-white/95 whitespace-nowrap">
          三轨分计
        </span>
      </div>

      {/* 三轨分开计数 + 可拼读词量（空态/有数据均分轨透明展示） */}
      <div
        data-testid="parent-three-tracks-grid"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
      >
        <div
          data-testid="track-card-self"
          className="p-3 rounded-[12px] bg-trust-blue/5 border border-trust-blue/20 text-center"
        >
          <div className="text-[11px] font-bold text-trust-blue">自评星（手动）</div>
          <div className="text-lg font-bold text-[#123B3C] font-mono tabular-nums mt-0.5">
            {selfRatedCount} / 39
          </div>
          <div className="text-[10px] text-[#4E6B69]">手动点亮</div>
        </div>

        <div
          data-testid="track-card-evidence"
          className="p-3 rounded-[12px] bg-trust-blue/5 border border-trust-blue/20 text-center"
        >
          <div className="text-[11px] font-bold text-trust-blue">证据星（系统）</div>
          <div className="text-lg font-bold text-[#123B3C] font-mono tabular-nums mt-0.5">
            {evidenceLitCount} / 39
          </div>
          <div className="text-[10px] text-[#4E6B69]">
            ≥{EVIDENCE_STAR_MIN_ATTEMPTS}次且错误率≤50%
            {evidenceInProgressCount > 0 ? ` · ${evidenceInProgressCount}音在练` : ""}
          </div>
        </div>

        <div
          data-testid="track-card-exposure"
          className="p-3 rounded-[12px] bg-trust-blue/5 border border-trust-blue/20 text-center"
        >
          <div className="text-[11px] font-bold text-trust-blue">学习曝光（接触）</div>
          <div className="text-lg font-bold text-[#123B3C] font-mono tabular-nums mt-0.5">
            {exposedPhonemeCount} / 39
          </div>
          <div className="text-[10px] text-[#4E6B69]">
            互动 {totalExposureInteractions} 次 · {exposedWordsCount} 词
          </div>
        </div>

        <div
          data-testid="track-card-decodable"
          className="p-3 rounded-[12px] bg-trust-blue/5 border border-trust-blue/20 text-center"
        >
          <div className="text-[11px] font-bold text-trust-blue">可拼读词量</div>
          <div className="text-lg font-bold text-[#123B3C] font-mono tabular-nums mt-0.5">
            {decodableCount === null ? "…" : decodableCount}
          </div>
          <div className="text-[10px] text-[#4E6B69]">按自评音素从 1,236 词库测算</div>
        </div>
      </div>

      {/* 敢敢圆形头像落款 */}
      <div className="pt-2 flex items-center justify-between gap-2 flex-wrap border-t border-[#D3E4DE] text-xs text-[#4E6B69]">
        <div className="flex items-center gap-2">
          <img
            src="/assets/qiaobao_sunny240.png"
            alt="敢敢"
            className="size-6 rounded-full object-cover border border-[#D3E4DE]"
          />
          <span className="font-bold text-trust-blue">SunnyBridge 伴学指南</span>
        </div>
        <span className="text-[11px]">坚持每日 8 分钟，拼读能力稳步积累</span>
      </div>
    </div>
  );
}
