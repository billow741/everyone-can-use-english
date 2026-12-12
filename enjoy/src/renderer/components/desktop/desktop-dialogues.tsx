import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import {
  getDialoguePack,
  getDialogueProgress,
  subscribeDialogueProgress,
  DialoguePack,
  DialogueLesson,
  DialogueProgressMap,
} from "@renderer/lib/dialogue-service";
import {
  getPhonemeMasteryMap,
  subscribePhonemeMastery,
  ALL_39_PHONEMES,
} from "@renderer/lib/phoneme-data";
import {
  CLEAR_COUNTS_EVENT,
  getClearCounts,
  medalTierFor,
  MEDAL_EMOJI,
} from "@renderer/lib/clear-counts";
import { useCardStagger } from "@renderer/lib/motion";
import { DiagnosticTestCard } from "@renderer/components/levels/diagnostic-test-card";
import {
  DIALOGUE_LEGEND_TEXT,
  DIALOGUE_LEVEL_GROUPS,
  DialogueLevelKey,
  estimateDialogueMinutes,
  findContinueLearningTarget,
  formatDialoguePartLabel,
  getThemeIcon,
  dialogueLevelLabel,
  groupLessonsByLevel,
} from "@renderer/pages/dialogues/dialogue-list-helpers";
import { DialogueReviewEntry } from "@renderer/pages/dialogues/dialogue-review-entry";

