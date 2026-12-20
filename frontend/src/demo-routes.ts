import type { Bin, Campus, Plan, Position, Tour, Trip, Vehicle } from "./model";

const names = [
  "Service depot", "South gate", "Hostel courtyard", "Residence east", "Fitness centre", "Bus terminal",
  "Recycling yard", "Hostel west", "Dining hall", "Student centre", "Sports complex", "East gate",
  "Workshop", "Design studio", "Central plaza", "Library", "Auditorium", "Visitor parking",
  "Innovation lab", "Engineering block", "Main canteen", "Science block", "Administration", "Medical centre",
  "West gate", "Research park", "North gate", "Lecture halls", "Faculty housing", "North parking",
];
export const campus: Campus = {
  width: 1100,
  height: 660,
  nodes: names.map((name, i) => ({
    name,
    x: [85, 255, 440, 620, 812, 1010][i % 6],
    y: [603, 462, 310, 164, 48][Math.floor(i / 6)],
  })),
  edges: [[1, 8], [9, 16], [16, 23]],
};
for (let i = 0; i < names.length; ++i) {
  if (i % 6 !== 5 && ![7, 10, 15, 19, 22].includes(i)) campus.edges.push([i, i + 1]);
  if (i < 24 && ![2, 4, 7, 10, 12, 15, 19, 22].includes(i)) campus.edges.push([i, i + 6]);
}

const n = names.length;
const distance = names.map((_, i) => names.map((_, j) => i === j ? 0 : Infinity));
const next = names.map(() => Array<number>(n).fill(-1));
for (const [a, b] of campus.edges) {
  const p = campus.nodes[a], q = campus.nodes[b];
  distance[a][b] = distance[b][a] = Math.hypot(p.x - q.x, p.y - q.y);
  next[a][b] = b;
  next[b][a] = a;
}
for (let k = 0; k < n; k++)
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const length = distance[i][k] + distance[k][j];
      if (length < distance[i][j] - 1e-8) {
        distance[i][j] = length;
        next[i][j] = next[i][k];
      }
    }

function road(from: number, to: number) {
  const path = [from];
  while (from !== to) {
    from = next[from][to];
    path.push(from);
  }
  return path;
}

export const round = (x: number) => Math.round(x * 100) / 100;
function tour(bins: Bin[], optimize: boolean): Tour {
  const start = performance.now();
  const jobs = bins.slice().sort((a, b) => a.id - b.id);
  const node = (i: number) => jobs[i]?.node ?? 0;
  if (optimize) {
    for (let i = 0; i < jobs.length; i++) {
      const near = node(i - 1);
      const best = jobs.slice(i).reduce((a, b) => {
        const delta = distance[near][b.node] - distance[near][a.node];
        return delta < 0 || (delta === 0 && b.id < a.id) ? b : a;
      });
      const j = jobs.indexOf(best, i);
      [jobs[i], jobs[j]] = [jobs[j], jobs[i]];
    }
    let improved: boolean;
    do {
      improved = false;
      for (let i = 0; i < jobs.length - 1; i++)
        for (let j = i + 1; j < jobs.length; j++) {
          const [a, b, c, d] = [node(i - 1), node(i), node(j), node(j + 1)];
          if (distance[a][c] + distance[b][d] + 1e-8 < distance[a][b] + distance[c][d]) {
            jobs.splice(i, j - i + 1, ...jobs.slice(i, j + 1).reverse());
            improved = true;
          }
        }
    } while (improved);
  }
  const path = [0];
  let metres = 0;
  for (let i = 0; i <= jobs.length; i++) {
    metres += distance[node(i - 1)][node(i)];
    path.push(...road(node(i - 1), node(i)).slice(1));
  }
  return {
    path, metres: round(metres), us: round((performance.now() - start) * 1000),
    sites: jobs.map((b) => b.node), order: jobs.map((b) => b.id),
  };
}

export function plan(bins: Bin[], vehicle: Vehicle, threshold: number, revision: number): Plan {
  const selected: Bin[] = [], deferred: number[] = [];
  let load = 0;
  for (const bin of bins.filter((b) => !b.trip_id && b.fill >= threshold)
    .sort((a, b) => b.score - a.score || a.id - b.id)) {
    const total = round(load + bin.litres);
    if (total > vehicle.capacity) deferred.push(bin.id);
    else {
      selected.push(bin);
      load = total;
    }
  }
  const baseline = tour(selected, false);
  let optimized = tour(selected, true);
  if (optimized.metres > baseline.metres) optimized = { ...baseline, us: optimized.us };
  return {
    threshold, revision, load, deferred, baseline, optimized,
    vehicle_id: vehicle.id, capacity: vehicle.capacity,
    saving_pct: baseline.metres ? round(100 * (1 - optimized.metres / baseline.metres)) : 0,
  };
}

export function position(trip: Trip, started: number, now: number): Position | null {
  const i = trip.stops.findIndex((s) => s.state === "pending");
  if (trip.state !== "active" || i < 0) return null;
  const sites = trip.plan.optimized.sites;
  const from = sites[i - 1] ?? 0, to = sites[i], length = distance[from][to];
  let travelled = Math.min(length, Math.max(0, now - started) * .12);
  const remaining = length - travelled;
  const path = road(from, to);
  let { x, y } = campus.nodes[to];
  for (let j = 1; j < path.length; j++) {
    const a = campus.nodes[path[j - 1]], b = campus.nodes[path[j]];
    const segment = Math.hypot(a.x - b.x, a.y - b.y);
    if (travelled < segment) {
      x = a.x + (b.x - a.x) * travelled / segment;
      y = a.y + (b.y - a.y) * travelled / segment;
      break;
    }
    travelled -= segment;
  }
  const stop = trip.stops[i];
  return {
    trip_id: trip.id, vehicle_id: trip.vehicle_id, seq: stop.seq, bin_id: stop.bin_id,
    x: round(x), y: round(y), arrived: remaining < .01, remaining_m: round(remaining),
  };
}
