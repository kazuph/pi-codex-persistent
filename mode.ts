import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

interface Bridge {
  ready(): Promise<void>;
  close(): Promise<void>;
}

export function registerPersistent(pi: ExtensionAPI, bridge: Bridge, provider: string, astra: string) {
  const normal = "pi-codex";
  const alias = astra + "-persistent";
  const levelEntry = "pi-codex-persistent.previous-level";
  const active = (ctx: ExtensionContext) => ctx.model?.provider === provider && ctx.model.id === alias;
  const status = (ctx: ExtensionContext, detail = "") =>
    ctx.ui.setStatus("codex-persistent", active(ctx) ? "∞ Persistent ON" + detail : undefined);
  let previous: ReturnType<ExtensionAPI["getThinkingLevel"]> = "medium";
  let switching = false;

  pi.on("session_start", (_, ctx) => {
    if (active(ctx)) {
      // Pi custom entries survive /reload and resume without entering model context.
      const entry = ctx.sessionManager.getBranch().findLast(e => e.type === "custom" && e.customType === levelEntry);
      const level = entry?.type === "custom" ? entry.data : undefined;
      if (level === "off" || level === "minimal" || level === "low" || level === "medium" ||
          level === "high" || level === "xhigh" || level === "max") previous = level;
    }
    status(ctx);
  });
  pi.on("model_select", async (event, ctx) => {
    status(ctx);
    if (event.previousModel?.provider === provider && !active(ctx)) await bridge.close();
  });
  // A native clock.sleep remains inside the same Codex turn. Pi never gets
  // a tool start for it, so use the read-only stream notification for the UI.
  pi.on("provider_stream_event", (event, ctx) => {
    if (event.provider !== provider || !active(ctx)) return;
    const frame = event.data as { method?: string; params?: { item?: { type?: string; durationMs?: number } } } | null;
    if (frame?.method !== "item/started") return;
    const item = frame.params?.item;
    if (item?.type === "sleep" && typeof item.durationMs === "number" && Number.isFinite(item.durationMs)) {
      const until = new Date(Date.now() + item.durationMs).toLocaleTimeString("ja-JP", { hour12: false });
      status(ctx, ` · ${until} まで待機予定 · Esc で中断`);
    } else {
      status(ctx);
    }
  });
  pi.on("agent_end", (_, ctx) => { if (active(ctx)) status(ctx); });

  pi.registerCommand("persistent", {
    description: "GPT-6.3 Astra の Persistent を切り替えます。on / off / status または依頼文",
    async handler(args, ctx) {
      const input = args.trim();
      const isOn = active(ctx);
      if (input === "status") {
        ctx.ui.notify(isOn ? "∞ Persistent ON · GPT-6.3 Astra" : "Persistent OFF", "info");
        return;
      }
      if (switching || !ctx.isIdle()) {
        ctx.ui.notify("処理中です。完了後または Esc で中断してから切り替えてください。", "warning");
        return;
      }
      if (!isOn && (ctx.model?.provider !== normal || ctx.model.id !== astra)) {
        ctx.ui.notify("先に /model で pi-codex/gpt-6.3-astra を選んでください。", "warning");
        return;
      }
      const enable = input === "" ? !isOn : input !== "off";
      const prompt = input === "on" || input === "off" ? "" : input;
      switching = true;
      try {
        if (enable !== isOn) {
          const target = ctx.modelRegistry.find(enable ? provider : normal, enable ? alias : astra);
          if (!target) throw new Error("切替先の GPT-6.3 Astra が見つかりません。");
          if (enable) {
            previous = pi.getThinkingLevel();
            await bridge.ready();
            if (!ctx.isIdle() || ctx.model?.provider !== normal || ctx.model.id !== astra) {
              throw new Error("確認中に処理またはモデルが変わったため、切り替えを中止しました。");
            }
          }
          if (!await pi.setModel(target)) throw new Error("Codex のログインを確認してください。");
          if (enable) pi.appendEntry(levelEntry, previous);
          else pi.setThinkingLevel(previous);
        }
        ctx.ui.notify(enable
          ? "∞ Persistent ON · GPT-6.3 Astra  🧠 off は固定の推論強度の表示です。使用量に注意。解除は /persistent off"
          : `Persistent OFF · GPT-6.3 Astra ${pi.getThinkingLevel()}`, "info");
        if (prompt) await pi.sendUserMessage(prompt);
      } catch (e) {
        if (!active(ctx)) await bridge.close();
        ctx.ui.notify(`Persistent · ${e instanceof Error ? e.message : String(e)}`, "error");
      } finally {
        switching = false;
      }
    },
  });
}
