import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigation, Focus, Minus, Plus, Maximize2, Minimize2 } from "lucide-react";
import { artwork, point } from "./cartography";
import { useApp, IconBtn } from "./common";
import { tone, fmt, tag, type Tour, type Bin } from "./model";
const glyphs = {
  bin: '<path d="M4 6h16m-11 0V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6"/>',
  depot: '<path d="M2 21V8l10-5 10 5v13zM6 21V10h12v11M6 14h12M6 18h12"/>',
  truck:
    '<path d="M2 18V5h12v13H8m6-9h4l4 5v4h-2m-6 0h2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
};
const glyph = (kind: keyof typeof glyphs) =>
  `<svg viewBox="0 0 24 24" width="17" height="17" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="none">${glyphs[kind]}</svg>`;
const icon = (className: string, content: string) =>
  L.divIcon({ className: "station " + className, iconSize: [30, 30], html: `<span>${content}</span>` });
const less = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export type Filter = "all" | "due" | "full";
type Props = {
  tour?: Tour;
  focus?: number;
  hover: number;
  filter: Filter;
  setHover: (id: number) => void;
  basemap: boolean;
  toggle: () => void;
  done?: number[];
  tripId?: number;
};
export default function MapView({
  tour,
  focus,
  hover,
  filter,
  setHover,
  basemap,
  toggle,
  done,
  tripId,
}: Props) {
  const {
    s: { campus, bins, trips },
    show,
    dark,
    feed,
  } = useApp();
  const active = trips.some((t) => t.id === tripId && t.state === "active");
  const [follow, setFollow] = useState(false);
  useEffect(() => {
    setFollow(false);
  }, [active, tripId]);
  const element = useRef<HTMLDivElement>(null),
    ref = useRef<L.Map | null>(null),
    pins = useRef(new Map<number, L.Marker>()),
    fit = useRef(() => {});
  const latest = useRef({ bins, show, setHover });
  latest.current = { bins, show, setHover };
  const coords = (site: number) => point(campus.nodes[site].x, campus.nodes[site].y);
  const street = useRef<L.ImageOverlay | null>(null);
  useLayoutEffect(() => {
    const el = element.current!;
    const map = L.map(el, {
      crs: L.CRS.Simple,
      zoomSnap: 0,
      zoomDelta: 0.65,
      zoomControl: false,
      attributionControl: false,
      maxZoom: 2,
      minZoom: -5,
      scrollWheelZoom: true,
      zoomAnimation: !less(),
      maxBounds: [
        [-800, -650],
        [1450, 1750],
      ],
      maxBoundsViscosity: 0.85,
    });
    ref.current = map;
    const bounds = L.latLngBounds(campus.nodes.map((_, i) => coords(i)));
    fit.current = () => {
      map.setMinZoom(-5);
      const compact = el.clientWidth < 620 || el.clientHeight < 490;
      const w = compact ? 18 : 42,
        top = compact ? 48 : 83,
        bottom = compact ? 20 : 78;
      map.fitBounds(bounds, {
        animate: false,
        paddingTopLeft: [w, top],
        paddingBottomRight: [compact ? 56 : w, bottom],
      });
      map.setMinZoom(map.getZoom() - 0.55);
    };
    fit.current();
    map.on("dragstart", () => setFollow(false));
    let first = true;
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
      if (!first) fit.current();
      first = false;
    });
    observer.observe(el);
    const depot = L.marker(coords(0), {
      icon: icon("depot", glyph("depot")),
      title: "Service depot",
      alt: "Service depot",
    }).addTo(map);
    depot.bindTooltip("Service depot", { direction: "bottom", offset: [0, 8] });
    depot.on("click", () => latest.current.show("site", 0));
    return () => {
      observer.disconnect();
      map.remove();
      pins.current.clear();
      ref.current = null;
    };
  }, [campus]);
  useEffect(() => {
    street.current?.remove();
    street.current = L.imageOverlay(
      artwork(campus, dark),
      [
        [-870, -650],
        [1530, 1750],
      ],
      { interactive: false },
    ).addTo(ref.current!);
  }, [campus, dark]);
  useEffect(() => {
    const map = ref.current!;
    const current = new Set<number>();
    function place(key: number, site: number, name: string, cls: string, html: string, b?: Bin) {
      current.add(key);
      const title = b ? `${name} · ${fmt(b.fill)}% · ${tag(b.id)}` : name;
      let pin = pins.current.get(key);
      if (!pin) {
        pin = L.marker(coords(site), { title, alt: title, riseOnHover: true, icon: icon(cls, html) }).addTo(
          map,
        );
        const tip = document.createElement("span");
        tip.textContent = title;
        pin.bindTooltip(tip, { direction: "top", offset: [0, -11] });
        pin.on("click", () =>
          key > 0 ? latest.current.show("bin", key) : latest.current.show("site", site),
        );
        pin.on("mouseover", () => latest.current.setHover(key));
        pin.on("mouseout", () => latest.current.setHover(0));
        pins.current.set(key, pin);
      }
      const p = pin,
        el = p.getElement()!;
      const signature = cls + "-" + site + "-" + html + "-" + name;
      if (el.dataset.sync !== signature) {
        p.setLatLng(coords(site));
        p.setIcon(icon(cls, html));
        const now = p.getElement()!;
        now.dataset.sync = signature;
        if (b && ((!tour && b.due) || b.id === focus)) {
          const label = document.createElement("small");
          label.textContent = name;
          now.appendChild(label);
        }
      }
      const now = p.getElement()!;
      now.title = title;
      now.setAttribute("aria-label", title);
      const tip = p.getTooltip()?.getContent();
      if (tip instanceof HTMLElement) tip.textContent = title;
    }
    for (const b of bins) {
      const index = tour?.sites.indexOf(b.node) ?? -1;
      if (index >= 0 && tour?.order[index] !== b.id) continue;
      if (!tour && ((filter === "due" && !b.due) || (filter === "full" && b.fill < 100))) continue;
      let cls = index >= 0 ? (done?.includes(b.id) ? "visited" : "stop") : tour ? "dim" : tone(b);
      if (focus === b.id) cls += " focus";
      place(
        b.id,
        b.node,
        b.name,
        cls,
        index >= 0 ? (done?.includes(b.id) ? "✓" : String(index + 1)) : glyph("bin"),
        b,
      );
    }
    tour?.sites.forEach((site, i) => {
      if (!current.has(tour.order[i]))
        place(-site, site, "Recorded stop " + (i + 1), "stop", String(i + 1));
    });
    for (const [key, p] of pins.current)
      if (!current.has(key)) {
        p.remove();
        pins.current.delete(key);
      }
  }, [bins, campus, tour, filter, focus, done]);
  useEffect(() => {
    for (const [key, pin] of pins.current) {
      const active = key === hover;
      pin.setZIndexOffset(active ? 1200 : 0);
      pin.getElement()?.classList.toggle("linked", active);
    }
  }, [hover, bins, tour]);
  useEffect(() => {
    const p = focus && pins.current.get(focus);
    if (p)
      ref.current!.panInside(p.getLatLng(), {
        paddingTopLeft: [35, 65],
        paddingBottomRight: [63, 44],
        animate: !less(),
      });
  }, [focus, campus]);
  const shape = tour?.path.join("-");
  useEffect(() => {
    if (!tour || tour.path.length < 2) return;
    const map = ref.current!,
      g = L.layerGroup().addTo(map);
    const line = tour.path.map(coords);
    L.polyline(line, { interactive: false, color: dark ? "#182c25" : "#fff", weight: 9 }).addTo(g);
    L.polyline(line, {
      interactive: false,
      color: dark ? "#79b5ff" : "#2266ce",
      weight: 5,
      lineCap: "round",
      className: "pathLine",
    }).addTo(g);
    return () => {
      g.remove();
    };
  }, [shape, campus, dark]);
  useEffect(() => {
    const map = ref.current!,
      trucks = new Map<number, L.Marker>();
    const update = () => {
      const seen = new Set<number>();
      for (const p of feed.points.get()) {
        if (tripId && tripId !== p.trip_id) continue;
        seen.add(p.trip_id);
        let marker = trucks.get(p.trip_id);
        const ll = point(p.x, p.y);
        if (!marker) {
          marker = L.marker(ll, {
            icon: icon("vehicle", glyph("truck")),
            title: "Simulated truck · trip " + p.trip_id,
            zIndexOffset: 1350,
          }).addTo(map);
          marker.on("click", () => {
            location.hash = "trip/" + p.trip_id;
          });
          marker.bindTooltip("Simulated truck · trip " + p.trip_id, { direction: "top", offset: [0, -12] });
          trucks.set(p.trip_id, marker);
        }
        marker.setLatLng(ll);
        marker.getElement()?.classList.toggle("arrived", p.arrived);
      }
      for (const [key, m] of trucks)
        if (!seen.has(key)) {
          m.remove();
          trucks.delete(key);
        }
    };
    const off = feed.points.subscribe(update);
    update();
    return () => {
      off();
      trucks.forEach((m) => m.remove());
    };
  }, [feed, campus, tripId]);
  // Stay on the vehicle until the user moves the map or resets the view.
  useEffect(() => {
    if (!follow || !active) return;
    const map = ref.current!;
    const locate = () => {
      const truck = feed.points.get().find((p) => p.trip_id === tripId);
      if (truck) map.setView(point(truck.x, truck.y), Math.max(map.getZoom(), 0.4), { animate: false });
    };
    locate();
    return feed.points.subscribe(locate);
  }, [follow, active, feed, campus, tripId]);
  return (
    <div className="mapFrame">
      {active && (
        <button
          className="follow"
          title="Follow vehicle"
          aria-label="Follow vehicle"
          aria-pressed={follow}
          onClick={() => {
            setFollow(!follow);
            if (follow) fit.current();
          }}
        >
          <Navigation />
          <span>{follow ? "Following" : "Follow vehicle"}</span>
        </button>
      )}
      <div ref={element} className="map" aria-label="Interactive offline campus map" />
      <div className="zoom">
        <IconBtn label={basemap ? "Show task panel" : "Expand map"} onClick={toggle}>
          {basemap ? <Minimize2 /> : <Maximize2 />}
        </IconBtn>
        <IconBtn
          label="Fit campus"
          onClick={() => {
            setFollow(false);
            fit.current();
          }}
        >
          <Focus />
        </IconBtn>
        <IconBtn label="Zoom in" onClick={() => ref.current?.zoomIn()}>
          <Plus />
        </IconBtn>
        <IconBtn label="Zoom out" onClick={() => ref.current?.zoomOut()}>
          <Minus />
        </IconBtn>
      </div>
      <div className="legend">
        {tour ? (
          <>
            <span>
              <i className="stop" />
              Stop
            </span>
            {!!done?.length && (
              <span>
                <i className="visited" />
                Collected
              </span>
            )}
          </>
        ) : (
          <>
            <span>
              <i className="normal" />
              Normal
            </span>
            <span>
              <i className="due" />
              Due ≥80%
            </span>
            <span>
              <i className="full" />
              Full
            </span>
          </>
        )}
        <span>
          <i className="depot" />
          Depot
        </span>
      </div>
      <span className="attrib">
        Simulated campus ·{" "}
        <a href="https://leafletjs.com" target="_blank" rel="noreferrer">
          Leaflet
        </a>
      </span>
    </div>
  );
}
