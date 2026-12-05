import { useEffect, useState, type ReactNode } from "react";
import { UrlLink, useSdk } from "@get-bb/plugin-sdk/app";
import { authorName, loadGitHubProject, pullForIssue, type GitHubProject, type PullRequest } from "./github";
import { loadLinearProject, loadTeamIssues, setProjectTeam, type LinearGroup, type LinearIssue, type LinearProject } from "./linear";
import { errorMessage, relativeTime } from "./plugin-rpc";

const UP_NEXT_LIMIT = 5;
const PULL_LIMIT = 6;

export type LinearState = { project: LinearProject | null; groups: LinearGroup[] | null; error: string | null; reload: () => void };

export function useLinear(projectId: string, revision: number): LinearState {
  const sdk = useSdk();
  const [project, setProject] = useState<LinearProject | null>(null);
  const [groups, setGroups] = useState<LinearGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, bump] = useState(0);
  useEffect(() => {
    let current = true;
    setProject(null); setGroups(null); setError(null);
    loadLinearProject(projectId, sdk.plugins).then(async result => {
      if (!current) return;
      setProject(result);
      if (result.kind === "bound") {
        const issues = await loadTeamIssues(result.team.key, sdk.plugins);
        if (current) setGroups(issues);
      }
    }).catch(cause => { if (current) setError(errorMessage(cause)); });
    return () => { current = false; };
  }, [projectId, revision, reloads, sdk]);
  return { project, groups, error, reload: () => bump(value => value + 1) };
}

export function useGitHub(projectId: string, revision: number): GitHubProject | null {
  const sdk = useSdk();
  const [state, setState] = useState<GitHubProject | null>(null);
  useEffect(() => {
    let current = true;
    setState(null);
    loadGitHubProject(projectId, sdk.plugins).then(result => { if (current) setState(result); });
    return () => { current = false; };
  }, [projectId, revision, sdk]);
  return state;
}

const countTones = (groups: LinearGroup[], tones: string[]) => groups.filter(group => tones.includes(group.tone)).reduce((sum, group) => sum + group.count, 0);

export function SnapshotStats({ linear, github }: { linear: LinearState; github: GitHubProject | null }) {
  const groups = linear.project?.kind === "bound" ? linear.groups : null;
  const tiles: { label: string; value: number | null; detail?: string }[] = [];
  if (linear.project?.kind === "bound") {
    tiles.push({ label: "In progress", value: groups && countTones(groups, ["started"]) });
    tiles.push({ label: "Up next", value: groups && countTones(groups, ["unstarted", "triage"]) });
    tiles.push({ label: "Backlog", value: groups && countTones(groups, ["backlog"]) });
  }
  if (github?.kind === "ready") {
    tiles.push({ label: "Open PRs", value: github.pulls.length, detail: github.dependencies.length ? `+${github.dependencies.length} deps` : undefined });
  }
  if (tiles.length === 0) return null;
  return <dl className="project-page-stats mb-6">
    {tiles.map(tile => <div key={tile.label} className="project-page-stat">
      <dt>{tile.label}</dt>
      <dd>{tile.value ?? "–"}{tile.detail && <span>{tile.detail}</span>}</dd>
    </div>)}
  </dl>;
}

function Card({ title, meta, actions, children }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return <section className="project-page-card">
    <header className="project-page-card-header">
      <h2>{title}{meta && <span className="project-page-card-meta">{meta}</span>}</h2>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </header>
    {children}
  </section>;
}

function Row({ lead, title, href, trailing, tone }: { lead: string; title: string; href: string | null; trailing?: ReactNode; tone?: string }) {
  return <li className="project-page-row">
    {tone && <span className="project-page-tone" data-tone={tone} aria-hidden="true" />}
    <span className="project-page-row-lead">{lead}</span>
    {href ? <UrlLink className="project-page-row-title" href={href}>{title}</UrlLink> : <span className="project-page-row-title">{title}</span>}
    {trailing && <span className="project-page-row-trailing">{trailing}</span>}
  </li>;
}

