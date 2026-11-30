import { prisma } from "../../config/database.js";
import { badRequest } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { SessionLocation } from "../auth/auth.types.js";
import { hrRepository } from "./hr.repository.js";
import { AssignShiftInput, GeneratePayrollInput } from "./hr.validation.js";

export const hrService = {
  getShifts: (location: SessionLocation) => hrRepository.findShifts(location.facility.id),

  assignShift: (location: SessionLocation, input: AssignShiftInput) =>
    prisma.$transaction(async (tx) => {
      if (!(await hrRepository.findActiveUser(input.userId, tx))) throw badRequest("INVALID_USER", "Staff member not found or inactive");
      if (input.wardId) {
        const ward = await hrRepository.findWard(input.wardId, tx);
        if (ward?.facilityId !== location.facility.id) throw badRequest("INVALID_WARD", "Ward not found in this facility");
      }

      const shift = await hrRepository.assignShift(
        {
          userId: input.userId,
          facilityId: location.facility.id,
          wardId: input.wardId,
          shiftType: input.shiftType,
          startTime: input.startTime,
          endTime: input.endTime,
        },
        tx,
      );
      await auditService.record({ action: "hr.shift.assigned", entityType: "shift_roster", entityId: shift.id, after: shift }, tx);
      return shift;
    }),

  // Payroll records are not tied to a facility: staff are paid by the hospital as a whole.
  getPayrollRecords: () => hrRepository.findPayrollRecords(),

  generatePayroll: (input: GeneratePayrollInput) =>
    prisma.$transaction(async (tx) => {
      if (!(await hrRepository.findActiveUser(input.userId, tx))) throw badRequest("INVALID_USER", "Staff member not found or inactive");

      const record = await hrRepository.createPayrollRecord(
        {
          userId: input.userId,
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
          baseSalaryMinor: input.baseSalaryMinor,
          shiftBonusMinor: input.shiftBonusMinor,
          totalAmountMinor: input.baseSalaryMinor + input.shiftBonusMinor,
          status: "draft",
        },
        tx,
      );
      // Amounts are deliberately left out of the audit entry: the audit log is readable by auditors
      // who are not allowed to see salaries.
      await auditService.record({ action: "hr.payroll.generated", entityType: "payroll_record", entityId: record.id }, tx);
      return record;
    }),
};
