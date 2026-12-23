import type { ChessSetMeta } from "./assets";
import { applyCardPick, cloneRunCardState, isProneStartCardActive, type UpgradeCard, type RunCardState } from "./cards";
import { formationPreviewText, formationText, playerLanguage } from "./crazygames-player-copy";
import { computeBoardHoleRectangles, getBoardHoleCells } from "./holes";
import { formationTacticsCue } from "./formation-tactics";
import { computePinballObstacleDefinitions, hasPinballObstacles } from "./obstacles";
import { computeBreakableWallSegments, computePocketKingBaseRadius, computePocketWallGeometry, computePocketWallSegments, hasBreakableWalls, hasPocketWalls } from "./walls";
import type { PieceType } from "./config";
import { I18nManager } from "./i18n";
import { PIECE_INSTANCES } from "./layout";
import type { MatchRuntime } from "./match";
import { soloRunText } from "./solo-run-copy";
import { TURN_TIME_LIMIT_SECONDS } from "./turn-hud";
import { computeStageBoardCellScale, computeStageBoardHalfExtent, computeStagePieceScale, computeStageSpawnPose, selectStageSpawnInstances, type StageSpawnOptions } from "./stage";

const symbols: Record<PieceType, string> = { Pawn: "♟", Knight: "♞", Rook: "♜", King: "♚", Queen: "♛", Bishop: "♝" };
const stageTwoShots = [
  { label: "nearPawnShot", from: "white-pawn-d3", to: "black-pawn-d5" },
  { label: "farRookShot", from: "white-rook-e1", to: "black-rook-e8" },
] as const;

