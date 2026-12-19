import React, { useContext, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  LinkIcon,
  Loader2Icon,
  MicIcon,
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  Undo2Icon,
  UnlinkIcon,
  UsersIcon,
  Volume2Icon,
} from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  toast,
} from "@renderer/components/ui";
import {
  AppSettingsProviderContext,
  usePronunciationCoach,
} from "@renderer/context";
import {
  CompanionBindPreview,
  CompanionPreviewPack,
  CompanionPronunciationError,
  CompanionReviewPack,
  CompanionStatus,
  CompanionPracticeCorrectionReason,
  CompanionPracticeItem,
  CompanionPracticeProgress,
  CompanionPracticeSet,
  CompanionStudent,
  CompanionVocabItem,
  NormalizedAssignment,
  completeCompanionPracticeSet,
  confirmBindCode,
  extractAssessmentScore,
  fetchCompanionPracticeSets,
  fetchCompanionStatus,
  fetchTodayPack,
  getAssignmentDoneItems,
  getCompanionPracticeProgress,
  getCompanionCurrentStudent,
  normalizeAssignment,
  normalizeBindCode,
  previewBindCode,
  reportAssignmentComplete,
  reportCompanionPractice,
  resolveCompanionSchedule,
  submitCompanionPracticeCorrection,
  setAssignmentDoneItems,
  setCompanionPracticeProgress,
  setCompanionCurrentStudent,
  TodayPack,
  unbindCompanion,
} from "@renderer/lib/companion-service";
import { ALL_39_PHONEMES } from "@renderer/lib/phoneme-data";
import {
  ACCOUNT_CHANGED_EVENT,
  StoredAccount,
  getStoredAccount,
  logoutAccount,
} from "@renderer/lib/account-auth-service";
import { AccountAuthPanel, AccountToolsPanel } from "@renderer/components/account-auth-panel";
import { playStandardTts } from "@renderer/lib/phonetics-coach";

const extractWordText = (item: CompanionVocabItem): string => {
  if (typeof item === "string") return item.trim();
  return (item.word || item.text || "").trim();
};

const extractWordMeaning = (item: CompanionVocabItem): string => {
  if (typeof item === "string") return "";
  return (item.meaning || "").trim();
};

const resolvePhonemeSlug = (rawSymbol: string): string | null => {
  if (!rawSymbol) return null;
  const trimmed = rawSymbol.trim();
  const clean = trimmed.replace(/[\/\[\]ˈˌ]/g, "").trim();
  if (!clean) return null;
  const match = ALL_39_PHONEMES.find(
    (p) =>
      p.symbol === trimmed ||
      p.symbol.replace(/[\/\[\]]/g, "") === clean ||
      p.id === clean ||
      p.slug.toLowerCase() === clean.toLowerCase()
  );
  return match ? match.slug : null;
};

const readHashBindCode = (searchParams: URLSearchParams): string => {
  const fromRouter = searchParams.get("bind_code");
  if (fromRouter) return normalizeBindCode(fromRouter);
  if (typeof window === "undefined") return "";
  try {
    const hash = window.location.hash || "";
    const qIdx = hash.indexOf("?");
    if (qIdx !== -1) {
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      const code = params.get("bind_code");
      if (code) return normalizeBindCode(code);
    }
    const winParams = new URLSearchParams(window.location.search || "");
    const winCode = winParams.get("bind_code");
    if (winCode) return normalizeBindCode(winCode);
  } catch {}
  return "";
};

