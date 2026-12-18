import assert from 'node:assert/strict';
import { diagnosePlay } from './play-diagnostics.mjs';

const base = Date.parse('2026-10-01T00:00:00Z');
let id = 0;
const event = (name, minute, mode = 'ai', match_id = 'private-board-1', details = { stage: 1 }, extra = {}) => ({
  event_id: `private-event-${++id}`, analytics_id: 'private-person', session_id: 'private-session',
  occurred_at: new Date(base + minute * 60000).toISOString(), mode, match_id, details, name, ...extra,
});
const ai = (name, minute, match = 'private-board-1', details = {}) => event(name, minute, 'ai', match, { stage: 1, ...details });
const rows = [
  ai('match_start', 0), ai('input_issue', 1, undefined, { issue: 'weak', control: 'classic', stage: 1 }),
  ai('match_shot', 2), ai('match_shot', 3),
  ai('shot_result', 3, undefined, { stage: 1, power: 'low', own_out: false, enemy_out: true }),
  ai('turn_timeout', 4), ai('frame_sample', 4, undefined, { stage: 1, quality: 'slow' }),
  ai('frame_sample', 5, undefined, { stage: 1, quality: 'normal' }),
  ai('match_end', 6, undefined, { stage: 1, outcome: 'loss' }),
  ai('match_start', 7, 'private-board-2'), ai('match_end', 9, 'private-board-2', { stage: 1, outcome: 'loss' }),
  ai('match_start', 10, 'private-board-3'), ai('match_end', 12, 'private-board-3', { stage: 1, outcome: 'win' }),
  event('input_issue', 13, 'tutorial', null, { issue: 'cancelled', control: 'billiards' }),
  event('match_start', 14, 'friend', 'private-online', {}),
  event('connection_state', 15, 'friend', 'private-online', { state: 'lost' }),
  event('connection_state', 16, 'friend', 'private-online', { state: 'lost' }),
  event('connection_state', 18, 'friend', 'private-online', { state: 'restored' }),
  event('connection_state', 19, 'friend', 'private-online', { state: 'restored' }),
  event('connection_state', 20, 'friend', 'private-online', { state: 'protocol_error' }),
];
const r = diagnosePlay(rows, base + 60 * 60000);
assert.equal(r.stages[1].starts, 3);
assert.equal(r.stages[1].manual_shots, 1);
assert.equal(r.stages[1].losses, 2);
assert.equal(r.stages[1].wins, 1);
assert.equal(r.stages[1].distinct_participants, 1);
assert.equal(r.stages[1].first_attempts, 1);
assert.equal(r.stages[1].first_wins, 0);
assert.equal(r.stages[1].retries, 2);
assert.equal(r.stages[1].repeated_losses, 1);
assert.equal(r.stages[1].losses_in_idle_sessions, 2);
assert.equal(r.stages[1].losses_without_later_match_in_idle_session, 0);
assert.equal(r.stages[1].median_time_to_win_ms, 120000);
assert.equal(r.stages[1].median_time_to_finish_ms, 120000);
assert.equal(r.stages[1].timeouts, 1);
assert.equal(r.stages[1].enemy_out, 1);
assert.equal(r.issues.total, 2);
assert.equal(r.issues.tutorial, 1);
assert.equal(r.controls.by_issue.weak.classic, 1);
assert.equal(r.power.low.enemy_out, 1);
assert.equal(r.performance.slow, 1);
assert.deepEqual(r.online.by_mode.friend.recovered_duration_ms, { samples: 1, median: 180000 });
assert.equal(r.online.by_mode.friend.lost, 1);
assert.equal(r.online.by_mode.friend.recovered, 1);
assert.equal(r.online.by_mode.friend.protocol_issues, 1);
assert.doesNotMatch(JSON.stringify(r), /private-|NaN|Infinity/);

const malformed = [
  ai('match_start', 0),
  ai('input_issue', 1, undefined, { stage: 2, issue: 'weak', control: 'classic' }),
  ai('shot_result', 2, undefined, { stage: 1, power: 'high', own_out: 'true', enemy_out: false }),
  event('connection_state', 3, 'ranked', 'private-board-1', { state: 'lost' }),
  event('input_issue', 4, 'tutorial', 'private-board-1', { issue: 'error', control: 'classic' }),
  ai('match_end', 5, undefined, { stage: 1, outcome: 'loss' }),
  ai('match_end', 6, undefined, { stage: 1, outcome: 'loss' }),
];
const m = diagnosePlay(malformed, base + 60 * 60000);
assert.equal(m.issues.total, 0);
assert.equal(m.stages[1].shots, 0);
assert.equal(m.stages[1].losses, 1);
assert.equal(m.stages[1].losses_in_idle_sessions, 1);
assert.equal(m.stages[1].losses_without_later_match_in_idle_session, 1);
assert.equal(m.online.by_mode.ranked.lost, 0);
assert.equal(diagnosePlay([], base).stages[1].median_time_to_finish_ms, null);
const resumed = diagnosePlay([
  ai('match_start',0), {...ai('match_end',40,undefined,{outcome:'win'}),session_id:'next'},
  {...ai('match_start',41,'new-run'),session_id:'next'},
  {...ai('match_abort',42,'new-run',{reason:'menu_exit'}), session_id:'next'},
],base+80*60000);
assert.equal(resumed.stages[1].wins,1);
assert.equal(resumed.stages[1].first_wins,1);
assert.equal(resumed.stages[1].retries,0,'replaying after a win is not a retry');
const lost = diagnosePlay([event('match_start',0,'ranked','room',{}),
  event('connection_state',1,'ranked','room',{state:'lost'}),
  event('match_abort',2,'ranked','room',{reason:'disconnected'}),
  event('connection_state',3,'ranked','room',{state:'restored'})],base+60*60000);
assert.equal(lost.online.total.recovered,0);
assert.equal(lost.online.total.unresolved,1);
console.log('PASS play diagnostics: attempts, idle losses, controls, shots, connection recovery and malformed events');
