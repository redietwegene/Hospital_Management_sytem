import { describe, expect, it } from "vitest";
import { doseSchedule } from "../../src/modules/pharmacy/pharmacy.service.js";
import { startOfTodayIn } from "../../src/utils/time-zone.js";

describe("dose schedule", () => {
  const from = new Date("2026-03-10T09:20:00Z");

  it("starts at the next full hour and spaces doses evenly", () => {
    const doses = doseSchedule("BID", 2, from);
    expect(doses.map((d) => d.toISOString())).toEqual([
      "2026-03-10T10:00:00.000Z",
      "2026-03-10T22:00:00.000Z",
      "2026-03-11T10:00:00.000Z",
      "2026-03-11T22:00:00.000Z",
    ]);
  });

  it("never schedules a dose in the past", () => {
    for (const d of doseSchedule("Q8H", 3, from)) expect(d.getTime()).toBeGreaterThan(from.getTime());
  });

  it("accepts any letter case", () => {
    expect(doseSchedule("tid", 1, from)).toHaveLength(3);
  });

  it("schedules nothing for as-needed or unknown frequencies", () => {
    expect(doseSchedule("PRN", 5, from)).toEqual([]);
    expect(doseSchedule("as directed", 5, from)).toEqual([]);
  });
});

describe("start of today in a time zone", () => {
  it("uses the facility's midnight, not the server's", () => {
    // 22:30 UTC on 9 March is already 10 March in Addis Ababa (UTC+3).
    const now = new Date("2026-03-09T22:30:00Z");
    expect(startOfTodayIn("Africa/Addis_Ababa", now).toISOString()).toBe("2026-03-09T21:00:00.000Z");
    expect(startOfTodayIn("UTC", now).toISOString()).toBe("2026-03-09T00:00:00.000Z");
    expect(startOfTodayIn("America/New_York", now).toISOString()).toBe("2026-03-09T04:00:00.000Z");
  });
});
