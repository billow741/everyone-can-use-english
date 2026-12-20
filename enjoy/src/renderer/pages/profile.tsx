import { useEffect, useState, useContext } from "react";
import { AppSettingsProviderContext } from "@renderer/context";
import {
  Button,
  Input,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  toast,
} from "@renderer/components/ui";
import {
  GraduationCapIcon,
  MicIcon,
  SparklesIcon,
  CheckCircle2Icon,
  ArrowRightIcon,
  CalendarIcon,
  AwardIcon,
  ShieldCheckIcon,
  PencilIcon,
  CheckIcon,
  RotateCcwIcon,
  HeartHandshakeIcon,
  SettingsIcon,
  StarIcon,
  ChevronDownIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { isGuestAccount } from "@renderer/lib/home-continue";
import { ACCOUNT_CHANGED_EVENT, getAccountUsername, getStoredAccount } from "@renderer/lib/account-auth-service";
import dayjs from "@renderer/lib/dayjs";
import {
  LanguageSettings,
  ThemeSettings,
  VocabularySettings,
} from "@renderer/components";
import {
  getPhonemeMasteryMap,
  subscribePhonemeMastery,
  ALL_39_PHONEMES,
} from "@renderer/lib/phoneme-data";
import {
  getDialogueProgress,
  subscribeDialogueProgress,
  getDialoguePack,
  DialogueProgressMap,
  DialoguePack,
} from "@renderer/lib/dialogue-service";
import {
  getSrsStore,
  countDueFromStore,
  SRS_EVENT,
  DAILY_NEW_LIMIT_OPTIONS,
  DAILY_NEW_LIMIT_EVENT,
  DailyNewLimitOption,
  getDailyNewLimit,
  setDailyNewLimit,
} from "@renderer/lib/vocab-srs";
import {
  COMPANION_STATUS_EVENT,
  fetchCompanionStatus,
} from "@renderer/lib/companion-service";
import {
  getClearCounts,
  medalTotals,
  nextMedalTarget,
  MedalTier,
  CLEAR_COUNTS_EVENT,
} from "@renderer/lib/clear-counts";
import { useUserStars, useWeeklyActiveDays } from "@renderer/lib/desktop-data";
import {
  getApiBase,
  getPhonemeAuthHeaders,
  getPhonemeUserId,
} from "@renderer/lib/phoneme-cloud-sync";
import { calibrateScore } from "@renderer/hooks/use-pronunciation-assessments";
import { CompanionSection } from "@renderer/components/companion-section";

type PronunciationTrend = {
  recentAvg: number;
  prevAvg: number;
  delta: number;
};

type WeakPhoneme = {
  symbol: string;
  attempts: number;
  errorRate: number;
};

const MEDAL_PALETTE: Record<
  Exclude<MedalTier, "none">,
  { rim: string; fill: string; ribbon: string }
> = {
  gold: { rim: "#B87514", fill: "#F2A93B", ribbon: "#0F7B7A" },
  silver: { rim: "#6F8380", fill: "#D3DFDC", ribbon: "#0F7B7A" },
  bronze: { rim: "#8D502E", fill: "#C98256", ribbon: "#0F7B7A" },
};

function MedalIcon({
  tier,
  className = "size-5 shrink-0",
}: {
  tier: Exclude<MedalTier, "none">;
  className?: string;
}) {
  const palette = MEDAL_PALETTE[tier];
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      data-testid={`medal-svg-${tier}`}
      className={className}
    >
      <path
        d="M7.5 3h3l1.5 4.5L13.5 3h3l-2.2 6h-4.6L7.5 3Z"
        fill={palette.ribbon}
      />
      <circle
        cx="12"
        cy="15"
        r="6.25"
        fill={palette.fill}
        stroke={palette.rim}
        strokeWidth="1.5"
      />
      <path
        d="M12 11.7l.95 1.92 2.12.31-1.53 1.5.36 2.11L12 16.54l-1.9 1 .36-2.11-1.53-1.5 2.12-.31L12 11.7Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function formatPhonemeSymbol(raw: string): string {
  const stripped = raw.trim().replace(/^[\/\[\]]+|[\/\[\]]+$/g, "").trim();
  if (!stripped) return "";
  const lower = stripped.toLowerCase();
  const matched = ALL_39_PHONEMES.find(
    (p) =>
      p.id.toLowerCase() === lower ||
      p.slug.toLowerCase() === lower ||
      p.symbol.replace(/[\/\[\]]/g, "").toLowerCase() === lower
  );
  if (matched) {
    return matched.symbol.replace(/^[\/\[\]]+|[\/\[\]]+$/g, "").trim();
  }
  return stripped;
}

function selectWeakestPhoneme(items: unknown): WeakPhoneme | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  let best: WeakPhoneme | null = null;
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const attempts = Number(rec.attempts);
    const errorRate = Number(rec.error_rate);
    if (!Number.isFinite(attempts) || attempts < 3) continue;
    if (!Number.isFinite(errorRate)) continue;
    const rawPhoneme = String(rec.phoneme ?? rec.symbol ?? "").trim();
    const symbol = formatPhonemeSymbol(rawPhoneme);
    if (!symbol) continue;
    if (
      !best ||
      errorRate > best.errorRate ||
      (errorRate === best.errorRate && attempts > best.attempts)
    ) {
      best = { symbol, attempts: Math.floor(attempts), errorRate };
    }
  }
  return best;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function readLocalAssessmentScores(): Array<{ ts: number; score: number }> {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("sunnybridge_assessments");
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const out: Array<{ ts: number; score: number }> = [];
    for (const item of list) {
      const ts = item?.ts_ms
        ? Number(item.ts_ms)
        : item?.createdAt
        ? Date.parse(item.createdAt)
        : NaN;
      const score = Number(
        item?.pronunciationScore ?? item?.result?.pronunciationAssessment?.pronScore
      );
      if (Number.isFinite(ts) && ts > 0 && Number.isFinite(score) && score > 0) {
        out.push({ ts, score });
      }
    }
    return out;
  } catch {
    return [];
  }
}

