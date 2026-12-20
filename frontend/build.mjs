import { build } from "esbuild";
import { copyFile } from "node:fs/promises";
await build({
  entryPoints: ["src/index.tsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  outfile: "../web/app.js",
  legalComments: "inline",
});
await copyFile("src/style.css", "../web/style.css");
