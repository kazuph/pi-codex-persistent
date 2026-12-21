// Run after bun install in this directory. No Pi session, CLI login or model calls.
import { expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("both providers use the same pinned CLI and reject a version mismatch before app-server", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-codex-version-"));
  try {
    const source = "vendor/pi-codex-bridge";
    const bridge = join(root, source);
    mkdirSync(join(bridge, "bundle"), { recursive: true });
    mkdirSync(join(root, "node_modules/.bin"), { recursive: true });
    for (const file of ["bundle/index.js", "package.json"]) {
      copyFileSync(join(import.meta.dir, "..", source, file), join(bridge, file));
    }
    // The fixture only exercises registration and the preflight version guard.
    const sdk = join(root, "node_modules/@earendil-works/pi-ai");
    mkdirSync(sdk, { recursive: true });
    writeFileSync(join(sdk, "index.js"), `
      export function collapseSystemMessages() {}
      export function createAssistantMessageEventStream() {}
      export function getCurrentSystemPrompt() {}
      export function getCurrentTools() {}
      export function clampThinkingLevel() {}
    `);
    const probe = join(root, "node_modules/.bin/codex");
    writeFileSync(probe, `#!/bin/sh
echo "$1" >> "$CODEX_HOME/calls"
echo "codex-cli 0.166.0"
`, { mode: 0o700 });
    writeFileSync(join(root, "auth.json"), "{}");
    const { CodexBridge, buildPiModels } = await import(join(bridge, "bundle/index.js"));
    const model = { model: "test", inputModalities: ["text"], reasoningEfforts: ["medium"] };
    for (const persistent of [false, true]) {
      const [entry] = buildPiModels([model], persistent);
      expect(entry.provider).toBe(persistent ? "pi-codex-persistent" : "pi-codex");
      expect(entry.api).toBe(persistent ? "codex-app-server-persistent" : "codex-app-server");
      const client = new CodexBridge({ codexHome: root, persistent, executable: "not-a-codex-command" });
      await expect(client.ready()).rejects.toThrow("codex-version-unsupported found=0.166.0 supported=0.179.0");
      await client.close();
    }
    expect(readFileSync(join(root, "calls"), "utf8")).toBe("--version\n--version\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
