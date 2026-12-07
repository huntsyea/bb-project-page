// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { loadPluginApp, renderSlot, type RenderSlotOptions, type RenderedSlot } from "@get-bb/plugin-sdk/testing/app";
import { rpcContract } from "./server";

const page = {
  project: { id: "p1", name: "Project One" },
  repositoryUrl: "https://github.com/o/r",
  checkoutPath: "/repo",
  readme: { path: "README.md", content: "# Hello README" },
  error: null,
};
const pageA = { project: { id: "p1", name: "Project A" }, repositoryUrl: "https://github.com/a/repo", checkoutPath: "/a", readme: { path: "A.md", content: "# A" }, error: null };
const pageB = { project: { id: "p2", name: "Project B" }, repositoryUrl: "https://github.com/b/repo", checkoutPath: "/b", readme: { path: "B.md", content: "# B" }, error: null };
const team = (key: string) => ({ id: `id-${key}`, key, name: `Team ${key}`, color: "#5e6ad2" });
const boundTo = (primary: string) => ({ project: { kind: "bound" as const, workspaceName: "acme", team: team(primary), sentence: "Bound.", teams: [team("TA"), team("TB")] }, groups: [], error: null });
const pull = { repo: "o/r", number: 7, title: "Feature work", author: "huntsyea", url: "https://github.com/o/r/pull/7", updatedAt: "2026-09-24T00:00:00Z", labels: [] };

type Handlers = NonNullable<RenderSlotOptions<typeof rpcContract>["rpc"]>;
/** Every RPC the panel can call, defaulting to an install without the card plugins. */
function handlers(overrides: Partial<Handlers>): Handlers {
  return {
    page: () => page,
    projects: () => [],
    linear: () => ({ project: { kind: "unavailable", message: "The linear plugin isn't installed or running." }, groups: null, error: null }),
    github: () => ({ kind: "hidden" }),
    linearBind: () => ({ ok: true }),
    linearUnbind: () => ({ ok: true }),
    ...overrides,
  };
}

let rendered: RenderedSlot | undefined;
afterEach(() => { rendered?.lifecycle.unmount(); rendered = undefined; });

test("registers the homepage route outside navigation", async () => {
  const app = await loadPluginApp(() => import("./app"));
  expect(app.navPanels[0]).toMatchObject({ id: "home", path: "home", title: "Project home", experimental_hideFromNavigation: true });
});

test("decodes the percent-encoded project id in subPath", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "proj%20one" }, { rpc: handlers({}), experimental_rpcContract: rpcContract });
  await rendered.findByText("Project One");
  expect(rendered.inspection.rpcCalls.find(call => call.method === "page")?.input).toEqual({ projectId: "proj one" });
});

test("renders a project homepage from the page read", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: handlers({}), experimental_rpcContract: rpcContract });
  expect(await rendered.findByText("Project One")).toBeTruthy();
  expect(await rendered.findByText("README.md")).toBeTruthy();
  expect(rendered.inspection.rpcCalls.map(call => call.method)).toContain("page");
});

test("surfaces a failed page read with a retry and no loading message", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: handlers({ page: () => { throw new Error("Host is offline"); } }), experimental_rpcContract: rpcContract });
  expect(await rendered.findByText("Host is offline")).toBeTruthy();
  expect(rendered.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(rendered.queryByText("Loading README…")).toBeNull();
});

test("renders a GitHub card with no usable sync time and no sync label", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, {
    rpc: handlers({ github: () => ({ kind: "ready", repo: "o/r", lastSyncedAt: null, pulls: [pull], dependencies: [] }) }),
    experimental_rpcContract: rpcContract,
  });
  expect(await rendered.findByText("Feature work")).toBeTruthy();
  expect(rendered.queryByText(/^Synced /)).toBeNull();
});

async function openSwitcher(renderedSlot: RenderedSlot) {
  fireEvent.click(await renderedSlot.findByRole("button", { name: "Change" }));
  fireEvent.change(renderedSlot.getByLabelText("Linear team"), { target: { value: "id-TB" } });
  fireEvent.click(renderedSlot.getByRole("button", { name: "Link team" }));
}

