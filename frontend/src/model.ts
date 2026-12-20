export type Role = "admin" | "operator" | "viewer";
export interface User {
  id: number;
  role: Role;
  name: string;
  enabled?: number;
}
export interface Site {
  x: number;
  y: number;
  name: string;
}
export interface Campus {
  nodes: Site[];
  edges: [number, number][];
  width: number;
  height: number;
}
export interface Bin {
  id: number;
  node: number;
  name: string;
  type: string;
  capacity: number;
  fill: number;
  litres: number;
  score: number;
  due: boolean;
  recovered: number;
  residual: number;
  trip_id: number | null;
  forecast: {
    regression: number | null;
    moving: number | null;
    hours: number | null;
    rate: number;
    samples: number;
  };
}
export interface Vehicle {
  id: number;
  name: string;
  capacity: number;
  maintenance: number;
  trip_id: number | null;
}
export interface Tour {
  sites: number[];
  order: number[];
  path: number[];
  metres: number;
  us: number;
}
export interface Plan {
  threshold: number;
  vehicle_id: number;
  capacity: number;
  revision: number;
  load: number;
  deferred: number[];
  optimized: Tour;
  baseline: Tour;
  saving_pct: number;
}
export interface Stop {
  seq: number;
  bin_id: number;
  name: string;
  state: "collected" | "pending" | "skipped";
  litres: number;
}
export interface Trip {
  id: number;
  vehicle_id: number;
  vehicle_name: string;
  state: "planned" | "active" | "completed" | "cancelled";
  plan: Plan;
  stops: Stop[];
  hour: number;
  finished: number | null;
}
export interface Position {
  trip_id: number;
  vehicle_id: number;
  seq: number;
  bin_id: number;
  x: number;
  y: number;
  remaining_m: number;
  arrived: boolean;
}
export interface Reading {
  hour: number;
  cycle: number;
  fill: number;
  source: string;
}
export interface Pickup {
  id: number;
  trip_id: number | null;
  bin_id: number;
  name: string;
  type: string;
  hour: number;
  litres: number;
  source: string;
}
export interface Metric {
  n: number;
  mae: number | null;
  rmse: number | null;
}
export interface Report {
  days: number;
  daily: { day: number; litres: number; count: number; recovered: number }[];
  composition: { type: string; litres: number; recovered: number }[];
  hourly: { hour: number; avg_fill: number; due: number }[];
  routes: { baseline: number; optimized: number; count: number };
  regression: Metric;
  moving: Metric;
}
export interface Lab {
  revision: number;
  hour: number;
  scenario: string;
  seconds: number;
  running: number;
}
export interface Snapshot {
  bins: Bin[];
  campus: Campus;
  lab: Lab;
  trips: Trip[];
  vehicles: Vehicle[];
  pickups: Pickup[];
  analytics: Report;
}
export type Panel =
  | "bin"
  | "editBin"
  | "vehicle"
  | "member"
  | "password"
  | "help"
  | "alerts"
  | "search"
  | "exports"
  | "cancel"
  | "archiveBin"
  | "archiveVehicle"
  | "activity"
  | "account"
  | "sort"
  | "site";
export type Pop = { kind: Panel; id?: number };
export const fmt = (value: number, precision = 1) =>
  value.toLocaleString("en-US", { maximumFractionDigits: precision });
export const tag = (id: number) => "B" + String(id).padStart(3, "0");
export const stamp = (h: number) => `Day ${1 + Math.floor(h / 24)} · ${String(h % 24).padStart(2, "0")}:00`;
export const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${fmt(m, 0)} m`);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const tone = (b: Bin) => (b.fill >= 100 ? "full" : b.due ? "due" : "normal");
export const eta = (b: Bin) =>
  b.trip_id
    ? "Reserved"
    : b.fill >= 100
      ? "Full now"
      : b.forecast.hours === null
        ? b.forecast.samples < 2
          ? "Learning"
          : "Stable"
        : `~${b.forecast.hours} h to full`;
export const queue = (s: Snapshot) =>
  s.bins.filter((b) => b.due && !b.trip_id).sort((a, b) => b.score - a.score || a.id - b.id);
export const openTrips = (s: Snapshot) =>
  s.trips.filter((t) => t.state === "planned" || t.state === "active");
export const types = ["plastic", "food", "metal", "mixed"];
export const scenarios: Record<string, string> = {
  normal: "Normal day",
  lunch: "Lunch rush",
  festival: "Campus festival",
  quiet: "Quiet hours",
};
export const go = (page: string) => {
  location.hash = page;
};
export const err = (e: unknown) => (e instanceof Error ? e.message : "Request failed. Please try again.");
