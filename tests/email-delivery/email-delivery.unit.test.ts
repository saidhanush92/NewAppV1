/**
 * Unit tests for email-delivery: sendMagicLink() and sendAlert()
 *
 * These tests verify the module's public API contract — argument validation,
 * DeliveryReceipt shape, and error surfacing — against the frozen seams:
 *   contract://send-magic-link-email  (symbol: @server/lib/email#sendMagicLink)
 *   contract://send-operator-alert    (symbol: @server/lib/email#sendAlert)
 *
 * The underlying transport (HTTP to an email vendor) is mocked via vi.stubGlobal
 * on fetch — the only external boundary this adapter crosses.
 *
 * AC covered: AC-1 (magic link email delivery), AC-NEWSAPI-ALERT (operator alert delivery)
 *
 * phase: g7b  module: email-delivery
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Public API — does not exist yet (RED phase) ───────────────────────────────
import { sendMagicLink, sendAlert } from '@server/lib/email';
import { EmailDeliveryFailed, EmailVendorRateLimited } from '@server/lib/email';

// ── Global cleanup ────────────────────────────────────────────────────────────
afterEach(() => {
  vi.unstubAllGlobals();
});

// ── DeliveryReceipt inline type — matches contract://send-magic-link-email ────
type DeliveryReceipt = {
  messageId: string;
  acceptedAt: Date;
  to: string;
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build a minimal stub fetch response that the email vendor adapter parses as
 * a successful delivery. The exact response shape is the adapter's internal
 * concern; we stub at the fetch boundary, not at internal parsing logic.
 */
function makeOkVendorResponse(messageId = 'msg-abc-123'): Response {
  return new Response(
    JSON.stringify({ id: messageId, status: 'queued' }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

function make429Response(): Response {
  return new Response(
    JSON.stringify({ error: 'rate_limit_exceeded' }),
    {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
    }
  );
}

function make500Response(): Response {
  return new Response(
    JSON.stringify({ error: 'internal_error' }),
    {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — sendMagicLink() positive path
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-1 — sendMagicLink resolves with a DeliveryReceipt on successful dispatch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeOkVendorResponse('ml-receipt-001')));
  });

  it('resolves to an object (does not reject) when the vendor accepts the request', async () => {
    const receipt = await sendMagicLink('user@example.com', 'https://app.example/magic?token=abc123');
    expect(receipt).toBeDefined();
  });

  it('resolves with a messageId string on the receipt', async () => {
    const receipt: DeliveryReceipt = await sendMagicLink(
      'user@example.com',
      'https://app.example/magic?token=abc123'
    );
    expect(receipt.messageId).toBe('ml-receipt-001');
  });

  it('resolves with an acceptedAt Date instance on the receipt', async () => {
    const receipt: DeliveryReceipt = await sendMagicLink(
      'user@example.com',
      'https://app.example/magic?token=abc123'
    );
    expect(receipt.acceptedAt).toBeInstanceOf(Date);
  });

  it('resolves with the recipient address echoed on the receipt', async () => {
    const to = 'user@example.com';
    const receipt: DeliveryReceipt = await sendMagicLink(to, 'https://app.example/magic?token=xyz');
    expect(receipt.to).toBe(to);
  });

  it('makes exactly one outbound HTTP call per sendMagicLink invocation', async () => {
    await sendMagicLink('user@example.com', 'https://app.example/magic?token=abc123');
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it('includes the magic link URL in the outbound request body', async () => {
    const link = 'https://app.example/magic?token=unique-token-99';
    await sendMagicLink('user@example.com', link);

    const callArgs = vi.mocked(fetch).mock.calls[0]!;
    // The link must appear in the POST body only (not in URL query)
    const requestBody = callArgs[1]?.body as string | undefined;
    expect(requestBody).toContain(link);
  });

  it('addresses the outbound request to the recipient email', async () => {
    const to = 'alice@example.com';
    await sendMagicLink(to, 'https://app.example/magic?token=t1');

    const callArgs = vi.mocked(fetch).mock.calls[0]!;
    const requestBody = callArgs[1]?.body as string | undefined;
    expect(requestBody).toContain(to);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — sendMagicLink() error paths
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-1 — sendMagicLink throws EmailVendorRateLimited when vendor returns 429', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(make429Response()));
  });

  it('rejects (does not resolve) when the vendor returns 429', async () => {
    await expect(
      sendMagicLink('user@example.com', 'https://app.example/magic?token=abc')
    ).rejects.toThrow();
  });

  it('throws EmailVendorRateLimited specifically on 429', async () => {
    await expect(
      sendMagicLink('user@example.com', 'https://app.example/magic?token=abc')
    ).rejects.toBeInstanceOf(EmailVendorRateLimited);
  });

  it('throws EmailVendorRateLimited — not the generic EmailDeliveryFailed — on 429', async () => {
    let thrown: unknown;
    try {
      await sendMagicLink('user@example.com', 'https://app.example/magic?token=abc');
    } catch (err) {
      thrown = err;
    }
    // Must be the specific rate-limit error class
    expect(thrown).toBeInstanceOf(EmailVendorRateLimited);
    // Must NOT be resolved as the generic delivery-failed class only
    if (thrown instanceof EmailDeliveryFailed && !(thrown instanceof EmailVendorRateLimited)) {
      throw new Error('Got EmailDeliveryFailed but expected EmailVendorRateLimited');
    }
  });
});

describe('AC-1 — sendMagicLink throws EmailDeliveryFailed when vendor returns 5xx', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(make500Response()));
  });

  it('rejects with EmailDeliveryFailed on 500', async () => {
    await expect(
      sendMagicLink('user@example.com', 'https://app.example/magic?token=abc')
    ).rejects.toBeInstanceOf(EmailDeliveryFailed);
  });

  it('the thrown EmailDeliveryFailed error has a non-empty message', async () => {
    let thrown: unknown;
    try {
      await sendMagicLink('user@example.com', 'https://app.example/magic?token=abc');
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(EmailDeliveryFailed);
    expect((thrown as EmailDeliveryFailed).message.length).toBeGreaterThan(0);
  });
});

