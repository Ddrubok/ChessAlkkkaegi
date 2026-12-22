import { getPlayerCosmetics } from './banner-theme';
import { I18nManager } from './i18n';
import { formatTier } from './tier-view';
import { getRuntimeText } from './runtime-text';
import { getBannerTheme, subscribeBannerTheme, type BannerAppearance } from './banner-theme';
import { progressStorage } from './progress-storage';
import {
  type CosmeticLoadout,
  DEFAULT_COSMETICS,
  GUEST_COSMETICS,
  BOT_COSMETICS,
  getCosmeticLoadout,
  getCosmeticTitleLabel,
  createCosmeticCardElements,
  updateCosmeticCard,
  applyCosmeticAppearance,
  normalizePublicCosmetics,
  type CosmeticCardView,
} from './cosmetics-view';
import type { UserProfile } from './supabase-auth';
import type { PieceSide } from './layout';
import type { GameMode } from './game-mode';
import { uiText } from './ui-text';
import { equippedInMatch, loadMatchShop, paintShop } from './shop-state';
import './player-banner.css';

export type { CosmeticLoadout, CosmeticCardView };
export {
  DEFAULT_COSMETICS,
  GUEST_COSMETICS,
  BOT_COSMETICS,
  getCosmeticLoadout,
  getCosmeticTitleLabel,
  createCosmeticCardElements,
  updateCosmeticCard,
  applyCosmeticAppearance,
  normalizePublicCosmetics,
};

export interface PlayerBannerState {
  visible: boolean;
  mode: GameMode;
  stage: number;
  currentSide: PieceSide;
  mySide: PieceSide | null;
  profile: UserProfile | null;
  opponent: { id: string; nickname: string; mmr: number } | null;
  opponentDisplayName?: string;
  rankedMode: 'classic' | 'strategy';
  loggedIn: boolean;
  opponentBannerTheme?: BannerAppearance;
  opponentCosmetics?: CosmeticLoadout;
  remaining?: Record<PieceSide, number>;
  settling?: boolean;
  rotating?: boolean;
}

export function getPlayerBannerModels(state: PlayerBannerState) {
  const mine = state.mode === 'online' ? state.mySide ?? 'white' : 'white';
  const opposite = mine === 'white' ? 'black' : 'white';
  const profile = state.profile;
  const rating = state.rankedMode === 'strategy' && state.mode === 'online' ? profile?.strategyMmr : profile?.classicMmr;
  const self = {
    side: mine,
    name: profile?.nickname || I18nManager.t('online.guest_mode'),
    detail: state.loggedIn && rating !== undefined ? formatTier(rating) : I18nManager.t('online.guest_mode'),
    bot: false,
  };
  const opponent = state.mode === 'stage'
    ? { side: opposite, name: 'AI', detail: I18nManager.t('lobby.stage_label', { stage: state.stage }), bot: true }
    : state.mode === 'online'
      ? { side: opposite, name: state.opponent?.nickname || state.opponentDisplayName || getRuntimeText('matchmaking.default_opponent_name'),
          detail: state.opponent ? formatTier(state.opponent.mmr) : I18nManager.t('p2p.subtitle'), bot: false }
      : { side: opposite, name: I18nManager.t('ingame.turn_black'), detail: I18nManager.t('lobby.mode_2p_short'), bot: false };
  return {
    self,
    opponent,
    canAddFriend: state.mode === 'online' && state.loggedIn && !!profile &&
      !!state.opponent && state.opponent.id !== profile.id,
  };
}

