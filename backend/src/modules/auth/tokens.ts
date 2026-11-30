import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";
import { unauthorized } from "../../utils/errors.js";

const ISSUER = "hms";

export interface AccessTokenClaims {
  sub: string;
  // Issued-at, in seconds
  iat: number;
  // Location the user signed in at
  loc: string | null;
}

export const signAccessToken = (userId: string, locationId: string | null = null) =>
  jwt.sign({ type: "access", ...(locationId ? { loc: locationId } : {}) }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    issuer: ISSUER,
    algorithm: "HS256",
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
  });

export const verifyAccessToken = (token: string): AccessTokenClaims => {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: ISSUER, algorithms: ["HS256"] });
    if (typeof payload === "string" || payload.type !== "access" || !payload.sub || !payload.iat) {
      throw unauthorized("TOKEN_INVALID", "Invalid access token");
    }
    return { sub: payload.sub, iat: payload.iat, loc: typeof payload.loc === "string" ? payload.loc : null };
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) throw unauthorized("TOKEN_EXPIRED", "Access token has expired");
    throw unauthorized("TOKEN_INVALID", "Invalid access token");
  }
};

// Refresh tokens are opaque random strings; only their SHA-256 hash is stored.
export const generateRefreshToken = () => randomBytes(48).toString("base64url");

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
