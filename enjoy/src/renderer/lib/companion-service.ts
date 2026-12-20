import { getApiBase, getPhonemeAuthHeaders, getPhonemeUserId } from "./phoneme-cloud-sync";
import { CRM_API_BASE, getStoredAccount, updateStoredAccountStudents } from "./account-auth-service";

export const COMPANION_STATUS_EVENT = "sunnybridge:companion-status-updated";
export const COMPANION_BANNER_DISMISS_PREFIX = "sunnybridge_companion_banner_dismissed:";
export const COMPANION_BANNER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface CompanionStudent {
  student_id: string | number;
  display_name: string;
  bound_at?: string;
  textbook_code?: string;
  teacher_name?: string;
  // 学伴二期②课表只读：CRM study-pack 扩字段，缺失时前端不显示
  scheduled_at?: string;
  remaining_lessons?: number;
  // 登录统一一期：授权来源。account=账号 student_ids 授权（优先），
  // device=本机设备绑定（双轨兼容，观察期不收紧）；缺省按 device 理解
  source?: "account" | "device";
  // 是否同时有本机设备绑定（账号授权但无设备绑定时解绑按钮不适用）
  device_bound?: boolean;
}

/** 学伴二期②：下节课课表（字段全部可选，容错缺失） */
export interface CompanionSchedule {
  scheduled_at?: string;
  teacher_name?: string;
  remaining_lessons?: number;
}

export interface CompanionStatus {
  status: string;
  bound: boolean;
  student?: CompanionStudent;
  // 学伴二期③多孩：全部绑定学员（旧后端缺失时前端回落 student 单个）
  bindings?: CompanionStudent[];
}

export interface CompanionBindPreview {
  status?: string;
  valid?: boolean;
  student_id?: string;
  display_name?: string;
  masked_name?: string;
  textbook_code?: string;
  already_bound?: boolean;
  bound_to_self?: boolean;
  bound_device_count?: number;
  error?: string;
  message?: string;
}

export interface CompanionBindConfirm {
  status?: string;
  bound?: boolean;
  student?: CompanionStudent;
  bindings?: CompanionStudent[];
  error?: string;
  message?: string;
}

export interface CompanionUnbindResult {
  status?: string;
  bound?: boolean;
  bindings?: CompanionStudent[];
  crm_notified?: boolean;
  error?: string;
  message?: string;
}

/** 学伴二期④：老师作业（CRM assignments[] 原样透传，字段容错归一） */
export interface CompanionAssignment {
  id?: string | number;
  assignment_id?: string | number;
  kind?: string;
  type?: string;
  title?: string;
  items?: unknown[];
  words?: unknown[];
  vocab?: unknown[];
  patterns?: unknown[];
  sentences?: unknown[];
  book_id?: string | number;
  book_title?: string;
  level?: string | number;
  due_date?: string;
  due_at?: string;
  status?: string;
  completed?: boolean;
  class_id?: string | number;
  note?: string;
  description?: string;
  [key: string]: unknown;
}

export type CompanionAssignmentKind = "vocab" | "pattern" | "reading" | "other";

export interface NormalizedAssignment {
  id: string;
  kind: CompanionAssignmentKind;
  title: string;
  items: string[];
  bookId?: string;
  bookTitle?: string;
  level?: string | number;
  dueDate?: string;
  completed: boolean;
  classId?: string | number;
  note?: string;
}

const assignmentItemText = (item: unknown): string => {
  if (typeof item === "string") return item.trim();
  if (item && typeof item === "object") {
    const o = item as Record<string, unknown>;
    const v = o.word ?? o.text ?? o.sentence ?? o.title;
    return typeof v === "string" ? v.trim() : "";
  }
  return "";
};

