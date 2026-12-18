import { getPhonemeUserId } from "./phoneme-cloud-sync";

/**
 * 登录统一一期（网站 App 前端）：家长账号密码登录，portal=web。
 *
 * 口径（方案 login-unify DECISION-DRAFT v3 一期）：
 * - 账号以 CRM accounts 为准，与家长端同一套用户名+密码；绑定码降级为开通凭证。
 * - 微信扫码/游客仍是练习身份（app_user_id），登录时带上自动 link 关联账号；
 *   已关联他号时后端不抢绑，只回 link_status=linked_elsewhere，不挡登录。
 * - 学伴授权双轨：账号 student_ids 优先，设备绑定兼容（观察期不收紧）。
 * - 微信身份与账号关联二期再做，一期不生效。
 *
 * 后端契约（CRM 第一波 31b3c0d，未部署前 portal=web 登录会被旧后端拒绝）：
 *   POST {CRM}/api/v1/auth/login { username, password, portal:"web", app_user_id }
 *     成功 { data: { token, account:{username,student_ids,...}, link_status } }
 *     link_status: "linked" | "already_linked" | "linked_elsewhere" | null
 *     失败 { error: { code, message } }：429 RATE_LIMITED（登录失败锁定）、
 *     403 NO_STUDENT_BOUND（仅 portal=parent，web 不应出现，前端仍兼容提示）、
 *     401 INVALID_CREDENTIALS。
 *   POST {CRM}/api/v1/auth/logout（Bearer，只吊销当前会话）
 */

export const CRM_API_BASE = "https://api.sunnybridge.qzz.io";

const ACCOUNT_STORAGE_KEY = "sunnybridge_crm_account";
export const ACCOUNT_CHANGED_EVENT = "sunnybridge:account-changed";

export type LinkStatus = "linked" | "already_linked" | "linked_elsewhere" | null;

export interface StoredAccount {
  token: string;
  username: string;
  studentIds: string[];
  linkStatus: LinkStatus;
  /** 登录时关联的练习身份 id（app_user_id） */
  appUserId: string;
  savedAt: number;
}

export type AccountLoginResult =
  | { ok: true; account: StoredAccount }
  | { ok: false; code: string; message: string; status: number };

const emitAccountChanged = () => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED_EVENT));
};

export const getStoredAccount = (): StoredAccount | null => {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAccount>;
    if (!parsed?.token || !parsed?.username) return null;
    return {
      token: String(parsed.token),
      username: String(parsed.username),
      studentIds: Array.isArray(parsed.studentIds)
        ? parsed.studentIds.map(String)
        : [],
      linkStatus: (parsed.linkStatus as LinkStatus) ?? null,
      appUserId: String(parsed.appUserId || ""),
      savedAt: Number(parsed.savedAt || 0),
    };
  } catch {
    return null;
  }
};

const saveAccount = (account: StoredAccount) => {
  try {
    localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(account));
  } catch {}
  emitAccountChanged();
};

export const clearStoredAccount = () => {
  try {
    localStorage.removeItem(ACCOUNT_STORAGE_KEY);
  } catch {}
  emitAccountChanged();
};

/** 当前练习身份 id：微信用户 id 或游客 guest_ id（与学伴 app_openid 同源） */
export const getPracticeIdentityId = (): string => getPhonemeUserId();

export const isGuestPracticeIdentity = (id: string): boolean =>
  id.startsWith("guest_") || id === "sunnybridge_guest" || id === "guest_user";

const loginErrorMessage = (
  status: number,
  code: string,
  serverMessage?: string
): string => {
  if (status === 429 || code === "RATE_LIMITED") {
    return "登录失败次数过多，账号已暂时锁定，请稍后再试（约 10 分钟后自动解锁）";
  }
  if (status === 403 && code === "NO_STUDENT_BOUND") {
    return "该账号尚未绑定学员。网站练习可继续使用；绑定学员后即可查看外教课学伴内容";
  }
  if (status === 401 || code === "INVALID_CREDENTIALS") {
    return "账号或密码错误，请核对后重试";
  }
  return serverMessage || `登录失败（${status}），请稍后重试`;
};

