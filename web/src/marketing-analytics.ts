/** Client-reported product events. The server must not treat these as match evidence. */
export type MarketingMode = "menu" | "ai" | "friend" | "hotseat" | "tutorial" | "puzzle" | "weekly" | "ranked";
export type RegularMode = "ai" | "friend" | "hotseat" | "ranked";
const eventNames = ["session_start", "game_ready", "first_shot", "tutorial_complete", "match_start", "match_end", "match_abort", "invite_created", "invite_joined", "rematch_start",
  "session_activity", "tutorial_start", "tutorial_skip", "match_shot", "first_ringout", "upgrade_offer", "upgrade_pick",
  "input_issue", "shot_result", "turn_timeout", "connection_state", "frame_sample"] as const;
export type InputIssue = "weak" | "rejected" | "cancelled" | "interrupted" | "error";
export type ConnectionState = "lost" | "restored" | "protocol_error";
export type MarketingEventName = typeof eventNames[number];
export type MarketingCampaign = Partial<Record<"source" | "campaign" | "content", string>>;
export type MarketingDetails = {
  first_session?: boolean;
  outcome?: "win" | "loss" | "draw";
  resigned?: boolean;
  reason?: "menu_exit" | "restart" | "disconnected" | "error";
  tutorial?: "basic" | "advanced" | "quick";
  stage?: number;
  issue?: InputIssue;
  control?: "classic" | "billiards";
  power?: "low" | "medium" | "high";
  own_out?: boolean;
  enemy_out?: boolean;
  state?: ConnectionState;
  quality?: "slow" | "normal";
  previous_match_id?: string;
};
export type MarketingEvent = {
  event_id: string;
  name: MarketingEventName;
  occurred_at: string;
  analytics_id: string;
  session_id: string;
  environment: "production" | "development" | "qa";
  platform: "web" | "android" | "itch";
  build: string;
  mode: MarketingMode;
  match_id: string | null;
  campaign: MarketingCampaign | null;
  details: MarketingDetails;
};

type Storage = Pick<globalThis.Storage, "getItem" | "setItem"> & Partial<Pick<globalThis.Storage, "removeItem">>;
export type MarketingAnalyticsOptions = {
  storage?: Storage;
  now?: () => number;
  uuid?: () => string;
  environment: MarketingEvent["environment"];
  platform: MarketingEvent["platform"];
  build: string;
  enabled: boolean;
  /** Separate gameplay queue. Never reuse campaign IDs or identity-linked history. */
  playEvents?: boolean;
  /** Resolve only after the collector has accepted the full batch. */
  send: (events: MarketingEvent[]) => Promise<void>;
  campaign?: MarketingCampaign | null;
};

