(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  const DB_NAME = 'StudyForgeDB';
  const DB_VERSION = 1;
  const STORES = ['documents', 'exams', 'attempts'];
  const SETTINGS_KEY = 'studyforge_settings';
  const FALLBACK_PREFIX = 'studyforge_store_';

  const DEFAULT_SETTINGS = {
    theme: 'light',
    uiLanguage: 'en',
    aiProvider: 'none',
    apiKey: '',
    aiModel: 'gemini-2.5-flash',
    customBaseUrl: 'http://localhost:11434/v1',
    outputLanguage: 'auto'
  };

  let dbPromise = null;
  let useLocalFallback = false;

  function uid(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix || 'id'}_${Date.now().toString(36)}_${rand}`;
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (!global.indexedDB) {
        useLocalFallback = true;
        resolve(null);
        return;
      }
      try {
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          STORES.forEach((storeName) => {
            if (!db.objectStoreNames.contains(storeName)) {
              db.createObjectStore(storeName, { keyPath: 'id' });
            }
          });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          useLocalFallback = true;
          resolve(null);
        };
      } catch (_err) {
        useLocalFallback = true;
        resolve(null);
      }
    });
    return dbPromise;
  }

  function readFallback(storeName) {
    try {
      const raw = global.localStorage.getItem(FALLBACK_PREFIX + storeName);
      return raw ? JSON.parse(raw) : [];
    } catch (_err) {
      return [];
    }
  }

  function writeFallback(storeName, items) {
    try {
      global.localStorage.setItem(FALLBACK_PREFIX + storeName, JSON.stringify(items));
    } catch (_err) {
      // Ignore quota errors in fallback mode
    }
  }

  async function getAll(storeName) {
    const db = await openDb();
    if (!db || useLocalFallback) {
      return readFallback(storeName);
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function getById(storeName, id) {
    const db = await openDb();
    if (!db || useLocalFallback) {
      return readFallback(storeName).find((item) => item.id === id) || null;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function put(storeName, record) {
    const item = Object.assign({ id: uid(storeName.slice(0, 3)) }, record);
    const db = await openDb();
    if (!db || useLocalFallback) {
      const items = readFallback(storeName);
      const idx = items.findIndex((x) => x.id === item.id);
      if (idx >= 0) items[idx] = item;
      else items.push(item);
      writeFallback(storeName, items);
      return item;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(item);
      req.onsuccess = () => resolve(item);
      req.onerror = () => reject(req.error);
    });
  }

  async function remove(storeName, id) {
    const db = await openDb();
    if (!db || useLocalFallback) {
      const items = readFallback(storeName).filter((x) => x.id !== id);
      writeFallback(storeName, items);
      return true;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function clearStore(storeName) {
    const db = await openDb();
    if (!db || useLocalFallback) {
      writeFallback(storeName, []);
      return true;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  function getSettings() {
    try {
      const raw = global.localStorage.getItem(SETTINGS_KEY);
      return Object.assign({}, DEFAULT_SETTINGS, raw ? JSON.parse(raw) : {});
    } catch (_err) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettings(partial) {
    const next = Object.assign({}, getSettings(), partial);
    try {
      global.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch (_err) {
      // Ignore storage error
    }
    return next;
  }

  async function exportAll() {
    const [documents, exams, attempts] = await Promise.all([
      getAll('documents'),
      getAll('exams'),
      getAll('attempts')
    ]);
    const settings = getSettings();
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      documents,
      exams,
      attempts,
      settings: {
        theme: settings.theme,
        aiProvider: settings.aiProvider,
        aiModel: settings.aiModel,
        customBaseUrl: settings.customBaseUrl,
        outputLanguage: settings.outputLanguage
      }
    };
  }

  async function importAll(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid backup file format.');
    }
    if (!Array.isArray(payload.documents) && !Array.isArray(payload.exams) && !Array.isArray(payload.attempts)) {
      throw new Error('Backup file does not contain StudyForge data.');
    }

    const counts = { documents: 0, exams: 0, attempts: 0 };
    if (Array.isArray(payload.documents)) {
      for (const doc of payload.documents) {
        if (doc && doc.id && doc.name && Array.isArray(doc.pages)) {
          await put('documents', doc);
          counts.documents++;
        }
      }
    }
    if (Array.isArray(payload.exams)) {
      for (const ex of payload.exams) {
        if (ex && ex.id && Array.isArray(ex.questions)) {
          await put('exams', ex);
          counts.exams++;
        }
      }
    }
    if (Array.isArray(payload.attempts)) {
      for (const att of payload.attempts) {
        if (att && att.id && att.examId) {
          await put('attempts', att);
          counts.attempts++;
        }
      }
    }
    if (payload.settings && typeof payload.settings === 'object') {
      saveSettings(payload.settings);
    }
    return counts;
  }

  async function clearAllData() {
    await Promise.all(STORES.map((s) => clearStore(s)));
  }

  StudyForge.Storage = {
    uid,
    getSettings,
    saveSettings,
    exportAll,
    importAll,
    clearAllData,
    documents: {
      getAll: () => getAll('documents'),
      get: (id) => getById('documents', id),
      save: (doc) => put('documents', doc),
      delete: (id) => remove('documents', id)
    },
    exams: {
      getAll: () => getAll('exams'),
      get: (id) => getById('exams', id),
      save: (exam) => put('exams', exam),
      delete: (id) => remove('exams', id)
    },
    attempts: {
      getAll: () => getAll('attempts'),
      get: (id) => getById('attempts', id),
      save: (attempt) => put('attempts', attempt),
      delete: (id) => remove('attempts', id)
    }
  };
})(window);
