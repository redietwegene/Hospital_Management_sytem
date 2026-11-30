import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";

export const triageRepository = {
  createVitals: (data: Prisma.VitalSignsUncheckedCreateInput, db: DbClient) => db.vitalSigns.create({ data }),

  createAssessment: (data: Prisma.TriageAssessmentUncheckedCreateInput, db: DbClient) =>
    db.triageAssessment.create({ data, include: { vitalSigns: true } }),

  listForVisit: (visitId: string) =>
    prisma.triageAssessment.findMany({
      where: { visitId },
      orderBy: { assessedAt: "desc" },
      include: { vitalSigns: true },
    }),
};
