#!/usr/bin/env node
// Offline aggregate only. No service key, network access, identity join or player IDs in the output.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { diagnosePlay } from './play-diagnostics.mjs';
import { recommendChecks, renderDashboard } from './play-dashboard.mjs';

const steps = ['session_start', 'game_ready', 'stage1_start', 'stage1_shot', 'stage1_ringout',
  'stage1_clear', 'upgrade_offer', 'upgrade_pick', 'stage2_start', 'stage2_shot'];
const rate = (n, d) => ({ count: n, eligible: d, rate: d ? n / d : null });
const day = 86400000;
const kstDay = ms => Math.floor((ms + 9 * 3600000) / day);
const at = e => Date.parse(e.occurred_at);
const normal = e => e.name === 'match_end' && !e.details.resigned;
const stageOf = e => e.mode === 'ai' && Number.isInteger(e.details?.stage) ? e.details.stage : null;
const counts = () => steps.map(() => 0);
const funnel = totals => Object.fromEntries(steps.map((s, i) => [s, { reached: totals[i],
  from_previous: i ? rate(totals[i], totals[i - 1]) : null }]));

// A retry starts a fresh attempt. Never attach another board's shot or win to this one.
function path(session) {
  let best = -1, step = -1, board, firstStart, latency;
  for (const e of session) {
    const stage = stageOf(e);
    if (e.name === 'session_start' && step < 0) step = 0;
    else if (e.name === 'game_ready' && step === 0) step = 1;
    else if (step >= 1 && e.name === 'match_start' && e.match_id) {
      board = e.match_id;
      if (stage === 1) {
        firstStart ??= at(e);
        step = 2;
      } else step = step === 7 && stage === 2 ? 8 : 1;
    } else if (step === 5 && e.name === 'upgrade_offer' && stage === 1) step = 6;
    else if (step === 6 && e.name === 'upgrade_pick' && stage === 1) step = 7;
    else if (board && e.match_id === board) {
      if (step === 2 && stage === 1 && e.name === 'match_shot') step = 3;
      else if (step === 3 && stage === 1 && e.name === 'first_ringout') {
        latency ??= at(e) - firstStart;
        step = 4;
      } else if (step === 4 && stage === 1 && normal(e) && e.details.outcome === 'win') step = 5;
      else if (step === 8 && stage === 2 && e.name === 'match_shot') step = 9;
      else if (e.name === 'match_end' || e.name === 'match_abort') step = 1;
    }
    best = Math.max(best, step);
  }
  return { best, latency };
}

function scopedRows(events, { asOf = new Date().toISOString(), environment = 'production', platform } = {}) {
  if (!['production', 'qa', 'development'].includes(environment)) throw new Error('Invalid environment');
  if (!Array.isArray(events)) throw new Error('Export must be an array');
  const now = Date.parse(asOf);
  if (!Number.isFinite(now)) throw new Error('Invalid --as-of');
  const seen = new Set();
  const rows = events.filter(e => {
    const received = Date.parse(e?.recorded_at ?? e?.occurred_at);
    if (!e || e.is_play === false || !e.event_id || seen.has(e.event_id) || !e.analytics_id || !e.session_id ||
        !Number.isFinite(at(e)) || at(e) > now || !Number.isFinite(received) || received > now ||
        e.environment !== environment || (platform && e.platform !== platform)) return false;
    seen.add(e.event_id);
    return true;
  }).sort((a, b) => at(a) - at(b));
  // Assign return visits to the build on first use, even after an update.
  const dates = new Map();
  for (const e of rows) {
    if (e.name !== 'session_start') continue;
    if (!dates.has(e.analytics_id)) dates.set(e.analytics_id, new Set());
    dates.get(e.analytics_id).add(kstDay(at(e)));
  }
  return { rows, dates, now, environment, asOf, platform };
}

export function reportPlayFunnel(events, options = {}) {
  const scope = scopedRows(events, options);
  const rows = options.build ? scope.rows.filter(e => e.build === options.build) : scope.rows;
  return aggregate(rows, scope, scope.platform, options.build);
}

