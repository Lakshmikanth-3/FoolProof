// Bundles the terminal client into one file the plugin can ship: node plugin/cli/foolproof.mjs
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
await build({
  entryPoints: [path.join(root, "apps/cli/src/main.ts")],
  outfile: path.join(root, "plugin/cli/foolproof.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  minify: true,
  legalComments: "none",
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "info",
});
