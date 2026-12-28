import { ApiHttpError, CLIENT_ORIGIN_ID, DbStatusInfo, ServerAPI, getServerToken, hasServerToken } from "./server-api";

export type SyncChannel =
  | "history"
  | "employees"
  | "configs"
  | "templates"
  | "draft"
  | "users"
  | "activity_logs";

export type RealtimeConnectionState = "idle" | "connecting" | "live" | "polling" | "reconnecting" | "offline";

export interface RealtimeStatus {
  state: RealtimeConnectionState;
  connectedClients: number;
  lastEventAt: string | null;
  lastError: string | null;
  dbInfo: DbStatusInfo | null;
}

export interface RealtimeSyncEvent {
  channel: SyncChannel;
  version: number;
  action: string;
  id: string | null;
  actorEmail: string | null;
  clientOriginId: string | null;
  timestamp: string;
  source: "sse" | "poll" | "broadcast";
}

type ChannelHandler = (event: RealtimeSyncEvent) => void;
type StatusHandler = (status: RealtimeStatus) => void;

const POLL_INTERVAL_MS = 4000;
const SSE_RETRY_BASE_MS = 1500;
const SSE_RETRY_MAX_MS = 12000;

let status: RealtimeStatus = {
  state: "idle",
  connectedClients: 0,
  lastEventAt: null,
  lastError: null,
  dbInfo: null,
};

const statusListeners = new Set<StatusHandler>();
const channelListeners = new Map<SyncChannel, Set<ChannelHandler>>();
const reconnectListeners = new Set<() => void>();

let initialized = false;
let streamAbortController: AbortController | null = null;
let sseRetryTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let retryAttempt = 0;
let isPollingActive = false;
let authBlocked = false;
let lastKnownChannels: Record<string, number> = {};
let broadcastChannel: BroadcastChannel | null = null;

function notifyStatus(patch: Partial<RealtimeStatus>) {
  const prevState = status.state;
  status = { ...status, ...patch };
  statusListeners.forEach((cb) => {
    try {
      cb(status);
    } catch {}
  });

  if (
    prevState !== status.state &&
    (status.state === "live" || status.state === "polling") &&
    (prevState === "reconnecting" || prevState === "offline" || prevState === "connecting")
  ) {
    reconnectListeners.forEach((cb) => {
      try {
        cb();
      } catch {}
    });
  }
}

function dispatchSyncEvent(event: RealtimeSyncEvent) {
  if (event.clientOriginId && event.clientOriginId === CLIENT_ORIGIN_ID && event.source !== "broadcast") {
    // Originating tab already updated locally and received server response.
    return;
  }

  if (event.version && event.version > (lastKnownChannels[event.channel] || 0)) {
    lastKnownChannels[event.channel] = event.version;
  }

  notifyStatus({ lastEventAt: event.timestamp || new Date().toISOString() });

  const handlers = channelListeners.get(event.channel);
  if (handlers) {
    handlers.forEach((cb) => {
      try {
        cb(event);
      } catch {}
    });
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sppd_realtime_sync", { detail: event }));
  }
}

function seedKnownVersions(channels?: Record<string, number>) {
  if (!channels || typeof channels !== "object") return;
  for (const [ch, ver] of Object.entries(channels)) {
    if (typeof ver === "number" && ver > (lastKnownChannels[ch] || 0)) {
      lastKnownChannels[ch] = ver;
    }
  }
}

