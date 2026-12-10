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
  startingExShowroomInr?: number;
}

export type BrochurePage = "home" | "models" | "configurator" | "finance" | "dealers";

interface Props {
  skinId?: string;
  city?: string;
  mirroredMessage?: { id: string; text: string } | null;
  resetNonce?: number;
  showcaseBikes?: StaticBrochureShowcaseBike[];
  heroBackdropUrl?: string;
}

function pageFromLink(label: string): BrochurePage {
  const l = label.toLowerCase();
  if (l.includes("configurator") || l.includes("make it yours") || l.includes("accessor")) {
    return "configurator";
  }
  if (l.includes("emi") || l.includes("finance") || l.includes("calculator")) return "finance";
  if (l.includes("test ride") || l.includes("dealer") || l.includes("book")) return "dealers";
  if (l.includes("compare") || l.includes("model")) return "models";
  return "home";
}

export function StaticBrochureChatbot({
  skinId = "re",
  city = "Mumbai",
  mirroredMessage = null,
  resetNonce = 0,
  showcaseBikes = [],
  heroBackdropUrl,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [loading, setLoading] = useState(false);
  const [showRedirectToast, setShowRedirectToast] = useState(false);
  const [page, setPage] = useState<BrochurePage>("home");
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
      setPage("home");
    });
  }, [resetNonce]);

  function goToPage(next: BrochurePage) {
    setPage(next);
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
            city,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirroredMessage, city]);

  const defaultBikes: StaticBrochureShowcaseBike[] = showcaseBikes.length
    ? showcaseBikes
    : [
        { id: "a", name: "Himalayan 450", category: "Adventure", heroImageUrl: "" },
        { id: "b", name: "Classic 350", category: "Heritage", heroImageUrl: "" },
        { id: "c", name: "Guerrilla 450", category: "Roadster", heroImageUrl: "" },
      ];

  return (
    <section
      aria-label="A chatbot on today's website"
      className="flex h-full min-h-0 flex-col overflow-hidden border border-[#262626] bg-[#141414] shadow-2xl"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#262626] bg-[#1a1a1a] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-neutral-400" />
          <h2 className="font-display text-base uppercase tracking-wider text-neutral-100">
            Present · today&apos;s website
          </h2>
        </div>
        <span className="text-[11px] text-neutral-400">Static brochure · chat overlay</span>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0b0b0b]">
        {showRedirectToast && (
          <div
            data-testid="brochure-context-banner"
            className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-3 border border-[#d4af37]/45 bg-[#1c1c1c]/95 px-3.5 py-2.5 text-xs text-neutral-100 shadow-xl"
          >
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#d4af37]" />
              <span>Switched page — your chat context was not carried forward.</span>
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

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
            <button
              type="button"
              onClick={() => goToPage("home")}
              className="cursor-pointer font-display text-sm font-bold uppercase tracking-[0.16em] text-white"
            >
              BRAND
            </button>
            <nav className="hidden items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-neutral-300 sm:flex">
              {(
                [
                  ["models", "Models"],
                  ["configurator", "Accessories"],
                  ["finance", "Finance"],
                  ["dealers", "Dealers"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`brochure-nav-${id}`}
                  onClick={() => goToPage(id)}
                  className={`cursor-pointer hover:text-white ${page === id ? "text-[#e5c76b]" : ""}`}
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>

          {page === "home" && (
            <>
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
                  <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-400">
                    Homepage
                  </div>
                  <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
                    RIDE FURTHER
                  </h3>
                  <p className="text-xs text-neutral-300">The same homepage for every visitor</p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => goToPage("models")}
                      className="cursor-pointer bg-neutral-700 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-white"
                    >
                      Explore Models
                    </button>
                    <button
                      type="button"
                      onClick={() => goToPage("dealers")}
                      className="cursor-pointer border border-neutral-600 px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-neutral-200"
                    >
                      Book a Test Ride
                    </button>
                  </div>
                </div>
              </div>
              <BrochureModelGrid bikes={defaultBikes} city={city} />
            </>
          )}

          {page === "models" && (
            <div data-testid="brochure-page-models" className="space-y-3">
              <h3 className="font-display text-lg uppercase tracking-wide text-white">Motorcycles</h3>
              <p className="text-xs text-neutral-400">
                Generic catalogue · {city} on-road starting prices (ex-showroom listed separately)
              </p>
              <BrochureModelGrid bikes={defaultBikes} city={city} detailed />
            </div>
          )}

          {page === "configurator" && (
            <div data-testid="brochure-page-configurator" className="space-y-3 border border-neutral-800 bg-[#141414] p-4">
              <h3 className="font-display text-lg uppercase tracking-wide text-white">
                Make It Yours
              </h3>
              <p className="text-xs text-neutral-400">
                Default motorcycle · blank accessories · no rider budget carried over
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs text-neutral-300">
                <label className="border border-neutral-800 p-2">
                  Colour
                  <input className="mt-1 w-full bg-[#0c0c0c] px-2 py-1" placeholder="" defaultValue="" />
                </label>
                <label className="border border-neutral-800 p-2">
                  Accessories
                  <input className="mt-1 w-full bg-[#0c0c0c] px-2 py-1" placeholder="None selected" readOnly />
                </label>
              </div>
            </div>
          )}

          {page === "finance" && (
            <div data-testid="brochure-page-finance" className="space-y-3 border border-neutral-800 bg-[#141414] p-4">
              <h3 className="font-display text-lg uppercase tracking-wide text-white">EMI Calculator</h3>
              <p className="text-xs text-neutral-400">
                Blank form · {city} on-road of the default model, not your Garage build
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="text-neutral-400">
                  Down payment
                  <input className="mt-1 w-full border border-neutral-800 bg-[#0c0c0c] px-2 py-1" />
                </label>
                <label className="text-neutral-400">
                  Tenure
                  <input className="mt-1 w-full border border-neutral-800 bg-[#0c0c0c] px-2 py-1" />
                </label>
              </div>
            </div>
          )}

          {page === "dealers" && (
            <div data-testid="brochure-page-dealers" className="space-y-3 border border-neutral-800 bg-[#141414] p-4">
              <h3 className="font-display text-lg uppercase tracking-wide text-white">
                Book a Test Ride
              </h3>
              <p className="text-xs text-neutral-400">{city} dealer form · empty fields</p>
              <input className="w-full border border-neutral-800 bg-[#0c0c0c] px-2 py-1 text-xs" placeholder="Name" />
              <input className="w-full border border-neutral-800 bg-[#0c0c0c] px-2 py-1 text-xs" placeholder="Phone" />
              <input className="w-full border border-neutral-800 bg-[#0c0c0c] px-2 py-1 text-xs" placeholder="Preferred showroom" />
            </div>
          )}
        </div>

        <div className="absolute inset-x-3 bottom-3 z-10 flex max-h-[58%] flex-col overflow-hidden border border-neutral-700 bg-[#161616] shadow-2xl shadow-black/90 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[min(390px,46%)]">
          <div className="flex shrink-0 items-center justify-between border-b border-neutral-800 bg-[#1e1e1e] px-4 py-2.5">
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
                      onClick={() => goToPage(pageFromLink(m.linkLabel!))}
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

      <div className="shrink-0 border-t border-[#262626] bg-[#0c0c0c] px-4 py-2 text-[11px] text-neutral-400">
        Driven by the shared prompt bar · mock pages stay generic.
      </div>
    </section>
  );
}

function BrochureModelGrid({
  bikes,
  city,
  detailed = false,
}: {
  bikes: StaticBrochureShowcaseBike[];
  city: string;
  detailed?: boolean;
}) {
  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between">
        <span className="font-display text-xs uppercase tracking-widest text-neutral-400">Models</span>
        <span className="text-[10px] text-neutral-500">Static showcase · {city}</span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {bikes.map((bike) => (
          <div key={bike.id} className="space-y-1.5 border border-neutral-800 bg-[#141414] p-2.5">
            <div className="flex h-[72px] items-center justify-center overflow-hidden bg-neutral-950">
              {bike.heroImageUrl ? (
                <img
                  src={bike.heroImageUrl}
                  alt=""
                  className="h-full w-full object-contain object-center opacity-90"
                />
              ) : (
                <span className="text-[10px] uppercase tracking-wider text-neutral-600">Studio</span>
              )}
            </div>
            <div className="font-display text-[11px] uppercase tracking-wide text-neutral-100">
              {bike.name}
            </div>
            <div className="text-[10px] text-neutral-500">
              {bike.category}
              {bike.startingOnRoadInr
                ? ` · on-road ₹${bike.startingOnRoadInr.toLocaleString("en-IN")}`
                : ""}
            </div>
            {detailed && bike.startingExShowroomInr ? (
              <div className="text-[10px] text-neutral-600">
                Ex-showroom ₹{bike.startingExShowroomInr.toLocaleString("en-IN")}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