describe('AC-1 — sendMagicLink throws EmailDeliveryFailed when fetch() rejects (network error)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    );
  });

  it('rejects with EmailDeliveryFailed on network failure', async () => {
    await expect(
      sendMagicLink('user@example.com', 'https://app.example/magic?token=abc')
    ).rejects.toBeInstanceOf(EmailDeliveryFailed);
  });

  it('does not let a raw TypeError escape the module boundary', async () => {
    let thrown: unknown;
    try {
      await sendMagicLink('user@example.com', 'https://app.example/magic?token=abc');
    } catch (err) {
      thrown = err;
    }
    expect(thrown).not.toBeInstanceOf(TypeError);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-1 — sendMagicLink() input validation
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-1 — sendMagicLink validates inputs before attempting delivery', () => {
  beforeEach(() => {
    // No real HTTP call should reach the network in these tests
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeOkVendorResponse()));
  });

  it('throws synchronously or rejects for an empty "to" address', async () => {
    await expect(
      sendMagicLink('', 'https://app.example/magic?token=abc')
    ).rejects.toThrow();
  });

  it('throws synchronously or rejects for whitespace-only "to" address', async () => {
    await expect(
      sendMagicLink('   ', 'https://app.example/magic?token=abc')
    ).rejects.toThrow();
  });

  it('throws synchronously or rejects for an empty link', async () => {
    await expect(
      sendMagicLink('user@example.com', '')
    ).rejects.toThrow();
  });

  it('throws synchronously or rejects for whitespace-only link', async () => {
    await expect(
      sendMagicLink('user@example.com', '   ')
    ).rejects.toThrow();
  });

  it('throws synchronously or rejects for a link that is not a valid URL', async () => {
    await expect(
      sendMagicLink('user@example.com', 'not-a-url')
    ).rejects.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-NEWSAPI-ALERT — sendAlert() positive path
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-NEWSAPI-ALERT — sendAlert resolves with a DeliveryReceipt on successful dispatch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeOkVendorResponse('alert-msg-001')));
  });

  it('resolves to a defined value (does not reject) when the vendor accepts', async () => {
    const receipt = await sendAlert(
      'ops@example.com',
      'NewsAPI quota 80% reached',
      'The ingestion scheduler has crossed the 80% threshold for today.'
    );
    expect(receipt).toBeDefined();
  });

  it('resolves with a messageId string on the receipt', async () => {
    const receipt: DeliveryReceipt = await sendAlert(
      'ops@example.com',
      'NewsAPI quota 80% reached',
      'Threshold crossing body text.'
    );
    expect(receipt.messageId).toBe('alert-msg-001');
  });

  it('resolves with an acceptedAt Date instance on the receipt', async () => {
    const receipt: DeliveryReceipt = await sendAlert(
      'ops@example.com',
      'Subject',
      'Body'
    );
    expect(receipt.acceptedAt).toBeInstanceOf(Date);
  });

  it('resolves with the recipient address echoed on the receipt', async () => {
    const to = 'ops@example.com';
    const receipt: DeliveryReceipt = await sendAlert(to, 'Subject', 'Body');
    expect(receipt.to).toBe(to);
  });

  it('makes exactly one outbound HTTP call per sendAlert invocation', async () => {
    await sendAlert('ops@example.com', 'Subject', 'Body');
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it('includes the subject in the outbound request body', async () => {
    const subject = 'NewsAPI quota at 80%';
    await sendAlert('ops@example.com', subject, 'Body text here.');

    const callArgs = vi.mocked(fetch).mock.calls[0]!;
    const requestBody = callArgs[1]?.body as string | undefined;
    expect(requestBody).toContain(subject);
  });

  it('includes the body in the outbound request body', async () => {
    const body = 'Threshold crossing at 80 requests today.';
    await sendAlert('ops@example.com', 'Subject', body);

    const callArgs = vi.mocked(fetch).mock.calls[0]!;
    const requestBody = callArgs[1]?.body as string | undefined;
    expect(requestBody).toContain(body);
  });

  it('addresses the outbound request to the recipient email', async () => {
    const to = 'alerts@example.com';
    await sendAlert(to, 'Subject', 'Body');

    const callArgs = vi.mocked(fetch).mock.calls[0]!;
    const requestBody = callArgs[1]?.body as string | undefined;
    expect(requestBody).toContain(to);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-NEWSAPI-ALERT — sendAlert() error paths
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-NEWSAPI-ALERT — sendAlert throws EmailVendorRateLimited on vendor 429', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(make429Response()));
  });

  it('rejects with EmailVendorRateLimited when the vendor returns 429', async () => {
    await expect(
      sendAlert('ops@example.com', 'Alert subject', 'Alert body')
    ).rejects.toBeInstanceOf(EmailVendorRateLimited);
  });
});

