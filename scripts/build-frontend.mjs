import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checkout = path.join(root, ".frontend");
// The desktop release uses 2D; set VIA_2D_ONLY=0 for the full renderer build.
process.env.VIA_2D_ONLY ??= "1";
const revision = "75a7275fd4e13b20f6d646583c5b6cbac8a9e92d";
const run = (cmd, args, cwd = checkout) =>
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
if (!fs.existsSync(checkout))
  run("git", ["clone", "https://github.com/the-via/app.git", checkout], root);
run("git", ["checkout", "--detach", "--force", revision]);
// Checkout retains untracked files; clear only additions owned by desktop patches.
for (const file of ["src/components/lazy-pane.tsx", "src/components/test-context.ts"])
  fs.rmSync(path.join(checkout, file), {force: true});
run("npm", ["ci", "--ignore-scripts"]);
run("npm", [
  "install",
  "--save-dev",
  "vite@5.4.21",
  "@vitejs/plugin-react@4.7.0",
  "--ignore-scripts",
]);
const edit = (file, fn) => {
  const p = path.join(checkout, file);
  fs.writeFileSync(p, fn(fs.readFileSync(p, "utf8")));
};
edit("src/utils/device-store.ts", (s) =>
  s
    .replace(
      "//    const hash = await (await fetch('/definitions/hash.json')).json();",
      "const hash = await (await fetch('/definitions/hash.json')).json();",
    )
    .replace(
      "    const hash = document.getElementById('definition_hash')?.dataset.hash || '';",
      "    // Desktop reads the local catalog hash above.",
    ),
);
run("git", ["apply", path.join(root, "scripts/webkit-fonts.patch")]);
run("git", ["apply", path.join(root, "scripts/desktop-recovery.patch")]);
run("git", ["apply", path.join(root, "scripts/rendering.patch")]);
run("git", ["apply", path.join(root, "scripts/batching.patch")]);
run("git", ["apply", path.join(root, "scripts/layout-validation.patch")]);
run("git", ["apply", path.join(root, "scripts/startup-phases.patch")]);
if (process.env.VIA_2D_ONLY === "1") {
  run("git", ["apply", path.join(root, "scripts/2d-only.patch")]);
  run("git", ["apply", path.join(root, "scripts/2d-colors.patch")]);
  run("git", ["apply", path.join(root, "scripts/2d-redraw.patch")]);
  run("git", ["apply", path.join(root, "scripts/deferred-keyboards.patch")]);
  run("git", ["apply", path.join(root, "scripts/keygroup-props.patch")]);
  run("git", ["apply", path.join(root, "scripts/lazy-panels.patch")]);
}
run("git", ["apply", path.join(root, "scripts/macro-read-metadata.patch")]);
run("npm", ["run", "build:kbs"]);
fs.copyFileSync(
  path.join(root, "scripts/vite.desktop.config.mjs"),
  path.join(checkout, "vite.desktop.config.mjs"),
);
fs.writeFileSync(
  path.join(checkout, "build-local.mjs"),
  `
import {build} from 'vite';
import config from './vite.desktop.config.mjs';
await build({...config,configFile:false});
`,
);
run("node", ["build-local.mjs"]);
fs.rmSync(path.join(root, "public"), { recursive: true, force: true });
fs.cpSync(path.join(checkout, "dist"), path.join(root, "public"), {
  recursive: true,
});
console.log("Bundled VIA frontend with the upstream keyboard catalog.");
