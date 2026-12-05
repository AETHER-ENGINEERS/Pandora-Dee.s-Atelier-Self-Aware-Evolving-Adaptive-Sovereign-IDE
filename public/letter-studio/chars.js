// Characters made on this device, shared by the studio's pages. Kept in the browser's database (not its small settings
// store, which the desktop itself lives in).
window.Chars = (function () {
  const db = new Promise((ok) => {
    try {
      const r = indexedDB.open("seaside-characters", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("c", { keyPath: "name" });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
  const news = typeof BroadcastChannel === "function" ? new BroadcastChannel("seaside-characters") : null;
  const run = async (mode, fn) => {
    const d = await db;
    if (!d) throw new Error("This browser won't keep characters.");
    return new Promise((ok, no) => {
      const t = d.transaction("c", mode), r = fn(t.objectStore("c"));
      t.oncomplete = () => ok(r && r.result);
      t.onerror = () => no(t.error);
    });
  };
  return {
    all: () => run("readonly", (s) => s.getAll()).catch(() => []),
    put: async (def) => { await run("readwrite", (s) => s.put(def)); news?.postMessage(def.name); },
    remove: async (name) => { await run("readwrite", (s) => s.delete(name)); news?.postMessage(name); },
    onChange: (fn) => news && (news.onmessage = (e) => fn(e.data)),
  };
})();
