"use client";

import { useState } from "react";

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    const bold = part.match(/^\*\*([^*]+)\*\*$/);
    if (bold) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {bold[1]}
        </strong>
      );
    }
    return <span key={idx}>{part.replace(/\*+/g, "")}</span>;
  });
}

export function ShowroomCopy({
  text,
  compact = false,
}: {
  text: string;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const words = text.trim().split(/\s+/);
  const needsClamp = compact && words.length > 28 && !expanded;
  const shown = needsClamp ? `${words.slice(0, 28).join(" ")}…` : text;

  return (
    <div className="max-w-3xl">
      <p
        className={`font-sans text-[13px] leading-relaxed text-[#d4d4d8] ${
          compact && !expanded ? "line-clamp-2" : ""
        }`}
      >
        {renderInlineMarkdown(shown)}
      </p>
      {compact && words.length > 28 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-[#c2aa67] cursor-pointer"
        >
          {expanded ? "Less" : "More"}
        </button>
      )}
    </div>
  );
}
