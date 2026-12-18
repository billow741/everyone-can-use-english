import { useContext } from "react";
import { Button, toast } from "@renderer/components/ui";
import { Navigate } from "react-router-dom";
import { DbState } from "@renderer/components";
import { AccountAuthPanel } from "@renderer/components/account-auth-panel";
import { getPracticeIdentityId, StoredAccount } from "@renderer/lib/account-auth-service";
import { switchPhonemeUser } from "@renderer/lib/phoneme-cloud-sync";
import {
  AppSettingsProviderContext,
  DbProviderContext,
} from "@renderer/context";
import { SparklesIcon } from "lucide-react";

/**
 * 登录页（登录统一二期）：统一「账号登录 / 注册账号」，游客第三入口。
 * 微信扫码登录已下线：按钮/弹窗/轮询/文案全撤，服务端接口停用另单不删数据。
 * 现有账号直接登录；注册默认练习权益、跨设备同步，报课后绑 12 位码
 * 自动开通学伴与家长端；只想看看用游客。
 */
export default () => {
  const { initialized, user, login, setLibraryPath } = useContext(AppSettingsProviderContext);
  const db = useContext(DbProviderContext);

  if (initialized) {
    return <Navigate to="/" replace />;
  }

  const enterAsPracticeIdentity = async (name: string, isGuest: boolean) => {
    if (setLibraryPath) {
      await setLibraryPath("browser-preview");
    }
    const practiceId = getPracticeIdentityId();
    const practiceUser = {
      id: practiceId,
      name,
      avatarUrl: "/assets/qiaobao_sunny240.png",
      accessToken: practiceId,
      isGuest,
      role: isGuest ? "guest" : "student",
    };
    if (login) {
      login(practiceUser as any);
    }
    try {
      localStorage.setItem("sunnybridge_user", JSON.stringify(practiceUser));
    } catch (e) {}
    switchPhonemeUser(practiceUser as any, undefined);
  };

  // 游客：只想看看，本机练习身份，记录仅本机保存。
  const handleGuestEntry = async () => {
    await enterAsPracticeIdentity("阳光桥体验学员", true);
  };

  // 账号登录 / 注册成功：账号已落本地并 link 本机练习身份，
  // 以同一练习身份进入应用，学伴按账号 student_ids 显示。
  const handleAccountSuccess = async (account: StoredAccount) => {
    await enterAsPracticeIdentity(account.username, false);
    toast.success(
      account.studentIds.length > 0
        ? "欢迎回来，学伴学员已按账号带过来"
        : "欢迎加入 SunnyBridge，练习记录已挂到你的账号"
    );
  };

  if (user && db.state === "error") {
    return (
      <div
        className="flex justify-center items-center h-full"
        date-testid="layout-db-error"
      >
        <DbState />
      </div>
    );
  }

  return (
    <div
      className="flex justify-center items-center h-full overflow-y-auto bg-gradient-to-b from-amber-500/10 via-background to-background p-4"
      date-testid="layout-onboarding"
    >
      <div className="text-center max-w-md w-full mx-auto my-auto p-6 md:p-8 rounded-3xl bg-background/85 backdrop-blur-md border border-amber-300/40 shadow-xl">
        <div className="flex justify-center items-center gap-3 mb-4">
          <img
            src="/assets/logo-square-teal.png"
            alt="SunnyBridge"
            className="size-20 rounded-xl object-contain bg-white shadow-md p-1"
          />
          <img
            src="/assets/qiaobao_sunny240.png"
            alt="敢敢"
            className="size-14 rounded-full object-cover border-2 border-amber-400 shadow-md"
          />
        </div>

        <h1 className="text-xl font-bold tracking-tight text-foreground mb-1">
          SunnyBridge 阳光桥英语
        </h1>
        <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mb-3">
          发音纠错与原版听读练习平台
        </p>

        <p className="text-xs text-muted-foreground leading-relaxed mb-5">
          结合原版分级听读内容，随时录音跟读、获取 AI 逐音发音评估报告。
        </p>

        {/* 主入口：账号登录 / 注册账号（共用账号面板） */}
        <AccountAuthPanel onSuccess={handleAccountSuccess} testIdPrefix="landing-account" />

        <div className="flex items-center gap-3 my-4" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          <span className="text-[11px] text-muted-foreground">或</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        {/* 第三入口：游客体验 */}
        <Button
          variant="outline"
          className="w-full border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 rounded-xl h-10 text-xs font-semibold gap-1.5"
          onClick={handleGuestEntry}
          data-testid="guest-login-button"
        >
          <SparklesIcon className="size-4 text-amber-500 shrink-0" />
          <span>游客模式体验（只想看看，仅本机保存）</span>
        </Button>
      </div>
    </div>
  );
};
