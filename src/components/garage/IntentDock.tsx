"use client";

import { FormEvent } from "react";
import { ArrowRight, Mic, MicOff } from "lucide-react";
import { useSpeechToText } from "@/hooks/useSpeechToText";

interface Props {
  chips: string[];
  promptInput: string;
  placeholder: string;
  isSending: boolean;
  onPromptChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  onChipClick: (chip: string) => void;
  variant?: "floating" | "shell";
  chipsTestId?: string;
}

export function IntentDock({
  chips,
  promptInput,
  placeholder,
  isSending,
  onPromptChange,
  onSubmit,
  onChipClick,
  variant = "floating",
  chipsTestId,
}: Props) {
  const { supported, listening, toggleListening } = useSpeechToText(onPromptChange);
  const shell = variant === "shell";

  return (
    <div
      className={`z-20 w-full border border-[#353535] bg-[#121212]/90 px-3 py-2 shadow-2xl backdrop-blur-xl ${
        shell ? "mx-auto max-w-6xl" : "sticky bottom-4 mx-auto max-w-3xl"
      } ${isSending ? "re-brass-pulse" : ""}`}
    >
      {chips.length > 0 && (
        <div data-testid={chipsTestId} className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onChipClick(chip)}
              className="border border-[#353535] bg-[#171717] px-2.5 py-1 text-[11px] font-medium text-[#efefec] hover:border-[#c2aa67] hover:text-[#c2aa67] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={onSubmit} className="flex items-stretch gap-2">
        <label htmlFor="garage-prompt" className="visually-hidden">
          Ask about motorcycle fit, pricing, EMI, or test ride slots
        </label>
        <input
          id="garage-prompt"
          type="text"
          value={promptInput}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder={placeholder}
          className="h-10 flex-1 border border-[#353535] bg-[#141414] px-3.5 py-1.5 text-sm text-[#f3f3f0] placeholder:text-[#737373] focus:border-[#c2aa67] focus:outline-none"
        />
        {supported ? (
          <button
            type="button"
            data-testid="voice-mic"
            aria-pressed={listening}
            aria-label={listening ? "Stop voice input" : "Speak into prompt"}
            title="Speech-to-text — review text, then press Ask"
            onClick={toggleListening}
            className={`inline-flex items-center justify-center border px-3 transition-colors cursor-pointer ${
              listening
                ? "animate-pulse border-red-400 bg-[#2a1515] text-red-400"
                : "border-[#353535] bg-[#171717] text-[#aaa9a5] hover:border-[#c2aa67] hover:text-[#c2aa67]"
            }`}
          >
            {listening ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        ) : (
          <button
            type="button"
            data-testid="voice-mic"
            disabled
            title="Voice input supported in Chrome/Edge"
            aria-label="Voice input supported in Chrome/Edge"
            className="inline-flex cursor-not-allowed items-center justify-center border border-[#353535] bg-[#171717] px-3 text-[#555] opacity-60"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="submit"
          disabled={isSending || !promptInput.trim()}
          className="inline-flex items-center gap-2 bg-[#d52820] px-5 py-2 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#b9221b] disabled:opacity-50 transition-colors cursor-pointer"
        >
          <span>{isSending ? "Updating" : "Ask"}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
