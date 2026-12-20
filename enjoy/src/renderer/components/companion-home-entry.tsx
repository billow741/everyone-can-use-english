import React, { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRightIcon, ClipboardListIcon } from "lucide-react";
import { AppSettingsProviderContext } from "@renderer/context";
import {
  COMPANION_STATUS_EVENT,
  fetchCompanionPracticeSets,
  fetchCompanionStatus,
  getCompanionCurrentStudent,
} from "@renderer/lib/companion-service";
import {
  ACCOUNT_CHANGED_EVENT,
  getStoredAccount,
} from "@renderer/lib/account-auth-service";

/**
 * 首页课后练习核心入口（Roger 2026-12-20 定：学伴核心功能必须在首页显眼处）。
 * 常驻不可关闭，替代原未绑定横幅；首页只留入口，练习在 /companion 二级页展开。
 * 状态文案只报真实数据：待完成套数来自 CRM 已发布练习集，取不到不编数。
 */
export const CompanionHomeEntry: React.FC<{ className?: string }> = ({
  className = "",
}) => {
  const { user } = useContext(AppSettingsProviderContext);
  const [statusText, setStatusText] = useState("同步中…");
  const [ctaText, setCtaText] = useState("开始练习");

  useEffect(() => {
    let active = true;

    const load = async () => {
      const account = getStoredAccount();
      const isGuest =
        !user || Boolean(user.isGuest) || String(user.id || "").startsWith("guest_");

      if (isGuest && !account) {
        if (!active) return;
        setStatusText("登录绑定学员后同步");
        setCtaText("去开通");
        return;
      }

      const status = await fetchCompanionStatus();
      if (!active) return;

      const bindings =
        status?.bound && Array.isArray(status.bindings) && status.bindings.length > 0
          ? status.bindings
          : status?.bound && status.student
            ? [status.student]
            : [];

      if (bindings.length === 0) {
        setStatusText("绑定学员后自动同步");
        setCtaText("去绑定");
        return;
      }

      const storedId = getCompanionCurrentStudent(user?.id);
      const current =
        bindings.find((b) => String(b.student_id) === String(storedId)) ||
        bindings[0];
      const name = current.display_name?.trim();

      if (!account?.token) {
        setStatusText(name ? `已绑定 · ${name}` : "已绑定学员");
        setCtaText("开始练习");
        return;
      }

      const sets = await fetchCompanionPracticeSets(current.student_id);
      if (!active) return;
      const pending = sets.filter((s) => s.status === "published").length;
      if (pending > 0) {
        setStatusText(
          name ? `${name} · ${pending} 套待完成` : `${pending} 套待完成`
        );
        setCtaText("开始练习");
      } else if (sets.length > 0) {
        setStatusText(name ? `${name} · 已完成` : "已完成");
        setCtaText("查看");
      } else {
        setStatusText(name ? `${name} · 暂无新练习` : "暂无新练习");
        setCtaText("查看");
      }
    };

    load();
    const onChange = () => load();
    window.addEventListener(COMPANION_STATUS_EVENT, onChange);
    window.addEventListener(ACCOUNT_CHANGED_EVENT, onChange);
    return () => {
      active = false;
      window.removeEventListener(COMPANION_STATUS_EVENT, onChange);
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, onChange);
    };
  }, [user?.id, user?.isGuest]);

  return (
    <Link
      to="/companion"
      data-testid="companion-home-entry"
      className={`group flex min-h-[76px] items-center gap-3.5 rounded-[14px] bg-gradient-to-r from-[#0A5E5D] to-[#0F7B7A] px-4 py-3.5 text-white no-underline shadow-none transition-transform active:scale-[0.99] ${className}`}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-white/15 text-white">
        <ClipboardListIcon className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-bold leading-tight">课后练习</span>
          <span className="inline-flex items-center rounded-full bg-[#F2A93B] px-2 py-0.5 text-[10px] font-bold text-[#123B3C]">
            学伴核心
          </span>
        </span>
        <span
          data-testid="companion-home-entry-status"
          className="mt-0.5 block truncate text-xs font-semibold text-white/85"
        >
          {statusText}
        </span>
      </span>
      <span className="inline-flex h-10 shrink-0 items-center gap-1 rounded-[12px] bg-[#F2A93B] px-3.5 text-sm font-bold text-[#123B3C] transition-colors group-hover:bg-[#FFBE55]">
        {ctaText}
        <ArrowRightIcon className="size-4" />
      </span>
    </Link>
  );
};
