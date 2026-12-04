Three.js 0.170.0 (MIT), vendored from the `three@0.170.0` npm package.

- `three.module.min.js`: ES module renderer and core.
- `OrbitControls.js`: orbit, pan and zoom controls.
- `RoundedBoxGeometry.js`: softly rounded furniture geometry.
- `exporters/GLTFExporter.js`: exports the new furniture as standalone binary glTF assets.
- `loaders/GLTFLoader.js`: verifies and loads the standalone furniture exports (same 0.170.0 package).
- `utils/BufferGeometryUtils.js`: upstream geometry utilities from the same package.
- `LICENSE`: upstream MIT license.

These files are served locally. The import map in `index.html` resolves `three` to this directory.
