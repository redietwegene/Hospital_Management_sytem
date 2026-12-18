import http from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { notificationsService } from "../../src/modules/notifications/notifications.service.js";
import { toInternational } from "../../src/modules/notifications/sms-gateway.js";
import { ADMIN_NEW_PASSWORD, ADMIN_USERNAME, app, hasTestDatabase, loginAsAdmin, prisma, resetDatabase } from "../helpers/db.js";

describe("phone numbers for the gateway", () => {
  it("turns local and international ways of writing a number into international digits", () => {
    expect(toInternational("0911 22 33 44", "251")).toBe("251911223344");
    expect(toInternational("+251 911 22 33 44", "251")).toBe("251911223344");
    expect(toInternational("00254 700 111 222", "251")).toBe("254700111222");
    expect(toInternational("251911223344", "251")).toBe("251911223344");
    expect(toInternational("", "251")).toBeNull();
  });
});

// A stand-in SMS gateway on this machine that records every request and answers as told.
const gateway = {
  requests: [] as { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }[],
  status: 200,
  reply: "OK queued",
  server: null as http.Server | null,
  url: "",
};

describe.runIf(hasTestDatabase)("SMS notifications", () => {
  let adminToken: string;
  let facilityId: string;
  let locationId: string;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app).post(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    put: (path: string, body: object) => request(app).put(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).send(body),
  });
  const admin = () => as(adminToken);

  const configure = (extra: object = {}) =>
    admin().put("/notifications/sms/gateway", {
      mode: "http",
      method: "POST",
      url: `${gateway.url}/send?key={apiKey}`,
      bodyFormat: "json",
      body: '{"to": "{to}", "from": "{sender}", "text": "{message}"}',
      headers: [{ name: "Authorization", value: "Bearer {apiKey}" }],
      apiKey: "SECRET-KEY",
      senderId: "HOSPITAL",
      countryCode: "251",
      successContains: "",
      ...extra,
    });

  const inDays = (days: number, hourUtc = 7) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + days);
    d.setUTCHours(hourUtc, 30, 0, 0);
    return d;
  };
  const book = async (extra: object = {}, days = 3) => {
    const start = inDays(days);
    const res = await admin().post("/appointments", {
      patientName: "Almaz",
      patientPhone: "0911 22 33 44",
      startTime: start.toISOString(),
      endTime: new Date(start.getTime() + 1800_000).toISOString(),
      ...extra,
    });
    expect(res.status).toBe(201);
    return res.body.data as { id: string };
  };
  const messages = (relatedId?: string) => prisma.smsMessage.findMany({ where: relatedId ? { relatedId } : {}, orderBy: { type: "asc" } });

  beforeAll(async () => {
    gateway.server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        gateway.requests.push({ method: req.method!, url: req.url!, headers: req.headers, body });
        res.statusCode = gateway.status;
        res.end(gateway.reply);
      });
    });
    await new Promise<void>((resolve) => gateway.server!.listen(0, "127.0.0.1", resolve));
    gateway.url = `http://127.0.0.1:${(gateway.server!.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    gateway.server?.close();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    gateway.requests = [];
    gateway.status = 200;
    gateway.reply = "OK queued";
    await resetDatabase();
    adminToken = await loginAsAdmin();
    facilityId = (await prisma.facility.findFirstOrThrow()).id;
    await prisma.facility.update({ where: { id: facilityId }, data: { timeZone: "Africa/Addis_Ababa", phone: "0115 55 66 77", name: "St Mary Hospital" } });
    locationId = (await admin().post("/locations", { facilityId, code: "RECEPTION", name: "Reception", isLoginLocation: true, services: ["registration"] })).body.data.id;
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: ADMIN_USERNAME } });
    await admin().patch(`/users/${adminUser.id}`, { allLocations: true });
    adminToken = (await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD })).body.data.accessToken;
  });

  it("sends nothing while SMS is switched off (the default)", async () => {
    await book();
    expect(await messages()).toHaveLength(0);
  });

  it("never shows the API key or header values, keeps them when left empty, and removes the key on request", async () => {
    const saved = (await configure()).body.data;
    expect(saved).toMatchObject({ hasApiKey: true, headers: [{ name: "Authorization", value: "", hasValue: true }] });
    expect(JSON.stringify(saved)).not.toContain("SECRET-KEY");
    expect(JSON.stringify((await admin().get("/notifications/sms/gateway")).body)).not.toContain("SECRET-KEY");

    await configure({ apiKey: "", headers: [{ name: "Authorization", value: "" }] });
    await book();
    await notificationsService.processOutbox();
    expect(gateway.requests[0].headers.authorization).toBe("Bearer SECRET-KEY");
    expect(gateway.requests[0].url).toBe("/send?key=SECRET-KEY");

    expect((await configure({ apiKey: null })).body.data.hasApiKey).toBe(false);
    const audit = await prisma.auditLog.findMany({ where: { action: "sms.gateway.updated" } });
    expect(JSON.stringify(audit)).not.toContain("SECRET-KEY");
  });

  it("confirms a booking now through the gateway, and schedules the reminder for 08:00 the day before", async () => {
    await configure();
    const appt = await book();
    const [booked, reminder] = await messages(appt.id);
    expect(booked).toMatchObject({ type: "appointment_booked", status: "queued", to: "251911223344" });
    expect(booked.message).toContain("Almaz");
    expect(booked.message).toContain("St Mary Hospital");
    expect(booked.message).toContain("10:30"); // 07:30 UTC = 10:30 in Addis Ababa
    expect(reminder).toMatchObject({ type: "appointment_reminder", status: "queued" });
    const remindAt = reminder.sendAfter;
    expect(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Addis_Ababa", hour: "2-digit", minute: "2-digit" }).format(remindAt)).toBe("08:00");
    expect(remindAt.getTime()).toBeLessThan(inDays(3).getTime());
    expect(remindAt.getTime()).toBeGreaterThan(inDays(1, 0).getTime());

    expect(await notificationsService.processOutbox()).toMatchObject({ sent: 1 });
    expect(gateway.requests).toHaveLength(1);
    const sent = JSON.parse(gateway.requests[0].body);
    expect(sent).toMatchObject({ to: "251911223344", from: "HOSPITAL" });
    expect(sent.text).toBe(booked.message);
    expect((await prisma.smsMessage.findUniqueOrThrow({ where: { id: booked.id } })).status).toBe("sent");
  });

  it("skips the reminder when the appointment is tomorrow morning already, and withdraws it when cancelled", async () => {
    await configure();
    const soon = await book({}, 0);
    expect((await messages(soon.id)).map((m) => m.type)).toEqual(["appointment_booked"]);

    const appt = await book();
    await admin().patch(`/appointments/${appt.id}/status`, { status: "cancelled" });
    const reminder = (await messages(appt.id)).find((m) => m.type === "appointment_reminder")!;
    expect(reminder).toMatchObject({ status: "skipped", skipReason: "Appointment cancelled" });
    await admin().patch(`/appointments/${appt.id}/status`, { status: "scheduled" });
    expect((await prisma.smsMessage.findUniqueOrThrow({ where: { id: reminder.id } })).status).toBe("queued");
  });

  it("respects a patient's opt-out and a switched-off message type", async () => {
    await configure();
    const patient = (await admin().post("/patients", { givenName: "Quiet", familyName: "Patient", phone: "0911000111", smsOptOut: true })).body.data;
    const appt = await book({ patientId: patient.id, patientName: undefined, patientPhone: undefined });
    expect((await messages(appt.id))[0]).toMatchObject({ status: "skipped", skipReason: "Patient asked not to receive SMS" });

    const templates = (await admin().get("/notifications/sms/templates")).body.data;
    await admin().put("/notifications/sms/templates", { ...templates, appointment_booked: { ...templates.appointment_booked, enabled: false } });
    const other = await book();
    expect((await messages(other.id)).map((m) => m.type)).toEqual(["appointment_reminder"]);
  });

  it("keeps a message queued when the gateway fails or can't be reached, gives up after 5 tries, and can be retried", async () => {
    await configure();
    gateway.status = 500;
    const appt = await book();
    const booked = (await messages(appt.id))[0];
    await notificationsService.processOutbox();
    let row = await prisma.smsMessage.findUniqueOrThrow({ where: { id: booked.id } });
    expect(row).toMatchObject({ status: "queued", attempts: 1, lastError: "Gateway answered 500" });
    expect(row.sendAfter.getTime()).toBeGreaterThan(Date.now());

    for (let i = 0; i < 4; i++) {
      await prisma.smsMessage.update({ where: { id: booked.id }, data: { sendAfter: new Date() } });
      await notificationsService.processOutbox();
    }
    row = await prisma.smsMessage.findUniqueOrThrow({ where: { id: booked.id } });
    expect(row).toMatchObject({ status: "failed", attempts: 5 });

    expect((await admin().post(`/notifications/sms/outbox/${booked.id}/retry`)).body.data.status).toBe("queued");
    gateway.status = 200;
    await notificationsService.processOutbox();
    expect((await prisma.smsMessage.findUniqueOrThrow({ where: { id: booked.id } })).status).toBe("sent");

    await configure({ url: "http://127.0.0.1:1/send" });
    const unreachable = await book();
    await notificationsService.processOutbox();
    expect((await messages(unreachable.id))[0].lastError).toMatch(/Can't reach the gateway/);
  });

  it("sends each message once even when two senders run at the same time", async () => {
    await configure();
    for (let i = 0; i < 5; i++) await book({ patientName: `Patient${i}` }, 0);
    await Promise.all([notificationsService.processOutbox(), notificationsService.processOutbox()]);
    expect(gateway.requests).toHaveLength(5);
    expect(new Set(gateway.requests.map((r) => r.body)).size).toBe(5);
  });

  it("only records messages in test mode, and the test button reports what the gateway said", async () => {
    await configure({ mode: "test" });
    const appt = await book({}, 0);
    await notificationsService.processOutbox();
    expect((await messages(appt.id))[0]).toMatchObject({ status: "skipped", skipReason: "Test mode: recorded, not sent" });
    expect(gateway.requests).toHaveLength(0);

    await configure();
    gateway.reply = "ACCEPTED id=42";
    const test = (await admin().post("/notifications/sms/test", { to: "0911 99 88 77", message: "Hello" })).body.data;
    expect(test).toMatchObject({ ok: true, to: "251911998877", response: "ACCEPTED id=42" });
    await configure({ successContains: "ACCEPTED" });
    gateway.reply = "ERROR no credit";
    expect((await admin().post("/notifications/sms/test", { to: "0911998877" })).body.data).toMatchObject({ ok: false, response: "ERROR no credit" });
  });

  it("tells the patient once when results are released, without medical details", async () => {
    await configure();
    const lab = (await admin().post("/locations", { facilityId, code: "LAB", name: "Lab", isLoginLocation: true, services: ["sample_collection", "laboratory"] })).body.data.id;
    const opd = (await admin().post("/locations", { facilityId, code: "OPD", name: "OPD", isLoginLocation: true, services: ["consultation"] })).body.data.id;
    const testId = (await admin().post("/orderable-tests", { code: "HIV", name: "HIV rapid test", category: "laboratory", parameters: [{ code: "R", name: "Result", kind: "choice", options: ["Negative", "Positive"] }] })).body.data.id;
    const patient = (await admin().post("/patients", { givenName: "Lemlem", familyName: "Test", phone: "0922 33 44 55" })).body.data;
    const login = await request(app).post("/api/v1/auth/login").send({ username: ADMIN_USERNAME, password: ADMIN_NEW_PASSWORD });
    const cookie = ([] as string[]).concat(login.headers["set-cookie"] ?? []).find((c) => c.startsWith("hms_refresh="))!.split(";")[0];
    const workAt = async (id: string) => {
      adminToken = (await request(app).post("/api/v1/auth/location").set("Authorization", `Bearer ${login.body.data.accessToken}`).set("Cookie", cookie).send({ locationId: id })).body.data.accessToken;
    };
    await workAt(opd);
    const visit = await prisma.visit.create({ data: { patientId: patient.id, facilityId, paymentMode: "free" } });
    const order = (await admin().post(`/visits/${visit.id}/orders`, { testIds: [testId] })).body.data;
    await workAt(lab);
    const [item] = (await admin().get("/diagnostics/worklist?category=laboratory")).body.data;
    await admin().post(`/order-items/${item.id}/collect`);
    expect(await messages(order.id)).toHaveLength(0);
    expect((await admin().put(`/order-items/${item.id}/results`, { results: { R: "Positive" }, verify: true })).status).toBe(200);

    const sms = await messages(order.id);
    expect(sms).toHaveLength(1);
    expect(sms[0]).toMatchObject({ type: "results_ready", to: "251922334455", patientId: patient.id });
    expect(sms[0].message).toContain("Lemlem");
    expect(sms[0].message).not.toMatch(/HIV|Positive/i);
  });

  it("is for system administrators only", async () => {
    const role = (await admin().post("/roles", { name: "Clerk", permissions: ["patients.read", "settings.read"] })).body.data;
    await admin().post("/users", { username: "clerk", givenName: "C", familyName: "K", temporaryPassword: "TempPass12345", roleIds: [role.id], locationIds: [locationId] });
    const login = await request(app).post("/api/v1/auth/login").send({ username: "clerk", password: "TempPass12345" });
    const token = (await request(app).post("/api/v1/auth/change-password").set("Authorization", `Bearer ${login.body.data.accessToken}`).send({ currentPassword: "TempPass12345", newPassword: "Clerk2026xyz" })).body.data.accessToken;
    expect((await as(token).get("/notifications/sms/outbox")).status).toBe(403);
    expect((await as(token).get("/notifications/sms/gateway")).status).toBe(403);
  });
});
