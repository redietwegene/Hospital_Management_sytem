import { NextFunction, Request, Response } from "express";
import { authService } from "../modules/auth/auth.service.js";
import { verifyAccessToken } from "../modules/auth/tokens.js";
import { forbidden, unauthorized } from "../utils/errors.js";
import { setContextUser } from "../utils/request-context.js";

const resolveUser = async (req: Request) => {
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) throw unauthorized();

  const payload = verifyAccessToken(header.slice("Bearer ".length));
  // Loaded on every request so deactivation, role and password changes apply immediately.
  const user = await authService.getAuthUser(payload.sub, payload.iat);
  if (!user) throw unauthorized("SESSION_INVALID", "Your session is no longer valid");

  req.user = user;
  req.location = (await authService.getSessionLocation(payload.loc)) ?? undefined;
  setContextUser(user.id, req.location?.id);
  return user;
};

// Requires a valid access token. Users who must change their password can only
// reach routes that use `authenticateAllowPasswordChange`.
export const authenticate = async (req: Request, _res: Response, next: NextFunction) => {
  const user = await resolveUser(req);
  if (user.mustChangePassword) {
    throw forbidden("PASSWORD_CHANGE_REQUIRED", "You must change your password before continuing");
  }
  next();
};

export const authenticateAllowPasswordChange = async (req: Request, _res: Response, next: NextFunction) => {
  await resolveUser(req);
  next();
};

// For routes whose work belongs to a place (queues, worklists, stock): run after `authenticate`.
export const requireLocation = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.location) throw forbidden("LOCATION_REQUIRED", "Choose the location you are working at first");
  next();
};
