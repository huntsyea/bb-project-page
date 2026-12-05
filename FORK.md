# Fork notes

Local fork of [jem-computer/bb-project-page](https://github.com/jem-computer/bb-project-page).
`main` is our branch, pushed to `origin` ([huntsyea/bb-project-page](https://github.com/huntsyea/bb-project-page)).
The `upstream` remote is fetch-only by policy: never push to it.

- **Base:** upstream `v0.1.0` at `923459e`
- **Installed in BB from:** `/Users/huntsyea/Dev/bb-plugins/bb-plugin-project-page`, on `main`, at `923459e` plus the uncommitted work recorded in `635034a`
- **Prepared candidate:** `sync/BBP-85`. Nothing in this preparation is installed, built in the install checkout, or reloaded.

## Current requirements — 2026-12-05

`package.json` requires BB `>=0.51.0` and Plugin SDK `>=0.6.216` (BBP-85; BB 0.51.0
ships that SDK). The README now states the same two minimums. The SDK pin is
exactly `0.6.216` in `devDependencies`, with the type-only packages BB shims at
runtime (`@pierre/diffs`, the `@radix-ui/*` packages, `tailwind-merge`) at the
versions this host provides. Neither entry imports the bare `@get-bb/plugin-sdk`
at runtime (the app entry is the shimmed `@get-bb/plugin-sdk/app`): `contract.ts`
and the adapters take it type-only, which is what keeps the SDK a dev dependency
and `zod` the only production one. `npm run check` runs the
typecheck, the tests and `bb plugin types --check`.

## Our changes

| Change | Main files |
|---|---|
| The homepage opens with a snapshot of the project's work: stat tiles, a Linear card with the project's bound team (or a picker to link one) and its in-progress plus next five issues, and a Pull requests card from the GitHub plugin's cache with dependency-bot updates collapsed. An issue identifier in an open PR title gets a `PR #n` chip. | `snapshot.tsx`, `linear.ts`, `github.ts`, `plugin-rpc.ts`, `app.css`, `skills/project-page/SKILL.md` |
| The current project's sidebar title carries the selected state while its homepage is open, and the mobile drawer closes through its native toggle after a title opens the page. | `title-link.ts`, `app.css` |
| The homepage route is registered with `experimental_hideFromNavigation`, so it has no sidebar, More or command-palette entry; only a project title opens it. This replaced CSS that matched BB's internal navigation item attributes. | `app.tsx`, `app.css` |
| The page read and the project list are live RPC reads (`experimental_useRpcQuery`) instead of an effect plus hand-rolled loading, error and revision state. | `app.tsx` |
| `subPath` is decoded per segment before use, as SDK 0.6 documents; the panel's one segment is a project id. | `app.tsx` |
| The RPC schemas live in `contract.ts`, shared by the server registration and the app's query hook. It imports the SDK type-only and types the contract with `satisfies PluginRpcContract`, so the app never loads SDK code and the SDK stays a dev dependency. | `contract.ts`, `server.ts`, `app.tsx` |
| The Linear and GitHub cards read the other plugins through `useSdk().plugins.callRpc` with their own output schemas; bb owns the host route, auth and response envelope. A plugin that isn't installed or running still hides its card, recognised by the `plugin_not_found`/`plugin_not_running` code. | `plugin-rpc.ts`, `linear.ts`, `github.ts`, `snapshot.tsx` |
| Switching a project's Linear team binds the new team before unlinking the old one, so a refused bind leaves the current team in place; the card reloads the binding after any outcome and keeps the failure message through that reload. | `snapshot.tsx` |
| An unparseable GitHub sync time is dropped, so the card shows no sync label instead of failing to render. | `github.ts`, `snapshot.tsx` |
| The README loading line follows the page query's `isLoading`, so a failed read shows the error and retry only. | `app.tsx` |
| Frontend tests render the panel through `@get-bb/plugin-sdk/testing/app`: the hidden registration, a rendered homepage, the retry on a failed read with no loading line, the decoded project id, an unparseable sync time, and both Linear switch orders. | `app.test.tsx` |

Keep the plugin id `project-page`: the CLI (`bb project-page show`) and the
`/plugins/project-page/home/<project-id>` route are part of it. The Linear and
GitHub adapters depend on those plugins' RPC method names, inputs and result
shapes (`bindings`, `bind`, `unbind`, `panel`; `status`, `listItems`); a change
there breaks the cards, not the page.

## BBP-85 SDK 0.6.216 upgrade — 2026-12-05

The candidate is `sync/BBP-85`, cut from `main` at `923459e`. Its first commit,
`635034a`, records the uncommitted work that was live in the install checkout, so
the upgrade itself starts from a committed tree.

Baseline on the unchanged worktree: `npm run typecheck` passed, `npm test` passed
5 files / 22 tests, `bb plugin build` passed, `bb plugin types --check` failed on
the 0.5.9 pin. Now: typecheck passes, `npm test` passes 6 files / 30 tests,
`bb plugin build` passes, `bb plugin types --check` passes, and `npm ci` from an
empty `node_modules` passes with `zod` as the only non-dev package.

The 0.5.9 → 0.6.216 repin broke nothing in this plugin: it used no removed or
renamed member. The adoptions are the hidden route, the live RPC reads, the SDK's
cross-plugin caller and the shared contract module. `dist/app.js` is 215396 bytes
and `dist/server.js` 208401; `dist/app.meta.json` lists only `jsxRuntime`,
`pluginSdkApp` and `react`, so the app loads no backend SDK code at runtime.

Two behaviours of the live reads are worth knowing, because they are easy to
read as bugs. The SDK's read cache is shared and fresh for two seconds with no
polling: a read refetches when it is invalidated, when the plugin reconnects, or
when a focus/online event finds it stale while BB's realtime connection is down.
Separately, the page's Refresh button still bumps a local revision, which
re-reads the page through `refetch` and also remounts the Linear and GitHub
reads. Those two clear their own state during a re-read, so pressing Refresh
keeps the README and briefly empties the cards. The hidden-route flag also keeps
the panel out of the command palette, not just the sidebar and More menu.

## Taking an upstream update

`upstream` is not pushed to and no upstream contact is made from this fork. When
merging a release, keep the table above, then re-check that the DOM hooks in
`title-link.ts` still match BB's sidebar markup and that the Linear and GitHub
RPC shapes the adapters parse have not changed.
