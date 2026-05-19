/**
 * email-delivery — transactional email adapter
 *
 * Public API:
 *   sendMagicLink(to, link): Promise<DeliveryReceipt>
 *   sendAlert(to, subject, body): Promise<DeliveryReceipt>
 *
 * Transport: HTTP POST to the configured email vendor (Resend-compatible API).
 * Environment variables consumed:
 *   RESEND_API_KEY  — vendor API key
 *   EMAIL_FROM      — sender address (optional, falls back to a safe default)
 *   EMAIL_API_URL   — vendor base URL (optional, defaults to Resend)
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DeliveryReceipt {
  messageId: string;
  acceptedAt: Date;
  to: string;
}

// ── Error classes ─────────────────────────────────────────────────────────────

export class EmailDeliveryFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailDeliveryFailed';
    // Maintain proper prototype chain for instanceof checks in transpiled environments
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class EmailVendorRateLimited extends EmailDeliveryFailed {
  constructor(message: string) {
    super(message);
    this.name = 'EmailVendorRateLimited';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ── Constants ─────────────────────────────────────────────────────────────────

const DEFAULT_API_URL = 'https://api.resend.com/emails';
const DEFAULT_FROM = 'noreply@newsapp.example';

// ── Internal helpers ──────────────────────────────────────────────────────────

function getApiUrl(): string {
  return process.env['EMAIL_API_URL'] ?? DEFAULT_API_URL;
}

function getFromAddress(): string {
  return process.env['EMAIL_FROM'] ?? DEFAULT_FROM;
}

function getApiKey(): string {
  const key = process.env['RESEND_API_KEY'];
  if (key && key.trim().length > 0) {
    return key;
  }
  if (process.env['NODE_ENV'] === 'production') {
    throw new EmailDeliveryFailed(
      'RESEND_API_KEY is required in production — email delivery would silently fail with empty Bearer token'
    );
  }
  return '';
}

function assertNonBlank(value: string, fieldName: string): void {
  if (value.trim().length === 0) {
    throw new EmailDeliveryFailed(`${fieldName} must not be blank`);
  }
}

function assertValidUrl(value: string, fieldName: string): void {
  try {
    new URL(value);
  } catch {
    throw new EmailDeliveryFailed(`${fieldName} is not a valid URL: "${value}"`);
  }
}

interface VendorSuccessBody {
  id: string;
  status?: string;
}

async function postToVendor(payload: Record<string, unknown>): Promise<DeliveryReceipt> {
  const to = payload['to'] as string;

  let response: Response;
  try {
    response = await fetch(getApiUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getApiKey()}`,
      },
      body: JSON.stringify(payload),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Network error';
    throw new EmailDeliveryFailed(`Email delivery network error: ${message}`);
  }

  if (response.status === 429) {
    throw new EmailVendorRateLimited(
      `Email vendor rate limited (429): retry after ${response.headers.get('Retry-After') ?? 'unknown'}s`
    );
  }

  if (!response.ok) {
    throw new EmailDeliveryFailed(
      `Email vendor returned HTTP ${response.status}`
    );
  }

  const body = (await response.json()) as VendorSuccessBody;

  return {
    messageId: body.id,
    acceptedAt: new Date(),
    to,
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Send a magic-link authentication email to the given recipient.
 *
 * @param to   - Recipient email address (must be non-blank)
 * @param link - Magic link URL (must be a valid absolute URL)
 * @returns    DeliveryReceipt with messageId, acceptedAt, and to
 * @throws     EmailVendorRateLimited on HTTP 429
 * @throws     EmailDeliveryFailed on any other non-2xx or network failure
 */
export async function sendMagicLink(to: string, link: string): Promise<DeliveryReceipt> {
  assertNonBlank(to, 'to');
  assertNonBlank(link, 'link');
  assertValidUrl(link, 'link');

  return postToVendor({
    from: getFromAddress(),
    to,
    subject: 'Your sign-in link',
    html: `<p>Click the link below to sign in:</p><p><a href="${link}">${link}</a></p>`,
    text: `Sign-in link: ${link}`,
  });
}

/**
 * Send an operator alert email.
 *
 * @param to      - Recipient email address (must be non-blank)
 * @param subject - Email subject line (must be non-blank)
 * @param body    - Plain-text body content (must be non-blank)
 * @returns       DeliveryReceipt with messageId, acceptedAt, and to
 * @throws        EmailVendorRateLimited on HTTP 429
 * @throws        EmailDeliveryFailed on any other non-2xx or network failure
 */
export async function sendAlert(
  to: string,
  subject: string,
  body: string
): Promise<DeliveryReceipt> {
  assertNonBlank(to, 'to');
  assertNonBlank(subject, 'subject');
  assertNonBlank(body, 'body');

  return postToVendor({
    from: getFromAddress(),
    to,
    subject,
    text: body,
    html: `<p>${body}</p>`,
  });
}
