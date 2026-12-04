# Third-party notices

Barden's MIT license applies to its original code and included self-produced assets. Third-party components retain their own licenses.

| Component | Use | License / notice |
| --- | --- | --- |
| Three.js 0.170.0 | 3D renderer, controls, glTF loading/export | MIT, [vendor/three/LICENSE](vendor/three/LICENSE) |
| Capacitor 7.6.11 | Web/native runtime and iOS bridge | MIT, [vendor/capacitor/LICENSE](vendor/capacitor/LICENSE); npm and Swift dependencies include their notices |
| Zlibrary-API | Pinned, unmodified Python client | MIT, [server/vendor/zlibrary/LICENSE](server/vendor/zlibrary/LICENSE), [upstream record](server/vendor/zlibrary/UPSTREAM.md) |
| NeteaseCloudMusicApi | Protocol adaptation in the native music client | MIT, [assets/licenses/NeteaseCloudMusicApi.txt](assets/licenses/NeteaseCloudMusicApi.txt) |
| @neteasecloudmusicapienhanced/api 4.41.1 | Optional Node music service | MIT, installed from npm; [upstream](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced) |
| qrcode 1.5.4 | Login QR generation in the Node service | MIT, installed from npm |
| requests and its dependencies | Python HTTP transport | Respective dependency licenses, installed using `server/requirements.lock.txt` |
| Playwright | Development and browser tests | Apache-2.0, installed from npm; not bundled in the app |

The lockfiles record dependencies and versions; each installed package retains its license. The repository does not vendor `node_modules` or a Python virtual environment.

Furniture meshes and procedural textures are defined in this project's model modules. Their generic Nordic design direction is not an affiliation with or endorsement by IKEA. Some decorative raster assets and the icon were generated with AI; the Apollo sprite records its generation metadata in `assets/shelf-decor/refined/imagegen-apollo.json`.

Third-party book covers, books, music, videos, service trademarks, and user-uploaded photos are not relicensed by this repository. No personal library or authenticated session is included.

## Known dependency issue (2026-12-04)

`npm audit` reports four high-severity dependency entries in the optional music package, originating from `basic-ftp` through `get-uri` → `pac-proxy-agent` → the upstream API package. No automatic fix was available in the pinned upstream dependency tree at release preparation. Barden does not expose FTP operations or pass user-controlled proxy options to that client; the package is optional and its service binds to loopback. This limits the relevant paths but is not a claim that the dependency is vulnerability-free. Recheck the upstream package before exposing or extending this service.
