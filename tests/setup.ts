/**
 * Vitest global test setup
 * Runs before every test file.
 */

import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { configure } from "@testing-library/react";
import * as jestDomMatchers from "@testing-library/jest-dom/matchers";

// Extend vitest's expect with jest-dom matchers (e.g. toHaveTextContent).
expect.extend(jestDomMatchers);

// Override @testing-library/react's asyncWrapper to handle Vitest fake timers.
//
// The default asyncWrapper from @testing-library/react drains the microtask
// queue after each async operation using `setTimeout(resolve, 0)`. It checks
// for Jest fake timers via `jestFakeTimersAreEnabled()` and advances them,
// but does NOT handle Vitest fake timers. With vi.useFakeTimers() active,
// the drain setTimeout never fires, causing all userEvent calls to hang.
//
// Our fix: provide a custom asyncWrapper that calls vi.advanceTimersByTime(0)
// to drain the drain timeout when Vitest fake timers are active.
configure({
  asyncWrapper: async (cb: () => Promise<unknown>) => {
    const result = await cb();
    // Drain microtask queue, same as the default but using vi instead of jest.
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve();
      }, 0);
      // Advance fake timers to fire the drain setTimeout when vi.useFakeTimers()
      // is active. vi.advanceTimersByTime(0) fires all 0ms fake timers.
      try {
        vi.advanceTimersByTime(0);
      } catch {
        // vi not in scope or fake timers not active — no-op
      }
    });
    return result;
  },
});

// Wrap userEvent's direct API to inject advanceTimers for each wait() call.
// The asyncWrapper above handles the drain setTimeout, but userEvent also
// calls wait() before/after each pointer action. Those wait() calls create
// their own fake setTimeouts that need to be advanced.
vi.mock("@testing-library/user-event", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@testing-library/user-event")>();
  const original = (mod as { default: typeof import("@testing-library/user-event").default }).default;

  function makeAdvanceTimers(): (ms: number) => Promise<void> {
    return (ms: number): Promise<void> => {
      try {
        vi.advanceTimersByTime(ms);
      } catch {
        // fake timers not active — no-op
      }
      return Promise.resolve();
    };
  }

  type ClickOptions = Parameters<typeof original.click>[1];

  function injectAdvanceTimers(options: ClickOptions): ClickOptions {
    const at = makeAdvanceTimers();
    if (!options) {
      return { advanceTimers: at } as ClickOptions;
    }
    // Cast through unknown to merge advanceTimers into strongly-typed options
    // without widening the public type — the merged object is runtime-compatible.
    return { ...(options as Record<string, unknown>), advanceTimers: at } as unknown as ClickOptions;
  }

  const wrapped: typeof original = {
    ...original,
    click: (element: Element, options?: ClickOptions) =>
      original.click(element, injectAdvanceTimers(options)),
  };

  return { default: wrapped };
});

const envPath = resolve(__dirname, "..", ".env.local");
if (existsSync(envPath)) {
  const content = readFileSync(envPath, "utf-8");
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
    if (m && !process.env[m[1]!]) {
      let v = m[2]!;
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      process.env[m[1]!] = v;
    }
  }
}

afterEach(() => {
  vi.resetAllMocks();
  // Restore real timers after each test to prevent fake-timer leaks.
  // Required because vi.useFakeTimers() in test bodies may not be paired
  // with vi.useRealTimers() if the test times out.
  vi.useRealTimers();
});