function aggregate(rows, { dates, now, environment, asOf }, platform, build) {
  const sessions = new Map(), firstDays = new Map(), open = new Map();
  function retention(offset) {
    let eligible = 0, hits = 0;
    for (const [id, start] of firstDays) {
      if (kstDay(now) <= start + offset) continue;
      eligible++;
      if (dates.get(id)?.has(start + offset)) hits++;
    }
    return rate(hits, eligible);
  }
  const aborts = { menu_exit: 0, disconnected: 0, restart: 0, error: 0 };
  const { stages, ...diagnostics } = diagnosePlay(rows, now);
  for (const e of rows) {
    const key = e.analytics_id + '/' + e.session_id;
    if (!sessions.has(key)) sessions.set(key, []);
    sessions.get(key).push(e);
    if (e.name === 'session_start' && e.details?.first_session && !firstDays.has(e.analytics_id))
      firstDays.set(e.analytics_id, kstDay(at(e)));
    if (!e.match_id) continue;
    const match = e.analytics_id + '/' + e.mode + '/' + e.match_id;
    if (e.name === 'match_start') open.set(match, 0);
    if (!open.has(match)) continue;
    open.set(match, Math.max(open.get(match), at(e), Date.parse(e.recorded_at ?? e.occurred_at)));
    if (e.name === 'match_abort' || e.name === 'match_end') open.delete(match);
    if (e.name === 'match_abort' && Object.hasOwn(aborts, e.details.reason)) aborts[e.details.reason]++;
  }
  const reached = counts(), settled = counts(), firstReached = counts(), ringoutDelays = [];
  const lastObserved = Object.fromEntries([...steps, 'missing_start'].map(s => [s, { idle: 0, pending: 0 }]));
  const tutorial = Object.fromEntries(['quick', 'basic', 'advanced'].map(t => [t, { start: 0, complete: 0, skip: 0 }]));
  let idle = 0, spanTotal = 0, spanMax = 0, shotInFirstSession = 0;
  for (const session of sessions.values()) {
    const first = session[0], last = session.at(-1);
    const span = at(last) - at(first);
    spanTotal += span;
    spanMax = Math.max(spanMax, span);
    const inactive = now - at(last) >= 30 * 60000;
    if (inactive) idle++;
    const isFirst = session.some(e => e.name === 'session_start' && e.details.first_session);
    if (isFirst && session.some(e => e.name === 'first_shot')) shotInFirstSession++;
    for (const [type, stats] of Object.entries(tutorial)) {
      for (const action of Object.keys(stats))
        if (session.some(e => e.name === 'tutorial_' + action && e.details?.tutorial === type)) stats[action]++;
    }
    const { best, latency } = path(session);
    for (let i = 0; i <= best; i++) {
      reached[i]++;
      if (isFirst) firstReached[i]++;
    }
    if (inactive) for (let i = 0; i <= best; i++) settled[i]++;
    if (latency !== undefined) ringoutDelays.push(latency);
    lastObserved[steps[best] ?? 'missing_start'][inactive ? 'idle' : 'pending']++;

  }
  const unconfirmed = [...open.values()].filter(t => now - t >= day).length;
  ringoutDelays.sort((a, b) => a - b);
  const n = ringoutDelays.length;
  const report = {
    scope: { environment, platform: platform ?? 'all', build: build ?? 'all', as_of: asOf },
    sessions: sessions.size, events: rows.length, installations: new Set(rows.map(e => e.analytics_id)).size,
    session_state: { idle_30m: idle, pending_30m: sessions.size - idle },
    observed_span_ms: { average: sessions.size ? spanTotal / sessions.size : null, maximum: sessions.size ? spanMax : null },
    first_session_shot: rate(shotInFirstSession, firstReached[0]), next_day_session_kst: retention(1), day7_session_kst: retention(7),
    idle_steps: funnel(settled), ...diagnostics,
    stage1_first_ringout_ms: { samples: n, median: n ? (ringoutDelays[Math.floor((n - 1) / 2)] + ringoutDelays[Math.floor(n / 2)]) / 2 : null },
    tutorial, steps: funnel(reached), first_session_steps: funnel(firstReached),
    last_observed_step: lastObserved, by_stage: stages, match_aborts: aborts,
    open_matches: { unconfirmed_24h: unconfirmed, pending: open.size - unconfirmed },
    notes: [
      'Funnel counts sessions in order. The deepest step is not an exit reason. Other modes and resumed runs may skip stage 1.',
      'Stage counts are attempts. A shot or ringout is counted once per board. Span measures observed events only.',
      'An unfinished match is unconfirmed 24h after its last event or receipt. Client events are unverified.',
    ],
  };
  report.checks = recommendChecks(report);
  return report;
}

