/**
 * EventEmitter for ingestion-scheduler.
 * Collects event names emitted during a batch run.
 */
export class BatchEventCollector {
  private readonly _events: string[] = [];

  emit(event: string): void {
    this._events.push(event);
  }

  getEvents(): string[] {
    return [...this._events];
  }
}
