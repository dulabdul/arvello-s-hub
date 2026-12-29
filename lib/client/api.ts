/** Sends JSON and returns the parsed reply. Throws with the server's own message when it gives one. */
export async function sendJson<T = unknown>(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(payload?.error ?? "");
  return payload as T;
}

class ApiError extends Error {}

/** Server messages are written for the user. Anything else (network, parsing) gets the fallback. */
export function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}
