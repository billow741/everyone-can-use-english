import { getPhonemeUserId } from "./phoneme-cloud-sync";

/**
 * 登录统一（网站 App 前端）：家长账号登录为主、自学注册、游客次之，portal=web。
 * 微信扫码登录已下线（Roger 定版）：入口与文案全撤，服务端接口停用另单。
 *
 * 口径（方案 login-unify DECISION-DRAFT v3 二期）：
 * - 账号以 CRM accounts 为准，与家长端同一套用户名+密码；绑定码降级为开通凭证。
 * - 游客是本机练习身份（app_user_id），登录/注册时带上自动 link 关联账号；
 *   已关联他号时后端不抢绑，只回 link_status=linked_elsewhere，不挡登录。
 * - 学伴授权双轨：账号 student_ids 优先，设备绑定兼容（观察期不收紧）。
 * - role 只作来源标记（parent/learner），家长权限看 student_ids 是否非空。
 *
 * 后端契约（登录一期已部署；注册/恢复/验证码为二期契约假设，待后端定稿对齐）：
 *   POST {CRM}/api/v1/auth/login { username, password, portal:"web", app_user_id }
 *   POST {CRM}/api/v1/auth/register { username, password, portal:"web", app_user_id,
 *     guardian_consent:true, captcha_id?, captcha_answer? }
 *   POST {CRM}/api/v1/auth/recover { username, recovery_code, new_password,
 *     portal:"web", app_user_id }
 *   GET  {CRM}/api/v1/auth/captcha → { data:{ captcha_id, image?|question? } }（占位）
 *     成功 { data: { token, account:{username,student_ids,role}, link_status,
 *       recovery_code?（注册/恢复时一次性展示） } }
 *     link_status: "linked" | "already_linked" | "linked_elsewhere" | null
 *     失败 { error: { code, message } }：429 RATE_LIMITED（失败锁定/限流）、
 *     403 NO_STUDENT_BOUND（仅 portal=parent，web 不应出现，前端仍兼容提示）、
 *     409 USERNAME_TAKEN、401 INVALID_CREDENTIALS、
 *     400 WEAK_PASSWORD|CONSENT_REQUIRED|CAPTCHA_INVALID|INVALID_RECOVERY_CODE。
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
  /** 来源标记 parent/learner，仅展示；缺省按 studentIds 推断。 */
  role: string | null;
  linkStatus: LinkStatus;
  /** 登录时关联的练习身份 id（app_user_id） */
  appUserId: string;
  savedAt: number;
}

export type AccountLoginResult =
  | { ok: true; account: StoredAccount; recoveryCode?: string | null }
  | { ok: false; code: string; message: string; status: number };

export interface CaptchaChallenge {
  captchaId: string;
  image: string | null;
  question: string | null;
}

export const GUARDIAN_CONSENT_TEXT =
  "我是孩子的监护人，或已取得监护人同意，并同意《儿童个人信息保护协议》（协议文案待法务定稿）。";

export const validateUsername = (raw: string): string | null => {
  const u = raw.trim();
  if (!u) return "请输入用户名";
  if (!/^[A-Za-z0-9_]{3,32}$/.test(u)) return "用户名需 3–32 位字母、数字或下划线";
  return null;
};

export const validatePassword = (pw: string): string | null => {
  if (!pw) return "请输入密码";
  if (pw.length < 10 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
    return "密码至少 10 位，且要同时包含字母和数字";
  }
  return null;
};

export const validateRegisterForm = (args: {
  username: string;
  password: string;
  confirm: string;
  guardianConsent: boolean;
}): string | null =>
  validateUsername(args.username) ??
  validatePassword(args.password) ??
  (args.password !== args.confirm ? "两次输入的密码不一致" : null) ??
  (!args.guardianConsent ? "请先勾选监护人同意，未勾选不能注册" : null);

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
      role: parsed.role ? String(parsed.role) : null,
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

/** 当前练习身份 id：本机游客 guest_ id（存量微信身份 id 亦兼容，与学伴 app_openid 同源） */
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
  if (status === 409 || code === "USERNAME_TAKEN") {
    return "这个用户名已被注册，请换一个用户名，或直接用它登录";
  }
  if (code === "WEAK_PASSWORD") return "密码至少 10 位，且要同时包含字母和数字";
  if (code === "CONSENT_REQUIRED") return "请先勾选监护人同意，未勾选不能注册";
  if (code === "CAPTCHA_INVALID" || code === "CAPTCHA_REQUIRED") {
    return "验证码不正确或已过期，请刷新验证码后重试";
  }
  if (code === "INVALID_RECOVERY_CODE") {
    return "恢复码不正确或已使用，请核对后重试；恢复码丢了将无法找回账号";
  }
  return serverMessage || `操作失败（${status}），请稍后重试`;
};

