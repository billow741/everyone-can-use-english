import React, { useEffect, useState } from "react";
import { AlertCircleIcon, CheckCircle2Icon, Loader2Icon } from "lucide-react";
import { Button, Input, toast } from "@renderer/components/ui";
import {
  AGE_BANDS,
  CHILD_PRIVACY_TEXT,
  CaptchaChallenge,
  Entitlements,
  GUARDIAN_CONSENT_TEXT,
  StoredAccount,
  deleteAccount,
  entitlementsLabel,
  fetchCaptcha,
  fetchEntitlements,
  getStoredAccount,
  linkStatusMessage,
  loginWithAccount,
  recoverAccount,
  regenerateRecoveryCode,
  registerAccount,
  validatePassword,
  validateRegisterForm,
  validateUsername,
} from "@renderer/lib/account-auth-service";

/**
 * 账号面板（登录统一二期，登录页与学伴区共用同一组件去重）：
 * 统一「账号登录 / 注册账号」，不区分账号类型；恢复码重置为辅助入口。
 * 游客入口不在此面板（登录页第三入口 / 学伴区游客态本身）。
 * 验证码为后端算术题（POST /auth/register/captcha，一次性、5 分钟过期）。
 */

export const ACCOUNT_ENTRY_LINES = [
  "已有账号直接登录；还没有账号就注册一个，练习记录跨设备同步",
  "报课学员登录后输入 12 位绑定码，自动开通学伴与家长端",
  "只想看看：用游客模式，不用注册",
];

type Mode = "login" | "register" | "recover";

/** 算术验证码：题面文本 + 答案输入；取不到明示并可重试，注册被拦截不带空码提交。 */
const CaptchaField: React.FC<{
  challenge: CaptchaChallenge | null;
  answer: string;
  onAnswer: (v: string) => void;
  onRefresh: () => void;
}> = ({ challenge, answer, onAnswer, onRefresh }) => {
  if (!challenge) {
    return (
      <div className="flex items-center gap-2">
        <p data-testid="captcha-unavailable" className="text-[11px] text-muted-foreground">
          验证码加载中或取不到（注册必须完成验证码防批量注册）。
        </p>
        <button type="button" data-testid="captcha-refresh" onClick={onRefresh} className="text-xs font-semibold text-[#0F7B7A] cursor-pointer shrink-0">
          重新取题
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <span data-testid="captcha-question" className="text-sm font-bold">{challenge.question}</span>
      <Input
        data-testid="captcha-answer-input"
        aria-label="验证码答案"
        value={answer}
        inputMode="numeric"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => onAnswer(e.target.value)}
        placeholder="答案"
        className="h-10 rounded-md text-sm max-w-[140px]"
      />
      <button type="button" data-testid="captcha-refresh" onClick={onRefresh} className="text-xs font-semibold text-[#0F7B7A] cursor-pointer">
        换一题
      </button>
    </div>
  );
};

