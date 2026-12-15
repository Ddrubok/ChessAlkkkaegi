import { computeTunedGeneralCardEffect, isGiantPawnCardActive, isProneStartCardActive, type CardId, type RunCardState } from "./cards";
import type { LanguageCode } from "./i18n";
import type { StageSpawnOptions } from "./stage";

type Cue = "weightForce" | "sizeWeight" | "giantForce" | "prone" | "force" | "weight" | "size" | "giant";
type Terrain = "open" | "walls" | "holes" | "pockets" | "pins";
const copy: Record<LanguageCode, { cue: Record<Cue, string>; terrain: Record<Terrain, string> }> = {
  ko: { cue: { weightForce: "힘과 중량으로 한 줄에 선 말을 노려 보세요.", sizeWeight: "커지고 무거워진 말로 길목을 지켜 보세요.", giantForce: "남은 대형 폰으로 여러 말을 노려 보세요.", prone: "누운 말이 차지하는 공간을 확인하세요.", force: "가까운 상대는 조금만 당겨 보세요.", weight: "무거워진 말로 정면을 노려 보세요.", size: "비스듬히 스칠 때도 상대에 닿기 쉬워집니다.", giant: "빈자리가 생기고 남은 폰은 커집니다." }, terrain: { open: "가장자리에 막아 줄 벽이 없습니다.", walls: "가장자리 벽은 두 번 닿으면 부서집니다.", holes: "구멍을 피해 경로를 잡으세요", pockets: "모서리로 밀어내세요. 벽은 부서지지 않습니다.", pins: "고정 핀에 닿으면 방향이 바뀝니다." } },
  en: { cue: { weightForce: "Faster, heavier impact", sizeWeight: "Wider contact, heavier push", giantForce: "Launch larger Pawns faster", prone: "Plan the first shot from prone pieces", force: "Faster launch at the same pull", weight: "Same speed, heavier impact", size: "Easier to hit and be hit", giant: "Use the larger Pawns' reach" }, terrain: { open: "Watch the open edges.", walls: "Edge walls break after two contacts", holes: "Plan a path around the holes", pockets: "Use the corner exits. Walls hold.", pins: "Fixed pins can redirect a shot" } },
  ja: { cue: { weightForce: "速く重い衝突", sizeWeight: "広い当たり判定と重い押し", giantForce: "大きなポーンを速く飛ばす", prone: "倒れた駒からの初手を考える", force: "同じ引きで初速アップ", weight: "速さはそのまま、衝突は重く", size: "当てやすく、当てられやすい", giant: "大きなポーンの接触範囲を活用" }, terrain: { open: "壁のない盤の端に注意", walls: "外周の壁は2回接触すると壊れる", holes: "穴を避けて狙う", pockets: "壁は壊れない。角の出口を使う", pins: "固定ピンで軌道が変わる" } },
  "zh-CN": { cue: { weightForce: "撞击更快、更重", sizeWeight: "接触范围更大，推动更有力", giantForce: "更快地发射大兵", prone: "留意倒伏棋子的首发路线", force: "相同拉力，发射更快", weight: "速度不变，撞击更重", size: "更易击中，也更易被击中", giant: "利用大兵的接触范围" }, terrain: { open: "留意无墙的边缘", walls: "边墙接触两次后会破碎", holes: "规划路线避开洞口", pockets: "墙不会碎。利用角落出口", pins: "固定障碍柱会改变轨迹" } },
  de: { cue: { weightForce: "Schnellerer, schwererer Stoß", sizeWeight: "Mehr Trefferfläche, stärkerer Schub", giantForce: "Größere Bauern schneller starten", prone: "Ersten Stoß mit liegenden Figuren planen", force: "Bei gleichem Zug schneller starten", weight: "Gleiches Tempo, schwererer Stoß", size: "Leichter treffen und getroffen werden", giant: "Größere Trefferfläche der Bauern nutzen" }, terrain: { open: "Auf offene Ränder achten", walls: "Randwände brechen nach zwei Kontakten", holes: "Weg um die Löcher planen", pockets: "Durch die offenen Ecken zielen", pins: "Feste Stifte lenken Stöße ab" } },
  fr: { cue: { weightForce: "Impact plus rapide et plus lourd", sizeWeight: "Contact élargi, poussée plus forte", giantForce: "Lancer les grands pions plus vite", prone: "Prévoir le premier tir des pièces couchées", force: "Même traction, départ plus rapide", weight: "Même vitesse, impact plus lourd", size: "Plus facile de toucher et d'être touché", giant: "Profiter du contact élargi des pions" }, terrain: { open: "Attention aux bords sans murs", walls: "Les murs du bord cèdent après deux contacts", holes: "Contourner les trous", pockets: "Visez les sorties dans les coins", pins: "Les plots fixes dévient les tirs" } },
  es: { cue: { weightForce: "Choque más rápido y pesado", sizeWeight: "Más contacto, empuje más fuerte", giantForce: "Lanza los peones grandes más rápido", prone: "Planea el primer tiro con piezas tumbadas", force: "Mismo tirón, salida más rápida", weight: "Misma velocidad, choque más pesado", size: "Más fácil golpear y recibir golpes", giant: "Aprovecha el mayor alcance de los peones" }, terrain: { open: "Cuidado con los bordes abiertos", walls: "Los muros del borde ceden tras dos contactos", holes: "Traza una ruta alrededor de los huecos", pockets: "Usa las salidas de las esquinas", pins: "Los postes fijos desvían los tiros" } },
  ru: { cue: { weightForce: "Быстрее и тяжелее удар", sizeWeight: "Шире контакт, сильнее толчок", giantForce: "Крупные пешки летят быстрее", prone: "Продумайте первый удар лежащими фигурами", force: "При том же оттягивании старт быстрее", weight: "Та же скорость, удар тяжелее", size: "Легче попасть и получить удар", giant: "Используйте размер крупных пешек" }, terrain: { open: "Следите за открытыми краями", walls: "Крайние стены ломаются после двух касаний", holes: "Обходите отверстия", pockets: "Ищите выходы в углах", pins: "Неподвижные штыри меняют траекторию" } },
  "pt-BR": { cue: { weightForce: "Impacto mais rápido e pesado", sizeWeight: "Mais contato e empurrão forte", giantForce: "Lance peões grandes mais rápido", prone: "Planeje o primeiro lance com peças deitadas", force: "Mesmo puxão, saída mais rápida", weight: "Mesma velocidade, impacto mais pesado", size: "Mais fácil acertar e ser atingido", giant: "Use a área maior dos peões" }, terrain: { open: "Cuidado com as bordas abertas", walls: "Muros da borda quebram após dois contatos", holes: "Planeje uma rota em torno dos buracos", pockets: "Use as saídas nos cantos", pins: "Pinos fixos desviam os lances" } },
};

