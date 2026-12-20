import { createContext, useContext, useState, type ReactNode, type ButtonHTMLAttributes } from "react";
import {
  LayoutDashboard,
  Trash2,
  Truck,
  Map,
  Radio,
  ChartNoAxesCombined,
  Settings,
  LoaderCircle,
  Inbox,
  Download,
  ChevronRight,
  AlertTriangle,
  Check,
  MapPinned,
  Info,
} from "lucide-react";
import { err, type User, type Snapshot, type Pop, type Bin, fmt, tone } from "./model";
import type { Feed } from "./live";
export const nav = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "bins", label: "Smart Bins", icon: Trash2 },
  { key: "map", label: "Campus Map", icon: Map },
  { key: "collections", label: "Collections", icon: Truck },
  { key: "lab", label: "IoT Lab", icon: Radio },
  { key: "analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { key: "admin", label: "Administration", icon: Settings },
];
type App = {
  s: Snapshot;
  user: User;
  feed: Feed;
  admin: boolean;
  canWrite: boolean;
  show: (kind: Pop["kind"], id?: number) => void;
  close: () => void;
  notice: (txt: string, bad?: boolean) => void;
  dark: boolean;
  toggle: () => void;
  logout: () => void;
  page: string;
  arg: string;
};
export const Context = createContext<App>(null!);
export const useApp = () => useContext(Context);
export function Brand() {
  return (
    <div className="brand">
      <img width="32" alt="" src="/assets/mark.svg" />
      <strong>
        Strata<span> Dispatch</span>
      </strong>
    </div>
  );
}
export function Button({
  children,
  className = "",
  type = "button",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={`btn ${className}`} {...p}>
      {children}
    </button>
  );
}
export function IconBtn({
  label,
  children,
  ...p
}: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" title={label} aria-label={label} className="icon" {...p}>
      {children}
    </button>
  );
}
export function Run({
  task,
  disabled,
  children,
  ...props
}: { task: () => Promise<unknown> } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [busy, set] = useState(false),
    { notice } = useApp();
  return (
    <Button
      {...props}
      disabled={busy || disabled}
      onClick={async () => {
        set(true);
        try {
          await task();
        } catch (e) {
          notice(err(e), true);
        } finally {
          set(false);
        }
      }}
    >
      {busy ? <LoaderCircle className="spin" /> : children}
    </Button>
  );
}
export function Loading({ label = "Syncing campus" }: { label?: string }) {
  return (
    <div role="status" className="loading">
      <LoaderCircle className="spin" />
      {label}
    </div>
  );
}
export function Empty({ children, title }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={26} />
      <strong>{title}</strong>
      {children}
    </div>
  );
}
export function Warning({ msg }: { msg?: string }) {
  return msg ? (
    <p className="warning" role="alert">
      <AlertTriangle />
      {msg}
    </p>
  ) : null;
}
export function InfoLine({ children }: { children: ReactNode }) {
  return (
    <div className="info">
      <Info size={16} />
      <span>{children}</span>
    </div>
  );
}
export function Title({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="sectionHead">
      <div>
        <h1>{title}</h1>
        <p>{hint}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
export function Meter({ value, variant = "normal" }: { value: number; variant?: string }) {
  return (
    <div className={`meter ${variant}`}>
      <i style={{ width: value + "%" }} />
    </div>
  );
}
export function Level({ b }: { b: Bin }) {
  return (
    <div className="level">
      <Meter value={b.fill} variant={tone(b)} />
      <strong>{fmt(b.fill)}%</strong>
    </div>
  );
}
export function Export() {
  const { show } = useApp();
  return (
    <Button onClick={() => show("exports")}>
      <Download />
      Export CSV
    </Button>
  );
}
export function PlanButton() {
  const { canWrite } = useApp();
  return (
    <a href="#plan" className="btn primary">
      <MapPinned />
      {canWrite ? "Plan collection" : "Compare routes"}
      <ChevronRight />
    </a>
  );
}
export function Tag({ value }: { value: string }) {
  const green = ["Available", "Normal", "Completed", "Enabled"].includes(value);
  return (
    <span
      className={`tag ${green ? "positive" : value === "Full" ? "negative" : value === "Due" || value === "Maintenance" ? "attention" : value === "Active" ? "blue" : ""}`}
    >
      {green ? <Check size={13} /> : <i />}
      {value}
    </span>
  );
}
