import React, { useContext, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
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
  CompanionStudent,
  CompanionVocabItem,
  NormalizedAssignment,
  confirmBindCode,
  extractAssessmentScore,
  fetchCompanionStatus,
  fetchTodayPack,
  getAssignmentDoneItems,
  getCompanionCurrentStudent,
  normalizeAssignment,
  normalizeBindCode,
  previewBindCode,
  reportAssignmentComplete,
  reportCompanionPractice,
  resolveCompanionSchedule,
  setAssignmentDoneItems,
  setCompanionCurrentStudent,
  TodayPack,
  unbindCompanion,
} from "@renderer/lib/companion-service";
import { ALL_39_PHONEMES } from "@renderer/lib/phoneme-data";
import {
  ACCOUNT_CHANGED_EVENT,
  StoredAccount,
  getStoredAccount,
  linkStatusMessage,
  loginWithAccount,
  logoutAccount,
} from "@renderer/lib/account-auth-service";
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
  // 登录统一一期：家长账号（portal=web）登录态，与微信/游客练习身份并存
  const [account, setAccount] = useState<StoredAccount | null>(() =>
    getStoredAccount()
  );
  const [acctUsername, setAcctUsername] = useState("");
  const [acctPassword, setAcctPassword] = useState("");
  const [acctError, setAcctError] = useState<string | null>(null);
  const [acctLoading, setAcctLoading] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [clearPractice, setClearPractice] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  // 游客练习身份 + 已登录家长账号时，学伴按账号授权走，不再短路为未绑定
  const companionBlockedAsGuest = isGuestUser && !account;

  useEffect(() => {
    const sync = () => setAccount(getStoredAccount());
    window.addEventListener(ACCOUNT_CHANGED_EVENT, sync);
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, sync);
  }, []);

  const [assignmentDone, setAssignmentDone] = useState<Record<string, string[]>>({});
  const [correctionLocalBest, setCorrectionLocalBest] = useState<Record<string, number>>({});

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

  const handleAccountLogin = async () => {
    if (acctLoading) return;
    const username = acctUsername.trim();
    if (!username || !acctPassword) {
      setAcctError("请输入家长账号和密码");
      return;
    }
    setAcctLoading(true);
    setAcctError(null);
    const res = await loginWithAccount(username, acctPassword);
    setAcctLoading(false);
    if (res.ok === false) {
      // 429 锁定 / 403 未绑定学员 / 401 密码错误均已在 service 层转成可读提示
      setAcctError(res.message);
      toast.error(res.message);
      return;
    }
    setAcctPassword("");
    setAccount(res.account);
    toast.success("家长账号登录成功");
    const linkMsg = linkStatusMessage(res.account.linkStatus);
    if (linkMsg) {
      if (res.account.linkStatus === "linked_elsewhere") toast.error(linkMsg);
      else toast.success(linkMsg);
    }
    if (res.account.studentIds.length === 0) {
      toast.error("该账号尚未绑定学员，绑定后学伴内容会自动显示");
    }
    await refreshStatusAndPack(true);
  };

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
        : "已退出家长账号"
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
      const msg = "请先用微信登录后再绑定，或用家长账号登录查看学伴";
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
      const msg = res.message || "请先用微信登录后再绑定";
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
  // 登录统一一期：家长账号登录卡（与绑定码入口并存；微信扫码仍是练习身份）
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
          <h2 className="text-base font-black text-[#123B3C]">家长账号</h2>
          <p className="text-xs text-[#4E6B69]">
            {account
              ? `已登录 ${account.username}，学伴按账号学员显示（换设备登录同一账号即可，不用重新绑定）`
              : "用家长端同一套账号密码登录，学伴学员自动带过来；微信扫码仍是本机练习身份"}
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
          {account.linkStatus === "linked_elsewhere" && (
            <p className="w-full text-[11px] font-semibold text-amber-700">
              本机练习档案已关联其他账号，未自动转移；学伴按原有关联/设备绑定显示，如需转移请联系管理员。
            </p>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAccountLogin();
          }}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <Input
            data-testid="companion-account-username"
            aria-label="家长账号"
            value={acctUsername}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={acctLoading}
            onChange={(e) => {
              setAcctUsername(e.target.value);
              if (acctError) setAcctError(null);
            }}
            placeholder="家长账号（与家长端相同）"
            className="h-10 rounded-md border-[#D3E4DE] bg-[#F3FAF8]/60 text-sm sm:max-w-[220px]"
          />
          <Input
            data-testid="companion-account-password"
            aria-label="家长账号密码"
            type="password"
            value={acctPassword}
            disabled={acctLoading}
            onChange={(e) => {
              setAcctPassword(e.target.value);
              if (acctError) setAcctError(null);
            }}
            placeholder="密码"
            className="h-10 rounded-md border-[#D3E4DE] bg-[#F3FAF8]/60 text-sm sm:max-w-[200px]"
          />
          <Button
            type="submit"
            data-testid="companion-account-login-btn"
            disabled={acctLoading}
            className="h-10 px-5 rounded-md bg-[#0F7B7A] hover:bg-[#0B6362] text-white font-bold text-xs cursor-pointer shadow-none border-none"
          >
            {acctLoading && <Loader2Icon className="size-3.5 mr-1.5 animate-spin" />}
            <span>登录</span>
          </Button>
        </form>
      )}
      {acctError && (
        <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
          <AlertCircleIcon className="size-3.5 shrink-0" />
          <span>{acctError}</span>
        </p>
      )}
    </div>
  );

  const renderLogoutDialog = () => (
    <Dialog open={logoutOpen} onOpenChange={setLogoutOpen}>
      <DialogContent className="sm:max-w-md rounded-[20px] border-[#D3E4DE] bg-white overscroll-contain">
        <DialogHeader>
          <DialogTitle className="text-base font-black text-[#123B3C]">
            退出家长账号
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
            同时清除本机练习身份，重置为新游客（公用/二手设备防串号；微信登录的练习身份需另行退出微信）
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

  if (!isBound) {
    return (
      <div className="space-y-4">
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

  return (
    <div className="space-y-4">
      {renderAccountCard()}
      <div
        data-testid="companion-bound-card"
        className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 md:p-6 shadow-none space-y-4"
      >
        {/* 头部：学员信息 + 刷新 + 解绑 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#0F7B7A]/12 text-[#0F7B7A]">
              <GraduationCapIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-black text-[#123B3C]">
                  外教课练习
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F2EF] px-2.5 py-0.5 text-xs font-bold text-[#0F7B7A]">
                  {studentName}
                </span>
                {textbookCode && (
                  <span className="text-[11px] font-semibold text-[#4E6B69]">
                    {textbookCode}
                  </span>
                )}
                {teacherName && (
                  <span className="text-[11px] font-semibold text-[#4E6B69]">
                    · {teacherName}
                  </span>
                )}
              </div>
              {todayPack?.stale && (
                <p className="text-[11px] font-medium text-amber-700 mt-0.5">
                  课单同步延迟，显示的是上次内容
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={packLoading}
              onClick={() => loadBoundData(true, currentStudentId)}
              className="h-8 rounded-md border-[#D3E4DE] text-xs font-semibold text-[#0F7B7A] hover:bg-[#F3FAF8] gap-1 cursor-pointer"
            >
              <RefreshCwIcon
                className={`size-3.5 ${packLoading ? "animate-spin" : ""}`}
              />
              <span>刷新</span>
            </Button>
            {currentBinding?.device_bound !== false ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="companion-unbind-btn"
                onClick={() => setUnbindModalOpen(true)}
                className="h-8 rounded-md border-[#D3E4DE] text-xs font-semibold text-[#4E6B69] hover:text-rose-600 hover:border-rose-300 gap-1 cursor-pointer"
              >
                <UnlinkIcon className="size-3.5" />
                <span>{bindings.length > 1 ? "解绑当前学员" : "解绑"}</span>
              </Button>
            ) : (
              <span className="text-[11px] font-semibold text-[#4E6B69]">
                账号授权学员，退出账号后不再显示
              </span>
            )}
          </div>
        </div>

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

        {/* 学伴二期②课表只读行：下节课时间 · 老师 · 剩余课时（缺字段逐项隐藏） */}
        {hasSchedule && (
          <div
            data-testid="companion-schedule-row"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[#D3E4DE] bg-[#F3FAF8] px-3.5 py-2.5 text-xs text-[#123B3C]"
          >
            {schedule.scheduled_at && (
              <span className="inline-flex items-center gap-1.5 font-bold">
                <CalendarIcon className="size-3.5 text-[#0F7B7A]" />
                <span>下节课 {formatScheduledAt(schedule.scheduled_at)}</span>
              </span>
            )}
            {schedule.teacher_name && (
              <span className="font-semibold text-[#4E6B69]">
                授课 {schedule.teacher_name}
              </span>
            )}
            {schedule.remaining_lessons !== undefined && (
              <span className="font-semibold text-[#4E6B69]">
                剩余{" "}
                <span className="font-black text-[#0F7B7A]">
                  {schedule.remaining_lessons}
                </span>{" "}
                课时
              </span>
            )}
          </div>
        )}

        {/* 学伴二期④老师作业 + ⑥绘本推荐 */}
        {renderAssignments()}
        {renderReadingRecommendation()}

        {/* 课单加载状态 */}
        {packLoading && !todayPack && (
          <div className="rounded-md border border-[#D3E4DE] bg-[#F3FAF8] p-4 flex items-center gap-2 text-xs text-[#4E6B69]">
            <Loader2Icon className="size-4 animate-spin text-[#0F7B7A]" />
            <span>正在同步外教课练习课单…</span>
          </div>
        )}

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

        {/* 已绑定但暂无课单 */}
        {!packLoading && !review && !preview && !(todayPack?.assignments?.length) && !todayPack?.reading_recommendation?.level && (
          <div className="rounded-md border border-[#D3E4DE] bg-[#F3FAF8] p-4 text-xs text-[#4E6B69]">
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
    </div>
  );
};
