import React, { useContext } from "react";
import { Link } from "react-router-dom";
import { AppSettingsProviderContext } from "@renderer/context";
import { useHomeContinueData, HomeTaskCard } from "@renderer/lib/home-continue";
import {
  AwardIcon,
  BookMarkedIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HeadphonesIcon,
  MessageCircleIcon,
} from "lucide-react";

function taskIcon(id: HomeTaskCard["id"]) {
  if (id === "phonics") return AwardIcon;
  if (id === "dialogues") return MessageCircleIcon;
  if (id === "vocabulary") return BookMarkedIcon;
  return HeadphonesIcon;
}

export default function ContinuePage() {
  const { user } = useContext(AppSettingsProviderContext);
  const { hasProgress, currentLevelMeta, continueCards } =
    useHomeContinueData(user);

  return (
    <div className="w-full pb-20 overflow-x-hidden">
      <div className="max-w-5xl mx-auto px-4 py-4 lg:px-8 space-y-4">
        <div className="flex items-center gap-2">
          <Link
            to="/"
            aria-label="返回首页"
            className="flex size-9 items-center justify-center rounded-full border border-[#D3E4DE] bg-white dark:bg-slate-900 text-[#123B3C] dark:text-slate-100"
          >
            <ChevronLeftIcon className="size-5" />
          </Link>
          <h1 className="text-xl font-bold text-[#123B3C] dark:text-slate-100">
            {hasProgress ? "继续学" : "从第一步开始"}
          </h1>
          <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
            {currentLevelMeta.title}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {continueCards.map((card) => {
            const Icon = taskIcon(card.id);
            const isAmber = card.tone === "amber";
            return (
              <Link
                key={card.id}
                to={card.link}
                data-testid={`continue-card-${card.id}`}
                className="group flex items-center gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 p-3.5 card-hover-lift hover:border-[#0F7B7A]"
              >
                <span
                  className={`flex size-10 shrink-0 items-center justify-center rounded-md border ${
                    isAmber
                      ? "bg-[#F2A93B]/15 border-[#F2A93B]/35 text-[#96690A]"
                      : "bg-[#E7F2EF] border-[#D3E4DE] text-[#0F7B7A]"
                  }`}
                >
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-[11px] font-bold ${
                      isAmber ? "text-[#96690A]" : "text-[#0A5E5D]"
                    }`}
                  >
                    {card.eyebrow}
                  </span>
                  <span className="block truncate text-sm font-bold text-[#123B3C] dark:text-slate-100">
                    {card.title}
                  </span>
                  <span className="block text-xs text-[#4E6B69] truncate">
                    {card.subtitle}
                  </span>
                </span>
                <ChevronRightIcon className="size-4 shrink-0 text-[#4E6B69] group-hover:text-[#0F7B7A] transition-transform group-hover:translate-x-0.5" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
