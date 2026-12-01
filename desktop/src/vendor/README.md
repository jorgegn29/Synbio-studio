# Renderer vendor files

`src/index.html` and `src/panels/app.js` load these paths:

- `vendor/xterm.js`, `vendor/xterm.css`, `vendor/xterm-addon-fit.js`
- `vendor/chart.umd.js`
- `vendor/three.min.js` (built from `three/build/three.module.js`; three 0.180.0 does not ship `three.min.js`)
- `vendor/3dmol.min.js`
- `vendor/monaco-editor/min/vs/loader.js`

The v1.1.0 installer contained those built files. They are third-party packages already named in `desktop/package.json` (`xterm`, `xterm-addon-fit`, `chart.js`, `three`, `3dmol`, `monaco-editor`). This repository does not commit the built copies.

From `desktop/`:

```bash
npm install
npm run stage-vendor
```

`npm run stage-vendor` copies the package builds into `src/vendor/`. Those copies are gitignored.

ProteinMPNN lives in `proteinmpnn/`. Its Python sources are committed. The checkpoint `vanilla_model_weights/v_48_020.pt` is not. See `proteinmpnn/README.md`.
