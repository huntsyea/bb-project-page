---
name: project-page
description: Read a BB project's homepage metadata and README using the Project Page plugin.
---

Use `bb project-page show <project-id>` to read the project's name, repository URL, default checkout path, README, and any read error as bounded JSON. This command is read-only. It resolves files on the project's enrolled host through BB's SDK. The page is `/plugins/project-page/home/<project-id>` and opens when the user clicks a project title in the native sidebar.

README previews are limited to 500 KB. An absent README is distinct from an unavailable checkout. Refresh in the page to reread files. The plugin's title adapter uses host DOM hooks, so inspect `title-link.ts` if a BB sidebar update breaks title activation.

The page opens with a snapshot: counts for in-progress, up-next, and backlog Linear issues plus open PRs, then a Linear card and a Pull requests card, then the README. Each card appears only when its plugin is installed and the project is set up for it.

- **Linear:** shows the project's primary team, its in-progress issues, and the next five to-do issues, or a picker to link a team. The Linear plugin owns the binding (the page's `linear`, `linearBind`, and `linearUnbind` handlers call its `bindings`, `bind`, `unbind`, and `panel` RPC methods), so `bb linear bind <TEAM-KEY> --project <project-id>` and the page stay in sync. Switching teams is a single `bind`: Linear makes the new team primary and demotes the previous one to writable, so the old team stays linked. An issue whose identifier appears in an open PR title gets a `PR #n` chip.
- **Pull requests:** reads the built-in GitHub plugin's cache (`status` for the project's repo, `listItems` for open PRs). Dependabot and Renovate PRs are collapsed into a "dependency updates" row. Refresh the cache with `bb github sync`; if the card says gh isn't connected, run `gh auth login` and `bb plugin reload github`.

Adapters: `plugin-rpc.ts` (shared cross-plugin RPC call), `linear.ts`, `github.ts`. They run in `server.ts`, never in the page: the browser bundle imports only types, which keeps the schema library out of it. Check them if either plugin changes its RPC shapes.
