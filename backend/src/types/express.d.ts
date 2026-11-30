import type { AuthUser } from "../modules/auth/auth.types.js";
import type { SessionLocation } from "../modules/settings/settings.types.js";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: AuthUser;
      // Where the user is signed in (absent if they haven't chosen one).
      location?: SessionLocation;
    }
  }
}

export {};