/**
 * 账号类请求共用落点：带当前练习身份自动 link，成功落本地账号态。
 * link 失败（已关联他号）不挡登录，linkStatus 如实回给 UI 提示，不抢绑。
 */
const postAccountAuth = async (
  path: string,
  body: Record<string, unknown>
): Promise<AccountLoginResult> => {
  const appUserId = getPracticeIdentityId();
  let res: Response;
  try {
    res = await fetch(`${CRM_API_BASE}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...body,
        portal: "web",
        app_user_id: appUserId,
        // 与学伴 bridge 的 app_openid 同值，后端只认 app_user_id，多带不影响
        app_openid: appUserId,
      }),
    });
  } catch {
    return { ok: false, code: "NETWORK", message: "网络异常，请稍后重试", status: 0 };
  }

  const payload = (await res.json().catch((): null => null)) as {
    data?: {
      token?: string;
      account?: { username?: string; student_ids?: unknown[]; role?: string };
      link_status?: LinkStatus;
      recovery_code?: string;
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
    username: String(payload.data.account?.username || body.username || ""),
    studentIds: Array.isArray(payload.data.account?.student_ids)
      ? payload.data.account.student_ids.map(String)
      : [],
    role: payload.data.account?.role ? String(payload.data.account.role) : null,
    linkStatus: payload.data.link_status ?? null,
    appUserId,
    savedAt: Date.now(),
  };
  saveAccount(account);
  return { ok: true, account, recoveryCode: payload.data.recovery_code ?? null };
};

/** 家长账号密码登录（portal=web，与家长端同一套）。 */
export const loginWithAccount = async (
  username: string,
  password: string
): Promise<AccountLoginResult> =>
  postAccountAuth("/api/v1/auth/login", { username: username.trim(), password });

/**
 * 自学注册（契约假设）：注册即 link 本机练习身份，
 * 成功回一次性恢复码，UI 必须展示并要求保存确认。
 */
export const registerAccount = async (args: {
  username: string;
  password: string;
  guardianConsent: boolean;
  captchaId?: string | null;
  captchaAnswer?: string;
}): Promise<AccountLoginResult> =>
  postAccountAuth("/api/v1/auth/register", {
    username: args.username.trim(),
    password: args.password,
    guardian_consent: args.guardianConsent,
    ...(args.captchaId
      ? { captcha_id: args.captchaId, captcha_answer: args.captchaAnswer ?? "" }
      : {}),
  });

/** 恢复码重置密码（契约假设）：旧码用后即焚，成功回新恢复码。 */
export const recoverAccount = async (args: {
  username: string;
  recoveryCode: string;
  newPassword: string;
}): Promise<AccountLoginResult> =>
  postAccountAuth("/api/v1/auth/recover", {
    username: args.username.trim(),
    recovery_code: args.recoveryCode.trim(),
    new_password: args.newPassword,
  });

/**
 * 图形验证码占位取题（契约假设）：后端未接入/取不到回 null，
 * UI 明示占位且不带验证码字段提交；定稿后只换此函数与渲染组件。
 */
export const fetchCaptcha = async (): Promise<CaptchaChallenge | null> => {
  try {
    const res = await fetch(`${CRM_API_BASE}/api/v1/auth/captcha`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const payload = (await res.json().catch((): null => null)) as {
      data?: {
        captcha_id?: string;
        id?: string;
        image?: string;
        image_base64?: string;
        image_url?: string;
        question?: string;
      };
    } | null;
    const d = payload?.data;
    const id = d?.captcha_id || d?.id;
    if (!id) return null;
    return {
      captchaId: String(id),
      image: d?.image || d?.image_base64 || d?.image_url || null,
      question: d?.question || null,
    };
  } catch {
    return null;
  }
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
 * 重置为全新游客（公用/二手设备防串号）。存量微信练习身份不在此清除。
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
 * 存量登录态（sunnybridge_user）不动，返回 false 表示当前不是游客身份、未重置。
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