function computePronunciationTrend(
  records: Array<{ ts: number; score: number }>,
  nowMs: number = Date.now()
): PronunciationTrend | null {
  if (!records.length) return null;
  const cutoff = nowMs - SEVEN_DAYS_MS;
  const recentScores: number[] = [];
  const prevScores: number[] = [];

  for (const r of records) {
    if (!Number.isFinite(r.ts) || r.ts <= 0) continue;
    if (!Number.isFinite(r.score) || r.score <= 0) continue;
    if (r.ts >= cutoff && r.ts <= nowMs) {
      recentScores.push(r.score);
    } else if (r.ts < cutoff) {
      prevScores.push(r.score);
    }
  }

  if (recentScores.length === 0 || prevScores.length === 0) {
    return null;
  }

  const recentAvg = Math.round(
    recentScores.reduce((sum, v) => sum + v, 0) / recentScores.length
  );
  const prevAvg = Math.round(
    prevScores.reduce((sum, v) => sum + v, 0) / prevScores.length
  );

  return {
    recentAvg,
    prevAvg,
    delta: recentAvg - prevAvg,
  };
}

export default () => {
  const navigate = useNavigate();
  const { user, webApi, EnjoyApp, login, vocabularyConfig } = useContext(
    AppSettingsProviderContext
  );
  const stars = useUserStars();
  const { activeCount: weeklyActiveCount, days: weeklyActiveDays } =
    useWeeklyActiveDays();
  const [, setAccountTick] = useState(0);
  useEffect(() => {
    const onChange = () => setAccountTick((t) => t + 1);
    window.addEventListener(ACCOUNT_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, onChange);
  }, []);
  const isInformalStudent = isGuestAccount(user);
  const accountBound = Boolean(getStoredAccount()?.studentBound);

  const [vocabularyCount, setVocabularyCount] = useState<number>(0);
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Edit Name State
  const [isEditingName, setIsEditingName] = useState<boolean>(false);
  const [newNameInput, setNewNameInput] = useState<string>("");

  // 默认学员名（微信扫码已下线，不再以微信身份命名；存量 id 只取尾号）
  const defaultStudentName = isInformalStudent
    ? "阳光桥体验学员"
    : user?.id
    ? `阳光桥学员_${user.id.replace(/^mock_wx_|^wx_student_|^guest_/, "").slice(-6).toUpperCase()}`
    : "阳光桥学员";

  const accountUsername = getAccountUsername();
  const displayName = accountUsername || user?.name || defaultStudentName;

  const handleOpenEdit = () => {
    setNewNameInput(displayName);
    setIsEditingName(true);
  };

  const handleSaveName = async () => {
    const trimmed = newNameInput.trim();
    const finalName = trimmed || defaultStudentName;

    const updatedUser = {
      ...(user || {}),
      id: user?.id || `student_${Date.now()}`,
      name: finalName,
      avatarUrl: user?.avatarUrl || "/assets/qiaobao_sunny240.png",
      role: user?.role || "student",
      isGuest: user?.isGuest ?? false,
    };

    if (login) {
      login(updatedUser as any);
    }
    try {
      localStorage.setItem("sunnybridge_user", JSON.stringify(updatedUser));
      if (EnjoyApp?.appSettings?.setUser) {
        await EnjoyApp.appSettings.setUser(updatedUser);
      }
    } catch (e) {
      console.error("Save user error:", e);
    }

    // 服务端存档：正式账号改名同步到服务器，退出重登不丢（游客仍只存本地）
    const syncToken = (updatedUser as any).accessToken;
    if (!updatedUser.isGuest && syncToken) {
      try {
        const apiBase = window.location.origin.includes("sunnybridge.qzz.io")
          ? ""
          : "https://app.sunnybridge.qzz.io";
        const res = await fetch(`${apiBase}/api/user/profile`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${syncToken}`,
          },
          body: JSON.stringify({ name: finalName }),
        });
        if (!res.ok) {
          toast.error("云端存档失败：登录状态已过期，请重新登录后再改名");
        }
      } catch (e) {
        console.warn("Profile name sync failed:", e);
      }
    }

    toast.success(`学员姓名已更新为：“${finalName}”`);
    setIsEditingName(false);
  };

  useEffect(() => {
    // 1. Fetch user vocabulary count
    webApi
      .mineMeanings({ page: 1, items: 1 })
      .then((res: any) => {
        setVocabularyCount(res?.total ?? res?.meanings?.length ?? 0);
      })
      .catch((err) => console.error("fetch meanings count error:", err));

    // 2. Fetch enrolled courses
    webApi
      .courses()
      .then((res: any) => {
        setCourses(res?.courses || []);
      })
      .catch((err) => console.error("fetch courses error:", err));

    setLoading(false);
  }, []);

  // ===== U3 真实学习数据（音素掌握/对话课进度/SRS） =====
  const [masteryMap, setMasteryMap] = useState<Record<string, boolean>>(() =>
    getPhonemeMasteryMap()
  );
  const [dialogueProgress, setDialogueProgress] =
    useState<DialogueProgressMap>(() => getDialogueProgress());
  const [dialoguePack, setDialoguePack] = useState<DialoguePack | null>(null);
  const [, setSrsTick] = useState(0);
  const [, setClearCountsTick] = useState(0);
  const [pronunciationTrend, setPronunciationTrend] =
    useState<PronunciationTrend | null>(() =>
      computePronunciationTrend(readLocalAssessmentScores())
    );
  const [weakPhoneme, setWeakPhoneme] = useState<WeakPhoneme | null>(null);
  const [companionBound, setCompanionBound] = useState<boolean>(false);
  const [parentSettingsOpen, setParentSettingsOpen] = useState<boolean>(false);
  const [dailyNewLimit, setDailyNewLimitState] = useState<DailyNewLimitOption>(
    () => getDailyNewLimit()
  );

  useEffect(() => {
    setDailyNewLimitState(getDailyNewLimit());
    const onDailyLimit = () => setDailyNewLimitState(getDailyNewLimit());
    window.addEventListener(DAILY_NEW_LIMIT_EVENT, onDailyLimit);
    return () => {
      window.removeEventListener(DAILY_NEW_LIMIT_EVENT, onDailyLimit);
    };
  }, [user?.id]);

  useEffect(() => {
    if (isInformalStudent) {
      setCompanionBound(false);
      return;
    }
    let mounted = true;
    fetchCompanionStatus()
      .then((res) => {
        if (mounted) setCompanionBound(Boolean(res?.bound));
      })
      .catch(() => {
        if (mounted) setCompanionBound(false);
      });
    const onCompanionStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<{ bound?: boolean }>).detail;
      if (typeof detail?.bound === "boolean") {
        setCompanionBound(detail.bound);
      }
    };
    window.addEventListener(COMPANION_STATUS_EVENT, onCompanionStatus);
    return () => {
      mounted = false;
      window.removeEventListener(COMPANION_STATUS_EVENT, onCompanionStatus);
    };
  }, [isInformalStudent, user?.id]);

  const handleChangeDailyNewLimit = (limit: DailyNewLimitOption) => {
    const next = setDailyNewLimit(limit);
    setDailyNewLimitState(next);
  };

  useEffect(() => {
    const unsubP = subscribePhonemeMastery((state) => {
      if (state?.masteryMap) setMasteryMap(state.masteryMap);
    });
    const unsubD = subscribeDialogueProgress((prog) => {
      setDialogueProgress(prog);
    });
    const onSrs = () => setSrsTick((t) => t + 1);
    const onClearCounts = () => setClearCountsTick((t) => t + 1);
    window.addEventListener(SRS_EVENT, onSrs);
    window.addEventListener(CLEAR_COUNTS_EVENT, onClearCounts);
    let mounted = true;
    getDialoguePack()
      .then((data) => {
        if (mounted) setDialoguePack(data);
      })
      .catch(() => {});
    return () => {
      unsubP();
      unsubD();
      window.removeEventListener(SRS_EVENT, onSrs);
      window.removeEventListener(CLEAR_COUNTS_EVENT, onClearCounts);
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    try {
      const uid = getPhonemeUserId();
      const apiBase = getApiBase();
      const headers = getPhonemeAuthHeaders(uid);
      fetch(
        `${apiBase}/api/v1/pronunciation/assessments?user_id=${encodeURIComponent(
          uid
        )}&limit=100`,
        { headers: { Accept: "application/json", ...headers } }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!mounted) return;
          const items = data?.assessments;
          if (Array.isArray(items) && items.length > 0) {
            const backendRecords: Array<{ ts: number; score: number }> = [];
            for (const item of items) {
              const ts = Number(item?.ts_ms);
              const rawScore =
                typeof item?.scores?.overall === "number"
                  ? item.scores.overall
                  : typeof item?.scores?.accuracy === "number"
                  ? item.scores.accuracy
                  : null;
              if (
                Number.isFinite(ts) &&
                ts > 0 &&
                rawScore !== null &&
                rawScore > 0
              ) {
                const calibrated = calibrateScore(rawScore);
                if (calibrated > 0) {
                  backendRecords.push({ ts, score: calibrated });
                }
              }
            }
            setPronunciationTrend(computePronunciationTrend(backendRecords));
          } else if (Array.isArray(items)) {
            setPronunciationTrend(
              computePronunciationTrend(readLocalAssessmentScores())
            );
          }
        })
        .catch(() => {
          if (mounted) {
            setPronunciationTrend(
              computePronunciationTrend(readLocalAssessmentScores())
            );
          }
        });
    } catch {
      setPronunciationTrend(computePronunciationTrend(readLocalAssessmentScores()));
    }
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  useEffect(() => {
    let mounted = true;
    try {
      const uid = getPhonemeUserId();
      const apiBase = getApiBase();
      const headers = getPhonemeAuthHeaders(uid);
      fetch(
        `${apiBase}/api/v1/pronunciation/phoneme-stats?user_id=${encodeURIComponent(
          uid
        )}`,
        { headers: { Accept: "application/json", ...headers } }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!mounted) return;
          const items = Array.isArray(data?.phonemes)
            ? data.phonemes
            : Array.isArray(data)
            ? data
            : [];
          setWeakPhoneme(selectWeakestPhoneme(items));
        })
        .catch(() => {
          if (mounted) setWeakPhoneme(null);
        });
    } catch {
      setWeakPhoneme(null);
    }
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  const masteredCount = ALL_39_PHONEMES.filter(
    (p) => !!masteryMap[p.slug]
  ).length;
  const nextPhoneme = ALL_39_PHONEMES.find((p) => !masteryMap[p.slug]);
  const srsStore = getSrsStore();
  const srsLearned = Object.keys(srsStore).length;
  const srsDue = countDueFromStore();
  const dialogueScores = Object.values(dialogueProgress).flatMap((p) =>
    Object.values(p.bestScores || {})
  );
  const dialogueBest = dialogueScores.length
    ? Math.max(...dialogueScores)
    : 0;
  const dialogueDoneCount = Object.values(dialogueProgress).filter(
    (p) => p.stars > 0
  ).length;
  const dialogueTarget = (() => {
    if (!dialoguePack?.lessons) return null;
    for (const lesson of dialoguePack.lessons) {
      const prog = dialogueProgress[lesson.lessonId];
      if (!prog || prog.stars === 0) {
        return {
          lesson,
          practiced: prog
            ? Object.keys(prog.bestScores || {}).length
            : 0,
          total: lesson.lines.length,
        };
      }
    }
    return null;
  })();
  const dialogueAllDone =
    !!dialoguePack?.lessons?.length && !dialogueTarget;

  const enrolledCourses = courses.filter((c) => c.enrolled !== false);
  const displayCourses = enrolledCourses.length > 0 ? enrolledCourses : courses;

  return (
    <div className="min-h-full px-4 py-5 md:py-8 lg:px-8 max-w-5xl mx-auto space-y-4 pb-16">
      {/* 1. Student Hero Profile Card */}
      <div
        data-testid="profile-hero-card"
        className="relative overflow-hidden rounded-[14px] bg-white border border-[#D3E4DE] p-4 md:p-8 shadow-none"
      >
        <div className="grid grid-cols-[auto_1fr] items-center md:items-start gap-x-3.5 gap-y-2.5 md:gap-x-6 md:gap-y-2 text-left">
          {/* Avatar */}
          <div className="relative md:row-span-3 self-center md:self-start">
            <img
              src={user?.avatarUrl || "/assets/qiaobao_sunny240.png"}
              alt={displayName || "学员头像"}
              className="size-14 md:size-24 rounded-full object-cover border-2 md:border-4 border-background shadow-none bg-white"
            />
            <div className="absolute -bottom-0.5 -right-0.5 md:-bottom-1 md:-right-1 bg-[#0F7B7A] text-white p-0.5 md:p-1 rounded-full border-2 border-background">
              <CheckCircle2Icon className="size-3 md:size-4" />
            </div>
          </div>

          {/* Student Info Row */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 md:gap-3">
              <h1 className="text-lg md:text-2xl font-bold font-serif text-foreground break-words">
                {displayName}
              </h1>
              {!accountUsername && (
              <Button
                variant="outline"
                size="sm"
                className="hidden md:inline-flex h-7 px-2.5 rounded-full text-xs gap-1 border-[#D3E4DE] hover:bg-[#E7F2EF] text-[#0F7B7A] shadow-none font-sans"
                onClick={handleOpenEdit}
              >
                <PencilIcon className="size-3" />
                <span>修改名字</span>
              </Button>
              )}
              {isInformalStudent ? (
                <span className="text-[11px] md:text-xs px-2.5 md:px-3 py-0.5 md:py-1 rounded-full font-semibold bg-[#F2A93B]/15 text-[#96690A] border border-[#F2A93B]/35 shrink-0">
                  游客模式
                </span>
              ) : !(companionBound || accountBound) ? (
                <span className="text-[11px] md:text-xs px-2.5 md:px-3 py-0.5 md:py-1 rounded-full font-semibold bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE] shrink-0">
                  注册账号
                </span>
              ) : (
                <span className="text-[11px] md:text-xs px-2.5 md:px-3 py-0.5 md:py-1 rounded-full font-semibold bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE] inline-flex items-center gap-1 shrink-0">
                  <ShieldCheckIcon className="size-3 md:size-3.5 text-[#0F7B7A]" />
                  正式学员
                </span>
              )}
            </div>

            <p className="text-[11px] md:text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5 md:gap-4 pt-1 md:pt-1.5">
              {isInformalStudent ? (
                <span className="flex items-center gap-1.5">
                  <CalendarIcon className="size-3.5 text-[#0F7B7A]" />
                  游客模式 · 数据只存本机
                </span>
              ) : user?.createdAt && dayjs(user.createdAt).isValid() ? (
                <span data-testid="profile-joined" className="flex items-center gap-1.5">
                  <CalendarIcon className="size-3.5 text-[#0F7B7A]" />
                  加入学习：{dayjs(user.createdAt).format("YYYY年MM月DD日")}
                </span>
              ) : null}
              <span
                data-testid="hero-companion-status"
                className="flex items-center gap-1.5"
              >
                <SparklesIcon className="size-3.5 text-[#F2A93B]" aria-hidden="true" />
                {companionBound ? "敢敢陪你接着课练" : "敢敢陪你练发音"}
              </span>
            </p>
          </div>

          {/* Action Buttons Row */}
          <div className="col-span-2 md:col-span-1 md:col-start-2 pt-0.5 md:pt-1 flex flex-wrap items-center gap-2">
            {!accountUsername && (
            <Button
              size="sm"
              variant="outline"
              className="md:hidden h-9 rounded-2xl gap-1.5 border-[#D3E4DE] text-xs text-[#0F7B7A] hover:bg-[#E7F2EF]"
              onClick={handleOpenEdit}
            >
              <PencilIcon className="size-3.5" />
              <span>修改名字</span>
            </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="h-9 md:h-8 rounded-2xl gap-1.5 border-[#D3E4DE] text-xs"
              onClick={() => navigate("/courses")}
            >
              <GraduationCapIcon className="size-4 text-[#0F7B7A]" />
              <span>进入课程中心</span>
            </Button>
          </div>
        </div>
      </div>

      {/* 1.5 今日任务（全部真实数据） */}
      <div className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 md:p-6 shadow-none space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#123B3C] flex items-center gap-2">
            今日任务
          </h2>
          <span className="text-[11px] font-bold text-muted-foreground">
            {dayjs().format("M 月 D 日")} · 今日计划
          </span>
        </div>

        {/* 任务一：深青 (#0F7B7A) 生词复习 */}
        <button
          onClick={() => navigate("/vocabulary")}
          className="w-full flex items-center gap-3 rounded-[14px] border-2 border-[#0F7B7A]/35 bg-[#0F7B7A]/5 p-3.5 text-left transition-all hover:border-[#0F7B7A]"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#0F7B7A]/15 text-[#0F7B7A]">
            <RotateCcwIcon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black">
              {srsDue > 0
                ? `复习 ${srsDue} 个到期生词`
                : srsLearned > 0
                ? "今日复习已完成"
                : vocabularyCount > 0
                ? "开始第一轮生词复习"
                : "添加你的第一个生词"}
            </span>
            <span className="block text-[11px] font-bold text-muted-foreground">
              {srsDue > 0
                ? "按间隔复习，记忆更牢。"
                : `已学 ${srsLearned} 词 · 共收藏 ${vocabularyCount} 词`}
            </span>
          </span>
          {srsDue === 0 && srsLearned > 0 ? (
            <CheckCircle2Icon className="size-5 shrink-0 text-[#0F7B7A]" />
          ) : (
            <ArrowRightIcon className="size-4 shrink-0 text-[#0F7B7A]" />
          )}
        </button>

        {/* 任务二：主青 (#0F7B7A) 对话课 */}
        {dialoguePack && (
          <button
            onClick={() =>
              navigate(
                dialogueTarget
                  ? `/dialogues/${dialogueTarget.lesson.lessonId}`
                  : "/dialogues"
              )
            }
            className="w-full flex items-center gap-3 rounded-[14px] border-2 border-[#0F7B7A]/30 bg-[#E7F2EF]/50 p-3.5 text-left transition-all hover:border-[#0F7B7A]"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E7F2EF] text-[#0F7B7A]">
              <MicIcon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-black">
                {dialogueAllDone
                  ? "情景对话全部完成"
                  : dialogueTarget
                  ? `${
                      dialogueTarget.practiced > 0 ? "继续" : "开始"
                    }情景对话《${dialogueTarget.lesson.sceneZh}》`
                  : "情景对话"}
              </span>
              <span className="block text-[11px] font-bold text-muted-foreground">
                {dialogueAllDone
                  ? `共 ${dialoguePack.lessons.length} 课 · 最佳分 ${dialogueBest}`
                  : dialogueTarget
                  ? dialogueTarget.practiced > 0
                    ? `进行中 · 已练 ${dialogueTarget.practiced}/${dialogueTarget.total} 句`
                    : `共 ${dialogueTarget.total} 句 · 已完成 ${dialogueDoneCount}/${dialoguePack.lessons.length} 课`
                  : ""}
              </span>
            </span>
            {dialogueAllDone ? (
              <CheckCircle2Icon className="size-5 shrink-0 text-[#0F7B7A]" />
            ) : (
              <ArrowRightIcon className="size-4 shrink-0 text-[#0F7B7A]" />
            )}
          </button>
        )}

        {/* 任务三：琥珀 (#F2A93B) 拼读 / 回炉薄弱音素 */}
        <button
          data-testid="today-task-phoneme"
          onClick={() => navigate("/phonemes")}
          className="w-full flex items-center gap-3 rounded-[14px] border-2 border-[#F2A93B]/40 bg-[#F2A93B]/8 p-3.5 text-left transition-all hover:border-[#F2A93B]"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#F2A93B]/16 text-[#96690A]">
            <SparklesIcon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black">
              {weakPhoneme
                ? `练薄弱音素 /${weakPhoneme.symbol}/ · 已练 ${weakPhoneme.attempts} 次`
                : nextPhoneme
                ? `练习音素 ${nextPhoneme.symbol}`
                : "39 个音素全部完成"}
            </span>
            <span className="block text-[11px] font-bold text-muted-foreground">
              音素进度 {masteredCount}/39 · 自然拼读
            </span>
          </span>
          {!weakPhoneme && !nextPhoneme ? (
            <CheckCircle2Icon className="size-5 shrink-0 text-[#0F7B7A]" />
          ) : (
            <ArrowRightIcon className="size-4 shrink-0 text-[#96690A]" />
          )}
        </button>
      </div>

      {/* 2. Key Learning Achievements Metrics */}
      <div
        data-testid="profile-metrics-grid"
        className="grid grid-cols-2 md:grid-cols-4 gap-4"
      >
        {/* Metric 1: 累计星星（可点跳 /phonemes，副文案拆口径） */}
        <button
          type="button"
          data-testid="metric-total-stars"
          onClick={() => navigate("/phonemes")}
          className="text-left w-full cursor-pointer group bg-white hover:border-primary transition-all border border-[#D3E4DE] rounded-[14px] p-5 shadow-none"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="size-10 rounded-md bg-[#F2A93B]/16 text-[#96690A] flex items-center justify-center">
              <StarIcon className="size-5 fill-current" />
            </div>
            <ArrowRightIcon className="size-4 text-muted-foreground group-hover:translate-x-1 transition-transform" />
          </div>
          <div className="text-2xl font-bold font-serif mb-0.5 tabular-nums">{stars}</div>
          <div className="text-xs text-muted-foreground font-medium tabular-nums">
            累计星星 · 音素点亮 {masteredCount}/39
          </div>
          <div className="text-[11px] text-muted-foreground/80 mt-0.5 leading-snug tabular-nums">
            含对话课、经典听读、课程星共 {stars}
          </div>
        </button>

        {/* Metric 2: 已攻克音素 X/39（含真实评测趋势小字，无对比数据时不编造） */}
        <button
          type="button"
          data-testid="metric-phonemes-mastered"
          onClick={() => navigate("/phonemes")}
          className="text-left w-full cursor-pointer group bg-white hover:border-primary transition-all border border-[#D3E4DE] rounded-[14px] p-5 shadow-none"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="size-10 rounded-md bg-[#F2A93B]/16 text-[#96690A] flex items-center justify-center">
              <SparklesIcon className="size-5" />
            </div>
            <ArrowRightIcon className="size-4 text-muted-foreground group-hover:translate-x-1 transition-transform" />
          </div>
          <div className="text-2xl font-bold font-serif mb-0.5 tabular-nums">
            {masteredCount}/39
          </div>
          <div className="text-xs text-muted-foreground font-medium">
            已攻克音素
          </div>
          <div
            data-testid="phoneme-trend-copy"
            className="text-[11px] text-muted-foreground/85 mt-0.5 leading-snug tabular-nums"
          >
            {pronunciationTrend
              ? `近 7 天均分 ${pronunciationTrend.recentAvg} · 较此前 ${
                  pronunciationTrend.delta > 0
                    ? `+${pronunciationTrend.delta}`
                    : pronunciationTrend.delta < 0
                    ? `${pronunciationTrend.delta}`
                    : "持平"
                }`
              : masteredCount >= 39
              ? "已攻克 39/39 · 全部音素已通关"
              : `已攻克 ${masteredCount}/39 · 继续练下一个音素`}
          </div>
        </button>

        {/* Metric 3: 对话课最佳分（真实评测分） */}
        <button
          type="button"
          onClick={() => navigate("/dialogues")}
          className="text-left w-full cursor-pointer group bg-white hover:border-primary transition-all border border-[#D3E4DE] rounded-[14px] p-5 shadow-none"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="size-10 rounded-md bg-[#E7F2EF] text-[#0F7B7A] flex items-center justify-center">
              <MicIcon className="size-5" />
            </div>
            <ArrowRightIcon className="size-4 text-muted-foreground group-hover:translate-x-1 transition-transform" />
          </div>
          <div className="text-2xl font-bold font-serif mb-0.5 tabular-nums">
            {dialogueBest > 0 ? dialogueBest : "—"}
          </div>
          <div className="text-xs text-muted-foreground font-medium">
            {dialogueBest === 0
              ? "完成第一课对话，拿到第一个分数"
              : `对话课最佳分 · 已完成 ${dialogueDoneCount}/${dialoguePack?.lessons.length ?? 12} 课`}
          </div>
        </button>

        {/* Metric 4: 本周学习（useWeeklyActiveDays 真实 7 天足迹） */}
        <div
          data-testid="metric-weekly-study"
          className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 shadow-none flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="size-10 rounded-md bg-[#E7F2EF] text-[#0F7B7A] flex items-center justify-center">
                <CalendarIcon className="size-5" />
              </div>
              <span className="text-[11px] font-bold text-[#0A5E5D] bg-[#E7F2EF] px-2 py-0.5 rounded-full">
                本周学习
              </span>
            </div>
            <div className="text-2xl font-bold font-serif mb-0.5 tabular-nums">
              {weeklyActiveCount}/7 天
            </div>
            <div className="text-xs text-muted-foreground font-medium">
              本周已学习 {weeklyActiveCount} 天
            </div>
          </div>
          <div
            data-testid="weekly-study-dots"
            className="flex items-center gap-1.5 mt-2.5"
            aria-hidden="true"
          >
            {weeklyActiveDays.map((act, idx) => (
              <span
                key={idx}
                data-active={act ? "true" : "false"}
                title={["周一", "周二", "周三", "周四", "周五", "周六", "周日"][idx]}
                className={
                  act
                    ? "size-2.5 rounded-full bg-[#0F7B7A]"
                    : "size-2.5 rounded-full border-[1.5px] border-[#D3E4DE] bg-transparent"
                }
              />
            ))}
          </div>
        </div>
      </div>

      {/* P0 奖牌带（真实通关次数攒牌） */}
      {(() => {
        const counts = getClearCounts();
        const totals = medalTotals(counts);
        const total = totals.bronze + totals.silver + totals.gold;
        if (total === 0) {
          const target = nextMedalTarget(counts);
          const tierLabel =
            target.tier === "bronze"
              ? "铜牌"
              : target.tier === "silver"
              ? "银牌"
              : "金牌";
          const targetCopy =
            target.maxCount === 0
              ? "通关任意音素或对话课 2 次，得第一枚铜牌"
              : `再通关 ${target.remaining} 次，得${tierLabel}`;
          return (
            <div
              data-testid="medal-next-target"
              className="bg-white border border-[#D3E4DE] rounded-[14px] px-5 py-3.5 shadow-none space-y-2"
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-black text-[#123B3C]">
                  <MedalIcon tier={target.tier} />
                  <span>下一枚奖牌</span>
                </span>
                <span className="text-xs sm:text-sm font-medium text-[#123B3C]">
                  {targetCopy}
                </span>
                <span
                  className="inline-flex items-center gap-1.5"
                  aria-label={`进度 ${target.maxCount}/${target.threshold}`}
                >
                  {Array.from({ length: target.threshold }).map((_, idx) => (
                    <span
                      key={idx}
                      data-filled={idx < target.maxCount ? "true" : "false"}
                      className={
                        idx < target.maxCount
                          ? "size-2.5 rounded-full bg-[#0F7B7A]"
                          : "size-2.5 rounded-full border-[1.5px] border-[#D3E4DE] bg-transparent"
                      }
                    />
                  ))}
                </span>
                <span className="sm:ml-auto text-xs font-medium text-muted-foreground tabular-nums">
                  累计完成次数解锁：铜 2 次 · 银 5 次 · 金 10 次
                </span>
              </div>
              <p
                data-testid="medal-rule-note"
                className="text-[11px] text-muted-foreground pt-1.5 border-t border-[#D3E4DE]/60"
              >
                通关＝完成一节音素或对话课，累计解锁奖牌
              </p>
            </div>
          );
        }
        return (
          <div
            data-testid="medal-summary"
            className="bg-white border border-[#D3E4DE] rounded-[14px] px-5 py-3.5 shadow-none space-y-2"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="text-sm font-black text-[#123B3C]">我的奖牌</span>
              <span className="inline-flex items-center gap-1 text-sm font-black tabular-nums text-[#123B3C]">
                <MedalIcon tier="bronze" />
                <span>×{totals.bronze}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-sm font-black tabular-nums text-[#123B3C]">
                <MedalIcon tier="silver" />
                <span>×{totals.silver}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-sm font-black tabular-nums text-[#123B3C]">
                <MedalIcon tier="gold" />
                <span>×{totals.gold}</span>
              </span>
              <span className="sm:ml-auto text-xs font-medium text-muted-foreground">
                累计完成次数解锁：铜 2 次 · 银 5 次 · 金 10 次
              </span>
            </div>
            <p
              data-testid="medal-rule-note"
              className="text-[11px] text-muted-foreground pt-1.5 border-t border-[#D3E4DE]/60"
            >
              通关＝完成一节音素或对话课，累计解锁奖牌
            </p>
          </div>
        );
      })()}

      {/* 1.6 外教课绑定与真实课单 */}
      <CompanionSection />

      {/* 3. My Courses Entry Row */}
      <button
        type="button"
        data-testid="courses-entry-row"
        onClick={() => navigate("/courses")}
        className="w-full bg-white border border-[#D3E4DE] hover:border-[#0F7B7A] rounded-[14px] px-5 py-4 shadow-none flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group"
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E7F2EF] text-[#0F7B7A]">
            <AwardIcon className="size-5" aria-hidden="true" />
          </span>
          <span className="text-base font-bold text-[#123B3C] truncate">
            {displayCourses.length > 0
              ? `我的课程 · ${displayCourses.length} 门在读`
              : "我的课程"}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F7B7A] shrink-0">
          <span>{displayCourses.length > 0 ? "查看全部" : "去看看课程"}</span>
          <ArrowRightIcon
            className="size-3.5 group-hover:translate-x-0.5 transition-transform"
            aria-hidden="true"
          />
        </span>
      </button>

      {/* 4. Student VIP Privileges Banner */}
      <div className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 md:p-6 shadow-none flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 text-center sm:text-left">
          <div className="size-12 rounded-md bg-[#F2A93B]/16 text-[#96690A] flex items-center justify-center shrink-0">
            <SparklesIcon className="size-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#123B3C]">正式学员权益</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              支持发音评估报告长期存档、全站原版听读资源与生词本云端同步。
            </p>
          </div>
        </div>
        {isInformalStudent && (
          <Button
            size="sm"
            variant="outline"
            className="rounded-md shrink-0 text-xs gap-1 border-[#D3E4DE]"
            onClick={() =>
              window.open("https://www.sunnybridge.qzz.io/apply.html", "_blank")
            }
          >
            <span>了解更多学员权益</span>
            <ArrowRightIcon className="size-3" />
          </Button>
        )}
      </div>

      {/* 5. 学习看板摘要区 */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <HeartHandshakeIcon className="size-5 text-[#0F7B7A]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#123B3C]">学习看板</h2>
        </div>
        <div
          data-testid="parent-summary-card"
          className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 shadow-none space-y-4"
        >
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div
              data-testid="parent-summary-phonemes"
              className="rounded-[14px] border border-[#D3E4DE] bg-[#F3FAF8] px-2 sm:px-3 py-2.5 sm:py-3 text-center"
            >
              <div className="text-[11px] font-bold text-[#4E6B69]">已攻克音素</div>
              <div className="text-lg sm:text-xl font-bold font-serif text-[#123B3C] tabular-nums mt-0.5">
                {masteredCount}/39
              </div>
            </div>
            <div
              data-testid="parent-summary-weekly"
              className="rounded-[14px] border border-[#D3E4DE] bg-[#F3FAF8] px-2 sm:px-3 py-2.5 sm:py-3 text-center"
            >
              <div className="text-[11px] font-bold text-[#4E6B69]">本周学习</div>
              <div className="text-lg sm:text-xl font-bold font-serif text-[#123B3C] tabular-nums mt-0.5">
                {weeklyActiveCount}/7 天
              </div>
            </div>
            <div
              data-testid="parent-summary-due"
              className="rounded-[14px] border border-[#D3E4DE] bg-[#F3FAF8] px-2 sm:px-3 py-2.5 sm:py-3 text-center"
            >
              <div className="text-[11px] font-bold text-[#4E6B69]">待复习</div>
              <div className="text-lg sm:text-xl font-bold font-serif text-[#123B3C] tabular-nums mt-0.5">
                {srsDue} 词
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#D3E4DE]/60">
            <p className="text-xs text-muted-foreground">
              查看自评、系统证据与接触三轨学情，以及待巩固音素清单
            </p>
            <Button
              type="button"
              size="sm"
              data-testid="view-parent-dashboard-btn"
              onClick={() => navigate("/phonemes/parent")}
              className="min-h-[40px] sm:min-h-[36px] rounded-md bg-[#0F7B7A] hover:bg-[#0A5E5D] text-white text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
            >
              <span>查看完整看板</span>
              <ArrowRightIcon className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* 6. 设置区（默认折叠） */}
      <div className="space-y-4" data-testid="parent-settings-section">
        <div className="bg-white border border-[#D3E4DE] rounded-[14px] p-4 sm:p-5 shadow-none">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <SettingsIcon className="size-5 text-[#0F7B7A]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#123B3C]">设置</h2>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="parent-settings-toggle"
              aria-expanded={parentSettingsOpen}
              aria-controls="parent-settings-panel"
              onClick={() => setParentSettingsOpen((open) => !open)}
              className="h-8 rounded-md border-[#D3E4DE] bg-[#F3FAF8] hover:bg-[#E7F2EF] px-3 text-xs font-bold text-[#0F7B7A] gap-1.5 cursor-pointer shadow-none"
            >
              <span>{parentSettingsOpen ? "收起" : "展开"}</span>
              <ChevronDownIcon
                aria-hidden="true"
                className={`size-3.5 transition-transform duration-200 ${
                  parentSettingsOpen ? "rotate-180" : ""
                }`}
              />
            </Button>
          </div>

          {parentSettingsOpen && (
            <div
              id="parent-settings-panel"
              data-testid="parent-settings-panel"
              className="mt-4 pt-2 border-t border-[#D3E4DE]/60 divide-y divide-[#D3E4DE]/60"
            >
              <LanguageSettings />
              {/* <ThemeSettings /> 深色开关已隐藏，强制浅色 */}
              {vocabularyConfig && <VocabularySettings />}
              <div
                className="flex flex-wrap items-center justify-between gap-3 py-4"
                data-testid="daily-new-limit-row"
              >
                <div>
                  <div className="mb-1">每日新词上限</div>
                  <div className="text-sm text-muted-foreground">
                    控制生词本每日新增学习词数
                  </div>
                </div>
                <div
                  className="inline-flex items-center rounded-2xl border border-[#D3E4DE] bg-[#F3FAF8] p-0.5 shrink-0"
                  role="group"
                  aria-label="每日新词上限"
                  data-testid="daily-new-limit-control"
                >
                  {DAILY_NEW_LIMIT_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={dailyNewLimit === opt}
                      data-testid={`daily-new-limit-${opt}`}
                      onClick={() => handleChangeDailyNewLimit(opt)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                        dailyNewLimit === opt
                          ? "bg-[#0F7B7A] text-white"
                          : "text-[#4E6B69] hover:text-[#123B3C]"
                      }`}
                    >
                      {opt} 词
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>


      {/* Edit Student Name Modal */}
      <Dialog open={isEditingName} onOpenChange={setIsEditingName}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <PencilIcon className="size-5 text-primary" />
              修改显示名称
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed pt-1">
              设置孩子的英文名或昵称（如 Lucas、Emma），将同步显示在个人中心与发音评估报告中。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            <div className="space-y-2">
              <label htmlFor="student-name-input" className="text-xs font-semibold text-foreground">
                显示名称
              </label>
              <Input
                id="student-name-input"
                value={newNameInput}
                onChange={(e) => setNewNameInput(e.target.value)}
                placeholder="请输入英文名或昵称，如 Lucas / 乐乐"
                className="rounded-md h-10 text-base sm:text-sm"
                autoFocus
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveName();
                  }
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                💡 建议填写孩子真实英文名（可加姓氏如 Lucas Li），让学习报告与勋章具备独一无二的专属感。
              </p>
            </div>

            <div className="pt-1 flex items-center justify-start">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs rounded-full px-2.5 bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground"
                onClick={() => setNewNameInput(defaultStudentName)}
              >
                <RotateCcwIcon className="size-3 mr-1" />
                还原为默认学员号 ({defaultStudentName})
              </Button>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              className="rounded-md"
              onClick={() => setIsEditingName(false)}
            >
              取消
            </Button>
            <Button
              size="sm"
              className="rounded-md bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold gap-1.5 cursor-pointer shadow-sm"
              onClick={handleSaveName}
            >
              <CheckIcon className="size-4 text-[#123B3C]" />
              保存名字
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>



    </div>
  );
};
