import { Prisma } from "../../generated/prisma/client.js";

export const locationSelect = {
  id: true,
  facilityId: true,
  parentId: true,
  code: true,
  name: true,
  description: true,
  isLoginLocation: true,
  services: true,
  specialtyId: true,
  specialty: { select: { id: true, name: true } },
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LocationSelect;

export type LocationRow = Prisma.LocationGetPayload<{ select: typeof locationSelect }>;

// The location a user is signed in at, as carried on the request and returned to the client.
export const sessionLocationSelect = {
  id: true,
  code: true,
  name: true,
  services: true,
  facility: { select: { id: true, code: true, name: true, timeZone: true, locale: true, currency: true, calendar: true } },
} satisfies Prisma.LocationSelect;

export type SessionLocation = Prisma.LocationGetPayload<{ select: typeof sessionLocationSelect }>;
