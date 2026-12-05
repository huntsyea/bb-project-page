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
exactly `0.6.216` and sits in `dependencies`: the app imports `rpcContract` as a
value for its live RPC reads, so a Git install (which omits dev dependencies)
must install the SDK too, and `bb plugin types --check` requires it there.
`bb plugin types` also moved the type-only packages BB shims at runtime
(`@pierre/diffs`, the `@radix-ui/*` packages, `tailwind-merge`) to the versions
this host provides; those stay in `devDependencies`. `npm run check` runs the
typecheck, the tests and `bb plugin types --check`.

## Our changes

| Change | Main files |
|---|---|
| The homepage opens with a snapshot of the project's work: stat tiles, a Linear card with the project's bound team (or a picker to link one) and its in-progress plus next five issues, and a Pull requests card from the GitHub plugin's cache with dependency-bot updates collapsed. An issue identifier in an open PR title gets a `PR #n` chip. | `snapshot.tsx`, `linear.ts`, `github.ts`, `plugin-rpc.ts`, `app.css`, `skills/project-page/SKILL.md` |
| The current project's sidebar title carries the selected state while its homepage is open, and the mobile drawer closes through its native toggle after a title opens the page. | `title-link.ts`, `app.css` |
| The homepage route is registered with `experimental_hideFromNavigation`, so it has no sidebar, More or command-palette entry; only a project title opens it. This replaced CSS that matched BB's internal navigation item attributes. | `app.tsx`, `app.css` |
| The page read and the project list are live RPC reads (`experimental_useRpcQuery`) instead of an effect plus hand-rolled loading, error and revision state. | `app.tsx` |
| `subPath` is decoded per segment before use, as SDK 0.6 documents; the panel's one segment is a project id. | `app.tsx` |
| Frontend tests render the panel through `@get-bb/plugin-sdk/testing/app`: the hidden registration, a rendered homepage, the retry on a failed read, and the decoded project id. | `app.test.tsx` |

Keep the plugin id `project-page`: the CLI (`bb project-page show`) and the
`/plugins/project-page/home/<project-id>` route are part of it. The Linear and
GitHub adapters call those plugins' own host RPC routes, because cross-plugin RPC
is not a public API; a change there breaks the cards, not the page.

## BBP-85 SDK 0.6.216 upgrade — 2026-12-05

The candidate is `sync/BBP-85`, cut from `main` at `923459e`. Its first commit,
`635034a`, records the uncommitted work that was live in the install checkout, so
the upgrade itself starts from a committed tree.

Baseline on the unchanged worktree: `npm run typecheck` passed, `npm test` passed
5 files / 22 tests, `bb plugin build` passed, `bb plugin types --check` failed on
the 0.5.9 pin. After the repin: typecheck passes, `npm test` passes 6 files / 26
tests, `bb plugin build` passes, `bb plugin types --check` passes.

The 0.5.9 → 0.6.216 repin broke nothing in this plugin: it used no removed or
renamed member. The adoptions are the hidden route (which removed a CSS hack the
README had documented as a workaround) and the live RPC reads (which removed the
effect, three `useState`s and the refresh counter from the page component). The
live reads need the contract as a runtime value in the app, so `bb plugin types`
moved `@get-bb/plugin-sdk` from `devDependencies` to `dependencies`; the check
fails otherwise, and Git installs skip dev dependencies. The app bundle is built
from that same install either way: the measured `dist/app.js` grew by 868 bytes
(214591 → 215459) and `dist/server.js` did not change. It grows because
`app.tsx` imports `rpcContract` as a value instead of a type, which also pulls
the server module's unused `page` function into the app bundle.
`defineRpcContract` itself is inlined by the build, and `dist/app.meta.json`
still lists only `jsxRuntime`, `pluginSdkApp` and `react`, so the app loads no
backend SDK code at runtime. Moving the contract to its own module would avoid
the dead code at the cost of splitting an upstream file, so it was left alone.

## Taking an upstream update

`upstream` is not pushed to and no upstream contact is made from this fork. When
merging a release, keep the table above, then re-check that the DOM hooks in
`title-link.ts` still match BB's sidebar markup and that the Linear and GitHub
RPC shapes the adapters parse have not changed.
