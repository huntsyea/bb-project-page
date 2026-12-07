// Pure PR helpers shared by the server adapter and the card. This module must
// stay free of zod and of server-only imports: the browser bundle imports it.
export type PullRequest = {
  repo: string;
  number: number;
  title: string;
  author: string | null;
  url: string;
  updatedAt: string;
  labels: string[];
};

const DEPENDENCY_BOTS = new Set(["app/dependabot", "dependabot[bot]", "app/renovate", "renovate[bot]"]);

export const isDependencyUpdate = (pull: PullRequest) => pull.author !== null && DEPENDENCY_BOTS.has(pull.author);
export const authorName = (author: string | null) => author?.replace(/^app\//, "").replace(/\[bot\]$/, "") ?? "unknown";

/** The open PR whose title names a Linear issue, e.g. "ORI-65: …". */
export function pullForIssue(identifier: string, pulls: PullRequest[]): PullRequest | null {
  const pattern = new RegExp(`(^|[^A-Za-z0-9-])${identifier.replace(/[^A-Za-z0-9-]/g, "")}(?![0-9])`, "i");
  return pulls.find(pull => pattern.test(pull.title)) ?? null;
}
