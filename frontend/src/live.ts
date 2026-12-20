import { useEffect, useState, useSyncExternalStore } from "react";
import { activity, type Activity } from "./activity";
import type { Position, Snapshot } from "./model";
import { apiUrl, demo, saveSession, sessionToken, split, websocketUrl } from "./config";
import { demoCsv, demoPositions, demoRequest, demoSnapshot, observeDemo, type Method } from "./demo";
export type Health = "Connecting" | "Live" | "Reconnecting" | "Delayed" | "Demo" | "Demo storage error";
type Frame = {
  event: "snapshot" | "patch" | "motion" | "pulse";
  revision: number;
  from?: number;
  data?: Partial<Snapshot>;
  positions: Position[];
};
export async function api<T = unknown>(
  path: string,
  method: Method = "GET",
  body: unknown = {},
  signal?: AbortSignal,
): Promise<T> {
  if (demo) return await demoRequest(path, method, body, signal) as T;
  const r = await request(path, method, body, signal);
  const result = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401 && path !== "login") expire();
    throw new Error(result?.error || "Server request failed (" + r.status + ")");
  }
  if (!result) throw new Error("The server returned an invalid response");
  if (path === "login" || path === "setup") {
    const { token, ...user } = result;
    saveSession(token);
    return user as T;
  }
  if (path === "logout" || path === "password" || (path === "session" && !result.user)) saveSession();
  return result;
}
function request(path: string, method: Method = "GET", body: unknown = {}, signal?: AbortSignal) {
  const headers = new Headers();
  const token = sessionToken();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (method !== "GET") {
    headers.set("Content-Type", "application/json");
    headers.set("X-Strata", "1");
    if (split) headers.set("X-Strata-Session", "bearer");
  }
  return fetch(apiUrl(path), {
    method, credentials: split ? "omit" : "same-origin", headers, signal,
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}
function expire() {
  saveSession();
  window.dispatchEvent(new Event("strata-expired"));
}

export async function exportCsv(kind: string) {
  let file: Blob;
  if (demo) file = new Blob([demoCsv(kind)], { type: "text/csv;charset=utf-8" });
  else {
    const r = await request("export/" + kind);
    if (r.status === 401) expire();
    if (!r.ok) throw new Error("CSV export failed (" + r.status + ")");
    file = await r.blob();
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "strata-" + kind + ".csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Keep high-frequency vehicle frames separate. A motion event must never reset a form or rerender a chart.
class Store<T> {
  private listeners = new Set<() => void>();
  constructor(private value: T) {}
  get = () => this.value;
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  set(next: T) {
    if (next === this.value) return;
    this.value = next;
    for (const f of this.listeners) f();
  }
}
export class Feed {
  data = new Store<Snapshot | null>(null);
  status = new Store<Health>(demo ? "Demo" : "Connecting");
  log = new Store<Activity[]>([]);
  points = new Store<Position[]>([]);
  private ws?: WebSocket;
  private stopped = false;
  private timer = 0;
  private reconnect = 0;
  private attempts = 0;
  private last = Date.now();
  private loading = false;
  private seq = -1;
  private abort = new AbortController();
  private stopDemo?: () => void;
  start() {
    if (demo) {
      const motion = () => {
        const points = demoPositions(), previous = this.points.get();
        if (points.length !== previous.length || points.some((p, i) =>
          p.trip_id !== previous[i].trip_id || p.seq !== previous[i].seq ||
          p.remaining_m !== previous[i].remaining_m)) this.points.set(points);
      };
      const refresh = () => {
        try {
          const next = demoSnapshot();
          this.accept(next);
          motion();
        } catch {
          this.status.set("Demo storage error");
        }
      };
      refresh();
      this.stopDemo = observeDemo(refresh, motion, () => this.status.set("Demo storage error"));
      return;
    }
    this.connect();
    this.timer = window.setInterval(() => {
      const lag = Date.now() - this.last;
      if (lag > 20000 && this.ws) {
        this.ws.close();
        this.last = Date.now();
      }
      if (lag > 4500 && this.status.get() !== "Live") void this.recover();
    }, 1500);
    document.addEventListener("visibilitychange", this.visible);
    window.addEventListener("online", this.online);
    window.addEventListener("offline", this.offline);
  }
  private accept(next: Snapshot, resync = false) {
    const prev = this.data.get();
    const entry = activity(prev, next, resync, demo);
    this.log.set([entry, ...this.log.get()].slice(0, 30));
    this.seq = next.lab.revision;
    // The road graph is immutable for the lifetime of the app. Keep the map viewport on reconnect.
    if (prev && resync) next = { ...next, campus: prev.campus };
    this.data.set(next);
  }
  private visible = () => {
    if (!document.hidden && Date.now() - this.last > 15000) this.online();
  };
  private online = () => {
    if (this.ws) this.ws.close();
    else this.connect();
  };
  private offline = () => {
    this.ws?.close();
    this.status.set("Reconnecting");
  };
  stop() {
    this.stopped = true;
    this.stopDemo?.();
    clearTimeout(this.reconnect);
    clearInterval(this.timer);
    this.abort.abort();
    this.ws?.close();
    document.removeEventListener("visibilitychange", this.visible);
    window.removeEventListener("online", this.online);
    window.removeEventListener("offline", this.offline);
  }
  private connect() {
    if (this.stopped || this.ws) return;
    clearTimeout(this.reconnect);
    const token = sessionToken();
    if (split && !token) {
      expire();
      return;
    }
    const socket = new WebSocket(websocketUrl, token ? ["strata.v2", "session." + token] : []);
    this.ws = socket;
    socket.onmessage = (evt) => {
      if (this.stopped || this.ws !== socket) return;
      try {
        const f: Frame = JSON.parse(evt.data),
          prev = this.data.get();
        if (f.event === "snapshot") {
          if (!f.data?.campus) throw new Error("Missing snapshot");
          this.accept(f.data as Snapshot, true);
        } else if (f.event === "patch") {
          if (f.revision <= this.seq) return;
          if (!prev || f.from !== this.seq) throw new Error("Revision gap");
          this.accept({ ...prev, ...f.data });
        } else if (f.revision !== this.seq) throw new Error("Timeline changed");
        this.points.set(f.positions);
        this.last = Date.now();
        this.attempts = 0;
        this.status.set("Live");
      } catch {
        socket.close(4001, "Resync");
      }
    };
    socket.onclose = (evt) => {
      if (this.stopped || this.ws !== socket) return;
      this.ws = undefined;
      if (evt.code === 1008) {
        expire();
        return;
      }
      this.status.set("Reconnecting");
      this.reconnect = window.setTimeout(
        () => this.connect(),
        Math.min(6000, 400 * 2 ** this.attempts++) + Math.random() * 180,
      );
    };
  }
  private async recover() {
    if (this.loading || this.stopped) return;
    this.loading = true;
    const since = this.last;
    try {
      const data = await api<Snapshot & { positions: Position[] }>(
        "snapshot",
        "GET",
        {},
        this.abort.signal,
      );
      if (!this.stopped && since === this.last && data.lab.revision >= this.seq) {
        this.points.set(data.positions);
        if (!this.data.get() || data.lab.revision !== this.seq) this.accept(data, true);
        if (this.status.get() !== "Live") this.status.set("Delayed");
        this.last = Date.now();
      }
    } catch {
      /* The socket will retry. Keep the last confirmed data visible. */
    } finally {
      this.loading = false;
    }
  }
  async write<T = unknown>(path: string, body: unknown = {}, method: Method = "POST"): Promise<T> {
    const before = this.seq;
    const value = await api<T>(path, method, body);
    if (this.stopped || demo) return value;
    if (before === this.seq && this.status.get() === "Live") {
      await new Promise<void>((done) => {
        const finish = () => {
          unsubscribe();
          clearTimeout(timeout);
          done();
        };
        const unsubscribe = this.data.subscribe(finish);
        const timeout = setTimeout(finish, 800);
      });
    }
    if (before === this.seq) await this.recover();
    return value;
  }
}
export function useStore<T>(store: Store<T>) {
  return useSyncExternalStore(store.subscribe, store.get);
}
// Details that are not in the shared read model (bin history, route previews, admin audit).
export function useDetail<T>(path: string, revision: number, body?: object) {
  const key = JSON.stringify({ path, body });
  const [result, set] = useState<{ key: string; data?: T; error?: string }>({ key: "" });
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    api<T>(path, body ? "POST" : "GET", body, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) set({ key, data });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) set({ key, error: e.message });
      });
    return () => ctrl.abort();
  }, [key, revision]);
  return result.key === key ? result : ({ key } as typeof result);
}
