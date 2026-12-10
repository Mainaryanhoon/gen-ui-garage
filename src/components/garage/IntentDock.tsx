"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowRight, Mic, MicOff } from "lucide-react";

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

type SpeechCtor = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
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
  const [listening, setListening] = useState(false);
  const recRef = useRef<InstanceType<SpeechCtor> | null>(null);
  const micRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!getSpeechCtor() && micRef.current) {
      micRef.current.hidden = true;
    }
  }, []);

  function toggleVoice() {
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) onPromptChange(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  const shell = variant === "shell";

  return (
    <div
      className={`z-20 w-full border border-[#353535] bg-[#121212]/90 px-3 py-3 shadow-2xl backdrop-blur-xl ${
        shell ? "mx-auto max-w-6xl" : "sticky bottom-4 mx-auto max-w-3xl"
      } ${isSending ? "re-brass-pulse" : ""}`}
    >
      {chips.length > 0 && (
        <div
          data-testid={chipsTestId}
          className="mb-2.5 flex flex-wrap items-center gap-2"
        >
          {chips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onChipClick(chip)}
              className="border border-[#353535] bg-[#171717] px-3 py-1.5 text-xs font-medium text-[#efefec] hover:border-[#c2aa67] hover:text-[#c2aa67] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={onSubmit} className="flex items-stretch gap-2">
        <label htmlFor="garage-prompt" className="visually-hidden">
          Ask about motorcycle fit, pricing, EMI, or Mumbai test ride slots
        </label>
        <input
          id="garage-prompt"
          type="text"
          value={promptInput}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 border border-[#353535] bg-[#141414] px-4 py-2.5 text-sm text-[#f3f3f0] placeholder:text-[#737373] focus:border-[#c2aa67] focus:outline-none"
        />
        <button
          ref={micRef}
          type="button"
          aria-pressed={listening}
          aria-label={listening ? "Stop voice command" : "Speak a command"}
          onClick={toggleVoice}
          className={`inline-flex items-center justify-center border px-3 transition-colors cursor-pointer ${
            listening
              ? "border-[#c2aa67] bg-[#2a2518] text-[#c2aa67]"
              : "border-[#353535] bg-[#171717] text-[#aaa9a5] hover:border-[#c2aa67] hover:text-[#c2aa67]"
          }`}
        >
          {listening ? (
            <MicOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        <button
          type="submit"
          disabled={isSending || !promptInput.trim()}
          className="inline-flex items-center gap-2 bg-[#d52820] px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#b9221b] disabled:opacity-50 transition-colors cursor-pointer"
        >
          <span>{isSending ? "Updating" : "Ask"}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
