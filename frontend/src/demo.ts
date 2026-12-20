import { campus, plan, position, round } from "./demo-routes";
import { advance, binView, record, recovery, report, type Sensor } from "./demo-sensors";
import { scenarios, types, type Lab, type Pickup, type Snapshot, type Trip, type User, type Vehicle } from "./model";

export type Method = "GET" | "POST" | "PUT" | "DELETE";
type Audit = { id: number; at_utc: string; actor: string; action: string; hour: number };
type State = {
  lab: Lab;
  bins: Sensor[];
  vehicles: Vehicle[];
  trips: Trip[];
  pickups: Pickup[];
  audit: Audit[];
  ids: { bin: number; vehicle: number; trip: number; pickup: number };
  legs: Record<number, number>;
  nextTick: number;
};

const storageKey = "strata-demo-v1";
export const demoUser: User = { id: 1, name: "Demo operator", role: "admin" };
const initialHour = 13 * 24 + 14;
function seed(): State {
  const fixtures = [
    ["Campus Gate", 1, "plastic", 120, 40], ["Main Canteen", 20, "food", 240, 98],
    ["Library Walk", 15, "mixed", 120, 72], ["Sports Complex", 10, "plastic", 180, 89],
    ["Engineering Block", 19, "metal", 140, 84], ["North Gate", 26, "mixed", 180, 37],
    ["Dining Hall", 8, "food", 240, 100], ["Design Studio", 13, "mixed", 120, 51],
    ["Administration", 22, "plastic", 120, 42], ["Hostel West", 7, "mixed", 240, 93],
    ["Auditorium", 16, "metal", 140, 25], ["East Gate", 11, "plastic", 180, 81],
    ["Innovation Lab", 18, "metal", 120, 60], ["Central Plaza", 14, "plastic", 200, 87],
    ["Student Centre", 9, "food", 200, 62], ["Science Block", 21, "mixed", 120, 30],
    ["North Parking", 29, "metal", 160, 54], ["Bus Terminal", 5, "mixed", 200, 68],
  ] as const;
  const bins = fixtures.map(([name, node, type, capacity, fill], i): Sensor => ({
    id: i + 1, name, node, type, capacity, fill, trip_id: null,
    readings: Array.from({ length: 24 }, (_, j) => ({
      hour: initialHour - 23 + j, cycle: 1, fill: round(fill * (.2 + .8 * j / 23)), source: "simulated seed",
    })),
  }));
  const pickups = bins.map((bin, i) => ({
    id: i + 1, bin_id: bin.id, trip_id: null, name: bin.name, type: bin.type,
    hour: initialHour - 144 + i * 7, litres: round(bin.capacity * (.65 + i % 6 * .05)),
    source: "simulated seed",
  })).reverse();
  return {
    lab: { revision: 0, hour: initialHour, running: 0, seconds: 5, scenario: "normal" },
    bins, pickups, trips: [], audit: [], legs: {}, nextTick: 0,
    vehicles: [
      { id: 1, name: "SD-01 Atlas", capacity: 1600, maintenance: 0, trip_id: null },
      { id: 2, name: "SD-02 Finch", capacity: 650, maintenance: 0, trip_id: null },
      { id: 3, name: "SD-03 Orion", capacity: 1100, maintenance: 1, trip_id: null },
    ],
    ids: { bin: 18, vehicle: 3, trip: 0, pickup: 18 },
  };
}

let cached: State | undefined;
let raw: string | null | undefined;
const readers = new Set<() => void>();
function read(): State {
  const stored = localStorage.getItem(storageKey);
  if (cached && stored === raw) return cached;
  cached = stored === null ? seed() : JSON.parse(stored) as State;
  raw = stored;
  return cached;
}
function commit(state: State, action: string) {
  const id = ++state.lab.revision;
  state.audit.unshift({ id, action, actor: demoUser.name, hour: state.lab.hour, at_utc: new Date().toISOString() });
  state.audit = state.audit.slice(0, 100);
  const value = JSON.stringify(state);
  localStorage.setItem(storageKey, value);
  cached = state;
  raw = value;
  for (const refresh of readers) refresh();
}
const exclusive = <T,>(action: () => T): Promise<T> =>
  navigator.locks ? navigator.locks.request(storageKey, () => action()) : Promise.resolve().then(action);

