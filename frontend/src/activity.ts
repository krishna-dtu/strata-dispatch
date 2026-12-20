import { fmt, stamp, scenarios, type Snapshot } from "./model";
export type Activity = { time: string; title: string; link: string; detail: string; revision: number };

// Summarize one atomic commit. Motion frames are intentionally kept out of the event log.
export function activity(last: Snapshot | null, next: Snapshot, resync = false, demo = false): Activity {
  const time = new Date().toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const { lab } = next;
  const record = (title: string, detail: string, link: string) => ({
    time,
    title,
    detail,
    link,
    revision: lab.revision,
  });
  if (!last || resync)
    return record(
      demo ? "Browser demo opened" : last ? "Workspace resynced" : "Connected to North Campus",
      stamp(lab.hour) + " · " + next.bins.length + " bins",
      "overview",
    );
  if (lab.hour !== last.lab.hour) {
    const changed = next.bins.filter((b) => last.bins.find((x) => x.id === b.id)?.fill !== b.fill).length;
    return record(
      scenarios[lab.scenario] + " · " + stamp(lab.hour),
      changed + " fill levels changed",
      "lab",
    );
  }
  if (
    lab.running !== last.lab.running ||
    lab.seconds !== last.lab.seconds ||
    lab.scenario !== last.lab.scenario
  )
    return record(
      lab.running ? "Simulation running" : "Simulation paused",
      scenarios[lab.scenario] + " · " + lab.seconds + " s per hour",
      "lab",
    );
  const p = next.pickups[0];
  if (p?.trip_id && last.pickups[0]?.id !== p.id) {
    const done = next.trips.find((t) => t.id === p.trip_id)?.state === "completed";
    return record(
      "Trip " + p.trip_id + (done ? " completed" : " · Pickup recorded"),
      p.name + " · " + fmt(p.litres) + " L",
      "trip/" + p.trip_id,
    );
  }
  for (const trip of next.trips) {
    const old = last.trips.find((t) => t.id === trip.id);
    if (!old || old.state !== trip.state)
      return record(
        "Trip " +
          trip.id +
          " " +
          { active: "started", planned: "scheduled", cancelled: "cancelled", completed: "completed" }[
            trip.state
          ],
        trip.vehicle_name + " · " + trip.stops.length + " stops",
        "trip/" + trip.id,
      );
  }
  for (const b of next.bins) {
    const old = last.bins.find((o) => o.id === b.id),
      link = "map/" + b.id;
    if (!old) return record(b.name, "Bin added · " + fmt(b.fill) + "% full", link);
    if (b.fill !== old.fill) return record(b.name, fmt(old.fill) + "% → " + fmt(b.fill) + "% full", link);
    if (old.name !== b.name || old.capacity !== b.capacity || old.node !== b.node || old.type !== b.type)
      return record(b.name, "Bin details updated", link);
  }
  const archived = last.bins.find((b) => !next.bins.some((x) => x.id === b.id));
  if (archived) return record(archived.name, "Bin archived", "bins");
  for (const v of next.vehicles) {
    const old = last.vehicles.find((x) => x.id === v.id);
    if (!old || old.name !== v.name || old.capacity !== v.capacity || old.maintenance !== v.maintenance)
      return record(
        v.name,
        (!old ? "Vehicle added" : "Vehicle updated") +
          " · " +
          (v.maintenance ? "Maintenance" : fmt(v.capacity) + " L"),
        "collections/fleet",
      );
  }
  const retired = last.vehicles.find((v) => !next.vehicles.some((x) => x.id === v.id));
  if (retired) return record(retired.name, "Vehicle archived", "collections/fleet");
  return record("Workspace updated", "Revision " + lab.revision, "overview");
}
