import { DbClient, prisma } from "../../config/database.js";
import { logger } from "../../config/logger.js";
import { Prisma, SmsType } from "../../generated/prisma/client.js";
import { conflict, notFound } from "../../utils/errors.js";
import { auditService } from "../audit/audit.service.js";
import { AuthUser } from "../auth/auth.types.js";
import { GatewayInput, OutboxQuery, TemplatesInput, TestSmsInput } from "./notifications.validation.js";
import { DEFAULT_GATEWAY, DEFAULT_TEMPLATES, GATEWAY_KEY, GatewayConfig, MAX_ATTEMPTS, TEMPLATES_KEY, TemplateType, Templates } from "./notifications.types.js";
import { sendViaGateway, toInternational } from "./sms-gateway.js";

const readSetting = async <T extends object>(key: string, defaults: T, db: DbClient = prisma): Promise<T> => {
  const row = await db.setting.findUnique({ where: { key } });
  return { ...defaults, ...((row?.value as Partial<T> | undefined) ?? {}) };
};
const writeSetting = (key: string, value: object, actorId: string, db: DbClient) =>
  db.setting.upsert({ where: { key }, create: { key, value: value as Prisma.InputJsonValue, updatedBy: actorId }, update: { value: value as Prisma.InputJsonValue, updatedBy: actorId } });

// What the browser may see: secrets replaced by whether they are set.
const publicGateway = (g: GatewayConfig) => ({
  ...g,
  apiKey: undefined,
  hasApiKey: g.apiKey !== "",
  headers: g.headers.map((h) => ({ name: h.name, value: "", hasValue: h.value !== "" })),
});

// "Tue 3 Mar" and "09:30" in the facility's own time zone.
const when = (at: Date, timeZone: string, locale: string) => ({
  date: new Intl.DateTimeFormat(locale, { timeZone, weekday: "short", day: "numeric", month: "short" }).format(at),
  time: new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at),
});

const render = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (m, key: string) => vars[key] ?? m).replace(/\s+/g, " ").trim();

