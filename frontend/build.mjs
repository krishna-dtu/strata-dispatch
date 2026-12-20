import { build } from "esbuild";
import { copyFile, cp, mkdir, writeFile } from "node:fs/promises";

const netlify = process.argv.includes("--netlify");
const { STRATA_MODE, STRATA_API_URL = "", STRATA_WS_URL = "" } = process.env;
const mode = STRATA_MODE || (netlify && !STRATA_API_URL && !STRATA_WS_URL ? "demo" : "fullstack");
if (!["demo", "fullstack"].includes(mode)) throw new Error("STRATA_MODE must be demo or fullstack");
if (netlify && mode === "fullstack" && !STRATA_API_URL)
  throw new Error("Set STRATA_API_URL for a full-stack Netlify build");

function endpoint(name, value, protocols) {
  if (!value || mode === "demo") return "";
  const url = new URL(value);
  if (!protocols.includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error(`${name} must be an absolute ${protocols.join(" or ")} URL without credentials, a query or a fragment`);
  return url.href.replace(/\/$/, "");
}

const api = endpoint("STRATA_API_URL", STRATA_API_URL, netlify ? ["https:"] : ["https:", "http:"]);
const ws = endpoint("STRATA_WS_URL", STRATA_WS_URL, netlify ? ["wss:"] : ["wss:", "ws:"]);
if (api && new URL(api).pathname !== "/") throw new Error("STRATA_API_URL must be an origin");
const target = netlify ? "../dist/assets" : "../web";
if (netlify) {
  await mkdir(target, { recursive: true });
  await cp("../web/vendor", target + "/vendor", { recursive: true });
  await copyFile("../web/mark.svg", target + "/mark.svg");
  await copyFile("../web/index.html", "../dist/index.html");
  const socket = ws || (api && api.replace(/^http/, "ws"));
  const connect = ["'self'", api, socket && new URL(socket).origin].filter(Boolean).join(" ");
  await writeFile("../dist/_headers", `/*
  Content-Security-Policy: default-src 'self'; connect-src ${connect}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
`);
}
await build({
  entryPoints: ["src/index.tsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: "es2022",
  define: {
    "process.env.NODE_ENV": '"production"',
    __STRATA_CONFIG__: JSON.stringify({ mode, api, ws }),
  },
  outfile: target + "/app.js",
  legalComments: "inline",
});
await copyFile("src/style.css", target + "/style.css");
