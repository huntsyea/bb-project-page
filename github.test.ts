import { describe, expect, it, vi } from "vitest";
import { authorName, loadGitHubProject, pullForIssue, type PullRequest } from "./github";

const pull = (number: number, title: string, author: string): PullRequest => ({ repo: "o/r", number, title, author, url: `https://github.com/o/r/pull/${number}`, updatedAt: "2026-09-24T00:00:00Z", labels: [] });
const status = (overrides = {}) => ({ ghOk: true, ghState: "ready", ghError: null, repos: [{ repo: "o/r", projectId: "p1" }], lastSyncedAt: null, ...overrides });
function host(responses: Record<string, unknown>, missing = false) {
  return vi.fn(async (url: string) => {
    if (missing) return new Response("{}", { status: 404 });
    const method = url.split("/").pop()!;
    return new Response(JSON.stringify({ ok: true, result: responses[method] }));
  });
}

describe("github adapter", () => {
  it("splits dependency bot PRs from the rest and skips malformed rows", async () => {
    const items = [pull(1, "Feature", "huntsyea"), pull(2, "Bump x", "app/dependabot"), pull(3, "Fix", "app/posthog"), { number: "bad" }];
    const result = await loadGitHubProject("p1", host({ status: status(), listItems: { items } }));
    expect(result).toMatchObject({ kind: "ready", repo: "o/r" });
    if (result.kind !== "ready") return;
    expect(result.pulls.map(p => p.number)).toEqual([1, 3]);
    expect(result.dependencies.map(p => p.number)).toEqual([2]);
  });
  it("hides the card when the project has no tracked repo or the plugin is missing", async () => {
    expect(await loadGitHubProject("other", host({ status: status() }))).toEqual({ kind: "hidden" });
    expect(await loadGitHubProject("p1", host({}, true))).toEqual({ kind: "hidden" });
  });
  it("explains a disconnected gh CLI", async () => {
    expect(await loadGitHubProject("p1", host({ status: status({ ghOk: false, ghError: "gh not authenticated" }) }))).toEqual({ kind: "error", message: "gh not authenticated" });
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
