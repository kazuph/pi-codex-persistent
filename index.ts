import { createProvider } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import registerCodex, {
  PERSISTENT_API as API_ID, ASTRA, CodexBridge, PERSISTENT_ID as PROVIDER_ID,
  buildPiModels, enabledWhateverTrust, hasCodexLogin, resolveCodexHome,
} from "./vendor/pi-codex-bridge/bundle/index.js";
import { registerPersistent } from "./mode";

export default async function codex(pi: ExtensionAPI) {
  await registerCodex(pi);
  if (!enabledWhateverTrust(process.cwd())) return;
  const codexHome = resolveCodexHome();
  const bridge = new CodexBridge({ codexHome, persistent: true });
  // Check Persistent support only on activation, including a direct model
  // selection or a resumed session. Normal discovery works independently.
  const models = buildPiModels([{
    model: ASTRA + "-persistent", displayName: "GPT-6.3 Astra ∞ Persistent", hidden: false,
    inputModalities: ["text", "image"], reasoningEfforts: [],
  }], true);
  pi.registerProvider(createProvider({
    id: PROVIDER_ID, name: "Pi Codex ∞ Persistent", baseUrl: API_ID,
    auth: { apiKey: {
      name: "Codex CLI login",
      check: async () => hasCodexLogin(codexHome) ? { type: "api_key" as const, source: "Codex CLI login" } : undefined,
      resolve: async () => hasCodexLogin(codexHome) ? { auth: {}, source: "Codex CLI login" } : undefined,
    } },
    models,
    api: { stream: bridge.streamSimple, streamSimple: bridge.streamSimple },
  }));
  registerPersistent(pi, bridge, PROVIDER_ID, ASTRA);
  pi.on("session_shutdown", async () => {
    pi.unregisterProvider(PROVIDER_ID);
    await bridge.close();
  });
}
