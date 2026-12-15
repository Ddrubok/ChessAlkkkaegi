import { I18nManager } from './i18n';
import { lobbyLayoutCopy } from './lobby-layout-copy';
import { progressStorage } from './progress-storage';
import { getPlayerCosmetics } from './banner-theme';
import { createCosmeticCardElements, updateCosmeticCard } from './cosmetics-view';
import { getShop, buyShop, equipShop, paintShop, type ShopState } from './shop-state';
import { shopName } from './shop-labels';
import { shopCopy, shopText } from './shop-copy';
import './shop.css';

const ITEMS = [
  { sku: 'B01', price: 10, slot: 0, kind: 'title', art: 'reflect' },
  { sku: 'B02', price: 60, slot: 1, kind: 'frame', art: 'silver' },
  { sku: 'B03', price: 150, slot: 2, kind: 'background', art: 'moon' },
  { sku: 'N01', price: 10, slot: 0, kind: 'title', art: 'leap' },
  { sku: 'N02', price: 60, slot: 1, kind: 'frame', art: 'brass' },
  { sku: 'N03', price: 150, slot: 2, kind: 'background', art: 'dawn' },
] as const;
type Item = typeof ITEMS[number];

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, label?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label !== undefined) node.textContent = label;
  return node;
}

/** Opens the account cosmetic catalog as a modal. The preview never changes the saved loadout. */
export function openCosmeticShop(parent: HTMLElement, nickname: string): void {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const dialog = element('dialog', 'cosmetic-shop');
  dialog.setAttribute('aria-label', shopCopy(I18nManager.currentLang).heading);
  parent.append(dialog);

  let owner = progressStorage.owner;
  let state: ShopState | null = null;
  let selected: Item = ITEMS[1];
  let compare = false;
  let busy = false;
  let loading = Boolean(owner);
  let status = '';
  let failedLoad = false;
  let purchase: { sku: string; price: number; requestId: string } | null = null;
  let confirmDialog: HTMLDialogElement | null = null;
  let sequence = 0;

  const isCurrent = (account: string | null, token: number) => dialog.isConnected && owner === account && sequence === token;
  const copy = () => shopCopy(I18nManager.currentLang);
  const owned = (sku: string) => Boolean(state?.owned.includes(sku));
  const equipped = (sku: string) => Boolean(state?.equipped.includes(sku));

  function closeConfirm(): void {
    if (!confirmDialog) return;
    if (confirmDialog.open) confirmDialog.close();
    confirmDialog.remove();
    confirmDialog = null;
  }

  function close(): void {
    ++sequence;
    closeConfirm();
    if (dialog.open) dialog.close();
    dialog.remove();
    unsubscribeLanguage();
    unsubscribeProgress();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }

  function previewSkus(): string[] {
    const result = [...(state?.equipped ?? [])];
    if (compare) return result;
    return result.filter(sku => ITEMS.find(item => item.sku === sku)?.slot !== selected.slot).concat(selected.sku);
  }

  function paintPreview(card: HTMLElement): void {
    const base = getPlayerCosmetics(Boolean(owner));
    updateCosmeticCard(createCosmeticCardElements(card), base.banner === 'plain' ? { ...base, banner: 'classic' } : base);
    paintShop(card, previewSkus());
  }

  function render(): void {
    const c = copy();
    const guest = !owner;
    const has = owned(selected.sku);
    const worn = equipped(selected.sku);
    const canBuy = state !== null && state.balance >= selected.price;
    dialog.setAttribute('aria-label', c.heading);
    dialog.replaceChildren();

    const shell = element('div', 'shop-shell');
    const header = element('header', 'shop-header');
    const heading = element('div', 'shop-heading');
    const back = element('button', 'shop-back', '←');
    back.type = 'button'; back.setAttribute('aria-label', c.close); back.addEventListener('click', close);
    heading.append(back, element('h2', '', c.heading));
    const balance = element('div', 'shop-balance', guest ? c.guestBalance : loading ? c.loading : `${c.balance} ${state?.balance ?? '—'}`);
    header.append(heading, balance);

    const contents = element('div', 'shop-contents');
    const catalog = element('section', 'shop-catalog');
    catalog.setAttribute('aria-label', c.heading);
    for (const [index, title] of [c.bishop, c.knight].entries()) {
      const group = element('section', `shop-group ${index ? 'shop-knight' : 'shop-bishop'}`);
      group.append(element('h3', '', title));
      const grid = element('div', 'shop-grid');
      for (const item of ITEMS.slice(index * 3, index * 3 + 3)) {
        const button = element('button', 'shop-item');
        button.type = 'button'; button.dataset.sku = item.sku;
        button.setAttribute('aria-pressed', String(selected.sku === item.sku));
        button.setAttribute('aria-label', `${shopName(item.sku)}, ${c[item.kind]}, ${owned(item.sku) ? equipped(item.sku) ? c.equipped : c.owned : `${item.price} ${c.balance}`}`);
        if (selected.sku === item.sku) button.classList.add('is-selected');
        const thumb = element('span', `shop-thumb shop-art-${item.art}`);
        thumb.setAttribute('aria-hidden', 'true');
        if (item.slot === 0) thumb.append(element('span', 'shop-sign', index ? '♞' : '♝'));
        const kind = element('span', 'shop-kind', c[item.kind]);
        const name = element('strong', 'shop-name', shopName(item.sku));
        const price = element('span', 'shop-price', owned(item.sku) ? equipped(item.sku) ? c.equipped : c.owned : `◇ ${item.price}`);
        if (owned(item.sku)) price.classList.add('is-owned');
        button.append(thumb, kind, name, price);
        button.addEventListener('click', () => { selected = item; compare = false; status = ''; render(); dialog.querySelector<HTMLElement>(`[data-sku="${item.sku}"]`)?.focus({ preventScroll: true }); });
        grid.append(button);
      }
      group.append(grid); catalog.append(group);
    }

    const display = element('section', 'shop-display');
    const previewTop = element('div', 'shop-preview-top');
    previewTop.append(element('strong', '', c.preview));
    const compareButton = element('button', 'shop-compare', compare ? c.selected : c.current);
    compareButton.type = 'button'; compareButton.setAttribute('aria-pressed', String(compare));
    compareButton.addEventListener('click', () => { compare = !compare; render(); dialog.querySelector<HTMLElement>('.shop-compare')?.focus({ preventScroll: true }); });
    previewTop.append(compareButton);
    const previewFrame = element('div', 'shop-preview-frame');
    const card = element('div', 'pb-card shop-preview-card');
    card.setAttribute('aria-label', `${c.preview}: ${nickname}, ${shopName(selected.sku)}`);
    const text = element('div', 'pb-layer-content');
    text.append(element('strong', 'pb-name', nickname), element('span', 'pb-tier', ''));
    card.append(text);
    paintPreview(card);
    previewFrame.append(card);
    const product = element('div', 'shop-product');
    product.append(element('h3', '', shopName(selected.sku)), element('p', '', c[`${selected.kind}Desc` as 'titleDesc' | 'frameDesc' | 'backgroundDesc']));
    const actionRow = element('div', 'shop-action-row');
    const feedback = element('p', 'shop-feedback'); feedback.setAttribute('role', 'status');
    feedback.textContent = status || (guest ? c.signIn : loading ? c.loading : failedLoad ? c.failed : !state ? c.loading : has ? worn ? c.equipped : c.owned : canBuy ? shopText(c.remaining, { amount: state.balance - selected.price }) : shopText(c.insufficient, { amount: selected.price - state.balance }));
    const accountButton = parent.querySelector<HTMLButtonElement>('#menu-account-btn');
    const action = element('button', 'shop-action', guest ? lobbyLayoutCopy().account : busy ? c.busy : failedLoad ? c.retry : has ? worn ? c.unequip : c.equip : shopText(c.buy, { price: selected.price }));
    action.type = 'button'; action.disabled = guest ? !accountButton : busy || loading || (!state && !failedLoad) || (!has && !canBuy && !failedLoad);
    action.addEventListener('click', () => {
      if (guest) { close(); accountButton?.click(); return; }
      if (failedLoad) { void load(); return; }
      if (has) { void changeEquip(selected.sku, !worn); return; }
      openConfirm();
    });
    if (guest) action.title = c.signIn;
    actionRow.append(feedback, action);
    display.append(previewTop, previewFrame, product, actionRow);
    contents.append(catalog, display);
    const footer = element('footer', 'shop-footer');
    const quests = parent.querySelector<HTMLButtonElement>('[data-open-quests]:enabled');
    if (quests && owner) {
      const earn = element('button', 'shop-earn', c.earn);
      earn.type = 'button';
      earn.addEventListener('click', () => { close(); quests.click(); });
      footer.append(earn);
    }
    footer.append(element('span', '', `${c.balance} · ${c.daily} / ${c.weekly}`));
    shell.append(header, contents, footer);
    dialog.append(shell);
  }

  async function load(): Promise<void> {
    if (!owner) return;
    const account = owner, token = ++sequence;
    loading = true; failedLoad = false; status = ''; render();
    try {
      const next = await getShop();
      if (!isCurrent(account, token)) return;
      state = next;
    } catch {
      if (!isCurrent(account, token)) return;
      state = null; failedLoad = true; status = copy().failed;
    } finally {
      if (isCurrent(account, token)) { loading = false; render(); }
    }
  }

  async function changeEquip(sku: string, equip: boolean): Promise<void> {
    if (!owner || busy || !owned(sku)) return;
    const account = owner, token = ++sequence;
    busy = true; status = ''; render();
    try {
      const next = await equipShop(sku, equip);
      if (!isCurrent(account, token)) return;
      state = next;
      compare = !equip;
    } catch {
      if (isCurrent(account, token)) status = copy().failed;
    } finally {
      if (isCurrent(account, token)) { busy = false; render(); dialog.querySelector<HTMLElement>('.shop-action')?.focus({ preventScroll: true }); }
    }
  }

  function openConfirm(): void {
    if (!owner || busy || !state || owned(selected.sku) || state.balance < selected.price) return;
    const c = copy();
    purchase = { sku: selected.sku, price: selected.price, requestId: crypto.randomUUID() };
    closeConfirm();
    const confirm = element('dialog', 'shop-confirm');
    confirm.setAttribute('aria-label', c.confirmTitle);
    confirm.append(element('h3', '', c.confirmTitle), element('p', '', `${shopName(selected.sku)} · ${c[selected.kind]}`), element('p', 'shop-confirm-balance', shopText(c.remaining, { amount: state.balance - selected.price })));
    const buttons = element('div', 'shop-confirm-buttons');
    const cancel = element('button', '', c.cancel); cancel.type = 'button'; cancel.addEventListener('click', closeConfirm);
    const accept = element('button', 'shop-action', c.confirm); accept.type = 'button'; accept.addEventListener('click', () => void confirmPurchase());
    buttons.append(cancel, accept); confirm.append(buttons);
    confirm.addEventListener('close', () => { if (confirmDialog === confirm) { confirm.remove(); confirmDialog = null; dialog.querySelector<HTMLElement>('.shop-action')?.focus({ preventScroll: true }); } });
    confirm.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    confirmDialog = confirm; document.body.append(confirm); confirm.showModal(); cancel.focus();
  }

  async function confirmPurchase(): Promise<void> {
    if (!owner || busy || !purchase || !confirmDialog) return;
    const account = owner, token = ++sequence, pending = purchase, confirm = confirmDialog;
    busy = true;
    const buttons = confirm.querySelectorAll<HTMLButtonElement>('button');
    buttons.forEach(button => button.disabled = true);
    try {
      const next = await buyShop(pending.sku, pending.price, pending.requestId);
      if (!isCurrent(account, token)) return;
      state = next; purchase = null; status = ''; busy = false; closeConfirm(); render();
      dialog.querySelector<HTMLElement>('.shop-action')?.focus({ preventScroll: true });
    } catch {
      if (!isCurrent(account, token)) return;
      const failure = element('p', 'shop-confirm-error', copy().failed);
      failure.setAttribute('role', 'alert'); confirm.querySelector('.shop-confirm-error')?.remove(); confirm.insertBefore(failure, confirm.querySelector('.shop-confirm-buttons'));
      buttons.forEach(button => button.disabled = false);
      buttons[1].textContent = copy().retry;
      buttons[1].focus();
    } finally {
      if (isCurrent(account, token)) busy = false;
    }
  }

  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  const unsubscribeLanguage = I18nManager.subscribe(() => { render(); if (confirmDialog) { closeConfirm(); purchase = null; } });
  const unsubscribeProgress = progressStorage.subscribe(() => {
    if (progressStorage.owner === owner) return;
    owner = progressStorage.owner; ++sequence; state = null; purchase = null; busy = false; closeConfirm();
    if (owner) void load(); else { loading = false; render(); }
  });
  render();
  dialog.showModal();
  backFocus();
  if (owner) void load();

  function backFocus(): void { dialog.querySelector<HTMLElement>('.shop-back')?.focus({ preventScroll: true }); }
}