// Only aggregated groups go to the browser. No raw export, user or match identifiers.
export function dashboardGroups(events, options = {}) {
  const scope = scopedRows(events, options);
  const rows = options.build ? scope.rows.filter(e => e.build === options.build) : scope.rows;
  const groups = [aggregate(rows, scope, options.platform, options.build)];
  function grouped(items, column) {
    const result = new Map();
    for (const e of items) {
      const value = e[column];
      if (column === 'platform' ? !['web', 'itch', 'android'].includes(value)
        : typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,79}$/.test(value) || value === 'all') continue;
      if (!result.has(value)) result.set(value, []);
      result.get(value).push(e);
    }
    return result;
  }
  function addBuilds(items, platform) {
    if (!options.build) for (const [build, part] of grouped(items, 'build')) groups.push(aggregate(part, scope, platform, build));
  }
  addBuilds(rows, options.platform);
  if (!options.platform) for (const [platform, part] of grouped(rows, 'platform')) {
    groups.push(aggregate(part, scope, platform, options.build));
    addBuilds(part, platform);
  }
  return groups;
}

export function renderPlayReport(r) {
  const pct = stat => stat?.eligible ? `${(stat.rate * 100).toFixed(1)}% (${stat.count}/${stat.eligible})` : '—';
  const seconds = ms => ms === null ? '—' : (ms / 1000).toFixed(1) + '초';
  const labels = ['세션 시작', '조작 준비', '1단계 시작', '직접 발사', '상대 말 첫 장외', '1단계 승리', '강화 제시', '강화 선택', '2단계 시작', '2단계 직접 발사'];
  const { scope, session_state: state, stage1_first_ringout_ms: out, open_matches: open } = r;
  return [
    '# 체스 알까기 플레이 분석',
    scope.environment === 'production' ? '' : '\n> 테스트 자료입니다. 실제 이용자의 행동이나 이탈률로 해석할 수 없습니다.',
    '', `${scope.environment} / ${scope.platform} / ${scope.build} • 집계 기준 ${scope.as_of}`,
    '', `저장 환경 ${r.installations}개에서 ${r.sessions}개 세션을 관찰했습니다. 30분 이상 활동 기록이 없는 세션은 ${state.idle_30m}개이며 ${state.pending_30m}개는 관찰 중입니다.`,
    '', '## 첫 플레이와 재방문', '',
    '| 지표 | 결과 | 집계 기준 |', '|---|---:|---|',
    `| 첫 세션 직접 발사율 | ${pct(r.first_session_shot)} | 튜토리얼 포함 |`,
    `| 1단계 진입부터 첫 장외까지 걸린 시간 | ${seconds(out.median)} | 상대 말 장외가 확인된 ${out.samples}개 세션의 중앙값 |`,
    `| 세션당 관찰 시간 | ${seconds(r.observed_span_ms.average)} | 처음과 마지막 기록 사이의 평균 시간 |`,
    `| 다음 날 재방문율 | ${pct(r.next_day_session_kst)} | 첫 세션 다음 날이 끝난 경우만 집계, 한국 시간 |`,
    `| 7일 후 재방문율 | ${pct(r.day7_session_kst)} | 첫 세션 7일 뒤 하루, 한국 시간 |`,
    '', '## 우선 확인할 부분', '',
    ...(r.checks.length ? r.checks.map(x => `- **${x.title}** (${x.count}/${x.eligible}) ${x.action}`) :
      ['표본이 부족하거나 검토 기준을 넘긴 항목이 없습니다.']),
    '', '## 튜토리얼', '', '| 튜토리얼 | 시작 | 완료 | 건너뜀 |', '|---|---:|---:|---:|',
    ...Object.entries({quick:'첫 샷', basic:'기본', advanced:'심화'}).map(([k, label]) => {
      const t = r.tutorial[k];
      return `| ${label} | ${t.start} | ${t.complete} | ${t.skip} |`;
    }),
    '', '## 1단계에서 2단계까지', '',
    '| 도달 지점 | 전체 세션 | 첫 세션 | 전체 중 직전 지점 대비 | 여기까지 도달 후 30분 무활동 |',
    '|---|---:|---:|---:|---:|',
    ...steps.map((s, i) => `| ${labels[i]} | ${r.steps[s].reached} | ${r.first_session_steps[s].reached} | ${pct(r.steps[s].from_previous)} | ${r.last_observed_step[s].idle} |`),
    '', '위 순서를 거친 세션을 한 번씩 셉니다. 다른 모드를 선택하거나 저장한 판을 이어 했다면 중간 지점을 건너뛸 수 있습니다. 무활동만으로 이탈 사유를 알 수 없습니다.',
    '', '## 스테이지별 실제 시도', '',
    '| 단계 | 시작 | 직접 발사한 판 | 상대 말을 밀어낸 판 | 승 | 패 | 무승부 | 포기 | 중단 | 패배 후 새 대전이 없었던 비율 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(r.by_stage).filter(([, s]) => s.starts).map(([n, s]) => `| ${n} | ${s.starts} | ${s.manual_shots} | ${s.ringouts} | ${s.wins} | ${s.losses} | ${s.draws} | ${s.resigned} | ${s.aborted} | ${pct(rate(s.losses_without_later_match_in_idle_session, s.losses_in_idle_sessions))} |`),
    '', '같은 단계의 재도전도 새 판입니다. 마지막 열은 30분 이상 활동 기록이 없는 세션에서 패배 후 같은 세션에 새 대전이 없었던 비율입니다.',
    '', '## 반복 패배와 조작', '',
    '| 단계 | 첫 시도 승리 | 재도전 | 연속 패배 | 시간 초과 | 입력 문제 발생 판 | 승리 시간 중앙값 |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(r.by_stage).filter(([, s]) => s.starts).map(([n, s]) =>
      `| ${n} | ${pct(rate(s.first_wins, s.first_attempts))} | ${s.retries} | ${s.repeated_losses} | ${s.timeouts} | ${s.input_problem_boards} | ${seconds(s.median_time_to_win_ms)} |`),
    '', `약한 당김 ${r.issues.by_issue.weak}건, 발사 거절 ${r.issues.by_issue.rejected}건, 입력 끊김 ${r.issues.by_issue.interrupted}건, 오류 ${r.issues.by_issue.error}건입니다. 직접 취소 ${r.issues.by_issue.cancelled}건은 별도로 센 값입니다.`,
    '', '| 발사 세기 | 정산된 샷 | 내 말 장외 | 상대 말 장외 | 양쪽 장외 |', '|---|---:|---:|---:|---:|',
    ...Object.entries({low:'25% 미만', medium:'25% 이상 60% 미만', high:'60% 이상'}).map(([key, text]) => {
      const p = r.power[key];
      return `| ${text} | ${p.shots} | ${p.own_out} | ${p.enemy_out} | ${p.both_out} |`;
    }),
    '', '## 연결과 성능', '',
    `온라인 대전 ${r.online.total.starts}판 중 연결이나 동기화 문제가 관찰된 판은 ${r.online.total.affected}판입니다. 연결 끊김 ${r.online.total.lost}건, 복구 ${r.online.total.recovered}건, 동기화 오류 ${r.online.total.protocol_issues}건입니다.`,
    '', `연속 5초간 화면을 측정한 ${r.performance.total}판 중 평균 24 FPS 미만은 ${r.performance.slow}판입니다.`,
    '', '## 전체 대전 중단 기록', '',
    `메뉴 복귀 ${r.match_aborts.menu_exit}건, 다시 시작 ${r.match_aborts.restart}건, 연결 해제 ${r.match_aborts.disconnected}건, 오류 ${r.match_aborts.error}건입니다.`,
    '', `종료 기록을 기다리는 판은 ${open.pending}개입니다. 마지막 관찰 또는 수신 후 24시간이 지나도 종료가 확인되지 않은 판은 ${open.unconfirmed_24h}개입니다.`,
    '', '— 표시는 계산할 표본이 없거나 비교 대상이 없는 경우입니다.', '',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
  const input = option('--input');
  if (!input) { console.error('Usage: node scripts/play-funnel.mjs --input privileged-export.json [--as-of ISO] [--environment production|development|qa] [--platform web|android|itch] [--build BUILD] [--markdown report.md] [--html dashboard.html]'); process.exitCode = 2; }
  else {
    const data = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/, ''));
    const rows = Array.isArray(data) ? data : data.events;
    const options = { asOf: option('--as-of'), environment: option('--environment') ?? 'production', platform: option('--platform'), build: option('--build') };
    const output = option('--markdown'), html = option('--html');
    const groups = html ? dashboardGroups(rows, options) : null;
    const report = groups?.[0] ?? reportPlayFunnel(rows, options);
    if (html) await writeFile(html, renderDashboard(groups), { flag: 'wx' });
    if (output) await writeFile(output, renderPlayReport(report), { flag: 'wx' });
    if (!output && !html) console.log(JSON.stringify(report, null, 2));
  }
}
