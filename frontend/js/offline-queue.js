/* offline-queue.js — IndexedDB queue for offline maintenance-scheduling requests.
 * NEVER stores auth tokens or credentials; uses live Api.createMaintenance() at sync time.
 * Dispatches "vigilant:sync-status" CustomEvent with { state, pending, synced }.
 */
(function () {
  "use strict";

  const DB_NAME = "vigilant_ai_offline";
  const DB_VERSION = 1;
  const STORE = "maintenance_queue";

  let syncing = false;

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is not supported in this browser."));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Could not open offline queue DB."));
    });
  }

  function emitStatus(detail) {
    window.dispatchEvent(new CustomEvent("vigilant:sync-status", { detail }));
  }

  async function enqueueMaintenance(payload) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const record = {
        payload,
        queued_at: new Date().toISOString(),
      };
      const req = store.add(record);
      req.onsuccess = async () => {
        const items = await listMaintenance().catch(() => []);
        emitStatus({ state: "queued", pending: items.length, synced: 0 });
        resolve({ id: req.result, ...record });
      };
      req.onerror = () => reject(req.error || new Error("Failed to queue request."));
    });
  }

  async function listMaintenance() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return [];
    }
  }

  async function removeMaintenance(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const req = tx.objectStore(STORE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function clearAll() {
    try {
      const db = await openDb();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {
      /* ignore */
    }
  }

  async function flushMaintenanceQueue() {
    if (syncing || !navigator.onLine) return { synced: 0, remaining: 0 };
    if (typeof window.Api === "undefined" || typeof window.getToken !== "function" || !window.getToken()) {
      return { synced: 0, remaining: 0 };
    }
    const items = await listMaintenance();
    if (!items.length) return { synced: 0, remaining: 0 };

    syncing = true;
    emitStatus({ state: "syncing", pending: items.length, synced: 0 });
    let synced = 0;

    try {
      for (const item of items) {
        if (!navigator.onLine) break;
        try {
          await window.Api.createMaintenance(item.payload);
          await removeMaintenance(item.id);
          synced += 1;
        } catch (err) {
          // Stop on auth/network issues so remaining requests retry on next reconnect
          emitStatus({
            state: "error",
            pending: items.length - synced,
            synced,
            error: err && err.message ? err.message : "Sync failed",
          });
          return { synced, remaining: items.length - synced };
        }
      }
      const left = (await listMaintenance()).length;
      emitStatus({ state: "idle", pending: left, synced });
      return { synced, remaining: left };
    } finally {
      syncing = false;
    }
  }

  window.addEventListener("online", () => {
    flushMaintenanceQueue();
  });

  window.OfflineQueue = {
    enqueueMaintenance,
    listMaintenance,
    removeMaintenance,
    flushMaintenanceQueue,
    clearAll,
    isSyncing: () => syncing,
  };
})();
