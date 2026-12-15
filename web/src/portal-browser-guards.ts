export let portalStoragePersistent = true;
function reportPortalStorageAvailable(): void {
  if (!portalStoragePersistent) {
    portalStoragePersistent = true;
    if (typeof window !== "undefined") window.dispatchEvent(new Event("portal-storage-available"));
  }
}
export function reportPortalStorageUnavailable(): void {
  if (!portalStoragePersistent) return;
  portalStoragePersistent = false;
  if (typeof window !== "undefined") window.dispatchEvent(new Event("portal-storage-unavailable"));
}

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear() { values.clear(); },
    getItem(key) { return values.get(String(key)) ?? null; },
    key(index) { return [...values.keys()][index] ?? null; },
    removeItem(key) { values.delete(String(key)); },
    setItem(key, value) { values.set(String(key), String(value)); },
  };
}

/** Keep the temporary tab isolated, including callers that use localStorage directly. */
export function useTemporaryPortalStorage(): void {
  Object.defineProperty(window, "localStorage", { configurable: true, value: memoryStorage() });
  reportPortalStorageUnavailable();
}

export function retryPortalWrites(): void {
  const store: Storage & { retryWrites?: () => void } = window.localStorage;
  store.retryWrites?.();
}

export function resilientPortalStorage(storage: Storage, persistent: boolean): Storage & { retryWrites: () => void } {
  const memory = memoryStorage();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null) memory.setItem(key, storage.getItem(key) ?? "");
  }
  // Keep failed writes readable in this tab. Never replay over a newer value from another tab.
  const pending = new Map<string, string | null>();
  const attempt = <T>(native: () => T, fallback: () => T): T => {
    try { return native(); }
    catch { if (persistent) reportPortalStorageUnavailable(); return fallback(); }
  };
  const write = (key: string, value: string | null): void => {
    const previous = memory.getItem(key);
    if (value === null) memory.removeItem(key); else memory.setItem(key, value);
    if (pending.has(key)) return;
    attempt(() => {
      if (value === null) storage.removeItem(key); else storage.setItem(key, value);
    }, () => { pending.set(key, previous); });
  };
  return {
    get length() { return pending.size ? memory.length : attempt(() => storage.length, () => memory.length); },
    key(index) { return pending.size ? memory.key(index) : attempt(() => storage.key(index), () => memory.key(index)); },
    getItem(key) {
      if (pending.has(key)) return memory.getItem(key);
      return attempt(() => {
        const value = storage.getItem(key);
        if (value === null) memory.removeItem(key); else memory.setItem(key, value);
        return value;
      }, () => memory.getItem(key));
    },
    setItem(key, value) { write(String(key), String(value)); },
    removeItem(key) { write(String(key), null); },
    clear() {
      attempt(() => { storage.clear(); pending.clear(); memory.clear(); }, () => {
        for (let i = 0; i < memory.length; i++) {
          const key = memory.key(i)!;
          if (!pending.has(key)) pending.set(key, memory.getItem(key));
        }
        memory.clear();
      });
    },
    retryWrites() {
      if (!pending.size) return;
      for (const [key, previous] of pending) {
        const value = memory.getItem(key);
        attempt(() => {
          const actual = storage.getItem(key);
          if (actual !== previous && actual !== value) return;
          if (value === null) storage.removeItem(key); else storage.setItem(key, value);
          pending.delete(key);
        }, () => {});
      }
      if (persistent && !pending.size) reportPortalStorageAvailable();
    },
  };
}

export function installPortalBrowserGuards(): void {
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = window[name];
      const key = "__portal_storage_probe__";
      const previous = storage.getItem(key);
      storage.setItem(key, "1");
      if (storage.getItem(key) !== "1") throw new Error("Storage unavailable");
      storage.removeItem(key);
      if (previous !== null) storage.setItem(key, previous);
      Object.defineProperty(window, name, { configurable: true, value: resilientPortalStorage(storage, name === "localStorage") });
    } catch {
      if (name === "localStorage") reportPortalStorageUnavailable();
      Object.defineProperty(window, name, { configurable: true, value: memoryStorage() });
    }
  }

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
  });
  window.addEventListener("wheel", (event) => {
    for (let element = event.target instanceof Element ? event.target : null; element && element !== document.body; element = element.parentElement) {
      const style = getComputedStyle(element);
      const vertical = /auto|scroll/u.test(style.overflowY) &&
        (event.deltaY < 0 ? element.scrollTop > 0 : event.deltaY > 0 && element.scrollTop + element.clientHeight < element.scrollHeight - 1);
      const horizontal = /auto|scroll/u.test(style.overflowX) &&
        (event.deltaX < 0 ? element.scrollLeft > 0 : event.deltaX > 0 && element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
      if (vertical || horizontal) return;
    }
    event.preventDefault();
  }, { passive: false });
}
