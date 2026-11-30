(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});
  const Storage = StudyForge.Storage;
  const I18n = StudyForge.I18n;
  const PdfParser = StudyForge.PdfParser;
  const LocalGen = StudyForge.LocalGenerator;
  const AiGen = StudyForge.AiGenerator;
  const Share = StudyForge.Share;
  const Ocr = StudyForge.Ocr;
  const SampleData = StudyForge.SampleData;

  const t = (key, vars) => I18n.t(key, vars);

  const state = {
    view: 'library',
    documents: [],
    exams: [],
    attempts: [],
    weakSpots: [],
    rawPdfBuffers: new Map(),
    shareExam: null,
    ocrTargetDocId: null,
    settings: Storage.getSettings(),
    selectedDocIds: new Set(),
    createSelectedDocIds: new Set(),
    pageRanges: {},
    librarySubjectFilter: 'ALL',
    librarySearch: '',
    previewDocId: null,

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
    flashcardUnmasteredOnly: false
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
    if (metaTheme) metaTheme.setAttribute('content', th === 'dark' ? '#0B1120' : '#4F46E5');
  }

  function toggleTheme() {
    const next = state.settings.theme === 'dark' ? 'light' : 'dark';
    state.settings = Storage.saveSettings({ theme: next });
    applyTheme(next);
  }

  function applyUiLanguage(lang) {
    const chosen = lang === 'fi' ? 'fi' : 'en';
    I18n.setLanguage(chosen);
    document.querySelectorAll('.lang-btn[data-ui-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.uiLang === chosen);
    });
    applyTheme(state.settings.theme);
    updateEngineBadges();
    updateCreateModeUi();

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

  // ---------- View Navigation ----------
  function switchView(viewName) {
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
    const [docs, exams, attempts, weakSpots] = await Promise.all([
      Storage.documents.getAll(),
      Storage.exams.getAll(),
      Storage.attempts.getAll(),
      Storage.weakSpots.getAll()
    ]);
    state.documents = docs.sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
    state.exams = exams.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    state.attempts = attempts.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    state.weakSpots = weakSpots;

    const docBadge = $('badge-docs');
    if (docBadge) docBadge.textContent = String(state.documents.length);
    updateStreakSidebarPill();
  }

  // ---------- Library View ----------
  function renderLibrary() {
    const grid = $('doc-grid');
    const empty = $('library-empty');
    const pillsWrap = $('subject-filter-pills');
    const toolbar = $('library-toolbar');
    const createBtn = $('btn-create-from-selected');
    const createLbl = $('create-selected-label');

    const subjects = ['ALL'];
    const seenSub = new Set();
    for (const d of state.documents) {
      const sub = (d.subject || 'General').trim();
      if (!seenSub.has(sub.toLowerCase())) {
        seenSub.add(sub.toLowerCase());
        subjects.push(sub);
      }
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
    const filtered = state.documents.filter((d) => {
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
    } else {
      createBtn.classList.add('hidden');
    }

    if (!filtered.length && state.documents.length > 0) {
      grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;">${escapeHtml(t('noMatchingDocs'))}</div>`;
      return;
    }

    grid.innerHTML = filtered.map((doc) => {
      const isSelected = state.selectedDocIds.has(doc.id);
      const topicsHtml = (doc.topics || []).slice(0, 4).map((tp) => `<span class="topic-chip">${escapeHtml(tp)}</span>`).join('');
      const warnHtml = doc.warning === 'SCANNED_PDF'
        ? `<div class="topic-chip" style="background:var(--warning-soft);color:var(--warning-ink);">${escapeHtml(t('scannedWarning'))}</div>`
        : '';
      const pageLabel = doc.pageCount === 1 ? t('pageWord') : t('pagesWord');

      return `
        <article class="doc-card ${isSelected ? 'selected' : ''}" data-doc-id="${escapeHtml(doc.id)}">
          <div class="doc-card-top">
            <label class="doc-checkbox-wrap">
              <input type="checkbox" class="doc-select-cb" data-id="${escapeHtml(doc.id)}" ${isSelected ? 'checked' : ''} />
              <span class="doc-title">${escapeHtml(doc.name)}</span>
            </label>
            <span class="subject-badge">${escapeHtml(doc.subject || 'General')}</span>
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

    grid.querySelectorAll('.btn-preview-doc').forEach((btn) => {
      btn.addEventListener('click', () => openDocPreview(btn.dataset.id));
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
    state.selectedDocIds.delete(id);
    state.createSelectedDocIds.delete(id);
    await reloadData();
    renderLibrary();
    showToast(t('toastDocRemoved'), 'success');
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
          return;
        }

        if (/\.(png|jpe?g|webp)$/i.test(lowerName) || (file.type && file.type.startsWith('image/'))) {
          const ocrLang = state.settings.uiLanguage === 'fi' ? 'fin+eng' : 'eng+fin';
          const parsedImg = await Ocr.runOcrOnImageFile(file, ocrLang, (pct, msg) => {
            progressFill.style.width = `${pct}%`;
            progressText.textContent = `[${i + 1}/${files.length}] ${msg}`;
          });
          parsedImg.id = Storage.uid('doc');
          parsedImg.subject = subjectVal;
          parsedImg.topics = PdfParser.deriveTopics ? PdfParser.deriveTopics(parsedImg.pages) : [];
          await Storage.documents.save(parsedImg);
          state.selectedDocIds.add(parsedImg.id);
          state.createSelectedDocIds.add(parsedImg.id);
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
      await Storage.documents.save(doc);
      await reloadData();
      renderLibrary();
      if (state.previewDocId === doc.id) openDocPreview(doc.id);
      showToast(t('ocrSuccessToast', { words: doc.wordCount }), 'success');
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
      await Storage.documents.save(s);
      state.createSelectedDocIds.add(s.id);
    }
    await reloadData();
    suggestExamTitle();
    if (state.view === 'library') renderLibrary();
    if (state.view === 'create') renderCreateView();
    showToast(t('toastSamplesLoaded'), 'success');
  }

  // ---------- Document Preview Modal ----------
  function openDocPreview(docId) {
    const doc = state.documents.find((d) => d.id === docId);
    if (!doc) return;
    state.previewDocId = docId;

    $('modal-doc-title').textContent = doc.name;
    $('modal-doc-meta').textContent = `${doc.pageCount} ${t('pagesWord')} · ${(doc.wordCount || 0).toLocaleString()} ${t('wordsWord')} · ${formatBytes(doc.fileSize)}`;
    $('preview-subject-edit').value = doc.subject || 'General';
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

    if (state.createSelectedDocIds.size === 0 && state.selectedDocIds.size > 0) {
      state.createSelectedDocIds = new Set(state.selectedDocIds);
    } else if (state.createSelectedDocIds.size === 0 && state.documents.length > 0) {
      state.createSelectedDocIds = new Set([state.documents[0].id]);
    }

    const validIds = new Set(state.documents.map((d) => d.id));
    for (const id of Array.from(state.createSelectedDocIds)) {
      if (!validIds.has(id)) state.createSelectedDocIds.delete(id);
    }

    if (!$('exam-title-input').value.trim()) {
      suggestExamTitle();
    }

    const qLangSelect = $('create-question-language');
    if (qLangSelect && state.settings.outputLanguage) {
      if (['auto', 'English', 'Finnish'].includes(state.settings.outputLanguage)) {
        qLangSelect.value = state.settings.outputLanguage;
      }
    }

    emptyEl.classList.toggle('hidden', state.documents.length > 0);
    listEl.classList.toggle('hidden', state.documents.length === 0);

    listEl.innerHTML = state.documents.map((doc) => {
      const checked = state.createSelectedDocIds.has(doc.id);
      const rangeVal = state.pageRanges[doc.id] || '';
      return `
        <div class="source-item ${checked ? 'checked' : ''}">
          <label class="source-item-main">
            <input type="checkbox" class="create-doc-cb" data-id="${escapeHtml(doc.id)}" ${checked ? 'checked' : ''} />
            <div>
              <div class="source-item-name">${escapeHtml(doc.name)}</div>
              <div class="source-item-meta">${escapeHtml(doc.subject || 'General')} · ${doc.pageCount} ${escapeHtml(t('pagesWord'))} · ${doc.wordCount.toLocaleString()} ${escapeHtml(t('wordsWord'))}</div>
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
    }).join('');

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

  function updateCreateModeUi() {
    const isFlash = state.mode === 'flashcards';
    const isTimed = state.mode === 'exam';

    $('difficulty-group').classList.toggle('hidden', isFlash);
    $('question-types-group').classList.toggle('hidden', isFlash);
    $('time-limit-group').classList.toggle('hidden', !isTimed);

    const lbl = $('btn-generate-label');
    if (lbl) {
      if (isFlash) lbl.textContent = t('btnGenFlash');
      else if (isTimed) lbl.textContent = t('btnGenExam');
      else lbl.textContent = t('btnGenPractice');
    }
  }

  async function generateStudySession() {
    const selectedDocs = state.documents.filter((d) => state.createSelectedDocIds.has(d.id));
    if (!selectedDocs.length) {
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
    if (state.mode !== 'flashcards' && !types.length) {
      showToast(t('toastSelectTypeFirst'), 'warning');
      return;
    }

    if (state.engine === 'ai' && !isAiConfigured()) {
      showToast('Configure an AI API key in Settings, or switch to Smart Local Engine.', 'warning');
      openSettingsModal();
      return;
    }

    const chosenLanguage = ($('create-question-language') && $('create-question-language').value) || state.settings.outputLanguage || 'auto';
    state.settings = Storage.saveSettings({ outputLanguage: chosenLanguage });

    const genBtn = $('btn-generate-exam');
    const prevLabel = $('btn-generate-label').textContent;
    genBtn.disabled = true;
    $('btn-generate-label').textContent = state.engine === 'ai' ? t('btnGeneratingAi') : t('btnGeneratingLocal');

    try {
      const title = ($('exam-title-input').value || '').trim() || `${selectedDocs[0].name}`;

      if (state.mode === 'flashcards') {
        const aiSettings = Object.assign({}, state.settings, { outputLanguage: chosenLanguage });
        const cards = state.engine === 'ai'
          ? await AiGen.generateFlashcards(selectedDocs, { count: state.questionCount, pageFilters }, aiSettings)
          : LocalGen.generateFlashcards(selectedDocs, { count: state.questionCount, pageFilters, language: chosenLanguage });

        startFlashcardsSession(title, cards);
        switchView('arena');
        showToast(`${cards.length} flashcards!`, 'success');
        return;
      }

      const options = {
        count: state.questionCount,
        difficulty: state.difficulty,
        types,
        pageFilters,
        language: chosenLanguage
      };

      const aiSettings = Object.assign({}, state.settings, { outputLanguage: chosenLanguage });
      const questions = state.engine === 'ai'
        ? await AiGen.generateQuestions(selectedDocs, options, aiSettings)
        : LocalGen.generateQuestions(selectedDocs, options);

      const timeLimitMin = state.mode === 'exam' ? parseInt($('time-limit-select').value, 10) || 15 : 0;

      const exam = {
        id: Storage.uid('exm'),
        title,
        mode: state.mode,
        engine: state.engine,
        sourceDocIds: selectedDocs.map((d) => d.id),
        sourceDocNames: selectedDocs.map((d) => d.name),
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
    state.activeExam = exam;
    state.activeAttempt = null;
    state.activeResultsExam = null;
    state.flashcards = [];

    const saved = resumeSaved && exam.savedState ? exam.savedState : null;
    state.activeIndex = saved ? (saved.activeIndex || 0) : 0;
    state.answers = saved && saved.answers ? Object.assign({}, saved.answers) : {};
    state.checkedMap = saved && saved.checkedMap ? Object.assign({}, saved.checkedMap) : {};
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

    $('arena-empty').classList.toggle('hidden', hasSession || hasResults || hasFlash);
    $('arena-session').classList.toggle('hidden', !hasSession);
    $('arena-results').classList.toggle('hidden', !hasResults || hasSession);
    $('arena-flashcards').classList.toggle('hidden', !hasFlash || hasSession || hasResults);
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
        <div class="inline-actions">
          ${timerHtml}
          <button class="btn btn-secondary btn-sm" id="btn-arena-share">${escapeHtml(t('shareQuizBtn'))}</button>
          <button class="btn btn-primary btn-sm" id="btn-arena-finish">${escapeHtml(isPractice ? t('finishViewSummary') : t('submitExamBtn'))}</button>
        </div>
      </div>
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
        <div class="source-citation">${escapeHtml(t('sourceLabel'))}: ${escapeHtml(q.sourceDocName)} · ${escapeHtml(t('pageLabel'))} ${q.sourcePage || 1}</div>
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
            <button type="button" class="flag-btn ${isFlagged ? 'flagged' : ''}" id="btn-flag-question">
              ${escapeHtml(isFlagged ? t('flaggedBtn') : t('flagBtn'))}
            </button>
          </div>

          <h2 class="question-prompt">${escapeHtml(q.prompt).replace(/\n/g, '<br>')}</h2>
          ${inputHtml}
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
    const shareArenaBtn = $('btn-arena-share');
    if (shareArenaBtn) shareArenaBtn.addEventListener('click', () => openShareModal(exam));
    const lastBtn = $('btn-finish-last');
    if (lastBtn) lastBtn.addEventListener('click', finishFn);

    container.querySelectorAll('[data-jump-idx]').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.activeIndex = parseInt(pill.dataset.jumpIdx, 10);
        renderActiveQuestion();
      });
    });
  }

  function checkCurrentPracticeAnswer() {
    const q = state.activeExam.questions[state.activeIndex];
    const ans = state.answers[q.id];
    if (ans === undefined || String(ans).trim() === '') {
      showToast(t('toastEnterAnswerFirst'), 'warning');
      return;
    }
    state.checkedMap[q.id] = LocalGen.gradeAnswer(q, ans, I18n.getLanguage());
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
        flagged: state.flagged.has(q.id)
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
    await Storage.exams.save(exam);
    await Storage.attempts.save(attempt);

    // Record spaced-repetition weak spots and daily study streak
    for (const q of questions) {
      const graded = gradedAnswers[q.id];
      if (graded) {
        await Storage.recordQuestionOutcome(q, graded.isCorrect);
      }
    }
    Storage.recordStudyActivity(questions.length);

    await reloadData();

    state.activeResultsExam = exam;
    state.activeAttempt = attempt;
    state.activeExam = null;
    state.reviewFilter = 'all';
    $('arena-active-dot').classList.add('hidden');

    renderArenaVisibility();
    renderResultsView();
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

    container.innerHTML = `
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
          <button class="btn btn-secondary" id="btn-share-results">${escapeHtml(t('shareQuizBtn'))}</button>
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
                </div>
                <span class="source-citation">${escapeHtml(q.sourceDocName)} · ${escapeHtml(t('pageLabel'))} ${q.sourcePage || 1}</span>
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

    const shareResBtn = $('btn-share-results');
    if (shareResBtn) shareResBtn.addEventListener('click', () => openShareModal(exam));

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

  // ---------- Flashcards Mode ----------
  function startFlashcardsSession(title, cards) {
    stopTimer();
    state.activeExam = null;
    state.activeAttempt = null;
    state.activeResultsExam = null;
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
          <div class="inline-actions">
            <label class="inline-actions" style="font-size:0.84rem;cursor:pointer;">
              <input type="checkbox" id="cb-fc-unmastered" ${state.flashcardUnmasteredOnly ? 'checked' : ''} />
              <span>${escapeHtml(t('fcStillLearningOnly'))}</span>
            </label>
            <button class="btn btn-secondary btn-sm" id="btn-fc-shuffle">${escapeHtml(t('fcShuffle'))}</button>
          </div>
        </div>

        <div class="flashcard-stage">
          <div class="flashcard ${state.flashcardFlipped ? 'flipped' : ''}" id="active-flashcard" tabindex="0" role="button" aria-label="Flip flashcard">
            <div class="flashcard-face">
              <span class="flashcard-side-label">${escapeHtml(t('fcFrontHint'))}</span>
              <div class="flashcard-main-text">${escapeHtml(card.front).replace(/\n/g, '<br>')}</div>
              <div class="flashcard-citation">${escapeHtml(card.sourceDocName)} · ${escapeHtml(t('pageLabel'))} ${card.sourcePage || 1}</div>
            </div>
            <div class="flashcard-face flashcard-back">
              <span class="flashcard-side-label">${escapeHtml(t('fcAnswerLabel'))}</span>
              <div class="flashcard-main-text">${escapeHtml(card.back).replace(/\n/g, '<br>')}</div>
              <div class="flashcard-citation">${escapeHtml(card.mastered ? t('fcMarkedMastered') : t('fcFlipBack'))}</div>
            </div>
          </div>
        </div>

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

    $('active-flashcard').addEventListener('click', () => {
      state.flashcardFlipped = !state.flashcardFlipped;
      $('active-flashcard').classList.toggle('flipped', state.flashcardFlipped);
    });

    $('cb-fc-unmastered').addEventListener('change', (e) => {
      state.flashcardUnmasteredOnly = e.target.checked;
      state.flashcardIdx = 0;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-shuffle').addEventListener('click', () => {
      state.flashcards = state.flashcards.slice().sort(() => Math.random() - 0.5);
      state.flashcardIdx = 0;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-prev').addEventListener('click', () => {
      state.flashcardIdx = (state.flashcardIdx - 1 + deck.length) % deck.length;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-next').addEventListener('click', () => {
      state.flashcardIdx = (state.flashcardIdx + 1) % deck.length;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-learning').addEventListener('click', () => {
      card.mastered = false;
      Storage.recordStudyActivity(1);
      updateStreakSidebarPill();
      state.flashcardIdx = (state.flashcardIdx + 1) % deck.length;
      state.flashcardFlipped = false;
      renderFlashcards();
    });

    $('btn-fc-mastered').addEventListener('click', () => {
      card.mastered = true;
      Storage.recordStudyActivity(1);
      updateStreakSidebarPill();
      state.flashcardIdx = (state.flashcardIdx + 1) % Math.max(1, deck.length);
      state.flashcardFlipped = false;
      renderFlashcards();
    });
  }

  // ---------- Share Quiz Modal & Hash Loader ----------
  async function openShareModal(exam) {
    if (!exam || !exam.questions || !exam.questions.length) return;
    state.shareExam = exam;
    $('share-quiz-title').textContent = exam.title || t('sharedBadge');
    try {
      const encoded = await Share.encodeExamToHash(exam);
      $('share-quiz-url').value = encoded.url;
      $('share-quiz-warn').classList.toggle('hidden', !encoded.tooLong);
      const nativeBtn = $('btn-native-share');
      if (nativeBtn) nativeBtn.classList.toggle('hidden', typeof navigator.share !== 'function');
      openModal('modal-share-quiz');
    } catch (err) {
      showToast(err.message || 'Could not generate share link.', 'error');
    }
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
      if (state.shareExam) Share.exportExamFile(state.shareExam);
    });

    global.addEventListener('hashchange', checkSharedQuizHash);

    $('btn-create-from-selected').addEventListener('click', () => {
      state.createSelectedDocIds = new Set(state.selectedDocIds);
      suggestExamTitle();
      switchView('create');
    });

    $('btn-select-all-docs').addEventListener('click', () => {
      state.createSelectedDocIds = new Set(state.documents.map((d) => d.id));
      suggestExamTitle();
      renderCreateView();
    });
    $('btn-clear-all-docs').addEventListener('click', () => {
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
      state.activeExam = null;
      state.activeAttempt = null;
      state.flashcards = [];
      await reloadData();
      closeAllModals();
      switchView('library');
    });

    $('btn-save-doc-subject').addEventListener('click', async () => {
      const doc = state.documents.find((d) => d.id === state.previewDocId);
      if (!doc) return;
      doc.subject = $('preview-subject-edit').value.trim() || 'General';
      await Storage.documents.save(doc);
      await reloadData();
      renderLibrary();
      showToast(t('toastSubjectUpdated'), 'success');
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
        showToast('StudyForge installed!', 'success');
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
    });
  }

  async function init() {
    applyUiLanguage(state.settings.uiLanguage || 'en');
    applyTheme(state.settings.theme);
    updateEngineBadges();
    wireEvents();
    setupPwaFeatures();
    await reloadData();
    const openedShared = await checkSharedQuizHash();
    if (!openedShared) renderLibrary();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
