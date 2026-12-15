import type { CardId } from "./cards";

type Outcome = "win" | "loss" | "draw" | "exit" | "interrupted";
type Attempt = {
  stage: number;
  bootToShotMs?: number;
  shotMs?: number;
  outMs?: number;
  outcome?: Outcome;
  offers?: CardId[];
  picked?: CardId;
  retryOf?: Outcome;
};

/** Opt-in local playtest only. No identifiers, server requests or changes to the marketing queue. */
export function createStagePlaytest() {
  const key = "ca_playtest_v1";
  const rows: Attempt[] = [];
  let current: Attempt | undefined;
  let started = 0;
  const save = () => {
    try { sessionStorage.setItem(key, JSON.stringify(rows)); } catch { /* Optional QA storage. */ }
  };
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    if (Array.isArray(saved)) rows.push(...saved.slice(-100).filter(r => r && Number.isInteger(r.stage) && r.stage >= 1 && r.stage <= 10));
    const last = rows.at(-1);
    if (last && !last.outcome) { last.outcome = "interrupted"; save(); }
  } catch { /* Invalid test data must not affect a match. */ }
  const finish = (outcome: Outcome) => {
    if (!current || current.outcome) return;
    current.outcome = outcome;
    save();
  };
  window.addEventListener("pagehide", e => { if (!e.persisted) finish("interrupted"); });
  return {
    start(stage: number) {
      finish("interrupted");
      started = performance.now();
      current = { stage };
      rows.push(current);
      if (rows.length > 100) rows.shift();
      save();
    },
    shot() {
      if (!current || current.outcome || current.shotMs !== undefined) return;
      current.shotMs = Math.round(performance.now() - started);
      if (rows.length === 1) current.bootToShotMs = Math.round(performance.now());
      save();
    },
    out() {
      if (!current || current.outcome || current.shotMs === undefined || current.outMs !== undefined) return;
      current.outMs = Math.round(performance.now() - started);
      save();
    },
    finish,
    offer(stage: number, choices: CardId[]) {
      const win = rows.at(-1);
      if (!win || win.stage !== stage || win.outcome !== "win" || win.picked) return;
      win.offers = choices;
      save();
    },
    pick(stage: number, id: CardId) {
      const win = rows.at(-2);
      if (current?.stage !== stage + 1 || win?.stage !== stage || !win.offers?.includes(id) || win.picked) return;
      win.picked = id;
      save();
    },
    retry() {
      const outcome = rows.at(-2)?.outcome;
      if (!current || !outcome || current.outcome) return;
      current.retryOf = outcome;
      save();
    },
  };
}