// 12 课静态基础清单（dialogue-pack-kids-ok.json 单一真实来源兜底，绝不编造）
const DEFAULT_LESSONS: DialogueLesson[] = [
  { lessonId: "dlg-D004-M01-003", dialogueId: "dlg-D004-M01-003", part: 1, parts: 1, level: "Level 1", unit: 1, scene: "The Family", sceneZh: "一家人", theme: "家庭", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M01-004", dialogueId: "dlg-D004-M01-004", part: 1, parts: 1, level: "Level 1", unit: 1, scene: "A Party", sceneZh: "派对上", theme: "朋友", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M01-005-1", dialogueId: "dlg-D004-M01-005", part: 1, parts: 1, level: "Level 1", unit: 1, scene: "Everyday Objects", sceneZh: "日常物品", theme: "物品与动物", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M01-005-2", dialogueId: "dlg-D004-M01-005", part: 1, parts: 1, level: "Level 1", unit: 1, scene: "Animals", sceneZh: "动物世界", theme: "物品与动物", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M11-002", dialogueId: "dlg-D004-M11-002", part: 1, parts: 1, level: "Level 1+", unit: 2, scene: "Going on Vacation", sceneZh: "去度假", theme: "旅行", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M11-005", dialogueId: "dlg-D004-M11-005", part: 1, parts: 1, level: "Level 1+", unit: 2, scene: "Brunch with a Friend", sceneZh: "和朋友吃早午餐", theme: "食物", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M02-002", dialogueId: "dlg-D004-M02-002", part: 1, parts: 1, level: "Level 2", unit: 3, scene: "Adjectives", sceneZh: "形容词", theme: "描述", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M02-003", dialogueId: "dlg-D004-M02-003", part: 1, parts: 1, level: "Level 2", unit: 3, scene: "Numbers & Letters", sceneZh: "数字和字母", theme: "数字与字母", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M02-004-1", dialogueId: "dlg-D004-M02-004", part: 1, parts: 1, level: "Level 2", unit: 3, scene: "Dates & Weekdays", sceneZh: "日期和星期", theme: "时间", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M02-004-2", dialogueId: "dlg-D004-M02-004", part: 1, parts: 1, level: "Level 2", unit: 3, scene: "What Time Is It", sceneZh: "几点钟", theme: "时间", pool: "kids-ok", ageBand: "5-8", lines: [] },
  { lessonId: "dlg-D004-M12-003", dialogueId: "dlg-D004-M12-003", part: 1, parts: 1, level: "Level 2+", unit: 4, scene: "A City Tour", sceneZh: "城市游览", theme: "旅行", pool: "kids-ok", ageBand: "8-12", lines: [] },
  { lessonId: "dlg-D004-M03-005", dialogueId: "dlg-D004-M03-005", part: 1, parts: 1, level: "Level 3", unit: 5, scene: "At the Shore", sceneZh: "在海边", theme: "自然", pool: "kids-ok", ageBand: "5-8", lines: [] },
];

export const DesktopDialogues: React.FC = () => {
  const [pack, setPack] = useState<DialoguePack | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<"all" | "a1" | "a2" | "b1">("all");
  const stackRef = useRef<HTMLDivElement>(null);
  useCardStagger(stackRef, ".grid .card", [selectedFilter, pack]);

  // 响应式真实学习进度（空星 = 未开始）
  const [progress, setProgress] = useState<DialogueProgressMap>(() =>
    getDialogueProgress()
  );

  // 响应式奖牌/通关次数
  const [clearCounts, setClearCounts] = useState(() => getClearCounts());

  // 响应式 39 音标掌握状态
  const [phonemeMastery, setPhonemeMastery] = useState<Record<string, boolean>>(() =>
    getPhonemeMasteryMap()
  );

  useEffect(() => {
    let mounted = true;
    getDialoguePack()
      .then((data) => {
        if (mounted && data?.lessons?.length) {
          setPack(data);
        }
      })
      .catch((err) => {
        console.warn("Failed to load dialogue pack:", err);
      });

    const unsubProgress = subscribeDialogueProgress((newProg) => {
      if (mounted) {
        setProgress(newProg);
      }
    });

    const unsubMastery = subscribePhonemeMastery((state) => {
      if (mounted && state?.masteryMap) {
        setPhonemeMastery(state.masteryMap);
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
      unsubProgress();
      unsubMastery();
      window.removeEventListener(CLEAR_COUNTS_EVENT, refreshClearCounts);
      window.removeEventListener("storage", refreshClearCounts);
    };
  }, []);

  // 1. 已掌握 39 音素真实进度
  const masteredCount = useMemo(() => {
    return ALL_39_PHONEMES.filter((p) => !!phonemeMastery[p.slug]).length;
  }, [phonemeMastery]);

  // 全部课表清单（12课）
  const allLessons = useMemo(() => {
    return pack?.lessons?.length ? pack.lessons : DEFAULT_LESSONS;
  }, [pack]);

  // 2. 统计已通关数与总星数（真实数据，无来源留空态）
  const { completedCount, totalStars } = useMemo(() => {
    let completed = 0;
    let stars = 0;
    for (const l of allLessons) {
      const prog = progress[l.lessonId];
      if (prog && prog.stars > 0) {
        completed += 1;
        stars += prog.stars;
      }
    }
    return { completedCount: completed, totalStars: stars };
  }, [allLessons, progress]);

  // 3. 课表按梯度分组（入门 / 进阶 / 挑战）
  const groupedLessons = useMemo(() => {
    return groupLessonsByLevel(allLessons);
  }, [allLessons]);

  // 4. 最近有进度且未完成的课（「继续学习」卡数据源）
  const continueTarget = useMemo(() => {
    return findContinueLearningTarget(allLessons, progress);
  }, [allLessons, progress]);

  const renderStars = (starCount: number) => {
    return [1, 2, 3].map((idx) => {
      const isFilled = idx <= starCount;
      return (
        <svg
          key={idx}
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill={isFilled ? "#F2A93B" : "none"}
          stroke={isFilled ? "#F2A93B" : "#D3E4DE"}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" />
        </svg>
      );
    });
  };

  const renderLessonCard = (lesson: DialogueLesson, levelKey: DialogueLevelKey) => {
    const prog = progress[lesson.lessonId];
    const stars = prog?.stars || 0;
    const isCompleted = stars > 0;
    const practiced = prog ? Object.keys(prog.bestScores || {}).length : 0;
    const totalLines = lesson.lines.length;
    const practicedForBar = isCompleted ? totalLines : practiced;
    const progressPct =
      totalLines > 0
        ? Math.min(100, Math.round((practicedForBar / totalLines) * 100))
        : 0;
    const estMinutes = estimateDialogueMinutes(totalLines);
    const partLabel = formatDialoguePartLabel(lesson);
    const ccount = clearCounts.dialogues[lesson.lessonId] || 0;
    const ctier = medalTierFor(ccount);

    const statusText = isCompleted
      ? "已完成"
      : practiced > 0
      ? "进行中"
      : "未开始";
    const statusClass = isCompleted
      ? "is-done"
      : practiced > 0
      ? "is-doing"
      : "";
    const ctaLabel = isCompleted
      ? "复习巩固"
      : practiced > 0
      ? "继续学习"
      : "开始学习";

    return (
      <Link
        key={lesson.lessonId}
        to={`/dialogues/${lesson.lessonId}`}
        className="card lesson"
      >
        <div>
          {lesson.coverImage && (
            <img
              src={lesson.coverImage}
              alt={lesson.sceneZh}
              className="lesson-cover"
            />
          )}
          <div className="lesson-top">
            <span className="theme">
              <span aria-hidden="true">{getThemeIcon(lesson.theme)}</span>
              <span>{lesson.theme}主题</span>
            </span>
            <div className="top-right">
              {partLabel && (
                <span className="pill pill-a1">{partLabel}</span>
              )}
              <span className={`pill pill-${levelKey}`}>
                <span className={`dot dot-${levelKey}`}></span>
                {dialogueLevelLabel(levelKey)}
              </span>
            </div>
          </div>

          <h3>
            {lesson.sceneZh}
            {partLabel ? `（${partLabel}）` : ""}
          </h3>
          <p className="scene-en">{lesson.scene}</p>

          <div className="lesson-progress">
            <div className="lesson-progress-row">
              <span>
                {totalLines > 0
                  ? `已练 ${practicedForBar}/${totalLines} 句`
                  : "准备中"}
              </span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>
            <progress
              className={`sb-progress ${isCompleted ? "is-done" : ""}`}
              value={practicedForBar}
              max={Math.max(1, totalLines)}
              aria-label={`${lesson.sceneZh} 练习进度`}
            />
          </div>

          <div className="lesson-meta">
            <span className="lesson-specs">
              {totalLines > 0
                ? `${totalLines} 句会话 · 约 ${estMinutes} 分钟`
                : "加载中…"}
            </span>
            <span className="stars" aria-label={`获得 ${stars} 星`}>
              {renderStars(stars)}
            </span>
          </div>
        </div>

        <div className="lesson-foot">
          <div className="lesson-foot-left">
            <span className={`status-tag ${statusClass}`}>{statusText}</span>
            {ccount > 0 && (
              <span className={`clear-tag ${ctier !== "none" ? "has-medal" : ""}`}>
                {ctier !== "none" ? `${MEDAL_EMOJI[ctier]} ` : ""}
                已完成 {ccount} 次
              </span>
            )}
          </div>
          <span className="cta-text">{ctaLabel} →</span>
        </div>
      </Link>
    );
  };

  return (
    <div className="sb-dialogues">
      <div ref={stackRef} className="stack">
        {/* 黄色横幅 */}
        <div className="banner">
          <div className="ava">
            <img src="/assets/gangan/gangan_avatar240.png" alt="敢敢" />
          </div>
          <div className="txt">
            <div className="title-row">
              <h1>情景对话 · {allLessons.length} 课五步会话</h1>
              <span className="badge">五步练习</span>
            </div>
            <p>
              情景导入 → 听对话 → 逐句精学 → 角色扮演 → 小结。每课围绕日常情景，从听到说逐步练习。
            </p>
          </div>
        </div>

        {/* 数据行 */}
        <div>
          <div className="card stats">
            <div className="stat">
              <div className="k">已掌握音素</div>
              <div className="v tabular-nums">
                {masteredCount} <small>/ 39</small>
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-[#4E6B69]">
                39 个音素
              </div>
            </div>
            <div className="stat">
              <div className="k">获得</div>
              <div className="v tabular-nums">
                {totalStars} <span className="star">☆</span>
              </div>
            </div>
            <div className="stat">
              <div className="k">已完成课数</div>
              <div className="v tabular-nums">
                {completedCount} <small>/ {allLessons.length}</small>
              </div>
            </div>
          </div>
          <p className="stats-legend" data-testid="dialogue-stats-legend">
            {DIALOGUE_LEGEND_TEXT}
          </p>
        </div>

        {/* 继续学习卡（Hero 下、筛选上；无进行中课时不渲染、不占位） */}
        {continueTarget && (() => {
          const partLabel = formatDialoguePartLabel(continueTarget.lesson);
          return (
            <Link
              to={`/dialogues/${continueTarget.lesson.lessonId}`}
              className="continue-card"
              data-testid="dialogue-continue-card"
            >
              <div className="continue-icon" aria-hidden="true">
                {getThemeIcon(continueTarget.lesson.theme)}
              </div>
              <div className="continue-body">
                <div className="continue-eyebrow">继续学习</div>
                <div className="continue-title-row">
                  <h2>
                    {continueTarget.lesson.sceneZh}
                    {partLabel ? `（${partLabel}）` : ""}
                  </h2>
                  <span className={`pill pill-${continueTarget.levelKey}`}>
                    <span className={`dot dot-${continueTarget.levelKey}`}></span>
                    {dialogueLevelLabel(continueTarget.levelKey)}
                  </span>
                </div>
                <div className="continue-meta">
                  <span>{continueTarget.lesson.scene}</span>
                  <span>·</span>
                  <span className="tabular-nums">
                    已练 {continueTarget.practiced}/{continueTarget.totalLines} 句
                  </span>
                </div>
                <progress
                  className="sb-progress"
                  value={continueTarget.practiced}
                  max={continueTarget.totalLines}
                  aria-label="继续学习进度"
                />
              </div>
              <span className="continue-btn">继续</span>
            </Link>
          );
        })()}

        {/* 跨课待复习句入口（本机 bestScores <75 按课分组，无待复习时不占位） */}
        <DialogueReviewEntry lessons={allLessons} progress={progress} />

        {/* 梯度筛选 */}
        <div className="filters">
          <button
            type="button"
            aria-pressed={selectedFilter === "all"}
            className={selectedFilter === "all" ? "on" : ""}
            onClick={() => setSelectedFilter("all")}
          >
            全部（{allLessons.length} 课）
          </button>
          <button
            type="button"
            aria-pressed={selectedFilter === "a1"}
            className={selectedFilter === "a1" ? "on" : ""}
            onClick={() => setSelectedFilter("a1")}
          >
            入门 · {groupedLessons.a1.length} 课
          </button>
          <button
            type="button"
            aria-pressed={selectedFilter === "a2"}
            className={selectedFilter === "a2" ? "on" : ""}
            onClick={() => setSelectedFilter("a2")}
          >
            进阶 · {groupedLessons.a2.length} 课
          </button>
          <button
            type="button"
            aria-pressed={selectedFilter === "b1"}
            className={selectedFilter === "b1" ? "on" : ""}
            onClick={() => setSelectedFilter("b1")}
          >
            挑战 · {groupedLessons.b1.length} 课
          </button>
        </div>

        {/* 按梯度分区（入门 / 进阶 / 挑战） */}
        {DIALOGUE_LEVEL_GROUPS.filter(
          (g) => selectedFilter === "all" || selectedFilter === g.key
        ).map((group) => (
          <React.Fragment key={group.key}>
            <div className="group-head">
              <span className={`dot dot-${group.key}`}></span>
              <h2>{group.label}</h2>
              <span className="text-xs font-medium text-[#4E6B69]">{group.hint}</span>
            </div>
            <div className="grid">
              {groupedLessons[group.key].map((l) =>
                renderLessonCard(l, group.key)
              )}
            </div>
          </React.Fragment>
        ))}

        {/* 诊断测卡（移至课程分组之后，不占首屏第一位；只测不锁，A1 已接真实诊断骨架） */}
        {(selectedFilter === "all" || selectedFilter === "a1") && (
          <div className="diag">
            <DiagnosticTestCard levelCode="A1" />
          </div>
        )}

        {/* 页脚 */}
        <footer className="footer">
          <div className="links">
            <b>SunnyBridge</b>
            <span>关于我们</span>
            <span>帮助中心</span>
            <span>隐私政策</span>
          </div>
          <span>© 2026 SunnyBridge · 让孩子敢开口、敢表达</span>
        </footer>
      </div>
    </div>
  );
};
