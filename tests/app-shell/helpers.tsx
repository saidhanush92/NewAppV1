/**
 * Shared rendering helpers for app-shell tests.
 *
 * We use `container.querySelector('[data-handle="..."]')` throughout because
 * the spec uses `data-handle` (not `data-testid`), and Testing Library's
 * `getByTestId` only looks at `data-testid`.
 */
import "@testing-library/jest-dom";
import React from "react";
import { render, type RenderResult } from "@testing-library/react";

export interface AppShellProps {
  userEmail?: string;
  savedCount?: number;
  statSeen?: number;
  statSaved?: number;
  statDismissed?: number;
  children?: React.ReactNode;
}

/**
 * Query a single element by its data-handle value within a container.
 * Throws when the element is absent — callers can rely on this for
 * presence assertions.
 */
export function byHandle(container: HTMLElement, handle: string): Element {
  const el = container.querySelector(`[data-handle="${handle}"]`);
  if (!el) {
    throw new Error(
      `data-handle="${handle}" not found in the rendered output. ` +
        `The AppShell implementation does not yet exist — this test is expected to fail (RED phase).`
    );
  }
  return el;
}

/**
 * Returns null when absent — used for negative assertions.
 */
export function byHandleOrNull(
  container: HTMLElement,
  handle: string
): Element | null {
  return container.querySelector(`[data-handle="${handle}"]`);
}

/**
 * Render the real AppShell component with mocked props for session / prefs.
 * No DB calls — props are passed at the component boundary.
 *
 * AppShell is imported from the owned path declared in the module spec:
 *   src/app/_components/AppShell.tsx
 *
 * This import WILL fail until the implementation exists — that is the
 * required RED-phase behaviour for G7A integration tests.
 */
export async function renderAppShell(
  props: AppShellProps = {}
): Promise<RenderResult> {
  // Dynamic import so that a missing file produces a clear test failure
  // rather than a compile-time error that blocks the whole suite.
  const { AppShell } = await import(
    "@/app/_components/AppShell"
  );

  return render(
    <AppShell
      userEmail={props.userEmail ?? "test@example.com"}
      savedCount={props.savedCount ?? 0}
      statSeen={props.statSeen ?? 0}
      statSaved={props.statSaved ?? 0}
      statDismissed={props.statDismissed ?? 0}
    >
      {props.children}
    </AppShell>
  );
}
