import { describe, expect, it } from "vitest";
import { expandLoginLocations, isSelfOrDescendant, type TreeLocation } from "../../src/modules/settings/location-tree.js";

// OPD (group)
//  ├─ OPD Adult (login)
//  └─ OPD Pediatrics (login)
// Triage (group, inactive)
//  └─ Triage Child (login)
// Lab (login)
const loc = (id: string, parentId: string | null, isLoginLocation: boolean, isActive = true): TreeLocation => ({
  id,
  parentId,
  isLoginLocation,
  isActive,
});
const tree = [
  loc("opd", null, false),
  loc("opd-adult", "opd", true),
  loc("opd-peds", "opd", true),
  loc("triage", null, false, false),
  loc("triage-child", "triage", true),
  loc("lab", null, true),
];
const ids = (list: TreeLocation[]) => list.map((l) => l.id).sort();

describe("expandLoginLocations", () => {
  it("expands a group into the login locations below it", () => {
    expect(ids(expandLoginLocations(tree, ["opd"]))).toEqual(["opd-adult", "opd-peds"]);
  });

  it("keeps a directly assigned login location", () => {
    expect(ids(expandLoginLocations(tree, ["lab", "opd-adult"]))).toEqual(["lab", "opd-adult"]);
  });

  it("drops locations under an inactive parent", () => {
    expect(ids(expandLoginLocations(tree, ["triage-child"]))).toEqual([]);
  });

  it("gives every active login location when allLocations is set", () => {
    expect(ids(expandLoginLocations(tree, [], true))).toEqual(["lab", "opd-adult", "opd-peds"]);
  });

  it("ignores unknown ids", () => {
    expect(expandLoginLocations(tree, ["missing"])).toEqual([]);
  });
});

describe("isSelfOrDescendant", () => {
  it("detects moving a location inside itself", () => {
    expect(isSelfOrDescendant(tree, "opd", "opd")).toBe(true);
    expect(isSelfOrDescendant(tree, "opd", "opd-adult")).toBe(true);
    expect(isSelfOrDescendant(tree, "opd-adult", "opd")).toBe(false);
    expect(isSelfOrDescendant(tree, "opd", "lab")).toBe(false);
  });
});
