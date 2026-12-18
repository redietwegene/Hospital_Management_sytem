import { prisma } from "../../config/database.js";
import { conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { billingService } from "../billing/billing.service.js";
import { isTreatedFirst } from "../billing/payment-hold.js";
import { registrationRepository } from "../registration/registration.repository.js";
import { registrationService } from "../registration/registration.service.js";
import { SessionLocation } from "../settings/settings.types.js";
import { triageRepository } from "./triage.repository.js";
import { bmi, hasAnyVital } from "./triage.types.js";
import { RecordTriageInput } from "./triage.validation.js";

const withBmi = <T extends { weightKg: number | null; heightCm: number | null } | null>(vitals: T) =>
  vitals ? { ...vitals, bmi: bmi(vitals.weightKg, vitals.heightCm) } : null;

export const triageService = {
  // Saves vital signs and the triage category in one step. The category re-orders the patient in
  // every queue they are waiting in. With `queueEntryId` the triage queue step is finished and the
  // patient can be sent on (`next`) — all in the same transaction.
  record: async (actor: AuthUser, location: SessionLocation, visitId: string, input: RecordTriageInput) => {
    const visit = await registrationRepository.findVisit(visitId);
    if (!visit) throw notFound("Visit");
    if (visit.status !== "active") throw conflict("VISIT_CLOSED", "This visit is already closed");

    const result = await prisma.$transaction(async (tx) => {
      const vitals = hasAnyVital(input.vitals)
        ? await triageRepository.createVitals(
            { ...input.vitals, visitId, patientId: visit.patientId, locationId: location.id, recordedBy: actor.id },
            tx,
          )
        : null;

      const assessment = await triageRepository.createAssessment(
        {
          visitId,
          patientId: visit.patientId,
          locationId: location.id,
          vitalSignsId: vitals?.id ?? null,
          category: input.category,
          chiefComplaint: input.chiefComplaint ?? null,
          notes: input.notes ?? null,
          assessedBy: actor.id,
        },
        tx,
      );

      await registrationRepository.updateVisit(visitId, { triageCategory: input.category }, tx);
      await registrationRepository.setOpenEntriesPriority(visitId, input.category, tx);

      // Needs care now: steps and tests already waiting for payment are let through.
      if (isTreatedFirst(input.category) && (await billingService.releaseVisitHolds(visitId, tx))) {
        await auditService.record(
          {
            action: "visit.payment_hold.released",
            entityType: "visit",
            entityId: visitId,
            patientId: visit.patientId,
            metadata: { reason: "triage_category", category: input.category },
          },
          tx,
        );
      }

      const queue = input.queueEntryId
        ? await registrationService.complete(
            actor,
            location,
            input.queueEntryId,
            { next: input.next, endVisit: input.endVisit },
            tx,
          )
        : null;

      await auditService.record(
        {
          action: "triage.recorded",
          entityType: "visit",
          entityId: visitId,
          patientId: visit.patientId,
          metadata: { category: input.category },
        },
        tx,
      );
      return { assessment, queue };
    });

    return { ...result, assessment: { ...result.assessment, vitalSigns: withBmi(result.assessment.vitalSigns) } };
  },

  listForVisit: async (visitId: string) => {
    const assessments = await triageRepository.listForVisit(visitId);
    return assessments.map((a) => ({ ...a, vitalSigns: withBmi(a.vitalSigns) }));
  },
};