export function showNextFormation(runtime: MatchRuntime, cards: readonly UpgradeCard[],
  options: StageSpawnOptions & { runCards: RunCardState }, meta: ChessSetMeta): void {
  const figure = document.createElement("figure");
  figure.className = "stage-formation";
  const board = document.createElement("div");
  board.className = "formation-board";
  board.setAttribute("role", "img");
  const caption = document.createElement("figcaption");
  const title = document.createElement("strong");
  title.textContent = soloRunText("nextFormation", { stage: options.stageNumber });
  const cardName = document.createElement("span");
  cardName.id = "formation-preview-name";
  const choice = document.createElement("span");
  const tactic = document.createElement("span");
  tactic.className = "formation-hint";
  const copy = formationText[playerLanguage(I18nManager.getLanguage())];
  choice.textContent = options.stageNumber === 4 ? soloRunText("formationChoice") : "";
  caption.append(title, cardName);
  if (options.stageNumber === 2 || choice.textContent) caption.append(choice);
  caption.append(tactic);
  const squares: string[] = [];
  for (const hole of getBoardHoleCells(options.gameMode, options.stageNumber)) {
    for (let rank = hole.firstRank; rank <= hole.lastRank; rank++) {
      for (let file = hole.firstFileIndex; file <= hole.lastFileIndex; file++) {
        squares.push(String.fromCharCode(97 + file) + rank);
      }
    }
  }
  const hazard = squares.length ? `${copy.hole} (${squares.join("·")})` : "";
  if (options.stageNumber === 5) {
    const rules = document.createElement("span");
    rules.className = "formation-rules";
    rules.textContent = [hazard, copy.timer(TURN_TIME_LIMIT_SECONDS)].filter(Boolean).join(" · ");
    caption.append(rules);
  }
  figure.append(board, caption);
  runtime.resultDetails.prepend(figure);

  const extent = computeStageBoardHalfExtent(meta.cellSize, options.gameMode, options.stageNumber);
  const cell = meta.cellSize * computeStageBoardCellScale(options.gameMode, options.stageNumber);
  const gridPercent = 400 * cell / extent;
  board.style.setProperty("--grid", `${gridPercent}%`);
  for (const hole of computeBoardHoleRectangles(meta.cellSize, options.gameMode, options.stageNumber)) {
    const marker = document.createElement("span");
    marker.className = "formation-hole";
    marker.style.left = `${50 - 50 * hole.maxX / extent}%`;
    marker.style.top = `${50 - 50 * hole.maxZ / extent}%`;
    marker.style.width = `${50 * (hole.maxX - hole.minX) / extent}%`;
    marker.style.height = `${50 * (hole.maxZ - hole.minZ) / extent}%`;
    board.append(marker);
  }
  const addRectangle = (className: string, x: number, z: number, halfX: number, halfZ: number) => {
    const marker = document.createElement("span");
    marker.className = className;
    marker.style.left = `${50 - 50 * (x + halfX) / extent}%`;
    marker.style.top = `${50 - 50 * (z + halfZ) / extent}%`;
    marker.style.width = `${50 * halfX * 2 / extent}%`;
    marker.style.height = `${50 * halfZ * 2 / extent}%`;
    board.append(marker);
  };
  if (hasBreakableWalls(options.gameMode, options.stageNumber)) {
    for (const wall of computeBreakableWallSegments(extent, 0, meta.cellSize)) {
      addRectangle("formation-wall-breakable", wall.center.x, wall.center.z, wall.halfExtents.x, wall.halfExtents.z);
    }
  } else if (hasPocketWalls(options.gameMode, options.stageNumber)) {
    const radius = computePocketKingBaseRadius(meta.pieces.King.colliderPoints, meta.pieces.King.bounds.y);
    for (const wall of computePocketWallSegments(extent, 0, radius)) {
      addRectangle("formation-wall-pocket", wall.center.x, wall.center.z, wall.halfExtents.x, wall.halfExtents.z);
    }
    const inset = computePocketWallGeometry(extent, radius).sideSetback / 2;
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const exit = document.createElement("span");
      exit.className = "formation-pocket-exit";
      exit.style.left = `${50 - 50 * x * (extent - inset) / extent}%`;
      exit.style.top = `${50 - 50 * z * (extent - inset) / extent}%`;
      board.append(exit);
    }
  }
  if (hasPinballObstacles(options.gameMode, options.stageNumber)) {
    for (const pin of computePinballObstacleDefinitions(meta.cellSize, 0)) {
      addRectangle("formation-pin", pin.center.x, pin.center.z, pin.radius, pin.radius);
    }
  }
  const terrain = [...board.children];
  let shown: UpgradeCard | undefined;
  function preview(card: UpgradeCard) {
    if (shown === card) return;
    shown = card;
    const runCards = cloneRunCardState(options.runCards);
    applyCardPick(runCards, card.id, options.cardEffectScale);
    const stage = { ...options, runCards };
    const language = playerLanguage(I18nManager.getLanguage());
    cardName.textContent = formationPreviewText[language](I18nManager.t(`cards.${card.id}_name`));
    tactic.textContent = formationTacticsCue(language, stage, card.id);
    board.replaceChildren(...terrain);
    runtime.cardChoices.querySelectorAll<HTMLElement>(".upgrade-card-wrap").forEach((wrap, index) => {
      const active = cards[index] === card;
      const button = wrap.querySelector(".upgrade-card");
      if (active) button?.setAttribute("aria-describedby", cardName.id);
      else button?.removeAttribute("aria-describedby");
    });
    const descriptions: string[] = [];
    const prone = isProneStartCardActive(options.gameMode, runCards, options.cardTuning);
    for (const piece of selectStageSpawnInstances(PIECE_INSTANCES, stage)) {
      const { x, z } = computeStageSpawnPose(piece, meta, stage).translation;
      const marker = document.createElement("span");
      marker.className = `formation-piece ${piece.side}${prone && piece.side === "white" ? " prone" : ""}`;
      if (stage.stageNumber === 2) marker.dataset.piece = piece.id;
      marker.textContent = symbols[piece.type] + "\uFE0E";
      marker.style.setProperty("--piece-size", String(computeStagePieceScale(piece, meta, stage)));
      marker.style.left = `${50 - 50 * x / extent}%`;
      marker.style.top = `${50 - 50 * z / extent}%`;
      const file = Math.max(0, Math.min(7, Math.round(3.5 - x / cell)));
      const rank = Math.max(1, Math.min(8, Math.round(4.5 + z / cell)));
      const square = String.fromCharCode(97 + file) + rank;
      marker.title = `${I18nManager.t("ingame.turn_" + piece.side)} · ${I18nManager.t("lobby.piece_" + piece.type.toLowerCase())} · ${square}${prone && piece.side === "white" ? ` · ${copy.prone}` : ""}`;
      descriptions.push(marker.title);
      board.append(marker);
    }
    if (stage.stageNumber === 2) {
      choice.replaceChildren();
      for (const shot of stageTwoShots) {
        const from = board.querySelector<HTMLElement>(`[data-piece="${shot.from}"]`);
        const to = board.querySelector<HTMLElement>(`[data-piece="${shot.to}"]`);
        if (!from || !to) continue;
        const lane = document.createElement("span");
        lane.className = "formation-shot-line";
        lane.dataset.shot = shot.label;
        lane.style.left = from.style.left;
        lane.style.top = to.style.top;
        lane.style.bottom = `calc(100% - ${from.style.top})`;
        board.append(lane);
        const label = document.createElement("span");
        label.className = "formation-shot-label";
        label.dataset.shot = shot.label;
        label.textContent = soloRunText(shot.label);
        choice.append(label);
      }
    }
    board.setAttribute("aria-label", [hazard, tactic.textContent, ...descriptions].filter(Boolean).join(", "));
  }
  runtime.cardChoices.querySelectorAll<HTMLElement>(".upgrade-card-wrap").forEach((wrap, index) => {
    const card = cards[index];
    // 화면이 바뀔 때 정지한 마우스가 키보드의 첫 선택을 덮어쓰지 않도록 한다.
    wrap.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || !(event.movementX || event.movementY)) return;
      wrap.classList.add("cg-hover");
      preview(card);
    });
    wrap.addEventListener("focusin", () => preview(card));
    wrap.addEventListener("click", () => preview(card));
    wrap.addEventListener("pointerleave", () => {
      wrap.classList.remove("cg-hover");
      const focused = [...runtime.cardChoices.querySelectorAll<HTMLElement>(".upgrade-card-wrap")]
        .find(candidate => candidate.contains(document.activeElement));
      const focusedIndex = focused ? [...runtime.cardChoices.querySelectorAll<HTMLElement>(".upgrade-card-wrap")].indexOf(focused) : -1;
      preview(cards[focusedIndex >= 0 ? focusedIndex : 0]);
    });
  });
  preview(cards[0]);
  const panel = figure.closest<HTMLElement>(".match-result-panel");
  if (panel) panel.scrollTop = 0;
}