export function demoSnapshot(): Snapshot {
  const { lab, bins, vehicles, trips, pickups } = read();
  return { campus, lab, bins: bins.map(binView), vehicles, trips, pickups: pickups.slice(0, 20),
    analytics: report(lab, bins, pickups, trips, 7) };
}
export function demoPositions() {
  const { trips, legs } = cached ?? read();
  const now = Date.now();
  return trips.flatMap((trip) => position(trip, legs[trip.id] ?? now, now) ?? []);
}
export function observeDemo(refresh: () => void, motion: () => void, fail: (e: unknown) => void) {
  readers.add(refresh);
  const storage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) refresh();
  };
  window.addEventListener("storage", storage);
  let ticking = false;
  const timer = window.setInterval(() => {
    motion();
    if (ticking || !cached?.lab.running || Date.now() < cached.nextTick) return;
    ticking = true;
    void exclusive(() => {
      const current = read(), now = Date.now();
      if (!current.lab.running || now < current.nextTick) return;
      const state = structuredClone(current);
      state.nextTick = now + state.lab.seconds * 1000;
      advance(state.lab, state.bins, 1);
      commit(state, "Simulated sensor tick");
    }).catch((e) => {
      clearInterval(timer);
      fail(e);
    }).finally(() => { ticking = false; });
  }, 250);
  return () => {
    readers.delete(refresh);
    window.removeEventListener("storage", storage);
    clearInterval(timer);
  };
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function find<T extends { id: number }>(items: T[], id: number, label: string) {
  const result = items.find((item) => item.id === id);
  check(result, label + " not found");
  return result;
}
function number(value: unknown, min: number, max: number, integer = false) {
  check(typeof value === "number" && Number.isFinite(value) && value >= min && value <= max &&
    (!integer || Number.isInteger(value)), "Enter a value between " + min + " and " + max);
  return value;
}
function name(value: unknown, max: number) {
  check(typeof value === "string" && value.trim() && value.length <= max, "Enter a valid name");
  return value.trim();
}

function preview(state: State, body: Record<string, unknown>) {
  const vehicle = find(state.vehicles, Number(body.vehicle_id), "Vehicle");
  check(!vehicle.trip_id && !vehicle.maintenance, "Choose an available vehicle");
  return plan(state.bins.map(binView), vehicle, number(body.threshold, 1, 100, true), state.lab.revision);
}
function editBin(s: State, id: number, method: Method, action: string, body: Record<string, unknown>) {
  const bin = id ? find(s.bins, id, "Bin") : undefined;
  check(!bin?.trip_id, "Bin is reserved by a trip");
  if (method === "DELETE" && bin) {
    s.bins = s.bins.filter((b) => b.id !== id);
    return;
  }
  if (action === "fill" && bin) {
    record(bin, s.lab.hour, bin.fill + number(body.amount ?? 10, .01, 100), "simulated manual");
    return binView(bin);
  }
  check(!bin || body.previous_fill === bin.fill, "New sensor reading. Reopen the bin to edit.");
  const node = number(body.node, 1, campus.nodes.length - 1, true);
  check(!s.bins.some((b) => b.node === node && b.id !== id), "This campus site is occupied");
  const label = name(body.name, 60), type = String(body.type);
  check(types.includes(type), "Choose a material");
  const capacity = number(body.capacity, 10, 2000, true), fill = round(number(body.fill, 0, 100));
  const target = bin ?? { id: ++s.ids.bin, node, type, name: label, capacity, fill, trip_id: null, readings: [] };
  if (!bin || bin.node !== node || bin.type !== type || bin.capacity !== capacity || bin.fill !== fill)
    record(target, s.lab.hour, fill, "simulated calibration", !!bin);
  Object.assign(target, { name: label, node, type, capacity });
  if (!bin) s.bins.push(target);
  return binView(target);
}
function editVehicle(s: State, id: number, method: Method, body: Record<string, unknown>) {
  const vehicle = id ? find(s.vehicles, id, "Vehicle") : undefined;
  check(!vehicle?.trip_id, "Vehicle is assigned to a trip");
  if (method === "DELETE" && vehicle) {
    s.vehicles = s.vehicles.filter((v) => v.id !== id);
    return;
  }
  const label = name(body.name, 48), capacity = number(body.capacity, 10, 50000, true);
  const target = vehicle ?? { id: ++s.ids.vehicle, name: label, capacity, maintenance: 0, trip_id: null };
  Object.assign(target, { name: label, capacity, maintenance: Number(body.maintenance === true) });
  if (!vehicle) s.vehicles.push(target);
  return target;
}
function updateTrip(s: State, id: number, action: string, body: Record<string, unknown>) {
  if (!id) {
    check(body.revision === s.lab.revision, "The collection queue changed. Review the new route.");
    const p = preview(s, body);
    check(p.optimized.order.length, "No bins fit this route");
    const vehicle = find(s.vehicles, p.vehicle_id, "Vehicle");
    const trip: Trip = {
      id: ++s.ids.trip, vehicle_id: vehicle.id, vehicle_name: vehicle.name, state: "planned", plan: p,
      hour: s.lab.hour, finished: null,
      stops: p.optimized.order.map((binId, i) => {
        const bin = find(s.bins, binId, "Bin");
        bin.trip_id = s.ids.trip;
        return { seq: i + 1, bin_id: bin.id, name: bin.name, litres: binView(bin).litres, state: "pending" };
      }),
    };
    vehicle.trip_id = trip.id;
    s.trips.unshift(trip);
    return trip;
  }
  const trip = find(s.trips, id, "Trip");
  check(trip.state === "planned" || trip.state === "active", "Trip is already closed");
  if (action === "start") {
    check(trip.state === "planned", "Trip is already active");
    trip.state = "active";
    s.legs[id] = Date.now();
    return trip;
  }
  if (action === "collect") {
    const stop = trip.stops.find((s) => s.state === "pending");
    check(trip.state === "active" && stop && stop.bin_id === body.bin_id, "Confirm the next stop in order");
    const bin = find(s.bins, stop.bin_id, "Bin");
    stop.state = "collected";
    bin.trip_id = null;
    record(bin, s.lab.hour, 0, "simulated pickup", true);
    s.pickups.unshift({ id: ++s.ids.pickup, bin_id: bin.id, trip_id: id, name: bin.name,
      type: bin.type, hour: s.lab.hour, litres: stop.litres, source: "simulated trip" });
    s.pickups = s.pickups.slice(0, 1000);
    if (trip.stops.some((s) => s.state === "pending")) {
      s.legs[id] = Date.now();
      return trip;
    }
    trip.state = "completed";
  } else {
    check(action === "cancel", "Unknown trip operation");
    trip.state = "cancelled";
    for (const stop of trip.stops.filter((s) => s.state === "pending")) {
      stop.state = "skipped";
      find(s.bins, stop.bin_id, "Bin").trip_id = null;
    }
  }
  trip.finished = s.lab.hour;
  find(s.vehicles, trip.vehicle_id, "Vehicle").trip_id = null;
  delete s.legs[id];
  return trip;
}