/** 作业归一：kind/type 中英文容错，items 多字段名容错；无 id 的作业用标题兜底（完成回流需 id，缺 id 时不回流） */
export const normalizeAssignment = (
  raw: CompanionAssignment,
  idx: number
): NormalizedAssignment => {
  const idRaw = raw.assignment_id ?? raw.id;
  const id = idRaw !== undefined && idRaw !== null ? String(idRaw) : "";
  const kindRaw = String(raw.kind ?? raw.type ?? "").toLowerCase();
  const itemSources = [raw.items, raw.words, raw.vocab, raw.patterns, raw.sentences];
  const items: string[] = [];
  for (const src of itemSources) {
    if (Array.isArray(src)) {
      for (const it of src) {
        const t = assignmentItemText(it);
        if (t && !items.includes(t)) items.push(t);
      }
    }
  }
  let kind: CompanionAssignmentKind = "other";
  if (/vocab|word|生词|单词/.test(kindRaw)) kind = "vocab";
  else if (/pattern|sentence|句型|句子/.test(kindRaw)) kind = "pattern";
  else if (/reading|book|绘本|阅读/.test(kindRaw)) kind = "reading";
  else if (raw.book_id || raw.book_title) kind = "reading";
  else if (Array.isArray(raw.patterns) || Array.isArray(raw.sentences)) kind = "pattern";
  else if (items.length > 0) kind = "vocab";
  const kindLabel =
    kind === "vocab" ? "生词作业" : kind === "pattern" ? "句型作业" : kind === "reading" ? "绘本作业" : "老师作业";
  return {
    id: id || `idx-${idx}`,
    kind,
    title: (typeof raw.title === "string" && raw.title.trim()) || kindLabel,
    items,
    bookId: raw.book_id !== undefined && raw.book_id !== null ? String(raw.book_id) : undefined,
    bookTitle: typeof raw.book_title === "string" ? raw.book_title : undefined,
    level: raw.level,
    dueDate:
      (typeof raw.due_date === "string" && raw.due_date) ||
      (typeof raw.due_at === "string" && raw.due_at) ||
      undefined,
    completed: Boolean(raw.completed) || String(raw.status || "").toLowerCase() === "completed",
    classId: raw.class_id,
    note:
      (typeof raw.note === "string" && raw.note) ||
      (typeof raw.description === "string" && raw.description) ||
      undefined,
  };
};

/** 学伴二期⑤：纠音词达标状态（Oracle 现算，原始分最佳 >=75 达标） */
export interface CompanionCorrectionWord {
  word: string;
  passed: boolean;
  best_score?: number | null;
}

/** 学伴二期⑥：绘本推荐（CRM 教材进度对齐级别） */
export interface CompanionReadingRecommendation {
  level?: string | number | null;
  reason?: string | null;
  [key: string]: unknown;
}

export type CompanionVocabItem =
  | string
  | {
      word?: string;
      text?: string;
      meaning?: string;
      phonetic?: string;
    };

export interface CompanionPatternItem {
  text: string;
  follow_read?: boolean;
  translation?: string;
}

export interface CompanionPronunciationError {
  wrong?: string;
  right?: string;
  note?: string;
}

export type CompanionPhonics =
  | {
      type: "family";
      families: string[];
      letters?: string[];
      phonemes?: string[];
    }
  | {
      type: "phoneme";
      letters?: string[];
      phonemes: string[];
      families?: string[];
    }
  | null;

export interface CompanionReviewPack {
  class_id: string | number;
  date?: string;
  textbook_code?: string;
  unit_number?: string | number;
  vocab?: CompanionVocabItem[];
  patterns?: CompanionPatternItem[];
  pronunciation_errors?: CompanionPronunciationError[] | string | null;
  homework?: string | string[] | null;
  source?: string;
  phonics?: CompanionPhonics;
}

export interface CompanionPreviewPack extends CompanionReviewPack {
  scheduled_date?: string;
  preview_note?: string;
  // 学伴二期②：下节课时间/老师/剩余课时（CRM 扩字段，缺失不显示）
  scheduled_at?: string;
  teacher_name?: string;
  remaining_lessons?: number;
}

export interface TodayPack {
  status: string;
  bound: boolean;
  student?: CompanionStudent;
  // 学伴二期③④⑤⑥
  student_id?: string | number;
  bindings?: CompanionStudent[];
  assignments?: CompanionAssignment[];
  reading_recommendation?: CompanionReadingRecommendation | null;
  correction_words?: CompanionCorrectionWord[];
  review?: CompanionReviewPack | null;
  preview?: CompanionPreviewPack | null;
  schedule?: CompanionSchedule | null;
  stale?: boolean;
  synced_at?: string | number | null;
  data_version?: string | number;
}

