import { describe, expect, it } from "vitest";
import { ancestorIds, canWorkAt, descendantIds, rankSuggestions, type RoutingLocation } from "../../src/modules/registration/routing.js";

// OPD (shared queue) → Room 1, Room 2;  Pediatric OPD;  Eye Clinic (ophthalmology)
const loc = (id: string, parentId: string | null, specialtyId: string | null = null): RoutingLocation => ({
  id,
  parentId,
  name: id,
  services: ["consultation"],
  specialtyId,
});
const locations = [loc("opd", null), loc("room1", "opd"), loc("room2", "opd"), loc("peds", null, "PED"), loc("eye", null, "OPH")];
const routes = [
  { toLocationId: "peds", service: "consultation" as const, minAgeYears: null, maxAgeYears: 15, sortOrder: 0 },
  { toLocationId: "room1", service: "consultation" as const, minAgeYears: 15, maxAgeYears: null, sortOrder: 1 },
  { toLocationId: "room2", service: "consultation" as const, minAgeYears: 15, maxAgeYears: null, sortOrder: 2 },
];
const rank = (age: number | null, waiting: Record<string, number>, specialtyId: string | null = null, specialists: string[] = []) =>
  rankSuggestions({
    locations,
    routes,
    age,
    specialtyId,
    specialistLocationIds: new Set(specialists),
    waiting: new Map(Object.entries(waiting).map(([id, n]) => [`${id}|consultation`, n])),
    excludeLocationId: "triage",
  }).map((s) => s.locationId);

describe("rankSuggestions", () => {
  it("sends children to the pediatric OPD", () => {
    expect(rank(8, {})).toEqual(["peds"]);
  });

  it("suggests the least busy room for adults", () => {
    expect(rank(40, { room1: 5, room2: 1 })).toEqual(["room2", "room1"]);
    expect(rank(40, { room1: 2, room2: 2 })).toEqual(["room1", "room2"]); // tie: configured order
  });

  it("uses the specialty instead of age routes when one is needed", () => {
    expect(rank(40, {}, "OPH")).toEqual(["eye"]);
  });

  it("includes rooms where a specialist of that kind is working today", () => {
    expect(rank(40, { eye: 6, room2: 0 }, "OPH", ["room2"])).toEqual(["room2", "eye"]);
  });
});

describe("location tree helpers", () => {
  const byId = new Map(locations.map((l) => [l.id, l]));
  it("finds ancestors and descendants", () => {
    expect(ancestorIds(byId, "room1")).toEqual(["opd"]);
    expect(descendantIds(locations, "opd").sort()).toEqual(["room1", "room2"]);
  });

  it("decides who can work at a place", () => {
    const roomDoctor = { allLocations: false, locationIds: ["room1"] };
    expect(canWorkAt(roomDoctor, "room1", ["opd"], [])).toBe(true);
    expect(canWorkAt(roomDoctor, "opd", [], ["room1", "room2"])).toBe(true); // shared OPD queue
    expect(canWorkAt(roomDoctor, "room2", ["opd"], [])).toBe(false);
    expect(canWorkAt({ allLocations: false, locationIds: ["opd"] }, "room2", ["opd"], [])).toBe(true);
  });
});