/**
 * 账号密码登录（portal=web），带当前练习身份自动 link。
 * link 失败（已关联他号）不挡登录，linkStatus 如实回给 UI 提示，不抢绑。
 */
export const loginWithAccount = async (
  username: string,
  password: string
): Promise<AccountLoginResult> => {
  const appUserId = getPracticeIdentityId();
  let res: Response;
  try {
    res = await fetch(`${CRM_API_BASE}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: username.trim(),
        password,
        portal: "web",
        app_user_id: appUserId,
        // 与学伴 bridge 的 app_openid 同值，后端一期只认 app_user_id，多带不影响
        app_openid: appUserId,
      }),
    });
  } catch {
    return { ok: false, code: "NETWORK", message: "网络异常，请稍后重试", status: 0 };
  }

  const payload = (await res.json().catch((): null => null)) as {
    data?: {
      token?: string;
      account?: { username?: string; student_ids?: unknown[] };
      link_status?: LinkStatus;
    };
    error?: { code?: string; message?: string };
  } | null;

  if (!res.ok || !payload?.data?.token) {
    const code = payload?.error?.code || `http_${res.status}`;
    return {
      ok: false,
      code,
      message: loginErrorMessage(res.status, code, payload?.error?.message),
      status: res.status,
    };
  }

  const account: StoredAccount = {
    token: payload.data.token,
    username: String(payload.data.account?.username || username.trim()),
    studentIds: Array.isArray(payload.data.account?.student_ids)
      ? payload.data.account.student_ids.map(String)
      : [],
    linkStatus: payload.data.link_status ?? null,
    appUserId,
    savedAt: Date.now(),
  };
  saveAccount(account);
  return { ok: true, account };
};

/** link_status → 给家长看的提示（不抢绑口径说清） */
export const linkStatusMessage = (status: LinkStatus): string | null => {
  switch (status) {
    case "linked":
      return "已把本机练习档案关联到你的账号，学伴内容按账号学员显示";
    case "already_linked":
      return "本机练习档案已关联该账号";
    case "linked_elsewhere":
      return "本机练习档案已关联其他账号，未自动转移（不抢绑）。学伴仍按原有关联/设备绑定显示；如需转移，请先在原账号解绑或联系管理员处理";
    default:
      return null;
  }
};

/**
 * 退出账号：吊销当前 CRM 会话（失败也清本地，不留假登录态）。
 * 练习身份默认保留（档案连续）；clearPracticeIdentity=true 时把游客练习身份
 * 重置为全新游客（公用/二手设备防串号）。微信练习身份不在此清除，
 * 需走现有微信登出（登录统一一期微信只作练习身份）。
 */
export const logoutAccount = async (
  clearPracticeIdentity = false
): Promise<{ practiceReset: boolean }> => {
  const stored = getStoredAccount();
  if (stored?.token) {
    try {
      await fetch(`${CRM_API_BASE}/api/v1/auth/logout`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${stored.token}`,
        },
      });
    } catch {}
  }
  clearStoredAccount();

  let practiceReset = false;
  if (clearPracticeIdentity) {
    practiceReset = resetGuestPracticeIdentity();
  }
  return { practiceReset };
};

/**
 * 把游客练习身份重置为全新游客 id，并清掉学伴当前学员选择。
 * 旧游客档案分桶留在本机不再被引用（不删数据、不串到新游客）；
 * 微信登录态（sunnybridge_user）不动，返回 false 表示当前不是游客身份、未重置。
 */
export const resetGuestPracticeIdentity = (): boolean => {
  if (typeof localStorage === "undefined") return false;
  try {
    if (localStorage.getItem("sunnybridge_user")) return false;
    const fresh =
      "guest_" +
      Math.random().toString(36).substring(2, 10) +
      Date.now().toString(36);
    localStorage.setItem("sunnybridge_guest_uid", fresh);
    // 学伴当前学员选择按练习身份分桶，旧选择一并失效，避免新游客继承旧学员视图
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("sunnybridge_companion_current_student:")) {
        localStorage.removeItem(key);
      }
    }
    emitAccountChanged();
    return true;
  } catch {
    return false;
  }
};