const buildHeaders = (includeJson = false): Record<string, string> => {
  const userId = getPhonemeUserId();
  const authHeaders = getPhonemeAuthHeaders(userId);
  // 登录统一：已登录账号时附带 CRM 会话，供学伴服务端按账号
  // student_ids 授权（双轨：账号优先、设备绑定兼容）。练习身份鉴权头不变，
  // 未登录账号时不带此头，行为与旧版一致。
  const account = getStoredAccount();
  return {
    Accept: "application/json",
    ...(includeJson ? { "Content-Type": "application/json" } : {}),
    ...authHeaders,
    ...(account?.token
      ? { "X-Crm-Account-Token": account.token }
      : {}),
  };
};

/**
 * 登录统一一期学伴授权双轨合并：账号 student_ids 授权优先排前，
 * 设备绑定学员兼容并入（同 id 去重，保留设备侧姓名/教材等展示字段，
 * 来源标 account）。账号学员在本机无设备绑定时只有 id，姓名待课单同步后补。
 */
export const mergeAccountBindings = (
  deviceBindings: CompanionStudent[]
): CompanionStudent[] => {
  const account = getStoredAccount();
  const device = deviceBindings.map((b) => ({
    ...b,
    source: b.source ?? ("device" as const),
    device_bound: true,
  }));
  if (!account || account.studentIds.length === 0) return device;
  const byId = new Map(device.map((b) => [String(b.student_id), b]));
  const merged: CompanionStudent[] = account.studentIds.map((sid) => {
    const hit = byId.get(String(sid));
    return hit
      ? { ...hit, source: "account" as const, device_bound: true }
      : {
          student_id: sid,
          display_name: "外教课学员",
          source: "account" as const,
          device_bound: false,
        };
  });
  for (const b of device) {
    if (!account.studentIds.map(String).includes(String(b.student_id))) {
      merged.push(b);
    }
  }
  return merged;
};

const safeParseJson = async <T>(res: Response): Promise<T | null> => {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
};

/** 绑定码统一：12 位码大小写敏感（含 -_），绝不转大写。
 * 归一口径与 CRM normalizeBindingCode / Oracle _normalize_bind_code 一致：
 * 去全部空白（含全角空格）、全角转半角、保大小写，截 12 位。 */
export const BIND_CODE_LENGTH = 12;
export const normalizeBindCode = (raw: string): string =>
  raw
    .replace(/[\s\u3000]/g, "")
    .replace(/[\uFF01-\uFF5E]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) - 0xfee0)
    )
    .slice(0, BIND_CODE_LENGTH);

export const emitCompanionStatusChanged = (bound?: boolean) => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(COMPANION_STATUS_EVENT, { detail: { bound } })
  );
};

export const fetchCompanionStatus = async (): Promise<CompanionStatus | null> => {
  // 登录统一一期：账号学员即使本机无设备绑定也算已授权（双轨合并）；
  // 服务端状态取不到时，账号授权仍成立，不把已登录账号误判为未绑定。
  const accountOnly = (): CompanionStatus | null => {
    const bindings = mergeAccountBindings([]);
    return bindings.length > 0
      ? { status: "ok", bound: true, student: bindings[0], bindings }
      : null;
  };
  try {
    const apiBase = getApiBase();
    const res = await fetch(`${apiBase}/api/v1/companion/status`, {
      method: "GET",
      headers: buildHeaders(false),
    });
    if (!res.ok) return accountOnly();
    const data = await safeParseJson<CompanionStatus>(res);
    if (!data) return accountOnly();
    const deviceBindings =
      Array.isArray(data.bindings) && data.bindings.length > 0
        ? data.bindings
        : data.student
          ? [data.student]
          : [];
    const bindings = mergeAccountBindings(deviceBindings);
    return {
      ...data,
      bound: bindings.length > 0,
      student: bindings[0],
      bindings,
    };
  } catch {
    return accountOnly();
  }
};

let previewInFlight: { code: string; promise: Promise<CompanionBindPreview | null> } | null =
  null;
let confirmInFlight: { code: string; promise: Promise<CompanionBindConfirm | null> } | null =
  null;

