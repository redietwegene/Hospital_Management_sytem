import { NextFunction, Request, Response } from "express";
import { PermissionKey } from "../config/permissions.js";
import { forbidden, unauthorized } from "../utils/errors.js";

// Must run after `authenticate`. The user needs every listed permission.
export const requirePermission =
  (...keys: PermissionKey[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized();
    const missing = keys.filter((key) => !req.user!.permissions.includes(key));
    if (missing.length > 0) throw forbidden();
    next();
  };

// Must run after `authenticate`. The user needs at least one of the listed permissions.
export const requireAnyPermission =
  (...keys: PermissionKey[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized();
    if (!keys.some((key) => req.user!.permissions.includes(key))) throw forbidden();
    next();
  };
