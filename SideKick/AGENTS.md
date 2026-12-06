# SideKick editing notes

- Read `../docs/sidekick/PROJECT-GUIDE.md` for the architecture, dependency map, test baseline, and token-efficient workflow.
- Source of truth is `C:\Users\brian\Desktop\SideKick\`; this folder is the GitHub Pages deploy copy.
- `index.html` is markup only. App code is in `js/`: `js/main.js` is the core and the feature modules sit beside it. See `js/MODULES.md` for which file owns which feature, and open only that file. Collection modules (`js/collection-*.js`) and HTML markup are unchanged.
- Search exact symbols and inspect narrow ranges; avoid dumping all of `index.html` into AI context.
- Preserve existing behavior. Check ES-module imports/exports and classic-script/inline-handler `window` bridges explicitly.
- `collection-store.js` must not import the app entry point or Firebase SDK; its Firebase/user access is injected from `js/main.js`.
- `collection-list.js` depends only on `collection-store.js` plus injected app callbacks; keep the Friends read-only card-builder use compatible.
- `collection-editor.js` depends only on collection store/list plus injected app callbacks; do not import `js/main.js` or Firebase SDKs into the feature module.
- `collection-discovery.js` uses injected Firebase readers/editor/UPC callbacks; access Quagga via `window` and do not import Firebase SDKs.
- `collection-photo.js` owns photo state and crop/browser APIs; it must not import the editor or app entry. Keep editor/photo integration as injected callbacks.
- State is owned by one module; from another module change it with its `set_<name>(value)` setter (imports are read-only). New or renamed `js/` files must be imported from `js/main.js` and added to `PRECACHE` in `sw.js`.
- After JS changes, run `node --check` on each changed `js/*.js` file, inspect the diff, then run relevant guide smoke tests.
- Do not bump, copy, commit, or push a release unless the task requests deployment.
