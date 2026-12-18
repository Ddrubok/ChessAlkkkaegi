import assert from "node:assert/strict";
import { createMarketingAnalytics, type MarketingEvent } from "../marketing-analytics.ts";

let time = Date.UTC(2026, 11, 18);
const values = new Map<string, string>();
const storage = {
  getItem: (k: string) => values.get(k) ?? null,
  setItem: (k: string, v: string) => { values.set(k, v); },
  removeItem: (k: string) => { values.delete(k); },
};
const sent: MarketingEvent[][] = [];
let offline = true;
const options = {
  storage, now: () => time, environment: "qa" as const, platform: "itch" as const, build: "game-1.0.34+qa",
  enabled: true, playEvents: true, campaign: { source: "secret" },
  send: async (batch: MarketingEvent[]) => { sent.push(batch); if (offline) throw Error("offline"); },
};
let generated = 0;
const disabled = createMarketingAnalytics({ ...options, enabled: false, uuid: () => { generated++; return crypto.randomUUID(); } });
disabled.activity(); disabled.ready(); disabled.tutorial("tutorial_start", "quick"); disabled.firstShot("ai");
await disabled.flush();
assert.equal(values.size, 0);
assert.equal(sent.length, 0);
assert.equal(generated, 0);

const legacy = createMarketingAnalytics({ ...options, playEvents: false, platform: "web" });
legacy.ready();
const a = createMarketingAnalytics(options);
a.activity(); a.ready(); a.ready();
assert.notEqual(a.getSnapshot().analyticsId, legacy.getSnapshot().analyticsId);
a.tutorial("tutorial_start", "quick");
a.tutorial("tutorial_skip", "quick");
assert.equal(a.startMatch("ai", undefined, undefined, 11), null);
const first = a.startMatch("ai", undefined, undefined, 1);
assert.ok(first);
a.ringout(); // no accepted shot
a.firstShot("ai"); a.firstShot("ai"); a.ringout(); a.ringout();
a.endMatch("win"); a.endMatch("win");
a.upgrade(1, false); a.upgrade(1, false); a.upgrade(2, true); a.upgrade(1, true);
const second = a.startMatch("ai", undefined, undefined, 2);
assert.ok(second && second !== first);
await a.flush();
assert.deepEqual(sent[0].map(e => e.name), ["session_start", "game_ready", "tutorial_start", "tutorial_skip",
  "match_start", "first_shot", "match_shot", "first_ringout", "match_end", "upgrade_offer", "upgrade_pick", "match_start"]);
assert.ok(sent[0].every((e, i) => !i || e.occurred_at > sent[0][i - 1].occurred_at));
assert.ok(sent[0].every(e => e.campaign === null && e.environment === "qa" && e.platform === "itch"));
assert.doesNotMatch(JSON.stringify(sent[0]), /secret|user_id|account|nickname/);
a.firstShot("ai"); a.abortMatch("menu_exit");
const b = createMarketingAnalytics(options);
offline = false;
await b.flush();
assert.deepEqual(sent[1].slice(0, sent[0].length), sent[0]);
assert.deepEqual(sent[1].filter(e => e.name === "match_shot").map(e => e.details.stage), [1, 2]);
assert.equal(sent[1].at(-1)?.details.reason, "menu_exit");
assert.equal(b.getSnapshot().queued, 0);
assert.equal(b.getSnapshot().firstShot, true);

time += 30 * 60000;
b.ready();
assert.notEqual(b.getSnapshot().sessionId, a.getSnapshot().sessionId);
assert.equal(b.getSnapshot().analyticsId, a.getSnapshot().analyticsId);
time += 61000;
b.activity(); b.activity();
b.startMatch("ai", undefined, undefined, 1);
b.ringout(); b.endMatch("loss"); // timeout or AI result alone cannot advance the shot funnel
b.startMatch("ranked"); b.firstShot("friend"); b.abortMatch("disconnected");
await b.flush();
assert.deepEqual(sent[2].map(e => e.name), ["session_start", "game_ready", "session_activity",
  "match_start", "match_end", "match_start", "match_shot", "match_abort"]);
assert.equal(sent[2][0].details.first_session, false);
assert.equal(sent[2][6].mode, "ranked");
assert.equal(sent[2][7].details.reason, "disconnected");
const c = createMarketingAnalytics(options);
c.tutorial("tutorial_start", "quick");
c.inputIssue("tutorial", "weak", "classic");
c.tutorial("tutorial_skip", "quick");
c.startMatch("ai", undefined, undefined, 4);
c.inputIssue("ai", "cancelled", "classic");
c.inputIssue("friend", "error", "billiards"); // stale callback
c.timeout();
c.shotResult(.02, false, true); // automatic shot
for (const power of [.18, .25, .61]) {
  c.firstShot("ai");
  c.shotResult(power, power > .6, true);
  c.shotResult(power, true, false); // settlement replay
}
for (let ms = 0; ms <= 4000; ms += 50) c.frame(ms, true);
c.frame(4100, false);
for (let ms = 6000; ms <= 17000; ms += 20) c.frame(ms, true);
c.endMatch("loss");
c.startMatch("ranked");
for (const status of ["restored", "lost", "lost", "restored", "restored", "protocol_error"] as const) c.connection(status);
for (let ms = 20000; ms <= 25100; ms += 50) c.frame(ms, true);
c.abortMatch("disconnected");
offline = true;
await c.flush();
const original = sent.at(-1)!;
assert.deepEqual(original.filter(e => e.name === "connection_state").map(e => e.details.state), ["lost", "restored", "protocol_error"]);
assert.deepEqual(original.filter(e => e.name === "shot_result").map(e => e.details.power), ["low", "medium", "high"]);
assert.deepEqual(original.filter(e => e.name === "frame_sample").map(e => e.details.quality), ["normal", "slow"]);
assert.deepEqual(original.filter(e => e.name === "input_issue").map(e => e.details.issue), ["weak", "cancelled"]);
assert.equal(original.filter(e => e.name === "turn_timeout").length, 1);
offline = false;
const restored = createMarketingAnalytics(options);
await restored.flush();
assert.deepEqual(sent.at(-1), original);
assert.equal(restored.getSnapshot().queued, 0);
restored.startMatch("hotseat");
for (let i=0; i<30; i++) restored.inputIssue("hotseat", "interrupted", "billiards");
await restored.flush();
assert.equal(sent.at(-1)!.filter(e => e.name === "input_issue").length, 12);

// Revocation before dispatch or while awaiting a response must not restore the queue.
const requests = sent.length;
restored.ready();
const queued = restored.flush();
restored.clearPlayData();
await queued;
assert.equal(sent.length, requests);
const playKey = "play-events-v1:qa:itch";
assert.ok(!values.has(playKey));
let finish!: () => void;
const inFlight = createMarketingAnalytics({ ...options, send: () => new Promise<void>(resolve => { finish = resolve; }) });
inFlight.ready();
const previousId = inFlight.getSnapshot().analyticsId;
assert.ok(previousId && values.has(playKey));
const flushing = inFlight.flush();
await Promise.resolve();
inFlight.clearPlayData();
finish();
await flushing;
inFlight.activity();
assert.equal(inFlight.getSnapshot().analyticsId, null);
assert.ok(!values.has(playKey) && values.has("marketing-analytics-v1:qa"));
const resumed = createMarketingAnalytics(options);
resumed.ready();
assert.notEqual(resumed.getSnapshot().analyticsId, previousId);
console.log("PASS play analytics: consent withdrawal, retry, local ID, stage, manual shots, input cap, recovery, frame windows and sessions");
