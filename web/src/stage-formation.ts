import type { ChessSetMeta } from "./assets";
import { applyCardPick, cloneRunCardState, isProneStartCardActive, type UpgradeCard, type RunCardState } from "./cards";
import { formationPreviewText, formationText, playerLanguage } from "./crazygames-player-copy";
import { computeBoardHoleRectangles, getBoardHoleCells } from "./holes";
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
  const choice = document.createElement("span");
  const copy = formationText[playerLanguage(I18nManager.getLanguage())];
  choice.textContent = options.stageNumber === 4 ? soloRunText("formationChoice") : "";
  caption.append(title, cardName);
  if (options.stageNumber === 2 || choice.textContent) caption.append(choice);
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
  const holes = [...board.children];
  let shown: UpgradeCard | undefined;
  function preview(card: UpgradeCard) {
    if (shown === card) return;
    shown = card;
    const runCards = cloneRunCardState(options.runCards);
    applyCardPick(runCards, card.id, options.cardEffectScale);
    const stage = { ...options, runCards };
    const language = playerLanguage(I18nManager.getLanguage());
    cardName.textContent = formationPreviewText[language](I18nManager.t(`cards.${card.id}_name`));
    board.replaceChildren(...holes);
    runtime.cardChoices.querySelectorAll<HTMLElement>(".upgrade-card-wrap").forEach((wrap, index) => {
      const active = cards[index] === card;
      wrap.classList.toggle("cg-previewed", active);
      const button = wrap.querySelector(".upgrade-card");
      if (active) button?.setAttribute("aria-current", "true");
      else button?.removeAttribute("aria-current");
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
    board.setAttribute("aria-label", [hazard, ...descriptions].filter(Boolean).join(", "));
  }
  runtime.cardChoices.querySelectorAll<HTMLElement>(".upgrade-card-wrap").forEach((wrap, index) => {
    const card = cards[index];
    wrap.addEventListener("pointermove", event => {
      if (event.pointerType === "mouse" && (event.movementX || event.movementY)) preview(card);
    });
    wrap.addEventListener("focusin", () => preview(card));
    wrap.addEventListener("click", () => preview(card));
    wrap.addEventListener("pointerleave", () => {
      const focused = [...runtime.cardChoices.querySelectorAll<HTMLElement>(".upgrade-card-wrap")]
        .find(candidate => candidate.contains(document.activeElement));
      preview(cards[focused ? [...runtime.cardChoices.children].indexOf(focused) : 0]);
    });
  });
  preview(cards[0]);
  const panel = figure.closest<HTMLElement>(".match-result-panel");
  if (panel) panel.scrollTop = 0;
}
