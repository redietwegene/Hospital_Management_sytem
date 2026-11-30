import { AuthUser } from "../auth/auth.types.js";

// Prices, fees and amounts are shown only to staff with a billing privilege. Everyone else (doctors,
// nurses, lab, radiology…) sees at most whether something is paid, never how much.
export const canSeeMoney = (user: Pick<AuthUser, "permissions">) => user.permissions.some((p) => p.startsWith("billing."));