/** 学伴二期②：下节课时间格式化。ISO/“YYYY-MM-DD HH:mm”→“12月13日 周六 19:00”（设备本地时区）；解析不了原样显示 */
const formatScheduledAt = (raw: string): string => {
  const normalized = raw.trim().replace(" ", "T");
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw.trim();
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]} ${hh}:${mm}`;
};

/** 学伴二期①③：跟读完成触发回流（带当前学员）；模拟评测不计 */
const handlePracticeSuccess = (
  assessment: unknown,
  classId: string | number,
  studentId?: string | number | null
) => {
  if (extractAssessmentScore(assessment).simulated) return;
  reportCompanionPractice(classId, studentId);
};

/** 学伴二期④：绘本作业判定——查绘本阅读进度存档是否已读完该书 */
const isOxfordBookFinished = (
  userId: string | null | undefined,
  bookId?: string
): boolean => {
  if (!bookId || typeof localStorage === "undefined") return false;
  try {
    const keys = userId
      ? [`sb_oxford_progress_v1:${userId}`]
      : Object.keys(localStorage).filter((k) =>
          k.startsWith("sb_oxford_progress_v1:")
        );
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const store = JSON.parse(raw);
      if (store && typeof store === "object" && store[bookId]?.finished) {
        return true;
      }
    }
  } catch {}
  return false;
};

const formatClassHeading = (
  pack: Pick<CompanionReviewPack, "textbook_code" | "unit_number">
): string => {
  const parts: string[] = [];
  if (pack.textbook_code) parts.push(pack.textbook_code);
  if (pack.unit_number !== undefined && pack.unit_number !== null && pack.unit_number !== "") {
    parts.push(`Unit ${pack.unit_number}`);
  }
  return parts.join(" · ") || "外教课复习课单";
};

export const CompanionSection: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useContext(AppSettingsProviderContext);
  const { openAssessment } = usePronunciationCoach();

  const isGuestUser =
    !user || Boolean(user.isGuest) || String(user.id || "").startsWith("guest_");

  const [status, setStatus] = useState<CompanionStatus | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [todayPack, setTodayPack] = useState<TodayPack | null>(null);
  const [packLoading, setPackLoading] = useState(false);

  const [bindCode, setBindCode] = useState("");
  const [bindError, setBindError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<CompanionBindPreview | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [unbindModalOpen, setUnbindModalOpen] = useState(false);
  const [unbindLoading, setUnbindLoading] = useState(false);

  // 学伴二期③多孩：当前学员 / 添加学员表单展开
  const [currentStudentId, setCurrentStudentId] = useState<string | null>(null);
  const [showAddBind, setShowAddBind] = useState(false);
  // 学伴二期④⑤：作业单项完成（本机）/ 纠音本地最佳分（乐观展示，服务端现算为准）
  // 登录统一：统一账号（portal=web）登录态，与游客练习身份并存
  const [account, setAccount] = useState<StoredAccount | null>(() =>
    getStoredAccount()
  );
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [clearPractice, setClearPractice] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  // 游客练习身份 + 已登录账号时，学伴按账号授权走，不再短路为未绑定
  const companionBlockedAsGuest = isGuestUser && !account;

  useEffect(() => {
    const sync = () => setAccount(getStoredAccount());
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
  }, []);

  const [assignmentDone, setAssignmentDone] = useState<Record<string, string[]>>({});
  const [correctionLocalBest, setCorrectionLocalBest] = useState<Record<string, number>>({});

  // 外教课练习增强 P0：已发布练习集（直连 CRM；影子/未发布/无账号 token 时为空，不显示卡）
  const [practiceSets, setPracticeSets] = useState<CompanionPracticeSet[]>([]);
  const [practiceProgress, setPracticeProgress] = useState<
    Record<number, CompanionPracticeProgress>
  >({});
  const [practiceCorrectionOpenKey, setPracticeCorrectionOpenKey] = useState<
    string | null
  >(null);
  const [practiceCorrectionBusyKey, setPracticeCorrectionBusyKey] = useState<
    string | null
  >(null);
  const practiceCompleteReportedRef = useRef<Set<number>>(new Set());
  // 手机屏优先：练习全屏单题流程（answer 检查前 / feedback 答后 / done 完成页）
  const [practiceSession, setPracticeSession] = useState<{
    setId: number;
    pos: number;
    phase: "answer" | "feedback" | "done";
    lastScore: number | null;
    explainOpen: boolean;
  } | null>(null);
  // 手机屏优先：首页二级行展开项（反馈/课表/作业/预习/账号与学员）
  const [secondaryOpen, setSecondaryOpen] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!currentStudentId || !account?.token) {
      setPracticeSets([]);
      return;
    }
    fetchCompanionPracticeSets(currentStudentId).then((sets) => {
      if (!active) return;
      setPracticeSets(sets);
      setPracticeProgress((prev) => {
        const next = { ...prev };
        for (const set of sets) {
          if (!next[set.id]) {
            next[set.id] = getCompanionPracticeProgress(
              user?.id,
              currentStudentId,
              set.id
            );
          }
        }
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [currentStudentId, account?.username, account?.token, user?.id]);

  const autoPreviewedCodeRef = useRef<string | null>(null);
  // 防双击：loading state 异步更新挡不住连点，ref 同步守卫 preview/confirm 重入
  const previewInFlightRef = useRef(false);
  const confirmInFlightRef = useRef(false);

  const bindingsOf = (st: CompanionStatus | null): CompanionStudent[] => {
    if (!st?.bound) return [];
    if (Array.isArray(st.bindings) && st.bindings.length > 0) return st.bindings;
    return st.student ? [st.student] : [];
  };

  /** 学伴二期③：定当前学员——指定 > 本机存的选择（仍在绑定内）> 首个绑定 */
  const pickCurrentStudent = (
    st: CompanionStatus | null,
    preferred?: string | number | null
  ): string | null => {
    const list = bindingsOf(st);
    if (list.length === 0) return null;
    const ids = list.map((b) => String(b.student_id));
    if (preferred !== undefined && preferred !== null && ids.includes(String(preferred))) {
      return String(preferred);
    }
    const stored = getCompanionCurrentStudent(user?.id);
    if (stored && ids.includes(stored)) return stored;
    return ids[0];
  };

  const loadBoundData = async (
    forceRefresh = false,
    studentId?: string | number | null
  ) => {
    setPackLoading(true);
    const pack = await fetchTodayPack(forceRefresh, studentId ?? currentStudentId);
    if (pack) {
      setTodayPack(pack);
    }
    setPackLoading(false);
  };

  const refreshStatusAndPack = async (
    forceRefresh = false,
    preferredStudentId?: string | number | null
  ) => {
    if (isGuestUser && !getStoredAccount()) {
      setStatus({ status: "ok", bound: false });
      setTodayPack(null);
      setStatusLoaded(true);
      return;
    }
    const nextStatus = await fetchCompanionStatus();
    if (nextStatus) {
      setStatus(nextStatus);
      if (nextStatus.bound) {
        const sid = pickCurrentStudent(nextStatus, preferredStudentId);
        setCurrentStudentId(sid);
        setCompanionCurrentStudent(user?.id, sid);
        await loadBoundData(forceRefresh, sid);
      } else {
        setCurrentStudentId(null);
        setTodayPack(null);
      }
    } else {
      setStatus({ status: "ok", bound: false });
      setTodayPack(null);
    }
    setStatusLoaded(true);
  };

  /** 学伴二期③：切换当前学员，today-pack/练习随之切换 */
  const handleSwitchStudent = async (studentId: string | number) => {
    const sid = String(studentId);
    if (sid === currentStudentId) return;
    setCurrentStudentId(sid);
    setCompanionCurrentStudent(user?.id, sid);
    setPracticeSession(null);
    setSecondaryOpen(null);
    setTodayPack(null);
    setCorrectionLocalBest({});
    await loadBoundData(false, sid);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      if (isGuestUser && !getStoredAccount()) {
        if (!active) return;
        setStatus({ status: "ok", bound: false });
        setTodayPack(null);
        setStatusLoaded(true);
        return;
      }
      const nextStatus = await fetchCompanionStatus();
      if (!active) return;
      if (nextStatus) {
        setStatus(nextStatus);
        if (nextStatus.bound) {
          const sid = pickCurrentStudent(nextStatus);
          setCurrentStudentId(sid);
          setPackLoading(true);
          const pack = await fetchTodayPack(false, sid);
          if (active) {
            if (pack) setTodayPack(pack);
            setPackLoading(false);
          }
        } else {
          setTodayPack(null);
        }
      } else {
        setStatus({ status: "ok", bound: false });
        setTodayPack(null);
      }
      setStatusLoaded(true);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companionBlockedAsGuest, user?.id, account?.username, account?.studentIds?.join(",")]);

  const handleAccountLogout = async () => {
    if (logoutLoading) return;
    setLogoutLoading(true);
    const { practiceReset } = await logoutAccount(clearPractice);
    setLogoutLoading(false);
    setLogoutOpen(false);
    setClearPractice(false);
    setAccount(null);
    toast.success(
      practiceReset
        ? "已退出账号，本机练习身份已重置为新游客"
        : "已退出账号"
    );
    setTodayPack(null);
    setCurrentStudentId(null);
    await refreshStatusAndPack(true);
  };

  const handlePreview = async (overrideCode?: string) => {
    if (previewInFlightRef.current) return;
    const code = normalizeBindCode(overrideCode ?? bindCode);
    setBindError(null);

    if (companionBlockedAsGuest) {
      const msg = "请先登录或注册账号，再输入绑定码开通学伴";
      setBindError(msg);
      toast.error(msg);
      return;
    }

    if (code.length !== 12) {
      const msg = "请输入 12 位绑定码";
      setBindError(msg);
      toast.error(msg);
      return;
    }

    previewInFlightRef.current = true;
    setPreviewLoading(true);
    const res = await previewBindCode(code).finally(() => {
      previewInFlightRef.current = false;
      setPreviewLoading(false);
    });

    if (!res) {
      const msg = "网络异常，请稍后重试";
      setBindError(msg);
      toast.error(msg);
      return;
    }

    if (res.error === "forbidden" || res.message === "请先用微信登录后再绑定") {
      // 存量服务端旧文案兼容映射（微信扫码已下线，不再原样展示）
      const msg = "请先登录或注册账号，再输入绑定码开通学伴";
      setBindError(msg);
      toast.error(msg);
      return;
    }

    if (res.valid === false || res.error || !res.student_id) {
      const msg = res.message || "绑定码无效或已过期";
      setBindError(msg);
      toast.error(msg);
      return;
    }

    setPreviewData(res);
    setPreviewModalOpen(true);
  };

  // 支持 #/profile?bind_code=<12位码> 自动填码并触发 preview（非消费，不烧码）
  useEffect(() => {
    if (!statusLoaded) return;
    const urlCode = readHashBindCode(searchParams);
    if (!urlCode || autoPreviewedCodeRef.current === urlCode) return;
    autoPreviewedCodeRef.current = urlCode;
    setBindCode(urlCode);
    if (status?.bound) setShowAddBind(true);
    if (urlCode.length === 12) {
      handlePreview(urlCode);
    } else {
      setBindError("链接中的绑定码不是 12 位，请核对后手动输入");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusLoaded, status?.bound, searchParams]);

  const handleConfirmBind = async () => {
    if (confirmInFlightRef.current) return;
    const code = normalizeBindCode(bindCode);
    if (code.length !== 12) return;
    confirmInFlightRef.current = true;
    setConfirmLoading(true);
    const res = await confirmBindCode(code).finally(() => {
      confirmInFlightRef.current = false;
      setConfirmLoading(false);
    });

    if (!res) {
      toast.error("网络异常，请稍后重试");
      return;
    }

    if (!res.bound || res.error) {
      toast.error(res.message || "绑定失败，请核对绑定码后重试");
      return;
    }

    toast.success("已成功绑定外教课学员");
    setPreviewModalOpen(false);
    setPreviewData(null);
    setBindCode("");
    setBindError(null);
    setShowAddBind(false);
    // 学伴二期③：新绑学员切为当前学员
    await refreshStatusAndPack(true, res.student?.student_id);
  };

  const handleConfirmUnbind = async () => {
    setUnbindLoading(true);
    // 学伴二期③：只解绑当前学员，其余绑定保留
    const res = await unbindCompanion(currentStudentId);
    setUnbindLoading(false);

    if (!res || res.error) {
      toast.error(res?.message || "解绑失败，请稍后重试");
      return;
    }

    toast.success("已解除该学员绑定");
    setUnbindModalOpen(false);
    setCorrectionLocalBest({});
    if (res.bound && Array.isArray(res.bindings) && res.bindings.length > 0) {
      await refreshStatusAndPack(true, res.bindings[0].student_id);
    } else if (res.bound) {
      await refreshStatusAndPack(true);
    } else {
      setTodayPack(null);
      setCurrentStudentId(null);
      setCompanionCurrentStudent(user?.id, null);
      setStatus({ status: "ok", bound: false, bindings: [] });
    }
  };

  const isBound = Boolean(status?.bound);
  const bindings = bindingsOf(status);
  const currentBinding =
    bindings.find((b) => String(b.student_id) === String(currentStudentId)) ||
    bindings[0];
  const studentName =
    todayPack?.student?.display_name ||
    currentBinding?.display_name ||
    status?.student?.display_name ||
    "外教课学员";
  const textbookCode = todayPack?.student?.textbook_code;
  const teacherName = todayPack?.student?.teacher_name;

  const review: CompanionReviewPack | null | undefined = todayPack?.review;
  const preview: CompanionPreviewPack | null | undefined = todayPack?.preview;
  // 学伴二期②课表只读：字段缺失逐项不显示，全缺失整行不渲染
  const schedule = resolveCompanionSchedule(todayPack);
  const hasSchedule = Boolean(
    schedule.scheduled_at ||
      schedule.teacher_name ||
      schedule.remaining_lessons !== undefined
  );

  const renderPhonicsEntry = (reviewPack: CompanionReviewPack) => {
    const phonics = reviewPack.phonics;
    if (!phonics) return null;

    if (phonics.type === "family") {
      const families = (phonics.families || []).filter(Boolean);
      const label =
        families.length > 0 ? `练词族 ${families.join("、")}` : "练词族";
      return (
        <div className="pt-2 border-t border-[#D3E4DE]/70 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#4E6B69] flex items-center gap-1.5">
            <SparklesIcon className="size-3.5 text-[#0F7B7A]" />
            <span>本课拼读联动</span>
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => navigate("/families")}
            className="h-8 rounded-md bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold text-xs gap-1 cursor-pointer shadow-none border-none"
          >
            <span>{label}</span>
            <ArrowRightIcon className="size-3.5" />
          </Button>
        </div>
      );
    }

    if (phonics.type === "phoneme") {
      const phonemes = (phonics.phonemes || []).filter(Boolean);
      const letters = (phonics.letters || []).filter(Boolean);
      if (phonemes.length === 0 && letters.length === 0) return null;

      return (
        <div className="pt-2 border-t border-[#D3E4DE]/70 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#4E6B69] flex items-center gap-1.5">
              <SparklesIcon className="size-3.5 text-[#0F7B7A]" />
              <span>本课音素拼读</span>
              {letters.length > 0 && (
                <span className="text-[11px] font-semibold text-[#0A5E5D] bg-[#E7F2EF] px-2 py-0.5 rounded-full">
                  字母 {letters.join(" / ")}
                </span>
              )}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {phonemes.map((sym, idx) => {
              const slug = resolvePhonemeSlug(sym);
              return (
                <button
                  key={`${sym}-${idx}`}
                  type="button"
                  onClick={() =>
                    navigate(slug ? `/phonemes/${slug}` : "/phonemes")
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#0F7B7A]/30 bg-[#F3FAF8] hover:bg-[#E7F2EF] hover:border-[#0F7B7A] px-3 py-1.5 text-xs font-bold text-[#0F7B7A] transition-colors cursor-pointer"
                >
                  <span className="font-mono">{sym}</span>
                  <ArrowRightIcon className="size-3" />
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    return null;
  };

  const renderPronunciationErrors = (
    errors: CompanionReviewPack["pronunciation_errors"],
    classId?: string | number
  ) => {
    if (!errors) return null;
    if (typeof errors === "string") {
      const trimmed = errors.trim();
      if (!trimmed) return null;
      return (
        <div className="rounded-md border border-amber-300/60 bg-amber-50/70 p-3 space-y-1">
          <div className="text-xs font-bold text-[#96690A] flex items-center gap-1.5">
            <AlertCircleIcon className="size-3.5" />
            <span>老师纠音</span>
          </div>
          <p className="text-xs text-[#123B3C] leading-relaxed">{trimmed}</p>
        </div>
      );
    }

    if (!Array.isArray(errors) || errors.length === 0) return null;

    return (
      <div className="rounded-md border border-amber-300/60 bg-amber-50/70 p-3 space-y-2">
        <div className="text-xs font-bold text-[#96690A] flex items-center gap-1.5">
          <AlertCircleIcon className="size-3.5" />
          <span>老师纠音（跟读 75 分达标，老师下节课复查）</span>
        </div>
        <div className="space-y-1.5">
          {errors.map((err: CompanionPronunciationError, idx) => {
            const corr = err.right ? correctionStatusOf(err.right) : null;
            return (
            <div
              key={idx}
              className="flex flex-wrap items-center gap-2 text-xs text-[#123B3C]"
            >
              {err.wrong && (
                <span className="line-through text-rose-600 font-medium">
                  {err.wrong}
                </span>
              )}
              {err.wrong && err.right && (
                <span className="text-[#4E6B69]">→</span>
              )}
              {err.right && (
                <button
                  type="button"
                  onClick={() => playStandardTts(err.right!)}
                  className="inline-flex items-center gap-1 rounded-2xl bg-white px-2 py-0.5 border border-[#D3E4DE] font-bold text-[#0F7B7A] hover:border-[#0F7B7A] cursor-pointer"
                >
                  <Volume2Icon className="size-3" />
                  <span>{err.right}</span>
                </button>
              )}
              {err.right && corr && (
                <span
                  data-testid="companion-correction-status"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    corr.passed
                      ? "bg-[#E7F2EF] text-[#0F7B7A]"
                      : "bg-white text-[#96690A] border border-amber-300/60"
                  }`}
                >
                  {corr.passed ? (
                    <>
                      <CheckCircle2Icon className="size-3" />
                      <span>
                        已达标{corr.bestScore !== null ? ` ${Math.round(corr.bestScore)} 分` : ""}
                      </span>
                    </>
                  ) : (
                    <span>
                      未达标{corr.bestScore !== null ? ` · 最佳 ${Math.round(corr.bestScore)} 分` : ""}
                    </span>
                  )}
                </span>
              )}
              {err.right && classId !== undefined && (
                <button
                  type="button"
                  data-testid="companion-correction-shadow-btn"
                  onClick={() =>
                    openAssessment({
                      referenceText: err.right!,
                      source: "companion",
                      contextTitle: "老师纠音跟读",
                      contextRef: `crm/${classId}/correction/${err.right}`,
                      archiveContext: {
                        source: "companion",
                        contextRef: `crm/${classId}/correction/${err.right}`,
                      },
                      onSuccess: (assessment: unknown) =>
                        handleCorrectionSuccess(assessment, classId, err.right!),
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-2xl bg-[#F2A93B]/25 hover:bg-[#F2A93B] px-2 py-0.5 text-[11px] font-bold text-[#123B3C] transition-colors cursor-pointer"
                >
                  <MicIcon className="size-3" />
                  <span>跟读纠音</span>
                </button>
              )}
              {err.note && (
                <span className="text-[11px] text-[#4E6B69]">{err.note}</span>
              )}
            </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderHomework = (homework: CompanionReviewPack["homework"]) => {
    if (!homework) return null;
    const text = Array.isArray(homework)
      ? homework.filter(Boolean).join("；")
      : String(homework).trim();
    if (!text) return null;
    return (
      <div className="rounded-md border border-[#D3E4DE] bg-[#F3FAF8] p-3 space-y-1">
        <div className="text-xs font-bold text-[#0F7B7A] flex items-center gap-1.5">
          <ClipboardListIcon className="size-3.5" />
          <span>课后作业</span>
        </div>
        <p className="text-xs text-[#123B3C] leading-relaxed">{text}</p>
      </div>
    );
  };

  // 学伴二期⑤：纠音达标状态（服务端 correction_words 现算 + 本地乐观最佳分）
  const correctionStatusOf = (word: string) => {
    const server = (todayPack?.correction_words || []).find(
      (c) => c.word.toLowerCase() === word.toLowerCase()
    );
    const local = correctionLocalBest[word.toLowerCase()];
    const best = Math.max(
      server?.best_score ?? -1,
      local ?? -1
    );
    return {
      passed: Boolean(server?.passed) || best >= 75,
      bestScore: best >= 0 ? best : null,
    };
  };

  const handleCorrectionSuccess = (
    assessment: unknown,
    classId: string | number,
    word: string
  ) => {
    const { score, simulated } = extractAssessmentScore(assessment);
    if (simulated) return;
    if (score !== null) {
      setCorrectionLocalBest((prev) => ({
        ...prev,
        [word.toLowerCase()]: Math.max(prev[word.toLowerCase()] ?? 0, score),
      }));
      if (score >= 75) toast.success(`纠音词 ${word} 已达标（${Math.round(score)} 分）`);
    }
    reportCompanionPractice(classId, currentStudentId);
  };

  // 学伴二期④：老师作业完成判定（单项跟读非模拟即完成；全项完成回流 CRM）
  const assignmentDoneOf = (a: NormalizedAssignment): string[] =>
    assignmentDone[a.id] ??
    getAssignmentDoneItems(user?.id, currentStudentId, a.id);

  const markAssignmentItemDone = (a: NormalizedAssignment, item: string) => {
    const prev = assignmentDoneOf(a);
    if (prev.includes(item)) return;
    const next = [...prev, item];
    setAssignmentDone((s) => ({ ...s, [a.id]: next }));
    setAssignmentDoneItems(user?.id, currentStudentId, a.id, next);
    const total = a.kind === "reading" ? 1 : a.items.length;
    const doneCount = a.kind === "reading" ? 1 : next.length;
    if (total > 0 && doneCount >= total && !a.completed) {
      toast.success(`老师作业「${a.title}」已完成`);
      // 无真实 id（idx- 兜底）的作业不回流，避免 CRM 收到假 id
      if (!a.id.startsWith("idx-")) {
        reportAssignmentComplete(a.id, currentStudentId, {
          kind: a.kind,
          done: doneCount,
          total,
        });
      }
    }
  };

  const handleAssignmentItemSuccess = (
    assessment: unknown,
    a: NormalizedAssignment,
    item: string
  ) => {
    if (extractAssessmentScore(assessment).simulated) return;
    markAssignmentItemDone(a, item);
    const classId = a.classId ?? review?.class_id;
    if (classId !== undefined && classId !== null) {
      reportCompanionPractice(classId, currentStudentId);
    }
  };

  // 外教课练习增强 P0：练习集渲染。标题/AI 标注原样用后端 honest_label /
  // ai_generated_label（L3/L4「阶段巩固复习」不得改写成针对性文案）；
  // 无已发布练习（影子模式）整卡不显示、不报错。缺资源纯文本 TTS+跟读降级，
  // 不拼造音频/图片 URL；跟读走现有评测（配额口径不变），模拟分不计完成。
  const practiceItemKey = (item: CompanionPracticeItem, idx: number): string =>
    `${idx}:${item.ref}`;

  const handlePracticeItemSuccess = (
    assessment: unknown,
    set: CompanionPracticeSet,
    item: CompanionPracticeItem,
    idx: number
  ) => {
    const { score, simulated } = extractAssessmentScore(assessment);
    if (simulated) return { score: null, simulated: true };
    const key = practiceItemKey(item, idx);
    const prev =
      practiceProgress[set.id] ??
      getCompanionPracticeProgress(user?.id, currentStudentId, set.id);
    const next: CompanionPracticeProgress = {
      done: prev.done.includes(key) ? prev.done : [...prev.done, key],
      scores:
        score !== null
          ? { ...prev.scores, [key]: Math.max(prev.scores[key] ?? 0, score) }
          : prev.scores,
    };
    setPracticeProgress((s) => ({ ...s, [set.id]: next }));
    setCompanionPracticeProgress(user?.id, currentStudentId, set.id, next);
    if (set.class_id) reportCompanionPractice(set.class_id, currentStudentId);
    const allDone = set.items.every((it, i) =>
      next.done.includes(practiceItemKey(it, i))
    );
    if (
      allDone &&
      set.status !== "completed" &&
      !practiceCompleteReportedRef.current.has(set.id)
    ) {
      practiceCompleteReportedRef.current.add(set.id);
      const realScores = Object.values(next.scores);
      const avg =
        realScores.length > 0
          ? realScores.reduce((a, b) => a + b, 0) / realScores.length
          : null;
      completeCompanionPracticeSet(set.id, avg).then((ok) => {
        if (ok) {
          toast.success(`「${set.honest_label || set.title || "课后练习"}」已完成`);
          setPracticeSets((sets) =>
            sets.map((s) =>
              s.id === set.id
                ? {
                    ...s,
                    status: "completed",
                    completion_score:
                      avg !== null ? Math.round(avg) : s.completion_score,
                  }
                : s
            )
          );
        } else {
          practiceCompleteReportedRef.current.delete(set.id);
        }
      });
    }
    return { score, simulated: false };
  };

  const handlePracticeCorrection = async (
    set: CompanionPracticeSet,
    reason: CompanionPracticeCorrectionReason,
    item?: CompanionPracticeItem
  ) => {
    const busyKey = `${set.id}:${item?.ref ?? "set"}:${reason}`;
    if (practiceCorrectionBusyKey) return;
    setPracticeCorrectionBusyKey(busyKey);
    const ok = await submitCompanionPracticeCorrection(
      set.id,
      reason,
      item?.ref ?? null
    );
    setPracticeCorrectionBusyKey(null);
    if (ok) {
      toast.success("已收到反馈，后续练习会避开这类题目");
      setPracticeCorrectionOpenKey(null);
    } else {
      toast.error("提交失败，请稍后重试");
    }
  };

  const practiceCorrectionButtons = (
    set: CompanionPracticeSet,
    item?: CompanionPracticeItem
  ) => {
    const reasons: { reason: CompanionPracticeCorrectionReason; label: string }[] = [
      { reason: "not_learned", label: "没学过" },
      { reason: "too_hard", label: "太难" },
      { reason: "irrelevant", label: "不相关" },
    ];
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {reasons.map(({ reason, label }) => {
          const busyKey = `${set.id}:${item?.ref ?? "set"}:${reason}`;
          return (
            <button
              key={reason}
              type="button"
              data-testid="companion-practice-correction-btn"
              disabled={practiceCorrectionBusyKey !== null}
              onClick={() => handlePracticeCorrection(set, reason, item)}
              className="inline-flex items-center rounded-full border border-[#D3E4DE] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#4E6B69] hover:bg-[#F3FAF8] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {practiceCorrectionBusyKey === busyKey ? "提交中…" : label}
            </button>
          );
        })}
      </span>
    );
  };

  // 手机屏优先①：学伴首页只留「开始练习」一个主动作。练习集标题/AI 标注
  // 原样用后端 honest_label / ai_generated_label；无已发布练习整卡不显示（静默）。
  const visiblePracticeSets = () =>
    practiceSets.filter((set) => set.items.length > 0).slice(0, 3);

  const practiceProgressOf = (set: CompanionPracticeSet) =>
    practiceProgress[set.id] ??
    getCompanionPracticeProgress(user?.id, currentStudentId, set.id);

  const practiceEntriesOf = (set: CompanionPracticeSet) =>
    set.items
      .map((item, idx) => ({
        item,
        idx,
        targetText: (item.answer_text || item.prompt_text || "").trim(),
      }))
      .filter((e) => e.targetText);

  const formatPracticeDate = (set: CompanionPracticeSet): string => {
    const raw = set.published_at || set.created_at;
    if (!raw) return "";
    const d = new Date(String(raw).replace(" ", "T"));
    if (Number.isNaN(d.getTime())) return "";
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  };

  const startPracticeSession = (set: CompanionPracticeSet) => {
    const entries = practiceEntriesOf(set);
    if (entries.length === 0) return;
    const progress = practiceProgressOf(set);
    const firstUndone = entries.findIndex(
      (e) => !progress.done.includes(practiceItemKey(e.item, e.idx))
    );
    setPracticeCorrectionOpenKey(null);
    setPracticeSession({
      setId: set.id,
      pos: firstUndone === -1 ? 0 : firstUndone,
      phase: "answer",
      lastScore: null,
      explainOpen: false,
    });
  };

  const renderPracticeHero = () => {
    const sets = visiblePracticeSets();
    if (sets.length === 0) return null;
    return (
      <>
        {sets.map((set, setIdx) => {
          const progress = practiceProgressOf(set);
          const entries = practiceEntriesOf(set);
          const doneCount = entries.filter((e) =>
            progress.done.includes(practiceItemKey(e.item, e.idx))
          ).length;
          const completed = set.status === "completed";
          const dateLabel = formatPracticeDate(set);
          const focusWords = entries
            .filter(
              (e) =>
                e.item.type === "word_follow_read" ||
                e.item.type === "phonics_drill"
            )
            .map((e) => e.targetText);
          const focusLabel = (focusWords.length > 0
            ? focusWords
            : entries.map((e) => e.targetText)
          )
            .slice(0, 3)
            .join(" / ");
          const isHero = setIdx === 0;
          return (
            <div
              key={set.id}
              data-testid="companion-practice-set-card"
              className="rounded-[22px] bg-[#F2F8F5] p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-[#0E7A6B] px-3 py-1 text-[13px] font-bold text-white">
                  课后练习
                </span>
                {set.ai_generated_label && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F0EB] px-3 py-1 text-[13px] font-bold text-[#0E7A6B]">
                    <SparklesIcon className="size-3.5" />
                    {set.ai_generated_label}
                  </span>
                )}
                {completed && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[13px] font-bold text-[#0E7A6B]">
                    <CheckCircle2Icon className="size-4" />
                    已完成
                    {typeof set.completion_score === "number" &&
                      ` · ${Math.round(set.completion_score)} 分`}
                  </span>
                )}
              </div>
              <h3 className="text-[22px] font-extrabold leading-snug text-[#12211C]">
                {set.honest_label || set.title}
              </h3>
              <p className="text-sm leading-relaxed text-[#7A8A84]">
                {[dateLabel, `${entries.length} 题`, `约 ${Math.max(1, Math.ceil(entries.length * 0.6))} 分钟`]
                  .filter(Boolean)
                  .join(" · ")}
                {doneCount > 0 && !completed && ` · 已练 ${doneCount}/${entries.length}`}
                {focusLabel && (
                  <>
                    <br />
                    重点：{focusLabel}
                  </>
                )}
              </p>
              {focusWords.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {focusWords.slice(0, 4).map((word, i) => (
                    <button
                      key={`${word}-${i}`}
                      type="button"
                      onClick={() => playStandardTts(word)}
                      className="rounded-[14px] border-[1.5px] border-[#DCE7E1] bg-white px-3.5 py-2 text-base font-semibold text-[#12211C] transition-colors hover:border-[#0E7A6B] cursor-pointer"
                      title="点击听发音"
                    >
                      {word}
                    </button>
                  ))}
                </div>
              )}
              {doneCount > 0 && (
                <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF1EF]">
                  <div
                    className="h-full rounded-full bg-[#FFC93C] transition-all"
                    style={{
                      width: `${entries.length ? Math.round((doneCount / entries.length) * 100) : 0}%`,
                    }}
                  />
                </div>
              )}
              <button
                type="button"
                data-testid="companion-practice-start-btn"
                onClick={() => startPracticeSession(set)}
                className={`w-full rounded-full font-extrabold text-white transition-colors cursor-pointer ${
                  isHero
                    ? "h-[60px] bg-[#0E7A6B] text-[19px] hover:bg-[#0A5E5D]"
                    : "h-12 bg-[#18B26B] text-base hover:bg-[#159947]"
                }`}
              >
                {completed
                  ? "再练一遍"
                  : doneCount > 0
                    ? "继续练习"
                    : "开始练习"}
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-[#7A8A84]">
                  这套练习不合适？
                </span>
                {practiceCorrectionButtons(set)}
              </div>
            </div>
          );
        })}
      </>
    );
  };

  // 手机屏优先②③：练习全屏一屏一题、无导航；底部退出 + 检查/继续大按钮。
  // 逐题听读复用 playStandardTts，跟读检查复用现有评测（配额口径不变）；
  // 只有真实分进反馈卡，模拟分不计完成、诚实提示重练。
  const practiceItemTitle = (item: CompanionPracticeItem): string => {
    if (item.type === "word_follow_read") return "跟读这个词";
    if (item.type === "phonics_drill") return "拼读练习";
    if (item.type === "pattern_drill") return "句型跟读";
    if (item.type === "grammar_drill") return "造一个短语";
    return "跟读这句话";
  };

  const practiceBucketLabel = (item: CompanionPracticeItem): string => {
    if (item.bucket === "weak") return "本节薄弱点";
    if (item.bucket === "review") return "间隔复习";
    if (item.bucket === "easy") return "易成功巩固";
    return "";
  };

  const renderPracticeSession = () => {
    if (!practiceSession) return null;
    const set = practiceSets.find((s) => s.id === practiceSession.setId);
    if (!set) return null;
    const entries = practiceEntriesOf(set);
    if (entries.length === 0) return null;
    const pos = Math.min(practiceSession.pos, entries.length - 1);
    const entry = entries[pos];
    const { item, idx, targetText } = entry;
    const isWord =
      item.type === "word_follow_read" || item.type === "phonics_drill";
    const isSentence = !isWord;
    const tiles = isWord ? [targetText] : targetText.split(/\s+/).filter(Boolean);
    const phase = practiceSession.phase;
    const progressPct = Math.round(
      ((pos + (phase === "answer" ? 0 : 1)) / entries.length) * 100
    );
    const progress = practiceProgressOf(set);
    const realScores = Object.values(progress.scores);
    const avgScore =
      realScores.length > 0
        ? Math.round(realScores.reduce((a, b) => a + b, 0) / realScores.length)
        : null;
    const correctionKey = `${set.id}:${practiceItemKey(item, idx)}`;
    const bucketLabel = practiceBucketLabel(item);

    const exitSession = () => {
      setPracticeSession(null);
      setPracticeCorrectionOpenKey(null);
    };

    const checkCurrent = () => {
      openAssessment({
        referenceText: targetText,
        source: "companion",
        contextTitle: set.honest_label || "课后练习跟读",
        contextRef: `companion-practice/${set.id}/${idx}`,
        archiveContext: {
          source: "companion",
          contextRef: `companion-practice/${set.id}/${idx}`,
        },
        onSuccess: (assessment: unknown) => {
          const result = handlePracticeItemSuccess(assessment, set, item, idx);
          if (result.simulated) {
            toast.error("本次为模拟评测，不计完成，请再检查一次");
            return;
          }
          setPracticeSession((prev) =>
            prev
              ? {
                  ...prev,
                  phase: "feedback",
                  lastScore: result.score,
                  explainOpen: false,
                }
              : prev
          );
        },
      });
    };

    const continueNext = () => {
      if (pos + 1 >= entries.length) {
        setPracticeSession((prev) =>
          prev ? { ...prev, phase: "done", explainOpen: false } : prev
        );
      } else {
        setPracticeCorrectionOpenKey(null);
        setPracticeSession((prev) =>
          prev
            ? {
                ...prev,
                pos: pos + 1,
                phase: "answer",
                lastScore: null,
                explainOpen: false,
              }
            : prev
        );
      }
    };

    return (
      <div
        data-testid="companion-practice-session"
        className="fixed inset-0 z-50 bg-white"
        role="dialog"
        aria-label={set.honest_label || "课后练习"}
      >
        <div className="mx-auto flex h-full w-full max-w-[480px] flex-col px-6 pb-7 pt-6 lg:max-w-[560px]">
          <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF1EF]">
            <div
              className="h-full rounded-full bg-[#FFC93C] transition-all"
              style={{ width: `${phase === "done" ? 100 : progressPct}%` }}
            />
          </div>
          <p className="mt-2 text-right text-xs font-semibold text-[#9AA8A2]">
            {phase === "done" ? entries.length : pos + 1}/{entries.length}
          </p>

          {phase === "done" ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center space-y-3">
              <CheckCircle2Icon className="size-16 text-[#18B26B]" />
              <h2 className="text-[28px] font-extrabold text-[#12211C]">
                练习完成
              </h2>
              <p className="text-[15px] text-[#7A8A84]">
                {set.honest_label || set.title}
                {set.ai_generated_label && ` · ${set.ai_generated_label}`}
              </p>
              {avgScore !== null && (
                <p className="text-lg font-bold text-[#159947]">
                  平均 {avgScore} 分
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col overflow-y-auto">
              <h2 className="mt-2 text-[28px] font-extrabold text-[#12211C]">
                {practiceItemTitle(item)}
              </h2>
              <p className="mt-1 text-sm text-[#7A8A84]">
                {set.honest_label || set.title}
                {set.ai_generated_label && ` · ${set.ai_generated_label}`}
              </p>

              {isSentence && (
                <div className="mt-5 rounded-[18px] border-[1.5px] border-[#E4EAE6] p-4 text-[15px] text-[#7A8A84]">
                  需要使用这样肯定句结构：
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="rounded-[10px] bg-[#2E9BFF] px-3.5 py-1.5 text-base font-bold text-white">
                      主语
                    </span>
                    <span>+</span>
                    <span className="rounded-[10px] bg-[#22C55E] px-3.5 py-1.5 text-base font-bold text-white">
                      动词
                    </span>
                    <span>+</span>
                    <span className="rounded-[10px] border-[1.5px] border-[#E4EAE6] bg-white px-3.5 py-1.5 text-base font-bold text-[#999]">
                      …
                    </span>
                  </div>
                </div>
              )}

              <div
                data-testid="companion-practice-item-row"
                className="mt-7 flex flex-wrap items-center gap-2.5"
              >
                {tiles.map((tile, tileIdx) => (
                  <span
                    key={`${tile}-${tileIdx}`}
                    className={`rounded-[18px] font-bold ${
                      isWord
                        ? "px-6 py-4 text-[32px] text-[#12211C] border-[1.5px] border-[#E4EAE6] bg-white"
                        : tileIdx === 0
                          ? "bg-[#2E9BFF] px-5 py-3.5 text-[22px] text-white"
                          : tileIdx === 1
                            ? "bg-[#22C55E] px-5 py-3.5 text-[22px] text-white"
                            : "border-[1.5px] border-[#E4EAE6] bg-white px-5 py-3.5 text-[22px] text-[#12211C]"
                    }`}
                  >
                    {tile}
                  </span>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => playStandardTts(targetText)}
                  className="inline-flex h-12 items-center gap-2 rounded-full border-[1.5px] border-[#DCE7E1] bg-white px-5 text-base font-bold text-[#0E7A6B] transition-colors hover:border-[#0E7A6B] cursor-pointer"
                >
                  <Volume2Icon className="size-5" />
                  听读
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPracticeCorrectionOpenKey(
                      practiceCorrectionOpenKey === correctionKey
                        ? null
                        : correctionKey
                    )
                  }
                  className="text-sm font-semibold text-[#9AA8A2] hover:text-[#0E7A6B] cursor-pointer"
                >
                  这题不对？
                </button>
              </div>
              {practiceCorrectionOpenKey === correctionKey && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#7A8A84]">这道题：</span>
                  {practiceCorrectionButtons(set, item)}
                </div>
              )}

              {phase === "feedback" && (
                <div
                  data-testid="companion-practice-feedback"
                  className={`mt-auto rounded-[22px] p-5 ${
                    practiceSession.lastScore !== null &&
                    practiceSession.lastScore < 75
                      ? "bg-[#FFF8EC]"
                      : "bg-[#E7F8EE]"
                  }`}
                >
                  <h3
                    className={`text-[26px] font-extrabold ${
                      practiceSession.lastScore !== null &&
                      practiceSession.lastScore < 75
                        ? "text-[#96690A]"
                        : "text-[#159947]"
                    }`}
                  >
                    {practiceSession.lastScore === null
                      ? "已完成"
                      : practiceSession.lastScore >= 75
                        ? "正确"
                        : "再试一次会更好"}
                    {practiceSession.lastScore !== null &&
                      ` · ${Math.round(practiceSession.lastScore)} 分`}
                  </h3>
                  <p
                    className={`mt-1 text-[19px] ${
                      practiceSession.lastScore !== null &&
                      practiceSession.lastScore < 75
                        ? "text-[#96690A]"
                        : "text-[#159947]"
                    }`}
                  >
                    {targetText}
                  </p>
                  <button
                    type="button"
                    data-testid="companion-practice-explain-btn"
                    onClick={() =>
                      setPracticeSession((prev) =>
                        prev ? { ...prev, explainOpen: !prev.explainOpen } : prev
                      )
                    }
                    className="mt-3.5 w-full rounded-2xl border-[1.5px] border-[#C9B8F5] bg-white py-3.5 text-center font-bold text-[#7C4DFF] transition-colors hover:bg-[#F5F0FF] cursor-pointer"
                  >
                    ✦ 解释我的答案
                  </button>
                  {practiceSession.explainOpen && (
                    <p className="mt-3 text-sm leading-relaxed text-[#4E6B69]">
                      {bucketLabel
                        ? `这道题属于「${bucketLabel}」。`
                        : "这道题来自本套练习。"}
                      {set.ai_generated_label &&
                        `本套练习${set.ai_generated_label}，`}
                      目标是把「{targetText}」读准
                      {isSentence && "，注意主语（蓝）+ 动词（绿）的顺序"}
                      。分数来自跟读评测，75 分达标。
                    </p>
                  )}
                  {practiceSession.lastScore !== null &&
                    practiceSession.lastScore < 75 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPracticeSession((prev) =>
                            prev
                              ? { ...prev, phase: "answer", explainOpen: false }
                              : prev
                          )
                        }
                        className="mt-3 w-full rounded-2xl bg-white py-3 text-center font-bold text-[#96690A] border-[1.5px] border-[#F2A93B]/60 cursor-pointer"
                      >
                        再练一次
                      </button>
                    )}
                </div>
              )}
            </div>
          )}

          <div className="mt-5 flex items-center gap-3.5">
            <button
              type="button"
              data-testid="companion-practice-exit-btn"
              onClick={exitSession}
              aria-label="退出练习"
              className="grid size-[60px] flex-none place-items-center rounded-full bg-white text-[#12211C] shadow-[0_4px_16px_rgba(0,0,0,0.12)] transition-colors hover:bg-[#F0F3F1] cursor-pointer"
            >
              <Undo2Icon className="size-6" />
            </button>
            {phase === "done" ? (
              <button
                type="button"
                onClick={exitSession}
                className="h-[60px] flex-1 rounded-full bg-[#18B26B] text-[19px] font-extrabold text-white transition-colors hover:bg-[#159947] cursor-pointer"
              >
                回到学伴首页
              </button>
            ) : phase === "feedback" ? (
              <button
                type="button"
                data-testid="companion-practice-continue-btn"
                onClick={continueNext}
                className="h-[60px] flex-1 rounded-full bg-[#18B26B] text-[19px] font-extrabold text-white transition-colors hover:bg-[#159947] cursor-pointer"
              >
                继续
              </button>
            ) : (
              <button
                type="button"
                data-testid="companion-practice-shadow-btn"
                onClick={checkCurrent}
                className="inline-flex h-[60px] flex-1 items-center justify-center gap-2 rounded-full bg-[#18B26B] text-[19px] font-extrabold text-white transition-colors hover:bg-[#159947] cursor-pointer"
              >
                <MicIcon className="size-5" />
                检查
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  // 手机屏优先①：反馈/课表/作业等收二级行，点开才展开原有内容（不删功能）
  const renderSecondaryRow = (
    key: string,
    title: string,
    subtitle: string,
    content: React.ReactNode
  ) => {
    const open = secondaryOpen === key;
    return (
      <div key={key} className="border-b border-[#EEF1EF]">
        <button
          type="button"
          data-testid={`companion-secondary-${key}`}
          aria-expanded={open}
          onClick={() => setSecondaryOpen(open ? null : key)}
          className="flex w-full items-center justify-between gap-3 px-1 py-[17px] text-left cursor-pointer"
        >
          <span className="min-w-0">
            <span className="block text-[17px] font-bold text-[#12211C]">
              {title}
            </span>
            {subtitle && (
              <span className="mt-0.5 block truncate text-[13px] text-[#9AA8A2]">
                {subtitle}
              </span>
            )}
          </span>
          {open ? (
            <ChevronDownIcon className="size-5 flex-none text-[#9AA8A2]" />
          ) : (
            <ChevronRightIcon className="size-5 flex-none text-[#9AA8A2]" />
          )}
        </button>
        {open && <div className="space-y-3 pb-4">{content}</div>}
      </div>
    );
  };

  const renderAssignments = () => {
    const list = (todayPack?.assignments || []).map((raw, idx) =>
      normalizeAssignment(raw, idx)
    );
    if (list.length === 0) return null;
    return (
      <div
        data-testid="companion-assignments-card"
        className="rounded-xl border border-[#F2A93B]/50 bg-[#FFF8EC] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-2xl bg-[#F2A93B] px-2 py-0.5 text-[11px] font-bold text-[#123B3C]">
              老师作业
            </span>
            <h3 className="text-sm font-black text-[#123B3C]">
              {studentName} 的作业（{list.length} 项）
            </h3>
          </div>
        </div>
        <div className="space-y-2.5">
          {list.map((a) => {
            const doneItems = assignmentDoneOf(a);
            const readingFinished =
              a.kind === "reading" &&
              (doneItems.includes("__reading__") ||
                isOxfordBookFinished(user?.id, a.bookId));
            const total = a.kind === "reading" ? 1 : a.items.length;
            const doneCount =
              a.kind === "reading"
                ? readingFinished
                  ? 1
                  : 0
                : a.items.filter((it) => doneItems.includes(it)).length;
            const allDone = a.completed || (total > 0 && doneCount >= total);
            return (
              <div
                key={a.id}
                data-testid="companion-assignment-row"
                className="rounded-md border border-[#D3E4DE] bg-white p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#123B3C] flex items-center gap-1.5">
                    {allDone ? (
                      <CheckCircle2Icon className="size-4 text-[#0F7B7A]" />
                    ) : (
                      <ClipboardListIcon className="size-4 text-[#D69128]" />
                    )}
                    <span>{a.title}</span>
                    <span className="text-[11px] font-semibold text-[#4E6B69]">
                      {a.kind === "vocab"
                        ? "生词"
                        : a.kind === "pattern"
                          ? "句型"
                          : a.kind === "reading"
                            ? "绘本"
                            : ""}
                      {total > 0 ? ` · ${doneCount}/${total}` : ""}
                    </span>
                  </span>
                  {allDone ? (
                    <span className="inline-flex items-center rounded-full bg-[#E7F2EF] px-2 py-0.5 text-[11px] font-bold text-[#0F7B7A]">
                      已完成
                    </span>
                  ) : (
                    a.dueDate && (
                      <span className="text-[11px] font-semibold text-[#96690A]">
                        截止 {a.dueDate}
                      </span>
                    )
                  )}
                </div>
                {a.note && (
                  <p className="text-xs text-[#4E6B69] leading-relaxed">{a.note}</p>
                )}
                {(a.kind === "vocab" || a.kind === "pattern") &&
                  a.items.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {a.items.map((item, idx) => {
                        const done = doneItems.includes(item);
                        return (
                          <div
                            key={`${item}-${idx}`}
                            className={`inline-flex items-center rounded-md border overflow-hidden ${
                              done
                                ? "border-[#0F7B7A]/40 bg-[#E7F2EF]"
                                : "border-[#D3E4DE] bg-white"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => playStandardTts(item)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-[#123B3C] hover:bg-[#E7F2EF] transition-colors cursor-pointer"
                              title="点击播放标准发音"
                            >
                              {done ? (
                                <CheckIcon className="size-3.5 text-[#0F7B7A]" />
                              ) : (
                                <Volume2Icon className="size-3.5 text-[#0F7B7A]" />
                              )}
                              <span>{item}</span>
                            </button>
                            <button
                              type="button"
                              data-testid="companion-assignment-shadow-btn"
                              onClick={() =>
                                openAssessment({
                                  referenceText: item,
                                  source: "companion",
                                  contextTitle: `老师作业跟读`,
                                  contextRef: (a.classId ?? review?.class_id) ? `crm/${a.classId ?? review?.class_id}/assignment/${a.id}/${idx}` : `assignment/${a.id}/${idx}`,
                                  archiveContext: {
                                    source: "companion",
                                    contextRef: (a.classId ?? review?.class_id) ? `crm/${a.classId ?? review?.class_id}/assignment/${a.id}/${idx}` : `assignment/${a.id}/${idx}`,
                                  },
                                  onSuccess: (assessment: unknown) =>
                                    handleAssignmentItemSuccess(assessment, a, item),
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border-l border-[#D3E4DE] bg-[#F2A93B]/20 hover:bg-[#F2A93B] text-[#123B3C] text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              <MicIcon className="size-3" />
                              <span>{done ? "再练" : "跟读"}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                {a.kind === "reading" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#123B3C] flex items-center gap-1.5">
                      <BookOpenIcon className="size-3.5 text-[#0F7B7A]" />
                      <span>{a.bookTitle || "指定绘本"}</span>
                      {a.level !== undefined && a.level !== null && (
                        <span className="text-[11px] font-semibold text-[#4E6B69]">
                          Level {a.level}
                        </span>
                      )}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      data-testid="companion-assignment-reading-btn"
                      onClick={() =>
                        navigate(
                          a.bookId
                            ? `/stories?bookId=${encodeURIComponent(a.bookId)}`
                            : a.level !== undefined && a.level !== null
                              ? `/stories?level=${encodeURIComponent(String(a.level))}`
                              : "/stories"
                        )
                      }
                      className="h-8 rounded-2xl bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] text-xs font-bold gap-1 cursor-pointer shadow-none border-none"
                    >
                      <span>去读绘本</span>
                      <ArrowRightIcon className="size-3.5" />
                    </Button>
                    {!allDone && !a.bookId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => markAssignmentItemDone(a, "__reading__")}
                        className="h-8 rounded-2xl border-[#D3E4DE] text-xs font-semibold text-[#0F7B7A] hover:bg-[#F3FAF8] cursor-pointer"
                      >
                        我已读完
                      </Button>
                    )}
                    {!allDone && a.bookId && (
                      <span className="text-[11px] text-[#4E6B69]">
                        读完后回来刷新，自动判定完成
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // 学伴二期⑥：绘本推荐入口（跳绘本页对应级别）
  const renderReadingRecommendation = () => {
    const rec = todayPack?.reading_recommendation;
    if (!rec || rec.level === undefined || rec.level === null || rec.level === "") {
      return null;
    }
    return (
      <div
        data-testid="companion-reading-recommendation"
        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D3E4DE] bg-[#F3FAF8] px-3.5 py-2.5"
      >
        <span className="text-xs text-[#123B3C] flex items-center gap-1.5 min-w-0">
          <BookOpenIcon className="size-4 shrink-0 text-[#0F7B7A]" />
          <span>
            <span className="font-black">绘本推荐 Level {rec.level}</span>
            {rec.reason && (
              <span className="text-[#4E6B69]"> · {rec.reason}</span>
            )}
          </span>
        </span>
        <Button
          type="button"
          size="sm"
          data-testid="companion-reading-jump-btn"
          onClick={() =>
            navigate(`/stories?level=${encodeURIComponent(String(rec.level))}`)
          }
          className="h-8 rounded-2xl bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] text-xs font-bold gap-1 cursor-pointer shadow-none border-none"
        >
          <span>去读这一级</span>
          <ArrowRightIcon className="size-3.5" />
        </Button>
      </div>
    );
  };


  // 学伴二期④：绘本作业读完（进度存档判定）自动回流一次
  const reportedReadingAssignmentsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const list = (todayPack?.assignments || []).map((raw, idx) =>
      normalizeAssignment(raw, idx)
    );
    for (const a of list) {
      if (
        a.kind === "reading" &&
        !a.completed &&
        !a.id.startsWith("idx-") &&
        a.bookId &&
        isOxfordBookFinished(user?.id, a.bookId) &&
        !reportedReadingAssignmentsRef.current.has(a.id)
      ) {
        reportedReadingAssignmentsRef.current.add(a.id);
        reportAssignmentComplete(a.id, currentStudentId, {
          kind: a.kind,
          done: 1,
          total: 1,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayPack?.assignments, currentStudentId, user?.id]);

  // 学伴二期③：绑定表单/确认弹窗共用（未绑定首绑 + 已绑定添加另一位学员）
  // 登录统一二期：账号卡与登录页共用 AccountAuthPanel（去重），
  // 统一账号登录/注册；绑定码入口仍在下方学伴区。
  const renderAccountCard = () => (
    <div
      data-testid="companion-account-card"
      className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 md:p-6 shadow-none space-y-3"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#0F7B7A]/12 text-[#0F7B7A]">
          <UsersIcon className="size-4" />
        </span>
        <div>
          <h2 className="text-base font-black text-[#123B3C]">
            {"我的账号"}
          </h2>
          <p className="text-xs text-[#4E6B69]">
            {account
              ? account.studentIds.length > 0
                ? `已登录 ${account.username}，已绑定 ${account.studentIds.length} 位学员，学伴与家长端已开通（换设备登录同一账号即可）`
                : `已登录 ${account.username}，尚未绑定学员，练习记录挂账号跨设备同步；报课后输入 12 位绑定码，自动开通学伴与家长端`
              : "登录后看老师反馈与课表"}
          </p>
        </div>
      </div>
      {account ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F2EF] px-2.5 py-0.5 text-xs font-bold text-[#0F7B7A]">
            {account.username}
            {account.studentIds.length > 0
              ? ` · ${account.studentIds.length} 位学员`
              : " · 未绑定学员"}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="companion-account-logout-btn"
            onClick={() => setLogoutOpen(true)}
            className="h-8 rounded-md border-[#D3E4DE] text-xs font-semibold text-[#4E6B69] hover:text-rose-600 hover:border-rose-300 cursor-pointer"
          >
            退出账号
          </Button>
          <div className="w-full">
            <AccountToolsPanel onDeleted={() => setAccount(null)} />
          </div>
          {account.linkStatus === "linked_elsewhere" && (
            <p className="w-full text-[11px] font-semibold text-amber-700">
              本机练习档案已关联其他账号，未自动转移；学伴按原有关联/设备绑定显示，如需转移请联系管理员。
            </p>
          )}
        </div>
      ) : (
        <AccountAuthPanel
          compact
          testIdPrefix="companion-account"
          onSuccess={(acct) => {
            setAccount(acct);
            if (acct.studentIds.length === 0) {
              toast.success("已登录，绑定学员后学伴内容会自动显示");
            }
            void refreshStatusAndPack(true);
          }}
        />
      )}
    </div>
  );

  const renderLogoutDialog = () => (
    <Dialog open={logoutOpen} onOpenChange={setLogoutOpen}>
      <DialogContent className="sm:max-w-md rounded-[20px] border-[#D3E4DE] bg-white overscroll-contain">
        <DialogHeader>
          <DialogTitle className="text-base font-black text-[#123B3C]">
            退出账号
          </DialogTitle>
          <DialogDescription className="text-xs text-[#4E6B69]">
            退出后本机不再按账号显示学伴学员，其他设备不受影响。本机练习档案默认保留，可继续练习。
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-start gap-2 text-xs text-[#123B3C] cursor-pointer">
          <input
            type="checkbox"
            checked={clearPractice}
            onChange={(e) => setClearPractice(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            同时清除本机练习身份，重置为新游客（公用/二手设备防串号）
          </span>
        </label>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={logoutLoading}
            className="rounded-md border-[#D3E4DE]"
            onClick={() => setLogoutOpen(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="companion-account-logout-confirm"
            disabled={logoutLoading}
            onClick={handleAccountLogout}
            className="rounded-md bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold cursor-pointer shadow-none border-none"
          >
            {logoutLoading && <Loader2Icon className="size-3.5 mr-1.5 animate-spin" />}
            <span>确认退出</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const renderBindForm = () => (
    <>
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handlePreview();
      }}
      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
    >
      <Input
        data-testid="companion-code-input"
        aria-label="外教课绑定码"
        value={bindCode}
        maxLength={12}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        disabled={previewLoading}
        onChange={(e) => {
          setBindCode(normalizeBindCode(e.target.value));
          if (bindError) setBindError(null);
        }}
        placeholder="输入 12 位绑定码（大小写敏感）"
        className="h-10 rounded-md border-[#D3E4DE] bg-[#F3FAF8]/60 font-mono text-sm font-bold tracking-wider sm:max-w-sm"
      />
      <Button
        type="submit"
        data-testid="companion-preview-btn"
        disabled={previewLoading}
        className="h-10 px-5 rounded-md bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold text-xs cursor-pointer shadow-none border-none"
      >
        {previewLoading && (
          <Loader2Icon className="size-3.5 mr-1.5 animate-spin" />
        )}
        <span>验证</span>
      </Button>
    </form>

    {bindError && (
      <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
        <AlertCircleIcon className="size-3.5 shrink-0" />
        <span>{bindError}</span>
      </p>
    )}
    </>
  );

  const renderBindDialog = () => (
    <Dialog open={previewModalOpen} onOpenChange={setPreviewModalOpen}>
      <DialogContent className="sm:max-w-md rounded-[20px] border-[#D3E4DE] bg-white overscroll-contain">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black text-[#123B3C]">
            <GraduationCapIcon className="size-5 text-[#0F7B7A]" />
            <span>确认绑定外教课学员</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-[#4E6B69]">
            请核对以下学员信息，确认无误后完成绑定。
          </DialogDescription>
        </DialogHeader>

        {previewData && (
          <div className="rounded-md border border-[#D3E4DE] bg-[#F3FAF8] p-4 space-y-2 text-xs text-[#123B3C]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4E6B69]">学员姓名</span>
              <span className="font-bold">
                {previewData.display_name || "—"}
                {previewData.masked_name ? `（${previewData.masked_name}）` : ""}
              </span>
            </div>
            {previewData.textbook_code && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#4E6B69]">在读教材</span>
                <span className="font-bold text-[#0F7B7A]">
                  {previewData.textbook_code}
                </span>
              </div>
            )}
            {previewData.already_bound && (
              <p className="pt-1 text-[11px] font-semibold text-amber-700">
                提示：该学员已绑定当前账号，确认后将更新绑定。
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={confirmLoading}
            className="rounded-md border-[#D3E4DE]"
            onClick={() => setPreviewModalOpen(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="companion-confirm-btn"
            disabled={confirmLoading}
            onClick={handleConfirmBind}
            className="rounded-md bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold gap-1.5 cursor-pointer shadow-none border-none"
          >
            {confirmLoading ? (
              <Loader2Icon className="size-3.5 animate-spin" />
            ) : (
              <CheckIcon className="size-4" />
            )}
            <span>确认绑定</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );


  // 手机屏优先：原复习/预习/学员切换内容原样收进二级行展开区
  const renderReviewCard = () => (
    <>
  {/* 复习卡 */}
  {review && (
    <div
      data-testid="companion-review-card"
      className="rounded-xl border border-[#0F7B7A]/25 bg-[#F3FAF8]/65 p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-2xl bg-[#0F7B7A] px-2 py-0.5 text-[11px] font-bold text-white">
            课后复习
          </span>
          <h3 className="text-sm font-black text-[#123B3C]">
            {formatClassHeading(review)}
          </h3>
        </div>
        {review.date && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4E6B69]">
            <CalendarIcon className="size-3.5" />
            <span>{review.date}</span>
          </span>
        )}
      </div>

      {/* 生词 chips */}
      {Array.isArray(review.vocab) && review.vocab.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#4E6B69]">
            重点生词（点击听发音，或点跟读打分）
          </div>
          <div className="flex flex-wrap gap-2">
            {review.vocab.map((item, idx) => {
              const word = extractWordText(item);
              const meaning = extractWordMeaning(item);
              if (!word) return null;
              return (
                <div
                  key={`${word}-${idx}`}
                  data-testid="companion-word-chip"
                  className="inline-flex items-center rounded-md border border-[#D3E4DE] bg-white overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => playStandardTts(word)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-[#123B3C] hover:bg-[#E7F2EF] transition-colors cursor-pointer"
                    title="点击播放标准发音"
                  >
                    <Volume2Icon className="size-3.5 text-[#0F7B7A]" />
                    <span>{word}</span>
                    {meaning && (
                      <span className="text-[11px] font-normal text-[#4E6B69]">
                        {meaning}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="companion-shadow-btn"
                    onClick={() =>
                      openAssessment({
                        referenceText: word,
                        translation: meaning || undefined,
                        source: "companion",
                        contextTitle: "外教课生词跟读",
                        contextRef: `crm/${review.class_id}/vocab/${word}`,
                        archiveContext: {
                          source: "companion",
                          contextRef: `crm/${review.class_id}/vocab/${word}`,
                        },
                        onSuccess: (assessment: unknown) =>
                          handlePracticeSuccess(
                            assessment,
                            review.class_id,
                            currentStudentId
                          ),
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border-l border-[#D3E4DE] bg-[#F2A93B]/20 hover:bg-[#F2A93B] text-[#123B3C] text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    <MicIcon className="size-3" />
                    <span>跟读</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 句型列表 */}
      {Array.isArray(review.patterns) && review.patterns.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#4E6B69]">核心句型</div>
          <div className="space-y-2">
            {review.patterns.map((pattern, idx) => (
              <div
                key={`${pattern.text}-${idx}`}
                data-testid="companion-pattern-row"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border border-[#D3E4DE] bg-white px-3 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-bold text-[#123B3C] leading-snug">
                    {pattern.text}
                  </p>
                  {pattern.translation && (
                    <p className="text-xs text-[#4E6B69]">
                      {pattern.translation}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => playStandardTts(pattern.text)}
                    className="h-8 rounded-2xl border-[#D3E4DE] text-xs font-semibold text-[#0F7B7A] hover:bg-[#E7F2EF] gap-1 cursor-pointer"
                  >
                    <Volume2Icon className="size-3.5" />
                    <span>听读</span>
                  </Button>
                  {pattern.follow_read && (
                    <Button
                      type="button"
                      size="sm"
                      data-testid="companion-shadow-btn"
                      onClick={() =>
                        openAssessment({
                          referenceText: pattern.text,
                          translation: pattern.translation || undefined,
                          source: "companion",
                          contextTitle: "外教课句型跟读",
                          contextRef: `crm/${review.class_id}/pattern/${idx}`,
                          archiveContext: {
                            source: "companion",
                            contextRef: `crm/${review.class_id}/pattern/${idx}`,
                          },
                          onSuccess: (assessment: unknown) =>
                            handlePracticeSuccess(
                              assessment,
                              review.class_id,
                              currentStudentId
                            ),
                        })
                      }
                      className="h-8 rounded-2xl bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] text-xs font-bold gap-1 cursor-pointer shadow-none border-none"
                    >
                      <MicIcon className="size-3.5" />
                      <span>跟读</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 老师纠音 */}
      {renderPronunciationErrors(review.pronunciation_errors, review.class_id)}

      {/* 课后作业 */}
      {renderHomework(review.homework)}

      {/* 拼读入口 */}
      {renderPhonicsEntry(review)}
    </div>
  )}
    </>
  );

  const renderPreviewCard = () => (
    <>
  {/* 预习卡 */}
  {preview && (
    <div
      data-testid="companion-preview-card"
      className="rounded-xl border border-[#D3E4DE] bg-white p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-2xl bg-[#E7F2EF] px-2 py-0.5 text-[11px] font-bold text-[#0F7B7A]">
            下节课预习
          </span>
          {(preview.textbook_code || preview.unit_number !== undefined) && (
            <h3 className="text-sm font-black text-[#123B3C]">
              {formatClassHeading(preview)}
            </h3>
          )}
        </div>
        {(preview.scheduled_date || preview.date) && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4E6B69]">
            <CalendarIcon className="size-3.5" />
            <span>{preview.scheduled_date || preview.date}</span>
          </span>
        )}
      </div>

      {Array.isArray(preview.vocab) && preview.vocab.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {preview.vocab.map((item, idx) => {
            const word = extractWordText(item);
            const meaning = extractWordMeaning(item);
            if (!word) return null;
            return (
              <button
                key={`${word}-${idx}`}
                type="button"
                onClick={() => playStandardTts(word)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D3E4DE] bg-[#F3FAF8] hover:bg-[#E7F2EF] px-3 py-1.5 text-xs font-bold text-[#123B3C] transition-colors cursor-pointer"
              >
                <Volume2Icon className="size-3.5 text-[#0F7B7A]" />
                <span>{word}</span>
                {meaning && (
                  <span className="text-[11px] font-normal text-[#4E6B69]">
                    {meaning}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {preview.preview_note && (
        <p className="text-xs text-[#4E6B69] leading-relaxed flex items-start gap-1.5">
          <BookOpenIcon className="size-3.5 text-[#0F7B7A] shrink-0 mt-0.5" />
          <span>{preview.preview_note}</span>
        </p>
      )}
    </div>
  )}
    </>
  );

  const renderStudentSwitcher = () => (
    <>
  {/* 学伴二期③多孩：学员切换 + 添加另一位学员 */}
  <div
    data-testid="companion-student-switcher"
    className="flex flex-wrap items-center gap-2"
  >
    <span className="text-xs font-bold text-[#4E6B69] flex items-center gap-1.5">
      <UsersIcon className="size-3.5 text-[#0F7B7A]" />
      <span>当前学员</span>
    </span>
    {bindings.map((b) => {
      const active = String(b.student_id) === String(currentStudentId);
      return (
        <button
          key={String(b.student_id)}
          type="button"
          data-testid="companion-student-chip"
          onClick={() => handleSwitchStudent(b.student_id)}
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer border ${
            active
              ? "bg-[#0F7B7A] text-white border-[#0F7B7A]"
              : "bg-[#F3FAF8] text-[#0F7B7A] border-[#D3E4DE] hover:border-[#0F7B7A]"
          }`}
        >
          {active && <CheckIcon className="size-3" />}
          <span>{b.display_name || `学员 ${b.student_id}`}</span>
        </button>
      );
    })}
    <button
      type="button"
      data-testid="companion-add-student-btn"
      onClick={() => setShowAddBind((v) => !v)}
      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold text-[#96690A] border border-dashed border-[#F2A93B] bg-[#FFF8EC] hover:bg-[#F2A93B]/20 transition-colors cursor-pointer"
    >
      <PlusIcon className="size-3" />
      <span>添加学员</span>
    </button>
  </div>
  {showAddBind && (
    <div
      data-testid="companion-add-bind-panel"
      className="rounded-md border border-[#D3E4DE] bg-[#F3FAF8]/60 p-3.5 space-y-2.5"
    >
      <p className="text-xs text-[#4E6B69]">
        输入另一位学员的 12 位绑定码，绑定后可切换查看各自课单与作业
      </p>
      {renderBindForm()}
    </div>
  )}
    </>
  );

  if (!isBound) {
    return (
      <div
        data-testid="companion-mobile-shell"
        className="mx-auto w-full max-w-[480px] space-y-4 lg:max-w-[560px]"
      >
        {renderAccountCard()}
        <div
          data-testid="companion-bind-card"
          className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 md:p-6 shadow-none space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#0F7B7A]/12 text-[#0F7B7A]">
                <LinkIcon className="size-4" />
              </span>
              <div>
                <h2 className="text-base font-black text-[#123B3C]">
                  绑定外教课学员
                </h2>
                <p className="text-xs text-[#4E6B69]">
                  输入老师发放的 12 位绑定码，课后生词、句型与预习自动同步
                </p>
              </div>
            </div>
          </div>

          {renderBindForm()}
        </div>

        {renderBindDialog()}
        {renderLogoutDialog()}
      </div>
    );
  }

  const scheduleSubtitle = [
    schedule.scheduled_at
      ? `下节课 ${formatScheduledAt(schedule.scheduled_at)}`
      : "",
    schedule.teacher_name ? `授课 ${schedule.teacher_name}` : "",
    schedule.remaining_lessons !== undefined
      ? `剩余 ${schedule.remaining_lessons} 课时`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const assignmentCount = todayPack?.assignments?.length || 0;
  const hasAssignments =
    assignmentCount > 0 || Boolean(todayPack?.reading_recommendation?.level);
  const hasAnyContent = Boolean(
    review ||
      preview ||
      hasAssignments ||
      visiblePracticeSets().length > 0
  );

  // 手机屏优先①：容器手机宽居中（大屏只放大到 560px，不另布局）；
  // 首页单列只留「开始练习」主动作，反馈/课表/作业/预习/账号收二级行。
  return (
    <div
      data-testid="companion-mobile-shell"
      className="mx-auto w-full max-w-[480px] lg:max-w-[560px]"
    >
      <div
        data-testid="companion-bound-card"
        className="rounded-[22px] bg-white p-5 shadow-none md:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[28px] font-extrabold leading-tight text-[#12211C]">
              外教课练习
            </h2>
            {(scheduleSubtitle || textbookCode || teacherName) && (
              <p className="mt-1.5 text-[15px] text-[#7A8A84]">
                {[
                  schedule.remaining_lessons !== undefined
                    ? `剩余 ${schedule.remaining_lessons} 课时`
                    : "",
                  schedule.scheduled_at
                    ? `下节课 ${formatScheduledAt(schedule.scheduled_at)}`
                    : "",
                  textbookCode || "",
                  teacherName || "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {todayPack?.stale && (
              <p className="mt-1 text-[11px] font-medium text-amber-700">
                课单同步延迟，显示的是上次内容
              </p>
            )}
          </div>
          <span className="inline-flex flex-none items-center gap-1 rounded-full bg-[#E3F0EB] px-3 py-1 text-[13px] font-bold text-[#0E7A6B]">
            {studentName}
          </span>
        </div>

        {packLoading && !todayPack && (
          <div className="mt-4 flex items-center gap-2 rounded-[18px] bg-[#F2F8F5] p-4 text-sm text-[#7A8A84]">
            <Loader2Icon className="size-4 animate-spin text-[#0E7A6B]" />
            <span>正在同步外教课练习课单…</span>
          </div>
        )}

        {/* 主动作：已发布练习（无已发布练习时静默不显卡） */}
        <div className="mt-4 space-y-3">{renderPracticeHero()}</div>

        {/* 二级行：原有内容全部可达，不删功能 */}
        <div className="mt-2">
          {review &&
            renderSecondaryRow(
              "feedback",
              "老师反馈",
              [formatClassHeading(review), review.date || ""]
                .filter(Boolean)
                .join(" · "),
              renderReviewCard()
            )}
          {hasSchedule &&
            renderSecondaryRow(
              "schedule",
              "课表",
              scheduleSubtitle,
              <div
                data-testid="companion-schedule-row"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[18px] bg-[#F2F8F5] px-4 py-3 text-sm text-[#12211C]"
              >
                {schedule.scheduled_at && (
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <CalendarIcon className="size-4 text-[#0E7A6B]" />
                    <span>下节课 {formatScheduledAt(schedule.scheduled_at)}</span>
                  </span>
                )}
                {schedule.teacher_name && (
                  <span className="font-semibold text-[#7A8A84]">
                    授课 {schedule.teacher_name}
                  </span>
                )}
                {schedule.remaining_lessons !== undefined && (
                  <span className="font-semibold text-[#7A8A84]">
                    剩余{" "}
                    <span className="font-extrabold text-[#0E7A6B]">
                      {schedule.remaining_lessons}
                    </span>{" "}
                    课时
                  </span>
                )}
              </div>
            )}
          {hasAssignments &&
            renderSecondaryRow(
              "homework",
              "课后作业",
              assignmentCount > 0 ? `${assignmentCount} 项` : "绘本推荐",
              <>
                {renderAssignments()}
                {renderReadingRecommendation()}
              </>
            )}
          {preview &&
            renderSecondaryRow(
              "preview",
              "下节课预习",
              [
                formatClassHeading(preview),
                preview.scheduled_date || preview.date || "",
              ]
                .filter(Boolean)
                .join(" · "),
              renderPreviewCard()
            )}
          {renderSecondaryRow(
            "account",
            "账号与学员",
            bindings.length > 1
              ? `${bindings.length} 位学员 · 当前 ${studentName}`
              : studentName,
            <>
              {renderAccountCard()}
              {renderStudentSwitcher()}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={packLoading}
                  onClick={() => loadBoundData(true, currentStudentId)}
                  className="h-9 rounded-full border-[#DCE7E1] text-xs font-semibold text-[#0E7A6B] hover:bg-[#F2F8F5] gap-1 cursor-pointer"
                >
                  <RefreshCwIcon
                    className={`size-3.5 ${packLoading ? "animate-spin" : ""}`}
                  />
                  <span>刷新课单</span>
                </Button>
                {currentBinding?.device_bound !== false ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="companion-unbind-btn"
                    onClick={() => setUnbindModalOpen(true)}
                    className="h-9 rounded-full border-[#DCE7E1] text-xs font-semibold text-[#7A8A84] hover:text-rose-600 hover:border-rose-300 gap-1 cursor-pointer"
                  >
                    <UnlinkIcon className="size-3.5" />
                    <span>{bindings.length > 1 ? "解绑当前学员" : "解绑"}</span>
                  </Button>
                ) : (
                  <span className="text-[11px] font-semibold text-[#7A8A84]">
                    账号授权学员，退出账号后不再显示
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {!packLoading && !hasAnyContent && (
          <div className="mt-4 rounded-[18px] bg-[#F2F8F5] p-4 text-sm text-[#7A8A84]">
            暂无外教课课单，课程结束后将自动同步复习与预习内容。
          </div>
        )}
      </div>

      {renderBindDialog()}

      {/* 解绑二次确认弹窗 */}
      <Dialog open={unbindModalOpen} onOpenChange={setUnbindModalOpen}>
        <DialogContent className="sm:max-w-sm rounded-[20px] border-[#D3E4DE] bg-white overscroll-contain">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-[#123B3C]">
              解除外教课绑定
            </DialogTitle>
            <DialogDescription className="text-xs text-[#4E6B69] pt-1">
              解绑 {studentName} 后将不再同步该学员课单
              {bindings.length > 1 ? "，其他学员绑定不受影响" : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              autoFocus
              className="rounded-md border-[#D3E4DE]"
              onClick={() => setUnbindModalOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              data-testid="companion-unbind-confirm-btn"
              disabled={unbindLoading}
              onClick={handleConfirmUnbind}
              className="rounded-md font-bold cursor-pointer"
            >
              {unbindLoading && (
                <Loader2Icon className="size-3.5 mr-1 animate-spin" />
              )}
              <span>确认解绑</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {renderLogoutDialog()}
      {renderPracticeSession()}
    </div>
  );
};
