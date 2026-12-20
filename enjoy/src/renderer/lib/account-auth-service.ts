import { getPhonemeUserId } from "./phoneme-cloud-sync";

/**
 * 登录统一（网站 App 前端）：统一账号登录/注册、游客次之，portal=web。
 * 微信扫码登录已下线（Roger 定版）：入口与文案全撤，服务端接口停用另单。
 *
 * 口径（方案 login-unify DECISION-DRAFT v3 二期）：
 * - 账号以 CRM accounts 为准，与家长端同一套用户名+密码；绑定码降级为开通凭证。
 * - 游客是本机练习身份（app_user_id），登录/注册时带上自动 link 关联账号；
 *   已关联他号时后端不抢绑，只回 link_status=linked_elsewhere，不挡登录。
 * - 学伴授权双轨：账号 student_ids 优先，设备绑定兼容（观察期不收紧）。
 * - 不区分账号类型：展示与入口显隐只看 benefits 权益标记与学员绑定状态。
 *
 * 后端契约（CRM 定稿 08d139d，docs/login-unify-phase2-contract.md）：
 *   POST {CRM}/api/v1/auth/login { username, password, portal:"web", app_user_id }
 *   POST {CRM}/api/v1/auth/register/captcha { device_id }
 *     → { data:{ captcha_id, question:"3 + 4 = ?", expires_in_seconds:300 } }
 *   POST {CRM}/api/v1/auth/register 201 { username, password, nickname?,
 *     age_band, guardian_consent:true, child_privacy_agreed:true, device_id,
 *     app_user_id?, captcha_id, captcha_answer }
 *     → { data:{ token, account:{username,student_ids,is_registered_account,
 *       benefits:{self_learning,student_companion,parent_portal},student_bound},
 *       learner_profile, entitlement, link_status, recovery_code } }
 *   POST {CRM}/api/v1/auth/recovery/reset { username, recovery_code, new_password }
 *     → { data:{ token, account, recovery_code:新码, revoked_sessions } }
 *   POST {CRM}/api/v1/auth/recovery-code/regenerate { password }（Bearer）
 *   GET  {CRM}/api/v1/auth/entitlements（Bearer）
 *   GET|PATCH {CRM}/api/v1/auth/learner-profile（Bearer）
 *   POST {CRM}/api/v1/auth/account/delete { password, confirm:true }（Bearer）
 *     link_status: "linked" | "already_linked" | "linked_elsewhere" | null
 *     失败 { error: { code, message } }：429 RATE_LIMITED、403 NO_STUDENT_BOUND、
 *     409 USERNAME_TAKEN、401 INVALID_CREDENTIALS|RECOVERY_CODE_INVALID、
 *     400 WEAK_PASSWORD|GUARDIAN_CONSENT_REQUIRED|CAPTCHA_INVALID|VALIDATION。
 *   POST {CRM}/api/v1/auth/logout（Bearer，只吊销当前会话）
 *   绑邮箱找回（可选，后端并行施工）：
 *   GET  {CRM}/api/v1/auth/me（Bearer）→ account.email 为脱敏邮箱（未绑 null）
 *   POST {CRM}/api/v1/auth/email/bind { email, password }（Bearer）→ 发 6 位验证码
 *   POST {CRM}/api/v1/auth/email/bind/confirm { email, code }（Bearer）
 *   POST {CRM}/api/v1/auth/email/unbind { password }（Bearer）
 *   POST {CRM}/api/v1/auth/email/forgot { username_or_email }（防枚举统一文案）
 *   POST {CRM}/api/v1/auth/email/reset { token, new_password }
 *   重置链接落地：本站 HashRouter，邮件链接须为
 *   https://app.sunnybridge.qzz.io/#/reset-password?token=…（router 另兼容
 *   根路径 ?token=… 自动转入落地页）。
 */

export const CRM_API_BASE = "https://api.sunnybridge.qzz.io";

const ACCOUNT_STORAGE_KEY = "sunnybridge_crm_account";
export const ACCOUNT_CHANGED_EVENT = "sunnybridge:account-changed";

export type LinkStatus = "linked" | "already_linked" | "linked_elsewhere" | null;

/** 账号权益标记（契约 benefits）：练习随注册账号，学伴/家长端只看学员绑定。 */
export interface AccountBenefits {
  selfLearning: boolean;
  studentCompanion: boolean;
  parentPortal: boolean;
}