export function formationTacticsCue(language: LanguageCode, options: StageSpawnOptions & { runCards: RunCardState }, selected: CardId): string {
  const state = options.runCards;
  const active = (id: "size" | "weight" | "force") => computeTunedGeneralCardEffect(options.gameMode, state, id, options.cardEffectScale, options.cardTuning) > 0;
  const size = active("size");
  const weight = active("weight");
  const force = active("force");
  const giant = isGiantPawnCardActive(options.gameMode, state, options.cardTuning);
  const prone = isProneStartCardActive(options.gameMode, state, options.cardTuning);
  const cue: Cue | undefined = selected === "proneStart" && prone ? "prone"
    : selected === "giantPawn" && giant ? force ? "giantForce" : "giant"
    : selected === "force" && force ? giant ? "giantForce" : weight ? "weightForce" : "force"
    : selected === "weight" && weight ? force ? "weightForce" : size ? "sizeWeight" : "weight"
    : selected === "size" && size ? weight ? "sizeWeight" : "size"
    : undefined;
  const n = options.stageNumber;
  const terrain: Terrain | undefined = options.gameMode !== "stage" ? undefined : n >= 3 && n <= 4 ? "walls" : n === 6 ? "holes" : n >= 7 && n <= 8 ? "pockets" : n === 9 ? "pins" : n === 10 ? "open" : undefined;
  return [cue && copy[language].cue[cue], terrain && copy[language].terrain[terrain]].filter(Boolean).join(language === "ko" ? " " : " · ");
}
