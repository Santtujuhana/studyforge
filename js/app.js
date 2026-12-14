(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});
  const Storage = StudyForge.Storage;
  const CloudSync = StudyForge.CloudSync;
  const I18n = StudyForge.I18n;
  const PdfParser = StudyForge.PdfParser;
  const OfficeParser = StudyForge.OfficeParser;
  const LocalGen = StudyForge.LocalGenerator;
  const AiGen = StudyForge.AiGenerator;
  const Share = StudyForge.Share;
  const Ocr = StudyForge.Ocr;
  const Occlusion = StudyForge.Occlusion;
  const StudyTools = StudyForge.StudyTools;
  const Polish = StudyForge.Polish;
  const TopicPacks = StudyForge.TopicPacks;
  const SampleData = StudyForge.SampleData;

  const t = (key, vars) => I18n.t(key, vars);

  const state = {
    view: 'library',
    documents: [],
    exams: [],
    attempts: [],
    weakSpots: [],
    occlusionDecks: [],
    rawPdfBuffers: new Map(),
    shareExam: null,
    shareAttempt: null,
    editExam: null,
    editDraftQuestions: [],
    activeOccDeck: null,
    occStudyMode: false,
    reminderDismissed: false,
    skippedPrompts: new Set(),
    reportQuestion: null,
    focusMode: 'study',
    focusRunning: false,
    focusRemainingSec: 25 * 60,
    focusInterval: null,
    ocrTargetDocId: null,
    settings: Storage.getSettings(),
    selectedDocIds: new Set(),
    createSelectedDocIds: new Set(),
    pageRanges: {},
    librarySubjectFilter: 'ALL',
    libraryFolderFilter: 'ALL',
    createFolderFilter: 'ALL',
    librarySearch: '',
    previewDocId: null,
    folders: Storage.getFolders ? Storage.getFolders() : [],
    editingFolderId: null,
    movingDocIds: [],

    // Create config
    mode: 'practice',
    questionCount: 10,
    difficulty: 'medium',
    engine: 'local',

    // Active arena session
    activeExam: null,
    activeIndex: 0,
    answers: {},
    checkedMap: {},
    guessedMap: {},
    hintsShown: {},
    flagged: new Set(),
    sessionStartMs: 0,
    remainingSec: 0,
    timerInterval: null,

    // Active results
    activeAttempt: null,
    activeResultsExam: null,
    reviewFilter: 'all',
    printHideAnswers: false,

    // Active flashcards
    flashcards: [],
    flashcardIdx: 0,
    flashcardFlipped: false,
    flashcardUnmasteredOnly: false,
    handsFreeActive: false,
    handsFreeTimer: null,
    isSpeaking: false,

    // Tap-to-Match game
    matchSession: null,
    matchTimer: null,

    // Cheat Sheet
    cheatSheet: null,
    cheatSheetQuery: ''
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type) {
    const container = $('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type || ''}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s';
      setTimeout(() => toast.remove(), 260);
    }, 3600);
  }

  function trackEvent(eventName, title) {
    try {
      const host = (global.location && global.location.hostname) || '';
      if (!host || host === 'localhost' || host === '127.0.0.1') return;
      if (global.goatcounter && typeof global.goatcounter.count === 'function') {
        global.goatcounter.count({
          path: `event/${eventName}`,
          title: title || eventName,
          event: true
        });
      }
    } catch (_err) {}
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDuration(seconds) {
    const sec = Math.max(0, Math.floor(seconds));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatTypeLabel(type) {
    if (type === 'mcq') return t('typeMcq');
    if (type === 'tf') return t('typeTf');
    if (type === 'fill') return t('typeFill');
    if (type === 'short') return t('typeShort');
    return type;
  }

  function formatDiffLabel(diff) {
    if (diff === 'easy') return t('diffEasy');
    if (diff === 'hard') return t('diffHard');
    if (diff === 'mixed') return t('diffMixed');
    return t('diffMedium');
  }

  function computeGradeLetter(pct) {
    if (pct >= 97) return 'A+';
    if (pct >= 93) return 'A';
    if (pct >= 90) return 'A-';
    if (pct >= 87) return 'B+';
    if (pct >= 83) return 'B';
    if (pct >= 80) return 'B-';
    if (pct >= 77) return 'C+';
    if (pct >= 73) return 'C';
    if (pct >= 70) return 'C-';
    if (pct >= 60) return 'D';
    return 'F';
  }

  // ---------- Theme, Language & Engine UI ----------
  function applyTheme(theme) {
    const th = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', th);
    const lbl = $('theme-toggle-label');
    if (lbl) lbl.textContent = th === 'dark' ? t('lightMode') : t('darkMode');
    const metaTheme = $('meta-theme-color');
    if (metaTheme) metaTheme.setAttribute('content', th === 'dark' ? '#1E1916' : '#FFFFFF');
  }

  function toggleTheme() {
    const next = state.settings.theme === 'dark' ? 'light' : 'dark';
    state.settings = Storage.saveSettings({ theme: next });
    applyTheme(next);
  }

  function applyUiLanguage(lang) {
    const chosen = ['en', 'fi', 'tr', 'sv'].includes(lang) ? lang : 'en';
    I18n.setLanguage(chosen);
    document.querySelectorAll('.lang-btn[data-ui-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.uiLang === chosen);
    });
    applyTheme(state.settings.theme);
    updateEngineBadges();
    updateCreateModeUi();
    renderFocusBarUi();

    const iosBannerText = $('install-banner-text');
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    if (iosBannerText && isIos) {
      iosBannerText.textContent = t('installIosText');
    }

    if (state.view === 'library') renderLibrary();
    else if (state.view === 'create') renderCreateView();
    else if (state.view === 'history') renderHistoryView();
    else if (state.view === 'arena') {
      if (state.activeExam) renderActiveQuestion();
      else if (state.activeAttempt && state.activeResultsExam) renderResultsView();
      else if (state.flashcards.length) renderFlashcards();
      else if (state.matchSession) renderMatchGame();
      else if (state.cheatSheet) renderCheatSheet();
    }
  }

  function isAiConfigured() {
    const s = state.settings;
    if (!s || s.aiProvider === 'none') return false;
    if (s.aiProvider === 'custom') return Boolean((s.customBaseUrl || '').trim());
    return Boolean((s.apiKey || '').trim());
  }

  function updateEngineBadges() {
    const configured = isAiConfigured();
    const dot = $('engine-status-dot');
    const txt = $('engine-status-text');
    const badge = $('ai-badge-status');

    if (configured) {
      const label = state.settings.aiProvider === 'gemini'
        ? 'Gemini AI'
        : state.settings.aiProvider === 'openai'
          ? 'OpenAI'
          : 'Custom AI';
      if (dot) dot.className = 'engine-status-dot ai';
      if (txt) txt.textContent = t('engineAiReady', { label });
      if (badge) {
        badge.textContent = t('readyTag');
        badge.classList.add('ready');
      }
    } else {
      if (dot) dot.className = 'engine-status-dot local';
      if (txt) txt.textContent = t('engineLocalShort');
      if (badge) {
        badge.textContent = t('configureTag');
        badge.classList.remove('ready');
      }
    }
  }

  function stopSpeech() {
    if (state.handsFreeTimer) {
      clearTimeout(state.handsFreeTimer);
      state.handsFreeTimer = null;
    }
    state.handsFreeActive = false;
    state.isSpeaking = false;
    if (global.speechSynthesis && typeof global.speechSynthesis.cancel === 'function') {
      global.speechSynthesis.cancel();
    }
  }

  function stopMatchTimer() {
    if (state.matchTimer) {
      clearInterval(state.matchTimer);
      state.matchTimer = null;
    }
  }

  // ---------- View Navigation ----------
  function switchView(viewName) {
    if (viewName !== 'arena') {
      stopSpeech();
    }
    state.view = viewName;
    document.querySelectorAll('.view').forEach((el) => el.classList.remove('active'));
    const target = $(`view-${viewName}`);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-item, .mobile-nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    if (viewName === 'library') renderLibrary();
    if (viewName === 'create') renderCreateView();
    if (viewName === 'history') renderHistoryView();
    if (viewName === 'arena') renderArenaVisibility();
  }

  function updateStreakSidebarPill() {
    const pill = $('sidebar-streak-pill');
    const txt = $('sidebar-streak-text');
    if (!pill || !txt) return;
    const stats = Storage.getStudyStreakStats(state.settings.dailyGoal);
    if (stats.currentStreak > 0) {
      pill.classList.remove('hidden');
      txt.textContent = t('streakSidebarLabel', { n: stats.currentStreak });
    } else {
      pill.classList.add('hidden');
    }
  }

  // ---------- Data Loading ----------
  async function reloadData() {
    const [docs, exams, attempts, weakSpots, occlusionDecks] = await Promise.all([
      Storage.documents.getAll(),
      Storage.exams.getAll(),
      Storage.attempts.getAll(),
      Storage.weakSpots.getAll(),
      Storage.occlusionDecks.getAll()
    ]);
    state.documents = docs.sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
    state.exams = exams.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    state.attempts = attempts.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    state.weakSpots = weakSpots;
    state.occlusionDecks = occlusionDecks.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    state.folders = Storage.getFolders ? Storage.getFolders() : [];
    if (state.libraryFolderFilter !== 'ALL' && state.libraryFolderFilter !== 'UNFILED' && !state.folders.some((f) => f.id === state.libraryFolderFilter)) {
      state.libraryFolderFilter = 'ALL';
    }
    if (state.createFolderFilter !== 'ALL' && state.createFolderFilter !== 'UNFILED' && !state.folders.some((f) => f.id === state.createFolderFilter)) {
      state.createFolderFilter = 'ALL';
    }

    const docBadge = $('badge-docs');
    if (docBadge) docBadge.textContent = String(state.documents.length);
    updateStreakSidebarPill();
    updateCloudSyncUi();
  }

  let cloudSyncTimer = null;
  let lastAutoSyncMs = 0;

  function formatSyncTimestamp(ts) {
    if (!ts) return t('cloudNeverSynced');
    try {
      return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (_err) {
      return new Date(ts).toLocaleTimeString();
    }
  }

  function updateCloudSyncUi() {
    if (!CloudSync) return;
    const cs = CloudSync.getState();
    const signedIn = Boolean(cs.token && cs.username);

    const sideLbl = $('sidebar-sync-label');
    const sideDot = $('sidebar-sync-dot');
    const mobDot = $('mobile-sync-dot');

    if (sideLbl) {
      sideLbl.textContent = signedIn ? `@${cs.username}` : t('cloudSyncBtn');
    }
    if (sideDot) sideDot.classList.toggle('hidden', !signedIn);
    if (mobDot) mobDot.classList.toggle('hidden', !signedIn);

    const outPanel = $('cloud-signed-out');
    const inPanel = $('cloud-signed-in');
    const outFooter = $('cloud-footer-signed-out');
    const inFooter = $('cloud-footer-signed-in');
    if (outPanel) outPanel.classList.toggle('hidden', signedIn);
    if (inPanel) inPanel.classList.toggle('hidden', !signedIn);
    if (outFooter) outFooter.classList.toggle('hidden', signedIn);
    if (inFooter) inFooter.classList.toggle('hidden', !signedIn);

    if (signedIn) {
      const avatar = $('cloud-avatar-img');
      if (avatar) {
        if (cs.avatarUrl) {
          avatar.src = cs.avatarUrl;
          avatar.classList.remove('hidden');
        } else {
          avatar.classList.add('hidden');
        }
      }
      const userEl = $('cloud-connected-user');
      if (userEl) userEl.textContent = t('cloudConnectedAs', { user: cs.username });
      const lastEl = $('cloud-last-synced');
      if (lastEl) lastEl.textContent = t('cloudLastSynced', { time: formatSyncTimestamp(cs.lastSyncAt) });
      const statsEl = $('cloud-sync-stats');
      if (statsEl) {
        statsEl.textContent = t('cloudStatsSummary', {
          docs: state.documents.length,
          folders: state.folders.length,
          exams: state.exams.length
        });
      }
      const gistLink = $('cloud-gist-link');
      if (gistLink) {
        if (cs.gistUrl) {
          gistLink.href = cs.gistUrl;
          gistLink.classList.remove('hidden');
        } else {
          gistLink.classList.add('hidden');
        }
      }
    }
  }

  function openCloudSyncModal() {
    if (!CloudSync) return;
    const errOut = $('cloud-sync-error');
    const errIn = $('cloud-signed-in-error');
    if (errOut) { errOut.textContent = ''; errOut.classList.add('hidden'); }
    if (errIn) { errIn.textContent = ''; errIn.classList.add('hidden'); }
    const tokenInp = $('cloud-token-input');
    if (tokenInp && !CloudSync.isSignedIn()) {
      tokenInp.value = '';
      tokenInp.type = 'password';
      const togBtn = $('btn-toggle-cloud-token');
      if (togBtn) togBtn.textContent = t('showBtn');
    }
    updateCloudSyncUi();
    openModal('modal-cloud-sync');
  }

  async function runCloudSync(opts) {
    if (!CloudSync || !CloudSync.isSignedIn()) return null;
    const quiet = Boolean(opts && opts.quiet);
    const errIn = $('cloud-signed-in-error');
    if (errIn && !quiet) {
      errIn.textContent = '';
      errIn.classList.add('hidden');
    }
    try {
      const result = await CloudSync.syncNow();
      lastAutoSyncMs = Date.now();
      await reloadData();
      if (state.view === 'library') renderLibrary();
      else if (state.view === 'create') renderCreateView();
      else if (state.view === 'history') renderHistoryView();
      updateCloudSyncUi();
      if (!quiet) {
        showToast(t('toastCloudSynced', {
          docs: result.counts.documents,
          folders: result.counts.folders
        }), 'success');
      }
      return result;
    } catch (err) {
      updateCloudSyncUi();
      if (!quiet) {
        if (errIn) {
          errIn.textContent = err && err.message ? err.message : 'Sync failed.';
          errIn.classList.remove('hidden');
        }
        showToast(err && err.message ? err.message : 'Sync failed.', 'error');
      }
      return null;
    }
  }

  function scheduleCloudSync(delayMs) {
    if (!CloudSync || !CloudSync.isSignedIn()) return;
    if (global.navigator && global.navigator.onLine === false) return;
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
      cloudSyncTimer = null;
      runCloudSync({ quiet: true });
    }, typeof delayMs === 'number' ? delayMs : 2200);
  }

  // ---------- Library, Readiness, Reminders & Occlusion Decks ----------
  function openSourceContextModal(docName, pageNum, snippet) {
    const doc = state.documents.find((d) => d.name === docName);
    const metaEl = $('source-context-meta');
    const bodyEl = $('source-context-body');
    if (metaEl) metaEl.textContent = `${docName || 'Study Notes'} · ${t('pageLabel')} ${pageNum || 1}`;
    if (!bodyEl) return;

    const page = doc && Array.isArray(doc.pages)
      ? (doc.pages.find((p) => Number(p.pageNum) === Number(pageNum)) || doc.pages[0])
      : null;

    if (!page || !page.text) {
      bodyEl.innerHTML = `<span class="source-highlight">${escapeHtml(snippet || '')}</span>`;
      openModal('modal-source-context');
      return;
    }

    const rawText = page.text;
    const targetNeedle = String(snippet || '').replace(/\s+/g, ' ').trim();
    const tokens = targetNeedle.split(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+/).filter((w) => w.length >= 4);
    const lines = rawText.split('\n');

    let bestLineIdx = -1;
    let bestHits = 0;
    if (tokens.length) {
      lines.forEach((line, idx) => {
        const lower = line.toLowerCase();
        let hits = 0;
        for (const tok of tokens) {
          if (lower.includes(tok.toLowerCase())) hits++;
        }
        if (hits > bestHits) {
          bestHits = hits;
          bestLineIdx = idx;
        }
      });
    }

    bodyEl.innerHTML = lines.map((line, idx) => (
      idx === bestLineIdx && bestHits >= 2
        ? `<mark class="source-highlight">${escapeHtml(line)}</mark>`
        : escapeHtml(line)
    )).join('\n');
    openModal('modal-source-context');
  }

  function openFormulaSheetModal(docs, pageFilters) {
    const bodyEl = $('formula-sheet-body');
    if (!bodyEl) return;
    const formulas = StudyTools.extractFormulas(docs || state.documents, pageFilters || {});
    if (!formulas.length) {
      bodyEl.innerHTML = `<div class="helper-text" style="margin:0;">${escapeHtml(t('noFormulasNote'))}</div>`;
    } else {
      bodyEl.innerHTML = formulas.map((f) => `
        <div class="cs-formula-item">
          <div style="font-weight:600;">${escapeHtml(f.text)}</div>
          <div class="subtitle" style="font-size:0.74rem;margin-top:3px;">${escapeHtml(f.docName)} · ${escapeHtml(t('pageLabel'))} ${f.pageNum}</div>
        </div>
      `).join('');
    }
    openModal('modal-formula-sheet');
  }

  async function startCramSessionForSubject(subj) {
    const subjLower = (subj || '').trim().toLowerCase();
    const subjDocs = state.documents.filter((d) => (d.subject || '').trim().toLowerCase() === subjLower);
    const subjDocNames = new Set(subjDocs.map((d) => d.name));
    const dueWeak = state.weakSpots
      .filter((w) => subjDocNames.has(w.sourceDocName) || (subjLower && (w.sourceDocName || '').toLowerCase().includes(subjLower)))
      .slice(0, 6)
      .map((w) => Object.assign({}, w.question));

    let fresh = [];
    if (subjDocs.length) {
      const targetFresh = Math.max(4, 10 - dueWeak.length);
      fresh = LocalGen.generateQuestions(subjDocs, {
        count: targetFresh,
        difficulty: 'mixed',
        types: ['mcq', 'tf', 'fill'],
        pageFilters: {},
        language: state.settings.outputLanguage || 'auto'
      });
    }

    const combined = [];
    const seenPrompt = new Set();
    for (const q of [...dueWeak, ...fresh]) {
      const k = (q.prompt || '').toLowerCase().trim();
      if (!k || seenPrompt.has(k)) continue;
      seenPrompt.add(k);
      combined.push(q);
    }

    if (!combined.length) {
      showToast(t('toastSelectPdfFirst'), 'warning');
      return;
    }

    const cramExam = {
      id: Storage.uid('exm'),
      title: `${subj} — ${t('startCramBtn')}`,
      mode: 'practice',
      engine: 'local',
      sourceDocIds: subjDocs.map((d) => d.id),
      sourceDocNames: subjDocs.map((d) => d.name),
      config: { count: combined.length, difficulty: 'mixed', types: ['mcq', 'tf', 'fill'], timeLimitMin: 0 },
      questions: combined.slice(0, 12),
      createdAt: Date.now(),
      status: 'in_progress',
      savedState: null
    };
    await Storage.exams.save(cramExam);
    await reloadData();
    startExamSession(cramExam);
    switchView('arena');
    trackEvent('started-cram', 'Started Daily Cram');
  }

  function renderStudyReminderBanner(readinessItems) {
    const banner = $('study-reminder-banner');
    if (!banner) return;
    const prefs = Storage.getReminderPrefs();
    const stats = Storage.getStudyStreakStats(state.settings.dailyGoal);
    const upcoming = (readinessItems || []).find((r) => r.diffDays !== null && r.diffDays >= 0);

    if (state.reminderDismissed || !upcoming || !prefs.enabled || stats.todayCount >= stats.dailyGoal) {
      banner.classList.add('hidden');
      return;
    }

    state.reminderTargetSubject = upcoming.subject;
    $('reminder-banner-title').textContent = t('reminderDueTitle', { subj: upcoming.subject, n: upcoming.diffDays });
    $('reminder-banner-text').textContent = t('reminderDueText', {
      q: upcoming.dailyTarget,
      m: upcoming.masteryPct,
      t: upcoming.passTarget
    });
    banner.classList.remove('hidden');

    // Optional browser notification once per day when user opted in and tab time reached
    if (
      typeof global.Notification === 'function' &&
      global.Notification.permission === 'granted' &&
      prefs.time
    ) {
      const [hh, mm] = prefs.time.split(':').map((n) => parseInt(n, 10) || 0);
      const now = new Date();
      const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      const pastReminderTime = now.getHours() > hh || (now.getHours() === hh && now.getMinutes() >= mm);
      if (pastReminderTime && global.localStorage.getItem('studyforge_notified_day') !== todayKey) {
        global.localStorage.setItem('studyforge_notified_day', todayKey);
        try {
          new global.Notification($('reminder-banner-title').textContent, {
            body: $('reminder-banner-text').textContent,
            icon: 'icons/icon-192.png'
          });
        } catch (_err) {}
      }
    }
  }

  function renderExamCountdownBar() {
    const bar = $('exam-countdown-bar');
    if (!bar) return;
    const dates = Storage.getExamDates();
    const prefs = Storage.getReminderPrefs();
    const entries = Object.entries(dates).filter(([, dateStr]) => Boolean(dateStr));
    if (!entries.length) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      renderStudyReminderBanner([]);
      return;
    }

    const items = entries
      .map(([subj, dateStr]) => StudyTools.computeSubjectReadiness(subj, state.documents, state.attempts, state.weakSpots, dateStr, prefs.passTarget))
      .filter((r) => r.diffDays !== null)
      .sort((a, b) => a.diffDays - b.diffDays);

    if (!items.length) {
      bar.classList.add('hidden');
      renderStudyReminderBanner([]);
      return;
    }

    bar.classList.remove('hidden');
    bar.innerHTML = items.map((r) => {
      const cls = r.diffDays <= 2 && r.diffDays >= 0 ? 'urgent' : (r.diffDays <= 7 && r.diffDays >= 0 ? 'soon' : '');
      const daysText = r.diffDays === 0 ? t('examToday') : (r.diffDays < 0 ? t('examPassed') : t('daysLeft', { n: r.diffDays }));
      const passReached = r.remainingPct === 0;
      const gapMsg = passReached
        ? t('readinessGapZero')
        : t('readinessGapLeft', { gap: r.remainingPct, t: r.passTarget, q: r.estQuestionsLeft });

      return `
        <div class="readiness-card ${cls}">
          <div class="readiness-head">
            <strong style="font-size:0.95rem;">📅 ${escapeHtml(r.subject)}</strong>
            <button type="button" class="countdown-pill ${cls}" data-countdown-subj="${escapeHtml(r.subject)}">${escapeHtml(daysText)} · ${escapeHtml(t('dailyRec', { n: r.dailyTarget }))}</button>
          </div>
          <div class="readiness-stats">
            <span>${escapeHtml(t('readinessTitle'))}: <strong>${r.masteryPct}%</strong></span>
            <span>${escapeHtml(t('readinessGoalLabel', { t: r.passTarget }))}</span>
          </div>
          <div class="readiness-bar">
            <div class="readiness-bar-fill ${passReached ? 'pass' : ''}" style="width:${r.masteryPct}%"></div>
            <div class="readiness-target-mark" style="left:${r.passTarget}%"></div>
          </div>
          <div style="font-size:0.78rem;color:var(--text-subtle);">${escapeHtml(gapMsg)}</div>
          <div class="inline-actions wrap" style="margin-top:2px;">
            <button type="button" class="btn btn-primary btn-xs btn-start-cram" data-subj="${escapeHtml(r.subject)}">${escapeHtml(t('startCramBtn'))}</button>
            <button type="button" class="btn btn-secondary btn-xs btn-dl-ics" data-subj="${escapeHtml(r.subject)}" data-date="${escapeHtml(r.examDateStr)}" data-daily="${r.dailyTarget}">${escapeHtml(t('addCalendarBtn'))}</button>
          </div>
        </div>
      `;
    }).join('');

    bar.querySelectorAll('[data-countdown-subj]').forEach((btn) => {
      btn.addEventListener('click', openExamDatesModal);
    });
    bar.querySelectorAll('.btn-start-cram').forEach((btn) => {
      btn.addEventListener('click', () => startCramSessionForSubject(btn.dataset.subj));
    });
    bar.querySelectorAll('.btn-dl-ics').forEach((btn) => {
      btn.addEventListener('click', () => {
        StudyTools.downloadStudyRemindersIcs(btn.dataset.subj, btn.dataset.date, prefs.time, parseInt(btn.dataset.daily, 10) || 10, I18n.getLanguage());
        showToast(t('toastIcsExported'), 'success');
      });
    });

    renderStudyReminderBanner(items);
  }

  function renderOcclusionDecksSection() {
    const sec = $('occlusion-decks-section');
    if (!sec) return;
    if (!state.occlusionDecks.length) {
      sec.classList.add('hidden');
      sec.innerHTML = '';
      return;
    }
    sec.classList.remove('hidden');
    sec.innerHTML = `
      <div class="card-header" style="margin-bottom:12px;">
        <h2>${escapeHtml(t('occSavedTitle'))}</h2>
      </div>
      <div class="doc-grid">
        ${state.occlusionDecks.map((d) => `
          <article class="doc-card">
            <div class="doc-card-top">
              <span class="doc-title">${escapeHtml(d.title || 'Diagram')}</span>
              <span class="subject-badge">${escapeHtml(t('occBoxesCount', { n: (d.boxes || []).length }))}</span>
            </div>
            <img src="${d.imageDataUrl}" alt="${escapeHtml(d.title || 'Diagram')}" style="width:100%;max-height:130px;object-fit:cover;border-radius:var(--radius-sm);border:1px solid var(--border);" />
            <div class="doc-card-actions">
              <button class="btn btn-primary btn-xs btn-occ-study" data-id="${escapeHtml(d.id)}">${escapeHtml(t('occStudyBtn'))}</button>
              <div class="inline-actions">
                <button class="btn btn-secondary btn-xs btn-occ-edit" data-id="${escapeHtml(d.id)}">${escapeHtml(t('occEditBtn'))}</button>
                <button class="btn btn-ghost btn-xs btn-occ-del" data-id="${escapeHtml(d.id)}">&times;</button>
              </div>
            </div>
          </article>
        `).join('')}
      </div>
    `;

    sec.querySelectorAll('.btn-occ-study').forEach((btn) => {
      btn.addEventListener('click', () => openOcclusionModal(btn.dataset.id, true));
    });
    sec.querySelectorAll('.btn-occ-edit').forEach((btn) => {
      btn.addEventListener('click', () => openOcclusionModal(btn.dataset.id, false));
    });
    sec.querySelectorAll('.btn-occ-del').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const deckId = btn.dataset.id;
        await Storage.occlusionDecks.delete(deckId);
        if (Storage.recordTombstone) Storage.recordTombstone('occlusionDecks', deckId);
        await reloadData();
        renderOcclusionDecksSection();
        scheduleCloudSync();
      });
    });
  }

  function getFolderById(id) {
    if (!id) return null;
    return state.folders.find((f) => f.id === id) || null;
  }

  function createOrFindFolder(name) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const existing = state.folders.find((f) => f.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const now = Date.now();
    const nextFolder = {
      id: Storage.uid('fld'),
      name: clean,
      createdAt: now,
      updatedAt: now
    };
    state.folders = Storage.saveFolders(state.folders.concat([nextFolder]));
    scheduleCloudSync();
    return nextFolder;
  }

  function renameFolder(id, newName) {
    const clean = String(newName || '').trim();
    if (!clean) return false;
    state.folders = Storage.saveFolders(
      state.folders.map((f) => (f.id === id ? Object.assign({}, f, { name: clean, updatedAt: Date.now() }) : f))
    );
    scheduleCloudSync();
    return true;
  }

  async function deleteFolder(id) {
    const folder = getFolderById(id);
    if (!folder) return;
    if (!global.confirm(t('confirmDeleteFolder', { name: folder.name }))) return;

    const affected = state.documents.filter((d) => d.folderId === id);
    for (const doc of affected) {
      doc.folderId = null;
      doc.updatedAt = Date.now();
      await Storage.documents.save(doc);
    }

    state.folders = Storage.saveFolders(state.folders.filter((f) => f.id !== id));
    if (Storage.recordTombstone) Storage.recordTombstone('folders', id);
    if (state.libraryFolderFilter === id) state.libraryFolderFilter = 'ALL';
    if (state.createFolderFilter === id) state.createFolderFilter = 'ALL';
    await reloadData();
    renderLibrary();
    if (state.view === 'create') renderCreateView();
    showToast(t('toastFolderDeleted'), 'success');
    scheduleCloudSync();
  }

  async function moveDocumentsToFolder(docIds, targetFolderId, silent) {
    const ids = Array.isArray(docIds) ? docIds.filter(Boolean) : [];
    if (!ids.length) return;
    const targetFolder = targetFolderId ? getFolderById(targetFolderId) : null;
    const finalFolderId = targetFolder ? targetFolder.id : null;

    let updated = 0;
    for (const id of ids) {
      const doc = state.documents.find((d) => d.id === id);
      if (!doc) continue;
      doc.folderId = finalFolderId;
      doc.updatedAt = Date.now();
      await Storage.documents.save(doc);
      updated++;
    }

    if (updated > 0) {
      await reloadData();
      renderLibrary();
      if (state.view === 'create') renderCreateView();
      scheduleCloudSync();
      if (!silent) {
        showToast(
          targetFolder ? t('toastMovedToFolder', { name: targetFolder.name }) : t('toastMovedUnfiled'),
          'success'
        );
      }
    }
  }

  function openFolderEditModal(folderId) {
    state.editingFolderId = folderId || null;
    const titleEl = $('modal-folder-edit-title');
    const inp = $('folder-name-input');
    const existing = folderId ? getFolderById(folderId) : null;
    if (titleEl) {
      titleEl.textContent = existing ? t('folderModalRenameTitle') : t('folderModalNewTitle');
    }
    if (inp) {
      inp.value = existing ? existing.name : '';
    }
    openModal('modal-folder-edit');
    if (inp) setTimeout(() => inp.focus(), 40);
  }

  function openMoveFolderModal(docIds) {
    const ids = Array.isArray(docIds) ? docIds.filter(Boolean) : [];
    if (!ids.length) return;
    state.movingDocIds = ids;

    const sub = $('move-folder-subtitle');
    if (sub) {
      if (ids.length === 1) {
        const doc = state.documents.find((d) => d.id === ids[0]);
        sub.textContent = t('moveModalSingle', { name: doc ? doc.name : 'Document' });
      } else {
        sub.textContent = t('moveModalBulk', { n: ids.length });
      }
    }

    const inp = $('move-new-folder-input');
    if (inp) inp.value = '';

    const activeFolders = new Set(
      ids
        .map((id) => state.documents.find((d) => d.id === id))
        .filter(Boolean)
        .map((d) => (d.folderId && getFolderById(d.folderId) ? d.folderId : '__UNFILED__'))
    );
    const singleCurrent = activeFolders.size === 1 ? Array.from(activeFolders)[0] : null;

    const counts = new Map();
    let unfiledCount = 0;
    for (const d of state.documents) {
      if (d.folderId && getFolderById(d.folderId)) {
        counts.set(d.folderId, (counts.get(d.folderId) || 0) + 1);
      } else {
        unfiledCount++;
      }
    }

    const optsEl = $('move-folder-options');
    if (optsEl) {
      const folderButtons = state.folders.map((f) => {
        const isCur = singleCurrent === f.id;
        return `
          <button type="button" class="move-folder-option ${isCur ? 'current' : ''}" data-move-target="${escapeHtml(f.id)}">
            <span>📁 ${escapeHtml(f.name)}</span>
            <span class="folder-count">${counts.get(f.id) || 0}${isCur ? ' ✓' : ''}</span>
          </button>
        `;
      }).join('');

      const unfiledIsCur = singleCurrent === '__UNFILED__';
      optsEl.innerHTML = `
        <button type="button" class="move-folder-option ${unfiledIsCur ? 'current' : ''}" data-move-target="">
          <span>📄 ${escapeHtml(t('unfiledFolder'))}</span>
          <span class="folder-count">${unfiledCount}${unfiledIsCur ? ' ✓' : ''}</span>
        </button>
        ${folderButtons}
      `;

      optsEl.querySelectorAll('[data-move-target]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const targetId = btn.dataset.moveTarget || null;
          const targetIds = state.movingDocIds.slice();
          closeAllModals();
          await moveDocumentsToFolder(targetIds, targetId);
        });
      });
    }

    openModal('modal-move-folder');
  }

  function renderLibraryFoldersBar() {
    const bar = $('library-folders-bar');
    const list = $('library-folder-list');
    if (!bar || !list) return;

    const hasContent = state.documents.length > 0 || state.folders.length > 0;
    bar.classList.toggle('hidden', !hasContent);
    if (!hasContent) return;

    const counts = new Map();
    let unfiledCount = 0;
    for (const d of state.documents) {
      if (d.folderId && getFolderById(d.folderId)) {
        counts.set(d.folderId, (counts.get(d.folderId) || 0) + 1);
      } else {
        unfiledCount++;
      }
    }

    const allBtn = `
      <div class="folder-chip ${state.libraryFolderFilter === 'ALL' ? 'active' : ''}" role="button" tabindex="0" data-folder-filter="ALL">
        <span>📚</span>
        <span class="folder-chip-name">${escapeHtml(t('allDocsFolder'))}</span>
        <span class="folder-count">${state.documents.length}</span>
      </div>
    `;

    const unfiledBtn = state.folders.length > 0 ? `
      <div class="folder-chip ${state.libraryFolderFilter === 'UNFILED' ? 'active' : ''}" role="button" tabindex="0" data-folder-filter="UNFILED" data-drop-folder="">
        <span>📄</span>
        <span class="folder-chip-name">${escapeHtml(t('unfiledFolder'))}</span>
        <span class="folder-count">${unfiledCount}</span>
      </div>
    ` : '';

    const folderChips = state.folders.map((f) => {
      const isAct = state.libraryFolderFilter === f.id;
      return `
        <div class="folder-chip ${isAct ? 'active' : ''}" role="button" tabindex="0" data-folder-filter="${escapeHtml(f.id)}" data-drop-folder="${escapeHtml(f.id)}">
          <span>📁</span>
          <span class="folder-chip-name">${escapeHtml(f.name)}</span>
          <span class="folder-count">${counts.get(f.id) || 0}</span>
          <span class="folder-chip-actions">
            <button type="button" class="folder-mini-btn btn-rename-folder" data-folder-id="${escapeHtml(f.id)}" title="${escapeHtml(t('folderModalRenameTitle'))}">✎</button>
            <button type="button" class="folder-mini-btn btn-delete-folder" data-folder-id="${escapeHtml(f.id)}" title="Delete">&times;</button>
          </span>
        </div>
      `;
    }).join('');

    list.innerHTML = `${allBtn}${unfiledBtn}${folderChips}`;

    list.querySelectorAll('[data-folder-filter]').forEach((chip) => {
      const activate = () => {
        state.libraryFolderFilter = chip.dataset.folderFilter;
        renderLibrary();
      };
      chip.addEventListener('click', (e) => {
        if (e.target.closest('.folder-chip-actions')) return;
        activate();
      });
      chip.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('.folder-chip-actions')) {
          e.preventDefault();
          activate();
        }
      });

      if (chip.hasAttribute('data-drop-folder')) {
        chip.addEventListener('dragover', (e) => {
          e.preventDefault();
          chip.classList.add('drop-target');
        });
        chip.addEventListener('dragleave', () => {
          chip.classList.remove('drop-target');
        });
        chip.addEventListener('drop', async (e) => {
          e.preventDefault();
          chip.classList.remove('drop-target');
          const draggedId = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
          if (!draggedId) return;
          const targetFolderId = chip.dataset.dropFolder || null;
          const moveIds = state.selectedDocIds.has(draggedId) && state.selectedDocIds.size > 1
            ? Array.from(state.selectedDocIds)
            : [draggedId];
          await moveDocumentsToFolder(moveIds, targetFolderId);
        });
      }
    });

    list.querySelectorAll('.btn-rename-folder').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openFolderEditModal(btn.dataset.folderId);
      });
    });

    list.querySelectorAll('.btn-delete-folder').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await deleteFolder(btn.dataset.folderId);
      });
    });
  }

  function renderLibrary() {
    const welcome = $('welcome-guide-card');
    if (welcome) {
      const dismissed = global.localStorage.getItem('studyforge_welcome_dismissed') === '1';
      welcome.classList.toggle('hidden', dismissed);
    }
    renderExamCountdownBar();
    renderOcclusionDecksSection();
    renderLibraryFoldersBar();
    const grid = $('doc-grid');
    const empty = $('library-empty');
    const pillsWrap = $('subject-filter-pills');
    const toolbar = $('library-toolbar');
    const createBtn = $('btn-create-from-selected');
    const createLbl = $('create-selected-label');
    const moveBtn = $('btn-move-selected');
    const moveLbl = $('move-selected-label');

    const folderScopedDocs = state.documents.filter((d) => {
      if (state.libraryFolderFilter === 'ALL') return true;
      const validFolder = d.folderId && getFolderById(d.folderId);
      if (state.libraryFolderFilter === 'UNFILED') return !validFolder;
      return d.folderId === state.libraryFolderFilter;
    });

    const subjects = ['ALL'];
    const seenSub = new Set();
    for (const d of folderScopedDocs) {
      const sub = (d.subject || 'General').trim();
      if (!seenSub.has(sub.toLowerCase())) {
        seenSub.add(sub.toLowerCase());
        subjects.push(sub);
      }
    }
    if (state.librarySubjectFilter !== 'ALL' && !subjects.includes(state.librarySubjectFilter)) {
      state.librarySubjectFilter = 'ALL';
    }

    pillsWrap.innerHTML = subjects.map((s) => {
      const label = s === 'ALL' ? t('allSubjects') : escapeHtml(s);
      const active = state.librarySubjectFilter === s ? 'active' : '';
      return `<button class="pill ${active}" data-subject="${escapeHtml(s)}">${label}</button>`;
    }).join('');

    pillsWrap.querySelectorAll('.pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.librarySubjectFilter = btn.dataset.subject;
        renderLibrary();
      });
    });

    const query = state.librarySearch.trim().toLowerCase();
    const filtered = folderScopedDocs.filter((d) => {
      const sub = (d.subject || 'General').trim();
      if (state.librarySubjectFilter !== 'ALL' && sub !== state.librarySubjectFilter) return false;
      if (query) {
        const hay = `${d.name} ${sub} ${(d.topics || []).join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    toolbar.classList.toggle('hidden', state.documents.length === 0);
    empty.classList.toggle('hidden', state.documents.length > 0);
    grid.classList.toggle('hidden', state.documents.length === 0);

    const validIds = new Set(state.documents.map((d) => d.id));
    for (const id of Array.from(state.selectedDocIds)) {
      if (!validIds.has(id)) state.selectedDocIds.delete(id);
    }

    if (state.selectedDocIds.size > 0) {
      createBtn.classList.remove('hidden');
      if (createLbl) createLbl.textContent = t('createSelected', { n: state.selectedDocIds.size });
      if (moveBtn) moveBtn.classList.remove('hidden');
      if (moveLbl) moveLbl.textContent = t('moveSelectedBtn', { n: state.selectedDocIds.size });
    } else {
      createBtn.classList.add('hidden');
      if (moveBtn) moveBtn.classList.add('hidden');
    }

    if (!filtered.length && state.documents.length > 0) {
      const emptyMsg = !query && state.libraryFolderFilter !== 'ALL' && folderScopedDocs.length === 0
        ? t('emptyFolderText')
        : t('noMatchingDocs');
      grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    grid.innerHTML = filtered.map((doc) => {
      const isSelected = state.selectedDocIds.has(doc.id);
      const docFolder = getFolderById(doc.folderId);
      const topicsHtml = (doc.topics || []).slice(0, 4).map((tp) => `<span class="topic-chip">${escapeHtml(tp)}</span>`).join('');
      const warnHtml = doc.warning === 'SCANNED_PDF'
        ? `<div class="topic-chip" style="background:var(--warning-soft);color:var(--warning-ink);">${escapeHtml(t('scannedWarning'))}</div>`
        : '';
      const pageLabel = doc.pageCount === 1 ? t('pageWord') : t('pagesWord');

      return `
        <article class="doc-card ${isSelected ? 'selected' : ''}" data-doc-id="${escapeHtml(doc.id)}" draggable="true">
          <div class="doc-card-top">
            <label class="doc-checkbox-wrap">
              <input type="checkbox" class="doc-select-cb" data-id="${escapeHtml(doc.id)}" ${isSelected ? 'checked' : ''} />
              <span class="doc-title">${escapeHtml(doc.name)}</span>
            </label>
            <div class="doc-badges-row">
              ${docFolder ? `<span class="folder-badge">📁 ${escapeHtml(docFolder.name)}</span>` : ''}
              <span class="subject-badge">${escapeHtml(doc.subject || 'General')}</span>
            </div>
          </div>
          <div class="doc-meta">
            <span>${doc.pageCount || 1} ${escapeHtml(pageLabel)}</span>
            <span>${(doc.wordCount || 0).toLocaleString()} ${escapeHtml(t('wordsWord'))}</span>
            <span>${formatBytes(doc.fileSize)}</span>
          </div>
          <div class="doc-topics">${warnHtml}${topicsHtml || `<span class="topic-chip">${escapeHtml(t('readyForStudy'))}</span>`}</div>
          <div class="doc-card-actions">
            <div class="inline-actions">
              <button class="btn btn-ghost btn-xs btn-preview-doc" data-id="${escapeHtml(doc.id)}">${escapeHtml(t('previewBtn'))}</button>
              <button class="btn btn-ghost btn-xs btn-move-doc" data-id="${escapeHtml(doc.id)}">📁 ${escapeHtml(t('moveBtn'))}</button>
              ${doc.warning === 'SCANNED_PDF' ? `<button class="btn btn-secondary btn-xs btn-ocr-doc" data-id="${escapeHtml(doc.id)}">OCR</button>` : ''}
            </div>
            <div class="inline-actions">
              <button class="btn btn-secondary btn-xs btn-quick-quiz" data-id="${escapeHtml(doc.id)}">${escapeHtml(t('makeTestBtn'))}</button>
              <button class="btn btn-ghost btn-xs btn-delete-doc" data-id="${escapeHtml(doc.id)}" title="Delete">&times;</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('.doc-select-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedDocIds.add(cb.dataset.id);
        else state.selectedDocIds.delete(cb.dataset.id);
        renderLibrary();
      });
    });

    grid.querySelectorAll('.doc-card').forEach((card) => {
      card.addEventListener('dragstart', (e) => {
        card.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', card.dataset.docId);
        }
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
      });
    });

    grid.querySelectorAll('.btn-preview-doc').forEach((btn) => {
      btn.addEventListener('click', () => openDocPreview(btn.dataset.id));
    });

    grid.querySelectorAll('.btn-move-doc').forEach((btn) => {
      btn.addEventListener('click', () => openMoveFolderModal([btn.dataset.id]));
    });

    grid.querySelectorAll('.btn-ocr-doc').forEach((btn) => {
      btn.addEventListener('click', () => triggerOcrForDocId(btn.dataset.id));
    });

    grid.querySelectorAll('.btn-quick-quiz').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.createSelectedDocIds = new Set([btn.dataset.id]);
        suggestExamTitle();
        switchView('create');
      });
    });

    grid.querySelectorAll('.btn-delete-doc').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await deleteDocument(btn.dataset.id);
      });
    });
  }

  async function deleteDocument(id) {
    await Storage.documents.delete(id);
    if (Storage.recordTombstone) Storage.recordTombstone('documents', id);
    state.selectedDocIds.delete(id);
    state.createSelectedDocIds.delete(id);
    await reloadData();
    renderLibrary();
    showToast(t('toastDocRemoved'), 'success');
    scheduleCloudSync();
  }

  async function handleFileUploads(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const subjectVal = ($('upload-subject-input').value || '').trim() || 'General';
    const progressWrap = $('upload-progress');
    const progressFill = $('upload-progress-fill');
    const progressText = $('upload-progress-text');

    progressWrap.classList.remove('hidden');
    let added = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const lowerName = (file.name || '').toLowerCase();
      try {
        if (lowerName.endsWith('.json')) {
          const text = await file.text();
          const sharedExam = Share.parseQuizFileText(text);
          await Storage.exams.save(sharedExam);
          await reloadData();
          progressWrap.classList.add('hidden');
          $('file-input').value = '';
          startExamSession(sharedExam);
          switchView('arena');
          showToast(t('toastSharedQuizLoaded', { title: sharedExam.title }), 'success');
          scheduleCloudSync();
          return;
        }

        const activeUploadFolderId = (state.libraryFolderFilter !== 'ALL' && state.libraryFolderFilter !== 'UNFILED' && getFolderById(state.libraryFolderFilter))
          ? state.libraryFolderFilter
          : null;

        if (/\.(png|jpe?g|webp)$/i.test(lowerName) || (file.type && file.type.startsWith('image/'))) {
          const ocrLang = state.settings.uiLanguage === 'fi' ? 'fin+eng' : 'eng+fin';
          const parsedImg = await Ocr.runOcrOnImageFile(file, ocrLang, (pct, msg) => {
            progressFill.style.width = `${pct}%`;
            progressText.textContent = `[${i + 1}/${files.length}] ${msg}`;
          });
          parsedImg.id = Storage.uid('doc');
          parsedImg.subject = subjectVal;
          parsedImg.folderId = activeUploadFolderId;
          parsedImg.updatedAt = Date.now();
          parsedImg.topics = PdfParser.deriveTopics ? PdfParser.deriveTopics(parsedImg.pages) : [];
          await Storage.documents.save(parsedImg);
          state.selectedDocIds.add(parsedImg.id);
          state.createSelectedDocIds.add(parsedImg.id);
          added++;
          continue;
        }

        if (/\.(pptx|docx)$/i.test(lowerName) && OfficeParser) {
          const parsedOffice = await OfficeParser.parseOfficeFile(file, (pct, msg) => {
            progressFill.style.width = `${pct}%`;
            progressText.textContent = `[${i + 1}/${files.length}] ${file.name}: ${msg}`;
          });
          parsedOffice.id = Storage.uid('doc');
          parsedOffice.subject = subjectVal;
          parsedOffice.folderId = activeUploadFolderId;
          parsedOffice.updatedAt = Date.now();
          await Storage.documents.save(parsedOffice);
          state.selectedDocIds.add(parsedOffice.id);
          state.createSelectedDocIds.add(parsedOffice.id);
          added++;
          continue;
        }

        const parsed = await PdfParser.parseFile(file, (pct, msg) => {
          progressFill.style.width = `${pct}%`;
          progressText.textContent = `[${i + 1}/${files.length}] ${file.name}: ${msg}`;
        });
        const rawBuf = parsed._rawBuffer;
        delete parsed._rawBuffer;

        parsed.id = Storage.uid('doc');
        parsed.subject = subjectVal;
        parsed.folderId = activeUploadFolderId;
        parsed.updatedAt = Date.now();
        await Storage.documents.save(parsed);
        if (rawBuf) state.rawPdfBuffers.set(parsed.id, rawBuf);
        state.selectedDocIds.add(parsed.id);
        state.createSelectedDocIds.add(parsed.id);
        added++;

        if (parsed.warning === 'SCANNED_PDF') {
          showToast(`"${file.name}": ${t('scannedWarning')}`, 'warning');
        }
      } catch (err) {
        showToast(`${file.name}: ${err.message}`, 'error');
      }
    }

    progressWrap.classList.add('hidden');
    progressFill.style.width = '0%';
    $('file-input').value = '';

    if (added > 0) {
      await reloadData();
      renderLibrary();
      suggestExamTitle();
      showToast(`${added} PDF / file added!`, 'success');
      trackEvent('upload-material', 'Uploaded Study Material');
      scheduleCloudSync();
    }
  }

  async function runOcrForDocument(doc, buffer) {
    const progressWrap = $('upload-progress');
    const progressFill = $('upload-progress-fill');
    const progressText = $('upload-progress-text');
    const ocrBtn = $('btn-preview-run-ocr');

    if (ocrBtn) ocrBtn.disabled = true;
    if (progressWrap) progressWrap.classList.remove('hidden');
    showToast(t('ocrRunningToast'), '');

    try {
      const ocrLang = state.settings.uiLanguage === 'fi' ? 'fin+eng' : 'eng+fin';
      const result = await Ocr.runOcrOnPdfBuffer(buffer, ocrLang, (pct, msg) => {
        if (progressFill) progressFill.style.width = `${pct}%`;
        if (progressText) progressText.textContent = `${doc.name}: ${msg}`;
      });
      doc.pages = result.pages;
      doc.pageCount = result.pageCount;
      doc.wordCount = result.wordCount;
      doc.warning = result.warning;
      doc.topics = PdfParser.deriveTopics ? PdfParser.deriveTopics(result.pages) : [];
      doc.updatedAt = Date.now();
      await Storage.documents.save(doc);
      await reloadData();
      renderLibrary();
      if (state.previewDocId === doc.id) openDocPreview(doc.id);
      showToast(t('ocrSuccessToast', { words: doc.wordCount }), 'success');
      scheduleCloudSync();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (ocrBtn) ocrBtn.disabled = false;
      if (progressWrap) progressWrap.classList.add('hidden');
      if (progressFill) progressFill.style.width = '0%';
    }
  }

  async function triggerOcrForDocId(docId) {
    const doc = state.documents.find((d) => d.id === docId);
    if (!doc) return;
    const cachedBuf = state.rawPdfBuffers.get(docId);
    if (cachedBuf) {
      await runOcrForDocument(doc, cachedBuf);
      return;
    }
    state.ocrTargetDocId = docId;
    showToast(t('ocrRepickToast'), '');
    $('ocr-reupload-input').click();
  }

  async function loadSamplePdfs() {
    const samples = SampleData.getSampleDocuments();
    for (const s of samples) {
      s.updatedAt = Date.now();
      await Storage.documents.save(s);
      state.createSelectedDocIds.add(s.id);
    }
    await reloadData();
    suggestExamTitle();
    if (state.view === 'library') renderLibrary();
    if (state.view === 'create') renderCreateView();
    showToast(t('toastSamplesLoaded'), 'success');
    scheduleCloudSync();
  }

  // ---------- Document Preview Modal ----------
  function openDocPreview(docId) {
    const doc = state.documents.find((d) => d.id === docId);
    if (!doc) return;
    state.previewDocId = docId;

    $('modal-doc-title').textContent = doc.name;
    $('modal-doc-meta').textContent = `${doc.pageCount} ${t('pagesWord')} · ${(doc.wordCount || 0).toLocaleString()} ${t('wordsWord')} · ${formatBytes(doc.fileSize)}`;
    $('preview-subject-edit').value = doc.subject || 'General';
    const folderSel = $('preview-folder-select');
    if (folderSel) {
      folderSel.innerHTML = [
        `<option value="">${escapeHtml(t('noFolderOption'))}</option>`,
        ...state.folders.map((f) => `<option value="${escapeHtml(f.id)}">📁 ${escapeHtml(f.name)}</option>`)
      ].join('');
      folderSel.value = doc.folderId && getFolderById(doc.folderId) ? doc.folderId : '';
    }
    const ocrBanner = $('preview-ocr-banner');
    if (ocrBanner) ocrBanner.classList.toggle('hidden', doc.warning !== 'SCANNED_PDF');

    const topicsEl = $('preview-topics');
    topicsEl.innerHTML = (doc.topics || []).map((tp) => `<span class="topic-chip">${escapeHtml(tp)}</span>`).join('');

    const pagesList = $('preview-pages-list');
    pagesList.innerHTML = (doc.pages || []).map((p) => `
      <div class="preview-page-card">
        <div class="preview-page-title">${escapeHtml(t('pageLabel'))} ${p.pageNum}${p.headings && p.headings[0] ? ` — ${escapeHtml(p.headings[0])}` : ''}</div>
        <div class="preview-page-text">${escapeHtml(p.text || '(No text extracted on this page)')}</div>
      </div>
    `).join('');

    openModal('modal-doc-preview');
  }

  // ---------- Create Exam View ----------
  function suggestExamTitle() {
    const titleInput = $('exam-title-input');
    if (!titleInput) return;
    const selected = state.documents.filter((d) => state.createSelectedDocIds.has(d.id));
    if (!selected.length) {
      titleInput.value = '';
      return;
    }
    const suffix = I18n.getLanguage() === 'fi' ? 'Koe' : 'Test';
    if (selected.length === 1) {
      const clean = selected[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      titleInput.value = `${clean} ${suffix}`;
    } else {
      const subjects = Array.from(new Set(selected.map((d) => d.subject || 'Study')));
      titleInput.value = `${subjects.slice(0, 2).join(' & ')} ${suffix}`;
    }
  }

  function renderCreateView() {
    const listEl = $('create-source-list');
    const emptyEl = $('create-no-docs');

    if (!state.createDocsInitialized) {
      state.createDocsInitialized = true;
      if (state.createSelectedDocIds.size === 0 && state.selectedDocIds.size > 0) {
        state.createSelectedDocIds = new Set(state.selectedDocIds);
      } else if (state.createSelectedDocIds.size === 0 && state.documents.length > 0) {
        state.createSelectedDocIds = new Set([state.documents[0].id]);
      }
    }

    const validIds = new Set(state.documents.map((d) => d.id));
    for (const id of Array.from(state.createSelectedDocIds)) {
      if (!validIds.has(id)) state.createSelectedDocIds.delete(id);
    }

    if (!$('exam-title-input').value.trim()) {
      suggestExamTitle();
    }

    const qLangSelect = $('create-question-language');
    if (['auto', 'English', 'Finnish', 'Swedish', 'Turkish'].includes(state.settings.outputLanguage)) {
      if (qLangSelect && state.settings.outputLanguage) {
        qLangSelect.value = state.settings.outputLanguage;
      }
    }

    renderTopicStarterChips();

    const filterWrap = $('create-folder-filter-wrap');
    const filterSel = $('create-folder-filter');
    if (filterWrap && filterSel) {
      filterWrap.classList.toggle('hidden', state.folders.length === 0 || state.documents.length === 0);
      if (state.folders.length > 0) {
        filterSel.innerHTML = [
          `<option value="ALL">${escapeHtml(t('allFoldersFilter'))}</option>`,
          `<option value="UNFILED">${escapeHtml(t('unfiledFolder'))}</option>`,
          ...state.folders.map((f) => `<option value="${escapeHtml(f.id)}">📁 ${escapeHtml(f.name)}</option>`)
        ].join('');
        filterSel.value = state.createFolderFilter;
      }
    }

    const createDocs = state.documents.filter((doc) => {
      if (state.createFolderFilter === 'ALL') return true;
      const validFolder = doc.folderId && getFolderById(doc.folderId);
      if (state.createFolderFilter === 'UNFILED') return !validFolder;
      return doc.folderId === state.createFolderFilter;
    });

    emptyEl.classList.toggle('hidden', state.documents.length > 0);
    listEl.classList.toggle('hidden', state.documents.length === 0);

    listEl.innerHTML = createDocs.length ? createDocs.map((doc) => {
      const checked = state.createSelectedDocIds.has(doc.id);
      const rangeVal = state.pageRanges[doc.id] || '';
      const docFolder = getFolderById(doc.folderId);
      return `
        <div class="source-item ${checked ? 'checked' : ''}">
          <label class="source-item-main">
            <input type="checkbox" class="create-doc-cb" data-id="${escapeHtml(doc.id)}" ${checked ? 'checked' : ''} />
            <div>
              <div class="source-item-name">${escapeHtml(doc.name)}</div>
              <div class="source-item-meta">${docFolder ? `📁 ${escapeHtml(docFolder.name)} · ` : ''}${escapeHtml(doc.subject || 'General')} · ${doc.pageCount} ${escapeHtml(t('pagesWord'))} · ${doc.wordCount.toLocaleString()} ${escapeHtml(t('wordsWord'))}</div>
            </div>
          </label>
          ${doc.pageCount > 1 ? `
            <div class="source-range-row">
              <span>${escapeHtml(t('pagesWord'))}:</span>
              <input type="text" class="page-range-input" data-id="${escapeHtml(doc.id)}" placeholder="1-${doc.pageCount}" value="${escapeHtml(rangeVal)}" />
            </div>
          ` : ''}
        </div>
      `;
    }).join('') : `<div class="empty-inline">${escapeHtml(t('emptyFolderText'))}</div>`;

    listEl.querySelectorAll('.create-doc-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) state.createSelectedDocIds.add(cb.dataset.id);
        else state.createSelectedDocIds.delete(cb.dataset.id);
        suggestExamTitle();
        renderCreateView();
      });
    });

    listEl.querySelectorAll('.page-range-input').forEach((inp) => {
      inp.addEventListener('input', () => {
        state.pageRanges[inp.dataset.id] = inp.value;
      });
    });

    updateCreateModeUi();
    updateEngineBadges();
  }

  function renderTopicStarterChips() {
    const wrap = $('topic-starter-chips');
    if (!wrap || !TopicPacks) return;
    const lang = I18n.getLanguage();
    const currVal = ($('topic-prompt-input') && $('topic-prompt-input').value.trim()) || '';
    const chips = TopicPacks.getStarterChips();

    wrap.innerHTML = chips.map((c) => {
      const label = (c.labels && (c.labels[lang] || c.labels.en)) || c.id;
      const prompt = (c.prompts && (c.prompts[lang] || c.prompts.en)) || label;
      const isActive = currVal.toLowerCase() === prompt.toLowerCase();
      return `<button type="button" class="chip ${isActive ? 'active' : ''}" data-topic-chip="${escapeHtml(prompt)}" data-topic-title="${escapeHtml(label)}">${escapeHtml(label)}</button>`;
    }).join('');

    wrap.querySelectorAll('[data-topic-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = $('topic-prompt-input');
        const titleInp = $('exam-title-input');
        state.createDocsInitialized = true;
        state.createSelectedDocIds.clear();
        if (inp) inp.value = btn.dataset.topicChip;
        if (titleInp) {
          titleInp.value = btn.dataset.topicTitle;
          titleInp.dataset.fromChip = '1';
        }
        renderCreateView();
      });
    });
  }

  function updateCreateModeUi() {
    const isFlash = state.mode === 'flashcards';
    const isMatch = state.mode === 'match';
    const isCheat = state.mode === 'cheatsheet';
    const isFormula = state.mode === 'formula';
    const isTimed = state.mode === 'exam';
    const hideQuizOpts = isFlash || isMatch || isCheat || isFormula;

    const countGroup = $('question-count-range') && $('question-count-range').closest('.form-group');
    if (countGroup) countGroup.classList.toggle('hidden', isCheat);
    $('difficulty-group').classList.toggle('hidden', hideQuizOpts);
    $('question-types-group').classList.toggle('hidden', hideQuizOpts);
    $('time-limit-group').classList.toggle('hidden', !isTimed);

    const lbl = $('btn-generate-label');
    if (lbl) {
      if (isFlash) lbl.textContent = t('btnGenFlash');
      else if (isMatch) lbl.textContent = t('btnGenMatch');
      else if (isCheat) lbl.textContent = t('btnGenCheat');
      else if (isFormula) lbl.textContent = t('btnGenFormula');
      else if (isTimed) lbl.textContent = t('btnGenExam');
      else lbl.textContent = t('btnGenPractice');
    }
  }

  async function generateStudySession() {
    const selectedDocs = state.documents.filter((d) => state.createSelectedDocIds.has(d.id));
    const topicPrompt = ($('topic-prompt-input') && $('topic-prompt-input').value.trim()) || '';

    if (!selectedDocs.length && !topicPrompt) {
      showToast(t('toastSelectPdfFirst'), 'warning');
      return;
    }

    const pageFilters = {};
    for (const doc of selectedDocs) {
      const rangeStr = state.pageRanges[doc.id];
      const parsedSet = PdfParser.parsePageRangeFilter(rangeStr, doc.pageCount);
      if (parsedSet) pageFilters[doc.id] = parsedSet;
    }

    const types = Array.from(document.querySelectorAll('#type-selector input:checked')).map((el) => el.value);
    if ((state.mode === 'practice' || state.mode === 'exam') && !types.length) {
      showToast(t('toastSelectTypeFirst'), 'warning');
      return;
    }

    const matchedPack = !selectedDocs.length && TopicPacks ? TopicPacks.matchBuiltInPack(topicPrompt) : null;
    const useAiForPromptOnly = !selectedDocs.length && topicPrompt && !matchedPack && isAiConfigured();

    if (state.engine === 'ai' && (state.mode === 'practice' || state.mode === 'exam' || state.mode === 'flashcards') && !isAiConfigured()) {
      showToast('Configure an AI API key in Settings, or switch to Smart Local Engine.', 'warning');
      openSettingsModal();
      return;
    }

    if (!selectedDocs.length && !matchedPack && state.engine !== 'ai' && !useAiForPromptOnly) {
      showToast(t('toastTopicNeedsAi'), 'warning');
      return;
    }

    const chosenLanguage = ($('create-question-language') && $('create-question-language').value) || state.settings.outputLanguage || 'auto';
    state.settings = Storage.saveSettings({ outputLanguage: chosenLanguage });

    const genBtn = $('btn-generate-exam');
    const prevLabel = $('btn-generate-label').textContent;
    genBtn.disabled = true;
    const runAi = state.engine === 'ai' || useAiForPromptOnly;
    $('btn-generate-label').textContent = runAi ? t('btnGeneratingAi') : t('btnGeneratingLocal');

    try {
      const title = ($('exam-title-input').value || '').trim() || (topicPrompt ? topicPrompt.slice(0, 48) : `${selectedDocs[0].name}`);

      // Prepare effective docs & optional built-in Topic Pack shortcut
      let effectiveDocs = selectedDocs;
      if (selectedDocs.length && topicPrompt && TopicPacks && !runAi) {
        const filtered = TopicPacks.filterDocsByTopic(selectedDocs, topicPrompt);
        if (filtered.matched) {
          effectiveDocs = filtered.docs;
          showToast(t('toastTopicFiltered', { topic: topicPrompt }), 'success');
        }
      }

      if (!selectedDocs.length && matchedPack && TopicPacks) {
        trackEvent(`topic-pack-${matchedPack.id}`, matchedPack.title);
        const packDoc = TopicPacks.buildPackDocument(matchedPack);

        if (state.mode === 'flashcards') {
          const cards = TopicPacks.buildPackFlashcards(matchedPack, state.questionCount);
          startFlashcardsSession(title, cards);
          switchView('arena');
          trackEvent('mode-flashcards', 'Started flashcards');
          showToast(`${cards.length} flashcards!`, 'success');
          return;
        }
        if (state.mode === 'cheatsheet') {
          const sheet = StudyTools.buildCheatSheet([packDoc], {}, chosenLanguage);
          startCheatSheetSession(title, sheet);
          switchView('arena');
          trackEvent('mode-cheatsheet', 'Started cheatsheet');
          return;
        }
        if (state.mode === 'match') {
          const built = StudyTools.buildMatchPairs([packDoc], state.questionCount, {}, chosenLanguage);
          startMatchSession(title, built.pairs, matchedPack.id);
          switchView('arena');
          trackEvent('mode-match', 'Started match');
          return;
        }
        if (state.mode === 'formula') {
          const questions = StudyTools.buildFormulaDrill([packDoc], state.questionCount, {}, chosenLanguage);
          const formulaExam = {
            id: Storage.uid('exm'),
            title: `${title} — ${t('modeFormulaTitle')}`,
            mode: 'practice',
            engine: 'local',
            sourceDocIds: [],
            sourceDocNames: [matchedPack.title],
            config: { count: questions.length, difficulty: 'mixed', types: ['mcq'], timeLimitMin: 0, language: chosenLanguage },
            questions,
            createdAt: Date.now(),
            status: 'in_progress',
            savedState: null
          };
          await Storage.exams.save(formulaExam);
          await reloadData();
          startExamSession(formulaExam);
          switchView('arena');
          trackEvent('mode-formula', 'Started formula');
          showToast(`${questions.length} questions ready!`, 'success');
          return;
        }

        const questions = TopicPacks.buildPackQuestions(matchedPack, state.questionCount, types, state.difficulty, I18n.getLanguage());
        const timeLimitMin = state.mode === 'exam' ? parseInt($('time-limit-select').value, 10) || 15 : 0;
        const packExam = {
          id: Storage.uid('exm'),
          title,
          mode: state.mode,
          engine: 'local',
          sourceDocIds: [],
          sourceDocNames: [matchedPack.title],
          config: { count: questions.length, difficulty: state.difficulty, types, timeLimitMin, language: chosenLanguage },
          questions,
          createdAt: Date.now(),
          status: 'in_progress',
          savedState: null
        };
        await Storage.exams.save(packExam);
        await reloadData();
        startExamSession(packExam);
        switchView('arena');
        trackEvent(`mode-${state.mode}`, `Started ${state.mode}`);
        showToast(`${questions.length} questions ready!`, 'success');
        return;
      }

      if (state.mode === 'cheatsheet') {
        const sheet = StudyTools.buildCheatSheet(effectiveDocs, pageFilters, chosenLanguage);
        startCheatSheetSession(title, sheet);
        switchView('arena');
        trackEvent('mode-cheatsheet', 'Started cheatsheet');
        return;
      }

      if (state.mode === 'match') {
        if (!effectiveDocs.length && runAi) {
          const aiSettings = Object.assign({}, state.settings, { outputLanguage: chosenLanguage });
          const cards = await AiGen.generateFlashcards([], { count: Math.max(6, state.questionCount), topicPrompt }, aiSettings);
          const aiPairs = cards.map((c, idx) => ({
            id: `aimp_${idx + 1}`,
            left: c.front,
            right: c.back,
            sourceDocName: title,
            sourcePage: 1
          }));
          startMatchSession(title, aiPairs, `topic_${topicPrompt.slice(0, 24)}`);
          switchView('arena');
          trackEvent('mode-match', 'Started match');
          return;
        }
        const built = StudyTools.buildMatchPairs(effectiveDocs, state.questionCount, pageFilters, chosenLanguage);
        startMatchSession(title, built.pairs, effectiveDocs.map((d) => d.id).join(','));
        switchView('arena');
        trackEvent('mode-match', 'Started match');
        return;
      }

      if (state.mode === 'formula') {
        const questions = StudyTools.buildFormulaDrill(effectiveDocs, state.questionCount, pageFilters, chosenLanguage);
        const formulaExam = {
          id: Storage.uid('exm'),
          title: `${title} — ${t('modeFormulaTitle')}`,
          mode: 'practice',
          engine: 'local',
          sourceDocIds: effectiveDocs.map((d) => d.id),
          sourceDocNames: effectiveDocs.map((d) => d.name),
          config: {
            count: questions.length,
            difficulty: 'mixed',
            types: ['mcq'],
            timeLimitMin: 0,
            language: chosenLanguage
          },
          questions,
          createdAt: Date.now(),
          status: 'in_progress',
          savedState: null
        };
        await Storage.exams.save(formulaExam);
        await reloadData();
        startExamSession(formulaExam);
        switchView('arena');
        showToast(`${questions.length} questions ready!`, 'success');
        trackEvent('mode-formula', 'Started formula');
        return;
      }

      if (state.mode === 'flashcards') {
        const aiSettings = Object.assign({}, state.settings, { outputLanguage: chosenLanguage });
        const cards = runAi
          ? await AiGen.generateFlashcards(effectiveDocs, { count: state.questionCount, pageFilters, topicPrompt }, aiSettings)
          : LocalGen.generateFlashcards(effectiveDocs, { count: state.questionCount, pageFilters, language: chosenLanguage });

        startFlashcardsSession(title, cards);
        switchView('arena');
        showToast(`${cards.length} flashcards!`, 'success');
        trackEvent('mode-flashcards', 'Started flashcards');
        return;
      }

      const options = {
        count: state.questionCount,
        difficulty: state.difficulty,
        types,
        pageFilters,
        topicPrompt,
        language: chosenLanguage
      };

      const aiSettings = Object.assign({}, state.settings, { outputLanguage: chosenLanguage });
      const questions = runAi
        ? await AiGen.generateQuestions(effectiveDocs, options, aiSettings)
        : LocalGen.generateQuestions(effectiveDocs, options);

      const timeLimitMin = state.mode === 'exam' ? parseInt($('time-limit-select').value, 10) || 15 : 0;

      const exam = {
        id: Storage.uid('exm'),
        title,
        mode: state.mode,
        engine: runAi ? 'ai' : 'local',
        sourceDocIds: effectiveDocs.map((d) => d.id),
        sourceDocNames: effectiveDocs.length ? effectiveDocs.map((d) => d.name) : [title],
        config: {
          count: questions.length,
          difficulty: state.difficulty,
          types,
          timeLimitMin,
          language: chosenLanguage
        },
        questions,
        createdAt: Date.now(),
        status: 'in_progress',
        savedState: null
      };

      await Storage.exams.save(exam);
      await reloadData();
      startExamSession(exam);
      switchView('arena');
      showToast(`${questions.length} questions ready!`, 'success');
      trackEvent(`mode-${state.mode}`, `Started ${state.mode}`);
    } catch (err) {
      showToast(err.message || 'Could not generate test.', 'error');
    } finally {
      genBtn.disabled = false;
      $('btn-generate-label').textContent = prevLabel;
    }
  }

  // ---------- Study Arena: Practice & Timed Exam ----------
  function stopTimer() {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
  }

  function startExamSession(exam, resumeSaved) {
    stopTimer();
    stopSpeech();
    stopMatchTimer();
    state.activeExam = exam;
    state.activeAttempt = null;
    state.activeResultsExam = null;
    state.flashcards = [];
    state.matchSession = null;
    state.cheatSheet = null;

    const saved = resumeSaved && exam.savedState ? exam.savedState : null;
    state.activeIndex = saved ? (saved.activeIndex || 0) : 0;
    state.answers = saved && saved.answers ? Object.assign({}, saved.answers) : {};
    state.checkedMap = saved && saved.checkedMap ? Object.assign({}, saved.checkedMap) : {};
    state.guessedMap = saved && saved.guessedMap ? Object.assign({}, saved.guessedMap) : {};
    state.hintsShown = saved && saved.hintsShown ? Object.assign({}, saved.hintsShown) : {};
    state.flagged = new Set(saved && saved.flagged ? saved.flagged : []);
    state.sessionStartMs = Date.now();
    state.remainingSec = saved && typeof saved.remainingSec === 'number'
      ? saved.remainingSec
      : ((exam.config && exam.config.timeLimitMin ? exam.config.timeLimitMin : 15) * 60);

    if (exam.mode === 'exam') {
      state.timerInterval = setInterval(() => {
        if (!state.activeExam || state.activeExam.mode !== 'exam') {
          stopTimer();
          return;
        }
        state.remainingSec = Math.max(0, state.remainingSec - 1);
        updateTimerDom();
        if (state.remainingSec <= 0) {
          stopTimer();
          finalizeExamAttempt();
        }
      }, 1000);
    }

    $('arena-active-dot').classList.remove('hidden');
    renderArenaVisibility();
    renderActiveQuestion();
  }

  function updateTimerDom() {
    const pill = $('arena-timer-pill');
    if (!pill) return;
    pill.textContent = formatDuration(state.remainingSec);
    pill.classList.remove('warning', 'danger');
    if (state.remainingSec <= 60) pill.classList.add('danger');
    else if (state.remainingSec <= 300) pill.classList.add('warning');
  }

  async function persistExamProgress() {
    if (!state.activeExam) return;
    state.activeExam.savedState = {
      activeIndex: state.activeIndex,
      answers: state.answers,
      checkedMap: state.checkedMap,
      guessedMap: state.guessedMap,
      hintsShown: state.hintsShown,
      flagged: Array.from(state.flagged),
      remainingSec: state.remainingSec
    };
    await Storage.exams.save(state.activeExam);
  }

  function renderArenaVisibility() {
    const hasSession = Boolean(state.activeExam);
    const hasResults = Boolean(state.activeAttempt && state.activeResultsExam);
    const hasFlash = state.flashcards.length > 0;
    const hasMatch = Boolean(state.matchSession);
    const hasCheat = Boolean(state.cheatSheet);

    $('arena-empty').classList.toggle('hidden', hasSession || hasResults || hasFlash || hasMatch || hasCheat);
    $('arena-session').classList.toggle('hidden', !hasSession);
    $('arena-results').classList.toggle('hidden', !hasResults || hasSession);
    $('arena-flashcards').classList.toggle('hidden', !hasFlash || hasSession || hasResults);
    $('arena-match').classList.toggle('hidden', !hasMatch || hasSession || hasResults || hasFlash);
    $('arena-cheatsheet').classList.toggle('hidden', !hasCheat || hasSession || hasResults || hasFlash || hasMatch);
  }

  function renderActiveQuestion() {
    const exam = state.activeExam;
    if (!exam) return;
    const questions = exam.questions || [];
    const q = questions[state.activeIndex];
    if (!q) return;

    const answeredCount = questions.filter((item) => {
      const a = state.answers[item.id];
      return a !== undefined && String(a).trim() !== '';
    }).length;
    const pct = Math.round(((state.activeIndex + 1) / questions.length) * 100);
    const isPractice = exam.mode === 'practice';
    const userAns = state.answers[q.id] || '';
    const checkResult = state.checkedMap[q.id] || null;
    const isFlagged = state.flagged.has(q.id);

    const timerHtml = exam.mode === 'exam'
      ? `<div class="timer-pill ${state.remainingSec <= 60 ? 'danger' : state.remainingSec <= 300 ? 'warning' : ''}" id="arena-timer-pill">${formatDuration(state.remainingSec)}</div>`
      : '';

    const topBarHtml = `
      <div class="arena-topbar">
        <div class="arena-title-block">
          <div class="arena-title">${escapeHtml(exam.title)}</div>
          <div class="arena-sub">${escapeHtml(isPractice ? t('modePracticeTitle') : t('modeExamTitle'))} · ${escapeHtml(t('answeredProgress', { a: answeredCount, t: questions.length }))}</div>
        </div>
        <div class="arena-progress-wrap">
          <div class="arena-progress-label">
            <span>${escapeHtml(t('questionOf', { i: state.activeIndex + 1, t: questions.length }))}</span>
            <span>${pct}%</span>
          </div>
          <div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="inline-actions wrap">
          ${timerHtml}
          <button class="btn btn-ghost btn-sm" id="btn-arena-formulas">📐 ${escapeHtml(t('formulaSheetBtn'))}</button>
          <button class="btn btn-ghost btn-sm" id="btn-arena-edit">${escapeHtml(t('editQuestionsBtn'))}</button>
          <button class="btn btn-secondary btn-sm" id="btn-arena-share">${escapeHtml(t('shareQuizBtn'))}</button>
          <button class="btn btn-primary btn-sm" id="btn-arena-finish">${escapeHtml(isPractice ? t('finishViewSummary') : t('submitExamBtn'))}</button>
        </div>
      </div>
      ${exam.challenge ? `
        <div class="challenge-banner">
          <span>🏆 ${escapeHtml(t('challengeBanner', { name: exam.challenge.name, score: exam.challenge.scorePct, time: formatDuration(exam.challenge.durationSec) }))}</span>
        </div>
      ` : ''}
    `;

    let inputHtml = '';
    if (q.type === 'mcq') {
      const letters = ['A', 'B', 'C', 'D'];
      inputHtml = `<div class="options-list">
        ${(q.options || []).map((opt, idx) => {
          let cls = '';
          if (checkResult) {
            if (opt === q.correctAnswer) cls = 'correct';
            else if (userAns === opt && !checkResult.isCorrect) cls = 'wrong';
          } else if (userAns === opt) {
            cls = 'selected';
          }
          return `
            <button type="button" class="option-btn ${cls}" data-option-idx="${idx}" ${checkResult ? 'disabled' : ''}>
              <span class="option-key">${letters[idx] || idx + 1}</span>
              <span>${escapeHtml(opt)}</span>
            </button>
          `;
        }).join('')}
      </div>`;
    } else if (q.type === 'tf') {
      const tfOpts = (q.options && q.options.length === 2) ? q.options : ['True', 'False'];
      inputHtml = `<div class="tf-grid">
        ${tfOpts.map((opt, idx) => {
          let cls = '';
          if (checkResult) {
            if (opt === q.correctAnswer) cls = 'correct';
            else if (userAns === opt && !checkResult.isCorrect) cls = 'wrong';
          } else if (userAns === opt) {
            cls = 'selected';
          }
          const badge = (opt === 'True' || opt === 'False') ? opt[0] : String(idx + 1);
          return `
            <button type="button" class="option-btn ${cls}" data-tf-val="${escapeHtml(opt)}" ${checkResult ? 'disabled' : ''}>
              <span class="option-key">${badge}</span>
              <span>${escapeHtml(opt)}</span>
            </button>
          `;
        }).join('')}
      </div>`;
    } else if (q.type === 'fill') {
      inputHtml = `
        <input type="text" id="arena-fill-input" class="input fill-input" placeholder="${escapeHtml(t('fillPlaceholder'))}" value="${escapeHtml(userAns)}" ${checkResult ? 'disabled' : ''} autocomplete="off" />
      `;
    } else if (q.type === 'short') {
      inputHtml = `
        <textarea id="arena-short-input" class="input short-textarea" placeholder="${escapeHtml(t('shortPlaceholder'))}" ${checkResult ? 'disabled' : ''}>${escapeHtml(userAns)}</textarea>
      `;
    }

    const hintHtml = state.hintsShown[q.id] && q.hint
      ? `<div class="hint-box"><strong>${escapeHtml(t('hintPrefix'))}</strong> ${escapeHtml(q.hint)}</div>`
      : '';

    const feedbackHtml = checkResult ? `
      <div class="feedback-box ${checkResult.status}">
        <div class="feedback-title">${escapeHtml(checkResult.status === 'correct' ? t('feedbackCorrect') : checkResult.status === 'partial' ? t('feedbackPartial') : t('feedbackWrong'))} — ${escapeHtml(checkResult.feedback)}</div>
        <div class="feedback-explanation">${escapeHtml(q.explanation || q.correctAnswer)}</div>
        <div class="source-citation">
          <button type="button" class="source-link-btn btn-show-source" data-doc="${escapeHtml(q.sourceDocName)}" data-page="${q.sourcePage || 1}" data-snippet="${escapeHtml(q.explanation || q.correctAnswer)}">
            📖 ${escapeHtml(t('showSourceBtn'))}: ${escapeHtml(q.sourceDocName)} · ${escapeHtml(t('pageLabel'))} ${q.sourcePage || 1}
          </button>
        </div>
      </div>
    ` : '';

    const isGuessed = Boolean(state.guessedMap[q.id]);
    const confHtml = !checkResult ? `
      <div class="confidence-row">
        <span>${escapeHtml(t('confLabel'))}</span>
        <button type="button" class="conf-btn ${!isGuessed ? 'active' : ''}" data-conf="sure">${escapeHtml(t('confSure'))}</button>
        <button type="button" class="conf-btn ${isGuessed ? 'active guessed' : ''}" data-conf="guessed">${escapeHtml(t('confGuessed'))}</button>
      </div>
    ` : '';

    const navGridHtml = `
      <aside class="navigator-card">
        <h3>${escapeHtml(t('navigatorTitle'))}</h3>
        <div class="nav-grid">
          ${questions.map((item, idx) => {
            const isCurr = idx === state.activeIndex;
            const isAns = state.answers[item.id] !== undefined && String(state.answers[item.id]).trim() !== '';
            const isFlg = state.flagged.has(item.id);
            return `<button type="button" class="nav-pill ${isCurr ? 'current' : ''} ${isAns ? 'answered' : ''} ${isFlg ? 'flagged' : ''}" data-jump-idx="${idx}">${idx + 1}</button>`;
          }).join('')}
        </div>
        <div class="nav-legend">
          <div class="legend-row"><span class="legend-dot" style="background:var(--accent-soft);border:1px solid var(--accent);"></span> ${escapeHtml(t('legendAnswered'))}</div>
          <div class="legend-row"><span class="legend-dot" style="background:var(--surface-2);border:1px solid var(--border);"></span> ${escapeHtml(t('legendUnanswered'))}</div>
          <div class="legend-row"><span class="legend-dot" style="background:var(--warning);"></span> ${escapeHtml(t('legendFlagged'))}</div>
        </div>
      </aside>
    `;

    const isLast = state.activeIndex === questions.length - 1;
    const container = $('arena-session');
    container.innerHTML = `
      ${topBarHtml}
      <div class="arena-workspace">
        <div class="question-card">
          <div class="question-meta-row">
            <div class="q-badges">
              <span class="q-badge">Q${state.activeIndex + 1}</span>
              <span class="q-badge type">${escapeHtml(formatTypeLabel(q.type))}</span>
              <span class="q-badge diff-${escapeHtml(q.difficulty || 'medium')}">${escapeHtml(formatDiffLabel(q.difficulty || 'medium'))}</span>
            </div>
            <div class="inline-actions">
              ${isPractice && exam.sourceDocIds && exam.sourceDocIds.length ? `<button type="button" class="btn btn-ghost btn-xs" id="btn-swap-question" title="Swap question">↻ ${escapeHtml(t('swapQuestionBtn'))}</button>` : ''}
              <button type="button" class="btn btn-ghost btn-xs" id="btn-report-question">⚑ ${escapeHtml(t('reportQuestionBtn'))}</button>
              <button type="button" class="flag-btn ${isFlagged ? 'flagged' : ''}" id="btn-flag-question">
                ${escapeHtml(isFlagged ? t('flaggedBtn') : t('flagBtn'))}
              </button>
            </div>
          </div>

          <h2 class="question-prompt">${escapeHtml(q.prompt).replace(/\n/g, '<br>')}</h2>
          ${inputHtml}
          ${confHtml}
          ${hintHtml}
          ${feedbackHtml}

          <div class="question-footer">
            <div class="inline-actions">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-prev-q" ${state.activeIndex === 0 ? 'disabled' : ''}>&larr; ${escapeHtml(t('prevBtn'))}</button>
              ${q.hint && !state.hintsShown[q.id] && !checkResult ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-show-hint">${escapeHtml(t('showHintBtn'))}</button>` : ''}
            </div>
            <div class="inline-actions">
              ${isPractice && !checkResult ? `<button type="button" class="btn btn-primary" id="btn-check-answer">${escapeHtml(t('checkAnswerBtn'))}</button>` : ''}
              ${!isLast
                ? `<button type="button" class="btn ${isPractice && !checkResult ? 'btn-secondary' : 'btn-primary'}" id="btn-next-q">${escapeHtml(t('nextBtn'))} &rarr;</button>`
                : `<button type="button" class="btn btn-success" id="btn-finish-last">${escapeHtml(isPractice ? t('finishQuizBtn') : t('reviewSubmitBtn'))}</button>`
              }
            </div>
          </div>
        </div>
        ${navGridHtml}
      </div>
    `;

    container.querySelectorAll('[data-option-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.optionIdx, 10);
        state.answers[q.id] = q.options[idx];
        persistExamProgress();
        renderActiveQuestion();
      });
    });

    container.querySelectorAll('[data-tf-val]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.answers[q.id] = btn.dataset.tfVal;
        persistExamProgress();
        renderActiveQuestion();
      });
    });

    const fillInp = $('arena-fill-input');
    if (fillInp) {
      fillInp.addEventListener('input', () => {
        state.answers[q.id] = fillInp.value;
      });
      fillInp.addEventListener('blur', persistExamProgress);
      if (!checkResult) fillInp.focus();
    }

    const shortInp = $('arena-short-input');
    if (shortInp) {
      shortInp.addEventListener('input', () => {
        state.answers[q.id] = shortInp.value;
      });
      shortInp.addEventListener('blur', persistExamProgress);
    }

    $('btn-flag-question').addEventListener('click', () => {
      if (state.flagged.has(q.id)) state.flagged.delete(q.id);
      else state.flagged.add(q.id);
      persistExamProgress();
      renderActiveQuestion();
    });

    const hintBtn = $('btn-show-hint');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => {
        state.hintsShown[q.id] = true;
        renderActiveQuestion();
      });
    }

    const checkBtn = $('btn-check-answer');
    if (checkBtn) {
      checkBtn.addEventListener('click', () => checkCurrentPracticeAnswer());
    }

    $('btn-prev-q').addEventListener('click', () => {
      if (state.activeIndex > 0) {
        state.activeIndex--;
        renderActiveQuestion();
      }
    });

    const nextBtn = $('btn-next-q');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (state.activeIndex < questions.length - 1) {
          state.activeIndex++;
          renderActiveQuestion();
        }
      });
    }

    const finishFn = () => {
      if (exam.mode === 'exam') openSubmitConfirmModal();
      else finalizeExamAttempt();
    };
    $('btn-arena-finish').addEventListener('click', finishFn);
    const formulasArenaBtn = $('btn-arena-formulas');
    if (formulasArenaBtn) {
      formulasArenaBtn.addEventListener('click', () => {
        const docs = (exam.sourceDocIds && exam.sourceDocIds.length)
          ? state.documents.filter((d) => exam.sourceDocIds.includes(d.id))
          : state.documents;
        openFormulaSheetModal(docs, {});
      });
    }
    const editArenaBtn = $('btn-arena-edit');
    if (editArenaBtn) editArenaBtn.addEventListener('click', () => openEditExamModal(exam));
    const shareArenaBtn = $('btn-arena-share');
    if (shareArenaBtn) shareArenaBtn.addEventListener('click', () => openShareModal(exam));
    const lastBtn = $('btn-finish-last');
    if (lastBtn) lastBtn.addEventListener('click', finishFn);

    container.querySelectorAll('[data-conf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.guessedMap[q.id] = btn.dataset.conf === 'guessed';
        persistExamProgress();
        renderActiveQuestion();
      });
    });

    container.querySelectorAll('.btn-show-source').forEach((btn) => {
      btn.addEventListener('click', () => {
        openSourceContextModal(btn.dataset.doc, btn.dataset.page, btn.dataset.snippet);
      });
    });

    const swapBtn = $('btn-swap-question');
    if (swapBtn) {
      swapBtn.addEventListener('click', () => swapCurrentQuestion(exam));
    }
    const repQBtn = $('btn-report-question');
    if (repQBtn) {
      repQBtn.addEventListener('click', () => openReportModal(q));
    }

    container.querySelectorAll('[data-jump-idx]').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.activeIndex = parseInt(pill.dataset.jumpIdx, 10);
        renderActiveQuestion();
      });
    });
  }

  async function swapCurrentQuestion(exam) {
    if (!exam || !exam.questions) return;
    const oldQ = exam.questions[state.activeIndex];
    if (!oldQ) return;
    state.skippedPrompts.add((oldQ.prompt || '').trim().toLowerCase());
    exam.questions.forEach((item) => state.skippedPrompts.add((item.prompt || '').trim().toLowerCase()));

    const docs = (exam.sourceDocIds && exam.sourceDocIds.length)
      ? state.documents.filter((d) => exam.sourceDocIds.includes(d.id))
      : state.documents;
    if (!docs.length) {
      showToast(t('toastNoBackupQuestions'), 'warning');
      return;
    }

    try {
      const pool = LocalGen.generateQuestions(docs, {
        count: 30,
        difficulty: 'mixed',
        types: [oldQ.type || 'mcq', 'mcq', 'tf', 'fill'],
        pageFilters: {},
        language: (exam.config && exam.config.language) || state.settings.outputLanguage || 'auto'
      });
      const candidate = pool.find((cand) => !state.skippedPrompts.has((cand.prompt || '').trim().toLowerCase()));
      if (!candidate) {
        showToast(t('toastNoBackupQuestions'), 'warning');
        return;
      }

      candidate.id = Storage.uid('q');
      exam.questions[state.activeIndex] = candidate;
      delete state.answers[oldQ.id];
      delete state.checkedMap[oldQ.id];
      delete state.guessedMap[oldQ.id];
      await Storage.exams.save(exam);
      persistExamProgress();
      renderActiveQuestion();
      showToast(t('toastQuestionSwapped'), 'success');
    } catch (_err) {
      showToast(t('toastNoBackupQuestions'), 'warning');
    }
  }

  function checkCurrentPracticeAnswer() {
    const q = state.activeExam.questions[state.activeIndex];
    const ans = state.answers[q.id];
    if (ans === undefined || String(ans).trim() === '') {
      showToast(t('toastEnterAnswerFirst'), 'warning');
      return;
    }
    const graded = LocalGen.gradeAnswer(q, ans, I18n.getLanguage());
    state.checkedMap[q.id] = graded;
    if (Polish) Polish.playSound(graded.isCorrect ? 'correct' : 'wrong', state.settings.soundEnabled);
    persistExamProgress();
    renderActiveQuestion();
  }

  function openSubmitConfirmModal() {
    const questions = state.activeExam.questions;
    const answered = questions.filter((q) => state.answers[q.id] !== undefined && String(state.answers[q.id]).trim() !== '').length;
    const unanswered = questions.length - answered;
    const flaggedCount = state.flagged.size;

    $('confirm-submit-body').innerHTML = `
      <p>${escapeHtml(t('submitConfirmIntro', { title: state.activeExam.title }))}</p>
      <div class="mini-stat" style="margin-bottom:8px;"><strong>${escapeHtml(t('submitAnsweredCount', { a: answered, t: questions.length }))}</strong></div>
      ${unanswered > 0 ? `<div class="mini-stat" style="margin-bottom:8px;color:var(--danger-ink);background:var(--danger-soft);"><strong>${escapeHtml(t('submitUnansweredCount', { n: unanswered }))}</strong></div>` : ''}
      ${flaggedCount > 0 ? `<div class="mini-stat" style="color:var(--warning-ink);background:var(--warning-soft);"><strong>${escapeHtml(t('submitFlaggedCount', { n: flaggedCount }))}</strong></div>` : ''}
    `;
    openModal('modal-confirm-submit');
  }

  async function finalizeExamAttempt() {
    closeAllModals();
    stopTimer();
    const exam = state.activeExam;
    if (!exam) return;

    const questions = exam.questions;
    const gradedAnswers = {};
    let earnedPoints = 0;
    let correctCount = 0;
    const byType = {};
    const byDoc = {};

    for (const q of questions) {
      const userAns = state.answers[q.id] || '';
      const res = state.checkedMap[q.id] || LocalGen.gradeAnswer(q, userAns, I18n.getLanguage());
      gradedAnswers[q.id] = {
        userAnswer: userAns,
        isCorrect: res.isCorrect,
        score: res.score,
        status: res.status,
        feedback: res.feedback,
        flagged: state.flagged.has(q.id),
        guessed: Boolean(state.guessedMap[q.id])
      };

      earnedPoints += res.score;
      if (res.isCorrect) correctCount++;

      if (!byType[q.type]) byType[q.type] = { earned: 0, total: 0 };
      byType[q.type].earned += res.score;
      byType[q.type].total += 1;

      const docKey = q.sourceDocName || 'Study Notes';
      if (!byDoc[docKey]) byDoc[docKey] = { earned: 0, total: 0 };
      byDoc[docKey].earned += res.score;
      byDoc[docKey].total += 1;
    }

    const totalPoints = questions.length;
    const scorePct = Math.round((earnedPoints / Math.max(1, totalPoints)) * 100);
    const durationSec = Math.max(1, Math.round((Date.now() - state.sessionStartMs) / 1000));

    const attempt = {
      id: Storage.uid('att'),
      examId: exam.id,
      examTitle: exam.title,
      mode: exam.mode,
      scorePct,
      earnedPoints,
      totalPoints,
      correctCount,
      totalCount: questions.length,
      durationSec,
      completedAt: Date.now(),
      answers: gradedAnswers,
      breakdownByType: byType,
      breakdownByDoc: byDoc
    };

    exam.status = 'completed';
    exam.savedState = null;
    exam.updatedAt = Date.now();
    await Storage.exams.save(exam);
    await Storage.attempts.save(attempt);

    // Record spaced-repetition weak spots and daily study streak
    for (const q of questions) {
      const graded = gradedAnswers[q.id];
      if (graded) {
        await Storage.recordQuestionOutcome(q, graded.isCorrect, { guessed: graded.guessed });
      }
    }
    Storage.recordStudyActivity(questions.length);

    await reloadData();
    scheduleCloudSync();

    state.activeResultsExam = exam;
    state.activeAttempt = attempt;
    state.activeExam = null;
    state.reviewFilter = 'all';
    $('arena-active-dot').classList.add('hidden');

    renderArenaVisibility();
    renderResultsView();
    if (Polish) {
      if (scorePct === 100 && questions.length > 0 && typeof Polish.triggerStarshipFlyby === 'function') {
        Polish.triggerStarshipFlyby(t('fxPerfectBanner'), state.settings.soundEnabled);
      } else if (scorePct < 60 && questions.length > 0 && typeof Polish.triggerInterceptorAttack === 'function') {
        Polish.triggerInterceptorAttack(t('fxFailBanner'), state.settings.soundEnabled);
      } else {
        Polish.playSound('complete', state.settings.soundEnabled);
      }
    }
    trackEvent('completed-test', 'Completed Quiz/Exam');
  }

  // ---------- Results & Review View ----------
  function renderResultsView() {
    const attempt = state.activeAttempt;
    const exam = state.activeResultsExam;
    if (!attempt || !exam) return;

    const pct = attempt.scorePct;
    const grade = computeGradeLetter(pct);
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - pct / 100);
    const ringColor = pct >= 80 ? 'var(--success)' : pct >= 60 ? 'var(--warning)' : 'var(--danger)';

    const missedQuestions = exam.questions.filter((q) => {
      const a = attempt.answers[q.id];
      return !a || !a.isCorrect;
    });

    const filteredQuestions = exam.questions.filter((q) => {
      const a = attempt.answers[q.id] || {};
      if (state.reviewFilter === 'wrong') return !a.isCorrect;
      if (state.reviewFilter === 'flagged') return Boolean(a.flagged);
      return true;
    });

    const renderBreakdownRows = (map, labelFn) => Object.entries(map || {}).map(([k, v]) => {
      const p = Math.round((v.earned / Math.max(1, v.total)) * 100);
      return `
        <div class="breakdown-row">
          <div class="breakdown-row-head">
            <span>${escapeHtml(labelFn ? labelFn(k) : k)}</span>
            <strong>${v.earned % 1 === 0 ? v.earned : v.earned.toFixed(1)}/${v.total} (${p}%)</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${p}%"></div></div>
        </div>
      `;
    }).join('');

    const container = $('arena-results');
    container.classList.toggle('print-hide-answers', state.printHideAnswers);

    const summaryMsg = pct >= 80 ? t('resultsGreat') : pct >= 60 ? t('resultsSolid') : t('resultsPractice');
    const ch = exam.challenge;
    const chWon = ch && (pct > ch.scorePct || (pct === ch.scorePct && attempt.durationSec <= ch.durationSec));
    const challengeHtml = ch ? `
      <div class="challenge-compare ${chWon ? 'won' : ''}">
        <div>
          <strong>${chWon ? '🏆' : '⚔️'} ${escapeHtml(chWon
            ? t('challengeWon', { name: ch.name, yours: pct, theirs: ch.scorePct })
            : t('challengeLost', { name: ch.name, theirs: ch.scorePct, time: formatDuration(ch.durationSec) }))}</strong>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-rematch-challenge">${escapeHtml(t('challengeRematchBtn'))}</button>
      </div>
    ` : '';

    container.innerHTML = `
      ${challengeHtml}
      <div class="card results-hero">
        <div class="score-ring-wrap">
          <svg width="132" height="132" viewBox="0 0 132 132">
            <circle cx="66" cy="66" r="${radius}" fill="none" stroke="var(--surface-2)" stroke-width="11" />
            <circle cx="66" cy="66" r="${radius}" fill="none" stroke="${ringColor}" stroke-width="11"
              stroke-linecap="round" stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"
              transform="rotate(-90 66 66)" />
          </svg>
          <div class="score-ring-center">
            <div class="score-pct">${pct}%</div>
            <div class="score-grade">${escapeHtml(t('gradeLabel', { g: grade }))}</div>
          </div>
        </div>

        <div class="results-summary">
          <h2>${escapeHtml(exam.title)}</h2>
          <div class="subtitle">${escapeHtml(summaryMsg)}</div>
          <div class="results-stats-row">
            <div class="mini-stat"><div class="mini-stat-label">${escapeHtml(t('correctStat'))}</div><div class="mini-stat-val">${attempt.correctCount} / ${attempt.totalCount}</div></div>
            <div class="mini-stat"><div class="mini-stat-label">${escapeHtml(t('timeSpentStat'))}</div><div class="mini-stat-val">${formatDuration(attempt.durationSec)}</div></div>
            <div class="mini-stat"><div class="mini-stat-label">${escapeHtml(t('modeStat'))}</div><div class="mini-stat-val">${escapeHtml(attempt.mode === 'exam' ? t('modeExamTitle') : t('modePracticeTitle'))}</div></div>
          </div>
        </div>

        <div class="results-actions no-print">
          ${missedQuestions.length > 0 ? `<button class="btn btn-primary" id="btn-retake-missed">${escapeHtml(t('retakeMissed', { n: missedQuestions.length }))}</button>` : ''}
          <button class="btn btn-secondary" id="btn-retake-full">${escapeHtml(t('retakeFull'))}</button>
          <button class="btn btn-secondary" id="btn-edit-results">${escapeHtml(t('editQuestionsBtn'))}</button>
          <button class="btn btn-secondary" id="btn-share-results">${escapeHtml(t('shareQuizBtn'))}</button>
          <button class="btn btn-secondary" id="btn-score-card">📸 ${escapeHtml(t('scoreCardBtn'))}</button>
          <button class="btn btn-ghost" id="btn-results-new-exam">${escapeHtml(t('createNewExam'))}</button>
        </div>
      </div>

      <div class="breakdown-grid no-print">
        <div class="card">
          <div class="card-header"><h2>${escapeHtml(t('byTypeTitle'))}</h2></div>
          ${renderBreakdownRows(attempt.breakdownByType, formatTypeLabel)}
        </div>
        <div class="card">
          <div class="card-header"><h2>${escapeHtml(t('byDocTitle'))}</h2></div>
          ${renderBreakdownRows(attempt.breakdownByDoc)}
        </div>
      </div>

      <div class="review-toolbar no-print">
        <div class="subject-pills">
          <button class="pill ${state.reviewFilter === 'all' ? 'active' : ''}" data-rev-filter="all">${escapeHtml(t('filterAll', { n: exam.questions.length }))}</button>
          <button class="pill ${state.reviewFilter === 'wrong' ? 'active' : ''}" data-rev-filter="wrong">${escapeHtml(t('filterMissed', { n: missedQuestions.length }))}</button>
          <button class="pill ${state.reviewFilter === 'flagged' ? 'active' : ''}" data-rev-filter="flagged">${escapeHtml(t('filterFlagged'))}</button>
        </div>
        <div class="inline-actions wrap">
          <label class="inline-actions" style="font-size:0.84rem;cursor:pointer;">
            <input type="checkbox" id="cb-print-blank" ${state.printHideAnswers ? 'checked' : ''} />
            <span>${escapeHtml(t('hideAnswersPrint'))}</span>
          </label>
          <button class="btn btn-secondary btn-sm" id="btn-print-exam">${escapeHtml(t('printSavePdf'))}</button>
        </div>
      </div>

      <div class="review-list">
        ${filteredQuestions.length ? filteredQuestions.map((q) => {
          const idx = exam.questions.indexOf(q);
          const a = attempt.answers[q.id] || {};
          const statusCls = a.status === 'correct' ? 'is-correct' : a.status === 'partial' ? 'is-partial' : 'is-wrong';
          const statusText = a.status === 'correct' ? t('statusCorrect') : a.status === 'partial' ? t('statusPartial') : t('statusIncorrect');
          const canSelfGrade = q.type === 'short' && !a.isCorrect;

          return `
            <div class="review-item ${statusCls}">
              <div class="question-meta-row">
                <div class="q-badges">
                  <span class="q-badge">Q${idx + 1}</span>
                  <span class="q-badge type">${escapeHtml(formatTypeLabel(q.type))}</span>
                  <span class="q-badge q-result-badge">${escapeHtml(statusText)}</span>
                  ${a.guessed && a.isCorrect ? `<span class="q-badge" style="background:var(--warning-soft);color:var(--warning-ink);">${escapeHtml(t('luckyGuessTag'))}</span>` : ''}
                </div>
                <button type="button" class="source-link-btn btn-show-source" data-doc="${escapeHtml(q.sourceDocName)}" data-page="${q.sourcePage || 1}" data-snippet="${escapeHtml(q.explanation || q.correctAnswer)}">
                  📖 ${escapeHtml(q.sourceDocName)} · ${escapeHtml(t('pageLabel'))} ${q.sourcePage || 1}
                </button>
              </div>
              <div style="font-weight:600;margin-bottom:8px;">${escapeHtml(q.prompt).replace(/\n/g, '<br>')}</div>
              <div class="review-answer-compare">
                <div class="answer-box">
                  <div class="answer-box-label">${escapeHtml(t('yourAnswer'))}</div>
                  <div>${a.userAnswer ? escapeHtml(a.userAnswer) : `<em style="color:var(--text-subtle);">${escapeHtml(t('unansweredLabel'))}</em>`}</div>
                </div>
                <div class="answer-box">
                  <div class="answer-box-label">${escapeHtml(t('expectedAnswer'))}</div>
                  <div>${escapeHtml(q.correctAnswer)}</div>
                </div>
              </div>
              <div class="feedback-explanation" style="color:var(--text-muted);">${escapeHtml(q.explanation || '')}</div>
              ${canSelfGrade ? `
                <div class="inline-actions no-print" style="margin-top:10px;">
                  <button class="btn btn-secondary btn-xs btn-mark-correct" data-qid="${escapeHtml(q.id)}">${escapeHtml(t('markCorrectBtn'))}</button>
                  ${isAiConfigured() ? `<button class="btn btn-ghost btn-xs btn-ai-grade" data-qid="${escapeHtml(q.id)}">${escapeHtml(t('gradeWithAiBtn'))}</button>` : ''}
                </div>
              ` : ''}
            </div>
          `;
        }).join('') : `<div class="card">${escapeHtml(t('noMatchingQuestions'))}</div>`}
      </div>
    `;

    const retakeMissedBtn = $('btn-retake-missed');
    if (retakeMissedBtn) {
      retakeMissedBtn.addEventListener('click', async () => {
        const subExam = {
          id: Storage.uid('exm'),
          title: `${exam.title} (${t('filterFlagged') === 'Liputetut' ? 'Kertaus' : 'Missed Review'})`,
          mode: 'practice',
          engine: exam.engine,
          sourceDocIds: exam.sourceDocIds,
          sourceDocNames: exam.sourceDocNames,
          config: Object.assign({}, exam.config, { count: missedQuestions.length }),
          questions: missedQuestions,
          createdAt: Date.now(),
          status: 'in_progress',
          savedState: null
        };
        await Storage.exams.save(subExam);
        await reloadData();
        startExamSession(subExam);
      });
    }

    $('btn-retake-full').addEventListener('click', () => {
      startExamSession(exam);
    });

    const editResBtn = $('btn-edit-results');
    if (editResBtn) editResBtn.addEventListener('click', () => openEditExamModal(exam));

    const rematchBtn = $('btn-rematch-challenge');
    if (rematchBtn) rematchBtn.addEventListener('click', () => openShareModal(exam, attempt));

    const shareResBtn = $('btn-share-results');
    if (shareResBtn) shareResBtn.addEventListener('click', () => openShareModal(exam, attempt));

    const scoreCardBtn = $('btn-score-card');
    if (scoreCardBtn && Polish) {
      scoreCardBtn.addEventListener('click', async () => {
        const streak = Storage.getStudyStreakStats(state.settings.dailyGoal).currentStreak;
        await Polish.shareOrDownloadScoreCard({
          title: exam.title,
          modeLabel: attempt.mode === 'exam' ? t('modeExamTitle') : t('modePracticeTitle'),
          scorePct: pct,
          grade,
          stats: [
            { label: t('correctStat'), value: `${attempt.correctCount}/${attempt.totalCount}` },
            { label: t('timeSpentStat'), value: formatDuration(attempt.durationSec) },
            { label: 'STREAK', value: `${streak}d` }
          ]
        });
        showToast(t('toastScoreCardSaved'), 'success');
        trackEvent('exported-score-card', 'Exported Score Card PNG');
      });
    }

    container.querySelectorAll('.btn-show-source').forEach((btn) => {
      btn.addEventListener('click', () => {
        openSourceContextModal(btn.dataset.doc, btn.dataset.page, btn.dataset.snippet);
      });
    });

    $('btn-results-new-exam').addEventListener('click', () => switchView('create'));

    container.querySelectorAll('[data-rev-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.reviewFilter = btn.dataset.revFilter;
        renderResultsView();
      });
    });

    $('cb-print-blank').addEventListener('change', (e) => {
      state.printHideAnswers = e.target.checked;
      container.classList.toggle('print-hide-answers', state.printHideAnswers);
    });

    $('btn-print-exam').addEventListener('click', () => global.print());

    container.querySelectorAll('.btn-mark-correct').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const qid = btn.dataset.qid;
        const a = attempt.answers[qid];
        if (!a) return;
        a.isCorrect = true;
        a.score = 1;
        a.status = 'correct';
        a.feedback = t('feedbackCorrect');
        recomputeAttemptTotals(attempt, exam);
        await Storage.attempts.save(attempt);
        await reloadData();
        renderResultsView();
      });
    });

    container.querySelectorAll('.btn-ai-grade').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const qid = btn.dataset.qid;
        const q = exam.questions.find((item) => item.id === qid);
        const a = attempt.answers[qid];
        if (!q || !a) return;
        btn.disabled = true;
        btn.textContent = t('gradingBtn');
        try {
          const res = await AiGen.gradeShortAnswer(q, a.userAnswer, state.settings);
          a.isCorrect = res.isCorrect;
          a.score = res.score;
          a.status = res.status;
          a.feedback = res.feedback;
          recomputeAttemptTotals(attempt, exam);
          await Storage.attempts.save(attempt);
          await reloadData();
          renderResultsView();
          showToast(res.feedback || 'AI grading complete.', 'success');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = t('gradeWithAiBtn');
          showToast(err.message, 'error');
        }
      });
    });
  }

  function recomputeAttemptTotals(attempt, exam) {
    let earned = 0;
    let correct = 0;
    for (const q of exam.questions) {
      const a = attempt.answers[q.id];
      if (!a) continue;
      earned += a.score || 0;
      if (a.isCorrect) correct++;
    }
    attempt.earnedPoints = earned;
    attempt.correctCount = correct;
    attempt.scorePct = Math.round((earned / Math.max(1, exam.questions.length)) * 100);
  }

  // ---------- Flashcards Mode (with Read-Aloud & Anki Export) ----------
  function pickSpeechLang(text) {
    const sample = (text || '').toLowerCase();
    if (/[äöå]/i.test(sample) || /\b(on|ja|että|joka|tarkoittaa|voidaan)\b/.test(sample)) return 'fi-FI';
    return I18n.getLanguage() === 'fi' ? 'fi-FI' : 'en-US';
  }

  function speakText(text, onEnd) {
    if (!global.speechSynthesis || typeof global.SpeechSynthesisUtterance !== 'function') {
      showToast(t('toastNoSpeech'), 'warning');
      if (onEnd) onEnd();
      return;
    }
    global.speechSynthesis.cancel();
    const utter = new global.SpeechSynthesisUtterance(String(text || '').replace(/\n+/g, '. '));
    utter.lang = pickSpeechLang(text);
    utter.rate = 0.98;
    utter.onend = () => {
      state.isSpeaking = false;
      if (onEnd) onEnd();
    };
    utter.onerror = () => {
      state.isSpeaking = false;
      if (onEnd) onEnd();
    };
    state.isSpeaking = true;
    global.speechSynthesis.speak(utter);
  }

  function runHandsFreeStep(deck) {
    if (!state.handsFreeActive || !deck.length) return;
    const card = deck[state.flashcardIdx % deck.length];
    state.flashcardFlipped = false;
    renderFlashcards();

    speakText(card.front, () => {
      if (!state.handsFreeActive) return;
      state.handsFreeTimer = setTimeout(() => {
        if (!state.handsFreeActive) return;
        state.flashcardFlipped = true;
        const cardEl = $('active-flashcard');
        if (cardEl) cardEl.classList.add('flipped');
        speakText(card.back, () => {
          if (!state.handsFreeActive) return;
          state.handsFreeTimer = setTimeout(() => {
            if (!state.handsFreeActive) return;
            state.flashcardIdx = (state.flashcardIdx + 1) % deck.length;
            runHandsFreeStep(deck);
          }, 1100);
        });
      }, 900);
    });
  }

  function startFlashcardsSession(title, cards) {
    stopTimer();
    stopSpeech();
    stopMatchTimer();
    state.activeExam = null;
    state.activeAttempt = null;
    state.activeResultsExam = null;
    state.matchSession = null;
    state.cheatSheet = null;
    state.flashcards = cards;
    state.flashcardTitle = title;
    state.flashcardIdx = 0;
    state.flashcardFlipped = false;
    state.flashcardUnmasteredOnly = false;
    $('arena-active-dot').classList.remove('hidden');
    renderArenaVisibility();
    renderFlashcards();
  }

  function renderFlashcards() {
    const deck = state.flashcardUnmasteredOnly
      ? state.flashcards.filter((c) => !c.mastered)
      : state.flashcards;
    const masteredCount = state.flashcards.filter((c) => c.mastered).length;
    const container = $('arena-flashcards');

    if (!deck.length) {
      stopSpeech();
      container.innerHTML = `
        <div class="empty-state">
          <h3>${escapeHtml(t('fcMasteredAllTitle'))}</h3>
          <p>${escapeHtml(t('fcMasteredAllText', { n: state.flashcards.length }))}</p>
          <div class="inline-actions" style="justify-content:center;">
            <button class="btn btn-primary" id="btn-fc-show-all">${escapeHtml(t('fcReviewAll'))}</button>
            <button class="btn btn-secondary" id="btn-fc-exit">${escapeHtml(t('fcCreateNew'))}</button>
          </div>
        </div>
      `;
      $('btn-fc-show-all').addEventListener('click', () => {
        state.flashcardUnmasteredOnly = false;
        state.flashcardIdx = 0;
        renderFlashcards();
      });
      $('btn-fc-exit').addEventListener('click', () => switchView('create'));
      return;
    }

    if (state.flashcardIdx >= deck.length) state.flashcardIdx = 0;
    const card = deck[state.flashcardIdx];
    const pct = Math.round((masteredCount / state.flashcards.length) * 100);

    container.innerHTML = `
      <div class="flashcard-shell">
        <div class="arena-topbar">
          <div>
            <div class="arena-title">${escapeHtml(state.flashcardTitle || t('modeFlashTitle'))}</div>
            <div class="arena-sub">${escapeHtml(t('fcCardProgress', { i: state.flashcardIdx + 1, t: deck.length, m: masteredCount, total: state.flashcards.length, pct }))}</div>
          </div>
          <div class="inline-actions wrap">
            <label class="inline-actions" style="font-size:0.84rem;cursor:pointer;">
              <input type="checkbox" id="cb-fc-unmastered" ${state.flashcardUnmasteredOnly ? 'checked' : ''} />
              <span>${escapeHtml(t('fcStillLearningOnly'))}</span>
            </label>
            <button class="btn btn-secondary btn-sm" id="btn-fc-speak">🔊 ${escapeHtml(t('speakBtn'))}</button>
            <button class="btn ${state.handsFreeActive ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btn-fc-handsfree">${escapeHtml(state.handsFreeActive ? t('handsFreeStop') : t('handsFreeStart'))}</button>
            <button class="btn btn-secondary btn-sm" id="btn-fc-anki">${escapeHtml(t('exportAnkiBtn'))}</button>
            <button class="btn btn-secondary btn-sm" id="btn-fc-shuffle">${escapeHtml(t('fcShuffle'))}</button>
          </div>
        </div>

        <div class="flashcard-stage">
          <div class="flashcard ${state.flashcardFlipped ? 'flipped' : ''}" id="active-flashcard" tabindex="0" role="button" aria-label="Flip flashcard">
            <span class="swipe-badge right" id="swipe-badge-right">${escapeHtml(t('swipeMasteredTag'))}</span>
            <span class="swipe-badge left" id="swipe-badge-left">${escapeHtml(t('swipeLearningTag'))}</span>
            <div class="flashcard-face">
              <span class="flashcard-side-label">${escapeHtml(t('fcFrontHint'))}</span>
              <div class="flashcard-main-text">${escapeHtml(card.front).replace(/\n/g, '<br>')}</div>
              <div class="flashcard-citation">
                <button type="button" class="source-link-btn btn-fc-show-source" data-doc="${escapeHtml(card.sourceDocName)}" data-page="${card.sourcePage || 1}" data-snippet="${escapeHtml(card.back)}">
                  📖 ${escapeHtml(card.sourceDocName)} · ${escapeHtml(t('pageLabel'))} ${card.sourcePage || 1}
                </button>
              </div>
            </div>
            <div class="flashcard-face flashcard-back">
              <span class="flashcard-side-label">${escapeHtml(t('fcAnswerLabel'))}</span>
              <div class="flashcard-main-text">${escapeHtml(card.back).replace(/\n/g, '<br>')}</div>
              <div class="flashcard-citation">${escapeHtml(card.mastered ? t('fcMarkedMastered') : t('fcFlipBack'))}</div>
            </div>
          </div>
        </div>
        <div class="helper-text" style="text-align:center;margin:-6px 0 12px;font-size:0.78rem;">${escapeHtml(t('swipeHint'))}</div>

        <div class="flashcard-controls">
          <button class="btn btn-secondary" id="btn-fc-prev">&larr; ${escapeHtml(t('prevBtn'))}</button>
          <div class="inline-actions">
            <button class="btn btn-danger-outline" id="btn-fc-learning">${escapeHtml(t('fcStillLearning'))}</button>
            <button class="btn btn-success" id="btn-fc-mastered">${escapeHtml(t('fcMastered'))}</button>
          </div>
          <button class="btn btn-primary" id="btn-fc-next">${escapeHtml(t('nextBtn'))} &rarr;</button>
        </div>
      </div>
    `;

    const cardEl = $('active-flashcard');
    const badgeRight = $('swipe-badge-right');
    const badgeLeft = $('swipe-badge-left');
    let dragStartX = null;
    let dragDeltaX = 0;

    cardEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.btn-fc-show-source')) return;
      dragStartX = e.clientX;
      dragDeltaX = 0;
      cardEl.classList.add('dragging');
      if (cardEl.setPointerCapture) {
        try { cardEl.setPointerCapture(e.pointerId); } catch (_err) {}
      }
    });

    cardEl.addEventListener('pointermove', (e) => {
      if (dragStartX === null) return;
      dragDeltaX = e.clientX - dragStartX;
      if (Math.abs(dragDeltaX) < 10) return;
      const rot = Math.max(-14, Math.min(14, dragDeltaX * 0.06));
      const baseFlip = state.flashcardFlipped ? 'rotateY(180deg) ' : '';
      cardEl.style.transform = `${baseFlip}translateX(${dragDeltaX}px) rotate(${rot}deg)`;
      if (badgeRight) badgeRight.style.opacity = dragDeltaX > 25 ? String(Math.min(1, dragDeltaX / 95)) : '0';
      if (badgeLeft) badgeLeft.style.opacity = dragDeltaX < -25 ? String(Math.min(1, -dragDeltaX / 95)) : '0';
    });

    const markAndAdvance = (isMastered) => {
      stopSpeech();
      card.mastered = isMastered;
      Storage.recordStudyActivity(1);
      updateStreakSidebarPill();
      if (Polish) Polish.playSound(isMastered ? 'correct' : 'wrong', state.settings.soundEnabled);
      state.flashcardIdx = (state.flashcardIdx + 1) % Math.max(1, deck.length);
      state.flashcardFlipped = false;
      renderFlashcards();
    };

    const endSwipe = () => {
      if (dragStartX === null) return;
      cardEl.classList.remove('dragging');
      const dx = dragDeltaX;
      dragStartX = null;
      dragDeltaX = 0;
      cardEl.style.transform = '';
      if (badgeRight) badgeRight.style.opacity = '0';
      if (badgeLeft) badgeLeft.style.opacity = '0';

      if (dx > 88) {
        markAndAdvance(true);
      } else if (dx < -88) {
        markAndAdvance(false);
      }
    };

    cardEl.addEventListener('pointerup', endSwipe);
    cardEl.addEventListener('pointercancel', endSwipe);

    cardEl.addEventListener('click', (e) => {
      if (e.target.closest('.btn-fc-show-source')) return;
      if (Math.abs(dragDeltaX) > 12) return;
      state.flashcardFlipped = !state.flashcardFlipped;
      cardEl.classList.toggle('flipped', state.flashcardFlipped);
      if (Polish) Polish.playSound('flip', state.settings.soundEnabled);
    });

    const fcSrcBtn = container.querySelector('.btn-fc-show-source');
    if (fcSrcBtn) {
      fcSrcBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSourceContextModal(fcSrcBtn.dataset.doc, fcSrcBtn.dataset.page, fcSrcBtn.dataset.snippet);
      });
    }

    $('btn-fc-speak').addEventListener('click', () => {
      const sideText = state.flashcardFlipped ? card.back : card.front;
      speakText(sideText);
    });

    $('btn-fc-handsfree').addEventListener('click', () => {
      if (state.handsFreeActive) {
        stopSpeech();
        renderFlashcards();
      } else {
        state.handsFreeActive = true;
        runHandsFreeStep(deck);
      }
    });

    $('btn-fc-anki').addEventListener('click', () => {
      StudyTools.exportFlashcardsToAnkiTsv(state.flashcardTitle || 'studyforge', state.flashcards);
      showToast(t('toastAnkiExported', { n: state.flashcards.length }), 'success');
    });

    $('cb-fc-unmastered').addEventListener('change', (e) => {
      stopSpeech();
      state.flashcardUnmasteredOnly = e.target.checked;
      state.flashcardIdx = 0;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-shuffle').addEventListener('click', () => {
      stopSpeech();
      state.flashcards = state.flashcards.slice().sort(() => Math.random() - 0.5);
      state.flashcardIdx = 0;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-prev').addEventListener('click', () => {
      stopSpeech();
      state.flashcardIdx = (state.flashcardIdx - 1 + deck.length) % deck.length;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-next').addEventListener('click', () => {
      stopSpeech();
      state.flashcardIdx = (state.flashcardIdx + 1) % deck.length;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-learning').addEventListener('click', () => {
      stopSpeech();
      card.mastered = false;
      Storage.recordStudyActivity(1);
      updateStreakSidebarPill();
      state.flashcardIdx = (state.flashcardIdx + 1) % deck.length;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-mastered').addEventListener('click', () => {
      stopSpeech();
      card.mastered = true;
      Storage.recordStudyActivity(1);
      updateStreakSidebarPill();
      state.flashcardIdx = (state.flashcardIdx + 1) % Math.max(1, deck.length);
      state.flashcardFlipped = false;
      renderFlashcards();
    });
  }

  // ---------- Tap-to-Match Game Mode ----------
  function shuffleArr(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function startMatchSession(title, pairs, docKey) {
    stopTimer();
    stopSpeech();
    stopMatchTimer();
    state.activeExam = null;
    state.activeAttempt = null;
    state.activeResultsExam = null;
    state.flashcards = [];
    state.cheatSheet = null;

    const roundSize = 6;
    const totalRounds = Math.ceil(pairs.length / roundSize);
    state.matchSession = {
      title,
      docKey: docKey || title,
      allPairs: shuffleArr(pairs),
      roundSize,
      roundIdx: 0,
      totalRounds,
      elapsedMs: 0,
      mistakes: 0,
      selectedLeftId: null,
      selectedRightId: null,
      matchedIds: new Set(),
      wrongPair: null,
      leftOrder: [],
      rightOrder: [],
      roundStartMs: 0,
      completed: false,
      newBest: false
    };
    setupMatchRound(0);
    $('arena-active-dot').classList.remove('hidden');
    renderArenaVisibility();
    renderMatchGame();
  }

  function setupMatchRound(roundIdx) {
    const ms = state.matchSession;
    if (!ms) return;
    stopMatchTimer();
    const start = roundIdx * ms.roundSize;
    const slice = ms.allPairs.slice(start, start + ms.roundSize);
    ms.roundIdx = roundIdx;
    ms.leftOrder = shuffleArr(slice.map((p) => ({ id: p.id, text: p.left })));
    ms.rightOrder = shuffleArr(slice.map((p) => ({ id: p.id, text: p.right })));
    ms.matchedIds = new Set();
    ms.selectedLeftId = null;
    ms.selectedRightId = null;
    ms.wrongPair = null;
    ms.roundStartMs = Date.now();

    state.matchTimer = setInterval(() => {
      if (!state.matchSession || state.matchSession.completed) {
        stopMatchTimer();
        return;
      }
      const el = $('match-timer-pill');
      const liveMs = ms.elapsedMs + (Date.now() - ms.roundStartMs);
      if (el) el.textContent = `${(liveMs / 1000).toFixed(1)}s`;
    }, 100);
  }

  function renderMatchGame() {
    const ms = state.matchSession;
    const container = $('arena-match');
    if (!ms || !container) return;

    const bestMs = Storage.getMatchBestMs(ms.docKey);
    const liveSec = ((ms.elapsedMs + (ms.completed ? 0 : (Date.now() - ms.roundStartMs))) / 1000).toFixed(1);

    if (ms.completed) {
      const totalSec = (ms.elapsedMs / 1000).toFixed(1);
      container.innerHTML = `
        <div class="empty-state">
          <h3>${escapeHtml(t('matchCompleteTitle'))}</h3>
          <p>${escapeHtml(t('matchCompleteStats', { time: `${totalSec}s`, mistakes: ms.mistakes }))}</p>
          ${ms.newBest ? `<div class="topic-chip" style="background:var(--success-soft);color:var(--success-ink);margin-bottom:14px;">🏆 ${escapeHtml(t('matchNewBest'))}</div>` : ''}
          <div class="inline-actions" style="justify-content:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="btn-match-again">${escapeHtml(t('matchPlayAgain'))}</button>
            <button type="button" class="btn btn-secondary" id="btn-match-score-card">📸 ${escapeHtml(t('scoreCardBtn'))}</button>
            <button type="button" class="btn btn-secondary" id="btn-match-create">${escapeHtml(t('createNewExam'))}</button>
          </div>
        </div>
      `;
      $('btn-match-again').addEventListener('click', () => {
        startMatchSession(ms.title, ms.allPairs, ms.docKey);
      });
      if ($('btn-match-score-card') && Polish) {
        $('btn-match-score-card').addEventListener('click', async () => {
          const streak = Storage.getStudyStreakStats(state.settings.dailyGoal).currentStreak;
          await Polish.shareOrDownloadScoreCard({
            isMatch: true,
            title: ms.title,
            modeLabel: t('modeMatchTitle'),
            matchTime: `${totalSec}s`,
            newBest: ms.newBest,
            stats: [
              { label: 'PAIRS', value: String(ms.allPairs.length) },
              { label: 'MISTAKES', value: String(ms.mistakes) },
              { label: 'STREAK', value: `${streak}d` }
            ]
          });
          showToast(t('toastScoreCardSaved'), 'success');
          trackEvent('exported-score-card', 'Exported Score Card PNG');
        });
      }
      $('btn-match-create').addEventListener('click', () => switchView('create'));
      return;
    }

    container.innerHTML = `
      <div class="arena-topbar">
        <div>
          <div class="arena-title">${escapeHtml(ms.title)}</div>
          <div class="arena-sub">${escapeHtml(t('matchRound', { r: ms.roundIdx + 1, total: ms.totalRounds }))} · ${escapeHtml(t('matchMistakes', { n: ms.mistakes }))}${bestMs ? ` · ${escapeHtml(t('matchBestLabel', { t: `${(bestMs / 1000).toFixed(1)}s` }))}` : ''}</div>
        </div>
        <div class="timer-pill" id="match-timer-pill">${liveSec}s</div>
      </div>
      <p class="helper-text">${escapeHtml(t('matchHint'))}</p>
      <div class="match-grid">
        <div class="match-col">
          ${ms.leftOrder.map((item) => {
            const matched = ms.matchedIds.has(item.id);
            const selected = ms.selectedLeftId === item.id;
            const wrong = ms.wrongPair && ms.wrongPair.left === item.id;
            return `<button type="button" class="match-card ${matched ? 'matched' : ''} ${selected ? 'selected' : ''} ${wrong ? 'wrong-shake' : ''}" data-match-left="${escapeHtml(item.id)}" ${matched ? 'disabled' : ''}>${escapeHtml(item.text)}</button>`;
          }).join('')}
        </div>
        <div class="match-col">
          ${ms.rightOrder.map((item) => {
            const matched = ms.matchedIds.has(item.id);
            const selected = ms.selectedRightId === item.id;
            const wrong = ms.wrongPair && ms.wrongPair.right === item.id;
            return `<button type="button" class="match-card ${matched ? 'matched' : ''} ${selected ? 'selected' : ''} ${wrong ? 'wrong-shake' : ''}" data-match-right="${escapeHtml(item.id)}" ${matched ? 'disabled' : ''}>${escapeHtml(item.text)}</button>`;
          }).join('')}
        </div>
      </div>
    `;

    const checkMatchSelection = () => {
      if (!ms.selectedLeftId || !ms.selectedRightId) {
        renderMatchGame();
        return;
      }
      if (ms.selectedLeftId === ms.selectedRightId) {
        ms.matchedIds.add(ms.selectedLeftId);
        ms.selectedLeftId = null;
        ms.selectedRightId = null;
        ms.wrongPair = null;
        if (Polish) Polish.playSound('match', state.settings.soundEnabled);

        if (ms.matchedIds.size >= ms.leftOrder.length) {
          ms.elapsedMs += Date.now() - ms.roundStartMs;
          stopMatchTimer();
          Storage.recordStudyActivity(ms.leftOrder.length);
          updateStreakSidebarPill();

          if (ms.roundIdx + 1 < ms.totalRounds) {
            setupMatchRound(ms.roundIdx + 1);
          } else {
            ms.completed = true;
            ms.newBest = Storage.saveMatchBestMs(ms.docKey, ms.elapsedMs);
            if (Polish) {
              if (ms.mistakes === 0 && typeof Polish.triggerStarshipFlyby === 'function') {
                Polish.triggerStarshipFlyby(t('fxPerfectBanner'), state.settings.soundEnabled);
              } else {
                Polish.playSound('complete', state.settings.soundEnabled);
              }
            }
          }
        }
        renderMatchGame();
      } else {
        ms.mistakes++;
        ms.wrongPair = { left: ms.selectedLeftId, right: ms.selectedRightId };
        if (Polish) Polish.playSound('wrong', state.settings.soundEnabled);
        renderMatchGame();
        setTimeout(() => {
          if (!state.matchSession) return;
          ms.selectedLeftId = null;
          ms.selectedRightId = null;
          ms.wrongPair = null;
          renderMatchGame();
        }, 380);
      }
    };

    container.querySelectorAll('[data-match-left]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ms.selectedLeftId = btn.dataset.matchLeft;
        checkMatchSelection();
      });
    });

    container.querySelectorAll('[data-match-right]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ms.selectedRightId = btn.dataset.matchRight;
        checkMatchSelection();
      });
    });
  }

  // ---------- Cheat Sheet / Study Summary Mode ----------
  function startCheatSheetSession(title, sheet) {
    stopTimer();
    stopSpeech();
    stopMatchTimer();
    state.activeExam = null;
    state.activeAttempt = null;
    state.activeResultsExam = null;
    state.flashcards = [];
    state.matchSession = null;
    state.cheatSheet = { title, data: sheet };
    state.cheatSheetQuery = '';
    $('arena-active-dot').classList.remove('hidden');
    renderArenaVisibility();
    renderCheatSheet();
  }

  function renderCheatSheet() {
    const cs = state.cheatSheet;
    const container = $('arena-cheatsheet');
    if (!cs || !container) return;
    const q = (state.cheatSheetQuery || '').trim().toLowerCase();
    const d = cs.data;

    const defs = (d.definitions || []).filter((item) => !q || `${item.term} ${item.definition}`.toLowerCase().includes(q));
    const formulas = (d.formulas || []).filter((item) => !q || item.text.toLowerCase().includes(q));
    const takeaways = (d.takeaways || []).filter((item) => !q || item.text.toLowerCase().includes(q));
    const tables = (d.tables || []).filter((tbl) => !q || JSON.stringify(tbl).toLowerCase().includes(q));

    container.innerHTML = `
      <div class="arena-topbar no-print">
        <div>
          <div class="arena-title">${escapeHtml(cs.title)}</div>
          <div class="arena-sub">${escapeHtml(t('modeCheatTitle'))} · ${defs.length} ${escapeHtml(t('csTermsTitle').toLowerCase())}</div>
        </div>
        <div class="inline-actions wrap">
          <input type="search" id="cs-search-input" class="input-compact" placeholder="${escapeHtml(t('csSearchPlaceholder'))}" value="${escapeHtml(state.cheatSheetQuery)}" />
          <button type="button" class="btn btn-secondary btn-sm" id="btn-cs-print">${escapeHtml(t('csPrintBtn'))}</button>
        </div>
      </div>

      ${defs.length ? `
        <div class="card cheatsheet-section">
          <h2>${escapeHtml(t('csTermsTitle'))}</h2>
          <div class="cs-term-grid">
            ${defs.map((item) => `
              <div class="cs-term-card">
                <div class="cs-term-name">${escapeHtml(item.term)}</div>
                <div class="cs-term-def">${escapeHtml(item.definition)}</div>
                <div class="subtitle" style="font-size:0.74rem;margin-top:6px;">${escapeHtml(item.docName)} · ${escapeHtml(t('pageLabel'))} ${item.pageNum}</div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${formulas.length ? `
        <div class="card cheatsheet-section">
          <h2>${escapeHtml(t('csFormulasTitle'))}</h2>
          <div class="cs-formula-list">
            ${formulas.map((item) => `
              <div class="cs-formula-item">
                <div>${escapeHtml(item.text)}</div>
                <div class="subtitle" style="font-size:0.74rem;margin-top:3px;">${escapeHtml(item.docName)} · ${escapeHtml(t('pageLabel'))} ${item.pageNum}</div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${tables.length ? `
        <div class="card cheatsheet-section">
          <h2>${escapeHtml(t('csTablesTitle'))}</h2>
          ${tables.map((tbl) => `
            <div class="cs-table-wrap">
              <table class="cs-table">
                <thead><tr>${tbl.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
                <tbody>${tbl.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${takeaways.length ? `
        <div class="card cheatsheet-section">
          <h2>${escapeHtml(t('csTakeawaysTitle'))}</h2>
          <div class="cs-formula-list">
            ${takeaways.map((item) => `
              <div class="cs-formula-item" style="border-left-color:var(--success);">
                <div>${escapeHtml(item.text)}</div>
                <div class="subtitle" style="font-size:0.74rem;margin-top:3px;">${escapeHtml(item.docName)} · ${escapeHtml(t('pageLabel'))} ${item.pageNum}</div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${!defs.length && !formulas.length && !tables.length && !takeaways.length ? `<div class="card">${escapeHtml(t('csEmpty'))}</div>` : ''}
    `;

    const searchInp = $('cs-search-input');
    if (searchInp) {
      searchInp.addEventListener('input', (e) => {
        state.cheatSheetQuery = e.target.value;
        renderCheatSheet();
      });
    }
    const printBtn = $('btn-cs-print');
    if (printBtn) printBtn.addEventListener('click', () => global.print());
  }

  // ---------- Share Quiz Modal & Hash Loader ----------
  async function refreshShareLinkAndQr() {
    const exam = state.shareExam;
    if (!exam) return;
    const chWrap = $('share-challenge-wrap');
    const includeCb = $('share-include-challenge');
    const nameInp = $('share-challenger-name');

    let challenge = null;
    if (state.shareAttempt && includeCb && includeCb.checked) {
      const nick = (nameInp && nameInp.value.trim()) || Storage.getReminderPrefs().nickname || 'Friend';
      Storage.saveReminderPrefs({ nickname: nick });
      challenge = {
        name: nick,
        scorePct: state.shareAttempt.scorePct,
        durationSec: state.shareAttempt.durationSec,
        correctCount: state.shareAttempt.correctCount,
        totalCount: state.shareAttempt.totalCount
      };
    }
    state.shareActiveChallenge = challenge;

    const encoded = await Share.encodeExamToHash(exam, challenge);
    $('share-quiz-url').value = encoded.url;
    $('share-quiz-warn').classList.toggle('hidden', !encoded.tooLong);

    const qrCanvas = $('share-qr-canvas');
    const qrNote = $('share-qr-note');
    if (qrCanvas && StudyTools) {
      const res = await StudyTools.renderQrToCanvas(qrCanvas, encoded.url);
      if (res.ok) {
        qrCanvas.classList.remove('hidden');
        if (qrNote) qrNote.textContent = t('qrScanHint');
      } else {
        qrCanvas.classList.add('hidden');
        if (qrNote) qrNote.textContent = res.reason === 'TOO_LONG' ? t('qrTooLongNote') : t('qrOfflineNote');
      }
    }
  }

  async function openShareModal(exam, attempt) {
    if (!exam || !exam.questions || !exam.questions.length) return;
    state.shareExam = exam;
    state.shareAttempt = attempt || null;
    state.shareActiveChallenge = null;
    $('share-quiz-title').textContent = exam.title || t('sharedBadge');

    const chWrap = $('share-challenge-wrap');
    const includeCb = $('share-include-challenge');
    const nameInp = $('share-challenger-name');
    if (chWrap) {
      chWrap.classList.toggle('hidden', !attempt);
      if (attempt) {
        if (includeCb) includeCb.checked = true;
        if (nameInp) nameInp.value = Storage.getReminderPrefs().nickname || '';
        const chLbl = $('share-challenge-label');
        if (chLbl) {
          chLbl.textContent = `${t('includeChallengeLabel')} (${attempt.scorePct}% · ${formatDuration(attempt.durationSec)})`;
        }
      }
    }

    try {
      const nativeBtn = $('btn-native-share');
      if (nativeBtn) nativeBtn.classList.toggle('hidden', typeof navigator.share !== 'function');
      openModal('modal-share-quiz');
      trackEvent('shared-quiz', 'Shared Quiz / QR');
      await refreshShareLinkAndQr();
    } catch (err) {
      showToast(err.message || 'Could not generate share link.', 'error');
    }
  }

  // ---------- Paste Notes, Exam Dates & Question Editor Modals ----------
  function openPasteNotesModal() {
    $('paste-title-input').value = '';
    $('paste-subject-input').value = ($('upload-subject-input') && $('upload-subject-input').value) || '';
    $('paste-content-input').value = '';
    openModal('modal-paste-notes');
  }

  function openExamDatesModal() {
    const dates = Object.assign({}, Storage.getExamDates());
    for (const doc of state.documents) {
      const s = (doc.subject || '').trim();
      if (s && s !== 'General' && dates[s] === undefined) dates[s] = '';
    }
    const prefs = Storage.getReminderPrefs();
    if ($('exam-pass-target')) $('exam-pass-target').value = String(prefs.passTarget || 80);
    if ($('exam-reminder-time')) $('exam-reminder-time').value = prefs.time || '18:00';
    if ($('exam-reminders-enabled')) $('exam-reminders-enabled').checked = Boolean(prefs.enabled);

    const listEl = $('exam-dates-list');
    const renderRows = () => {
      listEl.innerHTML = Object.entries(dates).map(([subj, dateVal]) => `
        <div class="inline-actions wrap" style="justify-content:space-between;padding:8px 10px;background:var(--surface-2);border-radius:var(--radius-sm);">
          <strong style="font-size:0.9rem;">${escapeHtml(subj)}</strong>
          <div class="inline-actions">
            <input type="date" class="input-compact exam-date-picker" data-subj="${escapeHtml(subj)}" value="${escapeHtml(dateVal || '')}" style="min-width:150px;" />
            <button type="button" class="btn btn-ghost btn-xs btn-del-exam-date" data-subj="${escapeHtml(subj)}">&times;</button>
          </div>
        </div>
      `).join('') || `<div class="helper-text" style="margin:0;">${escapeHtml(t('addSubjectPlaceholder'))}</div>`;

      listEl.querySelectorAll('.exam-date-picker').forEach((inp) => {
        inp.addEventListener('change', () => { dates[inp.dataset.subj] = inp.value; });
      });
      listEl.querySelectorAll('.btn-del-exam-date').forEach((btn) => {
        btn.addEventListener('click', () => {
          delete dates[btn.dataset.subj];
          renderRows();
        });
      });
    };
    renderRows();
    state.tempExamDates = dates;
    state.rerenderExamDates = renderRows;
    openModal('modal-exam-dates');
  }

  function renderOcclusionModalStage() {
    const deck = state.activeOccDeck;
    const edWrap = $('occlusion-editor-wrap');
    const plWrap = $('occlusion-player-wrap');
    const toggleBtn = $('btn-occlusion-toggle-study');
    if (!deck || !edWrap || !plWrap) return;

    const hasImageAndBoxes = Boolean(deck.imageDataUrl && deck.boxes && deck.boxes.length);
    if (toggleBtn) {
      toggleBtn.classList.toggle('hidden', !hasImageAndBoxes);
      toggleBtn.textContent = state.occStudyMode ? t('occEditModeBtn') : t('occStudyModeBtn');
    }

    if (state.occStudyMode && hasImageAndBoxes) {
      edWrap.classList.add('hidden');
      plWrap.classList.remove('hidden');
      Occlusion.mountPlayer(plWrap, deck, t, (count) => {
        Storage.recordStudyActivity(count);
        updateStreakSidebarPill();
        showToast(t('fcMasteredAllTitle'), 'success');
      });
    } else {
      plWrap.classList.add('hidden');
      edWrap.classList.remove('hidden');
      Occlusion.mountEditor(edWrap, deck, () => {
        const ready = Boolean(deck.imageDataUrl && deck.boxes && deck.boxes.length);
        if (toggleBtn) toggleBtn.classList.toggle('hidden', !ready);
      });
    }
  }

  function openOcclusionModal(deckId, startStudy) {
    const existing = deckId ? state.occlusionDecks.find((d) => d.id === deckId) : null;
    state.activeOccDeck = existing
      ? Object.assign({}, existing, { boxes: (existing.boxes || []).map((b) => Object.assign({}, b)) })
      : { id: Storage.uid('occ'), title: '', imageDataUrl: '', boxes: [], createdAt: Date.now() };
    state.occStudyMode = Boolean(startStudy && existing && existing.boxes && existing.boxes.length);
    if ($('occlusion-title-input')) $('occlusion-title-input').value = state.activeOccDeck.title || '';
    openModal('modal-occlusion');
    renderOcclusionModalStage();
  }

  function openEditExamModal(exam) {
    if (!exam || !Array.isArray(exam.questions)) return;
    state.editExam = exam;
    state.editDraftQuestions = exam.questions.map((q) => Object.assign({}, q, {
      options: Array.isArray(q.options) ? q.options.slice() : undefined
    }));
    renderEditExamList();
    openModal('modal-edit-exam');
  }

  function renderEditExamList() {
    const listEl = $('edit-exam-questions-list');
    if (!listEl) return;
    listEl.innerHTML = state.editDraftQuestions.map((q, idx) => `
      <div class="edit-q-card" data-qidx="${idx}">
        <div class="edit-q-head">
          <div class="q-badges">
            <span class="q-badge">Q${idx + 1}</span>
            <span class="q-badge type">${escapeHtml(formatTypeLabel(q.type))}</span>
          </div>
          <button type="button" class="btn btn-danger-outline btn-xs btn-del-edit-q" data-qidx="${idx}">${escapeHtml(t('deleteQuestionBtn'))}</button>
        </div>
        <textarea class="input edit-q-prompt" data-qidx="${idx}" rows="2">${escapeHtml(q.prompt)}</textarea>
        ${Array.isArray(q.options) && q.options.length ? `
          <div class="form-row">
            ${q.options.map((opt, oIdx) => `
              <input type="text" class="input edit-q-opt" data-qidx="${idx}" data-oidx="${oIdx}" value="${escapeHtml(opt)}" />
            `).join('')}
          </div>
        ` : ''}
        <div class="form-row">
          <div>
            <label style="font-size:0.78rem;color:var(--text-subtle);">${escapeHtml(t('expectedAnswer'))}</label>
            <input type="text" class="input edit-q-ans" data-qidx="${idx}" value="${escapeHtml(q.correctAnswer)}" />
          </div>
          <div>
            <label style="font-size:0.78rem;color:var(--text-subtle);">${escapeHtml(t('hintPrefix'))}</label>
            <input type="text" class="input edit-q-hint" data-qidx="${idx}" value="${escapeHtml(q.hint || '')}" />
          </div>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('.edit-q-prompt').forEach((el) => {
      el.addEventListener('input', () => { state.editDraftQuestions[parseInt(el.dataset.qidx, 10)].prompt = el.value; });
    });
    listEl.querySelectorAll('.edit-q-opt').forEach((el) => {
      el.addEventListener('input', () => {
        const q = state.editDraftQuestions[parseInt(el.dataset.qidx, 10)];
        if (q && q.options) q.options[parseInt(el.dataset.oidx, 10)] = el.value;
      });
    });
    listEl.querySelectorAll('.edit-q-ans').forEach((el) => {
      el.addEventListener('input', () => { state.editDraftQuestions[parseInt(el.dataset.qidx, 10)].correctAnswer = el.value; });
    });
    listEl.querySelectorAll('.edit-q-hint').forEach((el) => {
      el.addEventListener('input', () => { state.editDraftQuestions[parseInt(el.dataset.qidx, 10)].hint = el.value; });
    });
    listEl.querySelectorAll('.btn-del-edit-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.editDraftQuestions.length <= 1) return;
        state.editDraftQuestions.splice(parseInt(btn.dataset.qidx, 10), 1);
        renderEditExamList();
      });
    });
  }

  async function saveEditedExam(andShare) {
    const exam = state.editExam;
    if (!exam) return;
    exam.questions = state.editDraftQuestions.filter((q) => q && q.prompt && q.prompt.trim());
    if (exam.config) exam.config.count = exam.questions.length;
    await Storage.exams.save(exam);
    await reloadData();
    closeAllModals();

    if (state.activeExam && state.activeExam.id === exam.id) {
      state.activeExam = exam;
      if (state.activeIndex >= exam.questions.length) state.activeIndex = 0;
      renderActiveQuestion();
    } else if (state.activeResultsExam && state.activeResultsExam.id === exam.id) {
      state.activeResultsExam = exam;
      renderResultsView();
    }
    showToast(t('toastExamSaved'), 'success');
    if (andShare) openShareModal(exam);
  }

  async function checkSharedQuizHash() {
    const hash = global.location ? global.location.hash : '';
    if (!hash || !hash.startsWith('#quiz=')) return false;
    try {
      const sharedExam = await Share.decodeHashToExam(hash);
      if (!sharedExam) return false;
      await Storage.exams.save(sharedExam);
      await reloadData();
      if (global.history && global.history.replaceState) {
        global.history.replaceState(null, '', global.location.pathname + global.location.search);
      } else {
        global.location.hash = '';
      }
      startExamSession(sharedExam);
      switchView('arena');
      showToast(t('toastSharedQuizLoaded', { title: sharedExam.title }), 'success');
      trackEvent('opened-shared-quiz', 'Opened Shared Quiz Link');
      return true;
    } catch (err) {
      showToast(err.message || 'Could not load shared quiz link.', 'error');
      return false;
    }
  }

  async function startWeakSpotsDrill(dueOnly) {
    const now = Date.now();
    const list = dueOnly
      ? state.weakSpots.filter((w) => (w.nextReviewAt || 0) <= now)
      : state.weakSpots;
    const pool = list.length ? list : state.weakSpots;
    if (!pool.length) return;

    const questions = pool
      .slice()
      .sort((a, b) => (b.wrongCount || 0) - (a.wrongCount || 0))
      .slice(0, 20)
      .map((w) => Object.assign({}, w.question));

    const drillExam = {
      id: Storage.uid('exm'),
      title: t('weakDrillTitle'),
      mode: 'practice',
      engine: 'local',
      sourceDocIds: [],
      sourceDocNames: Array.from(new Set(questions.map((q) => q.sourceDocName || 'Study Notes'))),
      config: { count: questions.length, difficulty: 'mixed', types: ['mcq', 'tf', 'fill', 'short'], timeLimitMin: 0 },
      questions,
      createdAt: Date.now(),
      status: 'in_progress',
      savedState: null
    };

    await Storage.exams.save(drillExam);
    await reloadData();
    startExamSession(drillExam);
    switchView('arena');
    showToast(t('toastWeakDrilled', { n: questions.length }), 'success');
  }

  function renderStreakAndWeakPanels() {
    const streakPanel = $('streak-panel');
    const weakPanel = $('weak-spots-panel');
    const isFi = I18n.getLanguage() === 'fi';
    const weekdays = isFi ? ['Su', 'Ma', 'Ti', 'Ke', 'To', 'Pe', 'La'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    if (streakPanel) {
      const stats = Storage.getStudyStreakStats(state.settings.dailyGoal);
      const pct = Math.min(100, Math.round((stats.todayCount / Math.max(1, stats.dailyGoal)) * 100));
      const maxBar = Math.max(stats.dailyGoal, ...stats.last7Days.map((d) => d.count), 1);

      streakPanel.innerHTML = `
        <div class="streak-header">
          <h2>🔥 ${escapeHtml(t('streakPanelTitle'))}</h2>
          <div class="inline-actions">
            <label for="select-daily-goal" style="font-size:0.8rem;color:var(--text-subtle);">${escapeHtml(t('dailyGoalLabel'))}</label>
            <select id="select-daily-goal" class="input-compact" style="min-width:105px;padding:4px 8px;">
              ${[10, 20, 30, 50].map((g) => `<option value="${g}" ${stats.dailyGoal === g ? 'selected' : ''}>${escapeHtml(t('goalQuestionsPerDay', { n: g }))}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="streak-metrics">
          <div class="mini-stat"><div class="mini-stat-label">${escapeHtml(t('streakCurrent'))}</div><div class="mini-stat-val">${stats.currentStreak} ${escapeHtml(t('streakDaysUnit'))}</div></div>
          <div class="mini-stat"><div class="mini-stat-label">${escapeHtml(t('streakBest'))}</div><div class="mini-stat-val">${stats.bestStreak} ${escapeHtml(t('streakDaysUnit'))}</div></div>
          <div class="mini-stat"><div class="mini-stat-label">${escapeHtml(t('streakToday'))}</div><div class="mini-stat-val">${stats.todayCount} / ${stats.dailyGoal}</div></div>
        </div>
        <div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
        <div class="streak-days-grid">
          ${stats.last7Days.map((d) => {
            const hPct = Math.round((d.count / maxBar) * 100);
            return `
              <div class="streak-day-col ${d.metGoal ? 'met' : ''}" title="${escapeHtml(d.dateKey)}: ${d.count}">
                <div class="streak-day-track"><div class="streak-day-fill" style="height:${d.count > 0 ? Math.max(12, hPct) : 0}%"></div></div>
                <div class="streak-day-label">${weekdays[d.weekdayIdx]}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;

      const goalSel = $('select-daily-goal');
      if (goalSel) {
        goalSel.addEventListener('change', () => {
          state.settings = Storage.saveSettings({ dailyGoal: parseInt(goalSel.value, 10) || 20 });
          updateStreakSidebarPill();
          renderStreakAndWeakPanels();
        });
      }
    }

    if (weakPanel) {
      const now = Date.now();
      const due = state.weakSpots.filter((w) => (w.nextReviewAt || 0) <= now);
      const byDoc = {};
      for (const w of state.weakSpots) {
        const k = w.sourceDocName || 'Study Notes';
        byDoc[k] = (byDoc[k] || 0) + 1;
      }
      const docRows = Object.entries(byDoc)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, cnt]) => `<div class="weak-doc-row"><span>${escapeHtml(name)}</span><strong>${cnt}</strong></div>`)
        .join('');

      weakPanel.innerHTML = `
        <div class="weak-header">
          <h2>🎯 ${escapeHtml(t('weakPanelTitle'))}</h2>
          ${state.weakSpots.length ? `<button type="button" class="btn btn-ghost btn-xs" id="btn-reset-weak">${escapeHtml(t('resetWeakBtn'))}</button>` : ''}
        </div>
        <div class="subtitle" style="margin-bottom:10px;">${escapeHtml(t('weakDueSummary', { due: due.length, total: state.weakSpots.length }))}</div>
        ${state.weakSpots.length
          ? `<div class="weak-docs-list">${docRows}</div>
             <button type="button" class="btn btn-primary btn-sm" id="btn-drill-weak">${escapeHtml(t('drillWeakBtn', { n: due.length || state.weakSpots.length }))}</button>`
          : `<p class="helper-text" style="margin:0;">${escapeHtml(t('weakEmptyText'))}</p>`}
      `;

      const drillBtn = $('btn-drill-weak');
      if (drillBtn) drillBtn.addEventListener('click', () => startWeakSpotsDrill(due.length > 0));
      const resetBtn = $('btn-reset-weak');
      if (resetBtn) {
        resetBtn.addEventListener('click', async () => {
          await Storage.weakSpots.clear();
          await reloadData();
          renderStreakAndWeakPanels();
          showToast(t('toastWeakCleared'), 'success');
        });
      }
    }
  }

  // ---------- History & Stats View ----------
  function renderHistoryView() {
    $('stat-total-docs').textContent = String(state.documents.length);
    $('stat-total-exams').textContent = String(state.attempts.length);

    const totalAnswered = state.attempts.reduce((sum, a) => sum + (a.totalCount || 0), 0);
    $('stat-total-questions').textContent = String(totalAnswered);

    if (state.attempts.length > 0) {
      const avg = Math.round(state.attempts.reduce((sum, a) => sum + (a.scorePct || 0), 0) / state.attempts.length);
      $('stat-avg-score').textContent = `${avg}%`;
    } else {
      $('stat-avg-score').textContent = '—';
    }

    renderStreakAndWeakPanels();

    const list = $('history-list');
    const inProgress = state.exams.filter((e) => e.status === 'in_progress' && e.savedState);

    if (!inProgress.length && !state.attempts.length) {
      list.innerHTML = `<div class="empty-state"><h3>${escapeHtml(t('historyEmptyTitle'))}</h3><p>${escapeHtml(t('historyEmptyText'))}</p></div>`;
      return;
    }

    const inProgHtml = inProgress.map((ex) => `
      <div class="history-card">
        <div>
          <div style="font-weight:700;">${escapeHtml(ex.title)}</div>
          <div class="subtitle">${escapeHtml(ex.mode === 'exam' ? t('modeExamTitle') : t('modePracticeTitle'))} · ${escapeHtml((ex.sourceDocNames || []).join(', '))}</div>
        </div>
        <div class="inline-actions">
          <span class="history-score-pill paused">${escapeHtml(t('inProgress'))}</span>
          <button class="btn btn-primary btn-sm btn-resume-exam" data-exam-id="${escapeHtml(ex.id)}">${escapeHtml(t('resumeBtn'))}</button>
          <button class="btn btn-ghost btn-sm btn-delete-exam" data-exam-id="${escapeHtml(ex.id)}">&times;</button>
        </div>
      </div>
    `).join('');

    const attemptsHtml = state.attempts.map((att) => {
      const cls = att.scorePct >= 80 ? 'high' : att.scorePct >= 60 ? 'mid' : 'low';
      const dateStr = new Date(att.completedAt).toLocaleString();
      return `
        <div class="history-card">
          <div>
            <div style="font-weight:700;">${escapeHtml(att.examTitle)}</div>
            <div class="subtitle">${escapeHtml(att.mode === 'exam' ? t('modeExamTitle') : t('modePracticeTitle'))} · ${att.correctCount}/${att.totalCount} ${escapeHtml(t('correctStat').toLowerCase())} · ${formatDuration(att.durationSec)} · ${escapeHtml(dateStr)}</div>
          </div>
          <div class="inline-actions">
            <span class="history-score-pill ${cls}">${att.scorePct}% (${computeGradeLetter(att.scorePct)})</span>
            <button class="btn btn-secondary btn-sm btn-view-attempt" data-att-id="${escapeHtml(att.id)}">${escapeHtml(t('reviewBtn'))}</button>
            <button class="btn btn-ghost btn-sm btn-edit-history" data-exam-id="${escapeHtml(att.examId)}">${escapeHtml(t('editQuestionsBtn'))}</button>
            <button class="btn btn-ghost btn-sm btn-share-history" data-exam-id="${escapeHtml(att.examId)}">${escapeHtml(t('shareQuizBtn'))}</button>
            <button class="btn btn-ghost btn-sm btn-retake-exam" data-exam-id="${escapeHtml(att.examId)}">${escapeHtml(t('retakeBtn'))}</button>
          </div>
        </div>
      `;
    }).join('');

    list.innerHTML = inProgHtml + attemptsHtml;

    list.querySelectorAll('.btn-resume-exam').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.exams.find((e) => e.id === btn.dataset.examId);
        if (ex) {
          startExamSession(ex, true);
          switchView('arena');
        }
      });
    });

    list.querySelectorAll('.btn-delete-exam').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await Storage.exams.delete(btn.dataset.examId);
        await reloadData();
        renderHistoryView();
      });
    });

    list.querySelectorAll('.btn-view-attempt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const att = state.attempts.find((a) => a.id === btn.dataset.attId);
        const ex = att && state.exams.find((e) => e.id === att.examId);
        if (!att || !ex) {
          showToast('Original exam questions are no longer stored.', 'warning');
          return;
        }
        state.activeExam = null;
        state.activeAttempt = att;
        state.activeResultsExam = ex;
        switchView('arena');
        renderArenaVisibility();
        renderResultsView();
      });
    });

    list.querySelectorAll('.btn-edit-history').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.exams.find((e) => e.id === btn.dataset.examId);
        if (ex) openEditExamModal(ex);
      });
    });

    list.querySelectorAll('.btn-share-history').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.exams.find((e) => e.id === btn.dataset.examId);
        if (ex) openShareModal(ex);
      });
    });

    list.querySelectorAll('.btn-retake-exam').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.exams.find((e) => e.id === btn.dataset.examId);
        if (ex) {
          startExamSession(ex, false);
          switchView('arena');
        }
      });
    });
  }

  // ---------- Modals & Settings ----------
  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
  }

  function syncSettingsProviderUi() {
    const prov = $('setting-provider').value;
    const fields = $('ai-fields-container');
    const baseGroup = $('setting-baseurl-group');
    const modelInp = $('setting-model');

    fields.classList.toggle('hidden', prov === 'none');
    baseGroup.classList.toggle('hidden', prov !== 'custom');

    if (prov === 'gemini' && (!modelInp.value || modelInp.value === 'gpt-4o-mini' || modelInp.value === 'llama3.1')) {
      modelInp.value = 'gemini-2.5-flash';
    } else if (prov === 'openai' && (!modelInp.value || modelInp.value === 'gemini-2.5-flash' || modelInp.value === 'llama3.1')) {
      modelInp.value = 'gpt-4o-mini';
    } else if (prov === 'custom' && (!modelInp.value || modelInp.value === 'gemini-2.5-flash')) {
      modelInp.value = 'llama3.1';
    }
  }

  function openSettingsModal() {
    const s = state.settings;
    $('setting-provider').value = s.aiProvider || 'none';
    $('setting-baseurl').value = s.customBaseUrl || 'http://localhost:11434/v1';
    $('setting-apikey').value = s.apiKey || '';
    $('setting-apikey').type = 'password';
    $('btn-toggle-apikey').textContent = t('showBtn');
    $('setting-model').value = s.aiModel || 'gemini-2.5-flash';
    $('setting-language').value = s.outputLanguage || 'auto';
    $('ai-test-status').textContent = '';
    syncSettingsProviderUi();
    openModal('modal-settings');
  }

  function renderFocusBarUi() {
    const disp = $('focus-timer-display');
    const toggleBtn = $('btn-focus-toggle');
    const modeBtn = $('btn-focus-mode');
    const pomoPill = $('focus-pomo-count');
    const soundLbl = $('sound-toggle-label');
    if (disp) disp.textContent = formatDuration(state.focusRemainingSec);
    if (toggleBtn) toggleBtn.textContent = state.focusRunning ? t('focusPause') : t('focusStart');
    if (modeBtn) modeBtn.textContent = state.focusMode === 'study' ? t('focusModeStudy') : t('focusModeBreak');
    if (pomoPill) pomoPill.textContent = `🍅 ${Storage.getPomodoroCount()}`;
    if (soundLbl) soundLbl.textContent = state.settings.soundEnabled === false ? t('soundOff') : t('soundOn');
  }

  function resetFocusTimer() {
    if (state.focusInterval) {
      clearInterval(state.focusInterval);
      state.focusInterval = null;
    }
    state.focusRunning = false;
    state.focusRemainingSec = state.focusMode === 'study' ? 25 * 60 : 5 * 60;
    renderFocusBarUi();
  }

  function toggleFocusTimer() {
    if (state.focusRunning) {
      if (state.focusInterval) clearInterval(state.focusInterval);
      state.focusInterval = null;
      state.focusRunning = false;
      renderFocusBarUi();
      return;
    }
    state.focusRunning = true;
    state.focusInterval = setInterval(() => {
      state.focusRemainingSec = Math.max(0, state.focusRemainingSec - 1);
      if (state.focusRemainingSec <= 0) {
        clearInterval(state.focusInterval);
        state.focusInterval = null;
        state.focusRunning = false;
        if (state.focusMode === 'study') {
          Storage.incrementPomodoroCount();
        }
        if (Polish) Polish.playSound('complete', state.settings.soundEnabled);
        showToast(t('toastPomodoroDone'), 'success');
        state.focusMode = state.focusMode === 'study' ? 'break' : 'study';
        state.focusRemainingSec = state.focusMode === 'study' ? 25 * 60 : 5 * 60;
      }
      renderFocusBarUi();
    }, 1000);
    renderFocusBarUi();
  }

  function openReportModal(attachedQuestion) {
    state.reportQuestion = attachedQuestion || null;
    const catSel = $('report-category');
    const attWrap = $('report-attached-wrap');
    const attText = $('report-attached-text');
    const details = $('report-details-input');
    const shareBtn = $('btn-report-share');

    if (catSel) catSel.value = attachedQuestion ? 'question' : 'bug';
    if (attWrap && attText) {
      attWrap.classList.toggle('hidden', !attachedQuestion);
      if (attachedQuestion) {
        attText.textContent = `${attachedQuestion.prompt || ''} (${attachedQuestion.sourceDocName || ''} · p.${attachedQuestion.sourcePage || 1})`;
      }
    }
    if (details) details.value = '';
    if (shareBtn) shareBtn.classList.toggle('hidden', typeof navigator.share !== 'function');
    openModal('modal-report');
  }

  async function handleSnapPhotoUpload(file) {
    if (!file) return;
    const subjectVal = ($('upload-subject-input') && $('upload-subject-input').value.trim()) || 'General';
    const uiLang = state.settings.uiLanguage || 'en';
    const ocrLang = uiLang === 'fi' ? 'fin+eng' : (uiLang === 'tr' ? 'tur+eng' : (uiLang === 'sv' ? 'swe+eng' : 'eng+fin'));
    const progressWrap = $('upload-progress');
    const progressFill = $('upload-progress-fill');
    const progressText = $('upload-progress-text');

    if (progressWrap) progressWrap.classList.remove('hidden');
    showToast(t('toastSnapProcessing'), '');

    try {
      const parsedImg = await Ocr.runOcrOnImageFile(file, ocrLang, (pct, msg) => {
        if (progressFill) progressFill.style.width = `${pct}%`;
        if (progressText) progressText.textContent = msg;
      });
      parsedImg.id = Storage.uid('doc');
      parsedImg.subject = subjectVal;
      parsedImg.topics = PdfParser.deriveTopics ? PdfParser.deriveTopics(parsedImg.pages) : [];
      await Storage.documents.save(parsedImg);
      state.selectedDocIds.add(parsedImg.id);
      state.createSelectedDocIds.add(parsedImg.id);
      await reloadData();
      renderLibrary();

      if ((parsedImg.wordCount || 0) >= 15) {
        const questions = LocalGen.generateQuestions([parsedImg], {
          count: 5,
          difficulty: 'mixed',
          types: ['mcq', 'tf', 'fill'],
          pageFilters: {},
          language: state.settings.outputLanguage || 'auto'
        });
        if (questions.length) {
          const snapExam = {
            id: Storage.uid('exm'),
            title: `${parsedImg.name.replace(/\.[^.]+$/, '')} Snap Quiz`,
            mode: 'practice',
            engine: 'local',
            sourceDocIds: [parsedImg.id],
            sourceDocNames: [parsedImg.name],
            config: { count: questions.length, difficulty: 'mixed', types: ['mcq', 'tf', 'fill'], timeLimitMin: 0 },
            questions,
            createdAt: Date.now(),
            status: 'in_progress',
            savedState: null
          };
          await Storage.exams.save(snapExam);
          await reloadData();
          startExamSession(snapExam);
          switchView('arena');
          showToast(t('toastSnapQuizReady', { n: questions.length }), 'success');
          return;
        }
      }
      showToast(`${parsedImg.name} (${parsedImg.wordCount} ${t('wordsWord')})`, 'success');
    } catch (err) {
      showToast(err.message || 'Could not process photo.', 'error');
    } finally {
      if (progressWrap) progressWrap.classList.add('hidden');
      if (progressFill) progressFill.style.width = '0%';
    }
  }

  // ---------- Initialization & Event Wiring ----------
  function wireEvents() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.querySelectorAll('.lang-btn[data-ui-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.uiLang;
        state.settings = Storage.saveSettings({ uiLanguage: lang });
        applyUiLanguage(lang);
      });
    });

    $('btn-theme-toggle').addEventListener('click', toggleTheme);
    $('btn-mobile-theme').addEventListener('click', toggleTheme);
    $('btn-open-settings').addEventListener('click', openSettingsModal);
    $('btn-mobile-settings').addEventListener('click', openSettingsModal);
    $('sidebar-engine-pill').addEventListener('click', openSettingsModal);
    if ($('btn-open-report')) $('btn-open-report').addEventListener('click', () => openReportModal(null));
    if ($('btn-settings-report')) $('btn-settings-report').addEventListener('click', () => { closeAllModals(); openReportModal(null); });
    if ($('btn-library-report')) $('btn-library-report').addEventListener('click', () => openReportModal(null));
    if ($('btn-dismiss-welcome')) {
      $('btn-dismiss-welcome').addEventListener('click', () => {
        global.localStorage.setItem('studyforge_welcome_dismissed', '1');
        if ($('welcome-guide-card')) $('welcome-guide-card').classList.add('hidden');
      });
    }
    if ($('btn-snap-photo') && $('snap-photo-input')) {
      $('btn-snap-photo').addEventListener('click', () => $('snap-photo-input').click());
      $('snap-photo-input').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (f) handleSnapPhotoUpload(f);
      });
    }

    if ($('btn-focus-mode')) {
      $('btn-focus-mode').addEventListener('click', () => {
        state.focusMode = state.focusMode === 'study' ? 'break' : 'study';
        resetFocusTimer();
      });
    }
    if ($('btn-focus-toggle')) $('btn-focus-toggle').addEventListener('click', toggleFocusTimer);
    if ($('btn-focus-reset')) $('btn-focus-reset').addEventListener('click', resetFocusTimer);
    if ($('focus-noise-select')) {
      $('focus-noise-select').addEventListener('change', (e) => {
        if (Polish) Polish.setNoiseMode(e.target.value);
      });
    }
    if ($('btn-sound-toggle')) {
      $('btn-sound-toggle').addEventListener('click', () => {
        const nextSound = state.settings.soundEnabled === false;
        state.settings = Storage.saveSettings({ soundEnabled: nextSound });
        renderFocusBarUi();
        if (Polish && nextSound) Polish.playSound('flip', true);
      });
    }

    const collectReportOpts = () => ({
      category: ($('report-category') && $('report-category').value) || 'bug',
      details: ($('report-details-input') && $('report-details-input').value.trim()) || '',
      uiLanguage: state.settings.uiLanguage || 'en',
      question: state.reportQuestion
    });

    if ($('btn-report-copy')) {
      $('btn-report-copy').addEventListener('click', async () => {
        const opts = collectReportOpts();
        if (!opts.details && !opts.question) {
          showToast(t('toastReportEmpty'), 'warning');
          return;
        }
        const text = Polish ? Polish.buildReportText(opts) : opts.details;
        Storage.saveReport(opts);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          }
          showToast(t('toastReportCopied'), 'success');
          closeAllModals();
        } catch (_err) {
          showToast(t('toastReportCopied'), 'success');
        }
      });
    }
    if ($('btn-report-share')) {
      $('btn-report-share').addEventListener('click', async () => {
        const opts = collectReportOpts();
        if (!opts.details && !opts.question) {
          showToast(t('toastReportEmpty'), 'warning');
          return;
        }
        const text = Polish ? Polish.buildReportText(opts) : opts.details;
        Storage.saveReport(opts);
        if (navigator.share) {
          try {
            await navigator.share({ title: 'ParsecStudy Feedback', text });
            closeAllModals();
          } catch (_err) {}
        }
      });
    }
    if ($('btn-report-github')) {
      $('btn-report-github').addEventListener('click', () => {
        const opts = collectReportOpts();
        if (!opts.details && !opts.question) {
          showToast(t('toastReportEmpty'), 'warning');
          return;
        }
        Storage.saveReport(opts);
        const url = Polish ? Polish.buildGitHubIssueUrl(opts) : 'https://github.com/Santtujuhana/studyforge/issues/new';
        global.open(url, '_blank', 'noopener');
        closeAllModals();
      });
    }

    const dz = $('upload-dropzone');
    const fileInput = $('file-input');
    dz.addEventListener('click', () => fileInput.click());
    dz.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    dz.addEventListener('dragover', (e) => {
      e.preventDefault();
      dz.classList.add('drag-over');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('drag-over');
      handleFileUploads(e.dataTransfer.files);
    });
    fileInput.addEventListener('change', () => handleFileUploads(fileInput.files));

    $('library-search').addEventListener('input', (e) => {
      state.librarySearch = e.target.value;
      renderLibrary();
    });

    $('btn-load-samples').addEventListener('click', loadSamplePdfs);
    $('btn-empty-load-samples').addEventListener('click', loadSamplePdfs);
    $('btn-create-load-samples').addEventListener('click', loadSamplePdfs);
    $('btn-go-upload').addEventListener('click', () => switchView('library'));
    $('btn-arena-go-create').addEventListener('click', () => switchView('create'));

    $('btn-import-shared-quiz').addEventListener('click', () => $('shared-quiz-file-input').click());
    $('shared-quiz-file-input').addEventListener('change', (e) => {
      handleFileUploads(e.target.files);
      e.target.value = '';
    });

    $('btn-preview-run-ocr').addEventListener('click', () => {
      if (state.previewDocId) triggerOcrForDocId(state.previewDocId);
    });
    $('ocr-reupload-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file || !state.ocrTargetDocId) return;
      const doc = state.documents.find((d) => d.id === state.ocrTargetDocId);
      state.ocrTargetDocId = null;
      if (!doc) return;
      const buf = await file.arrayBuffer();
      state.rawPdfBuffers.set(doc.id, buf);
      await runOcrForDocument(doc, buf);
    });

    $('btn-copy-share-url').addEventListener('click', async () => {
      const inp = $('share-quiz-url');
      if (!inp) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(inp.value);
        } else {
          inp.select();
          document.execCommand('copy');
        }
        showToast(t('toastLinkCopied'), 'success');
      } catch (_err) {
        inp.select();
        document.execCommand('copy');
        showToast(t('toastLinkCopied'), 'success');
      }
    });

    $('btn-native-share').addEventListener('click', async () => {
      if (!navigator.share || !state.shareExam) return;
      try {
        await navigator.share({
          title: state.shareExam.title,
          text: state.shareExam.title,
          url: $('share-quiz-url').value
        });
      } catch (_err) {
        // User cancelled share sheet
      }
    });

    $('btn-download-quiz-file').addEventListener('click', () => {
      if (state.shareExam) Share.exportExamFile(state.shareExam, state.shareActiveChallenge);
    });

    if ($('share-include-challenge')) {
      $('share-include-challenge').addEventListener('change', () => refreshShareLinkAndQr());
    }
    if ($('share-challenger-name')) {
      $('share-challenger-name').addEventListener('input', () => refreshShareLinkAndQr());
    }

    global.addEventListener('hashchange', checkSharedQuizHash);

    $('btn-create-from-selected').addEventListener('click', () => {
      state.createSelectedDocIds = new Set(state.selectedDocIds);
      suggestExamTitle();
      switchView('create');
    });

    $('btn-select-all-docs').addEventListener('click', () => {
      state.createDocsInitialized = true;
      const visible = state.documents.filter((doc) => {
        if (state.createFolderFilter === 'ALL') return true;
        const validFolder = doc.folderId && getFolderById(doc.folderId);
        if (state.createFolderFilter === 'UNFILED') return !validFolder;
        return doc.folderId === state.createFolderFilter;
      });
      state.createSelectedDocIds = new Set(visible.map((d) => d.id));
      suggestExamTitle();
      renderCreateView();
    });
    $('btn-clear-all-docs').addEventListener('click', () => {
      state.createDocsInitialized = true;
      state.createSelectedDocIds.clear();
      renderCreateView();
    });

    $('mode-selector').querySelectorAll('.mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        state.mode = card.dataset.mode;
        $('mode-selector').querySelectorAll('.mode-card').forEach((c) => c.classList.toggle('active', c === card));
        updateCreateModeUi();
      });
    });

    const range = $('question-count-range');
    range.addEventListener('input', () => {
      state.questionCount = parseInt(range.value, 10);
      $('question-count-label').textContent = String(state.questionCount);
      $('count-quick-pills').querySelectorAll('.chip').forEach((ch) => {
        ch.classList.toggle('active', parseInt(ch.dataset.count, 10) === state.questionCount);
      });
    });

    $('count-quick-pills').querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.questionCount = parseInt(chip.dataset.count, 10);
        range.value = String(state.questionCount);
        $('question-count-label').textContent = String(state.questionCount);
        $('count-quick-pills').querySelectorAll('.chip').forEach((ch) => ch.classList.toggle('active', ch === chip));
      });
    });

    $('difficulty-selector').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.difficulty = btn.dataset.difficulty;
        $('difficulty-selector').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    $('engine-selector').querySelectorAll('.engine-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.engine = btn.dataset.engine;
        $('engine-selector').querySelectorAll('.engine-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    $('btn-generate-exam').addEventListener('click', generateStudySession);

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', closeAllModals);
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeAllModals();
      });
    });

    $('setting-provider').addEventListener('change', syncSettingsProviderUi);
    $('btn-toggle-apikey').addEventListener('click', () => {
      const inp = $('setting-apikey');
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      $('btn-toggle-apikey').textContent = show ? t('hideBtn') : t('showBtn');
    });

    $('btn-save-settings').addEventListener('click', () => {
      state.settings = Storage.saveSettings({
        aiProvider: $('setting-provider').value,
        customBaseUrl: $('setting-baseurl').value.trim(),
        apiKey: $('setting-apikey').value.trim(),
        aiModel: $('setting-model').value.trim(),
        outputLanguage: $('setting-language').value
      });
      updateEngineBadges();
      closeAllModals();
      showToast(t('toastSettingsSaved'), 'success');
    });

    $('btn-test-ai').addEventListener('click', async () => {
      const statusEl = $('ai-test-status');
      const testSettings = {
        aiProvider: $('setting-provider').value,
        customBaseUrl: $('setting-baseurl').value.trim(),
        apiKey: $('setting-apikey').value.trim(),
        aiModel: $('setting-model').value.trim()
      };
      statusEl.textContent = '...';
      try {
        await AiGen.testConnection(testSettings);
        statusEl.textContent = 'OK!';
        statusEl.style.color = 'var(--success)';
      } catch (err) {
        statusEl.textContent = err.message;
        statusEl.style.color = 'var(--danger)';
      }
    });

    $('btn-export-data').addEventListener('click', async () => {
      const payload = await Storage.exportAll();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `studyforge-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup exported.', 'success');
    });

    $('btn-import-data').addEventListener('click', () => $('import-file-input').click());
    $('import-file-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const counts = await Storage.importAll(JSON.parse(text));
        state.settings = Storage.getSettings();
        applyTheme(state.settings.theme);
        applyUiLanguage(state.settings.uiLanguage || 'en');
        await reloadData();
        renderLibrary();
        showToast(`Imported ${counts.documents} docs, ${counts.exams} exams, ${counts.attempts} attempts.`, 'success');
      } catch (err) {
        showToast(`Import failed: ${err.message}`, 'error');
      }
      e.target.value = '';
    });

    $('btn-clear-all').addEventListener('click', async () => {
      if (!global.confirm(t('confirmClearAll'))) return;
      await Storage.clearAllData();
      state.selectedDocIds.clear();
      state.createSelectedDocIds.clear();
      state.libraryFolderFilter = 'ALL';
      state.createFolderFilter = 'ALL';
      state.activeExam = null;
      state.activeAttempt = null;
      state.flashcards = [];
      await reloadData();
      closeAllModals();
      switchView('library');
    });

    $('btn-new-folder').addEventListener('click', () => openFolderEditModal(null));

    const handleSaveFolder = async () => {
      const inp = $('folder-name-input');
      const name = inp ? inp.value.trim() : '';
      if (!name) {
        showToast(t('toastFolderNameEmpty'), 'warning');
        return;
      }
      if (state.editingFolderId) {
        renameFolder(state.editingFolderId, name);
        state.editingFolderId = null;
        closeAllModals();
        await reloadData();
        renderLibrary();
        if (state.view === 'create') renderCreateView();
        showToast(t('toastFolderRenamed', { name }), 'success');
      } else {
        const folder = createOrFindFolder(name);
        if (folder) state.libraryFolderFilter = folder.id;
        closeAllModals();
        await reloadData();
        renderLibrary();
        if (state.view === 'create') renderCreateView();
        showToast(t('toastFolderCreated', { name: folder ? folder.name : name }), 'success');
      }
    };
    $('btn-save-folder').addEventListener('click', handleSaveFolder);
    $('folder-name-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSaveFolder();
      }
    });

    $('btn-move-selected').addEventListener('click', () => {
      if (state.selectedDocIds.size > 0) {
        openMoveFolderModal(Array.from(state.selectedDocIds));
      }
    });

    const handleCreateAndMove = async () => {
      const inp = $('move-new-folder-input');
      const name = inp ? inp.value.trim() : '';
      if (!name) {
        showToast(t('toastFolderNameEmpty'), 'warning');
        return;
      }
      const folder = createOrFindFolder(name);
      const targetIds = state.movingDocIds.slice();
      closeAllModals();
      if (folder) {
        await moveDocumentsToFolder(targetIds, folder.id);
      }
    };
    $('btn-create-and-move').addEventListener('click', handleCreateAndMove);
    $('move-new-folder-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleCreateAndMove();
      }
    });

    $('preview-folder-select').addEventListener('change', async (e) => {
      if (!state.previewDocId) return;
      await moveDocumentsToFolder([state.previewDocId], e.target.value || null);
    });

    $('create-folder-filter').addEventListener('change', (e) => {
      state.createFolderFilter = e.target.value || 'ALL';
      renderCreateView();
    });

    $('btn-save-doc-subject').addEventListener('click', async () => {
      const doc = state.documents.find((d) => d.id === state.previewDocId);
      if (!doc) return;
      doc.subject = $('preview-subject-edit').value.trim() || 'General';
      doc.updatedAt = Date.now();
      await Storage.documents.save(doc);
      await reloadData();
      renderLibrary();
      showToast(t('toastSubjectUpdated'), 'success');
      scheduleCloudSync();
    });

    $('btn-preview-delete-doc').addEventListener('click', async () => {
      if (!state.previewDocId) return;
      const id = state.previewDocId;
      closeAllModals();
      await deleteDocument(id);
    });

    $('btn-preview-create-exam').addEventListener('click', () => {
      if (state.previewDocId) {
        state.createSelectedDocIds = new Set([state.previewDocId]);
        suggestExamTitle();
      }
      closeAllModals();
      switchView('create');
    });

    $('btn-confirm-submit-exam').addEventListener('click', finalizeExamAttempt);

    $('btn-open-paste-notes').addEventListener('click', openPasteNotesModal);
    $('btn-save-pasted-notes').addEventListener('click', async () => {
      const rawText = ($('paste-content-input').value || '').trim();
      if (!rawText) {
        showToast(t('toastPasteEmpty'), 'warning');
        return;
      }
      const title = ($('paste-title-input').value || '').trim() || `Study Notes ${new Date().toLocaleDateString()}`;
      const subject = ($('paste-subject-input').value || '').trim() || 'General';
      const parsedPages = PdfParser.parsePlainTextDocument(rawText).map((p) => ({
        pageNum: p.pageNum,
        text: p.text,
        headings: p.headings || [],
        tables: PdfParser.extractTablesFromText(p.text)
      }));
      const fullText = parsedPages.map((p) => p.text).join('\n\n');
      const wordCount = fullText.split(/\s+/).filter(Boolean).length;
      const activeUploadFolderId = (state.libraryFolderFilter !== 'ALL' && state.libraryFolderFilter !== 'UNFILED' && getFolderById(state.libraryFolderFilter))
        ? state.libraryFolderFilter
        : null;
      const doc = {
        id: Storage.uid('doc'),
        name: title.endsWith('.txt') ? title : `${title}.txt`,
        subject,
        folderId: activeUploadFolderId,
        size: rawText.length,
        pageCount: parsedPages.length,
        wordCount,
        topics: PdfParser.deriveTopics(parsedPages),
        pages: parsedPages,
        fullText,
        needsOcr: false,
        addedAt: Date.now(),
        updatedAt: Date.now()
      };
      await Storage.documents.save(doc);
      state.selectedDocIds.add(doc.id);
      state.createSelectedDocIds.add(doc.id);
      await reloadData();
      closeAllModals();
      renderLibrary();
      showToast(t('toastNotesAdded', { title }), 'success');
      scheduleCloudSync();
    });

    $('btn-open-exam-dates').addEventListener('click', openExamDatesModal);
    $('btn-add-exam-date-row').addEventListener('click', () => {
      const subj = ($('new-exam-subject-input').value || '').trim();
      const dateVal = $('new-exam-date-input').value || '';
      if (!subj) return;
      state.tempExamDates = state.tempExamDates || {};
      state.tempExamDates[subj] = dateVal;
      $('new-exam-subject-input').value = '';
      $('new-exam-date-input').value = '';
      if (state.rerenderExamDates) state.rerenderExamDates();
    });
    $('btn-save-exam-dates').addEventListener('click', async () => {
      Storage.saveExamDates(state.tempExamDates || {});
      const passTarget = parseInt(($('exam-pass-target') && $('exam-pass-target').value) || '80', 10) || 80;
      const time = ($('exam-reminder-time') && $('exam-reminder-time').value) || '18:00';
      const enabled = Boolean($('exam-reminders-enabled') && $('exam-reminders-enabled').checked);
      Storage.saveReminderPrefs({
        passTarget: Math.max(50, Math.min(100, passTarget)),
        time,
        enabled
      });
      if (enabled && typeof global.Notification === 'function' && global.Notification.permission === 'default') {
        try {
          await global.Notification.requestPermission();
        } catch (_err) {}
      }
      state.reminderDismissed = false;
      closeAllModals();
      renderExamCountdownBar();
      showToast(t('toastDatesSaved'), 'success');
      scheduleCloudSync();
    });

    if ($('btn-export-all-ics')) {
      $('btn-export-all-ics').addEventListener('click', () => {
        const dates = state.tempExamDates || Storage.getExamDates();
        const valid = Object.entries(dates).filter(([, d]) => Boolean(d));
        if (!valid.length) {
          showToast(t('addSubjectPlaceholder'), 'warning');
          return;
        }
        const time = ($('exam-reminder-time') && $('exam-reminder-time').value) || '18:00';
        const passTarget = parseInt(($('exam-pass-target') && $('exam-pass-target').value) || '80', 10) || 80;
        const [subj, dateStr] = valid.sort((a, b) => a[1].localeCompare(b[1]))[0];
        const info = StudyTools.computeSubjectReadiness(subj, state.documents, state.attempts, state.weakSpots, dateStr, passTarget);
        StudyTools.downloadStudyRemindersIcs(subj, dateStr, time, info.dailyTarget, I18n.getLanguage());
        showToast(t('toastIcsExported'), 'success');
      });
    }

    if ($('btn-reminder-start')) {
      $('btn-reminder-start').addEventListener('click', () => {
        if (state.reminderTargetSubject) startCramSessionForSubject(state.reminderTargetSubject);
      });
    }
    if ($('btn-dismiss-reminder')) {
      $('btn-dismiss-reminder').addEventListener('click', () => {
        state.reminderDismissed = true;
        $('study-reminder-banner').classList.add('hidden');
      });
    }

    if ($('btn-open-occlusion')) {
      $('btn-open-occlusion').addEventListener('click', () => openOcclusionModal(null, false));
    }
    if ($('btn-pick-occlusion-img') && $('occlusion-file-input')) {
      $('btn-pick-occlusion-img').addEventListener('click', () => $('occlusion-file-input').click());
      $('occlusion-file-input').addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file || !state.activeOccDeck) return;
        try {
          state.activeOccDeck.imageDataUrl = await Occlusion.compressImageFileToDataUrl(file);
          if (!$('occlusion-title-input').value.trim()) {
            $('occlusion-title-input').value = file.name.replace(/\.[^.]+$/, '');
          }
          state.occStudyMode = false;
          renderOcclusionModalStage();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
    if ($('btn-occlusion-toggle-study')) {
      $('btn-occlusion-toggle-study').addEventListener('click', () => {
        state.occStudyMode = !state.occStudyMode;
        renderOcclusionModalStage();
      });
    }
    if ($('btn-occlusion-save')) {
      $('btn-occlusion-save').addEventListener('click', async () => {
        const deck = state.activeOccDeck;
        if (!deck || !deck.imageDataUrl || !deck.boxes || !deck.boxes.length) {
          showToast(t('toastOccNeedImg'), 'warning');
          return;
        }
        deck.title = ($('occlusion-title-input').value || '').trim() || 'Study Diagram';
        deck.updatedAt = Date.now();
        await Storage.occlusionDecks.save(deck);
        await reloadData();
        closeAllModals();
        renderOcclusionDecksSection();
        showToast(t('toastOccSaved'), 'success');
        trackEvent('saved-occlusion', 'Saved Diagram Occlusion');
        scheduleCloudSync();
      });
    }

    // Cloud Sync Modal Events
    if ($('btn-open-cloud-sync')) {
      $('btn-open-cloud-sync').addEventListener('click', openCloudSyncModal);
    }
    if ($('btn-mobile-sync')) {
      $('btn-mobile-sync').addEventListener('click', openCloudSyncModal);
    }
    if ($('btn-settings-cloud-sync')) {
      $('btn-settings-cloud-sync').addEventListener('click', () => {
        closeAllModals();
        openCloudSyncModal();
      });
    }
    if ($('btn-toggle-cloud-token') && $('cloud-token-input')) {
      $('btn-toggle-cloud-token').addEventListener('click', () => {
        const inp = $('cloud-token-input');
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        $('btn-toggle-cloud-token').textContent = show ? t('hideBtn') : t('showBtn');
      });
    }

    const handleCloudSignIn = async () => {
      if (!CloudSync) return;
      const inp = $('cloud-token-input');
      const errOut = $('cloud-sync-error');
      const btn = $('btn-cloud-signin');
      const token = inp ? inp.value.trim() : '';
      if (errOut) { errOut.textContent = ''; errOut.classList.add('hidden'); }
      if (!token) {
        showToast(t('toastCloudTokenEmpty'), 'warning');
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = t('cloudSigningInBtn');
      }
      try {
        const res = await CloudSync.signIn(token);
        lastAutoSyncMs = Date.now();
        await reloadData();
        renderLibrary();
        if (state.view === 'create') renderCreateView();
        else if (state.view === 'history') renderHistoryView();
        updateCloudSyncUi();
        showToast(t('toastCloudSignedIn', { user: res.state.username }), 'success');
      } catch (err) {
        if (errOut) {
          errOut.textContent = err && err.message ? err.message : 'Sign-in failed.';
          errOut.classList.remove('hidden');
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = t('cloudSignInBtn');
        }
      }
    };

    if ($('btn-cloud-signin')) {
      $('btn-cloud-signin').addEventListener('click', handleCloudSignIn);
    }
    if ($('cloud-token-input')) {
      $('cloud-token-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleCloudSignIn();
        }
      });
    }
    if ($('btn-cloud-sync-now')) {
      $('btn-cloud-sync-now').addEventListener('click', async () => {
        const btn = $('btn-cloud-sync-now');
        if (btn) {
          btn.disabled = true;
          btn.textContent = t('cloudSyncingBtn');
        }
        await runCloudSync({ quiet: false });
        if (btn) {
          btn.disabled = false;
          btn.textContent = t('cloudSyncNowBtn');
        }
      });
    }
    if ($('btn-cloud-signout')) {
      $('btn-cloud-signout').addEventListener('click', () => {
        if (!CloudSync) return;
        CloudSync.signOut();
        updateCloudSyncUi();
        closeAllModals();
        showToast(t('toastCloudSignedOut'), 'success');
      });
    }

    $('btn-add-custom-question').addEventListener('click', () => {
      state.editDraftQuestions = state.editDraftQuestions || [];
      state.editDraftQuestions.push({
        id: 'cust_' + Storage.uid('q'),
        type: 'mcq',
        difficulty: 'medium',
        language: I18n.getLanguage(),
        prompt: 'New question',
        options: ['Option A', 'Option B', 'Option C', 'Option D'],
        correctAnswer: 'Option A',
        hint: '',
        explanation: '',
        sourceDocName: (state.editExam && state.editExam.title) || 'Custom',
        sourcePage: 1
      });
      renderEditExamList();
    });
    $('btn-save-edited-exam').addEventListener('click', () => saveEditedExam(false));
    $('btn-save-share-exam').addEventListener('click', () => saveEditedExam(true));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllModals();
      const tag = document.activeElement && document.activeElement.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (state.view === 'arena' && state.flashcards.length && !state.activeExam && !isTyping) {
        if (e.code === 'Space') {
          e.preventDefault();
          const card = $('active-flashcard');
          if (card) card.click();
        } else if (e.key === 'ArrowRight') {
          const next = $('btn-fc-next');
          if (next) next.click();
        } else if (e.key === 'ArrowLeft') {
          const prev = $('btn-fc-prev');
          if (prev) prev.click();
        }
        return;
      }

      if (state.view === 'arena' && state.activeExam) {
        const q = state.activeExam.questions[state.activeIndex];
        const checked = q && state.checkedMap[q.id];
        if (!isTyping && q && q.type === 'mcq' && !checked && ['1', '2', '3', '4'].includes(e.key)) {
          const idx = parseInt(e.key, 10) - 1;
          if (q.options && q.options[idx] !== undefined) {
            state.answers[q.id] = q.options[idx];
            persistExamProgress();
            renderActiveQuestion();
          }
        } else if (!isTyping && q && q.type === 'tf' && !checked) {
          const tfOpts = (q.options && q.options.length === 2) ? q.options : ['True', 'False'];
          if (e.key === '1' || e.key.toLowerCase() === 't') {
            state.answers[q.id] = tfOpts[0];
            persistExamProgress();
            renderActiveQuestion();
          } else if (e.key === '2' || e.key.toLowerCase() === 'f') {
            state.answers[q.id] = tfOpts[1];
            persistExamProgress();
            renderActiveQuestion();
          }
        } else if (e.key === 'Enter' && tag !== 'TEXTAREA') {
          if (state.activeExam.mode === 'practice' && !checked && $('btn-check-answer')) {
            e.preventDefault();
            checkCurrentPracticeAnswer();
          }
        }
      }
    });
  }

  let deferredInstallPrompt = null;
  let swRegistration = null;
  let waitingWorker = null;
  let refreshing = false;

  function showUpdateBanner(worker) {
    waitingWorker = worker || null;
    const updateBanner = $('update-banner');
    if (updateBanner) updateBanner.classList.remove('hidden');
  }

  function setupPwaFeatures() {
    const updateBanner = $('update-banner');
    const applyUpdateBtn = $('btn-apply-update');
    const dismissUpdateBtn = $('btn-dismiss-update');
    const checkUpdatesBtn = $('btn-check-updates');

    if (applyUpdateBtn) {
      applyUpdateBtn.addEventListener('click', () => {
        if (waitingWorker) {
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        } else {
          global.location.reload();
        }
      });
    }
    if (dismissUpdateBtn && updateBanner) {
      dismissUpdateBtn.addEventListener('click', () => updateBanner.classList.add('hidden'));
    }

    if ('serviceWorker' in navigator && global.location && (global.location.protocol === 'http:' || global.location.protocol === 'https:')) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          global.location.reload();
        }
      });

      navigator.serviceWorker.register('./sw.js').then((reg) => {
        swRegistration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdateBanner(reg.waiting);
        }
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateBanner(newWorker);
            }
          });
        });
      }).catch(() => {});

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && swRegistration) {
          swRegistration.update().catch(() => {});
        }
      });
    }

    if (checkUpdatesBtn) {
      checkUpdatesBtn.addEventListener('click', async () => {
        if (!swRegistration) {
          showToast(t('toastUpToDate'), 'success');
          return;
        }
        showToast(t('toastCheckingUpdates'), '');
        try {
          await swRegistration.update();
          if (swRegistration.waiting) {
            showUpdateBanner(swRegistration.waiting);
            closeAllModals();
            showToast(t('toastUpdateFound'), 'success');
          } else if (swRegistration.installing) {
            closeAllModals();
            showToast(t('toastUpdateFound'), 'success');
          } else {
            showToast(t('toastUpToDate'), 'success');
          }
        } catch (_err) {
          showToast(t('toastUpToDate'), '');
        }
      });
    }

    const banner = $('install-banner');
    const bannerText = $('install-banner-text');
    const installBtn = $('btn-install-app');
    const sidebarInstallBtn = $('btn-install-sidebar');
    const dismissBtn = $('btn-dismiss-install');
    const dismissed = global.localStorage.getItem('studyforge_install_dismissed') === '1';

    const triggerInstall = async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (banner) banner.classList.add('hidden');
      if (sidebarInstallBtn) sidebarInstallBtn.classList.add('hidden');
      if (choice && choice.outcome === 'accepted') {
        showToast('ParsecStudy installed!', 'success');
      }
    };

    if (installBtn) installBtn.addEventListener('click', triggerInstall);
    if (sidebarInstallBtn) sidebarInstallBtn.addEventListener('click', triggerInstall);
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        if (banner) banner.classList.add('hidden');
        global.localStorage.setItem('studyforge_install_dismissed', '1');
      });
    }

    global.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (sidebarInstallBtn) sidebarInstallBtn.classList.remove('hidden');
      if (!dismissed && banner && installBtn) {
        if (bannerText) bannerText.textContent = t('installText');
        installBtn.classList.remove('hidden');
        banner.classList.remove('hidden');
      }
    });

    global.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (banner) banner.classList.add('hidden');
      if (sidebarInstallBtn) sidebarInstallBtn.classList.add('hidden');
    });

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    const isStandalone = Boolean(global.navigator.standalone || (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches));
    if (isIos && !isStandalone && !dismissed && banner && bannerText) {
      bannerText.textContent = t('installIosText');
      banner.classList.remove('hidden');
    }

    global.addEventListener('offline', () => {
      showToast(t('toastOffline'), 'warning');
    });
    global.addEventListener('online', () => {
      showToast(t('toastOnline'), 'success');
      if (CloudSync && CloudSync.isSignedIn()) {
        runCloudSync({ quiet: true });
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && CloudSync && CloudSync.isSignedIn() && navigator.onLine) {
        if (Date.now() - lastAutoSyncMs > 90 * 1000) {
          runCloudSync({ quiet: true });
        }
      }
    });
  }

  async function init() {
    applyUiLanguage(state.settings.uiLanguage || 'en');
    applyTheme(state.settings.theme);
    updateEngineBadges();
    renderFocusBarUi();
    wireEvents();
    setupPwaFeatures();
    await reloadData();
    const openedShared = await checkSharedQuizHash();
    if (!openedShared) renderLibrary();
    if (CloudSync && CloudSync.isSignedIn() && navigator.onLine) {
      runCloudSync({ quiet: true });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