type ActiveMatch = {
  mode: RegularMode; matchId: string; stage?: number; shot?: boolean; ringout?: boolean;
  pendingShot?: boolean; connection?: ConnectionState;
};
type State = {
  analyticsId: string;
  sessionId: string;
  lastActivity: number;
  readySessionId: string | null;
  firstShot: boolean;
  campaign: MarketingCampaign | null;
  active: ActiveMatch | null;
  queue: MarketingEvent[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE_MATCH_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|m-[0-9a-f]{64})$/i;
const BUILD = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$/;
const CAMPAIGN_VALUE = /^[A-Za-z0-9_.-]{1,64}$/;
const REGULAR = new Set<MarketingMode>(["ai", "friend", "hotseat", "ranked"]);
const MODES = new Set<MarketingMode>(["menu", "ai", "friend", "hotseat", "tutorial", "puzzle", "weekly", "ranked"]);
const NAMES = new Set<MarketingEventName>(eventNames);
const validStage = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 10;
const IDLE_MS = 30 * 60_000;
const MAX_QUEUE = 100;
const BATCH_SIZE = 20;

/** Parse only approved UTM fields. Native install attribution stays unknown until separately verified. */
export function parseMarketingCampaign(url: string | URL, platform: MarketingEvent["platform"] = "web"): MarketingCampaign | null {
  if (platform !== "web") return null;
  try {
    const text = url.toString();
    const params = text.startsWith("?") ? new URLSearchParams(text.slice(1)) : new URL(text).searchParams;
    const campaign: MarketingCampaign = {};
    for (const key of ["source", "campaign", "content"] as const) {
      const value = params.get(`utm_${key}`);
      if (value && CAMPAIGN_VALUE.test(value)) campaign[key] = value;
    }
    return Object.keys(campaign).length ? campaign : null;
  } catch { return null; }
}

export function createMarketingAnalytics(options: MarketingAnalyticsOptions) {
  let disabled = !options.enabled || typeof options.build !== "string" || options.build.length > 80 ||
    (options.playEvents && !BUILD.test(options.build));
  const now = options.now ?? Date.now;
  const uuid = options.uuid ?? (() => globalThis.crypto.randomUUID());
  const play = options.playEvents === true;
  const key = play ? `play-events-v1:${options.environment}:${options.platform}` : `marketing-analytics-v1:${options.environment}`;
  let lastEventAt = 0;
  let activitySavedAt = 0;
  let offerStage: number | undefined;
  let inputIssues = 0;
  let sample: { start: number; last: number; frames: number } | undefined;
  const safeUuid = () => { try { const id = uuid(); return UUID.test(id) ? id : null; } catch { return null; } };
  const fresh = (): State => ({ analyticsId: "", sessionId: "", lastActivity: 0, readySessionId: null, firstShot: false, campaign: null, active: null, queue: [] });
  let state = fresh();
  let loaded = false;
  let sending: Promise<void> | null = null;
  let ready = false;
  const campaign = !play && options.platform === "web" && options.campaign
    ? Object.fromEntries(Object.entries(options.campaign).filter(([k, v]) => ["source", "campaign", "content"].includes(k) && typeof v === "string" && CAMPAIGN_VALUE.test(v))) as MarketingCampaign
    : null;

  function persist() { if (disabled) return; try { options.storage?.setItem(key, JSON.stringify(state)); } catch { /* Storage is optional. */ } }
  function load() {
    if (loaded || disabled) return;
    loaded = true;
    try {
      const raw = options.storage?.getItem(key);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<State>;
        if (UUID.test(saved.analyticsId ?? "")) state.analyticsId = saved.analyticsId!;
        if (UUID.test(saved.sessionId ?? "")) state.sessionId = saved.sessionId!;
        if (typeof saved.lastActivity === "number" && Number.isFinite(saved.lastActivity)) state.lastActivity = saved.lastActivity;
        if (UUID.test(saved.readySessionId ?? "")) state.readySessionId = saved.readySessionId!;
        state.firstShot = saved.firstShot === true;
        if (!play && saved.campaign && typeof saved.campaign === "object") {
          state.campaign = Object.fromEntries(Object.entries(saved.campaign).filter(([k, v]) =>
            ["source", "campaign", "content"].includes(k) && typeof v === "string" && CAMPAIGN_VALUE.test(v)));
        }
        if (Array.isArray(saved.queue)) state.queue = saved.queue.map(readStoredEvent).filter((event): event is MarketingEvent => event !== null).slice(-MAX_QUEUE);
      }
    } catch { /* Corrupt or unavailable storage must not stop play. */ }
    // A board cannot be resumed by this module. A reload is not an observed abort.
    state.active = null;
    persist();
  }
  function readStoredEvent(event: unknown): MarketingEvent | null {
    if (!event || typeof event !== "object") return null;
    const e = event as Partial<MarketingEvent>;
    if (!UUID.test(e.event_id ?? "") || !UUID.test(e.analytics_id ?? "") || !UUID.test(e.session_id ?? "") ||
        !NAMES.has(e.name as MarketingEventName) || !MODES.has(e.mode as MarketingMode) ||
        e.environment !== options.environment || e.platform !== options.platform ||
        typeof e.build !== "string" || e.build.length > 80 || (play && !BUILD.test(e.build)) ||
        typeof e.occurred_at !== "string" || !Number.isFinite(Date.parse(e.occurred_at)) ||
        Date.parse(e.occurred_at) < now() - 90 * 86400000 || Date.parse(e.occurred_at) > now() + 300000 ||
        (e.match_id !== null && (typeof e.match_id !== "string" || !PRIVATE_MATCH_ID.test(e.match_id))) ||
        !e.details || typeof e.details !== "object" || Array.isArray(e.details)) return null;
    const details: MarketingDetails = {};
    if (play && (e.analytics_id !== state.analyticsId || (e.match_id && !UUID.test(e.match_id)) ||
        (e.mode === "ai" && e.name !== "first_shot" && !validStage(e.details.stage)))) return null;
    if (e.details.first_session !== undefined) {
      if (typeof e.details.first_session !== "boolean") return null;
      details.first_session = e.details.first_session;
    }
    if (e.details.outcome !== undefined) {
      if (!["win", "loss", "draw"].includes(e.details.outcome)) return null;
      details.outcome = e.details.outcome;
    }
    if (e.details.resigned !== undefined) {
      if (typeof e.details.resigned !== "boolean") return null;
      details.resigned = e.details.resigned;
    }
    if (e.details.reason !== undefined) {
      if (!["menu_exit", "restart", "disconnected", "error"].includes(e.details.reason)) return null;
      details.reason = e.details.reason;
    }
    if (e.details.tutorial !== undefined) {
      if (!["basic", "advanced", "quick"].includes(e.details.tutorial)) return null;
      details.tutorial = e.details.tutorial;
    }
    if (play && e.details.stage !== undefined) {
      if (e.mode !== "ai" || !validStage(e.details.stage)) return null;
      details.stage = e.details.stage;
    }
    // Rebuild queued diagnostics from a bounded vocabulary. Never forward stored error text.
    const d = e.details;
    const board = play && !!e.match_id && REGULAR.has(e.mode!);
    switch (e.name) {
      case "input_issue":
        if (!(board || (play && e.mode === "tutorial" && e.match_id === null)) ||
            !["weak", "rejected", "cancelled", "interrupted", "error"].includes(d.issue ?? "") ||
            (d.control !== "classic" && d.control !== "billiards")) return null;
        details.issue = d.issue; details.control = d.control;
        break;
      case "shot_result":
        if (!board || e.mode !== "ai" || !["low", "medium", "high"].includes(d.power ?? "") ||
            typeof d.own_out !== "boolean" || typeof d.enemy_out !== "boolean") return null;
        details.power = d.power; details.own_out = d.own_out; details.enemy_out = d.enemy_out;
        break;
      case "turn_timeout":
        if (!board || e.mode !== "ai") return null;
        break;
      case "connection_state":
        if (!board || (e.mode !== "friend" && e.mode !== "ranked") ||
            !["lost", "restored", "protocol_error"].includes(d.state ?? "")) return null;
        details.state = d.state;
        break;
      case "frame_sample":
        if (!board || (d.quality !== "slow" && d.quality !== "normal")) return null;
        details.quality = d.quality;
        break;
    }
    if (e.details.previous_match_id !== undefined) {
      if (!(play ? UUID : PRIVATE_MATCH_ID).test(e.details.previous_match_id)) return null;
      details.previous_match_id = e.details.previous_match_id;
    }
    const savedCampaign = e.campaign;
    const cleanCampaign: MarketingCampaign = {};
    if (!play && savedCampaign && typeof savedCampaign === "object" && !Array.isArray(savedCampaign)) {
      for (const key of ["source", "campaign", "content"] as const) {
        const value = savedCampaign[key];
        if (typeof value === "string" && CAMPAIGN_VALUE.test(value)) cleanCampaign[key] = value;
      }
    }
    return { event_id: e.event_id!, name: e.name!, occurred_at: new Date(e.occurred_at).toISOString(),
      analytics_id: e.analytics_id!, session_id: e.session_id!, environment: e.environment,
      platform: e.platform, build: e.build, mode: e.mode!, match_id: e.match_id ?? null,
      campaign: Object.keys(cleanCampaign).length ? cleanCampaign : null, details };
  }
  function emit(name: MarketingEventName, mode: MarketingMode, matchId: string | null = null, details: MarketingDetails = {}) {
    const eventId = safeUuid();
    if (!eventId || !state.analyticsId || !state.sessionId) return;
    // Preserve order when e.g. a card selection and the next board share a clock tick.
    lastEventAt = play ? Math.max(now(), lastEventAt + 1) : now();
    const event: MarketingEvent = {
      event_id: eventId, name, occurred_at: new Date(lastEventAt).toISOString(), analytics_id: state.analyticsId,
      session_id: state.sessionId, environment: options.environment, platform: options.platform,
      build: options.build, mode, match_id: matchId, campaign: state.campaign && Object.keys(state.campaign).length ? state.campaign : null, details,
    };
    state.queue.push(event);
    if (state.queue.length > MAX_QUEUE) state.queue.splice(0, state.queue.length - MAX_QUEUE);
    persist();
  }
  function touch() {
    if (disabled) return false;
    load();
    const current = now();
    if (!Number.isFinite(current)) return false;
    if (!state.analyticsId) state.analyticsId = safeUuid() ?? "";
    if (!state.analyticsId) return false;
    if (!state.sessionId || current - state.lastActivity >= IDLE_MS || current < state.lastActivity) {
      if (current < state.lastActivity) lastEventAt = 0;
      const firstSession = !state.sessionId;
      state.sessionId = safeUuid() ?? "";
      state.readySessionId = null;
      state.campaign = campaign;
      // A live board may survive a long background pause; a new session does not end its match.
      if (!state.sessionId) return false;
      emit("session_start", "menu", null, { first_session: firstSession });
      if (ready) markReady();
    }
    state.lastActivity = current;
    // A drag, rapid clicks or a held key must not rewrite an offline queue on every input.
    if (!play || current < activitySavedAt || current - activitySavedAt >= 5000) {
      activitySavedAt = current;
      persist();
    }
    return true;
  }
  function markReady() {
    if (state.readySessionId === state.sessionId) return;
    state.readySessionId = state.sessionId;
    emit("game_ready", "menu");
    persist();
  }
  function validMatchId(id: string | undefined): id is string { return typeof id === "string" && PRIVATE_MATCH_ID.test(id) && id.length <= 160; }
  function matchEvent(name: "invite_created" | "invite_joined", matchId: string) {
    if (play || !validMatchId(matchId) || !touch()) return;
    emit(name, "friend", matchId);
  }

  return {
    /** Call when the game accepts input; safe to call repeatedly. */
    ready() { if (disabled) return; ready = true; if (touch()) markReady(); },
    /** Call for meaningful player activity, not timer ticks. */
    activity() {
      if (touch() && play && now() - lastEventAt >= 60_000) emit("session_activity", "menu");
    },
    /** Only the accepted local input path calls this, never a timer, AI or replay. */
    firstShot(mode: MarketingMode) {
      if (mode === "menu" || !touch()) return;
      const active = state.active;
      if (!state.firstShot) {
        state.firstShot = true;
        emit("first_shot", active?.mode ?? mode, active?.matchId ?? null);
      }
      if (play && active && (active.mode === mode || (active.mode === "ranked" && mode === "friend"))) {
        if (active.stage) active.pendingShot = true;
        if (active.shot) return;
        active.shot = true;
        emit("match_shot", active.mode, active.matchId, active.stage ? { stage: active.stage } : {});
      }
    },
    inputIssue(mode: MarketingMode, issue: InputIssue, control: "classic" | "billiards") {
      if (!play || inputIssues >= 12) return;
      const active = state.active;
      if (mode === "tutorial" && !active && touch()) {
        emit("input_issue", "tutorial", null, { issue, control });
      } else if (active && (mode === active.mode || (mode === "friend" && active.mode === "ranked")) && touch()) {
        emit("input_issue", active.mode, active.matchId, { issue, control, ...(active.stage && { stage: active.stage }) });
      } else return;
      inputIssues++;
    },
    shotResult(power: number, ownOut: boolean, enemyOut: boolean) {
      const a = state.active;
      if (!play || !a?.stage || !a.pendingShot || !Number.isFinite(power)) return;
      a.pendingShot = false;
      emit("shot_result", "ai", a.matchId, { stage: a.stage, power: power < .25 ? "low" : power < .6 ? "medium" : "high",
        own_out: ownOut, enemy_out: enemyOut });
    },
    timeout() {
      const a = state.active;
      if (!play || !a?.stage) return;
      a.pendingShot = false;
      emit("turn_timeout", "ai", a.matchId, { stage: a.stage });
    },
    connection(status: ConnectionState) {
      const a = state.active;
      if (!play || !a || (a.mode !== "friend" && a.mode !== "ranked") || a.connection === status ||
          (status === "restored" && a.connection !== "lost")) return;
      a.connection = status;
      emit("connection_state", a.mode, a.matchId, { state: status });
    },
    // No extra animation loop, timer, storage writes per frame or raw frame timings in events.
    frame(ms: number, visible: boolean) {
      const a = state.active;
      if (!sample || !a) return;
      if (!visible || sample.last < 0 || ms - sample.last > 1000 || ms < sample.last) {
        sample.start = sample.last = visible ? ms : -1;
        sample.frames = 0;
        return;
      }
      sample.last = ms;
      sample.frames++;
      const elapsed = ms - sample.start;
      if (elapsed < 5000) return;
      const quality = sample.frames * 1000 < 24 * elapsed ? "slow" : "normal";
      sample = undefined;
      emit("frame_sample", a.mode, a.matchId, { quality, ...(a.stage && { stage: a.stage }) });
    },
    ringout() {
      const active = state.active;
      if (!play || !active?.stage || !active.shot || active.ringout || !touch()) return;
      active.ringout = true;
      emit("first_ringout", "ai", active.matchId, { stage: active.stage });
    },
    upgrade(stage: number, picked: boolean) {
      if (!play || !validStage(stage) || (picked ? offerStage !== stage : offerStage === stage) || !touch()) return;
      offerStage = picked ? undefined : stage;
      emit(picked ? "upgrade_pick" : "upgrade_offer", "ai", null, { stage });
    },
    tutorial(name: "tutorial_start" | "tutorial_skip" | "tutorial_complete", tutorial: NonNullable<MarketingDetails["tutorial"]>) {
      if (name === "tutorial_start") inputIssues = 0;
      if (play && touch()) emit(name, "tutorial", null, { tutorial });
    },
    tutorialComplete(type: "basic" | "advanced") { if ((type === "basic" || type === "advanced") && touch()) emit("tutorial_complete", "tutorial", null, { tutorial: type }); },
    /** matchId and previousMatchId must be private UUIDs or m- SHA-256 IDs, never room codes. */
    startMatch(mode: MarketingMode, matchId?: string, previousMatchId?: string, stage?: number) {
      if (play && ((mode === "ai" && !validStage(stage)) || (matchId && !UUID.test(matchId)) ||
          (previousMatchId && (!UUID.test(previousMatchId) || (mode !== "ranked" && mode !== "friend"))))) return null;
      if (disabled || !REGULAR.has(mode) || (matchId !== undefined && !validMatchId(matchId)) ||
          (previousMatchId !== undefined && !validMatchId(previousMatchId)) || !touch()) return null;
      const id = matchId ?? safeUuid();
      if (!id || state.active) return null;
      offerStage = undefined;
      inputIssues = 0;
      if (play) sample = { start: -1, last: -1, frames: 0 };
      const details = play && mode === "ai" ? { stage } : {};
      state.active = { mode: mode as RegularMode, matchId: id, ...details };
      emit("match_start", mode, id, details);
      if (previousMatchId) emit("rematch_start", mode, id, { previous_match_id: previousMatchId });
      return id;
    },
    endMatch(outcome: "win" | "loss" | "draw", resigned = false) {
      if (disabled || !["win", "loss", "draw"].includes(outcome) || !state.active || !touch()) return;
      const active = state.active;
      if (!active) return;
      state.active = null;
      emit("match_end", active.mode, active.matchId, { outcome, resigned: Boolean(resigned), ...(active.stage && { stage: active.stage }) });
      persist();
    },
    abortMatch(reason: "menu_exit" | "restart" | "disconnected" | "error") {
      if (disabled || !["menu_exit", "restart", "disconnected", "error"].includes(reason) || !state.active || !touch()) return;
      const active = state.active;
      if (!active) return;
      state.active = null;
      emit("match_abort", active.mode, active.matchId, { reason, ...(active.stage && { stage: active.stage }) });
      persist();
    },
    inviteCreated(matchId: string) { matchEvent("invite_created", matchId); },
    inviteJoined(matchId: string) { matchEvent("invite_joined", matchId); },
    /** Call periodically and on visibility changes. An error retains the same event IDs for retry. */
    flush(): Promise<void> {
      if (disabled) return Promise.resolve();
      load();
      if (sending) return sending;
      if (!state.queue.length) return Promise.resolve();
      const cutoff = now() - 90 * 86400000;
      if (state.queue.some(e => Date.parse(e.occurred_at) < cutoff)) {
        state.queue = state.queue.filter(e => Date.parse(e.occurred_at) >= cutoff);
        persist();
        if (!state.queue.length) return Promise.resolve();
      }
      const batch = state.queue.slice(0, BATCH_SIZE);
      sending = Promise.resolve().then(() => disabled ? undefined : options.send(batch)).then(() => {
        const sent = new Set(batch.map(e => e.event_id));
        state.queue = state.queue.filter(e => !sent.has(e.event_id));
        persist();
      }).catch(() => { /* Retry on next flush. */ }).finally(() => { sending = null; });
      return sending;
    },
    clearPlayData() {
      if (!play) return;
      disabled = true;
      state = fresh();
      sample = undefined;
      try { options.storage?.removeItem?.(key); } catch { /* A blocked store cannot prevent withdrawal. */ }
    },
    getSnapshot() {
      if (disabled) return { enabled: false as const, analyticsId: null, sessionId: null, queued: 0, activeMatchId: null, firstShot: false };
      load();
      return { enabled: true as const, analyticsId: state.analyticsId || null, sessionId: state.sessionId || null,
        queued: state.queue.length, activeMatchId: state.active?.matchId ?? null, firstShot: state.firstShot };
    },
  };
}
