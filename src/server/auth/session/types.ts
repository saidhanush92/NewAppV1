/**
 * Session module types — auth-session
 */

export interface SessionUser {
  id: string;
  email: string;
}

export interface Session {
  sessionId: string;
  user: SessionUser;
  expiresAt: Date;
}

export interface SessionCookie {
  value: string;
  httpOnly: true;
  secure: true;
  sameSite: "lax";
  maxAge: number;
}