// 08:00 the day before the appointment, in the facility's time zone.
const reminderTime = (startTime: Date, timeZone: string) => {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(startTime);
  const prev = new Date(`${day}T08:00:00Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  // Shift from "08:00 UTC" to 08:00 in the zone.
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(prev);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(prev.getTime() - (shown - prev.getTime()));
};

interface QueueInput {
  type: TemplateType;
  relatedId: string;
  patientId: string | null;
  facilityId: string;
  phone: string | null;
  patientName: string;
  at?: Date;
  sendAfter?: Date;
  actorId?: string;
}

const RETRY_MINUTES = [1, 5, 15, 60];

export const notificationsService = {
  // ─── Settings ───
  getGateway: async () => publicGateway(await readSetting(GATEWAY_KEY, DEFAULT_GATEWAY)),

  saveGateway: (actor: AuthUser, input: GatewayInput) =>
    prisma.$transaction(async (tx) => {
      const current = await readSetting(GATEWAY_KEY, DEFAULT_GATEWAY, tx);
      // Secrets the browser never had: an empty value keeps what is saved.
      const saved = new Map(current.headers.map((h) => [h.name.toLowerCase(), h.value]));
      const next: GatewayConfig = {
        ...input,
        apiKey: input.apiKey === null ? "" : input.apiKey ? input.apiKey : current.apiKey,
        headers: input.headers.map((h) => ({ name: h.name, value: h.value || saved.get(h.name.toLowerCase()) || "" })),
      };
      await writeSetting(GATEWAY_KEY, next, actor.id, tx);
      await auditService.record({ action: "sms.gateway.updated", entityType: "setting", entityId: GATEWAY_KEY, metadata: { mode: next.mode, url: next.url.replace(/\{apiKey\}/g, "***") } }, tx);
      return publicGateway(next);
    }),

  getTemplates: () => readSetting(TEMPLATES_KEY, DEFAULT_TEMPLATES),

  saveTemplates: (actor: AuthUser, input: TemplatesInput) =>
    prisma.$transaction(async (tx) => {
      await writeSetting(TEMPLATES_KEY, input, actor.id, tx);
      await auditService.record({ action: "sms.templates.updated", entityType: "setting", entityId: TEMPLATES_KEY }, tx);
      return input;
    }),

  // ─── Queueing (called by other modules inside their own transaction) ───

  // Puts a message in the outbox if SMS is on and the message type is enabled. A patient who opted
  // out, or no phone number, is recorded as skipped so staff can see why nothing was sent.
  queue: async (db: DbClient, input: QueueInput) => {
    const gateway = await readSetting(GATEWAY_KEY, DEFAULT_GATEWAY, db);
    const templates = await readSetting<Templates>(TEMPLATES_KEY, DEFAULT_TEMPLATES, db);
    const template = templates[input.type];
    if (gateway.mode === "off" || !template?.enabled) return null;
    if (await db.smsMessage.findUnique({ where: { type_relatedId: { type: input.type, relatedId: input.relatedId } } })) return null;

    const facility = await db.facility.findUnique({ where: { id: input.facilityId }, select: { name: true, phone: true, timeZone: true, locale: true } });
    const patient = input.patientId ? await db.patient.findUnique({ where: { id: input.patientId }, select: { smsOptOut: true } }) : null;
    const to = input.phone ? toInternational(input.phone, gateway.countryCode) : null;
    const at = input.at ? when(input.at, facility?.timeZone ?? "UTC", facility?.locale ?? "en") : { date: "", time: "" };
    const message = render(template.text, { patientName: input.patientName, facility: facility?.name ?? "", facilityPhone: facility?.phone ?? "", ...at });
    const skipReason = patient?.smsOptOut ? "Patient asked not to receive SMS" : !to ? "No phone number" : null;

    return db.smsMessage.create({
      data: {
        facilityId: input.facilityId,
        patientId: input.patientId,
        type: input.type,
        relatedId: input.relatedId,
        to: to ?? "",
        message,
        status: skipReason ? "skipped" : "queued",
        skipReason,
        sendAfter: input.sendAfter ?? new Date(),
        createdBy: input.actorId ?? null,
      },
    });
  },

  // Booking confirmation now, and a reminder at 08:00 the day before (unless that has already passed).
  appointmentBooked: async (db: DbClient, appt: { id: string; facilityId: string; patientId: string | null; startTime: Date; phone: string | null; patientName: string }, actorId: string) => {
    const base = { relatedId: appt.id, patientId: appt.patientId, facilityId: appt.facilityId, phone: appt.phone, patientName: appt.patientName, at: appt.startTime, actorId };
    await notificationsService.queue(db, { ...base, type: "appointment_booked" });
    const facility = await db.facility.findUnique({ where: { id: appt.facilityId }, select: { timeZone: true } });
    const remindAt = reminderTime(appt.startTime, facility?.timeZone ?? "UTC");
    if (remindAt > new Date()) await notificationsService.queue(db, { ...base, type: "appointment_reminder", sendAfter: remindAt });
  },

  // The appointment won't happen as booked: its reminder is withdrawn (or put back when re-booked).
  setReminderActive: async (db: DbClient, appointmentId: string, active: boolean, reason: string) => {
    if (active) {
      await db.smsMessage.updateMany({ where: { type: "appointment_reminder", relatedId: appointmentId, status: "skipped", skipReason: { startsWith: "Appointment" }, sendAfter: { gt: new Date() } }, data: { status: "queued", skipReason: null } });
    } else {
      await db.smsMessage.updateMany({ where: { type: "appointment_reminder", relatedId: appointmentId, status: "queued" }, data: { status: "skipped", skipReason: reason } });
    }
  },

  // ─── Sending ───

  // Sends what is due. Each message is claimed first (its next try is pushed 10 minutes ahead), so a
  // second run at the same time can't send it twice; the result is then written back.
  processOutbox: async (limit = 20) => {
    const claimed = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "sms_messages" WHERE "status" = 'queued' AND "send_after" <= now()
        ORDER BY "send_after" LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
      if (rows.length === 0) return [];
      const ids = rows.map((r) => r.id);
      await tx.smsMessage.updateMany({ where: { id: { in: ids } }, data: { attempts: { increment: 1 }, sendAfter: new Date(Date.now() + 10 * 60_000) } });
      return tx.smsMessage.findMany({ where: { id: { in: ids } } });
    });
    if (claimed.length === 0) return { sent: 0, failed: 0, skipped: 0 };

    const gateway = await readSetting(GATEWAY_KEY, DEFAULT_GATEWAY);
    const counts = { sent: 0, failed: 0, skipped: 0 };
    for (const sms of claimed) {
      if (gateway.mode !== "http") {
        const reason = gateway.mode === "test" ? "Test mode: recorded, not sent" : "SMS switched off";
        await prisma.smsMessage.update({ where: { id: sms.id }, data: { status: "skipped", skipReason: reason } });
        counts.skipped++;
        continue;
      }
      const result = await sendViaGateway(gateway, sms.to, sms.message);
      if (result.ok) {
        await prisma.smsMessage.update({ where: { id: sms.id }, data: { status: "sent", sentAt: new Date(), lastError: null } });
        counts.sent++;
      } else {
        const giveUp = sms.attempts >= MAX_ATTEMPTS;
        const retryIn = RETRY_MINUTES[Math.min(sms.attempts - 1, RETRY_MINUTES.length - 1)];
        await prisma.smsMessage.update({
          where: { id: sms.id },
          data: { status: giveUp ? "failed" : "queued", lastError: result.error ?? "Failed", ...(giveUp ? {} : { sendAfter: new Date(Date.now() + retryIn * 60_000) }) },
        });
        if (giveUp) counts.failed++;
      }
    }
    return counts;
  },

  // Sends one message right away to check the settings, and says what the gateway answered.
  sendTest: async (actor: AuthUser, input: TestSmsInput) => {
    const gateway = await readSetting(GATEWAY_KEY, DEFAULT_GATEWAY);
    const to = toInternational(input.to, gateway.countryCode) ?? input.to;
    const result = gateway.mode === "http" ? await sendViaGateway(gateway, to, input.message) : { ok: false, error: gateway.mode === "test" ? "Test mode is on: switch to Send through gateway first" : "SMS is switched off" };
    await prisma.smsMessage.create({
      data: { type: "test", to, message: input.message, status: result.ok ? "sent" : "failed", attempts: 1, sentAt: result.ok ? new Date() : null, lastError: result.ok ? null : (result.error ?? null), createdBy: actor.id },
    });
    return { ...result, to };
  },

  outbox: async (query: OutboxQuery) => {
    const rows = await prisma.smsMessage.findMany({
      where: { status: query.status },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { patient: { select: { id: true, mrn: true, givenName: true, familyName: true } } },
    });
    return rows;
  },

  // A failed message is tried again from scratch.
  retry: async (id: string) => {
    const sms = await prisma.smsMessage.findUnique({ where: { id } });
    if (!sms) throw notFound("Message");
    if (sms.status !== "failed") throw conflict("NOT_FAILED", "Only failed messages can be retried");
    return prisma.smsMessage.update({ where: { id }, data: { status: "queued", attempts: 0, sendAfter: new Date(), lastError: null } });
  },
};

// Background sender: checks the outbox every 30 seconds while the server runs (not in tests).
export const startSmsWorker = (intervalMs = 30_000) => {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const counts = await notificationsService.processOutbox();
      if (counts.sent + counts.failed > 0) logger.info(counts, "SMS outbox processed");
    } catch (err) {
      logger.error({ err }, "SMS outbox failed");
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
};

export type { SmsType };