export const previewBindCode = (
  code: string
): Promise<CompanionBindPreview | null> => {
  const normalized = normalizeBindCode(code);
  if (previewInFlight?.code === normalized) return previewInFlight.promise;
  const promise = previewBindCodeOnce(normalized).finally(() => {
    if (previewInFlight?.promise === promise) previewInFlight = null;
  });
  previewInFlight = { code: normalized, promise };
  return promise;
};

const previewBindCodeOnce = async (
  normalized: string
): Promise<CompanionBindPreview | null> => {
  try {
    const apiBase = getApiBase();
    const res = await fetch(`${apiBase}/api/v1/companion/bind/preview`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({ code: normalized }),
    });
    const data = await safeParseJson<CompanionBindPreview>(res);
    if (!res.ok) {
      return data || { valid: false, error: `http_${res.status}` };
    }
    return data;
  } catch {
    return null;
  }
};

export const confirmBindCode = (
  code: string
): Promise<CompanionBindConfirm | null> => {
  const normalized = normalizeBindCode(code);
  if (confirmInFlight?.code === normalized) return confirmInFlight.promise;
  const promise = confirmBindCodeOnce(normalized).finally(() => {
    if (confirmInFlight?.promise === promise) confirmInFlight = null;
  });
  confirmInFlight = { code: normalized, promise };
  return promise;
};

const confirmBindCodeOnce = async (
  normalized: string
): Promise<CompanionBindConfirm | null> => {
  try {
    const apiBase = getApiBase();
    const res = await fetch(`${apiBase}/api/v1/companion/bind/confirm`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({ code: normalized }),
    });
    const data = await safeParseJson<CompanionBindConfirm>(res);
    if (!res.ok) {
      return data || { bound: false, error: `http_${res.status}` };
    }
    if (data?.bound) {
      const ids = (data.bindings?.length ? data.bindings : data.student ? [data.student] : [])
        .map((b) => String(b.student_id));
      if (ids.length) updateStoredAccountStudents(ids);
      emitCompanionStatusChanged(true);
    }
    return data;
  } catch {
    return null;
  }
};

export const unbindCompanion = async (
  studentId?: string | number | null
): Promise<CompanionUnbindResult | null> => {
  try {
    const apiBase = getApiBase();
    const res = await fetch(`${apiBase}/api/v1/companion/bind/unbind`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify(
        studentId !== undefined && studentId !== null && studentId !== ""
          ? { student_id: studentId }
          : {}
      ),
    });
    const data = await safeParseJson<CompanionUnbindResult>(res);
    if (!res.ok) {
      return data || { bound: true, error: `http_${res.status}` };
    }
    if (data && data.bound === false) {
      updateStoredAccountStudents([]);
      emitCompanionStatusChanged(false);
    } else if (data?.bound) {
      const ids = (data.bindings || []).map((b) => String(b.student_id));
      updateStoredAccountStudents(ids);
      emitCompanionStatusChanged(true);
    }
    return data;
  } catch {
    return null;
  }
};

export const fetchTodayPack = async (
  forceRefresh = false,
  studentId?: string | number | null
): Promise<TodayPack | null> => {
  try {
    const apiBase = getApiBase();
    const params = new URLSearchParams();
    if (forceRefresh) params.set("refresh", "1");
    // 学伴二期③：按当前学员取课单
    if (studentId !== undefined && studentId !== null && studentId !== "") {
      params.set("student_id", String(studentId));
    }
    const qs = params.toString() ? `?${params.toString()}` : "";
    const res = await fetch(`${apiBase}/api/v1/companion/today-pack${qs}`, {
      method: "GET",
      headers: buildHeaders(false),
    });
    if (!res.ok) return null;
    const data = await safeParseJson<TodayPack>(res);
    return data;
  } catch {
    return null;
  }
};

/**
 * 学伴二期②：从 today-pack 多个可能位置归一课表字段
 * （schedule 顶层 > preview 下节课 > student 摘要），逐字段容错：
 * 类型不对/为空一律视为缺失，调用方按缺失不显示。
 */
