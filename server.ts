import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { repositoryUrl, selectReadme } from "./project-data";
import { errorMessage, type PluginRpc } from "./plugin-rpc";
import { loadLinearProject, loadTeamIssues, setProjectTeam } from "./linear";
import { loadGitHubProject } from "./github";

const projectSchema = z.object({ id: z.string(), name: z.string() });
const pageSchema = z.object({
  project: projectSchema,
  repositoryUrl: z.string().nullable(),
  checkoutPath: z.string().nullable(),
  readme: z.object({ path: z.string(), content: z.string() }).nullable(),
  error: z.string().nullable(),
});
export type ProjectPageData = z.infer<typeof pageSchema>;

// The cards read Linear and the GitHub plugin here, on the server, so the app
// bundle carries no schema library. The shapes match what the adapters return.
const linearTeamSchema = z.object({ id: z.string(), key: z.string(), name: z.string(), color: z.string().nullable().optional() });
const linearIssueSchema = z.object({ id: z.string(), identifier: z.string(), title: z.string(), url: z.string().nullable(), stateName: z.string(), priorityLabel: z.string().nullable().optional() });
const linearGroupSchema = z.object({ key: z.string(), label: z.string(), count: z.number(), tone: z.string(), rows: z.array(linearIssueSchema) });
const linearViewSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unavailable"), message: z.string() }),
  z.object({ kind: z.literal("unbound"), workspaceName: z.string().nullable(), teams: z.array(linearTeamSchema), suggested: z.string().nullable() }),
  z.object({ kind: z.literal("bound"), workspaceName: z.string().nullable(), team: linearTeamSchema, sentence: z.string(), teams: z.array(linearTeamSchema) }),
]);
const linearSnapshotSchema = z.object({ project: linearViewSchema, groups: z.array(linearGroupSchema).nullable(), error: z.string().nullable() });
const pullRequestSchema = z.object({ repo: z.string(), number: z.number(), title: z.string(), author: z.string().nullable(), url: z.string(), updatedAt: z.string(), labels: z.array(z.string()) });
const githubViewSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("hidden") }),
  z.object({ kind: z.literal("error"), message: z.string() }),
  z.object({ kind: z.literal("ready"), repo: z.string(), lastSyncedAt: z.string().nullable(), pulls: z.array(pullRequestSchema), dependencies: z.array(pullRequestSchema) }),
]);
export type LinearSnapshot = z.infer<typeof linearSnapshotSchema>;
export type GitHubSnapshot = z.infer<typeof githubViewSchema>;

const projectIdInput = z.object({ projectId: z.string().min(1).max(200) });
const teamInput = z.object({ projectId: z.string().min(1).max(200), teamId: z.string().min(1).max(200) });

export const rpcContract = defineRpcContract({
  projects: { input: z.null(), output: z.array(projectSchema) },
  page: { input: projectIdInput, output: pageSchema },
  linear: { input: projectIdInput, output: linearSnapshotSchema },
  github: { input: projectIdInput, output: githubViewSchema },
  linearBind: { input: teamInput, output: z.object({ ok: z.boolean() }) },
  linearUnbind: { input: teamInput, output: z.object({ ok: z.boolean() }) },
});

export default function plugin(bb: BbPluginApi) {
  const plugins: PluginRpc = bb.sdk.plugins;

  async function page(projectId: string): Promise<ProjectPageData> {
    const project = await bb.sdk.projects.get({ projectId });
    const source = project.sources.find(source => source.isDefault) ?? project.sources[0];
    const result: ProjectPageData = {
      project: { id: project.id, name: project.name },
      repositoryUrl: repositoryUrl(project.gitRemoteUrl),
      checkoutPath: source?.path ?? null,
      readme: null,
      error: null,
    };
    if (!source) return { ...result, error: "This project has no checkout connected." };
    try {
      const routing = { projectId, hostId: source.hostId };
      const files = await bb.sdk.projects.files({ ...routing, query: "readme", limit: "200" });
      const path = selectReadme(files.files.map(file => file.path));
      if (!path) {
        if (files.truncated) result.error = "README search was incomplete. Try refreshing.";
        return result;
      }
      const file = await bb.sdk.projects.fileContent({ ...routing, path });
      if (file.contentEncoding !== "utf8") throw new Error("The README isn't a text file.");
      if (file.sizeBytes > 512_000) throw new Error("The README is too large to preview (500 KB maximum).");
      result.readme = { path, content: file.content };
    } catch (cause) {
      result.error = cause instanceof Error ? cause.message : "Couldn't read the project's README.";
    }
    return result;
  }

  async function linearSnapshot(projectId: string): Promise<LinearSnapshot> {
    const project = await loadLinearProject(projectId, plugins);
    if (project.kind !== "bound") return { project, groups: null, error: null };
    try {
      return { project, groups: await loadTeamIssues(project.team.key, plugins), error: null };
    } catch (cause) {
      return { project, groups: null, error: errorMessage(cause) };
    }
  }

  bb.rpc.register(rpcContract, {
    projects: async () => (await bb.sdk.projects.list()).map(({ id, name }) => ({ id, name })),
    page: ({ projectId }) => page(projectId),
    linear: ({ projectId }) => linearSnapshot(projectId),
    github: ({ projectId }) => loadGitHubProject(projectId, plugins),
    linearBind: async ({ projectId, teamId }) => {
      await setProjectTeam(projectId, { bind: teamId }, plugins);
      return { ok: true };
    },
    linearUnbind: async ({ projectId, teamId }) => {
      await setProjectTeam(projectId, { unbind: teamId }, plugins);
      return { ok: true };
    },
  });
  bb.cli.register({
    name: "project-page",
    summary: "Read a project's homepage",
    commands: [{ name: "show", summary: "Read project metadata and README", usage: "bb project-page show <project-id>" }],
    async run(argv) {
      if (argv[0] !== "show" || argv.length !== 2) return { exitCode: 1, stderr: "Usage: bb project-page show <project-id>" };
      return { exitCode: 0, stdout: JSON.stringify(await page(argv[1])) };
    },
  });
}
