import React from "react";
import { Link } from "react-router-dom";
import { FamilySampleSection } from "@renderer/components/phonics/family-sample";

export default function FamiliesIndex() {
  return (
    <div className="min-h-full px-4 pt-4 sm:py-6 pb-44 min-[1280px]:pb-8 lg:px-8 max-w-7xl mx-auto space-y-6">
      <Link to="/phonics" data-testid="back-to-phonics" className="inline-flex items-center min-h-[44px] text-sm font-bold text-[#0A5E5D] dark:text-emerald-300">← 自然拼读</Link>
      <FamilySampleSection />
    </div>
  );
}
