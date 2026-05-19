/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from 'vitest';
describe('MessageChannel', () => {
  it('is available before fake timers', () => {
    expect(typeof MessageChannel).not.toBe('undefined');
  });
  it('MessageChannel after vi.useFakeTimers', () => {
    vi.useFakeTimers();
    expect(typeof MessageChannel).not.toBe('undefined');
    vi.useRealTimers();
  });
});
