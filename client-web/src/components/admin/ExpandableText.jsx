import React, { useState } from "react";

export default function ExpandableText({ text = "", limit = 120, className = "" }) {
  const [expanded, setExpanded] = useState(false);
  const value = String(text || "");
  if (!value) return <span className="italic text-slate-400">Không có nội dung</span>;
  const long = value.length > limit;
  return <span className={className}>
    {expanded || !long ? value : `${value.slice(0, limit).trimEnd()}…`}
    {long && <button type="button" onClick={() => setExpanded((v) => !v)} className="ml-2 whitespace-nowrap text-xs font-bold text-emerald-700 hover:underline">
      {expanded ? "Thu gọn" : "Xem thêm"}
    </button>}
  </span>;
}
