import { describe, expect, it } from "vitest";
import { relativeTime, type PluginRpc } from "./plugin-rpc";
import { loadLinearProject, loadTeamIssues, projectBinding, setProjectTeam } from "./linear";

const team = (key: string) => ({ id: `id-${key}`, key, name: `Team ${key}`, color: "#fff", extra: true });
const bindings = {
  workspaceName: "acme",
  bound: [{ projectId: "p1", primary: team("ORI"), sentence: "Team ORI is where new work goes." }],
  unbound: [{ projectId: "p2", primary: null, sentence: "Not bound.", offers: [{ team: team("PERS"), reason: "name" }] }],
  teams: [team("ORI"), team("PERS")],
};

/** Stands in for `useSdk().plugins`: records the call and validates the output like the host does. */
function host(responses: Record<string, unknown>, failure?: { code: string; message: string }) {
  const calls: { pluginId: string; method: string; input: unknown }[] = [];
  const rpc: PluginRpc = {
    async callRpc(args) {
      calls.push({ pluginId: args.pluginId, method: args.method, input: args.input });
      if (failure) throw Object.assign(new Error(failure.message), { code: failure.code });
      return args.outputSchema.parse(responses[args.method]);
    },
  };
  return { rpc, calls };
}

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
    const missing = host({}, { code: "plugin_not_found", message: "The linear plugin isn't installed or running." });
    expect(await loadLinearProject("p1", missing.rpc)).toMatchObject({ kind: "unavailable" });
  });
  it("surfaces a caller failure instead of treating it as a missing plugin", async () => {
    const failing = host({}, { code: "handler_error", message: "nope" });
    await expect(loadLinearProject("p1", failing.rpc)).rejects.toThrow("nope");
  });
  it("orders open issue groups by activity and drops closed ones", async () => {
    const group = (tone: string) => ({ key: tone, label: tone, count: 1, tone, rows: [] });
    const panel = host({ panel: { state: { kind: "rows", groups: [group("backlog"), group("duplicate"), group("started"), group("unstarted")] } } });
    expect((await loadTeamIssues("ORI", panel.rpc)).map(g => g.tone)).toEqual(["started", "unstarted", "backlog"]);
    expect(panel.calls).toEqual([{ pluginId: "linear", method: "panel", input: { team: "ORI" } }]);
    expect(await loadTeamIssues("ORI", host({ panel: { state: { kind: "empty" } } }).rpc)).toEqual([]);
  });
  it("binds as the primary team and rejects refusals", async () => {
    const binding = host({ bind: { ok: true, message: null } });
    await setProjectTeam("p2", { bind: "id-PERS" }, binding.rpc);
    expect(binding.calls).toEqual([{ pluginId: "linear", method: "bind", input: { projectId: "p2", teamId: "id-PERS", role: "primary" } }]);
    const unlinking = host({ unbind: { ok: true, message: null } });
    await setProjectTeam("p2", { unbind: "id-PERS" }, unlinking.rpc);
    expect(unlinking.calls).toEqual([{ pluginId: "linear", method: "unbind", input: { projectId: "p2", teamId: "id-PERS" } }]);
    await expect(setProjectTeam("p2", { unbind: "id-PERS" }, host({ unbind: { ok: false, message: "Team is busy" } }).rpc)).rejects.toThrow("Team is busy");
  });
  it("formats compact relative times", () => {
    const now = Date.parse("2026-09-24T12:00:00Z");
    expect(relativeTime("2026-09-24T11:59:30Z", now)).toBe("now");
    expect(relativeTime("2026-09-24T09:00:00Z", now)).toBe("3h");
    expect(relativeTime("2026-09-21T12:00:00Z", now)).toBe("3d");
  });
});
