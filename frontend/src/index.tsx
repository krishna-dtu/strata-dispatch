import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  ArrowRight,
  Sun,
  Moon,
  Bell,
  Activity,
  WifiOff,
  Menu,
  MapPin,
  ChevronRight,
  Play,
  Pause,
  CircleHelp,
  ChevronsUpDown,
  Eye,
  EyeOff,
  ArrowUpRight,
  Check,
  TriangleAlert,
  X,
  Radio,
  LockKeyhole,
} from "lucide-react";
import { Feed, api, useStore } from "./live";
import { demo, split } from "./config";
import { err, stamp, queue, type User, type Pop } from "./model";
import { Brand, Button, Context, IconBtn, Loading, nav, useApp, Warning } from "./common";
import { Operations } from "./operations";
import { Assets, Collections, Simulation, Insights, Team } from "./pages";
import { Modal } from "./modal";
const code = location.hash.startsWith("#setup=") ? location.hash.slice(7) : "";
if (code) history.replaceState(null, "", location.pathname);
function Login({ setup, onUser }: { setup: boolean; onUser: (u: User) => void }) {
  const [visible, reveal] = useState(false),
    [error, fail] = useState(""),
    [busy, set] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    if (setup && code) body.code = code;
    set(true);
    fail("");
    try {
      onUser(await api<User>(setup ? "setup" : "login", "POST", body));
    } catch (x) {
      fail(err(x));
    } finally {
      set(false);
    }
  }
  return (
    <div className="signin">
      <main>
        <Brand />
        <form onSubmit={submit}>
          <h1>{setup ? "Set up your campus" : "Welcome back"}</h1>
          <p>
            {setup
              ? "Create the first administrator account for this workspace."
              : "Sign in to manage waste collection at North Campus."}
          </p>
          {setup && !code && (
            <label>
              Setup code
              <input name="code" required placeholder="Copy from the server log" />
              <small>Use the characters after #setup= in the server log.</small>
            </label>
          )}
          <label>
            Username
            <input
              autoFocus={!setup}
              name="name"
              defaultValue={setup ? "admin" : ""}
              required
              minLength={3}
              maxLength={32}
              autoComplete="username"
              placeholder="Username"
            />
          </label>
          <label>
            Password
            <div className="reveal">
              <input
                autoFocus={setup}
                name="password"
                type={visible ? "text" : "password"}
                autoComplete={setup ? "new-password" : "current-password"}
                placeholder={setup ? "At least 12 characters" : "Password"}
                minLength={setup ? 12 : 1}
                maxLength={128}
                required
              />
              <IconBtn label={visible ? "Hide password" : "Show password"} onClick={() => reveal(!visible)}>
                {visible ? <EyeOff /> : <Eye />}
              </IconBtn>
            </div>
          </label>
          <Warning msg={error} />
          <Button type="submit" className="primary wide" disabled={busy}>
            {busy ? "Please wait…" : setup ? "Create account" : "Sign in"}
            <ArrowRight />
          </Button>
        </form>
        <footer>
          <LockKeyhole size={14} />
          {split || location.protocol === "https:" ? "Server workspace" : "Local workspace"}
        </footer>
      </main>
      <div className="cover">
        <div className="plate">
          <span>STRATA &nbsp;/&nbsp; NORTH CAMPUS</span>
          <span>01</span>
        </div>
        <svg viewBox="0 0 670 730" aria-hidden="true">
          <defs>
            <pattern id="paper" width="25" height="25" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="#82b7a0" opacity=".45" />
            </pattern>
          </defs>
          <rect width="670" height="730" fill="url(#paper)" />
          <g transform="rotate(-22 335 365)" strokeLinecap="round" strokeLinejoin="round" fill="none">
            {Array.from({ length: 10 }, (_, i) => (
              <path
                key={i}
                d={`M${-84 + i * 102} -200v1200 M-200 ${-40 + i * 103}h1100`}
                stroke="#356757"
                strokeWidth="2"
              />
            ))}
            <path
              d="M-120 269H120V475H426V578H845 M324-40V166H630V372H850 M528 578V900 M222-170V63H-140M-180 681H220L350 820"
              stroke="#407360"
              strokeWidth="10"
            />
            <path d="M-115 372H120V166H324V475H528V269H731V470" stroke="#c5f19e" strokeWidth="7" />
            {[
              [120, 372],
              [120, 166],
              [324, 166],
              [324, 269],
              [324, 475],
              [528, 475],
              [528, 269],
            ].map(([x, y], i) => (
              <g key={i} transform={`translate(${x} ${y}) rotate(22)`}>
                <circle r="24" stroke="#c5f19e" strokeWidth="2" fill="#11523c" />
                <text textAnchor="middle" y="6" fontWeight="600" fontSize="17" fill="#fff">
                  {i + 1}
                </text>
              </g>
            ))}
          </g>
        </svg>
        <div className="plate">
          <span>Campus collection routes</span>
          <span>SIMULATION</span>
        </div>
      </div>
    </div>
  );
}
function Navigation({ dismiss }: { dismiss: () => void }) {
  const { s, user, page, show, canWrite, feed, notice } = useApp();
  const running = !!s.lab.running;
  return (
    <aside className="rail">
      <Brand />
      <nav aria-label="Main navigation">
        {nav.map(({ key, label, icon: Icon }, i) => (
          <div key={key}>
            {(i === 0 || i === 4) && <small>{i ? "Management" : "Operations"}</small>}
            <a
              onClick={dismiss}
              href={"#" + key}
              aria-current={
                page === key || (key === "collections" && ["trip", "plan"].includes(page))
                  ? "page"
                  : undefined
              }
            >
              <Icon />
              {label}
              {key === "bins" && queue(s).length > 0 && <span>{queue(s).length}</span>}
            </a>
          </div>
        ))}
      </nav>
      <div className="railBottom">
        <button className="guide" onClick={() => show("help")}>
          <CircleHelp />
          Quick guide
          <ArrowUpRight />
        </button>
        <div className="timer">
          <a onClick={dismiss} href="#lab">
            <span>
              <Radio />
              {running ? "Simulating" : "Simulation paused"}
            </span>
            <strong>{stamp(s.lab.hour)}</strong>
          </a>
          {canWrite && (
            <IconBtn
              label={running ? "Pause simulation" : "Start simulation"}
              onClick={() => {
                feed
                  .write(
                    "lab",
                    { running: !running, seconds: s.lab.seconds, scenario: s.lab.scenario },
                    "PUT",
                  )
                  .catch((x) => notice(err(x), true));
              }}
            >
              {running ? <Pause /> : <Play />}
            </IconBtn>
          )}
        </div>
        <button className="person" onClick={() => show("account")}>
          <b>{user.name.slice(0, 2).toUpperCase()}</b>
          <span>
            <strong>{user.name}</strong>
            <small>{demo ? "Browser workspace" : user.role === "admin" ? "Administrator" : user.role}</small>
          </span>
          <ChevronsUpDown />
        </button>
      </div>
    </aside>
  );
}
function Frame({ pop, setPop }: { pop: Pop | null; setPop: (p: Pop | null) => void }) {
  const { s, show, page, dark, toggle, feed } = useApp();
  const status = useStore(feed.status);
  const [menu, toggleMenu] = useState(false);
  const title =
    page === "plan"
      ? "Route planner"
      : page === "trip"
        ? "Trip details"
        : nav.find((v) => v.key === page)?.label;
  const isMap = ["overview", "map", "plan", "trip"].includes(page);
  const count = s.bins.filter((b) => b.due && !b.trip_id).length;
  useEffect(() => {
    if (pop) toggleMenu(false);
  }, [pop]);
  useEffect(() => {
    document.title = title + " · Strata Dispatch";
    toggleMenu(false);
    document.getElementById("view")?.scrollTo(0, 0);
  }, [page, title]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!pop) setPop({ kind: "search" });
      }
      if (e.key === "Escape") toggleMenu(false);
      if (e.target === document.body && !pop && e.key === "?") setPop({ kind: "help" });
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [pop, setPop]);
  return (
    <div className={"shell " + (menu && !pop ? "menuOpen" : "")}>
      <button className="backdrop" aria-label="Close navigation" onClick={() => toggleMenu(false)} />
      <Navigation dismiss={() => toggleMenu(false)} />
      <div className="work">
        <header>
          <div className="breadcrumb">
            <span className="hamburger">
              <IconBtn label="Open navigation" onClick={() => toggleMenu(true)}>
                <Menu />
              </IconBtn>
            </span>
            <a href="#overview">
              <MapPin size={16} />
              North Campus
            </a>
            <ChevronRight size={14} />
            <strong>{title}</strong>
          </div>
          <div className="tools">
            <button className="jump" aria-label="Search workspace" onClick={() => show("search")}>
              <Search />
              <span>Search workspace</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className={"connection " + (status === "Live" || status === "Demo" ? "" : "warn")}
              onClick={() => show("activity")}
              title={demo ? "Demo activity" : "Live activity"}
            >
              {demo ? <Activity /> : status === "Live" ? <i /> : <WifiOff />}
              {status}
            </button>
            <IconBtn label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={toggle}>
              {dark ? <Sun /> : <Moon />}
            </IconBtn>
            <IconBtn label="Alerts" onClick={() => show("alerts")}>
              <Bell />
              {!!count && <i className="unread" />}
            </IconBtn>
          </div>
        </header>
        {demo ? (
          <div className="connectionBar demoBar">
            <Activity />
            {status === "Demo storage error"
              ? "Demo mode · Browser storage is unavailable. Reload to retry."
              : "Demo mode · Simulated sensors, vehicles and collections. Changes stay in this browser."}
          </div>
        ) : status !== "Live" && (
          <div className="connectionBar">
            <Activity />{" "}
            {status === "Delayed"
              ? "Using periodic snapshots while reconnecting."
              : "Reconnecting to the server. Showing the last confirmed data."}
          </div>
        )}
        <main id="view" className={isMap ? "spatial" : "page"}>
          {isMap ? (
            <Operations />
          ) : page === "bins" ? (
            <Assets />
          ) : page === "collections" ? (
            <Collections />
          ) : page === "lab" ? (
            <Simulation />
          ) : page === "analytics" ? (
            <Insights />
          ) : (
            <Team />
          )}
        </main>
        <div className="mobileNav">
          {nav.slice(0, 4).map(({ key, icon: Icon, label }) => (
            <a
              key={key}
              href={"#" + key}
              aria-current={
                page === key || (key === "collections" && ["trip", "plan"].includes(page))
                  ? "page"
                  : undefined
              }
            >
              <Icon />
              {key === "map" ? "Map" : key === "bins" ? "Bins" : label}
            </a>
          ))}
          <button onClick={() => toggleMenu(true)}>
            <Menu />
            More
          </button>
        </div>
      </div>
      {pop && <Modal key={pop.kind + pop.id} pop={pop} />}
    </div>
  );
}
const readRoute = () => location.hash.slice(1) || location.pathname.replace(/^\/+|\/+$/g, "");
function Workspace({ user, exit }: { user: User; exit: () => void }) {
  const [feed] = useState(() => new Feed());
  const s = useStore(feed.data);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const [route, navigate] = useState(readRoute);
  const [pop, setPop] = useState<Pop | null>(null);
  const [snack, setSnack] = useState<{ text: string; bad: boolean } | null>(null);
  const timer = useRef(0);
  const notice = useCallback((text: string, bad = false) => {
    clearTimeout(timer.current);
    setSnack({ text, bad });
    timer.current = window.setTimeout(() => setSnack(null), 3500);
  }, []);
  useEffect(() => {
    feed.start();
    const onNav = () => {
      navigate(readRoute());
      setPop(null);
    };
    window.addEventListener("hashchange", onNav);
    window.addEventListener("popstate", onNav);
    window.addEventListener("strata-expired", exit);
    return () => {
      feed.stop();
      clearTimeout(timer.current);
      window.removeEventListener("hashchange", onNav);
      window.removeEventListener("popstate", onNav);
      window.removeEventListener("strata-expired", exit);
    };
  }, [feed, exit]);
  const prev = useRef(s);
  useEffect(() => {
    if (!s) return;
    const old = prev.current;
    prev.current = s;
    if (old) {
      const crossed = s.bins.filter((b) => {
        const before = old.bins.find((v) => v.id === b.id);
        return before && ((b.due && !before.due) || (b.fill === 100 && before.fill < 100));
      });
      if (crossed.length)
        notice(
          crossed.length === 1
            ? crossed[0].name + (crossed[0].fill === 100 ? " is full" : " is due for collection")
            : crossed.length + " new bin alerts",
        );
    }
  }, [s, notice]);
  const show = useCallback((kind: Pop["kind"], id?: number) => setPop({ kind, id }), []);
  const theme = useCallback(() => {
    const key = dark ? "light" : "dark";
    document.documentElement.dataset.theme = key;
    localStorage.setItem("strata-theme", key);
    setDark(!dark);
  }, [dark]);
  const [root, arg = ""] = route.split("/");
  const page = nav.some((n) => n.key === root) || root === "trip" || root === "plan" ? root : "overview";
  const value = useMemo(
    () => ({
      s: s!,
      user,
      feed,
      admin: user.role === "admin",
      canWrite: user.role !== "viewer",
      show,
      close: () => setPop(null),
      notice,
      dark,
      toggle: theme,
      page,
      arg,
      logout: async () => {
        try {
          await api("logout", "POST");
          exit();
        } catch (e) {
          notice(err(e), true);
        }
      },
    }),
    [s, user, feed, show, notice, dark, theme, page, arg, exit],
  );
  if (!s)
    return (
      <div className="boot">
        <Brand />
        {demo ? <Warning msg="The browser demo could not load its workspace." /> : <Loading label="Connecting to the server…" />}
        <Button onClick={() => location.reload()}>Retry</Button>
      </div>
    );
  return (
    <Context.Provider value={value}>
      <Frame pop={pop} setPop={setPop} />
      {snack && (
        <div className={"toast " + (snack.bad ? "bad" : "")} role="status">
          {snack.bad ? <TriangleAlert /> : <Check />}
          {snack.text}
          <button aria-label="Dismiss" onClick={() => setSnack(null)}>
            <X />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
type Session = { user: User | null; setup: boolean };
function App() {
  const [session, set] = useState<Session | null>(null),
    [error, fail] = useState("");
  useEffect(() => {
    api<Session>("session")
      .then(set)
      .catch((e) => fail(err(e)));
  }, []);
  const exit = useCallback(() => {
    history.replaceState(null, "", location.pathname);
    set({ user: null, setup: false });
  }, []);
  if (error)
    return (
      <div className="boot">
        <Warning msg={error} />
        <Button onClick={() => location.reload()}>Retry</Button>
      </div>
    );
  if (!session) return <Loading />;
  return session.user ? (
    <Workspace user={session.user} exit={exit} />
  ) : (
    <Login setup={session.setup} onUser={(u) => set({ user: u, setup: false })} />
  );
}
document.documentElement.dataset.theme = localStorage.getItem("strata-theme") || "light";
createRoot(document.getElementById("root")!).render(<App />);
