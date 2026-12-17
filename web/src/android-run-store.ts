import { clearWebCheckpoint, readSoloRun, replaceInvalidSoloRun, saveSoloRun, soloRunKey, type SoloRun } from "./solo-run";

// WebView can lose recent localStorage writes on force-stop. Commit one complete
// checkpoint per owner, retaining the same validation and revision checks as web.
export function androidRunStore(owner: string | null) {
  const key = soloRunKey(owner);
  const database = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("ca-stage-runs", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("runs");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
  async function transact<T>(apply: (store: Store) => T): Promise<T> {
    const db = await database;
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction("runs", "readwrite", { durability: "strict" });
      const runs = tx.objectStore("runs");
      const request = runs.get(key);
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      request.onsuccess = () => {
        try {
          // Undefined is a pre-upgrade install. Null records an explicit end so
          // old WebView data can never restore a paid or abandoned run.
          const raw = request.result === undefined ? localStorage.getItem(key) : request.result;
          if (request.result === undefined && raw !== null) runs.put(raw, key);
          result = apply({
            getItem: name => name === key ? raw : localStorage.getItem(name),
            setItem: (name, value) => runs.put(value, name),
            removeItem: name => runs.put(null, name),
          });
        } catch { tx.abort(); }
      };
    });
  }
  return {
    read: () => transact(store => readSoloRun(owner, store)),
    save: (run: SoloRun, replaceInvalid: boolean) => transact(store =>
      run.owner === owner && (saveSoloRun(run, store) || (replaceInvalid && replaceInvalidSoloRun(run, store)))).catch(() => false),
    clear: (run: SoloRun) => transact(store => run.owner === owner && clearWebCheckpoint(run, store)).catch(() => false),
  };
}
