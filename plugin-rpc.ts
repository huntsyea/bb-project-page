// Other plugins' RPC isn't a public cross-plugin API; this calls the same host route their own
// frontends use. Keep every caller behind a small adapter that parses only the fields it reads.
export class PluginUnavailable extends Error {}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export async function callPlugin(pluginId: string, method: string, input: unknown, fetcher: Fetch = fetch): Promise<unknown> {
  const response = await fetcher(`/api/v1/plugins/${encodeURIComponent(pluginId)}/rpc/${encodeURIComponent(method)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input ?? null),
  });
  const body = await response.json().catch(() => null) as { ok?: boolean; result?: unknown; error?: { message?: unknown } } | null;
  if (response.status === 404) throw new PluginUnavailable(`The ${pluginId} plugin isn't installed or running.`);
  if (!response.ok || body?.ok !== true) {
    const message = typeof body?.error?.message === "string" ? body.error.message : `${pluginId} request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return body.result;
}

export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (!Number.isFinite(seconds)) return "";
  for (const [unit, size] of [["y", 31_536_000], ["mo", 2_592_000], ["w", 604_800], ["d", 86_400], ["h", 3_600], ["m", 60]] as const) {
    if (seconds >= size) return `${Math.floor(seconds / size)}${unit}`;
  }
  return "now";
}
