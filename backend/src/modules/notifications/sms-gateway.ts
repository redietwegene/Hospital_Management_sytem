import { GatewayConfig } from "./notifications.types.js";

// Turns any way of writing a phone number into international digits for the gateway:
// "0911 22 33 44" with country code 251 → "251911223344"; "+251 911…" → "251911…".
export const toInternational = (phone: string, countryCode: string) => {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (phone.trim().startsWith("+") || phone.trim().startsWith("00")) return digits.replace(/^00/, "");
  if (countryCode && digits.startsWith("0")) return countryCode + digits.slice(1);
  if (countryCode && digits.startsWith(countryCode)) return digits;
  return countryCode ? countryCode + digits : digits;
};

// Fills {to} {message} {sender} {apiKey}, escaping each value for where it goes.
const fill = (template: string, values: Record<string, string>, escape: (v: string) => string) =>
  template.replace(/\{(to|message|sender|apiKey)\}/g, (_m, key: string) => escape(values[key] ?? ""));

const jsonEscape = (v: string) => JSON.stringify(v).slice(1, -1);

export interface SendResult {
  ok: boolean;
  error?: string;
  // The start of the gateway's reply, to help set it up.
  response?: string;
}

// Sends one SMS through the configured HTTP gateway. Never throws: failures come back as ok=false.
export const sendViaGateway = async (config: GatewayConfig, to: string, message: string, timeoutMs = 10_000): Promise<SendResult> => {
  if (!config.url) return { ok: false, error: "No gateway URL is set" };
  const values = { to, message, sender: config.senderId, apiKey: config.apiKey };
  const url = fill(config.url, values, encodeURIComponent);
  const headers: Record<string, string> = {};
  for (const h of config.headers) headers[h.name] = fill(h.value, values, (v) => v);
  let body: string | undefined;
  if (config.method === "POST") {
    if (config.bodyFormat === "json") {
      body = fill(config.body, values, jsonEscape);
      headers["Content-Type"] ??= "application/json";
    } else {
      body = fill(config.body, values, encodeURIComponent);
      headers["Content-Type"] ??= "application/x-www-form-urlencoded";
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: config.method, headers, body, signal: controller.signal });
    const text = (await res.text()).slice(0, 500);
    if (!res.ok) return { ok: false, error: `Gateway answered ${res.status}`, response: text };
    if (config.successContains && !text.includes(config.successContains)) {
      return { ok: false, error: `Gateway reply doesn't contain "${config.successContains}"`, response: text };
    }
    return { ok: true, response: text };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return { ok: false, error: aborted ? `No answer within ${timeoutMs / 1000} s` : `Can't reach the gateway (${err instanceof Error ? err.message : "error"})` };
  } finally {
    clearTimeout(timer);
  }
};
