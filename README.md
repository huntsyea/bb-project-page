# Project Page

Click a project's name in BB's sidebar to open its homepage. That project title carries the selected state; there is no separate Project home item in the top navigation. The chevron still expands and collapses threads. The homepage shows the checkout's README, a repository link when configured, and a New thread button.

## Install

Requires BB 0.51.0 or later with Plugin SDK 0.6.216 or later, plus Node.js and npm for Git installation.

```sh
bb plugin install https://github.com/jem-computer/bb-project-page
```

Click any project title after installation. Disable or remove Project Page in BB's plugin settings to restore the original sidebar behavior.

## Development

```sh
npm ci --include=dev
npm run check
bb plugin build
bb plugin install .
```

`npm run check` runs the typecheck, the tests, and `bb plugin types --check`.

The plugin uses BB's public SDK for project reads, navigation, and Markdown rendering. It doesn't register a replacement thread list. A small app overlay enhances the existing project-title element using `data-sidebar-project-id` and `data-sidebar="group-label"`. The page is a plugin route kept out of navigation by the SDK's `experimental_hideFromNavigation`, so only a project title opens it. Those DOM hooks are not a versioned title slot; a BB sidebar markup change may require updating `title-link.ts`. Disabling the plugin restores all attributes and removes its listeners and observer.

README reads use the project's default source and its enrolled host, so remote browser clients don't need local filesystem access. Root README files take priority over `.github/README` and `docs/README`; Markdown, plain text, and extensionless files are supported. The preview caps at 500 KB. Refresh rereads the checkout. No files, threads, or repository metadata are changed.

Open `/plugins/project-page/home/<project-id>` directly or click its title in the sidebar. `bb project-page show <project-id>` returns the same read-only data as JSON.

Relative README links and images currently use BB's default Markdown routing; resolving them against the project checkout is not implemented yet.

## License

MIT.
