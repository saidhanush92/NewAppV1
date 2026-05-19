import { describe, it, expect } from "vitest";
import {
  AppError,
  InvalidTokenError,
  TokenExpiredError,
  SessionExpiredError,
  ZeroTopicsError,
  CostCapExceeded,
} from "@shared-types/errors";

describe("AppError base class", () => {
  it("constructs with message, code, and optional statusHint", () => {
    // Arrange + Act
    const err = new AppError("test message", "TEST_CODE", 400);

    // Assert
    expect(err.message).toBe("test message");
    expect(err.code).toBe("TEST_CODE");
    expect(err.statusHint).toBe(400);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
  });

  it("sets name to the constructor class name", () => {
    const err = new InvalidTokenError();
    expect(err.name).toBe("InvalidTokenError");
  });

  it("preserves instanceof chain for subclasses", () => {
    const err = new TokenExpiredError();
    expect(err).toBeInstanceOf(AppError);
    expect(err).toBeInstanceOf(TokenExpiredError);
  });
});

describe("Error subclasses — defaults", () => {
  it("InvalidTokenError has statusHint 400", () => {
    expect(new InvalidTokenError().statusHint).toBe(400);
  });

  it("SessionExpiredError has statusHint 401", () => {
    expect(new SessionExpiredError().statusHint).toBe(401);
  });

  it("ZeroTopicsError has statusHint 400 and code ZERO_TOPICS", () => {
    const err = new ZeroTopicsError();
    expect(err.code).toBe("ZERO_TOPICS");
    expect(err.statusHint).toBe(400);
  });

  it("CostCapExceeded has code COST_CAP_EXCEEDED", () => {
    expect(new CostCapExceeded().code).toBe("COST_CAP_EXCEEDED");
  });
});
