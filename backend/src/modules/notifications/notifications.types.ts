import { SmsType } from "../../generated/prisma/client.js";

// How messages leave the system. "test" records them without sending (to see what would go out).
export interface GatewayConfig {
  mode: "off" | "test" | "http";
  method: "GET" | "POST";
  // May use {to}, {message}, {sender} and {apiKey}.
  url: string;
  bodyFormat: "json" | "form";
  // POST only; same placeholders.
  body: string;
  headers: { name: string; value: string }[];
  apiKey: string;
  senderId: string;
  // e.g. 251: a local number 0911… becomes 251911… before sending.
  countryCode: string;
  // Optional: the gateway's reply must contain this text to count as sent.
  successContains: string;
}

export const DEFAULT_GATEWAY: GatewayConfig = {
  mode: "off",
  method: "POST",
  url: "",
  bodyFormat: "json",
  body: '{"to": "{to}", "from": "{sender}", "text": "{message}"}',
  headers: [],
  apiKey: "",
  senderId: "",
  countryCode: "",
  successContains: "",
};

export type TemplateType = Exclude<SmsType, "test">;
export type Templates = Record<TemplateType, { enabled: boolean; text: string }>;

// Placeholders: {patientName} {facility} {facilityPhone} {date} {time}. No medical details, ever.
export const DEFAULT_TEMPLATES: Templates = {
  appointment_booked: { enabled: true, text: "Dear {patientName}, your appointment at {facility} is booked for {date} at {time}. Questions: {facilityPhone}" },
  appointment_reminder: { enabled: true, text: "Reminder: {patientName}, you have an appointment at {facility} tomorrow, {date} at {time}." },
  results_ready: { enabled: true, text: "Dear {patientName}, your test results are ready at {facility}. Please come back to see your doctor. {facilityPhone}" },
};

export const GATEWAY_KEY = "sms.gateway";
export const TEMPLATES_KEY = "sms.templates";
export const MAX_ATTEMPTS = 5;
