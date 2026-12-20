import { useState, useEffect, useMemo, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Truck,
  Warehouse,
  Route,
  MapPin,
  Play,
  LocateFixed,
  Navigation,
  Radio,
  Plus,
  CircleCheck,
  ClipboardList,
} from "lucide-react";
import { useApp, Run, Button, Empty, Loading, Meter, Tag, InfoLine, Warning } from "./common";
import {
  cap,
  queue,
  fmt,
  tag,
  go,
  km,
  tone,
  eta,
  openTrips,
  type Bin,
  type Trip,
  type Plan,
  type Tour,
} from "./model";
import { useDetail, useStore } from "./live";
import MapView, { type Filter } from "./map";
function Steps({ n }: { n: number }) {
  return (
    <ol className="steps" aria-label="Collection progress">
      {["Plan", "Start", "Collect"].map((label, i) => (
        <li key={label} aria-current={n === i ? "step" : undefined} className={n >= i ? "on" : ""}>
          <span>{i < n ? <Check size={12} /> : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}
function Back({ page, label }: { page: string; label: string }) {
  return (
    <a className="back" href={"#" + page}>
      <ArrowLeft />
      {label}
    </a>
  );
}
function TripStatus({ trip }: { trip: Trip }) {
  const { feed } = useApp(),
    points = useStore(feed.points);
  const pos = points.find((p) => p.trip_id === trip.id);
  if (!pos)
    return (
      <span className="position">
        <Radio /> Waiting for vehicle
      </span>
    );
  return (
    <span className="position" data-testid="position" data-remaining={pos.remaining_m}>
      <Navigation />
      {pos.arrived ? "At stop " + pos.seq : fmt(pos.remaining_m, 0) + " m to stop " + pos.seq} · Simulated
    </span>
  );
}
type Linker = { hover: number; setHover: (n: number) => void };
function Row({
  bin: b,
  hover,
  setHover,
  number,
  tail,
}: { bin: Bin; number?: number; tail?: ReactNode } & Linker) {
  const { show, page, arg } = useApp();
  return (
    <button
      aria-label={b.name + " · " + fmt(b.fill) + "% full · " + eta(b)}
      className={
        "qrow " + tone(b) + (hover === b.id || (page === "map" && b.id === +arg) ? " selected" : "")
      }
      onMouseEnter={() => setHover(b.id)}
      onMouseLeave={() => setHover(0)}
      onFocus={() => setHover(b.id)}
      onBlur={() => setHover(0)}
      onClick={() => show("bin", b.id)}
    >
      {number != null ? (
        <span className="ord">{number}</span>
      ) : (
        <span className={`fillCircle ${tone(b)}`}>
          <svg viewBox="0 0 40 40">
            <circle cx="20" cy="20" r="17" pathLength="100" />
            <circle cx="20" cy="20" r="17" pathLength="100" strokeDasharray={b.fill + " 100"} />
          </svg>
          <strong>{Math.floor(b.fill)}</strong>
        </span>
      )}
      <span className="rowMain">
        <strong>{b.name}</strong>
        <small>
          {tag(b.id)} <span>·</span> {cap(b.type)} <span>·</span> {fmt(b.litres)} L
        </small>
      </span>
      {tail || (
        <small className="rowEta">
          {b.fill === 100 ? "Full" : eta(b).replace(" to full", "").replace("~", "≈ ")}
        </small>
      )}
      <ChevronRight />
    </button>
  );
}
function Board({ filter, link }: { filter: Filter; link: Linker }) {
  const { s, page, arg, show, canWrite, admin } = useApp();
  const due = queue(s),
    trips = openTrips(s),
    today = s.analytics.daily.at(-1)!;
  const mean = s.bins.reduce((n, b) => n + b.fill, 0) / (s.bins.length || 1);
  const lit = due.reduce((n, b) => n + b.litres, 0);
  const available = s.vehicles.filter((v) => !v.maintenance && !v.trip_id);
  const index = page === "map";
  const rows = index
    ? s.bins
        .filter((b) => filter === "all" || (filter === "due" ? b.due : b.fill === 100))
        .sort((a, b) => Number(b.id === +arg) - Number(a.id === +arg))
    : due;
  return (
    <>
      <div className="panelHead">
        <h1>
          {index ? "Campus Map" : "Collection queue"}
          <span className="count">{rows.length}</span>
        </h1>
        <p>
          {index
            ? "Select a marker or location to inspect a bin."
            : due.length
              ? `${fmt(lit)} L across ${due.length} ${due.length === 1 ? "bin" : "bins"} ready for pickup.`
              : trips.length
                ? "All priority bins are assigned or below 80%."
                : "No available bins have reached 80% fill."}
        </p>
        {index ? (
          <a href="#overview" className="btn secondary wide">
            <ClipboardList />
            View collection queue
            <ArrowRight />
          </a>
        ) : !s.bins.length ? (
          admin ? (
            <Button className="primary wide" onClick={() => show("editBin")}>
              <Plus />
              Add your first bin
            </Button>
          ) : null
        ) : !available.length && !trips.length ? (
          <a href="#collections/fleet" className="btn primary wide">
            View fleet
            <ArrowRight />
          </a>
        ) : trips.length ? (
          <a className="btn primary wide" href={"#trip/" + trips[0].id}>
            <Truck /> {trips[0].state === "active" ? "Continue trip" : "Review scheduled trip"}{" "}
            <ArrowRight />
          </a>
        ) : (
          <a className="btn primary wide" href="#plan">
            <Route />
            {canWrite ? "Plan collection" : "Compare routes"}
            <ArrowRight />
          </a>
        )}
      </div>
      <div className="scrollList">
        {!!trips.length && !index && (
          <div className="ongoing">
            {trips.map((t) => (
              <a key={t.id} href={"#trip/" + t.id}>
                <Truck />
                <span>
                  <b>{t.vehicle_name}</b>
                  <small>
                    {t.state === "active" ? <TripStatus trip={t} /> : t.stops.length + " stops · Scheduled"}
                  </small>
                </span>
                <ChevronRight />
              </a>
            ))}
            {!!available.length && (
              <a className="textLink" href="#plan">
                <Plus />
                Plan another route
              </a>
            )}
          </div>
        )}
        <div className="listHeading">
          <span>{index ? "Location" : "Fill % · Highest priority first"}</span>
          <span>{index ? "Fill level" : "Time to full"}</span>
        </div>
        {rows.length ? (
          rows.map((b) => (
            <Row
              key={b.id}
              bin={b}
              {...link}
              tail={index ? <b className="mono">{fmt(b.fill)}%</b> : undefined}
            />
          ))
        ) : (
          <Empty title={index ? "No bins in this filter" : "Queue is clear"}>
            {canWrite && (
              <a className="textLink" href="#lab">
                Try a simulation <ArrowRight />
              </a>
            )}
          </Empty>
        )}
        <a className="listLink" href="#bins">
          View all smart bins <ArrowUpRight />
        </a>
      </div>
      <a className="numbers" href="#analytics" aria-label="View campus analytics">
        <span>
          <small>Avg. fill</small>
          <strong>{s.bins.length ? fmt(mean) + "%" : "—"}</strong>
        </span>
        <span>
          <small>Collected today</small>
          <strong>{fmt(today.litres, 0)} L</strong>
        </span>
        <span>
          <small>Vehicles free</small>
          <strong>
            {available.length}
            <em> / {s.vehicles.length}</em>
          </strong>
        </span>
      </a>
    </>
  );
}
function Itinerary({ tour, trip, link }: { tour: Tour; trip?: Trip; link: Linker }) {
  const { s, show } = useApp();
  return (
    <ol className="itinerary">
      <li>
        <i>
          <Warehouse />
        </i>
        Service depot
      </li>
      {tour.order.map((id, i) => {
        const b = s.bins.find((b) => b.id === id),
          stop = trip?.stops.find((t) => t.bin_id === id);
        const done = stop?.state === "collected",
          skipped = stop?.state === "skipped";
        return (
          <li
            key={id}
            className={done ? "collected" : skipped ? "skipped" : link.hover === id ? "lit" : ""}
          >
            <button
              disabled={!b}
              onClick={() => show("bin", id)}
              onMouseEnter={() => link.setHover(id)}
              onMouseLeave={() => link.setHover(0)}
            >
              <i>{done ? <Check /> : i + 1}</i>
              <b>{stop?.name || b?.name || tag(id)}</b>
              <small>{skipped ? "Skipped" : fmt(stop?.litres ?? b?.litres ?? 0) + " L"}</small>
            </button>
          </li>
        );
      })}
      <li>
        <i>
          <Warehouse />
        </i>
        Return to depot
      </li>
    </ol>
  );
}
function Dispatcher({
  link,
  selected,
  change,
  vehicle,
  setVehicle,
  threshold,
  setThreshold,
  result,
}: {
  link: Linker;
  selected: "baseline" | "optimized";
  change: (s: "baseline" | "optimized") => void;
  vehicle: number;
  setVehicle: (v: number) => void;
  threshold: number;
  setThreshold: (n: number) => void;
  result: { data?: Plan; error?: string };
}) {
  const { s, feed, canWrite } = useApp();
  const { data: p, error } = result;
  const vehicles = s.vehicles.filter((v) => !v.trip_id && !v.maintenance);
  async function schedule() {
    if (!p) return;
    const t = await feed.write<Trip>("trips", {
      vehicle_id: p.vehicle_id,
      threshold: p.threshold,
      revision: p.revision,
    });
    go("trip/" + t.id);
  }
  return (
    <>
      <div className="panelHead slim">
        <Back page="overview" label="Collection queue" />
        <h1>Plan collection</h1>
        {canWrite && <Steps n={0} />}
      </div>
      <div className="scrollList planBody">
        {!!vehicles.length ? (
          <>
            <div className="splitInputs">
              <label>
                Vehicle
                <select value={vehicle} onChange={(e) => setVehicle(+e.target.value)}>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · {v.capacity} L
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Min. fill
                <select value={threshold} onChange={(e) => setThreshold(+e.target.value)}>
                  {[1, 25, 50, 60, 70, 75, 80, 85, 90, 95, 100].map((n) => (
                    <option value={n} key={n}>
                      {n}%
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {error ? (
              <Warning msg={error} />
            ) : !p ? (
              <Loading label="Calculating route…" />
            ) : !p.optimized.order.length ? (
              <Empty title="No stops fit this vehicle">
                Lower the minimum fill or choose a larger vehicle.
              </Empty>
            ) : (
              <>
                <div className="subhead">Compare routes</div>
                <div className="segments compare">
                  {(["optimized", "baseline"] as const).map((key) => (
                    <button key={key} aria-pressed={key === selected} onClick={() => change(key)}>
                      <span>{key === "optimized" ? "Optimized" : "Bin ID order"}</span>
                      <b>{km(p[key].metres)}</b>
                      <small>{p[key].us.toFixed(2)} µs</small>
                    </button>
                  ))}
                </div>
                <p className="saving">
                  {p.saving_pct
                    ? `${fmt(p.saving_pct, 2)}% shorter · ${km(p.baseline.metres - p.optimized.metres)} saved`
                    : "Both routes cover the same distance."}
                </p>
                <div className="between load">
                  <b>{p.optimized.order.length} stops</b>
                  <span>
                    {fmt(p.load)} / {fmt(p.capacity)} L
                  </span>
                </div>
                <Meter value={(p.load / p.capacity) * 100} />
                {!!p.deferred.length && (
                  <InfoLine>
                    {p.deferred.length} deferred by capacity · {p.deferred.map(tag).join(", ")}
                  </InfoLine>
                )}
                <Itinerary tour={p[selected]} link={link} />
                <p className="micro">
                  Distances follow the simulated road network. Timings measure route ordering and path
                  expansion.
                </p>
              </>
            )}
          </>
        ) : (
          <Empty title="No vehicle is available">
            <a href="#collections/fleet" className="textLink">
              Check vehicle status <ArrowRight />
            </a>
          </Empty>
        )}
      </div>
      {canWrite && p && p.optimized.order.length > 0 && (
        <div className="footAction">
          {selected === "baseline" ? (
            <Button className="wide" onClick={() => change("optimized")}>
              Return to optimized route
              <ArrowRight />
            </Button>
          ) : (
            <Run task={schedule} disabled={p.revision !== s.lab.revision} className="primary wide">
              Schedule trip <ArrowRight />
            </Run>
          )}
        </div>
      )}
    </>
  );
}
function TripPanel({ trip: t, link }: { trip: Trip; link: Linker }) {
  const { canWrite, feed, show, notice, close } = useApp();
  const completed = t.stops.filter((x) => x.state === "collected");
  const stop = t.stops.find((x) => x.state === "pending");
  const planned = t.state === "planned";
  const ended = !stop;
  const start = async () => {
    await feed.write(`trips/${t.id}/start`);
    notice("Trip started. Follow the blue route.");
  };
  const collect = async () => {
    if (!stop) return;
    const result = await feed.write<Trip>(`trips/${t.id}/collect`, { bin_id: stop.bin_id });
    close();
    notice(
      result.state === "completed" ? "All pickups confirmed. Vehicle released." : stop.name + " collected",
    );
  };
  return (
    <>
      <div className="panelHead slim">
        <Back page="collections" label="All collections" />
        <div className="between">
          <h1>Trip {String(t.id).padStart(3, "0")}</h1>
          <Tag value={cap(t.state)} />
        </div>
        <p>
          {t.vehicle_name} · {km(t.plan.optimized.metres)} planned
        </p>
        {!ended && <Steps n={planned ? 1 : 2} />}
      </div>
      <div className="scrollList planBody">
        {ended ? (
          <div className="doneBanner">
            <CircleCheck />
            <strong>{t.state === "completed" ? "Collection complete" : "Trip closed"}</strong>
            <span>{fmt(completed.reduce((n, b) => n + b.litres, 0))} L collected · Vehicle released</span>
          </div>
        ) : planned ? (
          <InfoLine>Start the trip to track the simulated vehicle and confirm each pickup.</InfoLine>
        ) : (
          <div className="nextStop">
            <small>Next pickup · Stop {stop.seq}</small>
            <strong>{stop.name}</strong>
            <TripStatus trip={t} />
          </div>
        )}
        <div className="between load">
          <b>
            {completed.length} of {t.stops.length} collected
          </b>
          <span>{fmt(t.plan.load)} L planned</span>
        </div>
        <Meter value={(completed.length / t.stops.length) * 100} />
        <Itinerary tour={t.plan.optimized} trip={t} link={link} />
        {!ended && canWrite && (
          <button className="textLink danger" onClick={() => show("cancel", t.id)}>
            Cancel trip
          </button>
        )}
      </div>
      <div className="footAction">
        {ended ? (
          <a className="btn primary wide" href="#overview">
            Return to overview <ArrowRight />
          </a>
        ) : canWrite ? (
          <Run className="btn primary wide" task={planned ? start : collect}>
            {planned ? (
              <>
                <Play />
                Start trip
              </>
            ) : (
              <>
                <Check />
                Confirm pickup · {fmt(stop.litres)} L
              </>
            )}
          </Run>
        ) : (
          <InfoLine>Updates from your operator appear here.</InfoLine>
        )}
      </div>
    </>
  );
}
export function Operations() {
  const { s, page, arg } = useApp();
  const [requested, setVehicle] = useState(0),
    [threshold, setThreshold] = useState(80);
  const [mode, change] = useState<"baseline" | "optimized">("optimized");
  const [filter, setFilter] = useState<Filter>("all"),
    [hover, setHover] = useState(0),
    [expanded, setExpanded] = useState(false);
  useEffect(() => {
    setFilter("all");
    setExpanded(false);
    change("optimized");
    setHover(0);
  }, [page, arg]);
  const id = Number(arg) || undefined;
  const planner = page === "plan";
  const visible = page === "trip" ? s.trips.find((t) => t.id === id) : undefined;
  const historic = useDetail<Trip>(page === "trip" && id && !visible ? "trips/" + id : "", 0);
  const trip = visible ?? historic.data;
  const available = s.vehicles.filter((v) => !v.trip_id && !v.maintenance);
  const vehicle = available.find((v) => v.id === requested)?.id || available[0]?.id || 0;
  const result = useDetail<Plan>(planner && vehicle ? "routes/preview" : "", s.lab.revision, {
    vehicle_id: vehicle,
    threshold,
  });
  const focus =
    trip?.stops.find((st) => st.state === "pending")?.bin_id ?? (page === "map" ? id : undefined);
  const done = useMemo(
    () => trip?.stops.filter((x) => x.state === "collected").map((x) => x.bin_id),
    [trip],
  );
  const link = { hover, setHover };
  const board = page === "overview" || page === "map";
  let content: ReactNode;
  if (board) content = <Board filter={filter} link={link} />;
  else if (planner)
    content = (
      <Dispatcher
        {...{ link, selected: mode, change, vehicle, setVehicle, threshold, setThreshold, result }}
      />
    );
  else
    content =
      !trip && id && !historic.error ? (
        <Loading label="Opening trip…" />
      ) : trip ? (
        <TripPanel trip={trip} link={link} />
      ) : (
        <Empty title="Trip unavailable">
          <a className="textLink" href="#collections">
            Return to collections
          </a>
        </Empty>
      );
  return (
    <div className={"ops " + (expanded ? "expanded" : "") + (board ? " board" : " routing")}>
      <MapView
        {...link}
        filter={board ? filter : "all"}
        focus={focus}
        basemap={expanded}
        toggle={() => setExpanded(!expanded)}
        tour={trip?.plan.optimized ?? (planner ? result.data?.[mode] : undefined)}
        tripId={trip?.id}
        done={done}
      />
      <div className="mapToolbar">
        {board ? (
          <div className="segments filter" aria-label="Map filter">
            {(["all", "due", "full"] as const).map((f) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === "all" ? "All bins" : cap(f)}
                <span>
                  {s.bins.filter((b) => f === "all" || (f === "full" ? b.fill === 100 : b.due)).length}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="routeTitle">
            {trip?.state === "active" ? (
              <>
                <LocateFixed />
                <TripStatus trip={trip} />
              </>
            ) : (
              <>
                <MapPin />
                {trip ? trip.vehicle_name : mode === "optimized" ? "Optimized route" : "Bin ID order"}
              </>
            )}
          </div>
        )}
      </div>
      {board && openTrips(s).length > 0 && (
        <a className="watch" href="#collections">
          <Clock3 />
          {openTrips(s).length} open
        </a>
      )}
      <section key={page + arg} className="taskPanel">
        {content}
      </section>
    </div>
  );
}
