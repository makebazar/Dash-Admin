import { Client } from "pg";
import { buildPoolConfig } from "@/db";

type Handler = (payload: string) => void;

// One dedicated connection for ALL SSE streams (instead of one pool connection per open tab).
const g = globalThis as any;
const state: {
  client: Client | null;
  connecting: Promise<void> | null;
  handlers: Map<string, Set<Handler>>;
} = (g.__pgListen ||= { client: null, connecting: null, handlers: new Map() });

async function connect() {
  const client = new Client(buildPoolConfig(process.env.DATABASE_URL || ""));
  client.on("notification", (msg) => {
    if (!msg.payload) return;
    state.handlers.get(msg.channel)?.forEach((h) => h(msg.payload as string));
  });
  const drop = (err?: Error) => {
    if (state.client !== client) return;
    console.warn("[PG Listen] connection lost:", err?.message);
    state.client = null;
    client.removeAllListeners();
    client.on("error", () => {});
    client.end().catch(() => {});
    // reconnect and re-LISTEN while somebody is still subscribed
    setTimeout(() => {
      if (state.handlers.size > 0) void ensure().catch(() => {});
    }, 2000);
  };
  client.on("error", drop);
  client.on("end", () => drop());
  await client.connect();
  for (const channel of state.handlers.keys()) {
    await client.query(`LISTEN ${channel}`);
  }
  state.client = client;
}

async function ensure() {
  if (state.client) return state.client;
  state.connecting ||= connect().finally(() => {
    state.connecting = null;
  });
  await state.connecting;
  return state.client;
}

/** Subscribe to a Postgres NOTIFY channel. `channel` must be a trusted identifier. Returns unsubscribe. */
export async function listenChannel(channel: string, handler: Handler) {
  let set = state.handlers.get(channel);
  const isNew = !set;
  if (!set) state.handlers.set(channel, (set = new Set()));
  set.add(handler);

  try {
    const client = await ensure();
    if (isNew && client) await client.query(`LISTEN ${channel}`);
  } catch (e) {
    set.delete(handler);
    throw e;
  }

  return () => {
    set!.delete(handler);
    if (set!.size === 0) {
      state.handlers.delete(channel);
      state.client?.query(`UNLISTEN ${channel}`).catch(() => {});
    }
  };
}
