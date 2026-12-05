// Another plugin's RPC goes through the SDK's own cross-plugin caller
// (`useSdk().plugins.callRpc`), so bb owns the host route, auth and response
// envelope. Each adapter keeps its own schema and reads only the fields it uses.
import type { JsonValue } from "@get-bb/plugin-sdk/app";
import type { z } from "zod";

/** The part of `useSdk().plugins` this plugin uses, bound by the reading component. */
export type PluginRpc = {
  callRpc<T>(args: { pluginId: string; method: string; input?: JsonValue; outputSchema: z.ZodType<T> }): Promise<T>;
};

// bb answers a call to a plugin that isn't installed or running with these codes.
const MISSING_PLUGIN_CODES = new Set(["plugin_not_found", "plugin_not_running"]);

export function isPluginUnavailable(cause: unknown): boolean {
  if (cause === null || typeof cause !== "object" || !("code" in cause)) return false;
  return typeof cause.code === "string" && MISSING_PLUGIN_CODES.has(cause.code);
}

export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (!Number.isFinite(seconds)) return "";
  for (const [unit, size] of [["y", 31_536_000], ["mo", 2_592_000], ["w", 604_800], ["d", 86_400], ["h", 3_600], ["m", 60]] as const) {
    if (seconds >= size) return `${Math.floor(seconds / size)}${unit}`;
  }
  return "now";
}
