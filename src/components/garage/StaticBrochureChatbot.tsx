"use client";

import { useEffect, useRef, useState } from "react";
import { safeUuid } from "@/lib/garage/safeId";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  linkLabel?: string;
}

const GREETING: ChatMessage = {
  id: "greet",
  role: "assistant",
  text: "Hi! How can I help you today?",
};

export interface StaticBrochureShowcaseBike {
  id: string;
  name: string;
  category: string;
  heroImageUrl: string;
  startingOnRoadInr?: number;
}

interface Props {
  skinId?: string;
  mirroredMessage?: { id: string; text: string } | null;
  resetNonce?: number;
  showcaseBikes?: StaticBrochureShowcaseBike[];
  heroBackdropUrl?: string;
}

export function StaticBrochureChatbot({
  skinId = "re",
  mirroredMessage = null,
  resetNonce = 0,
  showcaseBikes = [],
  heroBackdropUrl,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [loading, setLoading] = useState(false);
  const [showRedirectToast, setShowRedirectToast] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMirroredIdRef = useRef<string | null>(null);
  const lastResetRef = useRef(resetNonce);
  const inflightRef = useRef(false);
  const queueRef = useRef<string[]>([]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages, loading]);

  useEffect(() => {
    if (resetNonce === lastResetRef.current) return;
    lastResetRef.current = resetNonce;
    lastMirroredIdRef.current = null;
    queueMicrotask(() => {
      setMessages([GREETING]);
      setLoading(false);
      setShowRedirectToast(false);
    });
  }, [resetNonce]);

  function triggerRedirectToast() {
    setShowRedirectToast(true);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setShowRedirectToast(false), 4000);
  }

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    queueRef.current.push(trimmed);
    if (inflightRef.current) return;
    inflightRef.current = true;
    setLoading(true);

    while (queueRef.current.length > 0) {
      const next = queueRef.current.shift() as string;
      const stamp = safeUuid();
      const userMsg: ChatMessage = {
        id: `u-${stamp}`,
        role: "user",
        text: next,
      };
      setMessages((prev) => [...prev, userMsg]);
      try {
        const res = await fetch("/api/legacy-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            skinId,
            message: next,
            history: [{ role: "user", text: next }],
          }),
        });
        const data = await res.json();
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${stamp}`,
            role: "assistant",
            text: data.reply || "You can explore full details on our website:",
            linkLabel: data.linkLabel || "Explore Models Page ↗",
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${stamp}-err`,
            role: "assistant",
            text: "You can browse specifications, pricing, and test ride forms on our website:",
            linkLabel: "Explore Models Page ↗",
          },
        ]);
      }
    }

    inflightRef.current = false;
    setLoading(false);
  }

  useEffect(() => {
    if (!mirroredMessage?.text) return;
    if (lastMirroredIdRef.current === mirroredMessage.id) return;
    lastMirroredIdRef.current = mirroredMessage.id;
    const text = mirroredMessage.text;
    queueMicrotask(() => {
      void sendQuestion(text);
    });
    // sendQuestion is stable enough for this mirror bridge
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirroredMessage]);

  return (
    <section
      aria-label="A chatbot on today's website"
      className="flex h-full min-h-0 flex-col overflow-hidden border border-[#262626] bg-[#141414] shadow-2xl"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#262626] bg-[#1a1a1a] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-neutral-400" />
          <h2 className="font-display text-base uppercase tracking-wider text-neutral-100">
            A chatbot on today&apos;s website
          </h2>
        </div>
        <span className="text-[11px] text-neutral-400">A typical brand site today · chat overlay</span>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0b0b0b]">
        {showRedirectToast && (
          <div className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-3 border border-[#d4af37]/45 bg-[#1c1c1c]/95 px-3.5 py-2.5 text-xs text-neutral-100 shadow-xl">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#d4af37]" />
              <span>Opens a separate page — the site doesn&apos;t carry your context forward.</span>
            </div>
            <button
              type="button"
              onClick={() => setShowRedirectToast(false)}
              className="cursor-pointer px-1.5 py-0.5 text-xs text-neutral-400 hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        <div className="pointer-events-none flex-1 select-none space-y-5 overflow-y-auto p-5 opacity-55">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
            <div className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white">BRAND</div>
            <div className="hidden items-center gap-4 text-[11px] font-medium uppercase tracking-wider text-neutral-300 sm:flex">
              <span>Models</span>
              <span>Accessories</span>
              <span>Finance</span>
              <span>Dealers</span>
            </div>
          </div>

          <div className="relative overflow-hidden border border-neutral-800 bg-gradient-to-r from-[#141414] via-[#1c1414] to-[#111111] p-6">
            {heroBackdropUrl ? (
              <>
                <div
                  className="absolute inset-0 bg-cover bg-right opacity-35"
                  style={{ backgroundImage: `url(${heroBackdropUrl})` }}
                  aria-hidden="true"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/90 to-transparent"
                  aria-hidden="true"
                />
              </>
            ) : null}
            <div className="relative z-10 max-w-md space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-400">Homepage</div>
              <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white">RIDE FURTHER</h3>
              <p className="text-xs text-neutral-300">The same homepage for every visitor</p>
              <div className="flex flex-wrap gap-2 pt-2">
                <span className="bg-neutral-700 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                  Explore Models
                </span>
                <span className="border border-neutral-600 px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-neutral-200">
                  Book a Test Ride
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-display text-xs uppercase tracking-widest text-neutral-400">Models</span>
              <span className="text-[10px] text-neutral-500">Static showcase</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(showcaseBikes.length > 0
                ? showcaseBikes
                : [
                    { id: "a", name: "Himalayan 450", category: "Adventure", heroImageUrl: "" },
                    { id: "b", name: "Classic 350", category: "Heritage", heroImageUrl: "" },
                    { id: "c", name: "Guerrilla 450", category: "Roadster", heroImageUrl: "" },
                  ]
              ).map((bike) => (
                <div key={bike.id} className="space-y-1.5 border border-neutral-800 bg-[#141414] p-2.5">
                  <div className="flex h-[72px] items-center justify-center overflow-hidden bg-neutral-950">
                    {bike.heroImageUrl ? (
                      <img
                        src={bike.heroImageUrl}
                        alt=""
                        className="h-full w-full object-contain object-center opacity-90"
                      />
                    ) : (
                      <span className="text-[10px] uppercase tracking-wider text-neutral-600">
                        Studio
                      </span>
                    )}
                  </div>
                  <div className="font-display text-[11px] uppercase tracking-wide text-neutral-100">
                    {bike.name}
                  </div>
                  <div className="text-[10px] text-neutral-500">
                    {bike.category}
                    {bike.startingOnRoadInr
                      ? ` · from ₹${bike.startingOnRoadInr.toLocaleString("en-IN")}`
                      : ""}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="absolute inset-x-3 bottom-3 z-10 flex max-h-[82%] flex-col overflow-hidden border border-neutral-700 bg-[#161616] shadow-2xl shadow-black/90 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[390px]">
          <div className="flex shrink-0 items-center justify-between border-b border-neutral-800 bg-[#1e1e1e] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full border border-neutral-500 bg-neutral-700 font-display text-xs font-bold text-neutral-200">
                CB
              </div>
              <div>
                <div className="text-xs font-semibold text-white">Chatbot</div>
                <div className="flex items-center gap-1 text-[10px] text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Online
                </div>
              </div>
            </div>
            <span className="text-[10px] text-neutral-400">Chat</span>
          </div>

          <div ref={feedRef} className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs leading-relaxed">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[88%] rounded-2xl rounded-tr-sm bg-neutral-600 px-3 py-2 text-white"
                      : "max-w-[92%] space-y-2 rounded-2xl rounded-tl-sm border border-neutral-700 bg-[#232323] p-3 text-neutral-200"
                  }
                >
                  <p>{m.text}</p>
                  {m.linkLabel && (
                    <button
                      type="button"
                      onClick={triggerRedirectToast}
                      className="w-full cursor-pointer border border-neutral-600 bg-[#161616] px-3 py-2 text-left text-[11px] font-medium text-[#e5c76b] transition hover:bg-neutral-800"
                    >
                      {m.linkLabel}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-tl-sm border border-neutral-700 bg-[#232323] px-3 py-2 text-neutral-400">
                  Typing...
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-[#262626] bg-[#0c0c0c] px-4 py-2.5 text-[11px] text-neutral-400">
        Driven by the shared prompt bar below · the page behind the chat never adapts to the rider.
      </div>
    </section>
  );
}
