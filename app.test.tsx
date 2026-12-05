// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { fireEvent } from "@testing-library/react";
import { loadPluginApp, renderSlot, type RenderedSlot } from "@get-bb/plugin-sdk/testing/app";

const page = {
  project: { id: "p1", name: "Project One" },
  repositoryUrl: "https://github.com/o/r",
  checkoutPath: "/repo",
  readme: { path: "README.md", content: "# Hello README" },
  error: null,
};
const team = (key: string) => ({ id: `id-${key}`, key, name: `Team ${key}`, color: "#5e6ad2" });
const boundTo = (primary: string) => ({ workspaceName: "acme", bound: [{ projectId: "p1", primary: team(primary), sentence: "Bound." }], unbound: [], teams: [team("TA"), team("TB")] });
const noIssues = { state: { kind: "rows", groups: [] } };
const unboundLinear = { workspaceName: "acme", bound: [], unbound: [{ projectId: "p1", primary: null, sentence: "Not bound.", offers: [] }], teams: [] };
const syncStatus = (lastSyncedAt: unknown) => ({ ghOk: true, ghError: null, repos: [{ repo: "o/r", projectId: "p1" }], lastSyncedAt });
const pull = { repo: "o/r", number: 7, title: "Feature work", author: "huntsyea", url: "https://github.com/o/r/pull/7", updatedAt: "2026-09-24T00:00:00Z", labels: [] };

/** Stands in for `useSdk().plugins`: answers by method and validates the output like the host. */
function cards(respond: (method: string) => unknown) {
  return {
    plugins: {
      async callRpc<T>(args: { method: string; outputSchema: { parse(value: unknown): T } }): Promise<T> {
        return args.outputSchema.parse(respond(args.method));
      },
    },
  };
}
/** Neither card plugin is installed on this machine. */
const missingCards = {
  plugins: {
    async callRpc<T>(): Promise<T> {
      throw Object.assign(new Error("The plugin isn't installed or running."), { code: "plugin_not_found" });
    },
  },
};

let rendered: RenderedSlot | undefined;
afterEach(() => { rendered?.lifecycle.unmount(); rendered = undefined; });

test("registers the homepage route outside navigation", async () => {
  const app = await loadPluginApp(() => import("./app"));
  expect(app.navPanels[0]).toMatchObject({ id: "home", path: "home", title: "Project home", experimental_hideFromNavigation: true });
});

test("decodes the percent-encoded project id in subPath", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "proj%20one" }, { rpc: { page: () => page, projects: () => [] }, sdk: missingCards });
  await rendered.findByText("Project One");
  expect(rendered.inspection.rpcCalls.find(call => call.method === "page")?.input).toEqual({ projectId: "proj one" });
});

test("renders a project homepage from the page query", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: { page: () => page, projects: () => [] }, sdk: missingCards });
  expect(await rendered.findByText("Project One")).toBeTruthy();
  expect(await rendered.findByText("README.md")).toBeTruthy();
  expect(rendered.inspection.rpcCalls.map(call => call.method)).toContain("page");
});

test("surfaces a failed page read with a retry and no loading message", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: { page: () => { throw new Error("Host is offline"); }, projects: () => [] }, sdk: missingCards });
  expect(await rendered.findByText("Host is offline")).toBeTruthy();
  expect(rendered.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(rendered.queryByText("Loading README…")).toBeNull();
});

test("renders a GitHub card whose stored sync time cannot be parsed", async () => {
  const app = await loadPluginApp(() => import("./app"));
  const sdk = cards(method => method === "status" ? syncStatus("not-a-date") : method === "bindings" ? unboundLinear : method === "panel" ? { state: { kind: "empty" } } : { items: [pull] });
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: { page: () => page, projects: () => [] }, sdk });
  expect(await rendered.findByText("Feature work")).toBeTruthy();
  expect(rendered.queryByText(/^Synced /)).toBeNull();
});

test("a refused Linear switch keeps the current team bound", async () => {
  const app = await loadPluginApp(() => import("./app"));
  const calls: string[] = [];
  let bound = true;
  const sdk = {
    plugins: {
      async callRpc<T>(args: { method: string; outputSchema: { parse(value: unknown): T } }): Promise<T> {
        calls.push(args.method);
        if (args.method === "bind") throw Object.assign(new Error("Team is busy"), { code: "handler_error" });
        if (args.method === "unbind") { bound = false; return args.outputSchema.parse({ ok: true, message: null }); }
        if (args.method === "panel") return args.outputSchema.parse(noIssues);
        return args.outputSchema.parse(bound ? boundTo("TA") : unboundLinear);
      },
    },
  };
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: { page: () => page, projects: () => [] }, sdk });
  fireEvent.click(await rendered.findByRole("button", { name: "Change" }));
  fireEvent.change(rendered.getByLabelText("Linear team"), { target: { value: "id-TB" } });
  fireEvent.click(rendered.getByRole("button", { name: "Link team" }));
  expect(await rendered.findByText("Team is busy")).toBeTruthy();
  expect(calls).not.toContain("unbind");
  expect(await rendered.findByText(/Team TA · TA/)).toBeTruthy();
});

test("a Linear switch binds the new team before unlinking the old one", async () => {
  const app = await loadPluginApp(() => import("./app"));
  const writes: { method: string; input: unknown }[] = [];
  let primary = "TA";
  const sdk = {
    plugins: {
      async callRpc<T>(args: { method: string; input?: unknown; outputSchema: { parse(value: unknown): T } }): Promise<T> {
        if (args.method === "bind") { writes.push({ method: args.method, input: args.input }); primary = "TB"; return args.outputSchema.parse({ ok: true, message: null }); }
        if (args.method === "unbind") { writes.push({ method: args.method, input: args.input }); return args.outputSchema.parse({ ok: true, message: null }); }
        return args.outputSchema.parse(args.method === "bindings" ? boundTo(primary) : noIssues);
      },
    },
  };
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: { page: () => page, projects: () => [] }, sdk });
  fireEvent.click(await rendered.findByRole("button", { name: "Change" }));
  fireEvent.change(rendered.getByLabelText("Linear team"), { target: { value: "id-TB" } });
  fireEvent.click(rendered.getByRole("button", { name: "Link team" }));
  expect(await rendered.findByText(/Team TB · TB/)).toBeTruthy();
  expect(writes).toEqual([
    { method: "bind", input: { projectId: "p1", teamId: "id-TB", role: "primary" } },
    { method: "unbind", input: { projectId: "p1", teamId: "id-TA" } },
  ]);
});
