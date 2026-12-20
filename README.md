# Strata Dispatch

**Intelligent Waste Management & Route Optimization System**

**Version 2.0** runs the same React and TypeScript dashboard as a browser demo or with the C++17 server. Queue a collection, compare road distances and follow a vehicle on the same map. In full-stack mode, two signed-in windows share updates over WebSockets. North Campus, its traffic and all sensor values are simulated.

**First visit** · Choose **Plan collection** to try the seven-stop demo. Press **?** for the Quick guide or **Ctrl+K** to find a bin, vehicle, trip or page. On a phone, use **More** for the full menu. Select **Demo** or **Live** to inspect workspace activity.

![Strata overview with the simulated campus, collection queue and priority levels](docs/overview.png)

| Demo fixture | Result |
| --- | --- |
| Campus | 30 road nodes including the depot, 18 installed bins, 3 vehicles |
| First collection | 7 stops, 1,296 L in a 1,600 L vehicle |
| Distance | 5,600.70 m in ID order and 3,890.88 m after optimization |
| Reduction | **1,709.82 m or 30.53%** on this synthetic instance |
| Validation | 525 C++ assertions, 10 integration scenarios, two browser sessions and 4 responsive layout checks per section |

The software measures execution time. The distances come from the graph. Fill, collections, waste composition and potential recovery are simulated. The figures make no claim about real-world fuel, emissions or financial savings.

## Netlify browser demo

1. Connect the Git repository to the existing Netlify site. Select the branch containing `netlify.toml`. Leave **Package directory** unset.
2. Use the root configuration below. Remove any old forced catch-all redirect from the site's deployed redirect rules.

   | Setting | Value |
   | --- | --- |
   | Base directory | Repository root (`.`) |
   | Build command | `npm --prefix frontend ci && npm --prefix frontend run build -- --netlify` |
   | Publish directory | `dist` |
   | Node.js | `24` |
   | SPA rewrite | `/*` → `/index.html` with status `200` and existing files taking precedence |

3. Leave all `STRATA_*` frontend variables unset, or set `STRATA_MODE=demo`. Deploy, then open `https://stratadispatcher.netlify.app/` and refresh `https://stratadispatcher.netlify.app/collections/fleet`.

The demo opens without an account. The **Demo mode** banner identifies browser-generated readings, vehicles and collections. Route planning uses shortest road paths, nearest neighbour and 2-opt. Dispatch, cancellation, ordered pickups, bin and fleet editing, IoT scenarios, charts and CSV exports work in the browser. Changes persist in the same browser profile and origin. Browser storage and activity are local, and clearing site data restores the sample campus. The simulation advances with an open tab. Account and permission management are available in full-stack mode.

## Full-stack deployment

Build and run on a machine you control. Docker stores SQLite and its journal in a named volume. Crow listens on port 8080 inside the container and the example exposes it on the host loopback interface for a reverse proxy.

```sh
docker build -t strata-dispatch .
docker volume create strata-data
docker run -d --name strata --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v strata-data:/data \
  -e STRATA_PUBLIC_URL=https://api.example.org \
  -e STRATA_ALLOWED_ORIGINS=https://stratadispatcher.netlify.app \
  strata-dispatch
curl --fail http://127.0.0.1:8080/health
```

