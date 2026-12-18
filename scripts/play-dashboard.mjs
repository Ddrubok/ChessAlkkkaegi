import { readFileSync } from 'node:fs';

// Review rules, not estimates of causality. Use settled sessions for the ordered path.
export function recommendChecks(report) {
  if (report.installations < 10) return [];
  const candidates = [];
  function check(title, count, eligible, threshold, action) {
    if (eligible >= 20 && count / eligible >= threshold) candidates.push({ title, count, eligible, action });
  }
  const f = report.idle_steps;
  for (const [from, to, title, action] of [
    ['stage1_start','stage1_shot','1단계 시작 후 발사 기록 없음','말 선택과 당기는 방향을 확인하고 입력 끊김을 함께 살펴보세요.'],
    ['stage1_shot','stage1_ringout','첫 장외에 도달하지 못함','약한 샷과 내 말 장외 비율을 비교한 뒤 첫 배치를 테스트하세요.'],
    ['upgrade_offer','upgrade_pick','강화 선택 미완료','강화 설명과 선택 처리, 저장 실패 여부를 확인하세요.'],
    ['stage2_start','stage2_shot','2단계 진입 후 발사 기록 없음','첫 수 안내가 가려지는지, 강화 적용 뒤에 조작이 가능한지 확인하세요.'],
  ]) check(title, f[from].reached - f[to].reached, f[from].reached, .25, action);
  for (const [n, s] of Object.entries(report.by_stage)) {
    if (s.distinct_participants < 10) continue;
    check(n + '단계 패배 뒤 다음 대전 없음', s.losses_without_later_match_in_idle_session, s.losses_in_idle_sessions, .4,
      '연속 패배 횟수와 재도전 동선을 확인하고 첫 수를 관찰하세요.');
    check(n + '단계 입력 문제', s.input_problem_boards, s.starts, .2,
      '직접 취소를 제외했습니다. 약한 당김, 거절, 입력 끊김 중 많은 유형부터 재현하세요.');
    check(n + '단계 시간 초과', s.timed_out_boards, s.starts, .2, '턴 시작 안내와 조작 가능 시점을 확인하세요.');
  }
  check('온라인 연결과 동기화', report.online.total.affected, report.online.total.starts, .1, '친선과 랭크 대전별 연결 복구 시간과 동기화 오류를 확인하세요.');
  check('초반 화면 끊김', report.performance.slow, report.performance.total, .2, '플랫폼별로 비교하고 같은 배치에서 렌더링 시간을 점검하세요.');
  return candidates.sort((a, b) => b.count - a.count || b.count / b.eligible - a.count / a.eligible).slice(0, 4);
}

export function renderDashboard(groups) {
  const template = readFileSync(new URL('./play-dashboard.html', import.meta.url), 'utf8');
  const data = JSON.stringify(groups).replaceAll('<', '\\u003c');
  return template.replace('<!--AGGREGATES-->', () => data);
}
