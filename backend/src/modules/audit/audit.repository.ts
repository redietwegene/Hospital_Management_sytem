import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { ListAuditLogsQuery } from "./audit.validation.js";

const buildWhere = (query: ListAuditLogsQuery): Prisma.AuditLogWhereInput => ({
  actorId: query.actorId,
  patientId: query.patientId,
  entityType: query.entityType,
  entityId: query.entityId,
  action: query.action ? { startsWith: query.action } : undefined,
  occurredAt: query.from || query.to ? { gte: query.from, lte: query.to } : undefined,
});

export const auditRepository = {
  create: (data: Prisma.AuditLogUncheckedCreateInput, db: DbClient = prisma) => db.auditLog.create({ data }),

  // audit_logs has no foreign key to users (entries must survive anything), so names are looked up separately.
  findActors: (ids: string[]) =>
    prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, username: true, givenName: true, familyName: true },
    }),

  list: (query: ListAuditLogsQuery, skip: number, take: number) => {
    const where = buildWhere(query);
    return prisma.$transaction([
      prisma.auditLog.findMany({ where, orderBy: { occurredAt: "desc" }, skip, take }),
      prisma.auditLog.count({ where }),
    ]);
  },
};