Replace `api.example.org` with your backend hostname and point its DNS at the proxy. Terminate TLS at the proxy and preserve the public `Host`, WebSocket upgrades and the `Sec-WebSocket-Protocol` request and response headers. The proxy must keep idle connections open for longer than the 10-second heartbeat. The following Caddyfile runs on the Docker host. [Caddy reverse proxy documentation](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

```caddyfile
api.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

Visit `https://api.example.org` to serve both the dashboard and API from Crow. Read the initial setup URL with `docker logs strata`. Open it privately to create the first administrator. Omit `STRATA_ALLOWED_ORIGINS` for a same-origin deployment. For local container use, also omit `STRATA_PUBLIC_URL` and use `http://127.0.0.1:8080`.

To serve the dashboard from Netlify with the same backend, set the following Netlify build environment variables and redeploy. The setup code can also be entered on the Netlify setup form.

| Frontend build variable | Value |
| --- | --- |
| `STRATA_MODE` | `fullstack` or `demo`. A Netlify build with a configured endpoint selects full-stack automatically. A native frontend build defaults to full-stack. |
| `STRATA_API_URL` | Public HTTPS Crow origin, e.g. `https://api.example.org`. Required for full-stack Netlify builds. |
| `STRATA_WS_URL` | Optional full WSS URL, e.g. `wss://api.example.org/live`. Defaults to `/live` on the API origin. Both endpoints must reach the same Crow process. |

| Server environment variable | Value |
| --- | --- |
| `PORT` | Listener port. Defaults to `8080`. Match the container port mapping if changed. |
| `STRATA_BIND` | Binds to `127.0.0.1` natively and `0.0.0.0` in the container. |
| `STRATA_DB_PATH` | SQLite file. Defaults to `data/strata.db` natively and `/data/strata.db` in the container. A bind mount must be writable by container UID 10001. |
| `STRATA_PUBLIC_URL` | Exact HTTPS origin for the backend, with no trailing slash. Required when allowing frontend origins. |
| `STRATA_ALLOWED_ORIGINS` | Exact HTTPS frontend origins, comma-separated with no spaces or trailing slashes. Include each deploy preview origin that needs access. |

Netlify hosts the static files. Full-stack mode requires a reachable Crow instance and keeps using it during outages, with WebSocket reconnection and HTTP snapshot fallback. The server uses an HttpOnly session cookie for same-origin dashboards and sets `Secure` when a public HTTPS origin is configured. Split deployments use tab-scoped bearer sessions over HTTPS and a WebSocket authentication subprotocol over WSS, so they can work with third-party cookies disabled. Keep authorization and WebSocket protocol headers out of reverse proxy logs. Run one Crow process per database and back up the entire database volume with the process stopped. Sessions expire at logout, revocation, after eight hours or when the server restarts.

## Windows 11 x64

Extract the ZIP into a new folder and double-click **Start.cmd** inside it. Leave the console open. The first launch installs missing build tools via WinGet, builds the native programs and runs CTest. Later launches reuse the build. The React bundle is included, so you can use the app without Node.js.

For a fresh install from PowerShell, save the archive in Downloads and run

```powershell
Set-Location "$HOME\Downloads"
Expand-Archive -LiteralPath .\Strata-Dispatch-React.zip -DestinationPath "$HOME"
Set-Location "$HOME\Strata-Dispatch-React"
.\Start.cmd
```

- `Setup.ps1` first looks for WinLibs x64. With `-InstallTools`, it uses WinGet to install `BrechtSanders.WinLibs.POSIX.UCRT` for the current user if necessary. The toolchain includes GCC, CMake, Ninja and CTest. Internet is needed only to obtain missing development tools. The execution-policy option applies to that PowerShell process.
- If WinGet is unavailable, install Microsoft App Installer or unpack the [WinLibs x64 POSIX UCRT build](https://winlibs.com/) containing CMake and Ninja. Prepend its `mingw64\bin` directory to the current `$env:Path` and run the same setup command without `-InstallTools`. Use `-Jobs 1` if the compiler runs out of memory.
- The launch script opens the browser. On a new database, choose an administrator name and a password of at least 12 characters. If the browser stays closed, open the complete address printed by the server, including `#setup=…`. Treat that first-run code as private. There are no shared demo passwords.
- Leave the console running. Press **Ctrl+C** to stop. To reopen, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$HOME\Strata-Dispatch-React\Run.ps1"`. Add `-Port 8090` for a busy port, or `-NoBrowser` to open the page manually.

**Manual build or rebuild** from the extracted project folder

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Setup.ps1 -InstallTools
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Run.ps1
```

**Upgrading from Strata Dispatch 1** · Stop the old server first. To keep its accounts, trips and readings, copy its complete `data` folder into the new project **before first launch**. Keep the original as your backup. The new version adds the `live_legs` table when the database opens. It can display an inherited active trip at its next stop until an operator confirms that pickup.

### Linux and macOS

Use a C++17 compiler with filesystem support, a C compiler, CMake 3.20+ and Make or Ninja. On Linux, GCC 12+ is a practical starting point. On macOS use the Xcode Command Line Tools and CMake. From the extracted project root run

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure
./build/strata
```

Open the printed URL. The server serves both the dashboard and the API on `127.0.0.1`. Opening the HTML directly bypasses the server. All application dependencies, artwork, fonts and chart scripts are bundled. No CDN, tile server, API key, database service or IoT device is required. [Source inventory and licenses](third_party/README.md).

### Developing the React client

The Crow server serves the prebuilt client from `web/`. Source lives in `frontend/src/`. The locked packages include React 19, React DOM, Lucide React, TypeScript and esbuild. Chart.js and Leaflet load from local vendor assets. To change the UI, use Node.js with npm (tested with Node 24) and run these commands from the repository root. The first `npm ci` needs registry access or a populated package cache.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run build
Set-Location ..
```

Use `npm` on Unix. The build first checks strict TypeScript, then bundles the JS and copies the CSS. Restart Strata after a rebuild because the server reads assets once on startup. Use `npm --prefix frontend run build -- --netlify` from the repository root to generate the static deployment in `dist/`.

### Storage and reproducibility

The default database is `data/strata.db` relative to the project root. A fresh database seeds **5,886 hourly readings** from Day 1 at 00:00 through Day 14 at 14:00. The generator uses fixed arithmetic in `src/repositories/seed.cpp`. It produces controlled current fill levels, with varied historical cycles and a final ramp for each bin. Preloaded pickups carry source `seed` and have no trip ID. A recorded trip adds pickups with source `trip`.

Use a new filename to reproduce the demo without deleting the existing database. Use `-Empty` to initialize a blank workspace. Existing databases keep their data. Each new database gets its own first-run setup.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Run.ps1 -Database data/viva.db
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Run.ps1 -Database data/blank.db -Empty
```

Run one server per database. The native executable accepts `--port N`, `--db PATH`, `--web PATH`, `--empty` and `--open` (Windows). Stop it before copying the entire data directory for a backup. Session tokens are memory-only. Restarts sign users out and pause the timer, retaining open trips and readings.

## Five-minute demonstration

1. In **Overview**, select Dining Hall. Inspect the latest readings, then select **Sort waste**. Close the dialog. An unassigned bin enters the queue at 80% fill and shows as full at 100%.
2. Choose **Plan collection**. Leave Atlas at 80%. Select **Bin ID order** and **Optimized** to compare two paths through the same stops. Select Finch to inspect capacity deferrals. Return to Atlas and the optimized route.
3. Select **Schedule trip**, then **Start trip**. On a second signed-in tab, choose **Continue trip** and **Follow vehicle**. The truck moves along the road. Drag the map to stop following. **Fit campus** restores the full map.
4. Choose **Confirm pickup** at each stop in the first tab. Watch the second tab update. The last pickup releases the vehicle. Cancellation retains completed pickups. Click **Live** for the last 30 workspace updates seen by this session. **Collections → Fleet** manages vehicle availability.
5. In **IoT Lab**, choose **Lunch rush**, set the tick interval and **Start simulation**. Observe the map or Smart Bins in the second tab. Pause or advance with **+6 h**. In **Analytics**, compare forecast errors and export the readings. In **Administration**, create a viewer to try the read-only mode in another browser profile.

![Atlas route preview with the measured timings of a single request](docs/route.png)

![An active trip with the simulated vehicle and next pickup](docs/tracking.png)

## Audit and design

This edition rebuilds the original Smart City Smart Bin Dashboard. It carries forward Campus Gate at 40%, the four waste types, 80% collection rule, +10 percentage points, sorting ratios and ID order as a benchmark. The original academic submission credited **Naman Tuslyan and Krishna Joshi**, Department of Computer Science and Engineering, submitted to Prof. Rohit Beniwal.

| Finding in the original repository | Change |
| --- | --- |
| POSIX code used Windows socket types and read one fixed-size buffer per request | Crow handles HTTP framing and cross-platform networking. CMake builds the libraries from source. |
| Form splitting and unchecked number conversions failed on malformed input | JSON schemas at the controller boundary validate types, ranges, permitted fields and identifiers. |
| String-concatenated JSON and unescaped HTML allowed broken markup | nlohmann/json serialization, escaped display names, text-only tooltips and CSV formula guards |
| Mutable vectors disappeared on restart. Sorting values could become stale. | Transactional SQLite and estimates derived from current volume on every read |
| The route only sorted IDs. The mini-map had no road model. | Weighted graph, shortest paths, priority selection, capacity checks and road-by-road rendering |
| Wildcard CORS and anonymous writes | Same-origin interface, local accounts, role checks and revocable sessions |

The old executables, platform metadata, remote image dependency and raw socket server have been removed.

### Architecture and UML

| Directory | Responsibility |
| --- | --- |
| `src/main.cpp` | Crow transport, allowlisted assets, browser headers, WebSocket subscriptions and simulation timer |
| `src/controllers` | API dispatch, role checks and write transaction boundaries |
| `src/middleware` | Input contracts, session authentication and account administration |
| `src/models` | Typed domain objects for readings, prediction, jobs, plans and errors |
| `src/services` | Bin and fleet management, simulation, trip state machine, analytics and CSV |
| `src/algorithms` | Graph indexing, capacity selection, closed tours, forecasting and walk-forward evaluation |
| `src/repositories` | RAII database, parameter binding, schema migration, transactions and deterministic fixture |
| `frontend/src` | React shell, operations, forms, live state store, activity summaries, Leaflet overlays and chart components |
| `web` | Prebuilt client, HTML, application icon, responsive CSS, local libraries and font |

```mermaid
classDiagram
  class Live {
    +join(connection, subscription, api)
    +publish(api, changed)
  }
  class Api {
    +handle(method, path, body, token)
    +tick()
    +snapshot()
    +positions()
  }
  class Operations {
    +preview(request)
    +dispatch(request, actor)
    +transition(id, action, body)
    +step()
  }
  class Planner {
    +plan(jobs, capacity)
    -solve(stops, optimize)
  }
  class Campus {
    +distance(a, b)
    +path(a, b)
    -index()
  }
  class Analytics {
    +report(days)
    +csv(kind)
  }
  class Auth {
    +login(body, setup, cookie)
    +current(token)
  }
  class Database {
    +rows(sql, params)
    +one(sql, params)
  }
  Live --> Api
  Api *-- Operations
  Api *-- Analytics
  Api *-- Auth
  Api *-- Campus
  Operations *-- Planner
  Planner --> Campus
  Auth --> Database
  Operations --> Database
  Analytics --> Database
  Transaction --> Database
```

### Entity relationships

```mermaid
erDiagram
    USERS ||--o{ TRIPS : schedules
    TRIPS ||--o| LIVE_LEGS : tracks
    LIVE_LEGS {
        int trip_id PK, FK
        int started_ms
    }
    VEHICLES ||--o{ TRIPS : serves
    TRIPS ||--|{ STOPS : reserves
    BINS ||--o{ STOPS : assigned
    BINS ||--o{ READINGS : reports
    BINS ||--o{ PICKUPS : emptied
    TRIPS o|--o{ PICKUPS : records
    BINS {
        int id PK
        int node
        int cycle
        real fill
    }
    READINGS {
        int id PK
        int bin_id FK
        int hour
        real fill
    }
    TRIPS {
        int id PK
        int vehicle_id FK
        int created_by FK
        string state
        string plan
    }
    STOPS {
        int trip_id PK,FK
        int seq PK
        int bin_id FK
        string state
    }
    PICKUPS {
        int id PK
        int bin_id FK
        int trip_id FK
        real litres
    }
```

The singleton `lab` table holds simulated time, configuration and revision. The append-only application audit records the actor name, operation, simulation hour and UTC time. Archived bins and vehicles stay available to historical foreign keys. User deletion disables access.

Crow handles connections on multiple threads. A single application mutex serializes the session map and SQLite operations with the simulation timer. The local workload favors consistent snapshots over parallel writes. Prepared statements bind values. A transaction rolls back on scope exit unless committed. SQLite uses foreign keys, WAL and partial unique indexes to prevent double assignment. The API checks the current revision before booking and recomputes the plan on the server. Reserved levels remain frozen until their stop is collected or released.

```mermaid
stateDiagram-v2
    [*] --> Planned : Reserve vehicle and stops
    Planned --> Active : Start
    Active --> Active : Record next pickup
    Active --> Completed : Record last pickup
    Planned --> Cancelled : Release all stops
    Active --> Cancelled : Release pending stops
    Completed --> [*]
    Cancelled --> [*]
```

### Live transport

```mermaid
sequenceDiagram
    participant A as Operator
    participant S as Crow
    participant D as SQLite
    participant B as Observer
    B->>S: Open authenticated stream
    S-->>B: Snapshot with revision
    A->>S: Confirm next pickup
    S->>D: Validate and commit stop, fill, leg and revision
    D-->>S: Committed
    S-->>A: Updated trip
    S-->>B: Patch and current positions
    loop During travel
        S-->>B: Changed positions
    end
```

Each trip leg starts at the preceding recorded stop, or the depot. The server interpolates along Dijkstra's shortest path at an accelerated **36 graph metres per real second**. It records the leg start in UTC milliseconds. A running leg can advance across a restart. Waiting at the next stop does not empty the bin. Confirming early advances the demonstration immediately. The route distance includes the return leg. The display releases the truck on the final pickup without animating its return. The virtual fill clock runs independently.

The React store uses `useSyncExternalStore`. Motion has its own subscriptions so the application can move Leaflet markers without rebuilding forms or charts. Route previews, historical details, custom reporting windows and privileged administration data use specific authenticated HTTP requests. The browser groups each observed update into an activity item. A reconnect reports a resync in the activity list. The SQLite audit is the persistent record of API mutations.

## Algorithms

### Selection and routing

1. Each road is an undirected edge weighted by the Euclidean length between its endpoint coordinates in metres. The simulation defines 30 nodes and 39 road edges. The map’s background paths and buildings are illustrative. Dijkstra with a min-heap runs from each source at startup and caches distances and predecessors. Time is `O(V (V + E) log V)` and storage is `O(V² + E)`.
2. Remove reserved bins and bins below the requested fill threshold. Bin volume equals `capacity × fill / 100`, rounded to hundredths of a litre. Rank by `fill + min(25, 6 × hourly_rate) + 30 × is_full`, breaking ties by ascending ID. The hourly rate combines the two forecasts. The max-heap admits complete stops while capacity remains. Unreachable or oversized stops are deferred. No bin is split across vehicles.
3. For the same admitted stops, baseline sorts IDs. The candidate tour repeatedly visits the nearest unvisited stop by shortest road distance. 2-opt reverses a subsequence when the replacement boundary edges shorten the closed tour. Use the baseline if it happens to be shorter. Both tours expand to actual road edges and return to node 0.
4. Selection costs `O(B log B)` for B eligible bins. Nearest neighbor costs `O(k²)` for k stops. A 2-opt scan examines `O(k²)` pairs, with `O(k)` work per accepted in-place reversal. The process is heuristic. It does not guarantee a global optimum, the maximum possible payload or an optimal multi-vehicle schedule.

### Overflow prediction

Each simulation tick is one virtual hour. The base increment is deterministic by hour and bin. Normal slows at night, Lunch rush favors food waste, Campus festival raises traffic, and Quiet hours reduces it. Manual fills saturate at 100%. Recalibrations and pickups start a new cycle.

The forecaster takes the last reading per hour in that cycle. Ordinary least squares fits up to 12 points against elapsed hours. A moving average uses the latest three observed hourly growth rates. Both one-hour forecasts are clipped to 0–100%. The overflow estimate uses the nonnegative mean of both growth rates. For positive growth `r`, hours to full equals `ceil((100 − current fill) / r)`. A full bin returns zero. Insufficient history or zero growth gives a null ETA.

Evaluation advances one hour at a time, after at least four previous observations, without crossing a collection reset. Gaps do not count as one-hour targets. MAE is the mean absolute error. RMSE is the square root of the mean squared error. Both use fill percentage points. These errors measure next-hour fill. Time-to-overflow accuracy was not evaluated.

### Sustainability and composition

The original sorting assumptions assign recoverable fractions of 70% to plastic and metal, 40% to food and 50% to mixed waste. Recovery rate divides estimated recoverable litres by total collected litres. Distance saved includes completed trips only, comparing planned optimized distance with the matched ID baseline. Historical charts use virtual days including the current partial day.

## Measured results

Release build on Linux x86-64, GCC 14.2, CMake 3.31.10, AMD EPYC 9V74 virtual CPU. See [the raw run](docs/benchmark.json) and [test output](docs/verification.txt).

| Method | Bin IDs in pickup order | Distance | Median | P95 |
| --- | --- | ---: | ---: | ---: |
| ID baseline | 2, 4, 5, 7, 10, 12, 14 | 5,600.70 m | 0.681 µs | 0.711 µs |
| Nearest neighbor + 2-opt | 10, 12, 4, 7, 14, 2, 5 | 3,890.88 m | 0.762 µs | 0.801 µs |

The benchmark uses 200 warm-ups and 10,000 measured repetitions per method on the same fixture. The `steady_clock` timers cover ordering, distance accumulation and polyline expansion. They exclude graph preprocessing, candidate selection, input copies before entry, SQL, network and UI work. The optimized method used slightly more CPU time at the median. The dashboard shows single-run measurements, which fluctuate with load, compiler and clock resolution.

| Next-hour model | Held-out targets | MAE | RMSE |
| --- | ---: | ---: | ---: |
| Linear regression | 5,118 | 2.32 | 2.99 |
| Moving average of growth | 5,118 | 1.04 | 1.36 |

On this seeded 14-day window, recent growth tracked fill better than the longer regression. This result applies to the simulator. Select **14 days** before advancing time to reproduce it in Analytics. The default seven-day view uses a shorter sample.

## API reference

All paths below are relative to `/api`. Authenticate with the session cookie on the same origin. For a split deployment, send `X-Strata-Session: bearer` during setup or login and use `Authorization: Bearer <token>` on subsequent requests. For POST, PUT and DELETE send `Content-Type: application/json` and `X-Strata: 1`, using `{}` for an empty body. The server validates the request host and browser origin. A successful creation of an asset, user or trip returns 201, and other normal API responses return 200. API errors contain an `error` string. Typical codes include 400 malformed input, 401 unauthenticated, 403 denied, 404 missing, 409 conflict, 413 oversized, 415 media type, 422 validation and 429 login throttling.

| Route | Request or response | Minimum role |
| --- | --- | --- |
| `GET /session` | Setup flag and user or null | Public |
| `POST /setup` | `name, password, code` on first launch | First-run code |
| `POST /login` | `name, password` sets an 8-hour HttpOnly SameSite=Strict cookie | Public |
| `POST /logout`, `POST /password` | Empty body or `current, password` | Viewer |
| `GET /snapshot`, `GET /campus` | Dashboard state or road geometry | Viewer |
| `GET /positions` | Simulated graph coordinates, trip, vehicle, next stop, metres remaining and arrival flag | Viewer |
| `GET /bins`, `GET /bins/{id}` | Includes volume, status, reservation, forecast and urgency | Viewer |
| `GET /bins/{id}/history`, `POST /bins/{id}/sort` | Latest 168 readings or the current sorting estimate | Viewer |
| `POST /bins/{id}/fill` | `amount` in percentage points, default 10 | Operator |
| `POST /bins`, `PUT /bins/{id}`, `DELETE /bins/{id}` | `name, node, type, capacity, fill`. Optional `previous_fill` on edit. Delete archives. | Admin |
| `GET /vehicles`, `GET /vehicles/{id}` | Capacity, maintenance, active trip | Viewer |
| `POST /vehicles`, `PUT /vehicles/{id}`, `DELETE /vehicles/{id}` | `name, capacity, maintenance`. Delete archives. | Admin |
| `POST /routes/preview` | `vehicle_id, threshold` returns matched tours, timing, load, deferred IDs and revision | Viewer |
| `GET /trips`, `GET /trips/{id}` | Up to 50 trips with open ones first, or a single trip | Viewer |
| `POST /trips` | `vehicle_id, threshold, revision` from the latest preview | Operator |
| `POST /trips/{id}/start`, `POST /trips/{id}/cancel` | Empty body | Operator |
| `POST /trips/{id}/collect` | `bin_id` must equal the next stop | Operator |
| `GET /lab`, `PUT /lab` | `scenario, running, seconds` with a 2–300 second tick interval | Viewer reads, operator writes |
| `POST /lab/step` | `hours` from 1 to 24 | Operator |
| `GET /analytics/{days}` | 1, 7, 14 or 30 days. `/analytics` defaults to 7 | Viewer |
| `GET /export/{kind}` | `bins`, `pickups`, `readings` or `routes` as CSV | Viewer |
| `GET /users`, `GET /users/{id}`, `GET /audit` | User metadata or last 100 audit events | Admin |
| `POST /users`, `PUT /users/{id}`, `DELETE /users/{id}` | Create with `name, role, password`. Update `role, enabled` and optional password. Delete disables. | Admin |

Bin sites are unique integers 1–29. Bin capacities are 10–2,000 L, vehicle capacities 10–50,000 L. Fill ranges from 0 to 100. Route threshold is an integer from 1 to 100. Waste types are `food`, `plastic`, `metal` and `mixed`. Scenarios are `normal`, `lunch`, `festival` and `quiet`. Roles are `viewer`, `operator` and `admin`. Usernames take 3–32 ASCII letters, digits, underscores, dashes or dots. Passwords take 12–128 UTF-8 bytes.

A signed-in browser can preview a route from its console.

```js
const preview = await fetch("/api/routes/preview", {
  method: "POST",
  headers: {"Content-Type": "application/json", "X-Strata": "1"},
  body: JSON.stringify({vehicle_id: 1, threshold: 80})
}).then(response => response.json())
console.table([preview.baseline, preview.optimized])
```

### WebSocket protocol

The read-only stream is `ws://127.0.0.1:8080/live?stream=2` locally and `wss://<backend>/live?stream=2` behind a TLS proxy. It checks the origin and session at upgrade. The split frontend offers `strata.v2` and `session.<token>` as subprotocols. Crow selects `strata.v2`. Revocation closes a connected peer. Stream frames contain `event`, `revision` and `positions`.

| Event | Meaning |
| --- | --- |
| `snapshot` | Initial read model in `data` with campus, bins, vehicles, lab, trips, seven-day analytics and 20 latest pickups |
| `patch` | `from` identifies the required prior revision. Merge changed top-level values from `data`. Each changed array replaces its previous value. |
| `motion` | Updated simulated vehicle positions, sampled every 250 ms while moving. No full read model. |
| `pulse` | Idle heartbeat after about 10 seconds |

The client reconnects on a gap or lost heartbeat, then accepts a new snapshot. If the socket stays down, it periodically requests `GET /api/snapshot` and shows **Delayed** while using that data. It keeps the last confirmed state during outages. Writes require a reachable server and are never silently replayed. Legacy clients can still use `/live` with `ready` and `refresh` notices.

## Tests and boundaries

```powershell
.\build\unit.exe
.\build\benchmark.exe
python .\tests\integration.py .\build\strata.exe
```

The first two are native programs. The integration test uses Python 3.9+ and its standard library. CMake registers it automatically when it finds a compatible native interpreter. CTest passes alone on a machine without Python cover only the native targets. Each integration scenario uses a temporary database, local port and test-only credentials.

For optional browser regression tests, use Node.js and Playwright in the extracted project. These development tools are separate from the runtime.

```powershell
npm.cmd install --no-save --package-lock=false playwright@1.62.1
npx.cmd playwright install chromium
node .\tests\browser.cjs .\build\strata.exe
npm.cmd --prefix frontend run build -- --netlify
node .\tests\demo-browser.cjs
```

Alternatively, set `STRATA_CHROMIUM` to an installed Chromium executable. The browser test uses temporary in-memory databases. It exercises setup, live updates across two sessions, form conflict handling, route comparison, pickups, vehicle and bin management, offline recovery, WebSocket fallback, sensor simulation, export, account permissions and responsive layouts.

**Security scope.** Password hashing uses Argon2id with 32 MiB, three passes, one lane and a per-user salt. Session identifiers use 32 OS-random bytes. The app rate-limits unsuccessful credential checks, invalidates sessions on account changes, limits JSON size and depth, and serves an explicit asset list. The database is a local unencrypted file. Protect its directory and backups. Use loopback HTTP on a single machine and put public Crow deployments behind the TLS proxy described above. [Monocypher Argon2id](https://monocypher.org/manual/argon2) · [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

**Scope.** The single serialized database connection and in-memory CSV generation target campus-scale datasets. Route planning handles one vehicle at a time. Sensor readings and vehicle positions are simulated. Browser demo history retains up to 720 readings per bin, 1,000 pickups and 100 audit entries.

**License.** New application code is provided under the [MIT license](LICENSE). Third-party components retain their licenses in [third_party](third_party/README.md).

