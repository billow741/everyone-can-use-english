import { useIsDesktop } from "@renderer/hooks";
import { DesktopDialogues } from "@renderer/components/desktop";
import { DiagnosticTestCard } from "@renderer/components/levels/diagnostic-test-card";
import React, { useEffect, useState, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@renderer/components/ui";
import { useCardStagger } from "@renderer/lib/motion";
import {
  ArrowLeftIcon,
  SparklesIcon,
  StarIcon,
  ChevronRightIcon,
  MessageCircleIcon,
  ClockIcon,
} from "lucide-react";
import {
  getDialoguePack,
  getDialogueProgress,
  subscribeDialogueProgress,
  DialoguePack,
  DialogueProgressMap,
} from "@renderer/lib/dialogue-service";
import {
  CLEAR_COUNTS_EVENT,
  getClearCounts,
  medalTierFor,
  MEDAL_EMOJI,
} from "@renderer/lib/clear-counts";
import { mapDialogueLevel } from "@renderer/lib/level-registry";
import {
  DIALOGUE_LEGEND_TEXT,
  DIALOGUE_LEVEL_GROUPS,
  estimateDialogueMinutes,
  findContinueLearningTarget,
  formatDialoguePartLabel,
  getThemeIcon,
  groupLessonsByLevel,
} from "./dialogue-list-helpers";
import { DialogueReviewEntry } from "./dialogue-review-entry";

export default function DialoguesIndex() {
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const [pack, setPack] = useState<DialoguePack | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearCounts, setClearCounts] = useState(() => getClearCounts());
  const [selectedLevel, setSelectedLevel] = useState<string>("all");
  const [progress, setProgress] = useState<DialogueProgressMap>(() =>
    getDialogueProgress()
  );
  const lessonsContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    getDialoguePack()
      .then((data) => {
        if (mounted) {
          setPack(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err?.message || "加载课包失败");
          setLoading(false);
        }
      });

    const unsub = subscribeDialogueProgress((newProgress) => {
      if (mounted) {
        setProgress(newProgress);
      }
    });

    const refreshClearCounts = () => {
      if (mounted) {
        setClearCounts(getClearCounts());
      }
    };
    window.addEventListener(CLEAR_COUNTS_EVENT, refreshClearCounts);
    window.addEventListener("storage", refreshClearCounts);

    return () => {
      mounted = false;
      unsub();
      window.removeEventListener(CLEAR_COUNTS_EVENT, refreshClearCounts);
      window.removeEventListener("storage", refreshClearCounts);
    };
  }, []);

  // 统一按梯度分组（入门 / 进阶 / 挑战）；主题信息保留在课卡上
  const groupedLessons = useMemo(() => {
    if (!pack?.lessons) return [];
    const byLevel = groupLessonsByLevel(pack.lessons);
    return DIALOGUE_LEVEL_GROUPS.filter(
      (g) => selectedLevel === "all" || selectedLevel === g.key
    )
      .map((g) => ({
        ...g,
        lessons: byLevel[g.key],
      }))
      .filter((g) => g.lessons.length > 0);
  }, [pack, selectedLevel]);

  // 最近有进度且未完成的课（「继续学习」卡数据源）
  const continueTarget = useMemo(() => {
    if (!pack?.lessons) return null;
    return findContinueLearningTarget(pack.lessons, progress);
  }, [pack, progress]);

  useCardStagger(lessonsContainerRef, ".dialogue-lesson-card", [
    loading,
    selectedLevel,
    groupedLessons.length,
  ]);

  // 统计已通关数与总星数
  const stats = useMemo(() => {
    if (!pack?.lessons) return { completed: 0, totalStars: 0 };
    let completed = 0;
    let totalStars = 0;
    for (const lesson of pack.lessons) {
      const prog = progress[lesson.lessonId];
      if (prog && prog.stars > 0) {
        completed += 1;
        totalStars += prog.stars;
      }
    }
    return { completed, totalStars };
  }, [pack, progress]);

  const levelCounts = useMemo(() => {
    const counts = { all: 0, a1: 0, a2: 0, b1: 0 };
    if (!pack?.lessons) return { all: 16, a1: 6, a2: 5, b1: 5 };
    counts.all = pack.lessons.length;
    for (const l of pack.lessons) {
      const lvl = mapDialogueLevel(l.level);
      if (lvl === "a1") counts.a1 += 1;
      else if (lvl === "a2") counts.a2 += 1;
      else if (lvl === "b1") counts.b1 += 1;
    }
    return counts;
  }, [pack]);

  if (isDesktop) {
    return <DesktopDialogues />;
  }

  return (
    <div className="min-h-full w-full bg-canvas pb-36 min-[1280px]:pb-12 text-[#123B3C]">
      {/* 顶部导航与问候 */}
      <div className="sticky top-0 z-20 border-b border-[#D3E4DE] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/")}
            className="flex items-center gap-1.5 font-bold text-[#4E6B69] hover:bg-[#E7F2EF] hover:text-[#123B3C]"
          >
            <ArrowLeftIcon className="size-4" />
            <span>返回首页</span>
          </Button>

          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 rounded-full border border-[#D3E4DE] bg-[#F3FAF8] px-3 py-1 text-xs font-black text-[#123B3C]">
              <StarIcon className="size-3.5 text-[#0F7B7A]" />
              <span>获得 {stats.totalStars} 星</span>
            </span>
            <span className="rounded-full border border-[#D3E4DE] bg-white px-3 py-1 text-xs font-black text-[#4E6B69]">
              已完成 {stats.completed} / {pack?.lessons?.length || 16} 课
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 space-y-6">
        {/* 顶部 Hero 卡片（与桌面端海洋青视觉语言一致） */}
        <div className="relative overflow-hidden rounded-[20px] border border-[#D3E4DE] bg-[#E7F2EF] p-5 sm:p-8 shadow-none">
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4 sm:gap-5">
              <img
                src="/assets/gangan/gangan_avatar240.png"
                alt="敢敢"
                className="size-16 sm:size-20 rounded-full border-2 border-white bg-white p-1 shadow-xs shrink-0 object-cover"
              />
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-black text-[#123B3C] tracking-tight">
                    情景对话 · {pack?.lessons?.length || 16} 课五步会话
                  </h1>
                  <span className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-0.5 rounded-full bg-[#0F7B7A]/12 text-[#0A5E5D] border border-[#0F7B7A]/35 whitespace-nowrap shrink-0">
                    <SparklesIcon className="size-3 text-[#0F7B7A]" />
                    五步练习
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-[#4E6B69] leading-relaxed max-w-xl">
                  情景导入 → 听对话 → 逐句精学 → 角色扮演 → 小结。每课围绕日常情景，从听到说逐步练习。
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 状态处理 */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
            <div className="size-12 animate-spin rounded-full border-4 border-[#0F7B7A] border-t-transparent" />
            <p className="text-sm font-bold text-[#4E6B69]">
              正在加载对话课…
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-3xl border-2 border-rose-200 bg-rose-50 p-6 text-center space-y-3">
            <p className="text-sm font-bold text-rose-800">{error}</p>
            <Button
              size="sm"
              onClick={() => window.location.reload()}
              className="bg-rose-500 hover:bg-rose-600 text-white rounded-md"
            >
              刷新重试
            </Button>
          </div>
        )}

        {/* 继续学习卡（Hero 下、筛选上；无进行中课时不显示、不占位） */}
        {!loading && !error && continueTarget && (() => {
          const partLabel = formatDialoguePartLabel(continueTarget.lesson);
          return (
            <Link
              to={`/dialogues/${continueTarget.lesson.lessonId}`}
              data-testid="dialogue-continue-card"
              className="group flex items-center gap-3.5 rounded-[20px] border border-[#D3E4DE] bg-white p-4 sm:p-5 transition-all hover:border-[#0F7B7A] hover:shadow-sm"
            >
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[#D3E4DE] bg-[#E7F2EF] text-2xl"
              >
                {getThemeIcon(continueTarget.lesson.theme)}
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-black text-[#0F7B7A]">
                    继续学习
                  </span>
                  <span className="text-[11px] font-bold text-[#4E6B69] tabular-nums">
                    已练 {continueTarget.practiced}/{continueTarget.totalLines} 句
                  </span>
                </div>
                <div className="truncate text-sm sm:text-base font-black text-[#123B3C] group-hover:text-[#0F7B7A] transition-colors">
                  {continueTarget.lesson.sceneZh}
                  {partLabel ? `（${partLabel}）` : ""}
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#E7F2EF]">
                  <div
                    className="h-full rounded-full bg-[#0F7B7A]"
                    style={{ width: `${continueTarget.progressPct}%` }}
                  />
                </div>
              </div>
              <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md bg-[#F2A93B] px-3.5 text-xs font-black text-[#123B3C] transition-colors group-hover:bg-[#D69128]">
                <span>继续</span>
                <ChevronRightIcon className="size-3.5" />
              </span>
            </Link>
          );
        })()}

        {/* 跨课待复习句入口（本机 bestScores <75 按课分组，无待复习时不占位） */}
        {!loading && !error && pack && (
          <DialogueReviewEntry lessons={pack.lessons} progress={progress} />
        )}

        {/* 版块内梯度切换：入门 / 进阶 / 挑战，内部代号不上屏 */}
        {!loading && !error && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#D3E4DE]">
              <span className="text-xs font-black text-[#4E6B69] mr-1">级别筛选：</span>
              {[
                { id: "all", label: `全部（${levelCounts.all} 课）` },
                { id: "a1", label: `入门 · ${levelCounts.a1} 课` },
                { id: "a2", label: `进阶 · ${levelCounts.a2} 课` },
                { id: "b1", label: `挑战 · ${levelCounts.b1} 课` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setSelectedLevel(tab.id)}
                  className={`px-3 py-1 rounded-md text-xs font-black transition-all ${
                    selectedLevel === tab.id
                      ? "bg-[#0F7B7A] text-white shadow-xs"
                      : "text-[#4E6B69] hover:text-[#123B3C] hover:bg-[#E7F2EF]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <p
              className="px-1 text-[11px] font-medium leading-relaxed text-[#4E6B69]"
              data-testid="dialogue-stats-legend"
            >
              {DIALOGUE_LEGEND_TEXT}
            </p>
          </div>
        )}

        {/* 主体按梯度分组（入门 / 进阶 / 挑战）；主题信息保留在课卡上 */}
        <div ref={lessonsContainerRef} className="space-y-6">
          {!loading && !error && groupedLessons.map((group) => (
            <div key={group.key} className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <span className={`size-2.5 rounded-full shrink-0 ${group.dotClass}`} />
                <h2 className="text-base font-black text-[#123B3C] tracking-wide">
                  {group.label}
                </h2>
                <span className="text-xs font-bold text-[#4E6B69]">
                  ({group.lessons.length} 课)
                </span>
                <span className="text-xs font-medium text-[#4E6B69]">{group.hint}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {group.lessons.map((lesson) => {
                  const prog = progress[lesson.lessonId];
                  const stars = prog?.stars || 0;
                  const isCompleted = stars > 0;
                  const practiced = prog
                    ? Object.keys(prog.bestScores || {}).length
                    : 0;
                  const totalLines = lesson.lines.length;
                  const estMinutes = estimateDialogueMinutes(totalLines);
                  const progressPct =
                    totalLines > 0
                      ? Math.min(
                          100,
                          Math.round(
                            ((isCompleted ? totalLines : practiced) /
                              totalLines) *
                              100
                          )
                        )
                      : 0;
                  const statusChip = isCompleted
                    ? {
                        text: "已完成",
                        cls: "bg-[#E7F2EF] text-[#0A5E5D] border-[#D3E4DE]",
                      }
                    : practiced > 0
                    ? {
                        text: "进行中",
                        cls: "bg-[#E7F2EF] text-[#0F7B7A] border-[#0F7B7A]/30",
                      }
                    : {
                        text: "未开始",
                        cls: "bg-[#F3FAF8] text-[#4E6B69] border-[#D3E4DE]",
                      };
                  const partLabel = formatDialoguePartLabel(lesson);

                  return (
                    <div
                      key={lesson.lessonId}
                      onClick={() => navigate(`/dialogues/${lesson.lessonId}`)}
                      className="dialogue-lesson-card group relative flex flex-col justify-between overflow-hidden rounded-[20px] border border-[#D3E4DE] bg-white shadow-none transition-all duration-200 hover:-translate-y-1 hover:border-[#0F7B7A] hover:shadow-md cursor-pointer card-hover-lift"
                    >
                      {lesson.coverImage && (
                        <img
                          src={lesson.coverImage}
                          alt={lesson.sceneZh}
                          className="h-28 w-full shrink-0 object-cover rounded-t-[19px]"
                        />
                      )}
                      <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                      {/* 卡片头部标签 */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {partLabel && (
                            <span className="rounded-2xl bg-[#E7F2EF] px-2 py-0.5 text-[11px] font-black text-[#123B3C] border border-[#D3E4DE]">
                              {partLabel}
                            </span>
                          )}
                          <span
                            className={`rounded-2xl px-2 py-0.5 text-[11px] font-black border ${statusChip.cls}`}
                          >
                            {statusChip.text}
                          </span>
                          {(() => {
                            const ccount = clearCounts.dialogues[lesson.lessonId] || 0;
                            const ctier = medalTierFor(ccount);
                            return ccount > 0 ? (
                              <span
                                className={`rounded-2xl px-2 py-0.5 text-[11px] font-black border ${
                                  ctier !== "none"
                                    ? "border-wood-ink bg-parchment-gold text-wood-ink"
                                    : "border-[#D3E4DE] bg-[#F3FAF8] text-[#4E6B69]"
                                }`}
                              >
                                {ctier !== "none" ? `${MEDAL_EMOJI[ctier]} ` : ""}
                                已完成 {ccount} 次
                              </span>
                            ) : null;
                          })()}
                        </div>

                        {/* 星级徽章 */}
                        <div className="flex items-center gap-0.5 shrink-0">
                          {[1, 2, 3].map((starIdx) => (
                            <StarIcon
                              key={starIdx}
                              className={`size-4 ${
                                starIdx <= stars
                                  ? "fill-[#F2A93B] text-[#F2A93B]"
                                  : "fill-none text-[#D3E4DE]"
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      {/* 课名与场景（主题图标块＋主题文字保留在课卡上） */}
                      <div className="flex items-start gap-3">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#D3E4DE] bg-[#F3FAF8] text-xl">
                          {getThemeIcon(lesson.theme)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-[#4E6B69]">
                            {lesson.theme}主题
                          </div>
                          <h3 className="text-base font-black text-[#123B3C] group-hover:text-[#0F7B7A] transition-colors">
                            {lesson.sceneZh}
                            {partLabel ? `（${partLabel}）` : ""}
                          </h3>
                          <p className="text-xs font-semibold text-[#4E6B69] mt-0.5 line-clamp-1">
                            {lesson.scene}
                          </p>
                        </div>
                      </div>

                      {/* 练习进度条 */}
                      <div className="mt-4">
                        <div className="flex items-center justify-between text-[11px] font-bold text-[#4E6B69]">
                          <span>
                            已练 {isCompleted ? totalLines : practiced}/
                            {totalLines} 句
                          </span>
                          <span>{progressPct}%</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#E7F2EF]">
                          <div
                            className={`h-full rounded-full ${
                              isCompleted ? "bg-[#3FA46A]" : "bg-[#0F7B7A]"
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 卡片底部：句数 + 预计时长 + 入口 */}
                    <div className="mt-4 flex items-center justify-between border-t border-[#D3E4DE] pt-3 text-xs font-bold">
                      <span className="flex items-center gap-2 text-[#4E6B69]">
                        <span className="inline-flex items-center gap-1">
                          <MessageCircleIcon className="size-3.5 text-[#0F7B7A]" />
                          <span>{totalLines} 句会话</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon className="size-3.5 text-[#0F7B7A]" />
                          <span>约 {estMinutes} 分钟</span>
                        </span>
                      </span>

                      <div className="flex items-center gap-1 text-[#0F7B7A] font-black group-hover:translate-x-0.5 transition-transform shrink-0">
                        <span>
                          {isCompleted
                            ? "复习巩固"
                            : practiced > 0
                            ? "继续学习"
                            : "开始学习"}
                        </span>
                        <ChevronRightIcon className="size-4" />
                      </div>
                    </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        </div>

        {/* 诊断测入口（移至课程分组之后，只测不锁） */}
        {!loading && !error && (selectedLevel === "all" || selectedLevel === "a1") && (
          <div className="space-y-2 pt-2">
            <div className="text-xs font-bold text-[#4E6B69] px-1">诊断测入口（只测不锁）</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <DiagnosticTestCard levelCode="A1" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