test("a refused Linear switch keeps the current team bound", async () => {
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, {
    rpc: handlers({ linear: () => boundTo("TA"), linearBind: () => { throw new Error("Team is busy"); } }),
    experimental_rpcContract: rpcContract,
  });
  await openSwitcher(rendered);
  expect(await rendered.findByText("Team is busy")).toBeTruthy();
  expect(rendered.inspection.rpcCalls.map(call => call.method)).not.toContain("linearUnbind");
  expect(await rendered.findByText(/Team TA · TA/)).toBeTruthy();
});

test("a Linear team switch sends one bind and no unlink", async () => {
  const app = await loadPluginApp(() => import("./app"));
  let primary = "TA";
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, {
    rpc: handlers({
      linear: () => boundTo(primary),
      linearBind: input => { primary = input.teamId.replace(/^id-/, ""); return { ok: true }; },
    }),
    experimental_rpcContract: rpcContract,
  });
  await openSwitcher(rendered);
  expect(await rendered.findByText(/Team TB · TB/)).toBeTruthy();
  const writes = rendered.inspection.rpcCalls.filter(call => call.method === "linearBind" || call.method === "linearUnbind");
  expect(writes).toEqual([{ method: "linearBind", input: { projectId: "p1", teamId: "id-TB" } }]);
});

test("a failed switch in one project leaves no error in the next project", async () => {
  const app = await loadPluginApp(() => import("./app"));
  const Panel = app.navPanels[0]!.component;
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, {
    rpc: handlers({ linear: () => boundTo("TA"), linearBind: () => { throw new Error("Team is busy"); } }),
    experimental_rpcContract: rpcContract,
  });
  await openSwitcher(rendered);
  expect(await rendered.findByText("Team is busy")).toBeTruthy();
  rendered.lifecycle.rerender(<Panel subPath="p2" />);
  expect(await rendered.findByText(/Team TA · TA/)).toBeTruthy();
  expect(rendered.queryByText("Team is busy")).toBeNull();
});

test("a failed read after navigating shows none of the previous project's page", async () => {
  const app = await loadPluginApp(() => import("./app"));
  const Panel = app.navPanels[0]!.component;
  let failB = false;
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, {
    rpc: handlers({
      page: ({ projectId }) => {
        if (projectId === "p2" && failB) throw new Error("Host is offline");
        return projectId === "p1" ? pageA : pageB;
      },
    }),
    experimental_rpcContract: rpcContract,
  });
  expect(await rendered.findByText("Project A")).toBeTruthy();
  expect(await rendered.findByText("A.md")).toBeTruthy();
  failB = true;
  rendered.lifecycle.rerender(<Panel subPath="p2" />);
  expect(await rendered.findByText("Host is offline")).toBeTruthy();
  expect(rendered.queryByText("Project A")).toBeNull();
  expect(rendered.queryByText("A.md")).toBeNull();
  expect(rendered.queryByText(/github\.com\/a\/repo/)).toBeNull();
});

test("a write that finishes after navigating does not reload or close the next project's picker", async () => {
  const app = await loadPluginApp(() => import("./app"));
  const Panel = app.navPanels[0]!.component;
  let releaseBind: (() => void) | undefined;
  const bindArrived = new Promise<void>(resolve => { releaseBind = resolve; });
  let bindFinished = false;
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, {
    rpc: handlers({
      page: ({ projectId }) => projectId === "p1" ? pageA : pageB,
      linear: () => boundTo("TA"),
      linearBind: async () => { await bindArrived; bindFinished = true; return { ok: true }; },
    }),
    experimental_rpcContract: rpcContract,
  });
  // Start a write in A and leave it pending.
  await openSwitcher(rendered);
  // Move to B, which has its own page and its own binding, and open B's picker.
  rendered.lifecycle.rerender(<Panel subPath="p2" />);
  expect(await rendered.findByText("Project B")).toBeTruthy();
  fireEvent.click(await rendered.findByRole("button", { name: "Change" }));
  expect(rendered.getByLabelText("Linear team")).toBeTruthy();
  const linearReads = rendered.inspection.rpcCalls.filter(call => call.method === "linear").length;
  // A's write lands now; it must not reach B's page or card.
  await act(async () => { releaseBind!(); await Promise.resolve(); });
  expect(bindFinished).toBe(true);
  expect(rendered.inspection.rpcCalls.filter(call => call.method === "linear").length).toBe(linearReads);
  expect(rendered.getByLabelText("Linear team")).toBeTruthy();
});