export const parseBenefits = (raw: unknown, studentIds: string[]): AccountBenefits => {
  const bound = studentIds.length > 0;
  if (raw && typeof raw === "object") {
    const b = raw as Record<string, unknown>;
    const pick = (snake: string, camel: string) =>
      typeof b[snake] === "boolean" ? (b[snake] as boolean)
        : typeof b[camel] === "boolean" ? (b[camel] as boolean) : bound;
    return {
      selfLearning: b.self_learning !== false && b.selfLearning !== false,
      studentCompanion: pick("student_companion", "studentCompanion"),
      parentPortal: pick("parent_portal", "parentPortal"),
    };
  }
  return { selfLearning: true, studentCompanion: bound, parentPortal: bound };
};

export interface StoredAccount {
  token: string;
  username: string;
  studentIds: string[];
  /** 是否已设密码的注册账号（is_registered_account）。 */
  isRegisteredAccount: boolean;
  /** 权益标记（benefits）：入口显隐与展示只看它，不看账号来源/类型。 */
  benefits: AccountBenefits;
  studentBound: boolean;
  linkStatus: LinkStatus;
  /** 已绑邮箱（服务端脱敏）；未绑/未知为 null。 */
  email: string | null;
  /** 登录时关联的练习身份 id（app_user_id） */
  appUserId: string;
  savedAt: number;
}

export type AccountLoginResult =
  | {
      ok: true;
      account: StoredAccount;
      recoveryCode?: string | null;
      revokedSessions?: number | null;
    }
  | { ok: false; code: string; message: string; status: number };

export interface CaptchaChallenge {
  captchaId: string;
  question: string;
  expiresInSeconds: number | null;
}

export const AGE_BANDS = ["3-5", "6-8", "9-11", "12-13", "14-15", "16+"] as const;

export const GUARDIAN_CONSENT_TEXT = "我是监护人，或已取得监护人同意";
// 协议文案待法务定稿：页面只显示协议名，定稿后在此回填全文/链接，勿把内部备注上页面。
export const CHILD_PRIVACY_TEXT = "同意《儿童个人信息保护协议》";
// 绑邮箱的隐私/用途说明文案待法务定稿：页面只显示「绑邮箱，忘密码可找回」，
// 定稿后在此回填全文/链接，勿把内部备注上页面。
export const EMAIL_BIND_HINT_TEXT = "绑邮箱，忘密码可找回";
/** 邮箱找回统一提示（防枚举：账号存在与否、绑没绑邮箱都同一句）。 */
export const EMAIL_FORGOT_SENT_TEXT =
  "如该账号已绑邮箱，重置链接已发送，请查收邮件。";

export const validateEmail = (raw: string): string | null => {
  const e = raw.trim();
  if (!e) return "请输入邮箱";
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) {
    return "邮箱格式不对，请核对后重试";
  }
  return null;
};

/** 脱敏邮箱字段兼容解析（email / email_masked / masked_email，account 内外都认）。 */
export const parseMaskedEmail = (data: unknown): string | null => {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const account =
    d.account && typeof d.account === "object"
      ? (d.account as Record<string, unknown>)
      : {};
  const pick = (o: Record<string, unknown>) => {
    for (const k of ["email_masked", "masked_email", "email"]) {
      const v = o[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return null;
  };
  return pick(d) ?? pick(account);
};

/** 稳定设备标识（验证码/注册限频）：localStorage UUID，生成一次。 */
export const getDeviceId = (): string => {
  const KEY = "sunnybridge_device_id";
  try {
    const existing = localStorage.getItem(KEY);
    if (existing && existing.length >= 8) return existing;
    const fresh =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
    localStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    return `web-ephemeral-${Math.random().toString(36).slice(2, 14)}`;
  }
};

export const validateUsername = (raw: string): string | null => {
  const u = raw.trim();
  if (!u) return "请输入用户名";
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(u)) return "用户名需 3–32 位字母、数字或 . _ -";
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
  childPrivacyAgreed: boolean;
  ageBand: string;
}): string | null =>
  validateUsername(args.username) ??
  validatePassword(args.password) ??
  (args.password !== args.confirm ? "两次输入的密码不一致" : null) ??
  (!(AGE_BANDS as readonly string[]).includes(args.ageBand)
    ? "请选择孩子的年龄段"
    : null) ??
  (!args.guardianConsent ? "请先勾选监护人授权，未勾选不能注册" : null) ??
  (!args.childPrivacyAgreed
    ? "请先勾选同意《儿童个人信息保护协议》，未勾选不能注册"
    : null);

