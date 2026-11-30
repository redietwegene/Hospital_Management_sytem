import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { generateRefreshToken, hashToken, signAccessToken, verifyAccessToken } from "../../src/modules/auth/tokens.js";
import { AppError } from "../../src/utils/errors.js";

const expectAuthError = (fn: () => unknown, code: string) => {
  try {
    fn();
    expect.unreachable();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe(code);
  }
};

describe("access tokens", () => {
  it("round-trips the user id", () => {
    const claims = verifyAccessToken(signAccessToken("user-1"));
    expect(claims.sub).toBe("user-1");
    expect(claims.iat).toBeGreaterThan(0);
  });

  it("rejects a token signed with another secret", () => {
    const forged = jwt.sign({ type: "access" }, "another-secret-another-secret-12345", { subject: "user-1", issuer: "hms" });
    expectAuthError(() => verifyAccessToken(forged), "TOKEN_INVALID");
  });

  it("rejects an expired token", () => {
    const expired = jwt.sign({ type: "access" }, process.env.JWT_ACCESS_SECRET!, {
      subject: "user-1",
      issuer: "hms",
      expiresIn: -10,
    });
    expectAuthError(() => verifyAccessToken(expired), "TOKEN_EXPIRED");
  });

  it("rejects tokens of another type", () => {
    const other = jwt.sign({ type: "refresh" }, process.env.JWT_ACCESS_SECRET!, { subject: "user-1", issuer: "hms" });
    expectAuthError(() => verifyAccessToken(other), "TOKEN_INVALID");
  });
});

describe("refresh tokens", () => {
  it("are random and hashed deterministically", () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(64);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(a);
  });
});