export function createPlayerBanners(parent: HTMLElement, options: {
  getState: () => PlayerBannerState;
  requestFriend: (profileId: string, opponent: NonNullable<PlayerBannerState['opponent']>) => Promise<{ success: boolean; error?: string }>;
}) {
  const element = document.createElement('div');
  element.className = 'player-banners';
  element.hidden = true;

  const makeCard = (mine: boolean) => {
    const card = document.createElement('section');
    card.className = 'player-banner';
    card.dataset.owner = mine ? 'self' : 'opponent';

    const seat = document.createElement('div');
    seat.className = 'match-seat';
    seat.dataset.owner = card.dataset.owner;
    const score = document.createElement('div');
    score.className = 'seat-score';
    const side = document.createElement('span');
    const count = document.createElement('b');
    const turn = document.createElement('span');
    turn.className = 'seat-turn';
    score.append(side, count, turn);

    const text = document.createElement('div');
    text.className = 'player-banner-text';

    const name = document.createElement('strong');
    name.className = 'player-banner-name';

    const detail = document.createElement('span');
    detail.className = 'player-banner-detail';

    text.append(name, detail);
    card.append(text);
    seat.append(card, score);
    element.append(seat);
    const cosmeticView = createCosmeticCardElements(card);
    return { seat, card, name, detail, cosmeticView, side, count, turn };
  };

  const self = makeCard(true);
  const opponent = makeCard(false);

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'player-banner-add';

  const status = document.createElement('p');
  status.className = 'player-banner-status';
  status.setAttribute('role', 'status');
  status.hidden = true;

  opponent.card.append(add, status);
  parent.append(element);

  const completed = new Set<string>();
  const pending = new Set<string>();
  const messages = new Map<string, { key: string; name: string }>();
  let last = '';
  let destroyed = false;
  let lookup = '';
  let rivalEquipment: string[] = [];
  const loss = { white: { until: 0, count: 0 }, black: { until: 0, count: 0 } };

  const update = () => {
    if (destroyed) return;
    const state = options.getState();
    const hidden = !state.visible || !['stage', 'online', 'hotseat'].includes(state.mode);
    if (element.hidden !== hidden) element.hidden = hidden;
    const models = getPlayerBannerModels(state);
    for (const [view, model] of [[self, models.self], [opponent, models.opponent]] as const) {
      const removed = loss[model.side as PieceSide];
      if (hidden || !state.settling || document.hidden) removed.until = 0;
      const showLoss = performance.now() < removed.until;
      view.card.classList.toggle('piece-loss', showLoss);
      const delta = showLoss ? `−${removed.count}` : '';
      if (view.count.dataset.loss !== delta) {
        view.count.dataset.loss = delta;
        view.count.classList.toggle('chain-loss', showLoss && removed.count >= 2 &&
          state.mode === 'stage' && state.currentSide === 'white' && model.side === 'black');
      }
    }
    if (element.hidden) {
      lookup = '';
      return;
    }

    const rival = state.mode === 'online' ? state.opponent?.id : undefined;
    const account = state.loggedIn ? state.profile?.id : undefined;
    const matchKey = account ? account + '/' + (rival ?? '') : '';
    if (matchKey !== lookup) {
      lookup = matchKey;
      rivalEquipment = [];
      // Do not delay play if an older server has no shop or the connection drops.
      if (account) {
        void loadMatchShop().then(update).catch(() => {});
        if (rival) void loadMatchShop(rival).then(items => {
          if (lookup === matchKey) { rivalEquipment = items; update(); }
        }).catch(() => {});
      }
    }
    const myEquipment = account ? equippedInMatch() : [];

    const key = `${state.profile?.id}:${state.opponent?.id}`;

    // 코스메틱 로드아웃 계산
    const selfCosmetics = getPlayerCosmetics(state.loggedIn);

    let opponentCosmetics: CosmeticLoadout;
    if (state.mode === 'stage') {
      opponentCosmetics = { ...BOT_COSMETICS, banner: 'banner_cosmic_knight' };
    } else if (state.mode === 'hotseat') {
      opponentCosmetics = { ...GUEST_COSMETICS };
    } else if (state.opponentCosmetics) {
      opponentCosmetics = normalizePublicCosmetics(state.opponentCosmetics) ?? { ...GUEST_COSMETICS };
    } else if (state.opponentBannerTheme) {
      opponentCosmetics = {
        banner: state.opponentBannerTheme,
        frame: null,
        badge: null,
        badgeFrame: null,
        title: null,
        titleFrame: null,
      };
    } else {
      opponentCosmetics = { ...BOT_COSMETICS };
    }

    const signature = JSON.stringify([
      state,
      I18nManager.getLanguage?.() || 'ko',
      getBannerTheme(),
      selfCosmetics,
      opponentCosmetics,
      myEquipment, rivalEquipment,
      pending.has(key),
      completed.has(key),
      messages.get(key),
    ]);

    if (signature === last) return;
    last = signature;

    for (const [view, model] of [[self, models.self], [opponent, models.opponent]] as const) {
      const mine = view === self;
      const side = model.side as PieceSide;
      const active = side === state.currentSide;
      const color = I18nManager.t(side === 'white' ? 'ingame.turn_white' : 'ingame.turn_black');
      const local = state.mode === 'hotseat';
      const role = local ? (mine ? 'P1' : 'P2') : uiText(mine ? 'seatSelf' : 'seatOther');
      const turn = !active ? uiText('seatWaiting') : state.rotating ? uiText('seatRotating') : state.settling ? uiText('settling')
        : local ? uiText('seatActive') : I18nManager.t(mine ? 'ingame.my_turn' : 'ingame.opponent_turn');
      const loadout = mine ? selfCosmetics : opponentCosmetics;
      const equipment = mine ? myEquipment : rivalEquipment;
      const count = state.remaining?.[side];
      view.name.textContent = view.name.title = model.name;
      view.seat.dataset.side = side;
      view.card.dataset.active = view.seat.dataset.active = String(active);
      view.side.textContent = role;
      view.count.textContent = count === undefined ? '' : String(count);
      view.turn.textContent = turn;
      updateCosmeticCard(view.cosmeticView, loadout.banner === 'plain' ? { ...loadout, banner: 'classic' } : loadout);
      paintShop(view.card, equipment);
      // A title replaces the secondary line. Do not print "Guest" twice.
      view.detail.hidden = !view.cosmeticView.titlePlate.hidden;
      view.detail.textContent = model.detail === model.name ? color : model.detail;
      view.card.setAttribute('aria-label', [model.name, model.detail, color, count, turn,
        view.cosmeticView.titlePlate.textContent].filter(Boolean).join(' · '));
    }

    // 친구 추가 버튼 및 상태
    add.hidden = !models.canAddFriend;
    add.disabled = pending.has(key) || completed.has(key);
    add.textContent = completed.has(key) ? '✓' : pending.has(key) ? '…' : '+';
    add.title = I18nManager.t('friends.tab_add') ? I18nManager.t(completed.has(key) ? 'friends.request_already_sent' : 'friends.tab_add') : '+';
    add.setAttribute('aria-label', add.title);

    const message = messages.get(key);
    status.hidden = !models.canAddFriend || !message;
    status.textContent = message ? I18nManager.t(message.key, { name: message.name }) : '';
  };

  add.addEventListener('click', async () => {
    const state = options.getState();
    const target = state.opponent;
    if (!state.visible || !getPlayerBannerModels(state).canAddFriend || !state.profile || !target) return;
    const key = `${state.profile.id}:${target.id}`;
    if (pending.has(key) || completed.has(key)) return;

    pending.add(key);
    messages.delete(key);
    update();

    try {
      const result = await options.requestFriend(state.profile.id, target);
      if (result.success || result.error === 'request_already_sent') completed.add(key);
      const known = ['request_already_sent', 'user_not_found', 'cannot_add_self', 'login_required'];
      const message = result.success ? 'friends.request_sent_success' : known.includes(result.error ?? '') ? `friends.${result.error}` : 'online.server_error_fallback';
      messages.set(key, { key: message, name: target.nickname });
    } catch {
      messages.set(key, { key: 'online.server_error_fallback', name: target.nickname });
    } finally {
      pending.delete(key);
      update();
    }
  });

  const unsubscribeTheme = subscribeBannerTheme(update);
  const unsubscribeLanguage = I18nManager.subscribe(update);
  const unsubscribeProgress = typeof progressStorage?.subscribe === 'function'
    ? progressStorage.subscribe(update)
    : () => {};

  return {
    element,
    update,
    pieceRemoved(side: PieceSide, count: number) {
      loss[side] = { until: performance.now() + 680, count };
      update();
    },
    resetFeedback() { loss.white.until = 0; loss.black.until = 0; update(); },
    destroy() {
      destroyed = true;
      unsubscribeTheme();
      unsubscribeLanguage();
      unsubscribeProgress();
      element.remove();
    },
  };
}
