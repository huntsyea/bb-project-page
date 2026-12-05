import { z } from "zod";
import { errorMessage, isPluginUnavailable, type PluginRpc } from "./plugin-rpc";

// The Linear plugin (vburojevic/bb-plugin-linear) owns project↔team bindings.
const teamSchema = z.object({ id: z.string(), key: z.string(), name: z.string(), color: z.string().nullable().optional() });
export type LinearTeam = z.infer<typeof teamSchema>;
const projectBindingSchema = z.object({ projectId: z.string(), primary: teamSchema.nullable(), sentence: z.string() });
const bindingsSchema = z.object({
  workspaceName: z.string().nullable(),
  bound: z.array(projectBindingSchema),
  unbound: z.array(projectBindingSchema.extend({ offers: z.array(z.object({ team: teamSchema, reason: z.string() })) })),
  teams: z.array(teamSchema),
});
const issueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  url: z.string().nullable(),
  stateName: z.string(),
  priorityLabel: z.string().nullable().optional(),
});
export type LinearIssue = z.infer<typeof issueSchema>;
const groupSchema = z.object({ key: z.string(), label: z.string(), count: z.number(), tone: z.string(), rows: z.array(issueSchema) });
export type LinearGroup = z.infer<typeof groupSchema>;
const panelSchema = z.object({
  state: z.union([
    z.object({ kind: z.literal("rows"), groups: z.array(groupSchema) }),
    z.object({ kind: z.string() }).loose(),
  ]),
});
const resultSchema = z.object({ ok: z.boolean(), message: z.string().nullable() });

export type LinearProject =
  | { kind: "unavailable"; message: string }
  | { kind: "unbound"; workspaceName: string | null; teams: LinearTeam[]; suggested: string | null }
  | { kind: "bound"; workspaceName: string | null; team: LinearTeam; sentence: string; teams: LinearTeam[] };

export function projectBinding(raw: unknown, projectId: string): LinearProject {
  const view = bindingsSchema.parse(raw);
  const bound = view.bound.find(row => row.projectId === projectId && row.primary);
  if (bound?.primary) return { kind: "bound", workspaceName: view.workspaceName, team: bound.primary, sentence: bound.sentence, teams: view.teams };
  const unbound = view.unbound.find(row => row.projectId === projectId);
  return { kind: "unbound", workspaceName: view.workspaceName, teams: view.teams, suggested: unbound?.offers[0]?.team.id ?? null };
}

export async function loadLinearProject(projectId: string, rpc: PluginRpc): Promise<LinearProject> {
  try {
    return projectBinding(await rpc.callRpc({ pluginId: "linear", method: "bindings", input: null, outputSchema: bindingsSchema }), projectId);
  } catch (cause) {
    if (isPluginUnavailable(cause)) return { kind: "unavailable", message: errorMessage(cause) };
    throw cause;
  }
}

/** Open issues for one bound team, grouped by workflow state, most active states first. */
export async function loadTeamIssues(teamKey: string, rpc: PluginRpc): Promise<LinearGroup[]> {
  const view = await rpc.callRpc({ pluginId: "linear", method: "panel", input: { team: teamKey }, outputSchema: panelSchema });
  if (view.state.kind !== "rows" || !("groups" in view.state)) return [];
  const order = ["started", "unstarted", "triage", "backlog"];
  const rank = (tone: string) => { const index = order.indexOf(tone); return index === -1 ? order.length : index; };
  const closed = new Set(["completed", "canceled", "duplicate"]);
  return (view.state.groups as LinearGroup[]).filter(group => !closed.has(group.tone)).sort((a, b) => rank(a.tone) - rank(b.tone));
}

export async function setProjectTeam(projectId: string, next: { bind: string } | { unbind: string }, rpc: PluginRpc) {
  const result = "bind" in next
    ? await rpc.callRpc({ pluginId: "linear", method: "bind", input: { projectId, teamId: next.bind, role: "primary" }, outputSchema: resultSchema })
    : await rpc.callRpc({ pluginId: "linear", method: "unbind", input: { projectId, teamId: next.unbind }, outputSchema: resultSchema });
  if (!result.ok) throw new Error(result.message ?? "Linear didn't accept the change.");
}
