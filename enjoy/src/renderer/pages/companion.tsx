import React from "react";
import { Link } from "react-router-dom";
import { ChevronLeftIcon } from "lucide-react";
import { CompanionSection } from "@renderer/components/companion-section";

/**
 * 课后练习二级页：首页核心入口点进来才展开（导航深度换首页简洁）。
 * 练习本体复用 CompanionSection，与「我的」页同一套数据与流程。
 */
export default function CompanionPage() {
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
            课后练习
          </h1>
          <span className="inline-flex items-center rounded-full bg-[#F2A93B] px-2 py-0.5 text-[10px] font-bold text-[#123B3C]">
            学伴核心
          </span>
        </div>

        <CompanionSection />
      </div>
    </div>
  );
}
