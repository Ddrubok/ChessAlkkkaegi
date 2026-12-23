import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

// 앱 모듈은 확장자 없는 import를 쓰므로 Node로 직접 불러오지 않고 Vite로 불러온다.
const vite = await createServer({
  root: fileURLToPath(new URL("../..", import.meta.url)),
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
});
const { getPuzzleDefinition, evaluatePuzzleAttempt } = await vite.ssrLoadModule("/src/puzzle.ts");
const { appendPuzzlePhysicsEvidence } = await vite.ssrLoadModule("/src/puzzle-evidence.ts");
const { describePuzzleRule } = await vite.ssrLoadModule("/src/puzzle-rule-text.ts");

const puzzle = getPuzzleDefinition("P03");
const shooterId = puzzle.pieces.find((piece) => piece.side === "white").id;
const targetId = puzzle.required.requiredFallIds[0];
const fresh = () => ({ launches: 1, settled: true, fallenIDs: [], contactEvents: [] });
const evidence = (events = {}) => ({
  shotPieceId: shooterId, shotStartStep: 0,
  pieceContacts: [], protectedPieceContacts: [], wallContacts: [],
  destroyedWalls: [], fallenPieces: [], wallContactBeforeShotTargetContact: false,
  ...events,
});
const wall = (step) => ({ step, pieceId: shooterId, wallId: "pocket-wall-north", kind: "pocket-wall" });
const contact = (step) => ({ step, firstPieceId: shooterId, secondPieceId: targetId });
const fall = (step) => ({ step, pieceId: targetId, reason: "outside", classificationBasis: "board-top-crossing" });

const sequential = fresh();
appendPuzzlePhysicsEvidence(sequential, evidence({ wallContacts: [wall(10)] }), puzzle);
appendPuzzlePhysicsEvidence(sequential, evidence(), puzzle);
appendPuzzlePhysicsEvidence(sequential, evidence({ pieceContacts: [contact(11)] }), puzzle);
appendPuzzlePhysicsEvidence(sequential, evidence({ fallenPieces: [fall(12)] }), puzzle);
appendPuzzlePhysicsEvidence(sequential, evidence(), puzzle);
assert.equal(evaluatePuzzleAttempt(puzzle, sequential).medal, 3, "Empty idle steps must preserve earlier evidence.");

const simultaneous = fresh();
appendPuzzlePhysicsEvidence(simultaneous, evidence({ wallContacts: [wall(10)], pieceContacts: [contact(10)] }), puzzle);
appendPuzzlePhysicsEvidence(simultaneous, evidence({ fallenPieces: [fall(12)] }), puzzle);
assert.equal(evaluatePuzzleAttempt(puzzle, simultaneous).medal, 1, "Same-step contacts must not establish wall-before-target order.");
const wallPuzzle = getPuzzleDefinition("P11");
const wallTarget = wallPuzzle.required.requiredFallIds[0];
const wallShooter = wallPuzzle.pieces.find((piece) => piece.side === "white").id;
const betweenShots = fresh();
appendPuzzlePhysicsEvidence(betweenShots, evidence({
  shotPieceId: wallShooter,
  destroyedWalls: [{ step: 20, wallId: "wall-west-2" }],
}), wallPuzzle);
for (let step = 21; step < 80; step += 1) {
  appendPuzzlePhysicsEvidence(betweenShots, evidence({ shotPieceId: wallShooter }), wallPuzzle);
}
betweenShots.launches = 2;
appendPuzzlePhysicsEvidence(betweenShots, evidence({
  shotPieceId: wallShooter,
  fallenPieces: [{ ...fall(90), pieceId: wallTarget }],
}), wallPuzzle);
appendPuzzlePhysicsEvidence(betweenShots, evidence({ shotPieceId: wallShooter }), wallPuzzle);
assert.equal(evaluatePuzzleAttempt(wallPuzzle, betweenShots).medal, 3, "Wall destruction must survive idle frames between shots, without an extra ricochet condition.");
const korean = (id, medal = false) => {
  const definition = getPuzzleDefinition(id);
  return describePuzzleRule(definition, medal ? definition.medals.gold : definition.required, "ko-KR");
};
assert.equal(korean("P01"), "2번 안에 상대 폰을 밀어내세요.");
assert.equal(korean("P01", true), "한 번에 상대 폰을 밀어내세요. 내 폰은 판 위에 남겨 두세요.");
assert.match(korean("P02"), /보호 폰은 판 위에 남겨 두세요/);
assert.match(korean("P02", true), /보호 폰을 건드리거나 떨어뜨리지 마세요/);
assert.match(korean("P03", true), /내 룩을 벽에 먼저 튕겨 상대 폰을 밀어내세요/);
assert.equal(korean("P05"), "3번 안에 상대 폰을 구멍에 빠뜨리세요.");
assert.match(korean("P08", true), /60% 이하의 세기로 내 룩의 중앙을 치세요/);
assert.match(korean("P10", true), /목표 폰을 밀어내세요.*보호 폰을 건드리지 마세요.*중심에서 벗어난/);
assert.match(korean("P11"), /벽을 먼저 부수고 상대 폰을 밀어내세요/);
assert.match(korean("P12"), /상대 폰 3개를 밀어내세요.*내 킹은 판 위에 남겨 두세요/);
for (let index = 1; index <= 12; index += 1) {
  const id = `P${String(index).padStart(2, "0")}`;
  for (const gold of [false, true]) {
    const puzzle = getPuzzleDefinition(id);
    const max = (gold ? puzzle.medals.gold : puzzle.required).maxLaunches;
    assert.ok(korean(id, gold).startsWith(max === 1 ? "한 번에" : `${max}번 안에`), id);
    assert.doesNotMatch(korean(id, gold), /목표 기물|undefined/);
  }
}
console.log("puzzle-evidence-check: PASS");
await vite.close();
