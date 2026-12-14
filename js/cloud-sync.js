(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});
  const Storage = StudyForge.Storage;

  const CLOUD_SYNC_KEY = 'studyforge_cloud_sync';
  const GIST_FILENAME = 'parsecstudy-sync-v1.json';
  const GIST_DESCRIPTION = 'ParsecStudy Cloud Sync (Private)';
  const GITHUB_API = 'https://api.github.com';
  const TOKEN_CREATE_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=ParsecStudy%20Cloud%20Sync';

  let inFlightPromise = null;

  const DEFAULT_STATE = {
    token: '',
    username: '',
    avatarUrl: '',
    name: '',
    gistId: '',
    gistUrl: '',
    lastSyncAt: 0,
    lastError: ''
  };

  function getState() {
    try {
      const raw = global.localStorage.getItem(CLOUD_SYNC_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return Object.assign({}, DEFAULT_STATE, parsed && typeof parsed === 'object' ? parsed : {});
    } catch (_err) {
      return Object.assign({}, DEFAULT_STATE);
    }
  }

  function saveState(patch) {
    const next = Object.assign({}, getState(), patch || {});
    try {
      global.localStorage.setItem(CLOUD_SYNC_KEY, JSON.stringify(next));
    } catch (_err) {
      // Ignore storage quota errors
    }
    return next;
  }

  function isSignedIn() {
    const st = getState();
    return Boolean(st.token && st.username);
  }

  async function ghFetch(path, token, opts) {
    const options = opts || {};
    const url = path.startsWith('http') ? path : `${GITHUB_API}${path}`;
    const headers = Object.assign({
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }, options.headers || {});

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    let res;
    try {
      res = await fetch(url, {
        method: options.method || 'GET',
        headers,
        body: options.body || undefined,
        cache: 'no-store'
      });
    } catch (_netErr) {
      throw new Error('Network error reaching GitHub. Check your internet connection.');
    }

    if (!res.ok) {
      let msg = '';
      try {
        const errJson = await res.json();
        msg = errJson && errJson.message ? errJson.message : '';
      } catch (_e) {}

      if (res.status === 401) {
        throw new Error('Invalid or expired GitHub token. Create a new token with the "gist" scope.');
      }
      if (res.status === 403) {
        if (/rate limit/i.test(msg)) {
          throw new Error('GitHub API rate limit reached. Please wait a minute and try again.');
        }
        throw new Error('GitHub rejected the request (ensure your token has the "gist" permission).');
      }
      if (res.status === 404) {
        const err404 = new Error('Sync gist was not found.');
        err404.status = 404;
        throw err404;
      }
      throw new Error(msg ? `GitHub error (${res.status}): ${msg}` : `GitHub request failed (${res.status}).`);
    }

    if (res.status === 204) return null;
    return res.json();
  }

  async function verifyToken(token) {
    const clean = String(token || '').trim();
    if (!clean) throw new Error('Please enter a GitHub token.');
    const user = await ghFetch('/user', clean);
    if (!user || !user.login) {
      throw new Error('Could not verify GitHub user.');
    }
    return {
      login: String(user.login),
      name: user.name ? String(user.name) : String(user.login),
      avatar_url: user.avatar_url ? String(user.avatar_url) : ''
    };
  }

  async function findSyncGist(token) {
    const gists = await ghFetch('/gists?per_page=100', token);
    if (!Array.isArray(gists)) return null;
    const matches = gists.filter((g) => g && g.files && g.files[GIST_FILENAME]);
    if (!matches.length) return null;
    const priv = matches.find((g) => g.public === false);
    return priv || matches[0];
  }

  async function downloadGistPayload(token, gistId) {
    if (!gistId) return null;
    const gist = await ghFetch(`/gists/${encodeURIComponent(gistId)}`, token);
    if (!gist || !gist.files || !gist.files[GIST_FILENAME]) return null;
    const file = gist.files[GIST_FILENAME];
    let rawContent = '';
    if (file.truncated && file.raw_url) {
      const rawRes = await fetch(file.raw_url, { cache: 'no-store' });
      if (!rawRes.ok) {
        throw new Error(`Could not download full sync payload (${rawRes.status}).`);
      }
      rawContent = await rawRes.text();
    } else {
      rawContent = file.content || '';
    }
    if (!String(rawContent).trim()) return null;
    try {
      const parsed = JSON.parse(rawContent);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  async function createSyncGist(token, payload) {
    return ghFetch('/gists', token, {
      method: 'POST',
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify(payload)
          }
        }
      })
    });
  }

  async function uploadSyncGist(token, gistId, payload) {
    return ghFetch(`/gists/${encodeURIComponent(gistId)}`, token, {
      method: 'PATCH',
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify(payload)
          }
        }
      })
    });
  }

  function recordTimestamp(item) {
    if (!item || typeof item !== 'object') return 0;
    return Number(
      item.updatedAt
      || item.uploadedAt
      || item.completedAt
      || item.createdAt
      || item.addedAt
      || 0
    ) || 0;
  }

  function mergeTombstoneBuckets(localT, remoteT) {
    const out = { documents: {}, folders: {}, exams: {}, occlusionDecks: {} };
    const cutoff = Date.now() - 90 * 24 * 3600 * 1000;
    Object.keys(out).forEach((bucket) => {
      const a = (localT && localT[bucket]) || {};
      const b = (remoteT && remoteT[bucket]) || {};
      const allIds = new Set([...Object.keys(a), ...Object.keys(b)]);
      allIds.forEach((id) => {
        const ts = Math.max(Number(a[id]) || 0, Number(b[id]) || 0);
        if (ts > cutoff) out[bucket][id] = ts;
      });
    });
    return out;
  }

  function mergeCollection(localArr, remoteArr, tombMap) {
    const byId = new Map();
    const tombs = tombMap || {};

    const consider = (item) => {
      if (!item || !item.id) return;
      const ts = recordTimestamp(item);
      const deletedAt = Number(tombs[item.id]) || 0;
      if (deletedAt > 0 && deletedAt >= ts) return;

      const prev = byId.get(item.id);
      if (!prev) {
        byId.set(item.id, item);
      } else {
        const prevTs = recordTimestamp(prev);
        if (ts >= prevTs) byId.set(item.id, item);
      }
    };

    (Array.isArray(remoteArr) ? remoteArr : []).forEach(consider);
    (Array.isArray(localArr) ? localArr : []).forEach(consider);
    return Array.from(byId.values());
  }

  function mergeSnapshots(localSnap, remoteSnap) {
    const loc = localSnap && typeof localSnap === 'object' ? localSnap : {};
    const rem = remoteSnap && typeof remoteSnap === 'object' ? remoteSnap : null;
    if (!rem) {
      return Object.assign({}, loc, { version: 4, syncedAt: Date.now() });
    }

    const tombstones = mergeTombstoneBuckets(loc.tombstones, rem.tombstones);
    const documents = mergeCollection(loc.documents, rem.documents, tombstones.documents);
    const folders = mergeCollection(loc.folders, rem.folders, tombstones.folders);
    const exams = mergeCollection(loc.exams, rem.exams, tombstones.exams);
    const attempts = mergeCollection(loc.attempts, rem.attempts, {});
    const weakSpots = mergeCollection(loc.weakSpots, rem.weakSpots, {});
    const occlusionDecks = mergeCollection(loc.occlusionDecks, rem.occlusionDecks, tombstones.occlusionDecks);

    const studyLog = {};
    const lLog = (loc.studyLog && typeof loc.studyLog === 'object') ? loc.studyLog : {};
    const rLog = (rem.studyLog && typeof rem.studyLog === 'object') ? rem.studyLog : {};
    new Set([...Object.keys(lLog), ...Object.keys(rLog)]).forEach((day) => {
      studyLog[day] = Math.max(Number(lLog[day]) || 0, Number(rLog[day]) || 0);
    });

    const examDates = Object.assign(
      {},
      (rem.examDates && typeof rem.examDates === 'object') ? rem.examDates : {},
      (loc.examDates && typeof loc.examDates === 'object') ? loc.examDates : {}
    );

    const matchBest = {};
    const lBest = (loc.matchBest && typeof loc.matchBest === 'object') ? loc.matchBest : {};
    const rBest = (rem.matchBest && typeof rem.matchBest === 'object') ? rem.matchBest : {};
    new Set([...Object.keys(lBest), ...Object.keys(rBest)]).forEach((k) => {
      const lv = typeof lBest[k] === 'number' ? lBest[k] : Infinity;
      const rv = typeof rBest[k] === 'number' ? rBest[k] : Infinity;
      const best = Math.min(lv, rv);
      if (Number.isFinite(best)) matchBest[k] = best;
    });

    const reminderPrefs = Object.assign(
      {},
      (rem.reminderPrefs && typeof rem.reminderPrefs === 'object') ? rem.reminderPrefs : {},
      (loc.reminderPrefs && typeof loc.reminderPrefs === 'object') ? loc.reminderPrefs : {}
    );

    const pomodoros = Math.max(Number(loc.pomodoros) || 0, Number(rem.pomodoros) || 0);

    return {
      version: 4,
      syncedAt: Date.now(),
      exportedAt: new Date().toISOString(),
      documents,
      folders,
      exams,
      attempts,
      weakSpots,
      occlusionDecks,
      tombstones,
      studyLog,
      examDates,
      matchBest,
      reminderPrefs,
      pomodoros
    };
  }

  async function runSyncCycle(st) {
    const localSnap = await Storage.exportAll();
    let gistId = st.gistId || '';
    let gistUrl = st.gistUrl || '';
    let remoteSnap = null;

    if (gistId) {
      try {
        remoteSnap = await downloadGistPayload(st.token, gistId);
      } catch (err) {
        if (err && err.status === 404) {
          gistId = '';
          gistUrl = '';
        } else {
          throw err;
        }
      }
    }

    if (!gistId) {
      const found = await findSyncGist(st.token);
      if (found && found.id) {
        gistId = found.id;
        gistUrl = found.html_url || '';
        remoteSnap = await downloadGistPayload(st.token, gistId);
      }
    }

    const merged = mergeSnapshots(localSnap, remoteSnap);

    if (Storage && typeof Storage.replaceFromSyncSnapshot === 'function') {
      await Storage.replaceFromSyncSnapshot(merged);
    }

    if (!gistId) {
      const created = await createSyncGist(st.token, merged);
      gistId = created && created.id ? created.id : '';
      gistUrl = created && created.html_url ? created.html_url : '';
    } else {
      const updated = await uploadSyncGist(st.token, gistId, merged);
      if (updated && updated.html_url) gistUrl = updated.html_url;
    }

    const nextState = saveState({
      gistId,
      gistUrl,
      lastSyncAt: Date.now(),
      lastError: ''
    });

    return {
      state: nextState,
      counts: {
        documents: merged.documents.length,
        folders: merged.folders.length,
        exams: merged.exams.length
      }
    };
  }

  async function syncNow() {
    if (inFlightPromise) return inFlightPromise;
    const st = getState();
    if (!st.token || !st.username) {
      throw new Error('Not signed in to GitHub Cloud Sync.');
    }

    inFlightPromise = (async () => {
      try {
        return await runSyncCycle(st);
      } catch (err) {
        saveState({ lastError: err && err.message ? err.message : 'Sync failed.' });
        throw err;
      } finally {
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  }

  async function signIn(token) {
    const clean = String(token || '').trim();
    const user = await verifyToken(clean);
    saveState({
      token: clean,
      username: user.login,
      name: user.name,
      avatarUrl: user.avatar_url,
      gistId: '',
      gistUrl: '',
      lastError: ''
    });
    return syncNow();
  }

  function signOut() {
    try {
      global.localStorage.removeItem(CLOUD_SYNC_KEY);
    } catch (_err) {}
    return getState();
  }

  StudyForge.CloudSync = {
    TOKEN_CREATE_URL,
    getState,
    isSignedIn,
    signIn,
    signOut,
    syncNow,
    mergeSnapshots
  };
})(window);