function clearTimers() {
  if (sseRetryTimer) {
    clearTimeout(sseRetryTimer);
    sseRetryTimer = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  isPollingActive = false;
}

function stopStreamOnly() {
  if (streamAbortController) {
    try {
      streamAbortController.abort();
    } catch {}
    streamAbortController = null;
  }
}

function startPollingFallback() {
  if (isPollingActive || authBlocked || !hasServerToken()) return;
  isPollingActive = true;
  if (status.state !== "live") {
    notifyStatus({ state: "polling" });
  }

  const runPoll = async () => {
    if (!hasServerToken() || authBlocked) {
      stopAll();
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      notifyStatus({ state: "offline" });
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }

    try {
      const res = await ServerAPI.getSyncVersion();
      if (status.state !== "live") {
        notifyStatus({
          state: "polling",
          connectedClients: res.connectedClients ?? status.connectedClients,
          lastError: null,
          ...(res.dbInfo ? { dbInfo: res.dbInfo } : {}),
        });
      } else if (res.dbInfo) {
        notifyStatus({ dbInfo: res.dbInfo });
      }
      const nextChannels = res.channels || {};
      const firstSeed = Object.keys(lastKnownChannels).length === 0;
      if (firstSeed) {
        seedKnownVersions(nextChannels);
        return;
      }

      for (const [ch, ver] of Object.entries(nextChannels)) {
        const prev = lastKnownChannels[ch] || 0;
        if (typeof ver === "number" && ver > prev) {
          lastKnownChannels[ch] = ver;
          dispatchSyncEvent({
            channel: ch as SyncChannel,
            version: ver,
            action: "update",
            id: null,
            actorEmail: null,
            clientOriginId: null,
            timestamp: res.serverTime || new Date().toISOString(),
            source: "poll",
          });
        }
      }
    } catch (err: any) {
      if (err instanceof ApiHttpError && (err.status === 401 || err.status === 403)) {
        stopForAuthError(`Sesi tidak valid (${err.status})`);
        return;
      }
      if (status.state !== "live") {
        notifyStatus({ state: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "reconnecting" });
      }
    }
  };

  runPoll().catch(() => {});
  pollTimer = setInterval(() => {
    runPoll().catch(() => {});
  }, POLL_INTERVAL_MS);
}

function parseSseChunk(rawEvent: string) {
  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of rawEvent.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const idx = line.indexOf(":");
    const field = idx === -1 ? line : line.slice(0, idx);
    const val = idx === -1 ? "" : line.slice(idx + 1).replace(/^ /, "");
    if (field === "event") eventName = val.trim();
    else if (field === "data") dataLines.push(val);
  }

  if (dataLines.length === 0) return;
  const rawData = dataLines.join("\n");

  try {
    const parsed = JSON.parse(rawData);
    if (eventName === "connected") {
      retryAttempt = 0;
      const hadVersions = Object.keys(lastKnownChannels).length > 0;
      const nextChannels: Record<string, number> = parsed?.channels || {};

      if (hadVersions) {
        for (const [ch, ver] of Object.entries(nextChannels)) {
          const prev = lastKnownChannels[ch] || 0;
          if (typeof ver === "number" && ver > prev) {
            lastKnownChannels[ch] = ver;
            dispatchSyncEvent({
              channel: ch as SyncChannel,
              version: ver,
              action: "reconnect-sync",
              id: null,
              actorEmail: null,
              clientOriginId: null,
              timestamp: parsed?.serverTime || new Date().toISOString(),
              source: "sse",
            });
          }
        }
      } else {
        seedKnownVersions(nextChannels);
      }

      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
        isPollingActive = false;
      }

      notifyStatus({
        state: "live",
        connectedClients: Number(parsed?.connectedClients || 1),
        lastEventAt: parsed?.serverTime || new Date().toISOString(),
        lastError: null,
        ...(parsed?.dbInfo ? { dbInfo: parsed.dbInfo as DbStatusInfo } : {}),
      });
      return;
    }

    if (eventName === "sync" && parsed?.channel) {
      dispatchSyncEvent({
        channel: parsed.channel as SyncChannel,
        version: Number(parsed.version || Date.now()),
        action: String(parsed.action || "update"),
        id: parsed.id || null,
        actorEmail: parsed.actorEmail || null,
        clientOriginId: parsed.clientOriginId || null,
        timestamp: String(parsed.timestamp || new Date().toISOString()),
        source: "sse",
      });
    }
  } catch {
    // Ignore malformed SSE payloads
  }
}

async function connectSse() {
  if (!hasServerToken() || authBlocked) {
    if (!hasServerToken()) stopAll();
    return;
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    notifyStatus({ state: "offline" });
    return;
  }

  stopStreamOnly();
  const controller = new AbortController();
  streamAbortController = controller;

  if (status.state !== "polling") {
    notifyStatus({ state: retryAttempt === 0 ? "connecting" : "reconnecting" });
  }

  try {
    const headers: Record<string, string> = {
      Accept: "text/event-stream",
      "X-Client-Id": CLIENT_ORIGIN_ID,
    };
    const token = getServerToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetch("/api/events", {
      method: "GET",
      headers,
      credentials: "include",
      signal: controller.signal,
      cache: "no-store",
    });

    if (res.status === 401 || res.status === 403) {
      stopForAuthError(`Sesi tidak valid (${res.status})`);
      return;
    }

    if (!res.ok || !res.body) {
      throw new ApiHttpError(`SSE unavailable (${res.status})`, res.status);
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream")) {
      throw new Error("Server returned non-SSE content");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

      let sepIndex = buffer.indexOf("\n\n");
      while (sepIndex !== -1) {
        const block = buffer.slice(0, sepIndex).trim();
        buffer = buffer.slice(sepIndex + 2);
        if (block) {
          parseSseChunk(block);
        }
        sepIndex = buffer.indexOf("\n\n");
      }
    }

    if (!controller.signal.aborted) {
      throw new Error("SSE stream closed");
    }
  } catch (err: any) {
    if (controller.signal.aborted) return;
    if (err instanceof ApiHttpError && (err.status === 401 || err.status === 403)) {
      stopForAuthError(`Sesi tidak valid (${err.status})`);
      return;
    }

    retryAttempt += 1;
    notifyStatus({
      state: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "polling",
      lastError: err?.message || null,
    });

    // Ensure updates stay real-time while SSE reconnects
    startPollingFallback();

    const delay = Math.min(SSE_RETRY_BASE_MS * Math.pow(1.6, retryAttempt - 1), SSE_RETRY_MAX_MS);
    if (sseRetryTimer) clearTimeout(sseRetryTimer);
    sseRetryTimer = setTimeout(() => {
      sseRetryTimer = null;
      if (hasServerToken() && !authBlocked) {
        connectSse().catch(() => {});
      }
    }, delay);
  }
}

