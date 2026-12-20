import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  X,
  Search,
  ArrowUpRight,
  ArrowRight,
  Download,
  MapPin,
  Recycle,
  Pencil,
  Radio,
  LockKeyhole,
  LogOut,
  ChevronRight,
  FolderOpen,
  Truck,
  Sun,
  Moon,
  Trash2,
} from "lucide-react";
import { useApp, Button, IconBtn, Loading, Empty, Meter, Warning, InfoLine, nav, Run } from "./common";
import { useDetail, useStore, api, exportCsv } from "./live";
import { demo, split } from "./config";
import { Plot } from "./charts";
import {
  tag,
  cap,
  stamp,
  types,
  err,
  fmt,
  eta,
  tone,
  queue,
  go,
  type Pop,
  type Bin,
  type Reading,
  type User,
} from "./model";
function Jump() {
  const { s, close } = useApp();
  const [term, set] = useState(""),
    [active, index] = useState(0);
  const actions = [
    { label: "Plan a collection", text: "Route planner", href: "plan" },
    { label: "Vehicle fleet", text: "Collections", href: "collections/fleet" },
    ...nav.map((n) => ({ label: n.label, text: "Page", href: n.key })),
    ...s.bins.map((b) => ({
      label: b.name,
      text: tag(b.id) + " · " + fmt(b.fill) + "% full",
      href: "map/" + b.id,
    })),
    ...s.trips.map((t) => ({
      label: "Trip " + t.id,
      text: t.vehicle_name + " · " + t.state,
      href: "trip/" + t.id,
    })),
    ...s.vehicles.map((v) => ({
      label: v.name,
      text: fmt(v.capacity) + " L",
      href: v.trip_id ? "trip/" + v.trip_id : "collections/fleet",
    })),
  ]
    .filter((x) => (x.label + " " + x.text).toLowerCase().includes(term.trim().toLowerCase()))
    .slice(0, 12);
  const selected = Math.min(active, actions.length - 1);
  function follow(path: string) {
    close();
    go(path);
  }
  useEffect(() => {
    document.getElementById("jump-" + selected)?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <>
      <div className="find">
        <Search />
        <input
          autoFocus
          aria-label="Search everywhere"
          placeholder="Search bins, vehicles, trips and pages"
          value={term}
          onChange={(e) => {
            index(0);
            set(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && actions[selected]) follow(actions[selected].href);
            if (["ArrowDown", "ArrowUp"].includes(e.key) && actions.length) {
              e.preventDefault();
              index((selected + (e.key === "ArrowDown" ? 1 : -1) + actions.length) % actions.length);
            }
          }}
        />
      </div>
      <div className="choices">
        {actions.map((a, i) => (
          <button
            key={a.label + i}
            id={"jump-" + i}
            className={selected === i ? "highlight" : ""}
            onClick={() => follow(a.href)}
          >
            <span>
              {a.label}
              <small>{a.text}</small>
            </span>
            <ArrowUpRight />
          </button>
        ))}
        {!actions.length && <Empty title="No matches" />}
      </div>
      <small>Use ↑ and ↓ to move, Enter to open, Esc to close.</small>
    </>
  );
}
function BinInfo({ b }: { b: Bin }) {
  const { s, show, close, canWrite, admin, feed, notice } = useApp();
  const history = useDetail<Reading[]>("bins/" + b.id + "/history", s.lab.revision);
  const recent = history.data?.slice(0, 24).reverse();
  const f = b.forecast;
  return (
    <>
      <div className="between">
        <span>
          {tag(b.id)} · {cap(b.type)} · {b.capacity} L
        </span>
        <strong>{fmt(b.fill)}% full</strong>
      </div>
      <Meter value={b.fill} variant={tone(b)} />
      <div className="micro">Latest readings · simulated time</div>
      {recent ? (
        <Plot
          name="Recent readings"
          labels={recent.map(
            (v) => "D" + (1 + Math.floor(v.hour / 24)) + " " + String(v.hour % 24).padStart(2, "0") + ":00",
          )}
          data={recent.map((v) => v.fill)}
        />
      ) : history.error ? (
        <Warning msg={history.error} />
      ) : (
        <Loading />
      )}
      <dl>
        <dt>Site</dt>
        <dd>{s.campus.nodes[b.node].name}</dd>
        <dt>Stored volume</dt>
        <dd>{fmt(b.litres)} L</dd>
        <dt>Estimated overflow</dt>
        <dd>{eta(b)}</dd>
        <dt>Priority score</dt>
        <dd>{fmt(b.score, 2)}</dd>
        <dt>Next hour · regression</dt>
        <dd>{f.regression === null ? "Learning" : fmt(f.regression) + "%"}</dd>
        <dt>Next hour · moving average</dt>
        <dd>{f.moving === null ? "Learning" : fmt(f.moving) + "%"}</dd>
      </dl>
      <div className="actions">
        {b.trip_id ? (
          <Button
            className="primary"
            onClick={() => {
              close();
              go("trip/" + b.trip_id);
            }}
          >
            View trip {b.trip_id}
          </Button>
        ) : (
          canWrite &&
          b.fill < 100 && (
            <Run
              className="primary"
              task={async () => {
                await feed.write("bins/" + b.id + "/fill", { amount: 10 });
                notice("Added simulated fill");
              }}
            >
              +10% fill
            </Run>
          )
        )}
        <Button onClick={() => show("sort", b.id)}>
          <Recycle />
          Sort waste
        </Button>
        <IconBtn
          label="Show on map"
          onClick={() => {
            close();
            go("map/" + b.id);
          }}
        >
          <MapPin />
        </IconBtn>
        {admin && !b.trip_id && (
          <IconBtn label="Edit bin" onClick={() => show("editBin", b.id)}>
            <Pencil />
          </IconBtn>
        )}
      </div>
    </>
  );
}
function Form({
  label,
  children,
  submit,
  remove,
}: {
  label: string;
  children: ReactNode;
  submit: (body: Record<string, unknown>) => Promise<unknown>;
  remove?: () => void;
}) {
  const { close } = useApp(),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    set(true);
    fail("");
    const obj: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget));
    for (const key of ["node", "capacity", "previous_fill", "fill"])
      if (key in obj) obj[key] = Number(obj[key]);
    for (const key of ["maintenance", "enabled"]) if (key in obj) obj[key] = obj[key] === "1";
    if (obj.password === "") delete obj.password;
    try {
      await submit(obj);
    } catch (ex) {
      fail(err(ex));
    } finally {
      set(false);
    }
  }
  return (
    <form onSubmit={save}>
      {children}
      <Warning msg={error} />
      <div className="actions end">
        {remove && (
          <button type="button" className="textLink danger push" onClick={remove}>
            Archive
          </button>
        )}
        <Button onClick={close}>Back</Button>
        <Button
          className={label.includes("Archive") || label === "Cancel trip" ? "dangerBtn" : "primary"}
          type="submit"
          disabled={busy}
        >
          {busy ? "Saving…" : label}
        </Button>
      </div>
    </form>
  );
}
function Editor({ pop: { kind, id } }: { pop: Pop }) {
  const { s, show, close, feed, notice } = useApp();
  const b = s.bins.find((x) => x.id === id),
    v = s.vehicles.find((x) => x.id === id);
  // Freeze the value the editor saw. New telemetry must not silently replace a user's draft.
  const [initial] = useState(b?.fill);
  const user = useDetail<User>(kind === "member" && id ? "users/" + id : "", 0);
  const save =
    (path: string, msg: string, method: "POST" | "PUT" | "DELETE" = "POST") =>
    async (body: Record<string, unknown>) => {
      await feed.write(path, body, method);
      close();
      notice(msg);
    };
  const endpoint = (prefix: string) =>
    save(prefix + (id ? "/" + id : ""), "Changes saved", id ? "PUT" : "POST");
  if (kind === "editBin") {
    const sites = s.campus.nodes
      .map((n, i) => ({ name: n.name, i }))
      .filter((x) => x.i && !s.bins.some((o) => o.id !== id && o.node === x.i));
    if (!sites.length) return <Empty title="All 29 sites are occupied." />;
    if (id && !b) return <Empty title="This bin was archived." />;
    return (
      <Form
        label={b ? "Save changes" : "Add bin"}
        submit={endpoint("bins")}
        remove={b ? () => show("archiveBin", b.id) : undefined}
      >
        <label>
          Location name
          <input
            name="name"
            required
            defaultValue={b?.name}
            maxLength={60}
            placeholder="e.g. Workshop entrance"
          />
        </label>
        <label>
          Campus site
          <select name="node" defaultValue={b?.node}>
            {sites.map((n) => (
              <option key={n.i} value={n.i}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Material
          <select name="type" defaultValue={b?.type}>
            {types.map((t) => (
              <option key={t} value={t}>
                {cap(t)}
              </option>
            ))}
          </select>
        </label>
        <div className="pairFields">
          <label>
            Capacity (L)
            <input
              name="capacity"
              required
              type="number"
              min="10"
              max="2000"
              defaultValue={b?.capacity ?? 120}
            />
          </label>
          <label>
            Fill (%)
            <input
              name="fill"
              required
              type="number"
              step=".01"
              min="0"
              max="100"
              defaultValue={initial ?? 0}
            />
          </label>
        </div>
        {b && (
          <>
            <input type="hidden" name="previous_fill" value={initial} />
            <InfoLine>
              {b.fill !== initial
                ? "A sensor reading changed. Reopen this editor to use the new value."
                : "Changing site, material, capacity or fill starts a new forecast cycle."}
            </InfoLine>
          </>
        )}
      </Form>
    );
  }
  if (kind === "vehicle")
    return (
      <Form
        label={id ? "Save changes" : "Add vehicle"}
        submit={endpoint("vehicles")}
        remove={id ? () => show("archiveVehicle", id) : undefined}
      >
        <label>
          Vehicle name
          <input
            required
            name="name"
            defaultValue={v?.name}
            maxLength={48}
            placeholder="e.g. SD-04 Birch"
          />
        </label>
        <label>
          Capacity (L)
          <input
            name="capacity"
            required
            type="number"
            min="10"
            max="50000"
            defaultValue={v?.capacity ?? 1200}
          />
        </label>
        <label>
          Availability
          <select name="maintenance" defaultValue={v?.maintenance ?? 0}>
            <option value="0">Available</option>
            <option value="1">Maintenance</option>
          </select>
        </label>
      </Form>
    );
  if (kind === "member") {
    if (id && !user.data) return user.error ? <Warning msg={user.error} /> : <Loading />;
    const u = user.data;
    return (
      <Form label={id ? "Update access" : "Create user"} submit={endpoint("users")}>
        {u ? (
          <>
            <h3>{u.name}</h3>
            <label>
              Access
              <select name="enabled" defaultValue={u.enabled}>
                <option value="1">Active</option>
                <option value="0">Disabled</option>
              </select>
            </label>
          </>
        ) : (
          <label>
            Username
            <input name="name" autoComplete="off" required minLength={3} maxLength={32} />
          </label>
        )}
        <label>
          Role
          <select name="role" defaultValue={u?.role || "viewer"}>
            <option value="viewer">Viewer</option>
            <option value="operator">Operator</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <label>
          {id ? "Reset password (optional)" : "Initial password"}
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required={!id}
            placeholder="At least 12 characters"
          />
        </label>
        <small>
          Operators can run simulations and trips. Administrators can also manage assets and access.
        </small>
      </Form>
    );
  }
  if (kind === "password")
    return (
      <Form
        label="Change password"
        submit={async (data) => {
          await api("password", "POST", data);
          close();
          window.dispatchEvent(new Event("strata-expired"));
        }}
      >
        <label>
          Current password
          <input required type="password" name="current" autoComplete="current-password" />
        </label>
        <label>
          New password
          <input
            required
            minLength={12}
            maxLength={128}
            autoComplete="new-password"
            type="password"
            name="password"
          />
        </label>
        <InfoLine>This signs you out on every device.</InfoLine>
      </Form>
    );
  if (kind === "cancel")
    return (
      <Form label="Cancel trip" submit={save("trips/" + id + "/cancel", "Trip cancelled")}>
        <p>
          Release the vehicle and its pending stops? Previously recorded pickups will stay in the collection
          history.
        </p>
      </Form>
    );
  const bin = kind === "archiveBin";
  return (
    <Form
      label={bin ? "Archive bin" : "Archive vehicle"}
      submit={save((bin ? "bins/" : "vehicles/") + id, "Archived", "DELETE")}
    >
      <p>
        Remove <b>{bin ? b?.name : v?.name}</b> from service? Existing records stay in history.
      </p>
    </Form>
  );
}
function ActivityLog() {
  const { s, feed, close } = useApp();
  const entries = useStore(feed.log),
    health = useStore(feed.status);
  return (
    <>
      <div className="between">
        <span className="inline">
          <Radio /> {health}
        </span>
        <small>Revision {s.lab.revision}</small>
      </div>
      <dl>
        <dt>Simulated time</dt>
        <dd>{stamp(s.lab.hour)}</dd>
        <dt>Sensor simulation</dt>
        <dd>{s.lab.running ? "Running" : "Paused"}</dd>
        <dt>Active trips</dt>
        <dd>{s.trips.filter((t) => t.state === "active").length}</dd>
      </dl>
      <div className="between">
        <h3>Session activity</h3>
        <small>Local time</small>
      </div>
      <div className="choices activity">
        {entries.map((e, i) => (
          <a key={e.revision + "-" + i} href={"#" + e.link} onClick={close}>
            <span>
              {e.title}
              <small>{e.detail}</small>
            </span>
            <time>{e.time}</time>
            <ChevronRight />
          </a>
        ))}
      </div>
      <a className="textLink" href="#collections" onClick={close}>
        <Truck />
        All collections
        <ArrowRight />
      </a>
    </>
  );
}
const headings: Record<Pop["kind"], string> = {
  cancel: "Cancel trip?",
  site: "Service depot",
  archiveBin: "Archive bin?",
  archiveVehicle: "Archive vehicle?",
  bin: "Bin details",
  editBin: "Edit bin",
  vehicle: "Edit vehicle",
  member: "Manage user",
  sort: "Sorting estimate",
  password: "Change password",
  search: "Search workspace",
  activity: demo ? "Demo activity" : "Live activity",
  help: "Quick guide",
  alerts: "Collection alerts",
  account: "Your account",
  exports: "Export CSV",
};
function Content({ pop }: { pop: Pop }) {
  const { s, user, show, close, logout, dark, toggle, canWrite, notice } = useApp();
  const { kind, id } = pop;
  const b = s.bins.find((x) => x.id === id);
  switch (kind) {
    case "search":
      return <Jump />;
    case "site":
      return (
        <>
          <p>
            Every route begins and ends at this depot. Choose a vehicle and a minimum fill level to see the
            proposed stops.
          </p>
          <a className="btn primary" href="#plan" onClick={close}>
            View planner <ArrowRight />
          </a>
        </>
      );
    case "bin":
      return b ? <BinInfo b={b} /> : <Empty title="This bin is no longer available." />;
    case "sort":
      return b ? (
        <>
          <h3>
            {b.name} · {cap(b.type)}
          </h3>
          <dl>
            <dt>Current volume</dt>
            <dd>{fmt(b.litres, 2)} L</dd>
            <dt>Recoverable</dt>
            <dd>{fmt(b.recovered, 2)} L</dd>
            <dt>Residual</dt>
            <dd>{fmt(b.residual, 2)} L</dd>
          </dl>
          <InfoLine>
            Simulated estimate based on material type. Sorting leaves the fill level unchanged.
          </InfoLine>
          <Button onClick={() => show("bin", id)}>Bin details</Button>
        </>
      ) : null;
    case "help":
      return (
        <>
          <p>North Campus is a simulation. Follow one collection through the workspace.</p>
          <div className="choices">
            {[
              ["Inspect bins", "Check the queue. Bins are due at 80% fill.", "overview"],
              ["Plan a route", "Choose a truck. Compare distances and review deferred stops.", "plan"],
              [
                "Start a trip",
                canWrite
                  ? "Schedule the optimized route and press Start trip."
                  : "Watch trips started by an operator.",
                "collections",
              ],
              [
                "Record pickups",
                canWrite
                  ? "Confirm each stop in order to empty the bin. The last pickup releases the vehicle."
                  : "Follow pickup progress from Collections.",
                "collections",
              ],
              ["Try a different scenario", "Advance the IoT Lab clock and see the readings change.", "lab"],
            ].map(([title, hint, href], i) => (
              <a href={"#" + href} onClick={close} key={title}>
                <i>{i + 1}</i>
                <span>
                  {title}
                  <small>{hint}</small>
                </span>
                <ChevronRight />
              </a>
            ))}
          </div>
          <InfoLine>Press Ctrl K to jump to any bin, trip or page. Press ? to reopen this guide.</InfoLine>
        </>
      );
    case "exports":
      return (
        <>
          <p>Export simulated workspace records as CSV.</p>
          <div className="choices">
            {[
              ["bins", "Bin registry"],
              ["pickups", "Collection history"],
              ["routes", "Route comparisons"],
              ["readings", "Sensor readings"],
            ].map(([k, label]) => demo || split ? (
              <button key={k} onClick={() => exportCsv(k).catch((e) => notice(err(e), true))}>
                <FolderOpen />
                <span>{label}</span>
                <Download />
              </button>
            ) : (
              <a download href={"/api/export/" + k} key={k}>
                <FolderOpen />
                <span>{label}</span>
                <Download />
              </a>
            ))}
          </div>
        </>
      );
    case "alerts":
      return queue(s).length ? (
        <>
          <p>Unassigned bins at or above 80% fill.</p>
          <div className="choices">
            {queue(s).map((b) => (
              <button key={b.id} onClick={() => show("bin", b.id)}>
                <Trash2 />
                <span>
                  {b.name}
                  <small>
                    {tag(b.id)} · {eta(b)}
                  </small>
                </span>
                <b>{fmt(b.fill)}%</b>
                <ChevronRight />
              </button>
            ))}
          </div>
          <a className="btn primary wide" onClick={close} href="#plan">
            View route planner
            <ArrowRight />
          </a>
        </>
      ) : (
        <Empty title="No unassigned bins due" />
      );
    case "activity":
      return <ActivityLog />;
    case "account":
      return (
        <>
          <h3>
            {user.name} · {cap(user.role)}
          </h3>
          <div className="choices">
            {!demo && <button onClick={() => show("password")}>
              <LockKeyhole />
              Change password
            </button>}
            <button
              onClick={() => {
                toggle();
                close();
              }}
            >
              {dark ? <Sun /> : <Moon />}Use {dark ? "light" : "dark"} mode
            </button>
            {!demo && <button onClick={logout}>
              <LogOut />
              Sign out
            </button>}
          </div>
        </>
      );
    default:
      return <Editor pop={pop} />;
  }
}
export function Modal({ pop }: { pop: Pop }) {
  const { s, close } = useApp(),
    ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    if (pop.kind === "search") d.querySelector("input")?.focus();
    return () => d.close();
  }, [pop.kind]);
  const title =
    pop.kind === "bin"
      ? s.bins.find((b) => b.id === pop.id)?.name
      : !pop.id
        ? ({ vehicle: "Add vehicle", editBin: "Add bin", member: "Add user" } as Record<string, string>)[
            pop.kind
          ]
        : null;
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modalHeader">
        <h2 id="modal-title">{title ?? headings[pop.kind]}</h2>
        <IconBtn label="Close dialog" onClick={close}>
          <X />
        </IconBtn>
      </div>
      <div className="modalBody">
        <Content pop={pop} />
      </div>
    </dialog>
  );
}
