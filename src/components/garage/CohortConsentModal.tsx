"use client";

import { useEffect, useRef } from "react";
import { CheckCircle2, Lock, RotateCcw, ShieldCheck, X, XCircle } from "lucide-react";
import type { CohortPrivacyPolicy } from "@/lib/garage/cohorts";

interface Props {
  open: boolean;
  onClose: () => void;
  dpdpConsentActive: boolean;
  privacyPolicy: CohortPrivacyPolicy;
  onToggleDpdpConsent: (next: boolean) => void;
  onClearAllAndReset: () => void;
}

export function CohortConsentModal({
  open,
  onClose,
  dpdpConsentActive,
  privacyPolicy,
  onToggleDpdpConsent,
  onClearAllAndReset,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const permissions = [
    {
      label: "Essential Session Routing",
      detail: "Required to render showroom stages and calculate on-road prices.",
      active: true,
    },
    {
      label: "Cookie / Session Browsing Cues",
      detail: "Remembers selected city, recent terrain, and last-viewed model.",
      active: dpdpConsentActive,
    },
    {
      label: "Authenticated Rider Profile & Saved Garage Build",
      detail: "Loads the signed-in rider profile, saved build, and preferred dealer.",
      active: dpdpConsentActive,
    },
    {
      label: "AI Prompt Context Injection",
      detail: "Shares consented build and preferences with The Garage assistant during live turns.",
      active: dpdpConsentActive,
    },
  ];

  return (
    <dialog
      ref={dialogRef}
      data-testid="cohort-consent-modal"
      aria-labelledby="dpdp-consent-title"
      className="m-auto w-[min(34rem,94vw)] border border-[#3a3528] bg-[#111113] p-0 text-[#f3f3f0] shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="flex flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-[#292929] bg-[#161410] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#c2aa67]" aria-hidden="true" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#c2aa67]">
                DPDP Act (India) & GDPR Governance
              </p>
              <h2
                id="dpdp-consent-title"
                className="font-display text-2xl font-semibold tracking-tight text-[#f3f3f0]"
              >
                Signed-In Consent Controls
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close consent modal"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center border border-[#3f3f46] text-[#d4d4d8] hover:border-white hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-4 border border-[#35332d] bg-[#171511] p-4">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#f3f3f0]">
                Garage Personalization & Saved Profile Memory
              </p>
              <p className="text-xs leading-relaxed text-[#b3b3b3]">
                {dpdpConsentActive
                  ? "Active — turning this off immediately removes profile data from the active session and disables personalization."
                  : "Paused — profile, saved build, and session storage are hidden until consent is granted again."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="dpdp-consent-toggle"
              aria-checked={dpdpConsentActive}
              onClick={() => onToggleDpdpConsent(!dpdpConsentActive)}
              className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                dpdpConsentActive
                  ? "border-[#c2aa67] bg-[#c2aa67]"
                  : "border-[#52525b] bg-[#242428]"
              }`}
            >
              <span className="visually-hidden">Toggle DPDP/GDPR personalization consent</span>
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-[#0c0c0c] transition-transform ${
                  dpdpConsentActive ? "translate-x-7" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#a3a3a3]">
              Active Data Permissions ({privacyPolicy.personalizationLevel})
            </p>
            <ul className="divide-y divide-[#232326] border border-[#292929] bg-[#0d0d0f]">
              {permissions.map((permission) => (
                <li key={permission.label} className="flex items-start gap-2.5 px-3.5 py-2.5">
                  {permission.active ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-400/80"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-semibold ${
                        permission.active ? "text-[#f3f3f0]" : "text-[#8b8b92]"
                      }`}
                    >
                      {permission.label}
                    </p>
                    <p className="text-[11px] text-[#8b8b92]">{permission.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262626] pt-4">
            <button
              type="button"
              onClick={() => {
                onClearAllAndReset();
                onClose();
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-[#3f3f46] bg-[#18181b] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#d4d4d8] hover:border-[#d52820] hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Clear All Local Data & Reset
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex cursor-pointer items-center gap-1.5 bg-[#c2aa67] px-4 py-2 text-[11px] font-black uppercase tracking-widest text-[#0c0c0c] hover:bg-[#d4be7c]"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Done
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
