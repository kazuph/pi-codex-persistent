import { expect, test } from "bun:test";
import { registerPersistent } from "../mode";

const normal = { provider: "pi-codex", id: "gpt-6.3-astra" };
const persistent = { provider: "pi-codex-persistent", id: "gpt-6.3-astra-persistent" };

function fixture(model = normal, entries: { type: string; customType: string; data: unknown }[] = []) {
  const events: Record<string, Function> = {};
  const messages: string[] = [];
  const notices: string[] = [];
  let handler: Function;
  const state = {
    model, level: "medium", idle: true, available: true,
    ready: 0, closed: 0, status: undefined as string | undefined,
  };
  const ctx = {
    get model() { return state.model; },
    isIdle: () => state.idle,
    sessionManager: { getBranch: () => entries },
    ui: {
      notify: (text: string) => notices.push(text),
      setStatus: (_key: string, text?: string) => { state.status = text; },
    },
    modelRegistry: {
      find: (provider: string, id: string) => [normal, persistent].find(m => m.provider === provider && m.id === id),
    },
  };
  const pi = {
    registerCommand: (name: string, command: { handler: Function }) => {
      expect(name).toBe("persistent");
      handler = command.handler;
    },
    on: (event: string, fn: Function) => { events[event] = fn; },
    getThinkingLevel: () => state.level,
    appendEntry: (customType: string, data: unknown) => entries.push({ type: "custom", customType, data }),
    setThinkingLevel: (level: string) => { state.level = level; },
    setModel: async (model: typeof normal) => {
      const previousModel = state.model;
      state.model = model;
      state.level = model === persistent ? "off" : "medium";
      await events.model_select({ model, previousModel }, ctx);
      return true;
    },
    sendUserMessage: (text: string) => { messages.push(text); },
  };
  registerPersistent(pi as unknown as Parameters<typeof registerPersistent>[0], {
    async ready() {
      state.ready++;
      if (!state.available) throw new Error("unavailable");
    },
    async close() { state.closed++; },
  }, persistent.provider, normal.id);
  events.session_start({}, ctx);
  return {
    state, notices, messages, entries, run: (args = "") => handler(args, ctx),
    emit: (name: string, event: unknown) => events[name](event, ctx),
  };
}

test("no startup request, explicit toggle, idempotent on/off and restore the prior level", async () => {
  const f = fixture();
  f.state.level = "high";
  await f.run("status");
  expect(f.notices.at(-1)).toContain("OFF");
  expect(f.state.ready).toBe(0);
  await f.run();
  await f.run("on");
  expect(f.state.model).toBe(persistent);
  expect(f.state.status).toContain("Persistent");
  expect(f.state.ready).toBe(1);
  await f.run();
  await f.run("off");
  expect(f.state.model).toBe(normal);
  expect(f.state.level).toBe("high");
  expect(f.state.status).toBeUndefined();
  expect(f.state.closed).toBe(1);
  expect(f.messages).toEqual([]);
});

test("a prompt is sent exactly once in Persistent, never on failed activation", async () => {
  const f = fixture();
  f.state.available = false;
  await f.run("試験");
  expect(f.state.model).toBe(normal);
  expect(f.messages).toEqual([]);
  expect(f.notices.at(-1)).toContain("unavailable");
  f.state.available = true;
  await f.run("試験");
  await f.run("続き");
  expect(f.state.model).toBe(persistent);
  expect(f.messages).toEqual(["試験", "続き"]);
  expect(f.state.ready).toBe(2);
});

test("reload restores the normal level from this branch without adding a model message", async () => {
  const f = fixture();
  f.state.level = "high";
  await f.run("on");
  const reloaded = fixture(persistent, f.entries);
  await reloaded.run("off");
  expect(reloaded.state.level).toBe("high");
  expect(reloaded.messages).toEqual([]);
  expect(f.entries).toHaveLength(1);
  expect(f.entries[0].type).toBe("custom");
});

test("do not change a busy turn or redirect another provider", async () => {
  const f = fixture();
  f.state.idle = false;
  await f.run("試験");
  expect(f.state.model).toBe(normal);
  f.state.idle = true;
  const other = { ...normal, provider: "other" };
  f.state.model = other;
  await f.run("試験");
  expect(f.state.model).toBe(other);
  expect(f.state.ready).toBe(0);
  expect(f.messages).toEqual([]);
});

test("native sleep is visible, and cancellation clears the wait status", async () => {
  const f = fixture();
  await f.run("on");
  const data = { method: "item/started", params: { item: { type: "sleep", durationMs: 30000 } } };
  f.emit("provider_stream_event", { provider: normal.provider, data });
  expect(f.state.status).toBe("∞ Persistent ON");
  f.emit("provider_stream_event", { provider: persistent.provider, data });
  expect(f.state.status).toContain("Esc");
  f.emit("agent_end", {});
  expect(f.state.status).toBe("∞ Persistent ON");
});