export interface Entitlements {
  plan: string;
  reportDepth: string | null;
  quotaTier: string | null;
  dailyFullAssessmentQuota: number | null;
  expiresAt: string | null;
  deepReport: boolean;
}

export const entitlementsLabel = (e: Entitlements): string => {
  const plan = e.plan === "premium" ? "高级版" : "免费版";
  const quota =
    e.dailyFullAssessmentQuota != null
      ? `每日完整评测 ${e.dailyFullAssessmentQuota} 次`
      : "完整评测配额以服务端为准";
  const report = e.deepReport ? "深度报告已开通" : "深度报告未开通";
  return `${plan} · ${quota} · ${report}（练习、反馈、证据星不限）`;
};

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
      // 存量会话旧来源/类型标记一律忽略，权益按学员绑定状态派生
      isRegisteredAccount: parsed.isRegisteredAccount !== false,
      benefits: parseBenefits(
        parsed.benefits,
        Array.isArray(parsed.studentIds) ? parsed.studentIds.map(String) : []
      ),
      studentBound:
        typeof parsed.studentBound === "boolean"
          ? parsed.studentBound
          : Array.isArray(parsed.studentIds) && parsed.studentIds.length > 0,
      linkStatus: (parsed.linkStatus as LinkStatus) ?? null,
      email: typeof parsed.email === "string" && parsed.email ? parsed.email : null,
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

/** 绑定/解绑学员后回写本地账号态并广播，身份判定以此为准（2026-12-20 修游客误判）。 */
export const updateStoredAccountStudents = (studentIds: string[]) => {
  const account = getStoredAccount();
  if (!account) return;
  const ids = Array.from(new Set(studentIds.map(String).filter(Boolean)));
  saveAccount({
    ...account,
    studentIds: ids,
    studentBound: ids.length > 0,
    benefits: parseBenefits(null, ids),
  });
};

/** 显示名跟账户走（2026-12-20 Roger 定）：已登录显账号 username，未登录返回 null 走本地名。 */
export const getAccountUsername = (): string | null =>
  getStoredAccount()?.username?.trim() || null;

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
    return "操作太频繁或失败次数过多，账号可能已暂时锁定，请稍后再试";
  }
  if (status === 403 && code === "NO_STUDENT_BOUND") {
    return "该账号尚未绑定学员。网站练习可继续使用；绑定学员后即可查看外教课学伴内容";
  }
  if (status === 401 || code === "INVALID_CREDENTIALS") {
    return "账号或密码错误，请核对后重试";
  }
  if (code === "EMAIL_INVALID") return "邮箱格式不对，请核对后重试";
  if (code === "EMAIL_TAKEN" || code === "EMAIL_ALREADY_BOUND") {
    return "这个邮箱已被其他账号绑定，请换一个邮箱";
  }
  if (code === "EMAIL_CODE_INVALID" || code === "EMAIL_CODE_EXPIRED") {
    return "验证码不正确或已过期，请重新发送后再试";
  }
  if (code === "RESET_TOKEN_INVALID" || code === "RESET_TOKEN_EXPIRED") {
    return "重置链接无效或已过期，请重新发送找回邮件";
  }
  if (status === 409 || code === "USERNAME_TAKEN") {
    return "这个用户名已被注册，请换一个用户名，或直接用它登录";
  }
  if (code === "WEAK_PASSWORD") return "密码至少 10 位，且要同时包含字母和数字";
  if (code === "GUARDIAN_CONSENT_REQUIRED") {
    return "请先勾选监护人授权与《儿童个人信息保护协议》，两项都勾选才能注册";
  }
  if (code === "CAPTCHA_INVALID") {
    return "验证码不正确或已过期，请刷新验证码后重试";
  }
  if (code === "RECOVERY_CODE_INVALID") {
    return "用户名或恢复码不正确，请核对后重试；恢复码丢了将无法找回账号，只能重新注册";
  }
  if (code === "VALIDATION") return "填写有误，请检查用户名、年龄段等信息后重试";
  if (code === "FORBIDDEN") return "这个账号不能这样操作，请联系老师确认";
  return serverMessage || `操作失败（${status}），请稍后重试`;
};

/**
 * 账号类请求共用落点：带当前练习身份自动 link，成功落本地账号态。
 * link 失败（已关联他号）不挡登录，linkStatus 如实回给 UI 提示，不抢绑。
 */
