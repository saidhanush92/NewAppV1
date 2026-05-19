/**
 * NewsAPI circuit breaker.
 *
 * States:
 *   closed    — normal operation
 *   open      — threshold consecutive failures; newsapi skipped
 *   hard-stop — open for >= HARD_STOP_THRESHOLD batches; email alert sent once
 */

const FAILURE_THRESHOLD = 3;
const HARD_STOP_THRESHOLD = 10;

interface CircuitState {
  consecutiveFailures: number;
  openSince: number | null; // batch index when circuit opened
  batchIndex: number;
  hardStopFired: boolean;
}

let circuitState: CircuitState = {
  consecutiveFailures: 0,
  openSince: null,
  batchIndex: 0,
  hardStopFired: false,
};

export type CircuitStatus = 'closed' | 'open' | 'hard-stop';

export interface CircuitTickResult {
  status: CircuitStatus;
  openEvent: string | null;
  hardStopEvent: string | null;
  shouldSendAlert: boolean;
}

/** Called at the start of each batch to advance the internal batch index. */
export function tickBatch(): void {
  circuitState = { ...circuitState, batchIndex: circuitState.batchIndex + 1 };
}

/** Called when newsapi fetch succeeds. */
export function recordSuccess(): void {
  circuitState = {
    ...circuitState,
    consecutiveFailures: 0,
    openSince: null,
    hardStopFired: false,
  };
}

/** Called when newsapi fetch fails. Returns events to emit and alert flag. */
export function recordFailure(): CircuitTickResult {
  const newFailures = circuitState.consecutiveFailures + 1;
  const justOpened =
    newFailures >= FAILURE_THRESHOLD && circuitState.openSince === null;
  const openSince = justOpened ? circuitState.batchIndex : circuitState.openSince;

  const openForBatches =
    openSince !== null ? circuitState.batchIndex - openSince + 1 : 0;

  const isHardStop =
    openSince !== null &&
    openForBatches >= HARD_STOP_THRESHOLD &&
    !circuitState.hardStopFired;

  circuitState = {
    consecutiveFailures: newFailures,
    openSince,
    batchIndex: circuitState.batchIndex,
    hardStopFired: circuitState.hardStopFired || isHardStop,
  };

  const isOpen = circuitState.consecutiveFailures >= FAILURE_THRESHOLD;

  return {
    status: isHardStop ? 'hard-stop' : isOpen ? 'open' : 'closed',
    openEvent: justOpened ? `newsapi-circuit-open:${FAILURE_THRESHOLD}` : null,
    hardStopEvent: isHardStop ? 'newsapi-circuit-hard-stop' : null,
    shouldSendAlert: isHardStop,
  };
}

/** Returns true if circuit is currently open (newsapi should be skipped). */
export function isCircuitOpen(): boolean {
  return circuitState.consecutiveFailures >= FAILURE_THRESHOLD;
}

/** Resets circuit state — used on module reload. */
export function resetCircuit(): void {
  circuitState = {
    consecutiveFailures: 0,
    openSince: null,
    batchIndex: 0,
    hardStopFired: false,
  };
}
