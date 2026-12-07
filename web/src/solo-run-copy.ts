import { I18nManager, type LanguageCode } from "./i18n";
import type { CardId, RunCardState } from "./cards";

export type SoloRunTextKey =
  | "loss" | "draw" | "retained" | "retry" | "menu" | "pendingPoints"
  | "shotSummary" | "remainingSummary" | "aiShot" | "playerShot" | "yourLastShot" | "preparing"
  | "prepareFailed" | "prepareRetry" | "choiceCommitted" | "saveFailed"
  | "sessionOnly" | "sessionFallback" | "resume" | "resumeCard" | "settlementPending"
  | "settlementRetry" | "endRun" | "endTitle" | "endDescription"
  | "continueRun" | "confirmEnd" | "newRun" | "conflict"
  | "tabOccupied" | "lockUnavailable" | "invalidSave" | "migrated" | "alreadyEnded"
  | "settled" | "ownedUpgrade" | "shooterOut" | "speedAtFull" | "appliedMass" | "appliedSize"
  | "selectUpgrade" | "selectOwnUpgrade" | "sameValue" | "nextFormation" | "formationChoice" | "previousPower"
  | "matchMenu" | "returnWarning" | "runInProgress" | "stageFromBeginning"
  | "stageCleared" | "chooseNextUpgrade" | "lockedStageHint" | "reviewResult"
  | "nearPawnShot" | "farRookShot";