const postAccountAuth = async (
  path: string,
  body: Record<string, unknown>,
  opts: { portal?: boolean; linkPractice?: boolean; openid?: boolean } = {}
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
        ...(opts.portal === false ? {} : { portal: "web" }),
        ...(opts.linkPractice === false
          ? {}
          : {
              app_user_id: appUserId,
              // 登录沿用一期 app_openid 同值；注册按定稿字段只带 app_user_id
              ...(opts.openid === false ? {} : { app_openid: appUserId }),
            }),
      }),
    });
  } catch {
    return { ok: false, code: "NETWORK", message: "网络异常，请稍后重试", status: 0 };
  }

  const payload = (await res.json().catch((): null => null)) as {
    data?: {
      token?: string;
      account?: {
        username?: string;
        student_ids?: unknown[];
        is_registered_account?: boolean;
        benefits?: unknown;
        student_bound?: boolean;
        email?: string | null;
        email_masked?: string | null;
      };
      link_status?: LinkStatus;
      recovery_code?: string;
      revoked_sessions?: number;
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
    isRegisteredAccount: payload.data.account?.is_registered_account !== false,
    benefits: parseBenefits(
      payload.data.account?.benefits,
      Array.isArray(payload.data.account?.student_ids)
        ? payload.data.account.student_ids.map(String)
        : []
    ),
    studentBound:
      typeof payload.data.account?.student_bound === "boolean"
        ? payload.data.account.student_bound
        : Array.isArray(payload.data.account?.student_ids) &&
          payload.data.account.student_ids.length > 0,
    linkStatus: payload.data.link_status ?? null,
    email: parseMaskedEmail(payload.data),
    appUserId,
    savedAt: Date.now(),
  };
  saveAccount(account);
  return {
    ok: true,
    account,
    recoveryCode: payload.data.recovery_code ?? null,
    revokedSessions:
      typeof payload.data.revoked_sessions === "number"
        ? payload.data.revoked_sessions
        : null,
  };
};

/** 账号密码登录（portal=web，现有账号直接登录）。 */
export const loginWithAccount = async (
  username: string,
  password: string
): Promise<AccountLoginResult> =>
  postAccountAuth("/api/v1/auth/login", { username: username.trim(), password });

/**
 * 注册账号（后端定稿）：双勾选+年龄段+算术验证码+device_id，
 * 注册即 link 本机练习身份，成功回一次性恢复码。
 */
export const registerAccount = async (args: {
  username: string;
  password: string;
  nickname?: string;
  ageBand: string;
  guardianConsent: boolean;
  childPrivacyAgreed: boolean;
  captchaId: string;
  captchaAnswer: string;
}): Promise<AccountLoginResult> =>
  postAccountAuth(
    "/api/v1/auth/register",
    {
      username: args.username.trim(),
      password: args.password,
      ...(args.nickname?.trim() ? { nickname: args.nickname.trim() } : {}),
      age_band: args.ageBand,
      guardian_consent: args.guardianConsent,
      child_privacy_agreed: args.childPrivacyAgreed,
      device_id: getDeviceId(),
      captcha_id: args.captchaId,
      captcha_answer: args.captchaAnswer.trim(),
    },
    { portal: false, openid: false }
  );

/** 恢复码重置密码（后端定稿）：旧码作废、旧会话全吊销，成功回新恢复码。 */
export const recoverAccount = async (args: {
  username: string;
  recoveryCode: string;
  newPassword: string;
}): Promise<AccountLoginResult> =>
  postAccountAuth(
    "/api/v1/auth/recovery/reset",
    {
      username: args.username.trim(),
      recovery_code: args.recoveryCode.trim(),
      new_password: args.newPassword,
    },
    { portal: false, linkPractice: false }
  );

/**
 * 注册算术验证码取题（后端定稿）：POST register/captcha {device_id}。
 * 取不到回 null，UI 明示并拦截注册（后端强制校验，不带空码提交）。
 */
export const fetchCaptcha = async (): Promise<CaptchaChallenge | null> => {
  try {
    const res = await fetch(`${CRM_API_BASE}/api/v1/auth/register/captcha`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: getDeviceId() }),
    });
    if (!res.ok) return null;
    const payload = (await res.json().catch((): null => null)) as {
      data?: {
        captcha_id?: string;
        question?: string;
        expires_in_seconds?: number;
      };
    } | null;
    const d = payload?.data;
    if (!d?.captcha_id || !d?.question) return null;
    return {
      captchaId: String(d.captcha_id),
      question: String(d.question),
      expiresInSeconds:
        typeof d.expires_in_seconds === "number" ? d.expires_in_seconds : null,
    };
  } catch {
    return null;
  }
};

type AuthedResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; status: number };

const authedRequest = async <T>(
  path: string,
  init: { method?: string; body?: Record<string, unknown> } = {}
): Promise<AuthedResult<T>> => {
  const stored = getStoredAccount();
  if (!stored?.token) {
    return { ok: false, code: "NO_SESSION", message: "请先登录账号", status: 401 };
  }
  let res: Response;
  try {
    res = await fetch(`${CRM_API_BASE}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${stored.token}`,
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    return { ok: false, code: "NETWORK", message: "网络异常，请稍后重试", status: 0 };
  }
  const payload = (await res.json().catch((): null => null)) as {
    data?: T;
    error?: { code?: string; message?: string };
  } | null;
  if (!res.ok) {
    const code = payload?.error?.code || `http_${res.status}`;
    return {
      ok: false,
      code,
      message: loginErrorMessage(res.status, code, payload?.error?.message),
      status: res.status,
    };
  }
  return { ok: true, data: payload?.data as T };
};

/** 权益展示（登录态）：付费墙只拦报告深度，练习不拦。 */
export const fetchEntitlements = async (): Promise<AuthedResult<Entitlements>> => {
  const res = await authedRequest<{
    plan?: string;
    report_depth?: string;
    quota_tier?: string;
    daily_full_assessment_quota?: number;
    expires_at?: string | null;
    features?: { deep_report?: boolean };
  }>("/api/v1/auth/entitlements");
  if (res.ok === false) return res;
  const d = res.data ?? {};
  return {
    ok: true,
    data: {
      plan: String(d.plan || "free"),
      reportDepth: d.report_depth ?? null,
      quotaTier: d.quota_tier ?? null,
      dailyFullAssessmentQuota:
        typeof d.daily_full_assessment_quota === "number"
          ? d.daily_full_assessment_quota
          : null,
      expiresAt: d.expires_at ?? null,
      deepReport: d.features?.deep_report === true,
    },
  };
};

/** 重发恢复码（登录态验密码）：旧未用码作废，新码明文仅此一次。 */
export const regenerateRecoveryCode = async (
  password: string
): Promise<AuthedResult<{ recoveryCode: string }>> => {
  const res = await authedRequest<{ recovery_code?: string }>(
    "/api/v1/auth/recovery-code/regenerate",
    { method: "POST", body: { password } }
  );
  if (res.ok === false) return res;
  if (!res.data?.recovery_code) {
    return { ok: false, code: "BAD_RESPONSE", message: "服务端未返回新恢复码", status: 0 };
  }
  return { ok: true, data: { recoveryCode: String(res.data.recovery_code) } };
};

/** 练习档案（登录态）：GET 档案或 null；PATCH 改昵称/年龄段。 */
export const fetchLearnerProfile = async (): Promise<
  AuthedResult<{ nickname: string | null; ageBand: string | null } | null>
> => {
  const res = await authedRequest<{ nickname?: string; age_band?: string } | null>(
    "/api/v1/auth/learner-profile"
  );
  if (res.ok === false) return res;
  if (!res.data) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      nickname: res.data.nickname ?? null,
      ageBand: res.data.age_band ?? null,
    },
  };
};

export const updateLearnerProfile = async (args: {
  nickname?: string;
  ageBand?: string;
}): Promise<AuthedResult<{ nickname: string | null; ageBand: string | null } | null>> => {
  const res = await authedRequest<{ nickname?: string; age_band?: string } | null>(
    "/api/v1/auth/learner-profile",
    {
      method: "PATCH",
      body: {
        ...(args.nickname !== undefined ? { nickname: args.nickname } : {}),
        ...(args.ageBand !== undefined ? { age_band: args.ageBand } : {}),
      },
    }
  );
  if (res.ok === false) return res;
  if (!res.data) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      nickname: res.data.nickname ?? null,
      ageBand: res.data.age_band ?? null,
    },
  };
};

/**
 * 注销删档（登录态验密码）：软删即停用、会话全吊销、30 天保留期后硬删；
 * 成功清本地账号态。学员运营记录不随账号注销删除。
 */
