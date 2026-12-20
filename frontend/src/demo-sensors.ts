import { round } from "./demo-routes";
import { types, type Bin, type Lab, type Metric, type Pickup, type Reading, type Report, type Trip } from "./model";

export type Sensor = Pick<Bin, "id" | "node" | "name" | "type" | "capacity" | "fill" | "trip_id"> & {
  readings: Reading[];
};
export const recovery = (type: string) => type === "food" ? .4 : type === "mixed" ? .5 : .7;
const clamp = (fill: number) => Math.min(100, Math.max(0, fill));

export function forecast(history: Reading[]): Bin["forecast"] {
  const cycle = history.at(-1)?.cycle;
  const readings = [...new Map(history.filter((r) => r.cycle === cycle).map((r) => [r.hour, r])).values()]
    .slice(-12);
  const samples = readings.length;
  if (samples < 2) return { samples, hours: null, rate: 0, regression: null, moving: null };
  const last = readings[samples - 1];
  const avg = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const x = avg(readings.map((r) => r.hour)), y = avg(readings.map((r) => r.fill));
  const slope = readings.reduce((sum, r) => sum + (r.hour - x) * (r.fill - y), 0) /
    readings.reduce((sum, r) => sum + (r.hour - x) ** 2, 0);
  const recent = readings.slice(-4);
  const growth = avg(recent.slice(1).map((r, i) => (r.fill - recent[i].fill) / (r.hour - recent[i].hour)));
  const rate = Math.max(0, (growth + slope) / 2);
  return {
    samples, rate: round(rate),
    hours: rate > 1e-6 && last.fill < 100 ? Math.ceil((100 - last.fill) / rate) : null,
    regression: round(clamp(y + (last.hour + 1 - x) * slope)),
    moving: round(clamp(last.fill + growth)),
  };
}

export function binView({ readings, ...bin }: Sensor): Bin {
  const prediction = forecast(readings.slice(-48));
  const litres = round(bin.capacity * bin.fill / 100), recovered = round(litres * recovery(bin.type));
  return {
    ...bin, litres, recovered, residual: round(litres - recovered),
    due: bin.fill >= 80, forecast: prediction,
    score: round(bin.fill + Math.min(prediction.rate * 6, 25) + (bin.fill >= 100 ? 30 : 0)),
  };
}

export function record(bin: Sensor, hour: number, fill: number, source: string, newCycle = false) {
  bin.fill = round(clamp(fill));
  const cycle = (bin.readings.at(-1)?.cycle ?? 0) + Number(newCycle);
  const reading = { hour, cycle, source, fill: bin.fill };
  const last = bin.readings.at(-1);
  if (last?.hour === hour && last.cycle === cycle) bin.readings[bin.readings.length - 1] = reading;
  else bin.readings.push(reading);
  if (bin.readings.length > 720) bin.readings.shift();
}

export function advance(lab: Lab, bins: Sensor[], hours: number) {
  for (let i = 0; i < hours; i++) {
    const hour = ++lab.hour;
    for (const bin of bins) {
      if (bin.trip_id) continue;
      const base = .65 + ((bin.id * 17 + hour * 31 + Math.floor(hour / 3)) % 19) * .17;
      const factor = lab.scenario === "festival" ? 3.5 : lab.scenario === "quiet" ? .18 :
        lab.scenario === "lunch" ? (bin.type === "food" ? 5 : 1.3) : hour % 24 < 6 ? .3 : 1;
      record(bin, hour, bin.fill + base * factor, lab.scenario);
    }
  }
}

export function report(lab: Lab, bins: Sensor[], pickups: Pickup[], trips: Trip[], days: number): Report {
  const day = Math.floor(lab.hour / 24), first = day - days + 1;
  const daily = Array.from({ length: day - Math.max(0, first) + 1 }, (_, i) => ({
    day: Math.max(0, first) + i + 1, litres: 0, count: 0, recovered: 0,
  }));
  const composition = types.map((type) => ({ type, litres: 0, recovered: 0 }));
  for (const p of pickups) {
    const d = daily[Math.floor(p.hour / 24) - Math.max(0, first)];
    if (!d) continue;
    const c = composition.find((item) => item.type === p.type)!;
    const recovered = round(p.litres * recovery(p.type));
    d.count++;
    d.litres += p.litres;
    d.recovered += recovered;
    c.litres += p.litres;
    c.recovered += recovered;
  }
  const hourly = Array.from({ length: 24 }, (_, i) => {
    const hour = lab.hour - 23 + i;
    const level = bins.flatMap((b) => {
      const r = b.readings.filter((r) => r.hour === hour).at(-1);
      return r ? [r.fill] : [];
    });
    return {
      hour, avg_fill: level.length ? round(level.reduce((a, b) => a + b, 0) / level.length) : 0,
      due: level.filter((v) => v >= 80).length,
    };
  });
  const routes = { count: 0, baseline: 0, optimized: 0 };
  for (const t of trips) {
    if (t.state !== "completed" || Math.floor(t.finished! / 24) < first) continue;
    routes.count++;
    routes.baseline += t.plan.baseline.metres;
    routes.optimized += t.plan.optimized.metres;
  }
  const errors = { regression: { n: 0, absolute: 0, square: 0 }, moving: { n: 0, absolute: 0, square: 0 } };
  for (const bin of bins) {
    const past: Reading[] = [];
    for (const r of bin.readings) {
      const last = past.at(-1);
      if (last?.cycle !== r.cycle) past.length = 0;
      if (past.length >= 4 && r.hour >= first * 24 && last?.hour === r.hour - 1) {
        const prediction = forecast(past);
        for (const model of ["regression", "moving"] as const) {
          const delta = r.fill - prediction[model]!;
          errors[model].n++;
          errors[model].absolute += Math.abs(delta);
          errors[model].square += delta ** 2;
        }
      }
      past.push(r);
      if (past.length > 12) past.shift();
    }
  }
  const metric = ({ n, absolute, square }: typeof errors.moving): Metric => ({
    n, mae: n ? round(absolute / n) : null, rmse: n ? round(Math.sqrt(square / n)) : null,
  });
  return { days, daily, hourly, composition, routes, regression: metric(errors.regression), moving: metric(errors.moving) };
}
