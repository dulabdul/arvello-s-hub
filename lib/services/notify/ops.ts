/**
 * Telegram messages for the owner. OPS Monitor (a separate project) owns the bot and the group: it accepts
 * events through its `ops_notify` function, ignores an id it already has, and posts them to our topic.
 */
export interface OpsEvent {
  /** Stable for one message, so sending it again never posts it twice. */
  id: string;
  kind: string;
  title: string;
  fields: [label: string, value: string][];
  url?: string;
}

export interface OpsResult {
  configured: boolean;
  accepted: number;
  duplicates: number;
  rejected: number;
}

export type Notify = (events: OpsEvent[]) => Promise<OpsResult>;

// Limits of ops_notify. An event over any of them is refused as a whole.
const EVENTS_PER_CALL = 20;
export const MAX_FIELDS = 8;

function fit(text: string, max: number): string {
  // By code point: half an emoji would make PostgreSQL refuse the whole call.
  const characters = Array.from(text.replace(/\s+/g, " ").trim());
  return characters.length > max ? `${characters.slice(0, max - 3).join("")}...` : characters.join("");
}

function withinLimits({ id, kind, title, fields, url = "" }: OpsEvent) {
  return {
    id,
    kind,
    title: fit(title, 200),
    fields: fields.slice(0, MAX_FIELDS).map(([label, value]) => [fit(label, 40), fit(value, 300)]),
    url: url.startsWith("https://") && url.length <= 500 ? url : "",
  };
}

export async function notifyOps(events: OpsEvent[], { fetchImpl = fetch }: { fetchImpl?: typeof fetch } = {}): Promise<OpsResult> {
  const url = process.env.OPS_NOTIFY_URL?.trim();
  const apiKey = process.env.OPS_NOTIFY_APIKEY?.trim();
  const token = process.env.OPS_NOTIFY_TOKEN?.trim();
  const result: OpsResult = { configured: Boolean(url && apiKey && token), accepted: 0, duplicates: 0, rejected: 0 };
  if (!url || !apiKey || !token) return result;

  for (let i = 0; i < events.length; i += EVENTS_PER_CALL) {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: apiKey, Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ p_token: token, p_events: events.slice(i, i + EVENTS_PER_CALL).map(withinLimits) }),
      signal: AbortSignal.timeout(10_000),
    });
    const answer = await response.json().catch(() => null);
    if (!response.ok || answer?.ok !== true) {
      throw new Error(`OPS Monitor menolak pesan (${response.status}, ${answer?.error ?? "tanpa keterangan"})`);
    }
    result.accepted += answer.accepted;
    result.duplicates += answer.duplicates;
    result.rejected += answer.rejected;
  }
  return result;
}
