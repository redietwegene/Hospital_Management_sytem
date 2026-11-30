// Pure helpers for deciding where a patient goes next (no database access, easy to test).

import { LocationService } from "../../generated/prisma/enums.js";

export interface RoutingLocation {
  id: string;
  parentId: string | null;
  name: string;
  services: LocationService[];
  specialtyId: string | null;
}

export interface RouteRule {
  toLocationId: string;
  service: LocationService;
  minAgeYears: number | null;
  maxAgeYears: number | null;
  sortOrder: number;
}

export interface Suggestion {
  locationId: string;
  locationName: string;
  service: LocationService;
  waiting: number;
  reason: "specialty" | "route";
}

export const destinationKey = (locationId: string, service: string) => `${locationId}|${service}`;

// Parent, grandparent… of a location (nearest first).
export const ancestorIds = (byId: Map<string, { parentId: string | null }>, id: string) => {
  const result: string[] = [];
  const seen = new Set([id]);
  let parent = byId.get(id)?.parentId ?? null;
  while (parent && !seen.has(parent)) {
    result.push(parent);
    seen.add(parent);
    parent = byId.get(parent)?.parentId ?? null;
  }
  return result;
};

export const descendantIds = (locations: { id: string; parentId: string | null }[], id: string) => {
  const children = new Map<string, string[]>();
  for (const l of locations) {
    if (l.parentId) children.set(l.parentId, [...(children.get(l.parentId) ?? []), l.id]);
  }
  const result: string[] = [];
  const stack = [...(children.get(id) ?? [])];
  while (stack.length > 0) {
    const next = stack.pop()!;
    if (result.includes(next)) continue;
    result.push(next);
    stack.push(...(children.get(next) ?? []));
  }
  return result;
};

const matchesAge = (rule: { minAgeYears: number | null; maxAgeYears: number | null }, age: number | null) => {
  if (rule.minAgeYears == null && rule.maxAgeYears == null) return true;
  if (age == null) return false;
  return (rule.minAgeYears == null || age >= rule.minAgeYears) && (rule.maxAgeYears == null || age < rule.maxAgeYears);
};

// Suggestions, best first:
//  • with a specialty: places marked with that specialty, plus places where a clinician of that
//    specialty is working now;
//  • otherwise: the location's routes that match the patient's age.
// Within either group the least busy place comes first (then the configured order).
export const rankSuggestions = (input: {
  locations: RoutingLocation[];
  routes: RouteRule[];
  age: number | null;
  specialtyId: string | null;
  // Locations where an on-duty clinician has the requested specialty.
  specialistLocationIds: Set<string>;
  waiting: Map<string, number>;
  excludeLocationId: string;
}): Suggestion[] => {
  const byId = new Map(input.locations.map((l) => [l.id, l]));
  const candidates: (Suggestion & { order: number })[] = [];

  if (input.specialtyId) {
    input.locations.forEach((l, index) => {
      if (l.id === input.excludeLocationId) return;
      if (l.specialtyId !== input.specialtyId && !input.specialistLocationIds.has(l.id)) return;
      for (const service of l.services) {
        candidates.push({
          locationId: l.id,
          locationName: l.name,
          service,
          waiting: input.waiting.get(destinationKey(l.id, service)) ?? 0,
          reason: "specialty",
          order: index,
        });
      }
    });
  } else {
    for (const route of input.routes) {
      const target = byId.get(route.toLocationId);
      if (!target || !target.services.includes(route.service) || !matchesAge(route, input.age)) continue;
      candidates.push({
        locationId: target.id,
        locationName: target.name,
        service: route.service,
        waiting: input.waiting.get(destinationKey(target.id, route.service)) ?? 0,
        reason: "route",
        order: route.sortOrder,
      });
    }
  }

  const unique = new Map<string, (typeof candidates)[number]>();
  for (const c of candidates) {
    const key = destinationKey(c.locationId, c.service);
    if (!unique.has(key)) unique.set(key, c);
  }
  return [...unique.values()]
    .sort((a, b) => a.waiting - b.waiting || a.order - b.order)
    .map(({ order: _order, ...s }) => s);
};

// Whether a clinician may see patients at `locationId`: allowed everywhere, assigned to that place
// or a group containing it, or (for a shared group queue) assigned to a room inside it.
export const canWorkAt = (
  user: { allLocations: boolean; locationIds: string[] },
  locationId: string,
  ancestors: string[],
  descendants: string[],
) => {
  if (user.allLocations) return true;
  const allowed = new Set(user.locationIds);
  return allowed.has(locationId) || ancestors.some((id) => allowed.has(id)) || descendants.some((id) => allowed.has(id));
};
