const SENSITIVE_KEYS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "password",
  "secret",
  "token",
  "apikey",
  "api_key",
  "email",
  "prospectemail",
  "phone",
  "amount",
  "total",
  "subtotal",
  "value",
  "html",
  "content",
  "body",
  "attachments",
  "payload",
]);

export function redactString(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED]")
    .replace(/(fh_session|session|token)=[^;\s]+/gi, "$1=[REDACTED]")
    .replace(/(\/proposal\/)[A-Za-z0-9_-]{8,}/gi, "$1[REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(?:\+62|62|0)8[0-9\-\s]{7,13}/g, "[REDACTED_PHONE]")
    .replace(/(?:Rp\.?\s?|IDR\s?|USD\s?|\$)\s?[0-9][0-9.,]*/gi, "[REDACTED_AMOUNT]");
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = redactValue(val, depth + 1);
      }
    }
    return out;
  }
  return "[UNSERIALIZABLE]";
}

export interface LogEventInput {
  requestId: string;
  operation: string;
  statusCode: number;
  durationMs: number;
  error?: unknown;
  meta?: Record<string, unknown>;
}

export function createLogEvent(input: LogEventInput) {
  return {
    timestamp: new Date().toISOString(),
    requestId: input.requestId,
    operation: input.operation,
    statusCode: input.statusCode,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    ...(input.meta ? { meta: redactValue(input.meta) } : {}),
    ...(input.error ? { error: redactValue(input.error) } : {}),
  };
}

export function logOperation(input: LogEventInput) {
  const event = createLogEvent(input);
  const line = JSON.stringify(event);
  if (input.statusCode >= 500 || input.error) {
    console.error(line);
  } else {
    console.info(line);
  }
  return event;
}
