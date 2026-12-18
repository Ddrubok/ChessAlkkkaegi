import { Capacitor } from "@capacitor/core";
import { PLATFORM } from "./platform";
import { getSupabaseClient } from "./supabase-client";
import { createMarketingAnalytics, parseMarketingCampaign, type ConnectionState, type InputIssue } from "./marketing-analytics";
import type { GameMode } from "./game-mode";

const supported = PLATFORM.id !== "poki" && PLATFORM.id !== "crazygames";
const url = import.meta.env?.VITE_SUPABASE_URL?.trim();
const apikey = import.meta.env?.VITE_SUPABASE_ANON_KEY?.trim();
const flag = import.meta.env?.VITE_PLAY_ANALYTICS_ENABLED;
export const playEvents = supported && !!url && !!apikey && (flag === "true" ||
  (flag !== "false" && ["production", "itch", "staging"].includes(import.meta.env?.MODE)));
const legacy = !playEvents && supported && PLATFORM.id !== "itch" && import.meta.env?.VITE_MARKETING_ENABLED === "true";
const native = Capacitor.getPlatform() === "android";
const localWeb = !native && typeof location !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const environment = (typeof navigator !== "undefined" && navigator.webdriver) || import.meta.env?.VITE_MARKETING_ENV === "qa" ? "qa"
  : localWeb || import.meta.env?.VITE_MARKETING_ENV === "development" || import.meta.env?.MODE === "staging" || import.meta.env?.DEV ? "development" : "production";
const platform = native ? "android" : PLATFORM.id === "itch" ? "itch" : "web";
const consentKey = `play-consent-v1:${environment}:${platform}`;
let storage: Storage | undefined;
if (playEvents || legacy) { try { storage = window.localStorage; } catch { /* Storage is optional. */ } }
function readConsent(): boolean | null {
  try {
    const v = storage?.getItem(consentKey);
    return v === "yes" ? true : v === "no" ? false : null;
  } catch { return null; }
}
let choice = playEvents ? readConsent() : null;
let controller: AbortController | null = null;
let ready = false;

function createCollector(controller: AbortController | null) {
  return createMarketingAnalytics({
    enabled: controller !== null, playEvents, storage,
    environment, platform,
    build: typeof __BUILD_INFO__ !== "undefined" ? __BUILD_INFO__.build : "unknown",
    campaign: playEvents || native || typeof window === "undefined" ? null : parseMarketingCampaign(window.location?.search ?? ""),
    send: async (events) => {
      if (playEvents) {
        // The shared Supabase client automatically attaches the signed-in player's JWT.
        if (!controller || controller.signal.aborted || !url || !apikey) throw new Error("Play collector unavailable");
        const response = await fetch(`${url}/rest/v1/rpc/record_play_events`, {
          method: "POST", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
          headers: { apikey, "Content-Type": "application/json" },
          body: JSON.stringify({ p_events: events }), keepalive: true, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        const count = response.ok && await response.json();
        if (!Number.isInteger(count) || count < 0 || count > events.length) throw new Error("Play events unacknowledged");
        return;
      }
      const client = getSupabaseClient();
      if (!client) throw new Error("Marketing collector unavailable");
      const { error } = await client.rpc("record_marketing_events", { p_events: events })
        .abortSignal(AbortSignal.timeout(8000));
      if (error) throw error;
    },
  });
}
let analytics = createCollector(null);

// Serializing only telemetry preserves start/end order while hashing shared match IDs.
// The game never waits for this chain or a network request.
let pending = Promise.resolve();
const record = (action: () => void | Promise<void>): void => {
  const lifetime = controller;
  if (lifetime) pending = pending.then(() => lifetime.signal.aborted ? undefined : action()).catch(() => {});
};
const modeFor = (mode: GameMode) => mode === "stage" ? "ai" : mode === "online" ? "friend" : mode;
let lastOnlineId: string | undefined;
export async function privateMarketingMatchId(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`chessalkkagi:marketing:v1:${raw}`));
  return `m-${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")}`;
}

