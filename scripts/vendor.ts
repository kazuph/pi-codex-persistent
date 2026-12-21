// Pi can install a Git package with several different package managers.
// Generate the patched MIT bridge once with Bun so every client runs the same code.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = join(import.meta.dir, "..");
const installed = join(root, "node_modules/@vanillagreen/pi-codex-bridge");
const output = join(root, "vendor/pi-codex-bridge");
const manifest = JSON.parse(readFileSync(join(installed, "package.json"), "utf8"));
const local = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (manifest.version !== local.devDependencies[manifest.name] ||
    manifest.peerDependencies["@openai/codex"] !== local.dependencies["@openai/codex"]) {
  throw new Error("Check the bridge patch and the pinned Codex CLI version.");
}

for (const name of ["bundle/index.js", "package.json", "LICENSE"]) {
  const dest = join(output, name);
  let source = readFileSync(join(installed, name), "utf8");
  if (name === "package.json") {
    // Strip upstream build scripts, development fixtures and extension discovery.
    const { name: packageName, version, type, license, repository, peerDependencies } = manifest;
    source = JSON.stringify({ name: packageName, version, private: true, type, license, repository, peerDependencies }, null, 2) + "\n";
  }
  if (name === "bundle/index.js") {
    // The published bridge lives under vendor, one level outside node_modules.
    const oldPath = '"../../../.bin/codex"';
    if (source.split(oldPath).length !== 2) throw new Error("Unexpected Codex executable path.");
    source = source.replace(oldPath, '"../../../node_modules/.bin/codex"');
  }
  if (process.argv.includes("--check")) {
    if (source !== readFileSync(dest, "utf8")) throw new Error("Stale vendor file: " + name);
  } else {
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, source);
  }
}
