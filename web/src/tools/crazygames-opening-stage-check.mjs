import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../..", import.meta.url));
const giantPawn = {
  sizeGrade: 0, weightGrade: 0, forceGrade: 0,
  giantPawn: true, proneStart: false, picksSoFar: 1,
};

for (const platform of ["web", "itch", "crazygames"]) {
  const portal = platform === "crazygames";
  const vite = await createServer({
    root, configFile: false, logLevel: "error", appType: "custom",
    server: { middlewareMode: true },
    define: { __CRAZYGAMES_BUILD__: JSON.stringify(portal), __ITCH_BUILD__: JSON.stringify(platform === "itch"), __POKI_BUILD__: "false" },
  });
  try {
    const { PIECE_INSTANCES } = await vite.ssrLoadModule("/src/layout.ts");
    const { computeStageBoardHalfExtent, getCrazyGamesOpeningStageInstances, selectStageSpawnInstances } =
      await vite.ssrLoadModule("/src/stage.ts");
    const physics = portal ? await vite.ssrLoadModule("/src/physics.ts") : null;
    const meta = portal ? JSON.parse(await readFile(new URL("../../public/assets/chess-set.meta.json", import.meta.url), "utf8")) : null;
    for (const [stageNumber, count, types] of [
      [1, 3, { Pawn: 3 }],
      [2, 4, { Pawn: 3, Rook: 1 }],
      [3, 4, { Pawn: 3, Knight: 1 }],
      [4, 6, { Pawn: 4, Rook: 1, Knight: 1 }],
    ]) {
      const options = { gameMode: "stage", stageNumber };
      const opening = getCrazyGamesOpeningStageInstances(stageNumber);
      assert.equal(opening.length, count * 2);
      if (stageNumber === 1) {
        assert.deepEqual(opening.map(piece => piece.id), [
          "white-pawn-c2", "white-pawn-d2", "white-pawn-f2",
          ...(portal ? ["black-pawn-c8", "black-pawn-d6", "black-pawn-d8"] : ["black-pawn-c7", "black-pawn-d7", "black-pawn-f7"]),
        ]);
      }
      const selected = selectStageSpawnInstances(PIECE_INSTANCES, options);
      assert.equal(selected.length, count * 2);
      assert.deepEqual(selected, opening);
      if (portal) {
        assert.equal(new Set(selected.map((piece) => piece.id)).size, selected.length);
        assert.equal(new Set(selected.map((piece) => `${piece.startingSquare.file}${piece.startingSquare.rank}`)).size, selected.length);
        for (const side of ["white", "black"]) {
          const pieces = selected.filter((piece) => piece.side === side);
          assert.equal(pieces.length, count);
          for (const [type, expected] of Object.entries(types)) {
            assert.equal(pieces.filter((piece) => piece.type === type).length, expected);
          }
        }
        assert.deepEqual(selectStageSpawnInstances(PIECE_INSTANCES, options), selected);
        if (stageNumber === 4) {
          assert.deepEqual(selected.map((piece) => `${piece.side}-${piece.type}-${piece.startingSquare.file}${piece.startingSquare.rank}`), [
            "white-Rook-a1", "white-Pawn-b2", "white-Pawn-c2", "white-Pawn-e2", "white-Pawn-f3", "white-Knight-f1",
            "black-Pawn-a6", "black-Pawn-b7", "black-Pawn-c7", "black-Rook-e8", "black-Pawn-f5", "black-Knight-f8",
          ]);
          assert.equal(computeStageBoardHalfExtent(meta.cellSize, "stage", 4), computeStageBoardHalfExtent(meta.cellSize, "stage", 1));
        }
        const withGiant = selectStageSpawnInstances(PIECE_INSTANCES, { ...options, runCards: giantPawn });
        assert.ok(withGiant.filter((piece) => piece.side === "white" && piece.type === "Pawn").length >= 2);
        if (stageNumber === 4) {
          assert.ok(withGiant.some((piece) => piece.id === "white-pawn-f3"), "Giant Pawn must retain the Knight's jump blocker");
          assert.ok(withGiant.some((piece) => piece.id === "white-rook-a1"));
          assert.ok(withGiant.some((piece) => piece.id === "white-knight-f1"));
        }
        assert.ok(withGiant.length < selected.length);
        assert.equal(withGiant.filter((piece) => piece.side === "black").length, count);
        for (const runCards of [undefined, giantPawn]) {
          const spawnOptions = { ...options, runCards };
          const runtime = await physics.createPhysicsRuntime(
            meta, PIECE_INSTANCES,
            computeStageBoardHalfExtent(meta.cellSize, "stage", stageNumber),
            spawnOptions,
          );
          assert.equal(runtime.pieces.size, selectStageSpawnInstances(PIECE_INSTANCES, spawnOptions).length);
        }
      }
      // An advanced puzzle can pass stage options with its own list.
      const custom = PIECE_INSTANCES.slice(0, 2);
      assert.deepEqual(selectStageSpawnInstances(custom, options), custom);
      for (const mode of ["weekly", "tutorial", "puzzle", "online", "hotseat"]) {
        assert.deepEqual(selectStageSpawnInstances(PIECE_INSTANCES, { gameMode: mode, stageNumber }), PIECE_INSTANCES);
      }
    }
    assert.equal(getCrazyGamesOpeningStageInstances(5), null);
    for (const [stageNumber, count] of [[5, 10], [6, 12], [7, 16]]) {
      const options = { gameMode: "stage", stageNumber };
      for (const runCards of [undefined, giantPawn]) {
        const pieces = selectStageSpawnInstances(PIECE_INSTANCES, { ...options, runCards });
        assert.equal(pieces.filter(p => p.side === "black").length, count);
        assert.equal(pieces.filter(p => p.side === "white").length, runCards ? 8 + (count - 8) / 2 : count);
      }
      assert.deepEqual(selectStageSpawnInstances(PIECE_INSTANCES, { gameMode: "weekly", stageNumber }), PIECE_INSTANCES);
    }
  } finally {
    await vite.close();
  }
}
console.log("Shared opening stage selection: PASS");
