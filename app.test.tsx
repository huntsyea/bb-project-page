// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { loadPluginApp, renderSlot, type RenderedSlot } from "@get-bb/plugin-sdk/testing/app";

const page = {
  project: { id: "p1", name: "Project One" },
  repositoryUrl: "https://github.com/o/r",
  checkoutPath: "/repo",
  readme: { path: "README.md", content: "# Hello README" },
  error: null,
};
let rendered: RenderedSlot | undefined;
// The Linear and GitHub cards read their own plugins' host routes; nothing answers here.
function offline() {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
}
afterEach(() => { rendered?.lifecycle.unmount(); rendered = undefined; vi.unstubAllGlobals(); });

test("decodes the percent-encoded project id in subPath", async () => {
  offline();
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "proj%20one" }, { rpc: { page: () => page, projects: () => [] } });
  await rendered.findByText("Project One");
  expect(rendered.inspection.rpcCalls.find(call => call.method === "page")?.input).toEqual({ projectId: "proj one" });
});

test("registers the homepage route outside navigation", async () => {
  const app = await loadPluginApp(() => import("./app"));
  expect(app.navPanels[0]).toMatchObject({ id: "home", path: "home", title: "Project home", experimental_hideFromNavigation: true });
});

test("renders a project homepage from the page query", async () => {
  offline();
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: { page: () => page, projects: () => [] } });
  expect(await rendered.findByText("Project One")).toBeTruthy();
  expect(await rendered.findByText("README.md")).toBeTruthy();
  expect(rendered.inspection.rpcCalls.map(call => call.method)).toContain("page");
});

test("surfaces a failed page read with a retry", async () => {
  offline();
  const app = await loadPluginApp(() => import("./app"));
  rendered = renderSlot(app.navPanels[0]!, { subPath: "p1" }, { rpc: { page: () => { throw new Error("Host is offline"); }, projects: () => [] } });
  expect(await rendered.findByText("Host is offline")).toBeTruthy();
  expect(rendered.getByRole("button", { name: "Try again" })).toBeTruthy();
});
