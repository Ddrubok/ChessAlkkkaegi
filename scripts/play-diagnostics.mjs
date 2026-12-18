// Pure aggregate over already scoped, deduplicated, time-sorted play rows.
const issues = ['weak', 'rejected', 'cancelled', 'interrupted', 'error'];
const controls = ['classic', 'billiards'];
const modes = ['ai', 'friend', 'ranked', 'hotseat'];
const powers = ['low', 'medium', 'high'];
const states = ['lost', 'restored', 'protocol_error'];
const count = keys => Object.fromEntries(keys.map(k => [k, 0]));
const median = xs => {
  if (!xs.length) return null;
  xs.sort((a, b) => a - b);
  return (xs[(xs.length - 1) >> 1] + xs[xs.length >> 1]) / 2;
};
const stageOf = e => e.mode === 'ai' && Number.isInteger(e.details?.stage) && e.details.stage >= 1 && e.details.stage <= 10 ? e.details.stage : null;
const timeOf = e => Date.parse(e?.occurred_at);
const own = (o, k) => Object.hasOwn(o, k);

export function diagnosePlay(rows, now) {
  if (!Array.isArray(rows) || !Number.isFinite(now)) throw new TypeError('Expected rows and epoch milliseconds');
  const stages = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, {
    starts: 0, manual_shots: 0, ringouts: 0, wins: 0, losses: 0, draws: 0,
    resigned: 0, aborted: 0, losses_in_idle_sessions: 0,
    losses_without_later_match_in_idle_session: 0, distinct_participants: 0,
    first_attempts: 0, first_wins: 0, retries: 0, repeated_losses: 0,
    timeouts: 0, shots: 0, own_out: 0, enemy_out: 0, input_problem_boards: 0, timed_out_boards: 0,
    median_time_to_win_ms: null, median_time_to_finish_ms: null,
  }]));
  const stageNumbers = Array.from({ length: 10 }, (_, i) => i + 1);
  const issueStats = { total: 0, by_issue: count(issues), by_stage: count(stageNumbers),
    by_stage_issue: Object.fromEntries(stageNumbers.map(n => [n, count(issues)])),
    tutorial: 0, tutorial_by_issue: count(issues) };
  const controlStats = { total: 0, by_control: count(controls),
    by_issue: Object.fromEntries(issues.map(i => [i, count(controls)])),
    by_stage: Object.fromEntries(stageNumbers.map(n => [n, count(controls)])), tutorial: count(controls) };
  const powerStats = Object.fromEntries(powers.map(p => [p, { shots: 0, own_out: 0, enemy_out: 0, both_out: 0, neither_out: 0 }]));
  const online = { by_mode: Object.fromEntries(['friend', 'ranked'].map(m => [m, {
    starts: 0, affected: 0, lost: 0, recovered: 0, protocol_issues: 0, unresolved: 0,
    recovered_duration_ms: { samples: 0, median: null },
  }])) };
  const performance = { total: 0, slow: 0, by_mode: Object.fromEntries(modes.map(m => [m, { total: 0, slow: 0 }])), by_stage: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, { total: 0, slow: 0 }])) };
  const boards = new Map(), sessions = new Map(), participants = new Map();
  const key = (...parts) => JSON.stringify(parts);
  for (const e of rows) {
    const t = timeOf(e);
    if (!e || !e.analytics_id || !e.session_id || !Number.isFinite(t) || t > now) continue;
    const sk = key(e.analytics_id, e.session_id);
    let session = sessions.get(sk);
    if (!session) sessions.set(sk, session = { last: t, events: [], lastLossStage: null });
    session.last = Math.max(session.last, t);
    session.events.push(e);
    const n = stageOf(e);
    const validMode = modes.includes(e.mode);
    const bk = validMode && e.match_id ? key(e.analytics_id, e.mode, e.match_id) : null;
    let board = bk && boards.get(bk);
    if (e.name === 'match_start' && bk && (e.mode !== 'ai' || n)) {
      if (board) continue;
      board = { mode: e.mode, stage: n, start: t, shots: false, ringout: false,
        ended: false, lostAt: null, durations: [], seenFrame: false, lossEvent: null };
      boards.set(bk, board);
      if (own(online.by_mode, e.mode)) online.by_mode[e.mode].starts++;
      if (session.lastLossStage !== n) session.lastLossStage = null;
      if (n) {
        const s = stages[n];
        s.starts++;
        const pk = key(e.analytics_id, n);
        const prior = participants.get(pk) ?? 0;
        participants.set(pk, prior + 1);
        board.first = prior === 0;
        if (board.first) { s.distinct_participants++; s.first_attempts++; }
        if (session.lastRetryStage === n) s.retries++;
      }
      session.lastRetryStage = null;
      continue;
    }
    if (e.name === 'input_issue') {
      if (!issues.includes(e.details?.issue) || !controls.includes(e.details?.control)) continue;
      if (e.mode !== 'ai' && e.details?.stage !== undefined) continue;
      if (e.mode === 'tutorial' ? e.match_id != null : !board || board.ended || (e.mode === 'ai' && n !== board.stage)) continue;
      issueStats.total++;
      issueStats.by_issue[e.details.issue]++;
      controlStats.total++;
      controlStats.by_control[e.details.control]++;
      controlStats.by_issue[e.details.issue][e.details.control]++;
      if (e.mode === 'tutorial') {
        issueStats.tutorial++; issueStats.tutorial_by_issue[e.details.issue]++;
        controlStats.tutorial[e.details.control]++;
      } else if (n) {
        if (!board.inputProblem && e.details.issue !== 'cancelled') {
          stages[n].input_problem_boards++;
          board.inputProblem = true;
        }
        issueStats.by_stage[n]++; issueStats.by_stage_issue[n][e.details.issue]++;
        controlStats.by_stage[n][e.details.control]++;
      }
      continue;
    }
    // A board can continue after a background pause created another session.
    if (!board || board.ended || (board.mode === 'ai' && n !== board.stage)) continue;
    if (board.mode !== 'ai' && e.details?.stage !== undefined &&
      ['connection_state', 'frame_sample'].includes(e.name)) continue;
    const s = board.stage ? stages[board.stage] : null;
    if (e.name === 'match_shot' && s && !board.shots) { s.manual_shots++; board.shots = true; }
    else if (e.name === 'first_ringout' && s && !board.ringout) { s.ringouts++; board.ringout = true; }
    else if (e.name === 'turn_timeout' && s) {
      s.timeouts++;
      if (!board.timedOut) s.timed_out_boards++;
      board.timedOut = true;
    }
    else if (e.name === 'shot_result' && s && powers.includes(e.details?.power) &&
      typeof e.details.own_out === 'boolean' && typeof e.details.enemy_out === 'boolean') {
      s.shots++;
      if (e.details.own_out) s.own_out++;
      if (e.details.enemy_out) s.enemy_out++;
      const p = powerStats[e.details.power];
      p.shots++;
      if (e.details.own_out) p.own_out++;
      if (e.details.enemy_out) p.enemy_out++;
      if (e.details.own_out && e.details.enemy_out) p.both_out++;
      if (!e.details.own_out && !e.details.enemy_out) p.neither_out++;
    } else if (e.name === 'frame_sample' && !board.seenFrame && ['slow', 'normal'].includes(e.details?.quality)) {
      board.seenFrame = true;
      performance.total++; performance.by_mode[e.mode].total++;
      if (s) performance.by_stage[board.stage].total++;
      if (e.details.quality === 'slow') {
        performance.slow++; performance.by_mode[e.mode].slow++;
        if (s) performance.by_stage[board.stage].slow++;
      }
    } else if (e.name === 'connection_state' && own(online.by_mode, e.mode) && states.includes(e.details?.state)) {
      const o = online.by_mode[e.mode];
      if (!board.affected && e.details.state !== 'restored') {
        board.affected = true;
        o.affected++;
      }
      if (e.details.state === 'lost' && board.lostAt === null) { o.lost++; board.lostAt = t; }
      else if (e.details.state === 'restored' && board.lostAt !== null) {
        o.recovered++; board.durations.push(t - board.lostAt); board.lostAt = null;
      } else if (e.details.state === 'protocol_error') o.protocol_issues++;
    } else if (e.name === 'match_abort' || e.name === 'match_end') {
      board.ended = true;
      if (!s) continue;
      if (e.name === 'match_end' && !e.details?.resigned && ['loss', 'draw'].includes(e.details?.outcome)) session.lastRetryStage = board.stage;
      if (e.name === 'match_abort') s.aborted++;
      else if (e.details?.resigned === true) s.resigned++;
      else if (e.details?.outcome === 'win') {
        s.wins++;
        if (board.first) s.first_wins++;
      } else if (e.details?.outcome === 'loss') {
        s.losses++;
        if (session.lastLossStage === board.stage) s.repeated_losses++;
        session.lastLossStage = board.stage;
        board.lossEvent = e;
      } else if (e.details?.outcome === 'draw') s.draws++;
      if (e.name !== 'match_end' || e.details?.outcome !== 'loss' || e.details?.resigned) session.lastLossStage = null;
      const elapsed = t - board.start;
      if (elapsed >= 0) {
        (s._finish ??= []).push(elapsed);
        if (e.name === 'match_end' && e.details?.outcome === 'win' && !e.details?.resigned) (s._win ??= []).push(elapsed);
      }
    }
  }
  for (const session of sessions.values()) {
    if (now - session.last < 30 * 60000) continue;
    const lastStart = session.events.findLastIndex(e => e.name === 'match_start');
    session.events.forEach((e, i) => {
      const n = stageOf(e);
      if (!n || e.name !== 'match_end' || e.details?.resigned || e.details?.outcome !== 'loss') return;
      const board = boards.get(key(e.analytics_id, e.mode, e.match_id));
      if (!board || board.lossEvent !== e || board.stage !== n) return;
      stages[n].losses_in_idle_sessions++;
      if (i > lastStart) stages[n].losses_without_later_match_in_idle_session++;
    });
  }
  for (const s of Object.values(stages)) {
    s.median_time_to_win_ms = median(s._win ?? []);
    s.median_time_to_finish_ms = median(s._finish ?? []);
    delete s._win; delete s._finish;
  }
  for (const [mode, o] of Object.entries(online.by_mode)) {
    const active = [...boards.values()].filter(b => b.mode === mode);
    const durations = active.flatMap(b => b.durations).filter(d => d >= 0 && Number.isFinite(d));
    o.unresolved = active.filter(b => b.lostAt !== null).length;
    o.recovered_duration_ms = { samples: durations.length, median: median(durations) };
  }
  online.total = { starts: 0, affected: 0, lost: 0, recovered: 0, protocol_issues: 0, unresolved: 0 };
  for (const o of Object.values(online.by_mode))
    for (const field of Object.keys(online.total)) online.total[field] += o[field];
  return { stages, issues: issueStats, controls: controlStats, power: powerStats, online, performance };
}
