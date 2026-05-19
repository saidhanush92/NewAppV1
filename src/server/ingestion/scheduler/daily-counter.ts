/**
 * Newsapi daily counter with UTC midnight reset.
 * Counter is checked lazily — no setTimeout needed.
 */

interface DailyCounterState {
  count: number;
  dayKey: string; // YYYY-MM-DD in UTC
}

function utcDayKey(): string {
  const now = new Date();
  return now.toISOString().slice(0, 10);
}

let state: DailyCounterState = {
  count: 0,
  dayKey: utcDayKey(),
};

function ensureFreshDay(): void {
  const today = utcDayKey();
  if (today !== state.dayKey) {
    state = { count: 0, dayKey: today };
  }
}

export function incrementDailyCount(amount: number): void {
  ensureFreshDay();
  state = { ...state, count: state.count + amount };
}

export function getDailyCount(): number {
  ensureFreshDay();
  return state.count;
}

export function resetDailyCount(): void {
  state = { count: 0, dayKey: utcDayKey() };
}
