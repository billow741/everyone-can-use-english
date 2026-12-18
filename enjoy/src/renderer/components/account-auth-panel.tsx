import React, { useEffect, useState } from "react";
import { AlertCircleIcon, CheckCircle2Icon, Loader2Icon } from "lucide-react";
import { Button, Input, toast } from "@renderer/components/ui";
import {
  CaptchaChallenge,
  GUARDIAN_CONSENT_TEXT,
  StoredAccount,
  fetchCaptcha,
  linkStatusMessage,
  loginWithAccount,
  recoverAccount,
  registerAccount,
  validatePassword,
  validateRegisterForm,
  validateUsername,
} from "@renderer/lib/account-auth-service";

/**
 * 账号面板（登录统一二期，登录页与学伴区共用同一组件去重）：
 * 家长账号登录为主入口，自学注册次之，恢复码重置为辅助入口。
 * 游客入口不在此面板（登录页第三入口 / 学伴区游客态本身）。
 * 验证码为占位可替换组件（后端定稿后只换 CaptchaField 与取题契约）。
 */

export const THREE_AUDIENCES_LINES = [
  "报课学员：用家长账号登录（与家长端同一套）",
  "未报课：注册自学账号，练习记录跨设备保存",
  "只想看看：用游客模式，不用注册",
];

type Mode = "login" | "register" | "recover";

/** 验证码占位：取到题面才渲染输入；取不到明示待接入，不伪造验证码。 */
const CaptchaField: React.FC<{
  challenge: CaptchaChallenge | null;
  answer: string;
  onAnswer: (v: string) => void;
  onRefresh: () => void;
}> = ({ challenge, answer, onAnswer, onRefresh }) => {
  if (!challenge) {
    return (
      <p data-testid="captcha-placeholder" className="text-[11px] text-muted-foreground">
        图形验证码待后端接入（占位）：接入后注册需先完成验证码，防批量注册。
      </p>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {challenge.image ? (
        <img src={challenge.image} alt="图形验证码" className="h-10 w-28 rounded-md border object-contain bg-white" />
      ) : (
        <span className="text-sm font-bold">{challenge.question ?? "验证码"}</span>
      )}
      <Input
        data-testid="captcha-answer-input"
        aria-label="验证码"
        value={answer}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => onAnswer(e.target.value)}
        placeholder="验证码"
        className="h-10 rounded-md text-sm max-w-[140px]"
      />
      <button type="button" onClick={onRefresh} className="text-xs font-semibold text-[#0F7B7A] cursor-pointer">
        换一张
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
  const [consent, setConsent] = useState(false);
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
        validateRegisterForm({ username, password, confirm, guardianConsent: consent }) ??
        (captcha && !captchaAnswer.trim() ? "请输入验证码" : null);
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
              guardianConsent: consent,
              captchaId: captcha?.captchaId ?? null,
              captchaAnswer: captchaAnswer.trim(),
            })
          : await recoverAccount({ username, recoveryCode: recoveryInput, newPassword: password });
    setBusy(false);
    if (res.ok === false) {
      // 429 锁定 / 403 未绑定 / 409 用户名占用等已在 service 层转可读提示
      setError(res.message);
      toast.error(res.message);
      if (mode === "register" && captcha) loadCaptcha();
      return;
    }
    setPassword("");
    setConfirm("");
    setRecoveryInput("");
    finish(
      res.account,
      mode === "login" ? undefined : res.recoveryCode,
      mode === "login" ? "家长账号登录" : mode === "register" ? "注册" : "密码重置"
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
            服务端未返回恢复码（后端二期未定稿时可能出现），请联系老师确认账号找回方式。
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
        <ul data-testid="three-audiences-text" className="space-y-1 text-[11px] leading-relaxed text-muted-foreground">
          {THREE_AUDIENCES_LINES.map((line) => (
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
          家长账号登录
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
          注册自学账号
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
        placeholder={mode === "register" ? "自设用户名（3–32 位字母/数字/下划线）" : "账号（家长端设置的用户名）"}
        className={inputCls}
      />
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
          <p className="text-[11px] text-muted-foreground">
            注册后本机练习记录自动关联到账号；以后报课，输入 12 位绑定码即可升级为学员家长，不换账号。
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
              : "家长账号登录"
            : mode === "register"
              ? busy
                ? "注册中…"
                : "注册自学账号"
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
