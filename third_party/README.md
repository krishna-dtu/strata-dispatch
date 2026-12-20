# Source inventory

The application uses the sources in `sources.tar.gz` and the browser assets in `web/vendor`. The default native build and launch work offline with an installed compiler toolchain. The prebuilt React client is in `web/app.js`. Rebuilding the UI from `frontend/src` uses the npm lockfile and needs registry access or a populated npm cache. The top-level MIT license covers the new application code. Each component below keeps its own license.

| Component | Version | Upstream archive or file | Included content |
| --- | --- | --- | --- |
| Crow | 1.3.0 | [crow.tar.gz](https://codeload.github.com/CrowCpp/Crow/tar.gz/refs/tags/v1.3.0) | Headers in `include/` plus [three local changes](crow.patch), [BSD-3-Clause](licenses/crow.txt) |
| Asio standalone | 1.30.2 | [asio.tar.gz](https://codeload.github.com/chriskohlhoff/asio/tar.gz/refs/tags/asio-1-30-2) | `asio/include/asio.hpp` and `asio/include/asio/`, [Boost](licenses/asio.txt) |
| SQLite | 3.53.1 | [sqlite.zip](https://www.sqlite.org/2026/sqlite-amalgamation-3530100.zip) | `sqlite3.c` and `sqlite3.h`, [public domain](https://sqlite.org/copyright.html) |
| nlohmann/json | 3.12.0 | [json.hpp](https://raw.githubusercontent.com/nlohmann/json/v3.12.0/single_include/nlohmann/json.hpp) | Single header in `nlohmann/`, [MIT](licenses/nlohmann.txt) |
| Monocypher | 4.0.2 | [monocypher.tar.gz](https://monocypher.org/download/monocypher-4.0.2.tar.gz) | `src/monocypher.c` and `src/monocypher.h`, [BSD-2-Clause or CC0](licenses/monocypher.md) |
| Chart.js | 4.5.1 | [chart.tgz](https://registry.npmjs.org/chart.js/-/chart.js-4.5.1.tgz) | `dist/chart.umd.min.js`, [MIT](licenses/chart.md) |
| Leaflet | 1.9.4 | [leaflet.tgz](https://registry.npmjs.org/leaflet/-/leaflet-1.9.4.tgz) | `dist/leaflet.js` and `dist/leaflet.css`, [BSD-2-Clause](licenses/leaflet.txt) |
| Inter variable | Fontsource 5.2.5 | [font.tgz](https://registry.npmjs.org/@fontsource-variable/inter/-/inter-5.2.5.tgz) | `files/inter-latin-wght-normal.woff2`, [OFL](licenses/font.txt) |
| Lucide React | 0.562.0 | [npm](https://registry.npmjs.org/lucide-react/-/lucide-react-0.562.0.tgz) | Selected icons, [ISC and MIT](licenses/lucide-react.txt) |
| React | 19.2.4 | [npm](https://registry.npmjs.org/react/-/react-19.2.4.tgz) | Client runtime, [MIT](licenses/react.txt) |
| React DOM | 19.2.4 | [npm](https://registry.npmjs.org/react-dom/-/react-dom-19.2.4.tgz) | Browser renderer, [MIT](licenses/react-dom.txt) |
| Scheduler | 0.27.0 | [npm](https://registry.npmjs.org/scheduler/-/scheduler-0.27.0.tgz) | React dependency, [MIT](licenses/scheduler.txt) |

## Maintenance

[UPSTREAM.sha256](UPSTREAM.sha256) records native and vendor asset source hashes. The separate [npm lockfile](../frontend/package-lock.json) records browser bundle dependencies and integrity hashes. The native bundle is a tarball of source files, without a parent directory. The CMake configuration checks its SHA-256 before extracting it into the build tree.

The Crow patch protects its internal WebSocket registry under concurrent connections, enforces a 64 KiB parser cap before appending request data, and registers HTTP status 422. All three changes are already applied. Review the patch again when upgrading Crow.

To inspect a source, run `cmake -E tar tf third_party/sources.tar.gz` or look in `build/vendor` after configuration. To replace a dependency, stage the listed files, apply any required local changes, rebuild the archive from that staging directory, update its digest in CMake, and rebuild into a fresh directory. The app never loads source archives at runtime.