export const resolveCompanionSchedule = (
  pack: TodayPack | null | undefined
): CompanionSchedule => {
  const pickString = (...vals: unknown[]): string | undefined => {
    for (const v of vals) {
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return undefined;
  };
  const pickRemaining = (...vals: unknown[]): number | undefined => {
    for (const v of vals) {
      const n =
        typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
      if (Number.isFinite(n) && n >= 0) return n;
    }
    return undefined;
  };
  return {
    scheduled_at: pickString(
      pack?.schedule?.scheduled_at,
      pack?.preview?.scheduled_at
    ),
    teacher_name: pickString(
      pack?.schedule?.teacher_name,
      pack?.preview?.teacher_name,
      pack?.student?.teacher_name
    ),
    remaining_lessons: pickRemaining(
      pack?.schedule?.remaining_lessons,
      pack?.preview?.remaining_lessons,
      pack?.student?.remaining_lessons
    ),
  };
};

/**
 * 学伴二期①：跟读完成后触发 Oracle 聚合回流 CRM（fire-and-forget）。
 * 评测存档本身也是异步提交，延迟 3 秒再触发，避免聚合时最新一条还没入档；
 * Oracle 侧入档钩子是主通道，这里是冗余触发，服务端幂等、失败落盘重试。
 * 模拟评测不入档，调用方须先排除 simulated-fallback 再调用。
 */
export const reportCompanionPractice = (
  classId: string | number | undefined | null,
  studentId?: string | number | null
): void => {
  if (classId === undefined || classId === null || classId === "") return;
  const fire = () => {
    try {
      const apiBase = getApiBase();
      fetch(`${apiBase}/api/v1/companion/practice-report`, {
        method: "POST",
        headers: buildHeaders(true),
        body: JSON.stringify({
          class_id: classId,
          // 学伴二期③：练习归属当前学员
          ...(studentId !== undefined && studentId !== null && studentId !== ""
            ? { student_id: studentId }
            : {}),
        }),
      }).catch(() => {});
    } catch {}
  };
  if (typeof window !== "undefined") {
    window.setTimeout(fire, 3000);
  } else {
    fire();
  }
};

export const isCompanionBannerDismissed = (userId?: string | null): boolean => {
  if (!userId || typeof localStorage === "undefined") return false;
  try {
    const raw = localStorage.getItem(`${COMPANION_BANNER_DISMISS_PREFIX}${userId}`);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < COMPANION_BANNER_TTL_MS;
  } catch {
    return false;
  }
};

export const dismissCompanionBanner = (userId?: string | null) => {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      `${COMPANION_BANNER_DISMISS_PREFIX}${userId}`,
      String(Date.now())
    );
  } catch {}
};

/** 学伴二期③：当前学员选择（按登录用户存本机，切换后 today-pack/练习按该学员） */
export const COMPANION_CURRENT_STUDENT_PREFIX = "sunnybridge_companion_current_student:";

export const getCompanionCurrentStudent = (
  userId?: string | null
): string | null => {
  if (!userId || typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(`${COMPANION_CURRENT_STUDENT_PREFIX}${userId}`) || null;
  } catch {
    return null;
  }
};

export const setCompanionCurrentStudent = (
  userId: string | null | undefined,
  studentId: string | number | null
) => {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    if (studentId === null || studentId === "") {
      localStorage.removeItem(`${COMPANION_CURRENT_STUDENT_PREFIX}${userId}`);
    } else {
      localStorage.setItem(
        `${COMPANION_CURRENT_STUDENT_PREFIX}${userId}`,
        String(studentId)
      );
    }
  } catch {}
};

/** 学伴二期④：作业完成回流（Oracle 落盘队列 HMAC 推 CRM，fire-and-forget） */
export const reportAssignmentComplete = (
  assignmentId: string | number,
  studentId?: string | number | null,
  detail?: Record<string, unknown>
): void => {
  if (assignmentId === "" || assignmentId === null || assignmentId === undefined) return;
  try {
    const apiBase = getApiBase();
    fetch(`${apiBase}/api/v1/companion/assignment-complete`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({
        assignment_id: assignmentId,
        ...(studentId !== undefined && studentId !== null && studentId !== ""
          ? { student_id: studentId }
          : {}),
        ...(detail ? { detail } : {}),
      }),
    }).catch(() => {});
  } catch {}
};

