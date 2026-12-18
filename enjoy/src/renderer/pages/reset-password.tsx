import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircleIcon, CheckCircle2Icon, Loader2Icon } from "lucide-react";
import { Button, Input, toast } from "@renderer/components/ui";
import {
  resetPasswordByEmailToken,
  validatePassword,
} from "@renderer/lib/account-auth-service";

/**
 * 邮箱找回重置落地页：邮件链接 https://app.sunnybridge.qzz.io/#/reset-password?token=…
 * （本站 HashRouter；根路径 ?token=… 由 router 转入本页）。
 * 链接里没带 token 时可手动粘贴整条链接，自动提取 token。
 * 成功后回登录页用新密码登录（重置不自动登录，旧会话由服务端吊销）。
 */
const extractToken = (raw: string): string | null => {
  const s = raw.trim();
  if (!s) return null;
  const m = s.match(/[?&#]token=([^&#\s]+)/);
  if (m) {
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return m[1];
    }
  }
  if (!/\s/.test(s) && s.length >= 8 && s.length <= 512) return s;
  return null;
};

export default () => {
  const [searchParams] = useSearchParams();
  const tokenFromUrl =
    searchParams.get("token") ||
    (typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("token")
      : null);
  const [pasted, setPasted] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (busy) return;
    const token = tokenFromUrl || extractToken(pasted);
    const err =
      (!token ? "重置链接不完整，请点开邮件里的链接，或把整条链接粘贴到下面" : null) ??
      validatePassword(password) ??
      (password !== confirm ? "两次输入的密码不一致" : null);
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    setError(null);
    const res = await resetPasswordByEmailToken(token as string, password);
    setBusy(false);
    if (res.ok === false) {
      setError(res.message);
      return;
    }
    setPassword("");
    setConfirm("");
    setDone(true);
    toast.success("密码已重置，请用新密码登录");
  };

  const inputCls = "h-10 rounded-md text-sm";
  return (
    <div className="mx-auto w-full max-w-sm px-4 py-10 text-left">
      <div className="rounded-2xl border border-[#D3E4DE] bg-white p-5 shadow-sm space-y-3">
        <h1 className="text-base font-black">设新密码</h1>
        {done ? (
          <>
            <p
              data-testid="reset-password-done"
              className="text-sm font-semibold flex items-center gap-1.5"
            >
              <CheckCircle2Icon className="size-4 shrink-0 text-[#0F7B7A]" />
              <span>密码已重置</span>
            </p>
            <Link
              to="/landing"
              data-testid="reset-password-to-login"
              className="block w-full h-11 leading-[44px] text-center rounded-xl bg-[#0F7B7A] hover:bg-[#0B6362] text-white font-bold text-sm"
            >
              去登录
            </Link>
          </>
        ) : (
          <form
            data-testid="reset-password-panel"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-2.5"
          >
            {!tokenFromUrl && (
              <Input
                data-testid="reset-password-token-input"
                aria-label="重置链接"
                value={pasted}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                disabled={busy}
                onChange={(e) => setPasted(e.target.value)}
                placeholder="粘贴邮件里的重置链接"
                className={inputCls}
              />
            )}
            <div className="space-y-1">
              <Input
                data-testid="reset-password-new-password"
                aria-label="新密码"
                type="password"
                value={password}
                disabled={busy}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="新密码"
                className={inputCls}
              />
              <p className="text-[11px] text-muted-foreground">
                至少 10 位，含字母和数字
              </p>
            </div>
            <Input
              data-testid="reset-password-confirm"
              aria-label="确认新密码"
              type="password"
              value={confirm}
              disabled={busy}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="再输一次新密码"
              className={inputCls}
            />
            {error && (
              <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                <AlertCircleIcon className="size-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            )}
            <Button
              type="submit"
              data-testid="reset-password-submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-[#0F7B7A] hover:bg-[#0B6362] text-white font-bold text-sm cursor-pointer shadow-md"
            >
              {busy && <Loader2Icon className="size-4 mr-1.5 animate-spin" />}
              <span>{busy ? "重置中…" : "重置密码"}</span>
            </Button>
            <Link
              to="/landing"
              className="text-[11px] font-semibold text-[#0F7B7A]"
            >
              想起密码了，回去登录
            </Link>
          </form>
        )}
      </div>
    </div>
  );
};
