import { z } from "zod";

export const gatewaySchema = z.object({
  mode: z.enum(["off", "test", "http"]),
  method: z.enum(["GET", "POST"]),
  url: z.string().trim().max(1000).refine((u) => u === "" || /^https?:\/\//i.test(u), "Start with http:// or https://"),
  bodyFormat: z.enum(["json", "form"]),
  body: z.string().max(4000),
  // An empty value keeps the one already saved (values are never sent back to the browser).
  headers: z.array(z.object({ name: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9-]+$/, "Letters, digits and dashes only"), value: z.string().max(2000) })).max(10),
  // Empty keeps the saved key; null removes it.
  apiKey: z.string().max(2000).nullable().optional(),
  senderId: z.string().trim().max(30),
  countryCode: z.string().trim().regex(/^\d{0,4}$/, "Digits only, e.g. 251"),
  successContains: z.string().max(200),
});
export type GatewayInput = z.infer<typeof gatewaySchema>;

const template = z.object({ enabled: z.boolean(), text: z.string().trim().min(1).max(480) });
export const templatesSchema = z.object({ appointment_booked: template, appointment_reminder: template, results_ready: template });
export type TemplatesInput = z.infer<typeof templatesSchema>;

export const testSmsSchema = z.object({
  to: z.string().trim().min(5).max(30),
  message: z.string().trim().min(1).max(480).default("Test message from the hospital system."),
});
export type TestSmsInput = z.infer<typeof testSmsSchema>;

export const outboxQuerySchema = z.object({ status: z.enum(["queued", "sent", "failed", "skipped"]).optional() });
export type OutboxQuery = z.infer<typeof outboxQuerySchema>;