/** 学伴二期⑥：绘本读完回流（随 practice-report，Oracle 附带推 CRM） */
export const reportCompanionReading = (
  reading: { book_id?: string | number; book_title?: string; completed: boolean },
  studentId?: string | number | null
): void => {
  try {
    const apiBase = getApiBase();
    const sid =
      studentId !== undefined && studentId !== null && studentId !== ""
        ? studentId
        : getCompanionCurrentStudent(getPhonemeUserId());
    fetch(`${apiBase}/api/v1/companion/practice-report`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({
        reading,
        ...(sid ? { student_id: sid } : {}),
      }),
    }).catch(() => {});
  } catch {}
};

/** 学伴二期④：作业单项完成进度存本机（按用户+学员+作业），全项完成判定后回流 */
export const COMPANION_ASSIGNMENT_DONE_PREFIX = "sunnybridge_companion_assignment_done:";

export const getAssignmentDoneItems = (
  userId: string | null | undefined,
  studentId: string | number | null | undefined,
  assignmentId: string
): string[] => {
  if (!userId || typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(
      `${COMPANION_ASSIGNMENT_DONE_PREFIX}${userId}:${studentId ?? ""}:${assignmentId}`
    );
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export const setAssignmentDoneItems = (
  userId: string | null | undefined,
  studentId: string | number | null | undefined,
  assignmentId: string,
  done: string[]
) => {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      `${COMPANION_ASSIGNMENT_DONE_PREFIX}${userId}:${studentId ?? ""}:${assignmentId}`,
      JSON.stringify(done)
    );
  } catch {}
};

/** 从评测结果提取分数与模拟标记（模拟分不计完成/达标） */
export const extractAssessmentScore = (
  assessment: unknown
): { score: number | null; simulated: boolean } => {
  const a = assessment as {
    result?: unknown;
    pronunciationScore?: unknown;
  } | null;
  let result = a?.result;
  if (typeof result === "string") {
    try {
      result = JSON.parse(result);
    } catch {
      result = null;
    }
  }
  const simulated =
    (result as { evaluationSource?: string } | null)?.evaluationSource ===
    "simulated-fallback";
  const raw =
    typeof a?.pronunciationScore === "number"
      ? a.pronunciationScore
      : typeof (result as { pronunciationAssessment?: { pronScore?: unknown } } | null)
            ?.pronunciationAssessment?.pronScore === "number"
        ? ((result as { pronunciationAssessment: { pronScore: number } })
            .pronunciationAssessment.pronScore as number)
        : null;
  return { score: raw !== null && Number.isFinite(raw) ? raw : null, simulated };
};

/**
 * 外教课练习增强 P0（协议 docs/companion-practice-contract.md）：
 * 练习集由 CRM 后台根据教师反馈自动生成（教师零负担），网站学伴直连 CRM 读取。
 * 鉴权：注册账号 CRM 会话 token 以 Bearer 直连 api.sunnybridge.qzz.io
 * （与 account-auth-service 登录/权益同一通道，CORS 放行 *.sunnybridge.qzz.io）；
 * 无账号 token（纯设备绑定/游客）时静默返回空——影子模式/未发布同样无卡，不报错。
 * 标题与 AI 标注原样展示后端 honest_label / ai_generated_label，前端不改写。
 */
export type CompanionPracticeItemType =
  | "word_follow_read"
  | "sentence_follow_read"
  | "pattern_drill"
  | "grammar_drill"
  | "phonics_drill";

export interface CompanionPracticeItem {
  ref: string;
  resource_type?: string;
  taxonomy?: string;
  type: CompanionPracticeItemType | string;
  prompt_text: string;
  answer_text?: string;
  bucket?: string;
  anchor?: string;
  weight?: number;
  required_sound?: string;
}

export interface CompanionPracticeSet {
  id: number;
  class_id?: number;
  student_id?: number;
  teacher_id?: number;
  status: "published" | "completed" | string;
  fallback_level?: number;
  honest_label: string;
  title?: string;
  ai_generated_label?: string;
  items: CompanionPracticeItem[];
  item_count?: number;
  published_at?: string | null;
  completed_at?: string | null;
  completion_score?: number | null;
  created_at?: string;
}

export type CompanionPracticeCorrectionReason =
  | "not_learned"
  | "too_hard"
  | "irrelevant";

const crmPracticeHeaders = (
  includeJson = false
): Record<string, string> | null => {
  const account = getStoredAccount();
  if (!account?.token) return null;
  return {
    Accept: "application/json",
    ...(includeJson ? { "Content-Type": "application/json" } : {}),
    Authorization: `Bearer ${account.token}`,
  };
};

