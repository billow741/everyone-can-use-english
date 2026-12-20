import React from "react";
import { Link } from "react-router-dom";
import { SunnyBridgeDailySentence } from "@renderer/components";
import { ChevronLeftIcon } from "lucide-react";

export default function DailySentencePage() {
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
            每日一句
          </h1>
        </div>
        <div id="daily-sentence-studio">
          <SunnyBridgeDailySentence />
        </div>
      </div>
    </div>
  );
}
