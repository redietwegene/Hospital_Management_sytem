import { CookieOptions, Request, Response } from "express";
import { env } from "../../config/env.js";
import { unauthorized } from "../../utils/errors.js";
import { noContent, ok } from "../../utils/response.js";
import { authService } from "./auth.service.js";
import { SessionMeta, SessionResult } from "./auth.types.js";
import { ChangePasswordInput, LoginInput, SelectLocationInput } from "./auth.validation.js";

// The refresh token lives only in an httpOnly cookie scoped to the auth routes,
// so page scripts can never read it.
export const REFRESH_COOKIE = "hms_refresh";

const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: "strict",
  path: "/api/v1/auth",
});

const sessionMeta = (req: Request): SessionMeta => ({ ip: req.ip, userAgent: req.header("user-agent") });

const sendSession = (res: Response, session: SessionResult) => {
  res.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...cookieOptions(),
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
  const { refreshToken: _refreshToken, ...body } = session;
  ok(res, body);
};

const readRefreshCookie = (req: Request): string | undefined => req.cookies?.[REFRESH_COOKIE];

export const authController = {
  login: async (req: Request, res: Response) => {
    const { username, password } = req.body as LoginInput;
    sendSession(res, await authService.login(username, password, sessionMeta(req)));
  },

  refresh: async (req: Request, res: Response) => {
    const token = readRefreshCookie(req);
    if (!token) throw unauthorized("SESSION_INVALID", "Your session is no longer valid. Please sign in again.");
    try {
      sendSession(res, await authService.refresh(token, sessionMeta(req)));
    } catch (err) {
      res.clearCookie(REFRESH_COOKIE, cookieOptions());
      throw err;
    }
  },

  logout: async (req: Request, res: Response) => {
    await authService.logout(readRefreshCookie(req));
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    noContent(res);
  },

  me: async (req: Request, res: Response) => {
    ok(res, req.user);
  },

  changePassword: async (req: Request, res: Response) => {
    const { currentPassword, newPassword } = req.body as ChangePasswordInput;
    sendSession(
      res,
      await authService.changePassword(req.user!.id, currentPassword, newPassword, sessionMeta(req), req.location?.id ?? null),
    );
  },

  selectLocation: async (req: Request, res: Response) => {
    const { locationId } = req.body as SelectLocationInput;
    ok(res, await authService.selectLocation(readRefreshCookie(req), req.user!.id, locationId));
  },
};
