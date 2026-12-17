import { getSupabaseClient } from './supabase-client';
import { PLATFORM } from './platform';
import { progressStorage } from './progress-storage';
import { shopName, shopSkus } from './shop-labels';
import './shop-appearance.css';

export type ShopState = { balance: number; owned: string[]; equipped: string[] };
let current: { owner: string; equipment: string[] } | undefined;
let revision = 0;

function items(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('Invalid shop response');
  return value.filter(id => shopSkus.includes(id));
}

// Requests are tied to the active save owner. Never persist a client-provided wallet.
async function request(method: string, args: Record<string, unknown> = {}): Promise<ShopState> {
  const owner = progressStorage.owner;
  const client = PLATFORM.features.accounts && owner && getSupabaseClient();
  if (!client || !owner) throw new Error('login_required');
  const token = ++revision;
  const { data, error } = await client.rpc(method, { p_expected_user_id: owner, ...args })
    .abortSignal(AbortSignal.timeout(12000));
  if (error) throw new Error(error.message);
  if (owner !== progressStorage.owner || token !== revision) throw new Error('Shop session changed');
  if (!Number.isSafeInteger(data?.balance) || data.balance < 0) throw new Error('Invalid shop balance');
  const owned = items(data.owned);
  const equipped = items(data.equipped).filter(id => owned.includes(id));
  current = { owner, equipment: equipped };
  return { balance: data.balance, owned, equipped };
}

export const getShop = () => request('get_shop_v1');
export const buyShop = (sku: string, price: number, requestId: string) =>
  request('buy_shop_v1', { p_sku: sku, p_price: price, p_request_id: requestId });
export const equipShop = (sku: string, equipped: boolean) =>
  request('equip_shop_v1', { p_sku: sku, p_equipped: equipped });

export function equippedInMatch(): string[] {
  return current && current.owner === progressStorage.owner ? current.equipment : [];
}

export async function loadMatchShop(opponentId?: string): Promise<string[]> {
  const client = PLATFORM.features.accounts && progressStorage.owner && getSupabaseClient();
  if (!client) return [];
  if (!opponentId) {
    if (current?.owner === progressStorage.owner) return current.equipment;
    return (await getShop()).equipped;
  }
  const { data, error } = await client.rpc('get_player_shop_v1', { p_user_id: opponentId }).abortSignal(AbortSignal.timeout(10000));
  return error ? [] : items(data);
}

// Apply optional overlays after updateCosmeticCard, leaving the original loadout intact.
export function paintShop(card: HTMLElement, skus: readonly string[]): void {
  const [title, frame, background] = ['1', '2', '3'].map(slot =>
    skus.find(id => shopSkus.includes(id) && id.endsWith(slot)));
  if (background) card.dataset.shopBackground = background;
  else delete card.dataset.shopBackground;
  if (frame) card.dataset.shopFrame = frame;
  else delete card.dataset.shopFrame;
  const plate = card.querySelector<HTMLElement>('.pb-title-plate');
  if (title && plate) {
    plate.textContent = plate.title = shopName(title);
    plate.hidden = false;
  }
}