const COPY: Record<LanguageCode, Record<SoloRunTextKey, string>> = {
  ko: {
    nearPawnShot: "폰으로 가까운 폰을 밀까?", farRookShot: "룩으로 먼 룩을 노릴까?",
    reviewResult: "결과 확인",
    matchMenu: "대국 메뉴", returnWarning: "메뉴로 가면 현재 판은 초기화됩니다. 돌아오면 {stage}단계를 처음부터 시작합니다.", runInProgress: "진행 중인 대국", stageFromBeginning: "{stage}단계 처음부터", stageCleared: "{stage}단계 클리어", chooseNextUpgrade: "다음 단계 강화 선택", lockedStageHint: "{stage}단계를 클리어하면 다음 단계가 열립니다.",
    formationChoice: "왼쪽 룩으로 바로 노릴까, 오른쪽 나이트로 폰을 넘을까?",
    nextFormation: "{stage}단계 시작 배치", previousPower: "직전 {power}",
    shooterOut: "이 수에서 내가 쏜 말이 장외로 나갔습니다.", speedAtFull: "100% 발사 속도 {value}", appliedMass: "질량 {value}", appliedSize: "크기 ×{value}",
    selectOwnUpgrade: "다음 단계에 내 말 전체에 적용할 강화를 고르세요.",
    selectUpgrade: "다음 단계에 적용할 강화를 하나 고르세요.", sameValue: "현재 수치가 그대로 유지됩니다.",
    loss: "{stage}단계 패배", draw: "{stage}단계 무승부",
    retained: "{stage}단계와 현재 강화를 유지합니다.", retry: "{stage}단계 다시 도전", menu: "메뉴로",
    pendingPoints: "정산 대기 중인 포인트: {points} P", shotSummary: "이번 샷 장외 · 내 말 {own} / 상대 말 {enemy}", remainingSummary: "남은 말 · 나 {own} / 상대 {enemy}", aiShot: "직전 발사: 상대", playerShot: "직전 발사: 나", yourLastShot: "내 마지막 샷",
    preparing: "다음 단계 준비 중…", prepareFailed: "다음 단계를 준비하지 못했습니다.", prepareRetry: "다시 준비", choiceCommitted: "강화 선택이 확정되었습니다.", saveFailed: "진행 상태를 저장하지 못했습니다.", sessionFallback: "브라우저 잠금을 사용할 수 없습니다. 이 탭에서 계속 플레이할 수 있지만 진행 상황과 포인트는 저장되지 않습니다. 저장하려면 지원 브라우저에서 다시 여세요.", sessionOnly: "이 창에서는 계속할 수 있지만, 닫으면 진행을 이어갈 수 없습니다.",
    resume: "{stage}단계 이어하기", resumeCard: "이어하기 · 강화 선택", settlementPending: "포인트 정산 대기 중", settlementRetry: "정산 다시 시도", ownedUpgrade: "보유 강화: {card}",
    endRun: "도전 종료", endTitle: "도전을 종료할까요?", endDescription: "도전을 종료하면 클리어한 단계까지 {points} P를 정산합니다. 이번 도전의 강화는 새 도전에 이어지지 않습니다.", continueRun: "계속하기", confirmEnd: "종료하고 정산", newRun: "새 도전 시작",
    conflict: "다른 세션에서 진행 상태가 바뀌었습니다.", tabOccupied: "다른 탭에서 진행 중입니다. 그 탭을 닫고 여기에서 다시 시도하세요.", lockUnavailable: "진행 상태를 잠글 수 없습니다. 잠시 후 다시 시도하세요.", invalidSave: "저장된 도전을 읽을 수 없습니다.", migrated: "이전 도전 기록을 현재 형식으로 옮겼습니다.", alreadyEnded: "이 도전은 이미 종료되었습니다.", settled: "획득 연구 포인트: {points} P",
  },
  en: {
    nearPawnShot: "Push the nearby pawn with your pawn?", farRookShot: "Aim at the far rook with your rook?",
    reviewResult: "Review result",
    matchMenu: "Match menu", returnWarning: "Returning to the menu resets this board. Stage {stage} starts from the beginning when you return.", runInProgress: "Run in progress", stageFromBeginning: "Start Stage {stage} from the beginning", stageCleared: "Stage {stage} cleared", chooseNextUpgrade: "Choose next-stage upgrade", lockedStageHint: "Clear Stage {stage} to unlock the next stage.",
    formationChoice: "Line up the left rook, or jump a pawn with the right knight?",
    nextFormation: "Stage {stage} opening", previousPower: "Previous {power}",
    shooterOut: "Your shooting piece went off the board on this shot.", speedAtFull: "Speed at 100% power {value}", appliedMass: "Mass {value}", appliedSize: "Scale ×{value}",
    selectOwnUpgrade: "Choose an upgrade for all your pieces in the next stage.",
    selectUpgrade: "Choose one upgrade for the next stage.", sameValue: "The current value stays the same.",
    loss: "Stage {stage} lost", draw: "Stage {stage} draw", retained: "Stage {stage} and your upgrades are retained.", retry: "Retry Stage {stage}", menu: "Menu",
    pendingPoints: "Points awaiting settlement: {points} P", shotSummary: "Off the board this shot · Yours {own} / Opponent {enemy}", remainingSummary: "Pieces left · You {own} / Opponent {enemy}", aiShot: "Last shot: opponent", playerShot: "Last shot: you", yourLastShot: "Your last shot",
    preparing: "Preparing the next stage…", prepareFailed: "Could not prepare the next stage.", prepareRetry: "Try preparing again", choiceCommitted: "Upgrade choice confirmed.", saveFailed: "Could not save your progress.", sessionFallback: "Browser locking is unavailable. You can play in this tab, but progress and points will not be saved. Reopen in a supported browser to save.", sessionOnly: "You can keep playing in this window, but closing it will lose unsaved progress.",
    resume: "Resume Stage {stage}", resumeCard: "Resume · Choose an upgrade", settlementPending: "Point settlement pending", settlementRetry: "Retry settlement", ownedUpgrade: "Your upgrade: {card}",
    endRun: "End run", endTitle: "End this run?", endDescription: "Settle {points} P from cleared stages. This run’s upgrades will not carry into a new run.", continueRun: "Keep playing", confirmEnd: "End and settle", newRun: "Start a new run",
    conflict: "Progress changed in another session.", tabOccupied: "A run is open in another tab. Close that tab, then retry here.", lockUnavailable: "Could not lock your progress. Try again shortly.", invalidSave: "Could not read the saved run.", migrated: "Your previous run was moved to the current format.", alreadyEnded: "This run has already ended.", settled: "Research points earned: {points} P",
  },
  ja: {
    nearPawnShot: "自分のポーンで近くのポーンを押す？", farRookShot: "自分のルークで遠くのルークを狙う？",
    reviewResult: "結果を確認",
    matchMenu: "対局メニュー", returnWarning: "メニューに戻ると現在の盤面は初期化されます。戻ったらステージ{stage}を最初から始めます。", runInProgress: "挑戦中", stageFromBeginning: "ステージ{stage}を最初から", stageCleared: "ステージ{stage}クリア", chooseNextUpgrade: "次のステージの強化を選択", lockedStageHint: "ステージ{stage}をクリアすると次のステージが開放されます。",
    formationChoice: "左のルークで直線を狙う？ 右のナイトでポーンを越える？",
    nextFormation: "ステージ{stage}の初期配置", previousPower: "前回 {power}",
    shooterOut: "この一手で、弾いた自分の駒が盤外に出ました。", speedAtFull: "威力100%の初速 {value}", appliedMass: "質量 {value}", appliedSize: "大きさ ×{value}",
    selectOwnUpgrade: "次のステージで自分の駒すべてに適用する強化を選んでください。",
    selectUpgrade: "次のステージで使う強化を1つ選んでください。", sameValue: "現在の数値は変わりません。",
    loss: "ステージ{stage}で敗北", draw: "ステージ{stage}は引き分け", retained: "ステージ{stage}と現在の強化を維持します。", retry: "ステージ{stage}を再挑戦", menu: "メニューへ",
    pendingPoints: "精算待ちのポイント: {points} P", shotSummary: "今回の盤外 · 自分 {own} / 相手 {enemy}", remainingSummary: "残りの駒 · 自分 {own} / 相手 {enemy}", aiShot: "直前の発射：相手", playerShot: "直前の発射：自分", yourLastShot: "自分の最後の一打",
    preparing: "次のステージを準備中…", prepareFailed: "次のステージを準備できませんでした。", prepareRetry: "準備を再試行", choiceCommitted: "強化の選択を確定しました。", saveFailed: "進行状況を保存できませんでした。", sessionFallback: "ブラウザーのロックを利用できません。このタブでプレイできますが、進行状況とポイントは保存されません。保存するには対応ブラウザーで開き直してください。", sessionOnly: "このウィンドウでは続けられますが、閉じると未保存の進行は失われます。",
    resume: "ステージ{stage}から再開", resumeCard: "再開 · 強化を選択", settlementPending: "ポイントの精算待ち", settlementRetry: "精算を再試行", ownedUpgrade: "所持強化: {card}",
    endRun: "ランを終了", endTitle: "ランを終了しますか？", endDescription: "クリア済みステージの{points} Pを精算します。今回の強化は新しい挑戦に引き継がれません。", continueRun: "プレイを続ける", confirmEnd: "終了して精算", newRun: "新しいランを開始",
    conflict: "別のセッションで進行状況が変更されました。", tabOccupied: "別のタブでプレイ中です。そのタブを閉じてから、こちらで再試行してください。", lockUnavailable: "進行状況をロックできません。少し待ってから再試行してください。", invalidSave: "保存されたランを読み込めません。", migrated: "以前のランを現在の形式に移行しました。", alreadyEnded: "このランはすでに終了しています。", settled: "獲得研究ポイント: {points} P",
  },
  "zh-CN": {
    nearPawnShot: "用自己的兵推近处的兵？", farRookShot: "用自己的车瞄准远处的车？",
    reviewResult: "查看结果",
    matchMenu: "对局菜单", returnWarning: "返回菜单会重置当前棋盘。回来后将从头开始第{stage}关。", runInProgress: "挑战进行中", stageFromBeginning: "从头开始第{stage}关", stageCleared: "第{stage}关已通关", chooseNextUpgrade: "选择下一关强化", lockedStageHint: "通关第{stage}关即可解锁下一关。",
    formationChoice: "用左边的车直击，还是用右边的马跃过兵？",
    nextFormation: "第{stage}关开局布局", previousPower: "上次 {power}",
    shooterOut: "你弹出的棋子在这一步掉出了棋盘。", speedAtFull: "100%力度下的初速度 {value}", appliedMass: "质量 {value}", appliedSize: "大小 ×{value}",
    selectOwnUpgrade: "选择下一关对己方所有棋子生效的强化。",
    selectUpgrade: "选择一项在下一关生效的强化。", sameValue: "当前数值保持不变。",
    loss: "第{stage}关失败", draw: "第{stage}关平局", retained: "保留第{stage}关和当前强化。", retry: "重试第{stage}关", menu: "返回菜单",
    pendingPoints: "待结算积分：{points} P", shotSummary: "本次击出棋盘 · 己方 {own} / 对方 {enemy}", remainingSummary: "剩余棋子 · 你 {own} / 对手 {enemy}", aiShot: "上次出手：对手", playerShot: "上次出手：你", yourLastShot: "你的上一次击打",
    preparing: "正在准备下一关…", prepareFailed: "无法准备下一关。", prepareRetry: "重新准备", choiceCommitted: "强化选择已确认。", saveFailed: "无法保存进度。", sessionFallback: "浏览器锁不可用。您可以在此标签页游玩，但进度和积分不会保存。若要保存，请使用支持的浏览器重新打开。", sessionOnly: "可以在当前窗口继续，但关闭后将丢失未保存的进度。",
    resume: "继续第{stage}关", resumeCard: "继续 · 选择强化", settlementPending: "积分待结算", settlementRetry: "重试结算", ownedUpgrade: "已有强化：{card}",
    endRun: "结束挑战", endTitle: "要结束本次挑战吗？", endDescription: "结算已通关获得的 {points} P。本次挑战的强化不会带入新挑战。", continueRun: "继续游玩", confirmEnd: "结束并结算", newRun: "开始新挑战",
    conflict: "进度已在另一会话中更改。", tabOccupied: "另一个标签页正在进行游戏。请关闭该标签页，然后在此重试。", lockUnavailable: "无法锁定进度。请稍后重试。", invalidSave: "无法读取已保存的挑战。", migrated: "上次挑战已迁移到当前格式。", alreadyEnded: "本次挑战已经结束。", settled: "获得研究积分：{points} P",
  },
  de: {
    nearPawnShot: "Den nahen Bauern mit deinem Bauern schieben?", farRookShot: "Mit deinem Turm auf den fernen Turm zielen?",
    reviewResult: "Ergebnis ansehen",
    matchMenu: "Partiemenü", returnWarning: "Beim Zurückkehren zum Menü wird das Brett zurückgesetzt. Etappe {stage} beginnt danach von vorn.", runInProgress: "Lauf läuft", stageFromBeginning: "Etappe {stage} von vorn beginnen", stageCleared: "Etappe {stage} geschafft", chooseNextUpgrade: "Verbesserung für die nächste Etappe wählen", lockedStageHint: "Schließe Etappe {stage} ab, um die nächste freizuschalten.",
    formationChoice: "Links mit dem Turm zielen oder rechts mit dem Springer über den Bauern springen?",
    nextFormation: "Startaufstellung für Etappe {stage}", previousPower: "Zuletzt {power}",
    shooterOut: "Die von dir geschnippte Figur fiel bei diesem Zug vom Brett.", speedAtFull: "Starttempo bei 100 % Stärke {value}", appliedMass: "Masse {value}", appliedSize: "Größe ×{value}",
    selectOwnUpgrade: "Wähle eine Verbesserung für alle deine Figuren in der nächsten Etappe.",
    selectUpgrade: "Wähle eine Verbesserung für die nächste Etappe.", sameValue: "Der aktuelle Wert bleibt gleich.",
    loss: "Stufe {stage} verloren", draw: "Stufe {stage} unentschieden", retained: "Stufe {stage} und deine Verbesserungen bleiben erhalten.", retry: "Stufe {stage} wiederholen", menu: "Menü",
    pendingPoints: "Punkte warten auf Abrechnung: {points} P", shotSummary: "In diesem Schuss vom Brett · Eigene {own} / Gegner {enemy}", remainingSummary: "Übrige Figuren · Du {own} / Gegner {enemy}", aiShot: "Letzter Schuss: Gegner", playerShot: "Letzter Schuss: du", yourLastShot: "Dein letzter Schuss",
    preparing: "Nächste Stufe wird vorbereitet…", prepareFailed: "Die nächste Stufe konnte nicht vorbereitet werden.", prepareRetry: "Erneut vorbereiten", choiceCommitted: "Verbesserung bestätigt.", saveFailed: "Fortschritt konnte nicht gespeichert werden.", sessionFallback: "Die Browsersperre ist nicht verfügbar. Du kannst in diesem Tab spielen, aber Fortschritt und Punkte werden nicht gespeichert. Öffne das Spiel zum Speichern in einem unterstützten Browser.", sessionOnly: "Du kannst in diesem Fenster weiterspielen. Beim Schließen geht ungespeicherter Fortschritt verloren.",
    resume: "Stufe {stage} fortsetzen", resumeCard: "Fortsetzen · Verbesserung wählen", settlementPending: "Punkteabrechnung ausstehend", settlementRetry: "Abrechnung erneut versuchen", ownedUpgrade: "Deine Verbesserung: {card}",
    endRun: "Durchlauf beenden", endTitle: "Diesen Durchlauf beenden?", endDescription: "{points} P für abgeschlossene Stufen abrechnen. Die Verbesserungen dieses Durchlaufs werden nicht übernommen.", continueRun: "Weiterspielen", confirmEnd: "Beenden und abrechnen", newRun: "Neuen Durchlauf starten",
    conflict: "Der Fortschritt wurde in einer anderen Sitzung geändert.", tabOccupied: "Ein Durchlauf ist in einem anderen Tab geöffnet. Schließe den Tab und versuche es hier erneut.", lockUnavailable: "Fortschritt konnte nicht gesperrt werden. Bitte versuche es später erneut.", invalidSave: "Gespeicherter Durchlauf konnte nicht gelesen werden.", migrated: "Dein vorheriger Durchlauf wurde ins aktuelle Format übertragen.", alreadyEnded: "Dieser Durchlauf ist bereits beendet.", settled: "Erhaltene Forschungspunkte: {points} P",
  },
  fr: {
    nearPawnShot: "Pousser le pion proche avec ton pion ?", farRookShot: "Viser la tour lointaine avec ta tour ?",
    reviewResult: "Voir le résultat",
    matchMenu: "Menu de partie", returnWarning: "Retourner au menu réinitialise le plateau. À votre retour, l’étape {stage} recommencera depuis le début.", runInProgress: "Partie en cours", stageFromBeginning: "Recommencer l’étape {stage}", stageCleared: "Étape {stage} terminée", chooseNextUpgrade: "Choisir une amélioration pour la prochaine étape", lockedStageHint: "Terminez l’étape {stage} pour débloquer la suivante.",
    formationChoice: "Viser avec la tour à gauche ou sauter le pion avec le cavalier à droite ?",
    nextFormation: "Position de départ de l’étape {stage}", previousPower: "Tir précédent {power}",
    shooterOut: "La pièce que tu as lancée est sortie du plateau pendant ce tir.", speedAtFull: "Vitesse initiale à pleine puissance {value}", appliedMass: "Masse {value}", appliedSize: "Taille ×{value}",
    selectOwnUpgrade: "Choisis une amélioration pour toutes tes pièces à la prochaine étape.",
    selectUpgrade: "Choisis une amélioration pour la prochaine étape.", sameValue: "La valeur actuelle reste identique.",
    loss: "Étape {stage} perdue", draw: "Étape {stage} : égalité", retained: "L’étape {stage} et vos améliorations sont conservées.", retry: "Rejouer l’étape {stage}", menu: "Menu",
    pendingPoints: "Points en attente de règlement : {points} P", shotSummary: "Sorties du plateau sur ce tir · Vous {own} / Adversaire {enemy}", remainingSummary: "Pièces restantes · Vous {own} / Adversaire {enemy}", aiShot: "Dernier tir : adversaire", playerShot: "Dernier tir : vous", yourLastShot: "Votre dernier tir",
    preparing: "Préparation de l’étape suivante…", prepareFailed: "Impossible de préparer l’étape suivante.", prepareRetry: "Réessayer la préparation", choiceCommitted: "Amélioration confirmée.", saveFailed: "Impossible d’enregistrer votre progression.", sessionFallback: "Le verrouillage du navigateur est indisponible. Vous pouvez jouer dans cet onglet, mais la progression et les points ne seront pas enregistrés. Ouvrez le jeu dans un navigateur compatible pour les conserver.", sessionOnly: "Vous pouvez continuer dans cette fenêtre, mais la fermer fera perdre la progression non enregistrée.",
    resume: "Reprendre l’étape {stage}", resumeCard: "Reprendre · Choisir une amélioration", settlementPending: "Règlement des points en attente", settlementRetry: "Réessayer le règlement", ownedUpgrade: "Votre amélioration : {card}",
    endRun: "Terminer la partie", endTitle: "Terminer cette partie ?", endDescription: "Régler {points} P pour les étapes terminées. Les améliorations actuelles ne seront pas conservées dans une nouvelle partie.", continueRun: "Continuer", confirmEnd: "Terminer et régler", newRun: "Commencer une nouvelle partie",
    conflict: "La progression a changé dans une autre session.", tabOccupied: "Une partie est ouverte dans un autre onglet. Fermez cet onglet, puis réessayez ici.", lockUnavailable: "Impossible de verrouiller la progression. Réessayez plus tard.", invalidSave: "Impossible de lire la partie enregistrée.", migrated: "Votre ancienne partie a été convertie au format actuel.", alreadyEnded: "Cette partie est déjà terminée.", settled: "Points de recherche gagnés : {points} P",
  },
  es: {
    nearPawnShot: "¿Empujar el peón cercano con tu peón?", farRookShot: "¿Apuntar a la torre lejana con tu torre?",
    reviewResult: "Ver resultado",
    matchMenu: "Menú de partida", returnWarning: "Volver al menú reinicia el tablero. Al regresar, la etapa {stage} comenzará desde el principio.", runInProgress: "Partida en curso", stageFromBeginning: "Empezar la etapa {stage} desde el principio", stageCleared: "Etapa {stage} superada", chooseNextUpgrade: "Elegir mejora para la siguiente etapa", lockedStageHint: "Supera la etapa {stage} para desbloquear la siguiente.",
    formationChoice: "¿Apuntas con la torre izquierda o saltas el peón con el caballo derecho?",
    nextFormation: "Posición inicial de la fase {stage}", previousPower: "Tiro anterior {power}",
    shooterOut: "La pieza que lanzaste salió del tablero en ese tiro.", speedAtFull: "Velocidad inicial al 100 % {value}", appliedMass: "Masa {value}", appliedSize: "Tamaño ×{value}",
    selectOwnUpgrade: "Elige una mejora para todas tus piezas en la siguiente etapa.",
    selectUpgrade: "Elige una mejora para la siguiente fase.", sameValue: "El valor actual sigue igual.",
    loss: "Etapa {stage} perdida", draw: "Etapa {stage} empatada", retained: "Se conservan la etapa {stage} y tus mejoras.", retry: "Reintentar etapa {stage}", menu: "Menú",
    pendingPoints: "Puntos pendientes de liquidación: {points} P", shotSummary: "Fuera del tablero en este tiro · Tuyas {own} / Rival {enemy}", remainingSummary: "Piezas restantes · Tú {own} / Rival {enemy}", aiShot: "Último tiro: rival", playerShot: "Último tiro: tú", yourLastShot: "Tu último tiro",
    preparing: "Preparando la siguiente etapa…", prepareFailed: "No se pudo preparar la siguiente etapa.", prepareRetry: "Reintentar preparación", choiceCommitted: "Mejora confirmada.", saveFailed: "No se pudo guardar tu progreso.", sessionFallback: "El bloqueo del navegador no está disponible. Puedes jugar en esta pestaña, pero el progreso y los puntos no se guardarán. Abre el juego en un navegador compatible para guardarlos.", sessionOnly: "Puedes seguir en esta ventana, pero al cerrarla perderás el progreso no guardado.",
    resume: "Continuar etapa {stage}", resumeCard: "Continuar · Elegir mejora", settlementPending: "Liquidación de puntos pendiente", settlementRetry: "Reintentar liquidación", ownedUpgrade: "Tu mejora: {card}",
    endRun: "Terminar partida", endTitle: "¿Terminar esta partida?", endDescription: "Liquidar {points} P de etapas completadas. Las mejoras actuales no pasarán a una nueva partida.", continueRun: "Seguir jugando", confirmEnd: "Terminar y liquidar", newRun: "Empezar una partida nueva",
    conflict: "El progreso cambió en otra sesión.", tabOccupied: "Hay una partida abierta en otra pestaña. Ciérrala y vuelve a intentarlo aquí.", lockUnavailable: "No se pudo bloquear el progreso. Inténtalo de nuevo en breve.", invalidSave: "No se pudo leer la partida guardada.", migrated: "Tu partida anterior se convirtió al formato actual.", alreadyEnded: "Esta partida ya terminó.", settled: "Puntos de investigación obtenidos: {points} P",
  },
  ru: {
    nearPawnShot: "Толкнуть ближнюю пешку своей пешкой?", farRookShot: "Прицелиться своей ладьёй в дальнюю ладью?",
    reviewResult: "Посмотреть результат",
    matchMenu: "Меню партии", returnWarning: "При возврате в меню доска сбросится. После возвращения этап {stage} начнётся сначала.", runInProgress: "Прохождение идёт", stageFromBeginning: "Начать этап {stage} сначала", stageCleared: "Этап {stage} пройден", chooseNextUpgrade: "Выбрать улучшение для следующего этапа", lockedStageHint: "Пройдите этап {stage}, чтобы открыть следующий.",
    formationChoice: "Прямой удар ладьёй слева или прыжок конём через пешку справа?",
    nextFormation: "Расстановка на этапе {stage}", previousPower: "Прошлый удар {power}",
    shooterOut: "В этом ходе запущенная вами фигура вылетела с доски.", speedAtFull: "Начальная скорость при 100% силы {value}", appliedMass: "Масса {value}", appliedSize: "Размер ×{value}",
    selectOwnUpgrade: "Выберите улучшение для всех своих фигур на следующем этапе.",
    selectUpgrade: "Выберите одно улучшение для следующего этапа.", sameValue: "Текущее значение не изменится.",
    loss: "Этап {stage} проигран", draw: "Ничья на этапе {stage}", retained: "Этап {stage} и ваши улучшения сохранены.", retry: "Повторить этап {stage}", menu: "Меню",
    pendingPoints: "Очки ожидают начисления: {points} P", shotSummary: "Вылетели за этот удар · Ваши {own} / Соперник {enemy}", remainingSummary: "Осталось фигур · Вы {own} / Соперник {enemy}", aiShot: "Последний удар: соперник", playerShot: "Последний удар: вы", yourLastShot: "Ваш последний удар",
    preparing: "Подготовка следующего этапа…", prepareFailed: "Не удалось подготовить следующий этап.", prepareRetry: "Повторить подготовку", choiceCommitted: "Улучшение выбрано.", saveFailed: "Не удалось сохранить прогресс.", sessionFallback: "Блокировка браузера недоступна. Можно играть в этой вкладке, но прогресс и очки не сохранятся. Для сохранения откройте игру в поддерживаемом браузере.", sessionOnly: "Можно продолжить в этом окне, но при закрытии несохранённый прогресс будет потерян.",
    resume: "Продолжить этап {stage}", resumeCard: "Продолжить · Выбрать улучшение", settlementPending: "Начисление очков ожидается", settlementRetry: "Повторить начисление", ownedUpgrade: "Ваше улучшение: {card}",
    endRun: "Завершить прохождение", endTitle: "Завершить это прохождение?", endDescription: "Начислить {points} P за пройденные этапы. Улучшения не переносятся в новое прохождение.", continueRun: "Продолжить игру", confirmEnd: "Завершить и начислить", newRun: "Начать новое прохождение",
    conflict: "Прогресс изменился в другой сессии.", tabOccupied: "Игра открыта в другой вкладке. Закройте её и повторите попытку здесь.", lockUnavailable: "Не удалось заблокировать прогресс. Повторите попытку позже.", invalidSave: "Не удалось прочитать сохранённое прохождение.", migrated: "Прошлое прохождение перенесено в текущий формат.", alreadyEnded: "Это прохождение уже завершено.", settled: "Получено очков исследования: {points} P",
  },
  "pt-BR": {
    nearPawnShot: "Empurrar o peão próximo com seu peão?", farRookShot: "Mirar na torre distante com sua torre?",
    reviewResult: "Ver resultado",
    matchMenu: "Menu da partida", returnWarning: "Voltar ao menu reinicia o tabuleiro. Ao retornar, a fase {stage} começará do início.", runInProgress: "Partida em andamento", stageFromBeginning: "Começar a fase {stage} do início", stageCleared: "Fase {stage} concluída", chooseNextUpgrade: "Escolher melhoria para a próxima fase", lockedStageHint: "Conclua a fase {stage} para desbloquear a próxima.",
    formationChoice: "Mirar com a torre à esquerda ou saltar o peão com o cavalo à direita?",
    nextFormation: "Posição inicial da fase {stage}", previousPower: "Jogada anterior {power}",
    shooterOut: "A peça que você lançou saiu do tabuleiro nessa jogada.", speedAtFull: "Velocidade inicial com 100% de força {value}", appliedMass: "Massa {value}", appliedSize: "Tamanho ×{value}",
    selectOwnUpgrade: "Escolha uma melhoria para todas as suas peças na próxima fase.",
    selectUpgrade: "Escolha uma melhoria para a próxima fase.", sameValue: "O valor atual continua igual.",
    loss: "Fase {stage} perdida", draw: "Empate na fase {stage}", retained: "A fase {stage} e suas melhorias foram mantidas.", retry: "Tentar a fase {stage} novamente", menu: "Menu",
    pendingPoints: "Pontos aguardando acerto: {points} P", shotSummary: "Fora do tabuleiro nesta jogada · Suas {own} / Adversário {enemy}", remainingSummary: "Peças restantes · Você {own} / Adversário {enemy}", aiShot: "Última jogada: adversário", playerShot: "Última jogada: você", yourLastShot: "Sua última jogada",
    preparing: "Preparando a próxima fase…", prepareFailed: "Não foi possível preparar a próxima fase.", prepareRetry: "Tentar preparar novamente", choiceCommitted: "Melhoria confirmada.", saveFailed: "Não foi possível salvar seu progresso.", sessionFallback: "O bloqueio do navegador está indisponível. Você pode jogar nesta aba, mas o progresso e os pontos não serão salvos. Abra em um navegador compatível para salvar.", sessionOnly: "Você pode continuar nesta janela, mas fechá-la apagará o progresso não salvo.",
    resume: "Continuar fase {stage}", resumeCard: "Continuar · Escolher melhoria", settlementPending: "Acerto de pontos pendente", settlementRetry: "Tentar acerto novamente", ownedUpgrade: "Sua melhoria: {card}",
    endRun: "Encerrar partida", endTitle: "Encerrar esta partida?", endDescription: "Acertar {points} P das fases concluídas. As melhorias atuais não serão mantidas em uma nova partida.", continueRun: "Continuar jogando", confirmEnd: "Encerrar e acertar", newRun: "Iniciar nova partida",
    conflict: "O progresso mudou em outra sessão.", tabOccupied: "Há uma partida aberta em outra aba. Feche essa aba e tente novamente aqui.", lockUnavailable: "Não foi possível bloquear o progresso. Tente novamente em instantes.", invalidSave: "Não foi possível ler a partida salva.", migrated: "Sua partida anterior foi convertida para o formato atual.", alreadyEnded: "Esta partida já terminou.", settled: "Pontos de pesquisa recebidos: {points} P",
  },
};

