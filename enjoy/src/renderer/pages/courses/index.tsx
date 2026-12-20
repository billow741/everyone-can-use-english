// 阳光桥少儿英语 · 课程页：七版块瓷砖，一屏全见；说明下沉各版块目录页
import React, { useContext } from "react";
import { Link } from "react-router-dom";
import { SectionEntryCards } from "@renderer/components/sections";
import { AppSettingsProviderContext } from "@renderer/context";
import { useHomeContinueData } from "@renderer/lib/home-continue";
import { MicIcon, ChevronRightIcon } from "lucide-react";

export default function CoursesIndex() {
  const { user } = useContext(AppSettingsProviderContext);
  const { currentLevelMeta } = useHomeContinueData(user);

  return (
    <div className="min-h-full max-w-5xl mx-auto px-4 py-4 sm:px-6 lg:px-8 space-y-4 pb-20">
      <div className="flex items-center gap-2 px-1">
        <h1 className="text-xl font-bold text-[#123B3C] dark:text-slate-100">
          课程
        </h1>
        <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
          {currentLevelMeta.title}
        </span>
      </div>

      <SectionEntryCards variant="tiles" />

      <Link
        to="/pronunciation_assessments"
        data-testid="courses-tool-pronunciation"
        className="group flex items-center gap-3 rounded-[14px] border border-[#D3E4DE] bg-white dark:bg-slate-900 px-4 py-3.5 hover:border-[#0F7B7A] transition-colors"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#E7F2EF] border border-[#D3E4DE] text-[#0F7B7A]">
          <MicIcon className="size-5" />
        </span>
        <span className="text-sm font-bold text-[#123B3C] dark:text-slate-100">
          AI 发音纠错
        </span>
        <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E7F2EF] text-[#0A5E5D] border border-[#D3E4DE]">
          核心工具
        </span>
        <ChevronRightIcon className="ml-auto size-5 shrink-0 text-[#4E6B69] transition-transform group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}
