import { afterEach, expect, test } from "vitest";
import { createFakePluginHost, experimental_scanPublicSdkOnly } from "@get-bb/plugin-sdk/testing";
import plugin from "./server";
const disposers: (() => Promise<void>)[] = [];
afterEach(async () => { for (const dispose of disposers.splice(0)) await dispose(); });
async function setup({ files = ['README.md'], fail = false, size = 10 } = {}) {
  const { bb, harness } = createFakePluginHost({
    pluginId: 'project-page',
    sdk: { projects: {
      get: async () => ({ id: 'p1', name: 'Project', createdAt: 0, updatedAt: 0, kind: 'standard', gitRemoteUrl: 'git@github.com:jem/project.git', sources: [{ id: 'source', projectId: 'p1', hostId: 'remote-host', path: '/repo', isDefault: true, type: 'local_path', createdAt: 0, updatedAt: 0 }] }),
      files: async () => { if (fail) throw new Error('Host is offline'); return { files: files.map(path => ({ name: path, path })), truncated: false }; },
      fileContent: async () => ({ content: '# Real readme', contentEncoding: 'utf8', mimeType: 'text/markdown', sizeBytes: size }),
    } },
  });
  plugin(bb); disposers.push(() => harness.lifecycle.dispose()); return harness;
}
test('reads from the project source host and returns the shared page contract', async () => {
  const h = await setup();
  const page = await h.behavior.callRpc('page', { projectId: 'p1' });
  expect(page).toMatchObject({ readme: { path: 'README.md', content: '# Real readme' }, error: null, repositoryUrl: 'https://github.com/jem/project' });
  expect(h.inspection.sdk.callsTo('projects.fileContent')[0]?.[0]).toEqual({ projectId: 'p1', hostId: 'remote-host', path: 'README.md' });
});
test('distinguishes missing README from unavailable host and oversized content', async () => {
  const missing = await setup({ files: [] });
  expect(await missing.behavior.callRpc('page', { projectId: 'p1' })).toMatchObject({ readme: null, error: null });
  const offline = await setup({ fail: true });
  expect(await offline.behavior.callRpc('page', { projectId: 'p1' })).toMatchObject({ readme: null, error: 'Host is offline' });
  const huge = await setup({ size: 600000 });
  expect(await huge.behavior.callRpc('page', { projectId: 'p1' })).toMatchObject({ readme: null, error: expect.stringContaining('too large') });
});
test('imports only public SDK surfaces', async () => {
  // Testing Library is the SDK's declared frontend test peer, and only that:
  // the exception is checked against the importing file, so production code fails.
  const testPeer = (specifier: string, file: string) => specifier === '@testing-library/react' && /\.test\.tsx?$/.test(file);
  const result = await experimental_scanPublicSdkOnly(process.cwd(), { allow: [/^react$/] });
  expect(result.violations.filter(violation => !testPeer(violation.specifier, violation.file))).toEqual([]);
  expect(result.violations.filter(violation => violation.specifier === '@testing-library/react').map(violation => violation.file)).toEqual(['app.test.tsx']);
  expect(testPeer('@testing-library/react', 'app.tsx')).toBe(false);
  expect(testPeer('@testing-library/react', 'snapshot.tsx')).toBe(false);
  expect(result.privateDependencies).toEqual([]);
});

test('serves the cards through its own rpc with one bind for a switch', async () => {
  const responses: Record<string, unknown> = {
    bindings: {
      workspaceName: 'acme',
      bound: [{ projectId: 'p1', primary: { id: 'id-TA', key: 'TA', name: 'Team TA', color: null }, sentence: 'Bound.' }],
      unbound: [],
      teams: [{ id: 'id-TA', key: 'TA', name: 'Team TA', color: null }, { id: 'id-TB', key: 'TB', name: 'Team TB', color: null }],
    },
    panel: { state: { kind: 'rows', groups: [{ key: 'started', label: 'In progress', count: 1, tone: 'started', rows: [{ id: 'i1', identifier: 'TA-1', title: 'Fix it', url: null, stateName: 'In Progress' }] }] } },
    status: { ghOk: true, ghError: null, repos: [{ repo: 'o/r', projectId: 'p1' }], lastSyncedAt: '2026-09-24T00:00:00Z' },
    listItems: { items: [{ repo: 'o/r', number: 7, title: 'Feature work', author: 'huntsyea', url: 'https://github.com/o/r/pull/7', updatedAt: '2026-09-24T00:00:00Z', labels: [] }] },
    bind: { ok: true, message: null },
  };
  const calls: { pluginId: string; method: string; input: unknown }[] = [];
  const { bb, harness } = createFakePluginHost({
    pluginId: 'project-page',
    sdk: { plugins: { callRpc: async args => {
      calls.push({ pluginId: args.pluginId, method: args.method, input: args.input });
      return args.outputSchema.parse(responses[args.method]);
    } } },
  });
  plugin(bb); disposers.push(() => harness.lifecycle.dispose());

  expect(await harness.behavior.callRpc('linear', { projectId: 'p1' })).toMatchObject({
    project: { kind: 'bound', team: { key: 'TA' } }, groups: [{ tone: 'started', count: 1 }], error: null,
  });
  expect(await harness.behavior.callRpc('github', { projectId: 'p1' })).toMatchObject({
    kind: 'ready', repo: 'o/r', lastSyncedAt: '2026-09-24T00:00:00.000Z',
  });
  await harness.behavior.callRpc('linearBind', { projectId: 'p1', teamId: 'id-TB' });
  expect(calls.filter(call => call.method === 'bind' || call.method === 'unbind')).toEqual([
    { pluginId: 'linear', method: 'bind', input: { projectId: 'p1', teamId: 'id-TB', role: 'primary' } },
  ]);
});

test('hides the cards when their plugins are missing', async () => {
  const missing = async () => { throw Object.assign(new Error("The plugin isn't installed or running."), { code: 'plugin_not_found' }); };
  const { bb, harness } = createFakePluginHost({ pluginId: 'project-page', sdk: { plugins: { callRpc: missing } } });
  plugin(bb); disposers.push(() => harness.lifecycle.dispose());
  expect(await harness.behavior.callRpc('linear', { projectId: 'p1' })).toMatchObject({ project: { kind: 'unavailable' }, groups: null });
  expect(await harness.behavior.callRpc('github', { projectId: 'p1' })).toEqual({ kind: 'hidden' });
});
