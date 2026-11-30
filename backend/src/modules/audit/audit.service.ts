import { DbClient, prisma } from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import { buildPageMeta, toSkipTake } from "../../utils/pagination.js";
import { getContext } from "../../utils/request-context.js";
import { auditRepository } from "./audit.repository.js";
import { AuditEntry } from "./audit.types.js";
import { ListAuditLogsQuery } from "./audit.validation.js";

// Round-trips through JSON so Dates, undefined fields etc. are stored consistently.
const toJson = (value: unknown) =>
  value === undefined || value === null ? undefined : (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue);

export const auditService = {
  // Pass the transaction client when the change being audited runs in a transaction,
  // so the audit entry is committed or rolled back together with it.
  record: (entry: AuditEntry, db: DbClient = prisma) => {
    const context = getContext();
    return auditRepository.create(
      {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? undefined,
        patientId: entry.patientId ?? undefined,
        locationId: entry.locationId === undefined ? context?.locationId : entry.locationId,
        actorId: entry.actorId === undefined ? context?.userId : entry.actorId,
        before: toJson(entry.before),
        after: toJson(entry.after),
        metadata: toJson(entry.metadata),
        requestId: context?.requestId,
        ip: context?.ip,
        userAgent: context?.userAgent,
      },
      db,
    );
  },

  list: async (query: ListAuditLogsQuery) => {
    const { skip, take } = toSkipTake(query);
    const [items, total] = await auditRepository.list(query, skip, take);
    const actorIds = [...new Set(items.flatMap((item) => (item.actorId ? [item.actorId] : [])))];
    const actors = new Map((await auditRepository.findActors(actorIds)).map((actor) => [actor.id, actor]));
    return {
      items: items.map((item) => ({ ...item, actor: item.actorId ? (actors.get(item.actorId) ?? null) : null })),
      meta: buildPageMeta(query, total),
    };
  },
};
