import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { repositoryUrl, selectReadme } from "./project-data";
import { rpcContract, type ProjectPageData } from "./contract";

export default function plugin(bb: BbPluginApi) {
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
  bb.rpc.register(rpcContract, {
    projects: async () => (await bb.sdk.projects.list()).map(({ id, name }) => ({ id, name })),
    page: ({ projectId }) => page(projectId),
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
