"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  specPayload: unknown;
}

export function TechDrawer({ open, onClose, specPayload }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const jsonText = JSON.stringify(specPayload, null, 2);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tech-drawer-title"
      className="re-tech-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-[#2a2a2a] px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#c2aa67]">
              Technical Mode · Shift + J
            </p>
            <h2
              id="tech-drawer-title"
              className="font-serif text-2xl font-normal tracking-tight text-[#f3f3f0]"
            >
              Live Component Spec JSON
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 border border-[#353535] px-2.5 py-1.5 text-xs font-medium text-[#efefec] hover:border-[#c2aa67] hover:text-[#c2aa67] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
            <button
              type="button"
              autoFocus
              aria-label="Close technical spec drawer"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center border border-[#3f3f46] text-[#d4d4d8] hover:border-white hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5">
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-emerald-300/95">
            {jsonText}
          </pre>
        </div>
      </div>
    </dialog>
  );
}
