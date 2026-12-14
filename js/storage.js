(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  const DB_NAME = 'StudyForgeDB';
  const DB_VERSION = 3;
  const STORES = ['documents', 'exams', 'attempts', 'weakSpots', 'occlusionDecks'];
  const SETTINGS_KEY = 'studyforge_settings';
  const STUDY_LOG_KEY = 'studyforge_study_log';
  const EXAM_DATES_KEY = 'studyforge_exam_dates';
  const REMINDER_PREFS_KEY = 'studyforge_reminder_prefs';
  const MATCH_BEST_KEY = 'studyforge_match_best';
  const REPORTS_KEY = 'studyforge_reports';
  const POMODORO_KEY = 'studyforge_pomodoros';
  const FOLDERS_KEY = 'studyforge_folders';
  const TOMBSTONES_KEY = 'studyforge_sync_tombstones';
  const FALLBACK_PREFIX = 'studyforge_store_';

  const BOX_INTERVALS_MS = [
    0,
    12 * 3600 * 1000,       // box 1: 12h
    2 * 24 * 3600 * 1000,   // box 2: 2d
    5 * 24 * 3600 * 1000,   // box 3: 5d
    14 * 24 * 3600 * 1000   // box 4: 14d
  ];

  const DEFAULT_SETTINGS = {
    theme: 'light',
    uiLanguage: 'en',
    dailyGoal: 20,
    soundEnabled: true,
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

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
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

  // ---------- Weak Spots & Spaced Repetition ----------
  async function recordQuestionOutcome(question, isCorrect, meta) {
    if (!question || !question.prompt) return null;
    const keySource = `${String(question.prompt).trim()}|${question.sourceDocName || ''}`;
    const id = `ws_${hashString(keySource)}`;
    const existing = await getById('weakSpots', id);
    const now = Date.now();
    const guessed = Boolean(meta && meta.guessed);

    if (!isCorrect || guessed) {
      const next = Object.assign({}, existing || {}, {
        id,
        question: Object.assign({}, question, { id: question.id || id }),
        sourceDocName: question.sourceDocName || 'Study Notes',
        wrongCount: ((existing && existing.wrongCount) || 0) + (isCorrect ? 0 : 1),
        guessedCount: ((existing && existing.guessedCount) || 0) + (guessed && isCorrect ? 1 : 0),
        rightCount: (existing && existing.rightCount) || 0,
        streak: 0,
        box: 1,
        graduated: false,
        nextReviewAt: isCorrect && guessed ? now + BOX_INTERVALS_MS[1] : now,
        updatedAt: now
      });
      return put('weakSpots', next);
    }

    if (!existing) return null;

    const nextStreak = (existing.streak || 0) + 1;
    const nextBox = Math.min(4, (existing.box || 1) + 1);
    if (nextBox >= 4 && nextStreak >= 2) {
      await remove('weakSpots', id);
      return null;
    }

    const next = Object.assign({}, existing, {
      rightCount: (existing.rightCount || 0) + 1,
      streak: nextStreak,
      box: nextBox,
      graduated: false,
      nextReviewAt: now + BOX_INTERVALS_MS[nextBox],
      updatedAt: now
    });
    return put('weakSpots', next);
  }

  // ---------- Study Streak & Daily Activity Log ----------
  function toLocalDateKey(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getStudyLog() {
    try {
      const raw = global.localStorage.getItem(STUDY_LOG_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function saveStudyLog(logObj) {
    try {
      global.localStorage.setItem(STUDY_LOG_KEY, JSON.stringify(logObj || {}));
    } catch (_err) {
      // Ignore quota errors
    }
  }

  function recordStudyActivity(count) {
    const inc = Math.max(0, Math.round(count || 0));
    if (!inc) return getStudyLog();
    const log = getStudyLog();
    const key = toLocalDateKey(new Date());
    log[key] = (log[key] || 0) + inc;
    saveStudyLog(log);
    return log;
  }

  function getStudyStreakStats(dailyGoal) {
    const goal = Math.max(1, Number(dailyGoal) || getSettings().dailyGoal || 20);
    const log = getStudyLog();
    const today = new Date();
    const todayKey = toLocalDateKey(today);
    const todayCount = log[todayKey] || 0;

    // Last 7 days (oldest -> today)
    const last7Days = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const key = toLocalDateKey(d);
      const count = log[key] || 0;
      last7Days.push({
        dateKey: key,
        dayNum: d.getDate(),
        weekdayIdx: d.getDay(),
        count,
        metGoal: count >= goal
      });
    }

    // Current consecutive streak (active days up to today or yesterday)
    let currentStreak = 0;
    const startOffset = (log[todayKey] || 0) > 0 ? 0 : 1;
    for (let offset = startOffset; offset < 365; offset++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const key = toLocalDateKey(d);
      if ((log[key] || 0) > 0) {
        currentStreak++;
      } else {
        break;
      }
    }

    // Best streak across recorded dates
    const activeDates = Object.keys(log).filter((k) => (log[k] || 0) > 0).sort();
    let bestStreak = 0;
    let run = 0;
    let prevMs = null;
    for (const k of activeDates) {
      const parts = k.split('-').map((n) => parseInt(n, 10));
      const ms = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
      if (prevMs !== null && Math.round((ms - prevMs) / 86400000) === 1) {
        run++;
      } else {
        run = 1;
      }
      if (run > bestStreak) bestStreak = run;
      prevMs = ms;
    }

    return {
      todayCount,
      dailyGoal: goal,
      currentStreak,
      bestStreak,
      last7Days
    };
  }

  function getExamDates() {
    try {
      const raw = global.localStorage.getItem(EXAM_DATES_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function saveExamDates(map) {
    try {
      global.localStorage.setItem(EXAM_DATES_KEY, JSON.stringify(map || {}));
    } catch (_err) {}
    return getExamDates();
  }

  function getReminderPrefs() {
    const defaults = { enabled: false, time: '18:00', passTarget: 80, nickname: '' };
    try {
      const raw = global.localStorage.getItem(REMINDER_PREFS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return Object.assign({}, defaults, parsed && typeof parsed === 'object' ? parsed : {});
    } catch (_err) {
      return defaults;
    }
  }

  function saveReminderPrefs(patch) {
    const next = Object.assign({}, getReminderPrefs(), patch || {});
    try {
      global.localStorage.setItem(REMINDER_PREFS_KEY, JSON.stringify(next));
    } catch (_err) {}
    return next;
  }

  function getMatchBestMs(key) {
    try {
      const raw = global.localStorage.getItem(MATCH_BEST_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed[key] === 'number' ? parsed[key] : null;
    } catch (_err) {
      return null;
    }
  }

  function saveMatchBestMs(key, ms) {
    try {
      const raw = global.localStorage.getItem(MATCH_BEST_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const prev = typeof parsed[key] === 'number' ? parsed[key] : Infinity;
      if (ms < prev) {
        parsed[key] = ms;
        global.localStorage.setItem(MATCH_BEST_KEY, JSON.stringify(parsed));
        return true;
      }
    } catch (_err) {}
    return false;
  }

  function getFolders() {
    try {
      const raw = global.localStorage.getItem(FOLDERS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((f) => f && f.id && f.name)
        .map((f) => ({
          id: String(f.id),
          name: String(f.name).trim(),
          createdAt: Number(f.createdAt) || Date.now(),
          updatedAt: Number(f.updatedAt) || Number(f.createdAt) || Date.now()
        }));
    } catch (_err) {
      return [];
    }
  }

  function saveFolders(folders) {
    const clean = Array.isArray(folders)
      ? folders
          .filter((f) => f && f.id && f.name && String(f.name).trim())
          .map((f) => ({
            id: String(f.id),
            name: String(f.name).trim(),
            createdAt: Number(f.createdAt) || Date.now(),
            updatedAt: Number(f.updatedAt) || Number(f.createdAt) || Date.now()
          }))
      : [];
    try {
      global.localStorage.setItem(FOLDERS_KEY, JSON.stringify(clean));
    } catch (_err) {}
    return clean;
  }

  function emptyTombstones() {
    return { documents: {}, folders: {}, exams: {}, occlusionDecks: {} };
  }

  function getTombstones() {
    const empty = emptyTombstones();
    try {
      const raw = global.localStorage.getItem(TOMBSTONES_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== 'object') return empty;
      const cutoff = Date.now() - 90 * 24 * 3600 * 1000;
      Object.keys(empty).forEach((bucket) => {
        const src = parsed[bucket];
        if (src && typeof src === 'object') {
          Object.entries(src).forEach(([id, ts]) => {
            const num = Number(ts) || 0;
            if (num > cutoff) empty[bucket][id] = num;
          });
        }
      });
      return empty;
    } catch (_err) {
      return empty;
    }
  }

  function saveTombstones(map) {
    const clean = emptyTombstones();
    const cutoff = Date.now() - 90 * 24 * 3600 * 1000;
    if (map && typeof map === 'object') {
      Object.keys(clean).forEach((bucket) => {
        const src = map[bucket];
        if (src && typeof src === 'object') {
          Object.entries(src).forEach(([id, ts]) => {
            const num = Number(ts) || 0;
            if (num > cutoff) clean[bucket][id] = num;
          });
        }
      });
    }
    try {
      global.localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(clean));
    } catch (_err) {}
    return clean;
  }

  function recordTombstone(storeName, id) {
    if (!storeName || !id) return getTombstones();
    const map = getTombstones();
    if (!map[storeName]) map[storeName] = {};
    map[storeName][String(id)] = Date.now();
    return saveTombstones(map);
  }

  function getMatchBestAll() {
    try {
      const raw = global.localStorage.getItem(MATCH_BEST_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  async function exportAll() {
    const [documents, exams, attempts, weakSpots, occlusionDecks] = await Promise.all([
      getAll('documents'),
      getAll('exams'),
      getAll('attempts'),
      getAll('weakSpots'),
      getAll('occlusionDecks')
    ]);
    const settings = getSettings();
    return {
      version: 4,
      exportedAt: new Date().toISOString(),
      documents,
      exams,
      attempts,
      weakSpots,
      occlusionDecks,
      folders: getFolders(),
      tombstones: getTombstones(),
      studyLog: getStudyLog(),
      examDates: getExamDates(),
      matchBest: getMatchBestAll(),
      pomodoros: getPomodoroCount(),
      reminderPrefs: getReminderPrefs(),
      settings: {
        theme: settings.theme,
        uiLanguage: settings.uiLanguage,
        dailyGoal: settings.dailyGoal,
        aiProvider: settings.aiProvider,
        aiModel: settings.aiModel,
        customBaseUrl: settings.customBaseUrl,
        outputLanguage: settings.outputLanguage
      }
    };
  }

  async function replaceFromSyncSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const arrayStores = ['documents', 'exams', 'attempts', 'weakSpots', 'occlusionDecks'];
    for (const storeName of arrayStores) {
      if (!Array.isArray(snapshot[storeName])) continue;
      await clearStore(storeName);
      for (const item of snapshot[storeName]) {
        if (item && item.id) {
          await put(storeName, item);
        }
      }
    }
    if (Array.isArray(snapshot.folders)) saveFolders(snapshot.folders);
    if (snapshot.tombstones && typeof snapshot.tombstones === 'object') saveTombstones(snapshot.tombstones);
    if (snapshot.studyLog && typeof snapshot.studyLog === 'object') saveStudyLog(snapshot.studyLog);
    if (snapshot.examDates && typeof snapshot.examDates === 'object') saveExamDates(snapshot.examDates);
    if (snapshot.reminderPrefs && typeof snapshot.reminderPrefs === 'object') saveReminderPrefs(snapshot.reminderPrefs);
    if (snapshot.matchBest && typeof snapshot.matchBest === 'object') {
      try {
        global.localStorage.setItem(MATCH_BEST_KEY, JSON.stringify(snapshot.matchBest));
      } catch (_err) {}
    }
    if (typeof snapshot.pomodoros === 'number' && snapshot.pomodoros > getPomodoroCount()) {
      try {
        global.localStorage.setItem(POMODORO_KEY, String(snapshot.pomodoros));
      } catch (_err) {}
    }
    return true;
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
    if (Array.isArray(payload.weakSpots)) {
      for (const ws of payload.weakSpots) {
        if (ws && ws.id && ws.question) {
          await put('weakSpots', ws);
        }
      }
    }
    if (Array.isArray(payload.occlusionDecks)) {
      for (const deck of payload.occlusionDecks) {
        if (deck && deck.id && deck.imageDataUrl) {
          await put('occlusionDecks', deck);
        }
      }
    }
    if (Array.isArray(payload.folders)) {
      const existing = getFolders();
      const byId = new Map(existing.map((f) => [f.id, f]));
      for (const f of payload.folders) {
        if (f && f.id && f.name && String(f.name).trim()) {
          byId.set(String(f.id), {
            id: String(f.id),
            name: String(f.name).trim(),
            createdAt: Number(f.createdAt) || Date.now(),
            updatedAt: Number(f.updatedAt) || Number(f.createdAt) || Date.now()
          });
        }
      }
      saveFolders(Array.from(byId.values()));
    }
    if (payload.studyLog && typeof payload.studyLog === 'object') {
      const merged = Object.assign({}, getStudyLog(), payload.studyLog);
      saveStudyLog(merged);
    }
    if (payload.examDates && typeof payload.examDates === 'object') {
      saveExamDates(Object.assign({}, getExamDates(), payload.examDates));
    }
    if (payload.reminderPrefs && typeof payload.reminderPrefs === 'object') {
      saveReminderPrefs(payload.reminderPrefs);
    }
    if (payload.settings && typeof payload.settings === 'object') {
      saveSettings(payload.settings);
    }
    return counts;
  }

  async function clearAllData() {
    await Promise.all(STORES.map((s) => clearStore(s)));
    saveStudyLog({});
    saveExamDates({});
    saveFolders([]);
    saveTombstones({});
  }

  function getReports() {
    try {
      const raw = global.localStorage.getItem(REPORTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function saveReport(entry) {
    const list = getReports();
    list.unshift(Object.assign({ id: uid('rep'), createdAt: Date.now() }, entry || {}));
    try {
      global.localStorage.setItem(REPORTS_KEY, JSON.stringify(list.slice(0, 50)));
    } catch (_err) {}
    return list;
  }

  function getPomodoroCount() {
    try {
      return Math.max(0, parseInt(global.localStorage.getItem(POMODORO_KEY) || '0', 10) || 0);
    } catch (_err) {
      return 0;
    }
  }

  function incrementPomodoroCount() {
    const next = getPomodoroCount() + 1;
    try {
      global.localStorage.setItem(POMODORO_KEY, String(next));
    } catch (_err) {}
    return next;
  }

  StudyForge.Storage = {
    uid,
    getSettings,
    saveSettings,
    exportAll,
    importAll,
    replaceFromSyncSnapshot,
    clearAllData,
    recordQuestionOutcome,
    recordStudyActivity,
    getStudyStreakStats,
    getExamDates,
    saveExamDates,
    getReminderPrefs,
    saveReminderPrefs,
    getMatchBestMs,
    saveMatchBestMs,
    getReports,
    saveReport,
    getPomodoroCount,
    incrementPomodoroCount,
    getFolders,
    saveFolders,
    getTombstones,
    saveTombstones,
    recordTombstone,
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
    },
    weakSpots: {
      getAll: () => getAll('weakSpots'),
      get: (id) => getById('weakSpots', id),
      save: (ws) => put('weakSpots', ws),
      delete: (id) => remove('weakSpots', id),
      clear: () => clearStore('weakSpots')
    },
    occlusionDecks: {
      getAll: () => getAll('occlusionDecks'),
      get: (id) => getById('occlusionDecks', id),
      save: (deck) => put('occlusionDecks', deck),
      delete: (id) => remove('occlusionDecks', id)
    }
  };
})(window);
