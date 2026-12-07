import { describe, expect, it } from "vitest";
import { loadGitHubProject, syncTimestamp } from "./github";
import { authorName, pullForIssue, type PullRequest } from "./pull-requests";
import type { PluginRpc } from "./plugin-rpc";

const pull = (number: number, title: string, author: string): PullRequest => ({ repo: "o/r", number, title, author, url: `https://github.com/o/r/pull/${number}`, updatedAt: "2026-09-24T00:00:00Z", labels: [] });
const status = (overrides = {}) => ({ ghOk: true, ghState: "ready", ghError: null, repos: [{ repo: "o/r", projectId: "p1" }], lastSyncedAt: null, ...overrides });

/** Stands in for `bb.sdk.plugins`: records the call and validates the output like the host does. */
function host(responses: Record<string, unknown>, missing = false) {
  const calls: { pluginId: string; method: string; input: unknown }[] = [];
  const rpc: PluginRpc = {
    async callRpc(args) {
      calls.push({ pluginId: args.pluginId, method: args.method, input: args.input });
      if (missing) throw Object.assign(new Error("The github plugin isn't installed or running."), { code: "plugin_not_found" });
      return args.outputSchema.parse(responses[args.method]);
    },
  };
  return { rpc, calls };
}

describe("github adapter", () => {
  it("splits dependency bot PRs from the rest and skips malformed rows", async () => {
    const items = [pull(1, "Feature", "huntsyea"), pull(2, "Bump x", "app/dependabot"), pull(3, "Fix", "app/posthog"), { number: "bad" }];
    const github = host({ status: status(), listItems: { items } });
    const result = await loadGitHubProject("p1", github.rpc);
    expect(result).toMatchObject({ kind: "ready", repo: "o/r" });
    if (result.kind !== "ready") return;
    expect(result.pulls.map(p => p.number)).toEqual([1, 3]);
    expect(result.dependencies.map(p => p.number)).toEqual([2]);
    expect(github.calls).toEqual([
      { pluginId: "github", method: "status", input: null },
      { pluginId: "github", method: "listItems", input: { kind: "pr", repo: "o/r", state: "open" } },
    ]);
  });
  it("hides the card when the project has no tracked repo or the plugin is missing", async () => {
    expect(await loadGitHubProject("other", host({ status: status() }).rpc)).toEqual({ kind: "hidden" });
    expect(await loadGitHubProject("p1", host({}, true).rpc)).toEqual({ kind: "hidden" });
  });
  it("explains a disconnected gh CLI", async () => {
    expect(await loadGitHubProject("p1", host({ status: status({ ghOk: false, ghError: "gh not authenticated" }) }).rpc)).toEqual({ kind: "error", message: "gh not authenticated" });
  });
  it("reports an unusable sync time as no sync time", async () => {
    expect(syncTimestamp(1_790_000_000_000)).toBe("2026-09-21T14:13:20.000Z");
    expect(syncTimestamp("not-a-date")).toBeNull();
    expect(syncTimestamp("")).toBeNull();
    expect(syncTimestamp(null)).toBeNull();
    const ready = await loadGitHubProject("p1", host({ status: status({ lastSyncedAt: "not-a-date" }), listItems: { items: [] } }).rpc);
    expect(ready).toMatchObject({ kind: "ready", lastSyncedAt: null });
    const synced = await loadGitHubProject("p1", host({ status: status({ lastSyncedAt: "2026-09-24T00:00:00Z" }), listItems: { items: [] } }).rpc);
    expect(synced).toMatchObject({ kind: "ready", lastSyncedAt: "2026-09-24T00:00:00.000Z" });
  });
  it("matches a PR to a Linear issue by identifier", () => {
    const pulls = [pull(30, "ORI-65: staging", "a"), pull(31, "ORI-6 runbook", "a")];
    expect(pullForIssue("ORI-65", pulls)?.number).toBe(30);
    expect(pullForIssue("ORI-6", pulls)?.number).toBe(31);
    expect(pullForIssue("ORI-5", pulls)).toBeNull();
  });
  it("shortens bot author names", () => {
    expect(authorName("app/dependabot")).toBe("dependabot");
    expect(authorName("renovate[bot]")).toBe("renovate");
    expect(authorName(null)).toBe("unknown");
  });
});
