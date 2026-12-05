import { z } from "zod";
import { errorMessage, isPluginUnavailable, type PluginRpc } from "./plugin-rpc";

// The built-in GitHub plugin tracks each project's GitHub remote and caches its open PRs.
const statusSchema = z.object({
  ghOk: z.boolean(),
  ghError: z.string().nullable(),
  repos: z.array(z.object({ repo: z.string(), projectId: z.string().nullable().optional() })),
  lastSyncedAt: z.union([z.string(), z.number()]).nullable(),
});
const pullSchema = z.object({
  repo: z.string(),
  number: z.number(),
  title: z.string(),
  author: z.string().nullable(),
  url: z.string(),
  updatedAt: z.string(),
  labels: z.array(z.string()).default([]),
});
export type PullRequest = z.infer<typeof pullSchema>;
const itemsSchema = z.object({ items: z.array(z.unknown()) });

export type GitHubProject =
  | { kind: "hidden" }
  | { kind: "error"; message: string }
  | { kind: "ready"; repo: string; lastSyncedAt: string | null; pulls: PullRequest[]; dependencies: PullRequest[] };

/** A sync time the card can format, or null when the stored value isn't a real time. */
export function syncTimestamp(raw: string | number | null): string | null {
  if (raw === null) return null;
  const time = new Date(raw).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

const DEPENDENCY_BOTS = new Set(["app/dependabot", "dependabot[bot]", "app/renovate", "renovate[bot]"]);
export const isDependencyUpdate = (pull: PullRequest) => pull.author !== null && DEPENDENCY_BOTS.has(pull.author);
export const authorName = (author: string | null) => author?.replace(/^app\//, "").replace(/\[bot\]$/, "") ?? "unknown";

export async function loadGitHubProject(projectId: string, rpc: PluginRpc): Promise<GitHubProject> {
  try {
    const status = await rpc.callRpc({ pluginId: "github", method: "status", input: null, outputSchema: statusSchema });
    const repo = status.repos.find(row => row.projectId === projectId)?.repo;
    if (!repo) return { kind: "hidden" };
    if (!status.ghOk) return { kind: "error", message: status.ghError ?? "The GitHub plugin isn't connected. Run `gh auth login`, then `bb plugin reload github`." };
    const { items } = await rpc.callRpc({ pluginId: "github", method: "listItems", input: { kind: "pr", repo, state: "open" }, outputSchema: itemsSchema });
    // Parse row by row so one odd cached row can't hide the rest.
    const all = items.flatMap(item => { const row = pullSchema.safeParse(item); return row.success ? [row.data] : []; });
    return { kind: "ready", repo, lastSyncedAt: syncTimestamp(status.lastSyncedAt), pulls: all.filter(pull => !isDependencyUpdate(pull)), dependencies: all.filter(isDependencyUpdate) };
  } catch (cause) {
    if (isPluginUnavailable(cause)) return { kind: "hidden" };
    return { kind: "error", message: errorMessage(cause) };
  }
}

/** The open PR whose title names a Linear issue, e.g. "ORI-65: …". */
export function pullForIssue(identifier: string, pulls: PullRequest[]): PullRequest | null {
  const pattern = new RegExp(`(^|[^A-Za-z0-9-])${identifier.replace(/[^A-Za-z0-9-]/g, "")}(?![0-9])`, "i");
  return pulls.find(pull => pattern.test(pull.title)) ?? null;
}
