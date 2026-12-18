import assert from 'node:assert/strict';
import { dashboardGroups, reportPlayFunnel, renderPlayReport } from './play-funnel.mjs';
import { renderDashboard } from './play-dashboard.mjs';

const base = Date.parse('2026-12-01T14:50:00Z'); // 23:50 KST
const stamp = minutes => new Date(base + minutes * 60_000).toISOString();
let id = 0;
function event(name, user, minute, details, mode = 'menu', build = 'alpha') {
  const match = mode === 'ai' ? 'sensitive-match-' + user : null;
  return { event_id: 'sensitive-event-' + ++id, analytics_id: 'sensitive-user-' + user,
    session_id: 'sensitive-session-' + user + '-' + build, match_id: match,
    occurred_at: stamp(minute), environment: 'qa', platform: 'web', is_play: true, build, mode, name, details };
}
const rows = [];
for (let i = 0; i < 20; i++) {
  rows.push(event('session_start', i, 0, {first_session: true}), event('game_ready', i, 1, {}),
    event('match_start', i, 2, {stage: 1}, 'ai'),
    event('input_issue', i, 3, {stage: 1, issue: i < 5 ? 'weak' : 'cancelled', control: 'classic'}, 'ai'),
    event('match_end', i, 4, {stage: 1, outcome: 'loss', resigned: false}, 'ai'));
  if (i < 6) rows.push(event('session_start', i, 12, {first_session: false}, 'menu', 'beta'));
  if (i < 3) rows.push(event('session_start', i, 6*1440 + 11, {first_session: false}, 'menu', 'gamma'));
}
const scope = {asOf: stamp(7*1440 + 10), environment: 'qa'};
const groups = dashboardGroups(rows, scope);
assert.equal(groups.length, 8);
const r = groups.find(g => g.scope.build === 'alpha');
assert.equal(r.next_day_session_kst.count, 6);
assert.equal(r.day7_session_kst.count, 3);
assert.equal(r.day7_session_kst.eligible, 20);
assert.equal(reportPlayFunnel(rows, {...scope, asOf:stamp(7*1440+9)}).day7_session_kst.eligible, 0);
assert.equal(reportPlayFunnel(rows, {...scope, build:'alpha'}).day7_session_kst.count, 3);
assert.equal(reportPlayFunnel(rows, {...scope, build:'beta'}).next_day_session_kst.eligible, 0);
assert.equal(r.by_stage[1].input_problem_boards, 5);
assert.equal(r.by_stage[1].losses_without_later_match_in_idle_session, 20);
assert.ok(r.checks.some(c => c.title.includes('입력 문제')));
assert.equal(reportPlayFunnel(rows.slice(0, 10), scope).checks.length, 0);
assert.equal(reportPlayFunnel(rows).events, 0);
assert.match(renderPlayReport(r), /연속 패배/);
const html = renderDashboard(groups);
assert.doesNotMatch(html, /sensitive-|analytics_id|session_id|match_id|event_id|undefined%|NaN%/);
assert.match(html, /스크립트|빌드별 성과/);
assert.doesNotMatch(renderDashboard([{ scope:{ build:'</script><img onerror=alert(1)>' }}]), /<img onerror/);
assert.match(renderDashboard(dashboardGroups([], scope)), /테스트 자료/);
console.log('PASS dashboard: cross-build D1 and D7, maturity, insufficient data, issue screening, privacy and escaping');
