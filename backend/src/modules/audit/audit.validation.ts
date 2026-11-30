import { z } from "zod";
import { paginationQuerySchema } from "../../utils/pagination.js";

export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  actorId: z.uuid().optional(),
  patientId: z.uuid().optional(),
  action: z.string().trim().min(1).optional(),
  entityType: z.string().trim().min(1).optional(),
  entityId: z.string().trim().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
