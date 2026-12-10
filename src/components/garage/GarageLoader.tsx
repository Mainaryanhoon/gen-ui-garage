"use client";

import React from "react";

interface GarageLoaderProps {
  label?: string;
  fullscreen?: boolean;
}

export function GarageLoader({
  label = "Starting The Garage...",
  fullscreen = false,
}: GarageLoaderProps) {
  return (
    <div
      data-testid="garage-loader"
      className={`${
        fullscreen ? "fixed inset-0 z-50" : "absolute inset-0 z-30"
      } flex flex-col items-center justify-center bg-[#0b0b0c]/95 backdrop-blur-sm`}
    >
      <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-black/80 shadow-[0_0_30px_rgba(212,175,55,0.12)]">
        <svg
          viewBox="0 0 48 48"
          className="h-9 w-9 text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="24" cy="24" r="20" strokeOpacity="0.35" />
          <circle cx="24" cy="24" r="15" strokeDasharray="3 3" strokeOpacity="0.6" />
          <circle cx="16" cy="28" r="4" />
          <circle cx="32" cy="28" r="4" />
          <path
            d="M16 28l5-8h7l4 8M21 20l-2-4h-3M28 20l2-5h3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="mt-3 flex items-center gap-1.5" aria-hidden="true">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white" />
      </div>

      {label && (
        <p className="mt-3 text-[11px] uppercase tracking-[0.22em] text-neutral-400">{label}</p>
      )}
    </div>
  );
}
