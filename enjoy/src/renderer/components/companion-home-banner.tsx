import React, { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpenIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { AppSettingsProviderContext } from "@renderer/context";
import {
  COMPANION_STATUS_EVENT,
  dismissCompanionBanner,
  fetchCompanionStatus,
  isCompanionBannerDismissed,
} from "@renderer/lib/companion-service";

export const CompanionHomeBanner: React.FC<{ className?: string }> = ({
  className = "",
}) => {
  const { user } = useContext(AppSettingsProviderContext);
  const navigate = useNavigate();

  const isLoggedInStudent = Boolean(
    user?.id && !user.isGuest && !String(user.id).startsWith("guest_")
  );

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isLoggedInStudent || !user?.id) {
      setVisible(false);
      return;
    }
    if (isCompanionBannerDismissed(user.id)) {
      setVisible(false);
      return;
    }

    let active = true;
    fetchCompanionStatus().then((res) => {
      if (!active) return;
      if (res && res.bound === false && !isCompanionBannerDismissed(user.id)) {
        setVisible(true);
      } else {
        setVisible(false);
      }
    });

    const onStatusChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ bound?: boolean }>).detail;
      if (detail?.bound === true) {
        setVisible(false);
      } else if (
        detail?.bound === false &&
        !isCompanionBannerDismissed(user.id)
      ) {
        setVisible(true);
      }
    };

    window.addEventListener(COMPANION_STATUS_EVENT, onStatusChange);
    return () => {
      active = false;
      window.removeEventListener(COMPANION_STATUS_EVENT, onStatusChange);
    };
  }, [isLoggedInStudent, user?.id]);

  if (!visible || !isLoggedInStudent || !user?.id) return null;

  const handleDismiss = () => {
    dismissCompanionBanner(user.id);
    setVisible(false);
  };

  return (
    <div
      data-testid="companion-home-banner"
      className={`flex items-center justify-between gap-3 rounded-[14px] border border-[#0F7B7A]/25 bg-[#F3FAF8] px-4 py-3 text-[#123B3C] ${className}`}
    >
      <button
        type="button"
        onClick={() => navigate("/profile")}
        className="flex flex-1 min-w-0 items-center gap-3 text-left cursor-pointer group"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#0F7B7A]/12 text-[#0F7B7A]">
          <BookOpenIcon className="size-4" />
        </span>
        <span className="min-w-0 flex-1 text-xs sm:text-sm font-bold text-[#123B3C] truncate">
          绑定外教课学员，课后练习自动同步
        </span>
        <span className="inline-flex items-center gap-1 shrink-0 rounded-2xl border border-[#0F7B7A]/35 bg-white group-hover:bg-[#E7F2EF] px-2.5 py-1 text-xs font-bold text-[#0F7B7A] transition-colors">
          <span>去绑定</span>
          <ChevronRightIcon className="size-3.5" />
        </span>
      </button>

      <button
        type="button"
        onClick={handleDismiss}
        aria-label="关闭提醒"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[#4E6B69] hover:bg-[#0F7B7A]/10 hover:text-[#123B3C] transition-colors cursor-pointer"
      >
        <XIcon className="size-4" />
      </button>
    </div>
  );
};
