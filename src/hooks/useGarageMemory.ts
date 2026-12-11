"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AuthoritativeSessionState,
  ClientMemoryPayload,
} from "@/lib/garage/clientMemory";

export type { AuthoritativeSessionState, ClientMemoryPayload } from "@/lib/garage/clientMemory";

const STORAGE_KEY = "re_garage_memory_v2";
const MAX_HISTORY = 20;

export interface GarageSnapshot {
  id: string;
  timestamp: number;
  label: string;
  userPrompt?: string;
  assistantMessage: string;
  component: string;
  props: Record<string, unknown>;
  authoritativeState: AuthoritativeSessionState;
}

interface StoredMemory {
  sessionId: string;
  history: GarageSnapshot[];
  cursor: number;
}

export function useGarageMemory(initialSessionId: string) {
  const [memory, setMemory] = useState<StoredMemory>({
    sessionId: initialSessionId,
    history: [],
    cursor: -1,
  });

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StoredMemory;
      if (!Array.isArray(parsed.history) || parsed.history.length === 0) return;
      queueMicrotask(() => {
        setMemory(parsed);
      });
    } catch {
      /* private mode / quota */
    }
  }, []);

  const persist = useCallback((next: StoredMemory) => {
    setMemory(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const pushSnapshot = useCallback((snap: Omit<GarageSnapshot, "id" | "timestamp">) => {
    setMemory((prev) => {
      const base = prev.history.slice(0, prev.cursor + 1);
      const entry: GarageSnapshot = {
        ...snap,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
      };
      const nextHistory = [...base, entry].slice(-MAX_HISTORY);
      const next: StoredMemory = {
        sessionId: prev.sessionId,
        history: nextHistory,
        cursor: nextHistory.length - 1,
      };
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const goBack = useCallback((): GarageSnapshot | null => {
    if (memory.cursor <= 0) return null;
    const nextCursor = memory.cursor - 1;
    const target = memory.history[nextCursor];
    persist({ ...memory, cursor: nextCursor });
    return target;
  }, [memory, persist]);

  const clearMemory = useCallback((newSessionId: string) => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setMemory({ sessionId: newSessionId, history: [], cursor: -1 });
  }, []);

  const currentSnapshot = memory.cursor >= 0 ? memory.history[memory.cursor] : null;
  const canGoBack = memory.cursor > 0;
  const previousLabel = canGoBack ? memory.history[memory.cursor - 1]?.label : null;

  const turnSummaries = memory.history
    .slice(Math.max(0, memory.cursor - 3), memory.cursor + 1)
    .map((h) => h.label)
    .filter(Boolean);

  const clientMemory: ClientMemoryPayload | null = currentSnapshot
    ? {
        firstUserPrompt: currentSnapshot.authoritativeState.firstUserPrompt,
        turnSummaries,
        authoritativeState: currentSnapshot.authoritativeState,
      }
    : null;

  return {
    sessionId: memory.sessionId,
    currentSnapshot,
    canGoBack,
    previousLabel,
    clientMemory,
    turnSummaries,
    pushSnapshot,
    goBack,
    clearMemory,
  };
}