export const marketingRuntime = {
  ready: () => {
    ready = true;
    record(() => analytics.ready());
    if (playEvents) void marketingRuntime.flush();
  },
  activity: () => record(() => analytics.activity()),
  firstShot: (mode: GameMode) => record(() => analytics.firstShot(modeFor(mode))),
  inputIssue: (mode: GameMode, issue: InputIssue, control: "classic" | "billiards") =>
    record(() => analytics.inputIssue(modeFor(mode), issue, control)),
  shotResult: (power: number, ownOut: boolean, enemyOut: boolean) =>
    record(() => analytics.shotResult(power, ownOut, enemyOut)),
  timeout: () => record(() => analytics.timeout()),
  connection: (status: ConnectionState) => record(() => analytics.connection(status)),
  get frame() { return playEvents && controller ? analytics.frame : undefined; },
  tutorial: (name: "tutorial_start" | "tutorial_skip" | "tutorial_complete", type: "quick" | "basic" | "advanced") =>
    record(() => {
      if (name === "tutorial_complete" && type !== "quick") analytics.tutorialComplete(type);
      else analytics.tutorial(name, type);
    }),
  ringout: () => record(() => analytics.ringout()),
  upgrade: (stage: number, picked: boolean) => record(() => analytics.upgrade(stage, picked)),
  startLocalMatch: (mode: GameMode, stage?: number) => record(() => {
    analytics.abortMatch("restart");
    if (mode === "stage" || mode === "hotseat") analytics.startMatch(modeFor(mode), undefined, undefined, stage);
  }),
  startOnlineMatch: (id: string, ranked = false, rematch = false) => record(async () => {
    const next = playEvents ? undefined : await privateMarketingMatchId(id);
    const previous = rematch ? lastOnlineId : undefined;
    analytics.abortMatch("restart");
    lastOnlineId = analytics.startMatch(ranked ? "ranked" : "friend", next, previous) ?? undefined;
  }),
  endMatch: (winner: "white" | "black" | "draw", ownSide: "white" | "black" = "white", resigned = false) =>
    record(() => analytics.endMatch(winner === "draw" ? "draw" : winner === ownSide ? "win" : "loss", resigned)),
  abortMatch: (reason: "menu_exit" | "restart" | "disconnected" | "error") => record(() => analytics.abortMatch(reason)),
  inviteCreated: (id: string) => { if (!playEvents) record(async () => analytics.inviteCreated(await privateMarketingMatchId(id))); },
  inviteJoined: (id: string) => { if (!playEvents) record(async () => analytics.inviteJoined(await privateMarketingMatchId(id))); },
  flush: async () => { await pending; await analytics.flush(); },
  // Local QA reads this through a test-only Vite injection; no player UI is added.
  snapshot: () => analytics.getSnapshot(),
};

function startCollector() {
  if (controller) return;
  controller = new AbortController();
  const { signal } = controller;
  analytics = createCollector(controller);
  analytics.activity();
  if (ready) marketingRuntime.ready();
  document.addEventListener("pointerdown", marketingRuntime.activity, { passive: true, signal });
  document.addEventListener("keydown", marketingRuntime.activity, { passive: true, signal });
  document.addEventListener("visibilitychange", () => { void marketingRuntime.flush(); }, { signal });
  window.addEventListener("online", () => { void marketingRuntime.flush(); }, { signal });
  window.addEventListener("pagehide", () => { void marketingRuntime.flush(); }, { signal });
  const timer = window.setInterval(() => { void marketingRuntime.flush(); }, 10000);
  signal.addEventListener("abort", () => window.clearInterval(timer), { once: true });
}

export function playConsent() { return choice; }

function applyChoice(value: boolean | null) {
  choice = value;
  if (value) return startCollector();
  controller?.abort();
  controller = null;
  lastOnlineId = undefined;
  analytics.clearPlayData();
}

export function choosePlayConsent(allowed: boolean) {
  if (!playEvents) return;
  try {
    storage?.removeItem(consentKey);
    storage?.setItem(consentKey, allowed ? "yes" : "no");
  } catch { /* Honor the choice in memory when persistent storage is blocked. */ }
  applyChoice(allowed);
}

if (playEvents) {
  applyChoice(choice);
  window.addEventListener("storage", event => {
    if (event.key === consentKey || event.key === null) applyChoice(readConsent());
  });
} else if (legacy) startCollector();