export const AccountAuthPanel: React.FC<{
  /** 登录/注册/恢复成功回调（登录页据此进入应用，学伴区据此刷新）。 */
  onSuccess?: (account: StoredAccount) => void;
  /** testid 前缀，学伴区沿用 companion-account 既有标记。 */
  testIdPrefix?: string;
  compact?: boolean;
}> = ({ onSuccess, testIdPrefix = "account-auth", compact = false }) => {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [nickname, setNickname] = useState("");
  const [ageBand, setAgeBand] = useState("");
  const [consent, setConsent] = useState(false);
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaChallenge | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 注册/恢复成功后的一次性恢复码展示：勾选已保存前不收起、不回调进入。
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [pendingAccount, setPendingAccount] = useState<StoredAccount | null>(null);
  const [recoverySaved, setRecoverySaved] = useState(false);

  const loadCaptcha = () => {
    void fetchCaptcha().then((c) => {
      setCaptcha(c);
      setCaptchaAnswer("");
    });
  };
  useEffect(() => {
    if (mode === "register") loadCaptcha();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
    setPassword("");
    setConfirm("");
  };

  const finish = (account: StoredAccount, code: string | null | undefined, verb: string) => {
    const linkMsg = linkStatusMessage(account.linkStatus);
    if (linkMsg) {
      if (account.linkStatus === "linked_elsewhere") toast.error(linkMsg);
      else toast.success(linkMsg);
    }
    if (code !== undefined) {
      // 注册/恢复：先展示恢复码，保存确认后才回调进入。
      setPendingAccount(account);
      setRecoverySaved(false);
      setRecoveryCode(code ?? "");
      return;
    }
    toast.success(`${verb}成功`);
    onSuccess?.(account);
  };

  const submit = async () => {
    if (busy) return;
    let err: string | null = null;
    if (mode === "login") {
      err = validateUsername(username) ?? (!password ? "请输入密码" : null);
    } else if (mode === "register") {
      err =
        validateRegisterForm({
          username,
          password,
          confirm,
          guardianConsent: consent,
          childPrivacyAgreed: privacyAgreed,
          ageBand,
        }) ??
        (!captcha
          ? "验证码还没取到，请点「重新取题」后再注册"
          : !captchaAnswer.trim()
            ? "请输入验证码答案"
            : null);
    } else {
      err =
        validateUsername(username) ??
        (!recoveryInput.trim() ? "请输入恢复码" : null) ??
        validatePassword(password) ??
        (password !== confirm ? "两次输入的密码不一致" : null);
    }
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    setError(null);
    const res =
      mode === "login"
        ? await loginWithAccount(username, password)
        : mode === "register"
          ? await registerAccount({
              username,
              password,
              nickname: nickname.trim() || undefined,
              ageBand,
              guardianConsent: consent,
              childPrivacyAgreed: privacyAgreed,
              captchaId: captcha.captchaId,
              captchaAnswer: captchaAnswer.trim(),
            })
          : await recoverAccount({ username, recoveryCode: recoveryInput, newPassword: password });
    setBusy(false);
    if (res.ok === false) {
      // 429 锁定 / 403 未绑定 / 409 用户名占用等已在 service 层转可读提示
      setError(res.message);
      toast.error(res.message);
      if (mode === "register") loadCaptcha(); // 验证码一次性，失败即换新题
      return;
    }
    setPassword("");
    setConfirm("");
    setRecoveryInput("");
    if (mode === "recover" && res.revokedSessions) {
      toast.success(`其他设备 ${res.revokedSessions} 个旧会话已退出`);
    }
    finish(
      res.account,
      mode === "login" ? undefined : res.recoveryCode,
      mode === "login" ? "账号登录" : mode === "register" ? "注册账号" : "密码重置"
    );
  };

  if (recoveryCode !== null) {
    return (
      <div data-testid="recovery-code-panel" className="space-y-3 text-left">
        <h3 className="text-sm font-black">请保存你的恢复码</h3>
        {recoveryCode ? (
          <p
            data-testid="recovery-code-value"
            className="select-all rounded-md border bg-white px-3 py-2 text-center text-lg font-black tracking-wider"
          >
            {recoveryCode}
          </p>
        ) : (
          <p className="text-xs font-semibold text-amber-700">
            服务端未返回恢复码，请联系老师确认账号找回方式。
          </p>
        )}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          恢复码只展示这一次。忘密码时靠它重置；密码和恢复码都丢了，账号和练习记录将无法找回，只能重新注册。
        </p>
        {recoveryCode && (
          <button
            type="button"
            data-testid="recovery-code-copy"
            className="text-xs font-semibold text-[#0F7B7A] cursor-pointer"
            onClick={() => {
              void navigator.clipboard?.writeText(recoveryCode).then(
                () => toast.success("恢复码已复制"),
                () => toast.error("复制失败，请手动抄下恢复码")
              );
            }}
          >
            复制恢复码
          </button>
        )}
        <label className="flex items-start gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            data-testid="recovery-saved-checkbox"
            checked={recoverySaved}
            onChange={(e) => setRecoverySaved(e.target.checked)}
            className="mt-0.5"
          />
          <span>我已保存恢复码</span>
        </label>
        <Button
          type="button"
          data-testid="recovery-code-done"
          disabled={!recoverySaved}
          onClick={() => {
            const account = pendingAccount;
            setRecoveryCode(null);
            setPendingAccount(null);
            if (account) onSuccess?.(account);
          }}
          className="w-full h-10 rounded-md bg-[#0F7B7A] hover:bg-[#0B6362] text-white font-bold text-xs cursor-pointer"
        >
          完成，进入学习
        </Button>
      </div>
    );
  }

  const inputCls = "h-10 rounded-md text-sm";
  return (
    <form
      data-testid={`${testIdPrefix}-panel`}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="space-y-2.5 text-left"
    >
      {!compact && (
        <ul data-testid="account-entry-text" className="space-y-1 text-[11px] leading-relaxed text-muted-foreground">
          {ACCOUNT_ENTRY_LINES.map((line) => (
            <li key={line} className="flex items-start gap-1.5">
              <CheckCircle2Icon className="size-3 mt-0.5 shrink-0 text-[#0F7B7A]" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2" role="tablist" aria-label="账号入口">
        <button
          type="button"
          data-testid={`${testIdPrefix}-mode-login`}
          onClick={() => switchMode("login")}
          className={`flex-1 h-9 rounded-full text-xs font-bold cursor-pointer border ${
            mode === "login"
              ? "bg-[#0F7B7A] text-white border-[#0F7B7A]"
              : "bg-white text-[#4E6B69] border-[#D3E4DE]"
          }`}
        >
          账号登录
        </button>
        <button
          type="button"
          data-testid={`${testIdPrefix}-mode-register`}
          onClick={() => switchMode("register")}
          className={`flex-1 h-9 rounded-full text-xs font-bold cursor-pointer border ${
            mode === "register"
              ? "bg-[#0F7B7A] text-white border-[#0F7B7A]"
              : "bg-white text-[#4E6B69] border-[#D3E4DE]"
          }`}
        >
          注册账号
        </button>
      </div>

      <Input
        data-testid={`${testIdPrefix}-username`}
        aria-label="账号"
        value={username}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        disabled={busy}
        onChange={(e) => {
          setUsername(e.target.value);
          if (error) setError(null);
        }}
        placeholder={mode === "register" ? "自设用户名（3–32 位字母/数字/._-）" : "账号（用户名）"}
        className={inputCls}
      />
      {mode === "register" && (
        <Input
          data-testid={`${testIdPrefix}-nickname`}
          aria-label="孩子昵称"
          value={nickname}
          autoCorrect="off"
          spellCheck={false}
          disabled={busy}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="孩子昵称（可选）"
          className={inputCls}
        />
      )}
      {mode === "recover" && (
        <Input
          data-testid={`${testIdPrefix}-recovery-code`}
          aria-label="恢复码"
          value={recoveryInput}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={busy}
          onChange={(e) => setRecoveryInput(e.target.value)}
          placeholder="恢复码（注册时保存的那串）"
          className={inputCls}
        />
      )}
      <Input
        data-testid={`${testIdPrefix}-password`}
        aria-label="密码"
        type="password"
        value={password}
        disabled={busy}
        onChange={(e) => {
          setPassword(e.target.value);
          if (error) setError(null);
        }}
        placeholder={mode === "login" ? "密码" : "密码（至少 10 位，含字母+数字）"}
        className={inputCls}
      />
      {mode !== "login" && (
        <Input
          data-testid={`${testIdPrefix}-confirm`}
          aria-label="确认密码"
          type="password"
          value={confirm}
          disabled={busy}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="再输一次密码"
          className={inputCls}
        />
      )}

      {mode === "register" && (
        <>
          <p className="text-[11px] text-muted-foreground">孩子年龄段（只选区间，不填生日）</p>
          <div data-testid="age-band-picker" className="flex flex-wrap gap-1.5">
            {AGE_BANDS.map((band) => (
              <button
                key={band}
                type="button"
                data-testid={`age-band-${band}`}
                aria-pressed={ageBand === band}
                onClick={() => setAgeBand(band)}
                className={`h-8 rounded-full px-3 text-xs font-bold cursor-pointer border ${
                  ageBand === band
                    ? "bg-[#0F7B7A] text-white border-[#0F7B7A]"
                    : "bg-white text-[#4E6B69] border-[#D3E4DE]"
                }`}
              >
                {band === "16+" ? "16 岁以上" : `${band} 岁`}
              </button>
            ))}
          </div>
          <CaptchaField
            challenge={captcha}
            answer={captchaAnswer}
            onAnswer={setCaptchaAnswer}
            onRefresh={loadCaptcha}
          />
          <label className="flex items-start gap-2 text-[11px] leading-relaxed cursor-pointer">
            <input
              type="checkbox"
              data-testid="guardian-consent-checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>{GUARDIAN_CONSENT_TEXT}</span>
          </label>
          <label className="flex items-start gap-2 text-[11px] leading-relaxed cursor-pointer">
            <input
              type="checkbox"
              data-testid="child-privacy-checkbox"
              checked={privacyAgreed}
              onChange={(e) => setPrivacyAgreed(e.target.checked)}
              className="mt-0.5"
            />
            <span>{CHILD_PRIVACY_TEXT}</span>
          </label>
          <p className="text-[11px] text-muted-foreground">
            注册后本机练习记录自动关联到账号，跨设备同步；报课后输入 12 位绑定码，自动开通学伴与家长端，不换账号。
          </p>
        </>
      )}

      {error && (
        <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
          <AlertCircleIcon className="size-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      <Button
        type="submit"
        data-testid={`${testIdPrefix}-${mode}-btn`}
        disabled={busy}
        className="w-full h-11 rounded-xl bg-[#0F7B7A] hover:bg-[#0B6362] text-white font-bold text-sm cursor-pointer shadow-md"
      >
        {busy && <Loader2Icon className="size-4 mr-1.5 animate-spin" />}
        <span>
          {mode === "login"
            ? busy
              ? "登录中…"
              : "账号登录"
            : mode === "register"
              ? busy
                ? "注册中…"
                : "注册账号"
              : busy
                ? "重置中…"
                : "用恢复码重置密码"}
        </span>
      </Button>

      {mode === "login" ? (
        <button
          type="button"
          data-testid={`${testIdPrefix}-mode-recover`}
          onClick={() => switchMode("recover")}
          className="text-[11px] font-semibold text-[#0F7B7A] cursor-pointer"
        >
          忘密码？用恢复码重置
        </button>
      ) : mode === "recover" ? (
        <button
          type="button"
          onClick={() => switchMode("login")}
          className="text-[11px] font-semibold text-[#0F7B7A] cursor-pointer"
        >
          想起密码了，回去登录
        </button>
      ) : null}
    </form>
  );
};

/**
 * 已登录账号工具（契约对齐新增）：权益展示、重发恢复码（验密码）、
 * 注销删档（验密码+确认勾选，30 天保留期）。学伴区已登录态渲染；
 * 注销成功回调 onDeleted 让上层清账号态。
 */
export const AccountToolsPanel: React.FC<{
  onDeleted?: () => void;
}> = ({ onDeleted }) => {
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [password, setPassword] = useState("");
  const [newCode, setNewCode] = useState<string | null>(null);
  const [codeSaved, setCodeSaved] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchEntitlements().then((res) => {
      if (res.ok) setEntitlements(res.data);
    });
  }, []);

  const onRegenerate = async () => {
    if (busy) return;
    if (!password) return setError("重发恢复码需先输入当前密码");
    setBusy(true);
    setError(null);
    const res = await regenerateRecoveryCode(password);
    setBusy(false);
    if (res.ok === false) return setError(res.message);
    setNewCode(res.data.recoveryCode);
    setCodeSaved(false);
    setPassword("");
  };

  const onDelete = async () => {
    if (busy) return;
    if (!password) return setError("注销需先输入当前密码");
    if (!deleteConfirm) return setError("请先勾选确认注销");
    setBusy(true);
    setError(null);
    const res = await deleteAccount(password);
    setBusy(false);
    if (res.ok === false) return setError(res.message);
    toast.success(
      `账号已注销并停用${res.data.purgeAfter ? `，档案保留至 ${res.data.purgeAfter.slice(0, 10)} 后删除` : ""}`
    );
    onDeleted?.();
  };

  return (
    <div data-testid="account-tools-panel" className="space-y-2.5 text-left border-t border-[#D3E4DE] pt-3">
      <h3 className="text-sm font-black">账号权益</h3>
      <p data-testid="entitlements-label" className="text-[11px] text-muted-foreground">
        {entitlements ? entitlementsLabel(entitlements) : "权益加载中…（取不到不影响练习）"}
      </p>
      <p data-testid="student-bound-label" className="text-[11px] text-muted-foreground">
        {(() => {
          const acct = getStoredAccount();
          return acct && acct.studentIds.length > 0
            ? `学员绑定：已绑定 ${acct.studentIds.length} 位学员，学伴与家长端已开通`
            : "学员绑定：尚未绑定学员；报课后输入 12 位绑定码，自动开通学伴与家长端";
        })()}
      </p>
      {newCode ? (
        <>
          <p className="text-[11px] text-muted-foreground">新恢复码只展示这一次，旧恢复码已作废：</p>
          <p
            data-testid="regenerated-recovery-code"
            className="select-all rounded-md border bg-white px-3 py-2 text-center text-lg font-black tracking-wider"
          >
            {newCode}
          </p>
          <button
            type="button"
            data-testid="regenerated-code-copy"
            className="text-xs font-semibold text-[#0F7B7A] cursor-pointer"
            onClick={() => {
              void navigator.clipboard?.writeText(newCode).then(
                () => toast.success("新恢复码已复制"),
                () => toast.error("复制失败，请手动抄下恢复码")
              );
            }}
          >
            复制新恢复码
          </button>
          <label className="flex items-start gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              data-testid="regenerated-code-saved-checkbox"
              checked={codeSaved}
              onChange={(e) => setCodeSaved(e.target.checked)}
              className="mt-0.5"
            />
            <span>我已保存新恢复码</span>
          </label>
          <Button
            type="button"
            data-testid="regenerated-code-done"
            disabled={!codeSaved}
            onClick={() => setNewCode(null)}
            className="w-full h-10 rounded-md bg-[#0F7B7A] hover:bg-[#0B6362] text-white font-bold text-xs cursor-pointer"
          >
            完成
          </Button>
        </>
      ) : (
        <>
          <Input
            data-testid="account-tools-password"
            aria-label="当前密码"
            type="password"
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="当前密码（重发恢复码 / 注销时验证）"
            className="h-10 rounded-md text-sm"
          />
          <Button
            type="button"
            variant="outline"
            data-testid="recovery-code-regenerate"
            disabled={busy}
            onClick={() => void onRegenerate()}
            className="h-9 rounded-md border-[#D3E4DE] text-xs font-semibold cursor-pointer"
          >
            重发恢复码
          </Button>
          <label className="flex items-start gap-2 text-[11px] leading-relaxed cursor-pointer">
            <input
              type="checkbox"
              data-testid="account-delete-confirm-checkbox"
              checked={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              我确认注销账号：立即停用、所有设备退出，档案保留 30 天后删除；学员课时与老师反馈是机构记录，不随注销删除。
            </span>
          </label>
          <Button
            type="button"
            variant="outline"
            data-testid="account-delete-submit"
            disabled={busy || !deleteConfirm}
            onClick={() => void onDelete()}
            className="h-9 rounded-md border-[#D3E4DE] text-xs font-semibold text-rose-600 hover:border-rose-300 cursor-pointer"
          >
            注销账号
          </Button>
        </>
      )}
      {error && (
        <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
          <AlertCircleIcon className="size-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};
