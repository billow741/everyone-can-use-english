import { getApiBase, getPhonemeAuthHeaders, getPhonemeUserId } from "./phoneme-cloud-sync";

export const COMPANION_STATUS_EVENT = "sunnybridge:companion-status-updated";
export const COMPANION_BANNER_DISMISS_PREFIX = "sunnybridge_companion_banner_dismissed:";
export const COMPANION_BANNER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface CompanionStudent {
  student_id: string;
  display_name: string;
  bound_at?: string;
  textbook_code?: string;
  teacher_name?: string;
}

export interface CompanionStatus {
  status: string;
  bound: boolean;
  student?: CompanionStudent;
}

export interface CompanionBindPreview {
  status?: string;
  valid?: boolean;
  student_id?: string;
  display_name?: string;
  masked_name?: string;
  textbook_code?: string;
  already_bound?: boolean;
  error?: string;
  message?: string;
}

export interface CompanionBindConfirm {
  status?: string;
  bound?: boolean;
  student?: CompanionStudent;
  error?: string;
  message?: string;
}

export interface CompanionUnbindResult {
  status?: string;
  bound?: boolean;
  crm_notified?: boolean;
  error?: string;
  message?: string;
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
}

export interface TodayPack {
  status: string;
  bound: boolean;
  student?: CompanionStudent;
  review?: CompanionReviewPack | null;
  preview?: CompanionPreviewPack | null;
  stale?: boolean;
  synced_at?: string | number | null;
  data_version?: string | number;
}

const buildHeaders = (includeJson = false): Record<string, string> => {
  const userId = getPhonemeUserId();
  const authHeaders = getPhonemeAuthHeaders(userId);
  return {
    Accept: "application/json",
    ...(includeJson ? { "Content-Type": "application/json" } : {}),
    ...authHeaders,
  };
};

const safeParseJson = async <T>(res: Response): Promise<T | null> => {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
};

export const normalizeBindCode = (raw: string): string =>
  raw.replace(/\s+/g, "").toUpperCase().slice(0, 6);

export const emitCompanionStatusChanged = (bound?: boolean) => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(COMPANION_STATUS_EVENT, { detail: { bound } })
  );
};

export const fetchCompanionStatus = async (): Promise<CompanionStatus | null> => {
  try {
    const apiBase = getApiBase();
    const res = await fetch(`${apiBase}/api/v1/companion/status`, {
      method: "GET",
      headers: buildHeaders(false),
    });
    if (!res.ok) return null;
    const data = await safeParseJson<CompanionStatus>(res);
    return data;
  } catch {
    return null;
  }
};

export const previewBindCode = async (
  code: string
): Promise<CompanionBindPreview | null> => {
  try {
    const apiBase = getApiBase();
    const normalized = normalizeBindCode(code);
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

export const confirmBindCode = async (
  code: string
): Promise<CompanionBindConfirm | null> => {
  try {
    const apiBase = getApiBase();
    const normalized = normalizeBindCode(code);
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
      emitCompanionStatusChanged(true);
    }
    return data;
  } catch {
    return null;
  }
};

export const unbindCompanion = async (): Promise<CompanionUnbindResult | null> => {
  try {
    const apiBase = getApiBase();
    const res = await fetch(`${apiBase}/api/v1/companion/bind/unbind`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify({}),
    });
    const data = await safeParseJson<CompanionUnbindResult>(res);
    if (!res.ok) {
      return data || { bound: true, error: `http_${res.status}` };
    }
    if (data && data.bound === false) {
      emitCompanionStatusChanged(false);
    }
    return data;
  } catch {
    return null;
  }
};

export const fetchTodayPack = async (
  forceRefresh = false
): Promise<TodayPack | null> => {
  try {
    const apiBase = getApiBase();
    const qs = forceRefresh ? "?refresh=1" : "";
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
