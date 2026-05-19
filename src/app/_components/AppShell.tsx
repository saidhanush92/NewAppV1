"use client";

import React, { useState, useEffect } from "react";
import { Masthead } from "./Masthead";
import { LeftRail } from "./LeftRail";
import { MobileTabbar } from "./MobileTabbar";
import "./app-shell.css";

// ---------------------------------------------------------------------------
// Toast system — module-level so showGlobalToast() can be called from outside
// React's tree (e.g. server actions, public API callers).
// ---------------------------------------------------------------------------

type ToastKind = "info" | "error";

interface ToastMessage {
  id: number;
  message: string;
  kind: ToastKind;
}

type ToastListener = (toast: ToastMessage) => void;

let nextToastId = 0;
const toastListeners = new Set<ToastListener>();

/** Public API: show a global toast notification. */
export function showGlobalToast(message: string, kind: ToastKind): void {
  const toast: ToastMessage = { id: ++nextToastId, message, kind };
  toastListeners.forEach((fn) => fn(toast));
}

/** Public API: mount the AppShell (no-op when the component is already rendered). */
export function mountAppShell(): void {
  // Intentional no-op — mounting happens via React rendering.
}

// ---------------------------------------------------------------------------
// Toast region — rendered inside AppShell so it exists in the DOM.
// ---------------------------------------------------------------------------

function ToastRegion() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const listener: ToastListener = (toast) => {
      setToasts((prev) => [...prev, toast]);
    };
    toastListeners.add(listener);
    return () => {
      toastListeners.delete(listener);
    };
  }, []);

  return (
    <>
      {toasts
        .filter((t) => t.kind === "error")
        .map((t) => (
          <div key={t.id} role="alert" aria-live="assertive">
            {t.message}
          </div>
        ))}
      {toasts
        .filter((t) => t.kind === "info")
        .map((t) => (
          <div key={t.id} role="status" aria-live="polite">
            {t.message}
          </div>
        ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// AppShell component
// ---------------------------------------------------------------------------

export interface AppShellProps {
  userEmail?: string;
  savedCount?: number;
  statSeen?: number;
  statSaved?: number;
  statDismissed?: number;
  children?: React.ReactNode;
}

export function AppShell({
  userEmail = "user@example.com",
  savedCount = 0,
  statSeen = 0,
  statSaved = 0,
  statDismissed = 0,
  children,
}: AppShellProps) {
  return (
    <div data-handle="app-root" className="app-shell">
      <LeftRail
        userEmail={userEmail}
        savedCount={savedCount}
        statSeen={statSeen}
        statSaved={statSaved}
        statDismissed={statDismissed}
      />
      <main data-handle="main-column">
        <Masthead />
        {children}
      </main>
      <MobileTabbar />
      <div className="toast-region">
        <ToastRegion />
      </div>
    </div>
  );
}

export default AppShell;