export const deleteAccount = async (
  password: string
): Promise<AuthedResult<{ purgeAfter: string | null }>> => {
  const res = await authedRequest<{ deleted?: boolean; purge_after?: string }>(
    "/api/v1/auth/account/delete",
    { method: "POST", body: { password, confirm: true } }
  );
  if (res.ok === false) return res;
  clearStoredAccount();
  return { ok: true, data: { purgeAfter: res.data?.purge_after ?? null } };
};

/**
 * 当前账号态（登录态）：GET /auth/me 取脱敏邮箱并回写本地账号态；
 * 取不到回 ok:false，UI 按存量展示、不清会话。
 */
export const fetchAccountMe = async (): Promise<
  AuthedResult<{ email: string | null; username: string | null }>
> => {
  const res = await authedRequest<Record<string, unknown>>("/api/v1/auth/me");
  if (res.ok === false) return res;
  const email = parseMaskedEmail(res.data);
  const account =
    res.data?.account && typeof res.data.account === "object"
      ? (res.data.account as Record<string, unknown>)
      : {};
  const username =
    typeof account.username === "string"
      ? account.username
      : typeof res.data?.username === "string"
        ? res.data.username
        : null;
  const stored = getStoredAccount();
  if (stored && stored.email !== email) saveAccount({ ...stored, email });
  return { ok: true, data: { email, username } };
};

/** 绑邮箱第一步（登录态验密码）：向该邮箱发 6 位验证码；换绑同走此路。 */
export const bindEmail = async (
  email: string,
  password: string
): Promise<AuthedResult<Record<string, unknown>>> =>
  authedRequest("/api/v1/auth/email/bind", {
    method: "POST",
    body: { email: email.trim(), password },
  });

/** 绑邮箱第二步（登录态验码确认）；成功回写脱敏邮箱到本地账号态。 */
export const confirmBindEmail = async (
  email: string,
  code: string
): Promise<AuthedResult<{ email: string | null }>> => {
  const res = await authedRequest<Record<string, unknown>>(
    "/api/v1/auth/email/bind/confirm",
    { method: "POST", body: { email: email.trim(), code: code.trim() } }
  );
  if (res.ok === false) return res;
  let masked = parseMaskedEmail(res.data);
  if (!masked) {
    const me = await fetchAccountMe();
    if (me.ok) masked = me.data.email;
  }
  const stored = getStoredAccount();
  if (stored) saveAccount({ ...stored, email: masked });
  return { ok: true, data: { email: masked } };
};

/** 解绑邮箱（登录态验密码）；成功清本地脱敏邮箱。 */
export const unbindEmail = async (
  password: string
): Promise<AuthedResult<Record<string, unknown>>> => {
  const res = await authedRequest<Record<string, unknown>>(
    "/api/v1/auth/email/unbind",
    { method: "POST", body: { password } }
  );
  if (res.ok === false) return res;
  const stored = getStoredAccount();
  if (stored) saveAccount({ ...stored, email: null });
  return res;
};

type PlainResult =
  | { ok: true }
  | { ok: false; code: string; message: string; status: number };

const postPlain = async (
  path: string,
  body: Record<string, unknown>
): Promise<PlainResult> => {
  let res: Response;
  try {
    res = await fetch(`${CRM_API_BASE}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, code: "NETWORK", message: "网络异常，请稍后重试", status: 0 };
  }
  const payload = (await res.json().catch((): null => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  if (!res.ok) {
    const code = payload?.error?.code || `http_${res.status}`;
    return {
      ok: false,
      code,
      message: loginErrorMessage(res.status, code, payload?.error?.message),
      status: res.status,
    };
  }
  return { ok: true };
};

/**
 * 邮箱找回（未登录）：防枚举——成功只回 ok，UI 展示统一提示；
 * 失败也只透出限流/网络类提示，不区分账号是否存在。
 */
export const forgotPasswordByEmail = async (
  usernameOrEmail: string
): Promise<PlainResult> => {
  const res = await postPlain("/api/v1/auth/email/forgot", {
    username_or_email: usernameOrEmail.trim(),
  });
  if (res.ok === false && res.status !== 429 && res.code !== "NETWORK") {
    return { ...res, message: "暂时发不了找回邮件，请稍后再试" };
  }
  return res;
};

/** 重置链接落地（未登录）：token 设新密码，成功后回登录页用新密码登录。 */
export const resetPasswordByEmailToken = async (
  token: string,
  newPassword: string
): Promise<PlainResult> =>
  postPlain("/api/v1/auth/email/reset", { token, new_password: newPassword });

/** link_status → 用户提示（不抢绑口径说清） */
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
