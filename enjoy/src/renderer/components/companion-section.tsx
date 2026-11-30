import React, { useContext, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  CheckIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  LinkIcon,
  Loader2Icon,
  MicIcon,
  RefreshCwIcon,
  SparklesIcon,
  UnlinkIcon,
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
  CompanionVocabItem,
  confirmBindCode,
  fetchCompanionStatus,
  fetchTodayPack,
  normalizeBindCode,
  previewBindCode,
  TodayPack,
  unbindCompanion,
} from "@renderer/lib/companion-service";
import { ALL_39_PHONEMES } from "@renderer/lib/phoneme-data";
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

  const autoPreviewedCodeRef = useRef<string | null>(null);

  const loadBoundData = async (forceRefresh = false) => {
    setPackLoading(true);
    const pack = await fetchTodayPack(forceRefresh);
    if (pack) {
      setTodayPack(pack);
    }
    setPackLoading(false);
  };

  const refreshStatusAndPack = async (forceRefresh = false) => {
    if (isGuestUser) {
      setStatus({ status: "ok", bound: false });
      setTodayPack(null);
      setStatusLoaded(true);
      return;
    }
    const nextStatus = await fetchCompanionStatus();
    if (nextStatus) {
      setStatus(nextStatus);
      if (nextStatus.bound) {
        await loadBoundData(forceRefresh);
      } else {
        setTodayPack(null);
      }
    } else {
      setStatus({ status: "ok", bound: false });
      setTodayPack(null);
    }
    setStatusLoaded(true);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      if (isGuestUser) {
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
          setPackLoading(true);
          const pack = await fetchTodayPack(false);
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
  }, [isGuestUser, user?.id]);

  const handlePreview = async (overrideCode?: string) => {
    const code = normalizeBindCode(overrideCode ?? bindCode);
    setBindError(null);

    if (isGuestUser) {
      const msg = "请先用微信登录后再绑定";
      setBindError(msg);
      toast.error(msg);
      return;
    }

    if (!code) {
      const msg = "请输入 6 位绑定码";
      setBindError(msg);
      toast.error(msg);
      return;
    }

    setPreviewLoading(true);
    const res = await previewBindCode(code);
    setPreviewLoading(false);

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

  // 支持 #/profile?bind_code=XXXXXX 自动填码并触发 preview
  useEffect(() => {
    if (!statusLoaded) return;
    if (status?.bound) return;
    const urlCode = readHashBindCode(searchParams);
    if (!urlCode || autoPreviewedCodeRef.current === urlCode) return;
    autoPreviewedCodeRef.current = urlCode;
    setBindCode(urlCode);
    handlePreview(urlCode);
  }, [statusLoaded, status?.bound, searchParams]);

  const handleConfirmBind = async () => {
    const code = normalizeBindCode(bindCode);
    if (!code) return;
    setConfirmLoading(true);
    const res = await confirmBindCode(code);
    setConfirmLoading(false);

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
    await refreshStatusAndPack(true);
  };

  const handleConfirmUnbind = async () => {
    setUnbindLoading(true);
    const res = await unbindCompanion();
    setUnbindLoading(false);

    if (!res || res.bound !== false) {
      toast.error(res?.message || "解绑失败，请稍后重试");
      return;
    }

    toast.success("已解除外教课学员绑定");
    setUnbindModalOpen(false);
    setTodayPack(null);
    setStatus({ status: "ok", bound: false });
  };

  const isBound = Boolean(status?.bound);
  const studentName =
    todayPack?.student?.display_name || status?.student?.display_name || "外教课学员";
  const textbookCode = todayPack?.student?.textbook_code;
  const teacherName = todayPack?.student?.teacher_name;

  const review: CompanionReviewPack | null | undefined = todayPack?.review;
  const preview: CompanionPreviewPack | null | undefined = todayPack?.preview;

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
            className="h-8 rounded-xl bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold text-xs gap-1 cursor-pointer shadow-none border-none"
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#0F7B7A]/30 bg-[#F3FAF8] hover:bg-[#E7F2EF] hover:border-[#0F7B7A] px-3 py-1.5 text-xs font-bold text-[#0F7B7A] transition-colors cursor-pointer"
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
    errors: CompanionReviewPack["pronunciation_errors"]
  ) => {
    if (!errors) return null;
    if (typeof errors === "string") {
      const trimmed = errors.trim();
      if (!trimmed) return null;
      return (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 p-3 space-y-1">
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
      <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 p-3 space-y-2">
        <div className="text-xs font-bold text-[#96690A] flex items-center gap-1.5">
          <AlertCircleIcon className="size-3.5" />
          <span>老师纠音</span>
        </div>
        <div className="space-y-1.5">
          {errors.map((err: CompanionPronunciationError, idx) => (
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
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 border border-[#D3E4DE] font-bold text-[#0F7B7A] hover:border-[#0F7B7A] cursor-pointer"
                >
                  <Volume2Icon className="size-3" />
                  <span>{err.right}</span>
                </button>
              )}
              {err.note && (
                <span className="text-[11px] text-[#4E6B69]">{err.note}</span>
              )}
            </div>
          ))}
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
      <div className="rounded-xl border border-[#D3E4DE] bg-[#F3FAF8] p-3 space-y-1">
        <div className="text-xs font-bold text-[#0F7B7A] flex items-center gap-1.5">
          <ClipboardListIcon className="size-3.5" />
          <span>课后作业</span>
        </div>
        <p className="text-xs text-[#123B3C] leading-relaxed">{text}</p>
      </div>
    );
  };

  if (!isBound) {
    return (
      <>
        <div
          data-testid="companion-bind-card"
          className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 md:p-6 shadow-none space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#0F7B7A]/12 text-[#0F7B7A]">
                <LinkIcon className="size-4" />
              </span>
              <div>
                <h2 className="text-base font-black text-[#123B3C]">
                  绑定外教课学员
                </h2>
                <p className="text-xs text-[#4E6B69]">
                  输入老师发放的 6 位绑定码，课后生词、句型与预习自动同步
                </p>
              </div>
            </div>
          </div>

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
              maxLength={6}
              onChange={(e) => {
                setBindCode(normalizeBindCode(e.target.value));
                if (bindError) setBindError(null);
              }}
              placeholder="输入 6 位绑定码（如 A1B2C3）"
              className="h-10 rounded-xl border-[#D3E4DE] bg-[#F3FAF8]/60 font-mono text-sm font-bold tracking-widest uppercase sm:max-w-xs"
            />
            <Button
              type="submit"
              data-testid="companion-preview-btn"
              disabled={previewLoading}
              className="h-10 px-5 rounded-xl bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold text-xs cursor-pointer shadow-none border-none"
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
        </div>

        {/* 绑定信息确认弹窗 */}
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
              <div className="rounded-xl border border-[#D3E4DE] bg-[#F3FAF8] p-4 space-y-2 text-xs text-[#123B3C]">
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
                    提示：该学员此前已关联过设备，确认后将同步到当前账号。
                  </p>
                )}
              </div>
            )}

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl border-[#D3E4DE]"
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
                className="rounded-xl bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] font-bold gap-1.5 cursor-pointer shadow-none border-none"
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
      </>
    );
  }

  return (
    <>
      <div
        data-testid="companion-bound-card"
        className="bg-white border border-[#D3E4DE] rounded-[14px] p-5 md:p-6 shadow-none space-y-4"
      >
        {/* 头部：学员信息 + 刷新 + 解绑 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#0F7B7A]/12 text-[#0F7B7A]">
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
              onClick={() => loadBoundData(true)}
              className="h-8 rounded-xl border-[#D3E4DE] text-xs font-semibold text-[#0F7B7A] hover:bg-[#F3FAF8] gap-1 cursor-pointer"
            >
              <RefreshCwIcon
                className={`size-3.5 ${packLoading ? "animate-spin" : ""}`}
              />
              <span>刷新</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="companion-unbind-btn"
              onClick={() => setUnbindModalOpen(true)}
              className="h-8 rounded-xl border-[#D3E4DE] text-xs font-semibold text-[#4E6B69] hover:text-rose-600 hover:border-rose-300 gap-1 cursor-pointer"
            >
              <UnlinkIcon className="size-3.5" />
              <span>解绑</span>
            </Button>
          </div>
        </div>

        {/* 课单加载状态 */}
        {packLoading && !todayPack && (
          <div className="rounded-xl border border-[#D3E4DE] bg-[#F3FAF8] p-4 flex items-center gap-2 text-xs text-[#4E6B69]">
            <Loader2Icon className="size-4 animate-spin text-[#0F7B7A]" />
            <span>正在同步外教课练习课单…</span>
          </div>
        )}

        {/* 复习卡 */}
        {review && (
          <div
            data-testid="companion-review-card"
            className="rounded-2xl border border-[#0F7B7A]/25 bg-[#F3FAF8]/65 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-lg bg-[#0F7B7A] px-2 py-0.5 text-[11px] font-bold text-white">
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
                        className="inline-flex items-center rounded-xl border border-[#D3E4DE] bg-white overflow-hidden"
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
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[#D3E4DE] bg-white px-3 py-2.5"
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
                          className="h-8 rounded-lg border-[#D3E4DE] text-xs font-semibold text-[#0F7B7A] hover:bg-[#E7F2EF] gap-1 cursor-pointer"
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
                              })
                            }
                            className="h-8 rounded-lg bg-[#F2A93B] hover:bg-[#D69128] text-[#123B3C] text-xs font-bold gap-1 cursor-pointer shadow-none border-none"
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
            {renderPronunciationErrors(review.pronunciation_errors)}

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
            className="rounded-2xl border border-[#D3E4DE] bg-white p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-lg bg-[#E7F2EF] px-2 py-0.5 text-[11px] font-bold text-[#0F7B7A]">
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
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#D3E4DE] bg-[#F3FAF8] hover:bg-[#E7F2EF] px-3 py-1.5 text-xs font-bold text-[#123B3C] transition-colors cursor-pointer"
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
        {!packLoading && !review && !preview && (
          <div className="rounded-xl border border-[#D3E4DE] bg-[#F3FAF8] p-4 text-xs text-[#4E6B69]">
            暂无外教课课单，课程结束后将自动同步复习与预习内容。
          </div>
        )}
      </div>

      {/* 解绑二次确认弹窗 */}
      <Dialog open={unbindModalOpen} onOpenChange={setUnbindModalOpen}>
        <DialogContent className="sm:max-w-sm rounded-[20px] border-[#D3E4DE] bg-white overscroll-contain">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-[#123B3C]">
              解除外教课绑定
            </DialogTitle>
            <DialogDescription className="text-xs text-[#4E6B69] pt-1">
              解绑后将不再同步课单
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              autoFocus
              className="rounded-xl border-[#D3E4DE]"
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
              className="rounded-xl font-bold cursor-pointer"
            >
              {unbindLoading && (
                <Loader2Icon className="size-3.5 mr-1 animate-spin" />
              )}
              <span>确认解绑</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
