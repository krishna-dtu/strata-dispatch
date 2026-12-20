import { useState, type ReactNode, type FormEvent } from "react";
import {
  Search,
  Plus,
  ArrowUpRight,
  Pencil,
  RefreshCcw,
  Recycle,
  Truck,
  Play,
  Pause,
  Save,
  ChevronsRight,
  UserPlus,
  KeyRound,
  MapPin,
  MapPinned,
  FlaskConical,
  Trash2,
  CalendarDays,
  Clock3,
} from "lucide-react";
import {
  Title,
  Tag,
  Export,
  PlanButton,
  Empty,
  Loading,
  Warning,
  Button,
  IconBtn,
  Level,
  Run,
  useApp,
  InfoLine,
} from "./common";
import {
  fmt,
  cap,
  stamp,
  eta,
  tag,
  tone,
  types,
  scenarios,
  openTrips,
  km,
  err,
  type User,
  type Report,
} from "./model";
import { useDetail, useStore } from "./live";
import { demo } from "./config";
import { Plot, series } from "./charts";
function Table({ labels, children }: { labels: string[]; children: ReactNode }) {
  return (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            {labels.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
function Stat({ pairs }: { pairs: [string, string | number][] }) {
  return (
    <div className="stats">
      {pairs.map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}
function Blank({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="sheet">
      <Empty title={title}>{children}</Empty>
    </section>
  );
}
export function Assets() {
  const { s, canWrite, admin, show, feed, notice } = useApp();
  const [q, search] = useState(""),
    [status, filter] = useState("all"),
    [type, waste] = useState("all"),
    [sort, order] = useState("Priority");
  const rows = s.bins
    .filter(
      (b) =>
        [b.name, tag(b.id), s.campus.nodes[b.node].name].some((x) =>
          x.toLowerCase().includes(q.trim().toLowerCase()),
        ) &&
        (type === "all" || type === b.type) &&
        (status === "all" ||
          (status === "reserved" ? b.trip_id : status === "due" ? b.due : tone(b) === status)),
    )
    .sort((a, b) =>
      sort === "Location"
        ? a.name.localeCompare(b.name)
        : sort === "Fill level"
          ? b.fill - a.fill
          : sort === "Bin ID"
            ? a.id - b.id
            : b.score - a.score,
    );
  return (
    <>
      <Title title="Smart Bins" hint="Select a location for fill history, forecasts and sorting estimates.">
        <Export />
        {admin && (
          <Button className="primary" onClick={() => show("editBin")}>
            <Plus />
            Add bin
          </Button>
        )}
      </Title>
      <section className="sheet register">
        <div className="filters">
          <div className="find">
            <Search />
            <input
              type="search"
              aria-label="Find a bin"
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="Find by name, site or ID"
            />
          </div>
          <select aria-label="Status" value={status} onChange={(e) => filter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="due">Due for collection</option>
            <option value="full">Full</option>
            <option value="normal">Normal</option>
            <option value="reserved">Reserved</option>
          </select>
          <select aria-label="Waste type" value={type} onChange={(e) => waste(e.target.value)}>
            <option value="all">All materials</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {cap(t)}
              </option>
            ))}
          </select>
          <select aria-label="Sort by" value={sort} onChange={(e) => order(e.target.value)}>
            {["Priority", "Fill level", "Location", "Bin ID"].map((o) => (
              <option key={o} value={o}>
                Sort by {o.toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        {rows.length ? (
          <Table labels={["Location", "Material", "Fill level", "Status", "Forecast", "Actions"]}>
            {rows.map((b) => (
              <tr key={b.id}>
                <td>
                  <button className="name" onClick={() => show("bin", b.id)}>
                    {b.name}
                    <small>
                      {tag(b.id)} · {b.capacity} L
                    </small>
                  </button>
                </td>
                <td>
                  <i className="dot" style={{ background: series[b.type] }} />
                  {cap(b.type)}
                </td>
                <td>
                  <Level b={b} />
                </td>
                <td>
                  <Tag value={b.trip_id ? "Reserved" : cap(tone(b))} />
                </td>
                <td>{eta(b)}</td>
                <td>
                  <div className="actions tight">
                    <a className="icon" href={"#map/" + b.id} aria-label="Locate bin" title="Locate bin">
                      <MapPin />
                    </a>
                    <IconBtn label="Sort waste" onClick={() => show("sort", b.id)}>
                      <Recycle />
                    </IconBtn>
                    {canWrite && !b.trip_id && b.fill < 100 && (
                      <Run
                        className="small"
                        task={async () => {
                          await feed.write(`bins/${b.id}/fill`, { amount: 10 });
                          notice("Simulated fill updated");
                        }}
                      >
                        +10%
                      </Run>
                    )}
                    {admin && !b.trip_id && (
                      <IconBtn label="Edit bin" onClick={() => show("editBin", b.id)}>
                        <Pencil />
                      </IconBtn>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title="No matching bins">
            <Button
              onClick={() => {
                search("");
                filter("all");
                waste("all");
              }}
            >
              Clear filters
            </Button>
          </Empty>
        )}
        <div className="note">
          {rows.length} of {s.bins.length} bins · 80% collection threshold · Simulated readings
        </div>
      </section>
    </>
  );
}
export function Collections() {
  const { s, show, arg, admin, feed } = useApp(),
    fleet = arg === "fleet";
  const points = useStore(feed.points);
  const active = openTrips(s),
    history = s.trips.filter((t) => !active.includes(t));
  return (
    <>
      <Title title="Collections" hint="Schedule a vehicle, follow its route and confirm each pickup.">
        <Export />
        <PlanButton />
      </Title>
      <div className="tabs">
        <a aria-current={!fleet} href="#collections">
          Trips <span>{active.length}</span>
        </a>
        <a aria-current={fleet} href="#collections/fleet">
          Fleet <span>{s.vehicles.length}</span>
        </a>
      </div>
      {fleet ? (
        <section className="sheet">
          <div className="sheetTitle">
            <h2>Vehicles</h2>
            {admin && (
              <Button className="primary" onClick={() => show("vehicle")}>
                <Plus />
                Add vehicle
              </Button>
            )}
          </div>
          {s.vehicles.length ? (
            <Table labels={["Vehicle", "Capacity", "Status", "Assignment", ""]}>
              {s.vehicles.map((v) => (
                <tr key={v.id}>
                  <td>
                    <span className="inline">
                      <Truck />
                      {v.name}
                    </span>
                  </td>
                  <td>{fmt(v.capacity)} L</td>
                  <td>
                    <Tag value={v.trip_id ? "Assigned" : v.maintenance ? "Maintenance" : "Available"} />
                  </td>
                  <td>
                    {v.trip_id ? (
                      <a href={"#trip/" + v.trip_id} className="textLink">
                        Trip {v.trip_id} <ArrowUpRight />
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    {admin && !v.trip_id && (
                      <Button className="small" onClick={() => show("vehicle", v.id)}>
                        <Pencil />
                        Edit
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty title="Add a vehicle to plan a route." />
          )}
        </section>
      ) : (
        <>
          {active.length ? (
            <section className="sheet">
              <div className="sheetTitle">
                <h2>Open trips</h2>
                <span className="micro">Simulated vehicle tracking</span>
              </div>
              {active.map((t) => {
                const p = points.find((pt) => pt.trip_id === t.id),
                  done = t.stops.filter((x) => x.state === "collected").length;
                return (
                  <a className="tripRow" href={"#trip/" + t.id} key={t.id}>
                    <Truck />
                    <div>
                      <strong>
                        Trip {t.id} · {t.vehicle_name}
                      </strong>
                      <small>
                        {km(t.plan.optimized.metres)} · {fmt(t.plan.load)} L
                      </small>
                    </div>
                    <Tag value={cap(t.state)} />
                    <div>
                      {done} / {t.stops.length} pickups
                      <small>
                        {p
                          ? p.arrived
                            ? "At stop " + p.seq
                            : fmt(p.remaining_m, 0) + " m to next stop"
                          : "Ready to start"}
                      </small>
                    </div>
                    <span className="textLink">
                      View trip <ArrowUpRight />
                    </span>
                  </a>
                );
              })}
            </section>
          ) : (
            <Blank title="No open trips">Plan a collection to assign a vehicle to bins.</Blank>
          )}
          <section className="sheet">
            <div className="sheetTitle">
              <h2>Trip history</h2>
              <span className="micro">Latest 50 trips</span>
            </div>
            {history.length ? (
              <Table labels={["Trip", "Vehicle", "Closed", "Status", "Collected", "Route"]}>
                {history.map((t) => (
                  <tr key={t.id}>
                    <td>{t.id}</td>
                    <td>{t.vehicle_name}</td>
                    <td>{stamp(t.finished!)}</td>
                    <td>
                      <Tag value={cap(t.state)} />
                    </td>
                    <td>
                      {t.stops.filter((x) => x.state === "collected").length} / {t.stops.length}
                    </td>
                    <td>
                      <a className="textLink" href={"#trip/" + t.id}>
                        Review <ArrowUpRight />
                      </a>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <div className="note">Completed and cancelled trips will appear here.</div>
            )}
          </section>
          <section className="sheet">
            <div className="sheetTitle">
              <h2>Recent pickups</h2>
            </div>
            <Table labels={["Simulated time", "Location", "Waste", "Volume", "Source"]}>
              {s.pickups.map((p) => (
                <tr key={p.id}>
                  <td>{stamp(p.hour)}</td>
                  <td>{p.name}</td>
                  <td>{cap(p.type)}</td>
                  <td>{fmt(p.litres)} L</td>
                  <td>{p.trip_id ? "Trip " + p.trip_id : "Seed data"}</td>
                </tr>
              ))}
            </Table>
          </section>
        </>
      )}
    </>
  );
}
function SimulationForm() {
  const {
      s: { lab },
      feed,
      notice,
      canWrite,
    } = useApp(),
    [busy, set] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const run = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value === "run";
    set(true);
    try {
      await feed.write(
        "lab",
        { scenario: d.get("scenario"), seconds: Number(d.get("seconds")), running: run },
        "PUT",
      );
      notice(run ? "Simulation started" : "Settings saved");
    } catch (e) {
      notice(err(e), true);
    } finally {
      set(false);
    }
  }
  return (
    <form onSubmit={submit} className="padded">
      <fieldset disabled={busy || !canWrite}>
        <legend>Traffic scenario</legend>
        {Object.entries(scenarios).map(([v, n], i) => (
          <label className="option" key={v}>
            <input type="radio" name="scenario" value={v} defaultChecked={lab.scenario === v} />
            <span>
              {n}
              <small>
                {
                  [
                    "Regular activity with slower nights.",
                    "Food bins fill faster during meal service.",
                    "High traffic at every bin.",
                    "Low activity throughout campus.",
                  ][i]
                }
              </small>
            </span>
          </label>
        ))}
        <label>
          Seconds per simulated hour
          <input type="number" name="seconds" defaultValue={lab.seconds} min={2} max={300} required />
        </label>
        {canWrite && (
          <div className="actions">
            <Button type="submit" className="primary" value="run">
              {lab.running ? (
                <>
                  <RefreshCcw />
                  Apply changes
                </>
              ) : (
                <>
                  <Play />
                  Start simulation
                </>
              )}
            </Button>
            {!lab.running ? (
              <Button type="submit" value="save">
                <Save />
                Save settings
              </Button>
            ) : (
              <Run
                task={() =>
                  feed.write("lab", { scenario: lab.scenario, seconds: lab.seconds, running: false }, "PUT")
                }
              >
                <Pause />
                Pause
              </Run>
            )}
          </div>
        )}
      </fieldset>
    </form>
  );
}
export function Simulation() {
  const {
    s: { lab, bins },
    feed,
    canWrite,
  } = useApp();
  return (
    <>
      <Title title="IoT Lab" hint="Test virtual sensors using the same campus and fleet as dispatch.">
        <a href="#overview" className="btn">
          <MapPinned />
          Watch on map
        </a>
      </Title>
      <div className="columns">
        <section className="sheet">
          <div className="sheetTitle">
            <h2 className="inline">
              <FlaskConical />
              Sensor controls
            </h2>
          </div>
          <SimulationForm key={lab.scenario + lab.seconds + "-" + lab.running} />
        </section>
        <section className="sheet">
          <div className="sheetTitle">
            <h2 className="inline">
              <Clock3 />
              Simulation clock
            </h2>
            <Tag value={lab.running ? "Active" : "Paused"} />
          </div>
          <div className="padded">
            <h1>{stamp(lab.hour)}</h1>
            <dl>
              <dt>Current scenario</dt>
              <dd>{scenarios[lab.scenario]}</dd>
              <dt>Tick interval</dt>
              <dd>{lab.seconds} seconds</dd>
              <dt>Reporting bins</dt>
              <dd>{bins.filter((b) => !b.trip_id).length}</dd>
              <dt>Reserved bins</dt>
              <dd>{bins.filter((b) => b.trip_id).length}</dd>
            </dl>
            {canWrite && (
              <>
                <h3>Advance current scenario</h3>
                <div className="actions">
                  {[1, 6, 24].map((h) => (
                    <Run key={h} task={() => feed.write("lab/step", { hours: h })}>
                      <ChevronsRight />+{h} h
                    </Run>
                  ))}
                </div>
              </>
            )}
            <InfoLine>
              Each tick adds one hour of simulated fill. Scheduled bins hold their assigned volume. Trips
              use a separate simulated travel clock.
            </InfoLine>
          </div>
        </section>
      </div>
      <section className="sheet">
        <div className="sheetTitle">
          <h2 className="inline">
            <Trash2 />
            Latest readings
          </h2>
        </div>
        <Table labels={["Bin", "Fill", "Next hour · regression", "Next hour · moving avg.", "Forecast"]}>
          {bins.map((b) => (
            <tr key={b.id}>
              <td>{b.name}</td>
              <td>
                <Level b={b} />
              </td>
              {[b.forecast.regression, b.forecast.moving].map((v, i) => (
                <td key={i}>{v === null ? "—" : fmt(v) + "%"}</td>
              ))}
              <td>{eta(b)}</td>
            </tr>
          ))}
        </Table>
      </section>
    </>
  );
}
export function Insights() {
  const { s } = useApp(),
    [period, set] = useState(7);
  const { data, error } = useDetail<Report>(period === 7 ? "" : "analytics/" + period, s.lab.revision);
  const r = period === 7 ? s.analytics : data;
  const total = r?.daily.reduce((n, d) => n + d.litres, 0) || 0,
    sorted = r?.daily.reduce((n, d) => n + d.recovered, 0) || 0;
  return (
    <>
      <Title title="Analytics" hint="Simulated pickup records, including the current partial day.">
        <select aria-label="Report period" value={period} onChange={(e) => set(+e.target.value)}>
          {[1, 7, 14, 30].map((d) => (
            <option key={d} value={d}>
              {d === 1 ? "Today" : "Last " + d + " days"}
            </option>
          ))}
        </select>
        <Export />
      </Title>
      {error ? (
        <Warning msg={error} />
      ) : !r ? (
        <Loading />
      ) : (
        <>
          <Stat
            pairs={[
              ["Collected", fmt(total, 0) + " L"],
              ["Recoverable", fmt(sorted, 0) + " L"],
              ["Recovery rate", total ? fmt((sorted / total) * 100) + "%" : "—"],
              ["Distance saved", km(r.routes.baseline - r.routes.optimized)],
            ]}
          />
          <div className="columns">
            <section className="sheet">
              <div className="sheetTitle">
                <h2 className="inline">
                  <CalendarDays />
                  Collection history
                </h2>
              </div>
              <Plot
                type="bar"
                name="Collection history"
                labels={r.daily.map((d) => "D" + d.day)}
                data={r.daily.map((d) => d.litres)}
                second={r.daily.map((d) => d.recovered)}
              />
              <div className="note">
                <i className="dot" />
                Collected (L)　
                <i className="dot" style={{ background: "#83c8ad" }} />
                Recoverable (L)
              </div>
            </section>
            <section className="sheet">
              <div className="sheetTitle">
                <h2>Waste composition</h2>
              </div>
              {total ? (
                <div className="composition">
                  <Plot
                    name="Waste composition"
                    type="doughnut"
                    labels={r.composition.map((x) => cap(x.type))}
                    data={r.composition.map((x) => x.litres)}
                  />
                  <div>
                    {r.composition.map((x) => (
                      <div className="between" key={x.type}>
                        <span>
                          <i className="dot" style={{ background: series[x.type] }} />
                          {cap(x.type)}
                        </span>
                        <b>{fmt((x.litres / total) * 100)}%</b>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <Empty title="No pickups in this period" />
              )}
              <div className="note">Estimated recovery · Plastic and metal 70%, mixed 50%, food 40%.</div>
            </section>
          </div>
          <div className="columns">
            <section className="sheet">
              <div className="sheetTitle">
                <h2>Mean fill over 24 hours</h2>
              </div>
              <Plot
                name="Mean fill"
                labels={r.hourly.map((d) => String(d.hour % 24).padStart(2, "0") + ":00")}
                data={r.hourly.map((d) => d.avg_fill)}
              />
            </section>
            <section className="sheet">
              <div className="sheetTitle">
                <h2>Next-hour forecast errors</h2>
              </div>
              <Table labels={["Method", "Targets", "MAE", "RMSE"]}>
                {[r.regression, r.moving].map((v, i) => (
                  <tr key={i}>
                    <td>{i ? "Moving average" : "Linear regression"}</td>
                    <td>{fmt(v.n)}</td>
                    <td>{v.mae ?? "—"}</td>
                    <td>{v.rmse ?? "—"}</td>
                  </tr>
                ))}
              </Table>
              <div className="note">
                Errors use fill percentage points. Lower is better. Each prediction uses at least four
                earlier readings within one pickup cycle.
              </div>
              <div className="note">
                {r.routes.count} completed trips · {km(r.routes.optimized)} optimized vs{" "}
                {km(r.routes.baseline)} in bin ID order.
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
type Audit = { id: number; actor: string; action: string; hour: number; at_utc: string };
export function Team() {
  const { s, admin, user, show, canWrite } = useApp();
  const users = useDetail<User[]>(admin && !demo ? "users" : "", s.lab.revision),
    audit = useDetail<Audit[]>(admin ? "audit" : "", s.lab.revision);
  return (
    <>
      <Title title="Administration" hint={demo ? "Browser-local change history. Accounts are available in full-stack mode." : "Workspace accounts, permissions and change history."}>
        {!demo && <Button onClick={() => show("password")}>
          <KeyRound />
          Change password
        </Button>}
        {admin && !demo && (
          <Button className="primary" onClick={() => show("member")}>
            <UserPlus />
            Add user
          </Button>
        )}
      </Title>
      {!admin ? (
        <Blank title={user.name + " · " + cap(user.role)}>
          {canWrite
            ? "You can dispatch trips and run simulations."
            : "You can view bins, compare routes and export records."}
        </Blank>
      ) : (
        <>
          <Warning msg={users.error || audit.error} />
          {!demo && <section className="sheet">
            <div className="sheetTitle">
              <h2>Workspace members</h2>
            </div>
            <Table labels={["Username", "Role", "Access", ""]}>
              {users.data?.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{cap(u.role)}</td>
                  <td>
                    <Tag value={u.enabled ? "Enabled" : "Disabled"} />
                  </td>
                  <td>
                    {user.id === u.id ? (
                      "You"
                    ) : (
                      <Button className="small" onClick={() => show("member", u.id)}>
                        Manage
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </section>}
          <section className="sheet">
            <div className="sheetTitle">
              <h2>Activity log</h2>
              <small>Latest 100 changes</small>
            </div>
            <Table labels={["Time (UTC)", "User", "Action", "Campus clock"]}>
              {audit.data?.map((x) => (
                <tr key={x.id}>
                  <td>{x.at_utc}</td>
                  <td>{x.actor}</td>
                  <td>{x.action}</td>
                  <td>{stamp(x.hour)}</td>
                </tr>
              ))}
            </Table>
          </section>
        </>
      )}
    </>
  );
}