function IssueRow({ issue, tone, pulls, showState }: { issue: LinearIssue; tone: string; pulls: PullRequest[]; showState: boolean }) {
  const pull = pullForIssue(issue.identifier, pulls);
  return <Row lead={issue.identifier} title={issue.title} href={issue.url} tone={tone} trailing={<>
    {pull && <UrlLink className="project-page-chip" href={pull.url}>PR #{pull.number}</UrlLink>}
    {showState && <span>{issue.stateName}</span>}
  </>} />;
}

export function LinearCard({ projectId, linear, pulls }: { projectId: string; linear: LinearState; pulls: PullRequest[] }) {
  const { project, groups } = linear;
  const [choice, setChoice] = useState("");
  const sdk = useSdk();
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The reload after a change replaces `project`, so this effect must not clear
  // an error the change reported; `change()` clears it when the next one starts.
  useEffect(() => {
    setChanging(false);
    setChoice(project?.kind === "unbound" ? project.suggested ?? project.teams[0]?.id ?? "" : project?.kind === "bound" ? project.team.id : "");
  }, [project]);
  if (project?.kind === "unavailable") return null;
  async function change(next: { bind: string } | { unbind: string }) {
    setBusy(true); setError(null);
    const previous = project?.kind === "bound" && "bind" in next && project.team.id !== next.bind ? project.team.id : null;
    try {
      // Bind before unbinding: a refused bind leaves the current team in place.
      await setProjectTeam(projectId, next, sdk.plugins);
      if (previous) {
        try {
          await setProjectTeam(projectId, { unbind: previous }, sdk.plugins);
        } catch (cause) {
          setError(`Linked the new team, but couldn't unlink the old one: ${errorMessage(cause)}`);
        }
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      // Reload either way so the card shows the binding Linear actually stores.
      setBusy(false);
      linear.reload();
    }
  }
  const bound = project?.kind === "bound" ? project : null;
  const picker = project && (project.kind === "unbound" || changing) && <div className="flex flex-wrap items-center gap-2">
    <select aria-label="Linear team" className="project-page-select" value={choice} disabled={busy || project.teams.length === 0} onChange={event => setChoice(event.target.value)}>
      {project.teams.length === 0 && <option value="">No Linear teams visible</option>}
      {project.teams.map(team => <option key={team.id} value={team.id}>{team.name} ({team.key})</option>)}
    </select>
    <button className="project-page-button" disabled={busy || !choice || bound?.team.id === choice} onClick={() => change({ bind: choice })}>{busy ? "Saving…" : "Link team"}</button>
    {changing && bound && <>
      <button className="project-page-button" disabled={busy} onClick={() => change({ unbind: bound.team.id })}>Unlink</button>
      <button className="project-page-text-button" disabled={busy} onClick={() => setChanging(false)}>Cancel</button>
    </>}
  </div>;
  const active = groups?.filter(group => group.tone === "started") ?? [];
  const next = groups?.filter(group => group.tone === "unstarted" || group.tone === "triage") ?? [];
  const upNext = next.flatMap(group => group.rows.map(issue => ({ issue, tone: group.tone }))).slice(0, UP_NEXT_LIMIT);
  const total = groups?.reduce((sum, group) => sum + group.count, 0) ?? 0;
  const message = linear.error ?? error;
  return <Card
    title="Linear"
    meta={bound ? <><span className="project-page-team-dot" style={{ background: bound.team.color ?? "var(--muted-foreground)" }} aria-hidden="true" />{bound.team.name} · {bound.team.key}</> : project?.workspaceName}
    actions={bound && !changing && <>
      <a className="project-page-text-button" href={`/plugins/linear/linear/t/${encodeURIComponent(bound.team.key)}`}>Open</a>
      <button className="project-page-text-button" onClick={() => setChanging(true)}>Change</button>
    </>}
  >
    {!project && !linear.error && <p role="status" className="project-page-muted">Loading…</p>}
    {project?.kind === "unbound" && <p className="project-page-muted mb-3">Link a Linear team to see its work here. New issues from this project go to that team.</p>}
    {picker}
    {bound && !changing && (groups === null ? <p role="status" className="project-page-muted">Loading issues…</p> : total === 0 ? <p className="project-page-muted">No open issues.</p> : <>
      <h3 className="project-page-subhead">In progress</h3>
      {active.length === 0 ? <p className="project-page-muted mb-3">Nothing in progress.</p> : <ul className="mb-3">
        {active.flatMap(group => group.rows.map(issue => <IssueRow key={issue.id} issue={issue} tone={group.tone} pulls={pulls} showState={active.length > 1} />))}
      </ul>}
      {upNext.length > 0 && <>
        <h3 className="project-page-subhead">Up next</h3>
        <ul>{upNext.map(({ issue, tone }) => <IssueRow key={issue.id} issue={issue} tone={tone} pulls={pulls} showState={false} />)}</ul>
      </>}
    </>)}
    {message && <p role="alert" className="mt-2 text-sm text-destructive">{message}</p>}
  </Card>;
}

export function GitHubCard({ github }: { github: GitHubProject | null }) {
  const [showDependencies, setShowDependencies] = useState(false);
  if (github?.kind === "hidden") return null;
  const ready = github?.kind === "ready" ? github : null;
  // `lastSyncedAt` is already validated: an unparseable stored time is null.
  const synced = ready?.lastSyncedAt ? relativeTime(ready.lastSyncedAt) : null;
  const pullRow = (pull: PullRequest) => <Row key={pull.number} lead={`#${pull.number}`} title={pull.title} href={pull.url}
    trailing={`${authorName(pull.author)} · ${relativeTime(pull.updatedAt)}`} />;
  return <Card
    title="Pull requests"
    meta={ready?.repo}
    actions={ready && <UrlLink className="project-page-text-button" href={`https://github.com/${ready.repo}/pulls`}>Open</UrlLink>}
  >
    {!github && <p role="status" className="project-page-muted">Loading…</p>}
    {github?.kind === "error" && <p role="alert" className="text-sm text-destructive">{github.message}</p>}
    {ready && (ready.pulls.length === 0 && ready.dependencies.length === 0 ? <p className="project-page-muted">No open pull requests.</p> : <>
      {ready.pulls.length > 0 && <ul>{ready.pulls.slice(0, PULL_LIMIT).map(pullRow)}</ul>}
      {ready.pulls.length > PULL_LIMIT && <p className="project-page-muted mt-1">+{ready.pulls.length - PULL_LIMIT} more</p>}
      {ready.dependencies.length > 0 && <>
        <button className="project-page-disclosure" aria-expanded={showDependencies} onClick={() => setShowDependencies(value => !value)}>
          <span aria-hidden="true">{showDependencies ? "▾" : "▸"}</span> {ready.dependencies.length} dependency update{ready.dependencies.length === 1 ? "" : "s"}
        </button>
        {showDependencies && <ul>{ready.dependencies.map(pullRow)}</ul>}
      </>}
    </>)}
    {synced && <p className="project-page-footnote">Synced {synced === "now" ? "just now" : `${synced} ago`}</p>}
  </Card>;
}
