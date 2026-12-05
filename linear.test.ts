import { describe, expect, it, vi } from "vitest";
import { callPlugin, relativeTime } from "./plugin-rpc";
import { loadLinearProject, loadTeamIssues, projectBinding, setProjectTeam } from "./linear";

const team = (key: string) => ({ id: `id-${key}`, key, name: `Team ${key}`, color: "#fff", extra: true });
const bindings = {
  workspaceName: "acme",
  bound: [{ projectId: "p1", primary: team("ORI"), sentence: "Team ORI is where new work goes." }],
  unbound: [{ projectId: "p2", primary: null, sentence: "Not bound.", offers: [{ team: team("PERS"), reason: "name" }] }],
  teams: [team("ORI"), team("PERS")],
};
const reply = (result: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(status === 200 ? { ok: true, result } : { ok: false, error: { message: "nope" } }), { status }));

describe("linear adapter", () => {
  it("resolves a bound project's primary team", () => {
    const view = projectBinding(bindings, "p1");
    expect(view).toMatchObject({ kind: "bound", team: { key: "ORI" }, workspaceName: "acme" });
  });
  it("suggests the top offer for an unbound project", () => {
    expect(projectBinding(bindings, "p2")).toMatchObject({ kind: "unbound", suggested: "id-PERS" });
    expect(projectBinding(bindings, "missing")).toMatchObject({ kind: "unbound", suggested: null });
  });
  it("reports a missing Linear plugin as unavailable instead of failing", async () => {
    expect(await loadLinearProject("p1", reply(null, 404))).toMatchObject({ kind: "unavailable" });
  });
  it("surfaces Linear's error message", async () => {
    await expect(callPlugin("linear", "bindings", null, reply(null, 500))).rejects.toThrow("nope");
  });
  it("orders open issue groups by activity and drops closed ones", async () => {
    const group = (tone: string) => ({ key: tone, label: tone, count: 1, tone, rows: [] });
    const fetcher = reply({ state: { kind: "rows", groups: [group("backlog"), group("duplicate"), group("started"), group("unstarted")] } });
    expect((await loadTeamIssues("ORI", fetcher)).map(g => g.tone)).toEqual(["started", "unstarted", "backlog"]);
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ team: "ORI" });
    expect(await loadTeamIssues("ORI", reply({ state: { kind: "empty" } }))).toEqual([]);
  });
  it("binds as the primary team and rejects refusals", async () => {
    const fetcher = reply({ ok: true, message: null });
    await setProjectTeam("p2", { bind: "id-PERS" }, fetcher);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/plugins/linear/rpc/bind");
    expect(JSON.parse(String(init.body))).toEqual({ projectId: "p2", teamId: "id-PERS", role: "primary" });
    await expect(setProjectTeam("p2", { unbind: "id-PERS" }, reply({ ok: false, message: "Team is busy" }))).rejects.toThrow("Team is busy");
  });
  it("formats compact relative times", () => {
    const now = Date.parse("2026-09-24T12:00:00Z");
    expect(relativeTime("2026-09-24T11:59:30Z", now)).toBe("now");
    expect(relativeTime("2026-09-24T09:00:00Z", now)).toBe("3h");
    expect(relativeTime("2026-09-21T12:00:00Z", now)).toBe("3d");
  });
});