/** 已发布练习集（绑定学员）；无 token/无数据/任何失败一律静默空数组（不显示空白卡） */
export const fetchCompanionPracticeSets = async (
  studentId?: string | number | null
): Promise<CompanionPracticeSet[]> => {
  const headers = crmPracticeHeaders(false);
  if (!headers || studentId === undefined || studentId === null || studentId === "") {
    return [];
  }
  try {
    const res = await fetch(
      `${CRM_API_BASE}/api/v1/companion-practice/students/${encodeURIComponent(
        String(studentId)
      )}/sets`,
      { method: "GET", headers }
    );
    if (!res.ok) return [];
    const payload = await safeParseJson<{ data?: unknown }>(res);
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    return rows.filter(
      (r): r is CompanionPracticeSet =>
        Boolean(r) &&
        typeof r === "object" &&
        typeof (r as CompanionPracticeSet).id === "number" &&
        ((r as CompanionPracticeSet).status === "published" ||
          (r as CompanionPracticeSet).status === "completed") &&
        Array.isArray((r as CompanionPracticeSet).items) &&
        (r as CompanionPracticeSet).items.length > 0
    );
  } catch {
    return [];
  }
};

/** 完成回流（幂等）；只有真实评测分才传 score，无分不传，绝不编分 */
export const completeCompanionPracticeSet = async (
  setId: number,
  score?: number | null
): Promise<boolean> => {
  const headers = crmPracticeHeaders(true);
  if (!headers) return false;
  const body: Record<string, unknown> = {};
  if (typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 100) {
    body.score = Math.round(score);
  }
  try {
    const res = await fetch(
      `${CRM_API_BASE}/api/v1/companion-practice/sets/${setId}/complete`,
      { method: "POST", headers, body: JSON.stringify(body) }
    );
    return res.ok;
  } catch {
    return false;
  }
};

/** 纠偏入口：没学过/太难/不相关，可带题目 item_ref；不转教师 */
export const submitCompanionPracticeCorrection = async (
  setId: number,
  reason: CompanionPracticeCorrectionReason,
  itemRef?: string | null
): Promise<boolean> => {
  const headers = crmPracticeHeaders(true);
  if (!headers) return false;
  try {
    const res = await fetch(
      `${CRM_API_BASE}/api/v1/companion-practice/sets/${setId}/corrections`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          reason,
          ...(itemRef ? { item_ref: itemRef } : {}),
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
};

/** 练习集单项进度存本机（按用户+学员+练习集）：done 题目键 + 真实评测分（模拟分不入） */
export const COMPANION_PRACTICE_PROGRESS_PREFIX =
  "sunnybridge_companion_practice_progress:";

export interface CompanionPracticeProgress {
  done: string[];
  scores: Record<string, number>;
}

export const getCompanionPracticeProgress = (
  userId: string | null | undefined,
  studentId: string | number | null | undefined,
  setId: number
): CompanionPracticeProgress => {
  if (!userId || typeof localStorage === "undefined") return { done: [], scores: {} };
  try {
    const raw = localStorage.getItem(
      `${COMPANION_PRACTICE_PROGRESS_PREFIX}${userId}:${studentId ?? ""}:${setId}`
    );
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object") return { done: [], scores: {} };
    const done = Array.isArray(parsed.done)
      ? parsed.done.filter((x: unknown) => typeof x === "string")
      : [];
    const scores: Record<string, number> = {};
    if (parsed.scores && typeof parsed.scores === "object") {
      for (const [k, v] of Object.entries(parsed.scores)) {
        if (typeof v === "number" && Number.isFinite(v)) scores[k] = v;
      }
    }
    return { done, scores };
  } catch {
    return { done: [], scores: {} };
  }
};

export const setCompanionPracticeProgress = (
  userId: string | null | undefined,
  studentId: string | number | null | undefined,
  setId: number,
  progress: CompanionPracticeProgress
) => {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      `${COMPANION_PRACTICE_PROGRESS_PREFIX}${userId}:${studentId ?? ""}:${setId}`,
      JSON.stringify(progress)
    );
  } catch {
    return;
  }
};