export async function demoRequest(path: string, method: Method, payload: unknown, signal?: AbortSignal): Promise<unknown> {
  signal?.throwIfAborted();
  const body = payload as Record<string, unknown>;
  const [group, key, action] = path.split("/");
  const id = Number(key || 0);
  const current = read();
  if (method === "GET") {
    if (group === "session") return { user: demoUser, setup: false };
    if (group === "audit") return current.audit;
    if (group === "analytics") return report(current.lab, current.bins, current.pickups, current.trips, id || 7);
    if (group === "bins" && action === "history") return find(current.bins, id, "Bin").readings.slice(-168).reverse();
  }
  if (path === "routes/preview") return preview(current, body);
  return exclusive(() => {
    signal?.throwIfAborted();
    const s = structuredClone(read());
    let result;
    switch (group) {
      case "bins":
        result = editBin(s, id, method, action, body);
        break;
      case "vehicles":
        result = editVehicle(s, id, method, body);
        break;
      case "trips":
        result = updateTrip(s, id, action, body);
        break;
      case "lab":
        if (action || key === "step") advance(s.lab, s.bins, number(body.hours, 1, 24, true));
        else {
          const scenario = String(body.scenario);
          check(Object.hasOwn(scenarios, scenario), "Choose a simulation scenario");
          Object.assign(s.lab, { scenario, running: Number(body.running === true),
            seconds: number(body.seconds, 2, 300, true) });
          s.nextTick = s.lab.running ? Date.now() + s.lab.seconds * 1000 : 0;
        }
        result = s.lab;
        break;
      default:
        throw new Error("This action requires a server workspace");
    }
    commit(s, method + " /" + path);
    return result ?? { ok: true };
  });
}

export function demoCsv(kind: string): string {
  const { bins, pickups, trips } = read();
  const rows: unknown[][] = [];
  switch (kind) {
    case "bins":
      rows.push(["id", "name", "node", "type", "capacity", "fill"]);
      for (const b of bins) rows.push([b.id, b.name, b.node, b.type, b.capacity, b.fill]);
      break;
    case "pickups":
      rows.push(["id", "hour", "trip_id", "bin_id", "name", "type", "litres", "recovered", "source"]);
      for (const p of pickups) rows.push([p.id, p.hour, p.trip_id, p.bin_id, p.name, p.type,
        p.litres, round(p.litres * recovery(p.type)), p.source]);
      break;
    case "routes":
      rows.push(["id", "vehicle_name", "hour", "finished", "state", "baseline_m", "optimized_m"]);
      for (const t of trips) rows.push([t.id, t.vehicle_name, t.hour, t.finished, t.state,
        t.plan.baseline.metres, t.plan.optimized.metres]);
      break;
    case "readings":
      rows.push(["bin_id", "hour", "cycle", "fill", "source"]);
      for (const b of bins)
        for (const r of b.readings) rows.push([b.id, r.hour, r.cycle, r.fill, r.source]);
      break;
    default:
      throw new Error("Unknown export");
  }
  return rows.map((row, i) => [i ? "simulation" : "dataset", ...row.map((cell) => {
    if (typeof cell !== "string") return cell ?? "";
    const safe = /^(\s*[=+@-]|[\t\r\n])/.test(cell) ? "'" + cell : cell;
    return '"' + safe.replaceAll('"', '""') + '"';
  })].join(",")).join("\r\n") + "\r\n";
}
