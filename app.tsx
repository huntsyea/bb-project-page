import { useEffect, useState } from "react";
import { definePluginApp, experimental_useRpcQuery, Markdown, UrlLink, useBbNavigate, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { rpcContract, type ProjectPageData } from "./contract";
import { mountProjectTitleLinks } from "./title-link";
import { GitHubCard, LinearCard, SnapshotStats, useGitHub, useLinear } from "./snapshot";
import "./app.css";

function ProjectTitleLinks() {
  const navigate = useBbNavigate();
  useEffect(() => mountProjectTitleLinks(document, projectId => navigate.toPluginPanel("home", { subPath: projectId })), [navigate]);
  return null;
}

function ProjectHome({ projectId, data, loading, revision, onRefresh }: { projectId: string; data: ProjectPageData | null; loading: boolean; revision: number; onRefresh: () => void }) {
  const navigate = useBbNavigate();
  const linear = useLinear(projectId, revision);
  const github = useGitHub(projectId, revision);
  const pulls = github?.kind === "ready" ? github.pulls : [];
  const noCheckout = data?.error === "This project has no checkout connected.";
  return <>
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="break-words text-2xl font-semibold tracking-tight">{data?.project.name ?? "Project"}</h1>
        {data?.repositoryUrl && <UrlLink className="mt-1 inline-block break-all text-sm text-muted-foreground hover:text-foreground" href={data.repositoryUrl}>{data.repositoryUrl.replace(/^https?:\/\//, "")}</UrlLink>}
      </div>
      <div className="flex gap-2">
        <button className="project-page-button" onClick={onRefresh} aria-label="Refresh project page">Refresh</button>
        <button className="project-page-button project-page-button-primary" onClick={() => navigate.toProject(projectId)}>New thread</button>
      </div>
    </header>
    <SnapshotStats linear={linear} github={github} />
    <div className="mb-8 grid gap-4">
      <LinearCard projectId={projectId} linear={linear} pulls={pulls} />
      <GitHubCard github={github} />
    </div>
    <section aria-label="Project README" className="min-w-0 border-t border-border pt-6">
      {loading && <p role="status" className="project-page-muted">Loading README…</p>}
      {data?.error && (noCheckout ? <p className="project-page-muted">No checkout connected, so there's no README to show.</p> : <p role="alert" className="text-sm text-destructive">{data.error}</p>)}
      {data?.readme ? <>
        <p className="project-page-footnote mb-4 mt-0">{data.readme.path}</p>
        <Markdown content={data.readme.content} />
      </> : data && !data.error && <p className="project-page-muted">No README found in this project.</p>}
    </section>
  </>;
}

// The page read is a plain RPC query: the SDK owns the shared cache, retries,
// staleness and refetch, so this component keeps only the snapshot revision.
function ProjectPanel({ projectId }: { projectId: string }) {
  const { data, error, isLoading, refetch } = experimental_useRpcQuery({ contract: rpcContract, method: "page", input: { projectId } });
  const [revision, bump] = useState(0);
  const refresh = () => { void refetch(); bump(value => value + 1); };
  return <>
    <ProjectHome projectId={projectId} data={data ?? null} loading={isLoading} revision={revision} onRefresh={refresh} />
    {error && <div role="alert" className="text-sm text-destructive"><p>{error.message}</p><button className="project-page-button mt-3" onClick={refresh}>Try again</button></div>}
  </>;
}

function ProjectList() {
  const navigate = useBbNavigate();
  const { data, error, isLoading, refetch } = experimental_useRpcQuery({ contract: rpcContract, method: "projects", input: null });
  return <>
    <div className="grid gap-2">
      {data?.map(project => <button key={project.id} className="project-page-choice" onClick={() => navigate.toPluginPanel("home", { subPath: project.id })}>{project.name}<span aria-hidden="true">↗</span></button>)}
      {!error && <p role="status" className="text-muted-foreground">{isLoading ? "Loading projects…" : data?.length === 0 ? "No projects to show." : ""}</p>}
    </div>
    {error && <div role="alert" className="text-sm text-destructive"><p>{error.message}</p><button className="project-page-button mt-3" onClick={() => void refetch()}>Try again</button></div>}
  </>;
}

// subPath arrives with each segment still percent-encoded; a project id is one segment.
function projectIdFrom(subPath: string): string {
  const segment = subPath.replace(/^\/+|\/+$/g, "");
  try { return decodeURIComponent(segment); } catch { return segment; }
}

function ProjectPage({ subPath }: PluginNavPanelProps) {
  const projectId = projectIdFrom(subPath);
  return <div data-project-page-id={projectId || undefined} className="project-page h-full min-h-0 overflow-y-auto">
    <div className="mx-auto w-full max-w-3xl px-5 py-6 md:px-8 md:py-8">
      {projectId ? <ProjectPanel projectId={projectId} /> : <ProjectList />}
    </div>
  </div>;
}

export default definePluginApp(app => {
  app.slots.experimental_appOverlay({ id: "project-title-links", component: ProjectTitleLinks });
  app.slots.navPanel({ id: "home", path: "home", title: "Project home", icon: "Folder", component: ProjectPage, experimental_hideFromNavigation: true });
});
