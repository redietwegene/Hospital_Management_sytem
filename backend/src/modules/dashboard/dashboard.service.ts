import { prisma } from "../../config/database.js";
import { startOfTodayIn } from "../../utils/time-zone.js";
import { AuthUser, SessionLocation } from "../auth/auth.types.js";
import { canSeeMoney } from "../billing/billing.access.js";

const DAY = 24 * 60 * 60 * 1000;

// Each figure is only worked out for users allowed to see it; the others get null and the
// dashboard leaves that card out. Revenue follows the money rule: billing privileges only.
export const dashboardService = {
  getStats: async (actor: AuthUser, location: SessionLocation) => {
    const { id: facilityId, timeZone, currency } = location.facility;
    const has = (key: AuthUser["permissions"][number]) => actor.permissions.includes(key);
    const today = startOfTodayIn(timeZone);
    const tomorrow = new Date(today.getTime() + DAY);

    const [activeVisits, appointmentsToday, totalBeds, occupiedBeds, revenue] = await Promise.all([
      has("encounters.read") || has("registration.check_in") ? prisma.visit.count({ where: { facilityId, status: "active" } }) : null,
      has("appointments.read")
        ? prisma.appointment.count({ where: { facilityId, startTime: { gte: today, lt: tomorrow }, status: { not: "cancelled" } } })
        : null,
      has("inpatient.read") ? prisma.bed.count({ where: { isActive: true, ward: { facilityId, isActive: true } } }) : null,
      has("inpatient.read")
        ? prisma.bed.count({ where: { isActive: true, status: "occupied", ward: { facilityId, isActive: true } } })
        : null,
      canSeeMoney(actor)
        ? prisma.payment.aggregate({ where: { visit: { facilityId }, receivedAt: { gte: today, lt: tomorrow } }, _sum: { amountMinor: true } })
        : null,
    ]);

    return {
      activeVisits,
      appointmentsToday,
      totalBeds,
      occupiedBeds,
      revenueToday: revenue ? { amountMinor: revenue._sum?.amountMinor ?? 0, currency } : null,
    };
  },
};