describe('AC-NEWSAPI-ALERT — sendAlert throws EmailDeliveryFailed on vendor 5xx', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(make500Response()));
  });

  it('rejects with EmailDeliveryFailed on 500', async () => {
    await expect(
      sendAlert('ops@example.com', 'Alert subject', 'Alert body')
    ).rejects.toBeInstanceOf(EmailDeliveryFailed);
  });

  it('the thrown EmailDeliveryFailed error has a non-empty message', async () => {
    let thrown: unknown;
    try {
      await sendAlert('ops@example.com', 'Alert subject', 'Alert body');
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(EmailDeliveryFailed);
    expect((thrown as EmailDeliveryFailed).message.length).toBeGreaterThan(0);
  });
});

describe('AC-NEWSAPI-ALERT — sendAlert throws EmailDeliveryFailed on network error', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Network request failed'))
    );
  });

  it('rejects with EmailDeliveryFailed when fetch() rejects', async () => {
    await expect(
      sendAlert('ops@example.com', 'Alert subject', 'Alert body')
    ).rejects.toBeInstanceOf(EmailDeliveryFailed);
  });

  it('wraps the TypeError — does not let it escape the module boundary', async () => {
    let thrown: unknown;
    try {
      await sendAlert('ops@example.com', 'Alert', 'Body');
    } catch (err) {
      thrown = err;
    }
    expect(thrown).not.toBeInstanceOf(TypeError);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC-NEWSAPI-ALERT — sendAlert() input validation
// ─────────────────────────────────────────────────────────────────────────────

describe('AC-NEWSAPI-ALERT — sendAlert validates inputs before attempting delivery', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeOkVendorResponse()));
  });

  it('throws or rejects when "to" is an empty string', async () => {
    await expect(
      sendAlert('', 'Subject', 'Body')
    ).rejects.toThrow();
  });

  it('throws or rejects when "to" is whitespace-only', async () => {
    await expect(
      sendAlert('   ', 'Subject', 'Body')
    ).rejects.toThrow();
  });

  it('throws or rejects when subject is an empty string', async () => {
    await expect(
      sendAlert('ops@example.com', '', 'Body')
    ).rejects.toThrow();
  });

  it('throws or rejects when subject is whitespace-only', async () => {
    await expect(
      sendAlert('ops@example.com', '   ', 'Body')
    ).rejects.toThrow();
  });

  it('throws or rejects when body is an empty string', async () => {
    await expect(
      sendAlert('ops@example.com', 'Subject', '')
    ).rejects.toThrow();
  });

  it('throws or rejects when body is whitespace-only', async () => {
    await expect(
      sendAlert('ops@example.com', 'Subject', '   ')
    ).rejects.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Error class shape — both errors must be Error subclasses
// ─────────────────────────────────────────────────────────────────────────────

describe('EmailDeliveryFailed is an Error subclass', () => {
  it('EmailDeliveryFailed inherits from Error', () => {
    const err = new EmailDeliveryFailed('delivery failed');
    expect(err).toBeInstanceOf(Error);
  });

  it('EmailDeliveryFailed.name is "EmailDeliveryFailed"', () => {
    const err = new EmailDeliveryFailed('delivery failed');
    expect(err.name).toBe('EmailDeliveryFailed');
  });
});

describe('EmailVendorRateLimited is an Error subclass', () => {
  it('EmailVendorRateLimited inherits from Error', () => {
    const err = new EmailVendorRateLimited('rate limited');
    expect(err).toBeInstanceOf(Error);
  });

  it('EmailVendorRateLimited.name is "EmailVendorRateLimited"', () => {
    const err = new EmailVendorRateLimited('rate limited');
    expect(err.name).toBe('EmailVendorRateLimited');
  });

  it('EmailVendorRateLimited is also an instance of EmailDeliveryFailed', () => {
    // Rate-limit is a specialised delivery failure — consumers can catch the base class
    const err = new EmailVendorRateLimited('rate limited');
    expect(err).toBeInstanceOf(EmailDeliveryFailed);
  });
});