export function soloRunText(key: SoloRunTextKey, vars: Partial<Record<"stage" | "points" | "own" | "enemy" | "card" | "value" | "power", string | number>> = {}): string {
  const language = I18nManager.getLanguage();
  const template = (COPY[language] ?? COPY.en)[key];
  return template.replace(/\{(stage|points|own|enemy|card|value|power)\}/g, (match, name: keyof typeof vars) =>
    vars[name] === undefined ? match : String(vars[name]));
}

/** A compact, localized example of an upgrade already applied to this run. */
export function soloRunOwnedUpgrade(cards: Readonly<RunCardState>, latestPick?: CardId | null): string | null {
  const grades = { size: cards.sizeGrade, weight: cards.weightGrade, force: cards.forceGrade };
  const owned = (id: CardId): boolean => id === "giantPawn" || id === "proneStart" ? cards[id] : grades[id] > 0;
  const id = latestPick && owned(latestPick) ? latestPick
    : (["force", "weight", "size", "giantPawn", "proneStart"] as const).find(owned);
  if (!id) return null;
  const name = I18nManager.t(`cards.${id}_name`);
  const card = id === "giantPawn" || id === "proneStart" ? name
    : `${name} ${I18nManager.t("lobby.upgrade_col_level")} ${grades[id]}`;
  return soloRunText("ownedUpgrade", { card });
}