function stopForAuthError(reason: string) {
  authBlocked = true;
  clearTimers();
  stopStreamOnly();
  retryAttempt = 0;
  notifyStatus({ state: "idle", connectedClients: 0, lastError: reason });
}

function stopAll() {
  authBlocked = false;
  clearTimers();
  stopStreamOnly();
  retryAttempt = 0;
  lastKnownChannels = {};
  notifyStatus({ state: "idle", connectedClients: 0, lastError: null, dbInfo: null });
}

function ensureInitialized() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  if (typeof BroadcastChannel !== "undefined") {
    try {
      broadcastChannel = new BroadcastChannel("sppd_realtime_sync");
      broadcastChannel.onmessage = (e) => {
        const payload = e?.data as RealtimeSyncEvent | undefined;
        if (payload?.channel && payload.clientOriginId !== CLIENT_ORIGIN_ID) {
          dispatchSyncEvent({ ...payload, source: "broadcast" });
        }
      };
    } catch {
      broadcastChannel = null;
    }
  }

  window.addEventListener("sppd_server_auth_changed", (e: any) => {
    if (e?.detail?.active && hasServerToken()) {
      authBlocked = false;
      retryAttempt = 0;
      connectSse().catch(() => {});
    } else {
      stopAll();
    }
  });

  window.addEventListener("online", () => {
    if (hasServerToken() && !authBlocked) {
      retryAttempt = 0;
      connectSse().catch(() => {});
    }
  });

  window.addEventListener("offline", () => {
    stopStreamOnly();
    notifyStatus({ state: "offline" });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && hasServerToken() && !authBlocked) {
      if (status.state !== "live") {
        retryAttempt = 0;
        connectSse().catch(() => {});
      }
    }
  });

  if (hasServerToken()) {
    connectSse().catch(() => {});
  }
}

export const RealtimeSync = {
  ensureStarted: () => {
    ensureInitialized();
    if (hasServerToken() && !authBlocked && status.state === "idle") {
      connectSse().catch(() => {});
    }
  },

  reconnectNow: () => {
    ensureInitialized();
    if (hasServerToken()) {
      authBlocked = false;
      retryAttempt = 0;
      connectSse().catch(() => {});
    }
  },

  stop: () => {
    stopAll();
  },

  getStatus: (): RealtimeStatus => status,

  subscribeStatus: (handler: StatusHandler): (() => void) => {
    ensureInitialized();
    handler(status);
    statusListeners.add(handler);
    return () => {
      statusListeners.delete(handler);
    };
  },

  subscribe: (channel: SyncChannel, handler: ChannelHandler): (() => void) => {
    ensureInitialized();
    let set = channelListeners.get(channel);
    if (!set) {
      set = new Set();
      channelListeners.set(channel, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  },

  onReconnect: (handler: () => void): (() => void) => {
    ensureInitialized();
    reconnectListeners.add(handler);
    return () => {
      reconnectListeners.delete(handler);
    };
  },

  emitLocal: (channel: SyncChannel, action: string = "update", id: string | null = null) => {
    if (!broadcastChannel) return;
    try {
      const event: RealtimeSyncEvent = {
        channel,
        version: Date.now(),
        action,
        id,
        actorEmail: null,
        clientOriginId: CLIENT_ORIGIN_ID,
        timestamp: new Date().toISOString(),
        source: "broadcast",
      };
      broadcastChannel.postMessage(event);
    } catch {}
  },
};
