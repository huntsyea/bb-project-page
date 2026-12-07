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
| The page read, the project list and both cards read through the plugin's own RPC (`useRpc().call`) with type-only imports, so the browser bundle carries no schema library: `dist/app.js` is 18,662 bytes with no zod, against 10,567 on `main` before this work. | `app.tsx`, `snapshot.tsx` |
| `subPath` is decoded per segment before use, as SDK 0.6 documents; the panel's one segment is a project id. | `app.tsx` |
| The RPC contract lives in `server.ts`: `projects`, `page`, and the card reads `linear` and `github` plus the writes `linearBind` and `linearUnbind`. The app imports it type-only, so the SDK stays a dev dependency and the browser never loads the contract, zod or the adapters. | `server.ts`, `app.tsx`, `snapshot.tsx` |
| The cards' server handlers read Linear and the GitHub plugin through `bb.sdk.plugins.callRpc` with their own output schemas, so bb owns the host route, auth and response envelope. A plugin that isn't installed or running still hides its card, recognised by the `plugin_not_found`/`plugin_not_running` code. | `server.ts`, `plugin-rpc.ts`, `linear.ts`, `github.ts` |
| Switching a project's Linear team is one `bind`: Linear makes the new team primary and demotes the previous one to writable, and the card sends no follow-up unbind, so it can never remove a binding another client restored. A refused bind leaves the current team in place; the card reloads the binding after any outcome and keeps the failure message through that reload. | `snapshot.tsx`, `server.ts` |
| An unparseable GitHub sync time is dropped, so the card shows no sync label instead of failing to render. | `github.ts`, `snapshot.tsx` |
| The project panel and both cards are keyed by project id, so page data, the reload counter and callback, a refusal message and the dependency disclosure all belong to one project: a switch shows none of the previous project's page, and a write that lands after it cannot re-read or close anything on the next one. A reload of the same project still keeps its message. | `app.tsx` |
| The README loading line follows the read's own pending state, so a failed read shows the error and retry only. | `app.tsx` |
| Frontend tests render the panel through `@get-bb/plugin-sdk/testing/app` with the contract: the hidden registration, a rendered homepage, the retry on a failed read with no loading line, the decoded project id, a card with no usable sync time, one bind and no unlink for a switch, a refused bind, and no error carried into the next project. | `app.test.tsx` |

Keep the plugin id `project-page`: the CLI (`bb project-page show`) and the
`/plugins/project-page/home/<project-id>` route are part of it. The Linear and
GitHub adapters depend on those plugins' RPC method names, inputs and result
shapes (`bindings`, `bind`, `unbind`, `panel`; `status`, `listItems`); a change
there breaks the cards, not the page. `linearBind` and `linearUnbind` are ours
and are only called by this page.

## BBP-85 SDK 0.6.216 upgrade — 2026-12-05

The candidate is `sync/BBP-85`, cut from `main` at `923459e`. Its first commit,
`635034a`, records the uncommitted work that was live in the install checkout, so
the upgrade itself starts from a committed tree.

Baseline on the unchanged worktree: `npm run typecheck` passed, `npm test` passed
5 files / 22 tests, `bb plugin build` passed, `bb plugin types --check` failed on
the 0.5.9 pin. Now: typecheck passes, `npm test` passes 6 files / 35 tests,
`bb plugin build` passes, `bb plugin types --check` passes, and `npm ci` from an
empty `node_modules` passes with `zod` as the only non-dev package.

The 0.5.9 → 0.6.216 repin broke nothing in this plugin: it used no removed or
renamed member. The adoptions are the hidden route and the SDK's cross-plugin
caller, now used by the cards' server handlers.

Bundle sizes matter here: `dist/app.js` is 18,662 bytes with no zod bytes and no
chunks, against 10,567 bytes on `main`. The difference is the snapshot cards'
UI and helpers; the schema library stays on the server, where `dist/server.js`
grew to 214,340 bytes. `dist/app.meta.json` lists only `jsxRuntime`,
`pluginSdkApp` and `react`, so the app loads no backend SDK code at runtime.

The page reads through the plugin's own RPC rather than the SDK's read cache:
there is no polling, no shared cache, and no reconnect-triggered refresh. Refresh
bumps a local revision, which re-reads the page and remounts the Linear and
GitHub reads. Those two clear their own state during a re-read, so pressing
Refresh keeps the README and briefly empties the cards. The hidden-route flag
also keeps the panel out of the command palette, not just the sidebar and More
menu.

## Taking an upstream update

`upstream` is not pushed to and no upstream contact is made from this fork. When
merging a release, keep the table above, then re-check that the DOM hooks in
`title-link.ts` still match BB's sidebar markup and that the Linear and GitHub
RPC shapes the adapters parse have not changed.
