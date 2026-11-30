(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});
  const QR_CDN = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';

  let qrLoadPromise = null;

  function loadQrLibrary() {
    if (typeof global.qrcode === 'function') return Promise.resolve(global.qrcode);
    if (qrLoadPromise) return qrLoadPromise;

    qrLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = QR_CDN;
      script.async = true;
      script.onload = () => {
        if (typeof global.qrcode === 'function') resolve(global.qrcode);
        else {
          qrLoadPromise = null;
          reject(new Error('QR library failed to initialize.'));
        }
      };
      script.onerror = () => {
        qrLoadPromise = null;
        reject(new Error('QR code library unavailable offline.'));
      };
      document.head.appendChild(script);
    });
    return qrLoadPromise;
  }

  async function renderQrToCanvas(canvas, text) {
    if (!canvas || !text) return { ok: false, reason: 'EMPTY' };
    if (text.length > 2200) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      return { ok: false, reason: 'TOO_LONG' };
    }

    try {
      const qrcodeFn = await loadQrLibrary();
      const qr = qrcodeFn(0, 'L');
      qr.addData(text, 'Byte');
      qr.make();

      const count = qr.getModuleCount();
      const quiet = 4;
      const totalModules = count + quiet * 2;
      const size = 216;
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);

      const cell = size / totalModules;
      ctx.fillStyle = '#0F172A';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(
              Math.floor((c + quiet) * cell),
              Math.floor((r + quiet) * cell),
              Math.ceil(cell),
              Math.ceil(cell)
            );
          }
        }
      }
      return { ok: true };
    } catch (_err) {
      return { ok: false, reason: 'OFFLINE' };
    }
  }

  function buildCheatSheet(docs, pageFilters, language) {
    const LocalGen = StudyForge.LocalGenerator;
    const PdfParser = StudyForge.PdfParser;
    const extracted = LocalGen.extractFactCandidates(docs, pageFilters || {});
    const resolvedLang = LocalGen.resolveLanguage({ language }, extracted.pageRecords);

    // 1. Deduplicated Definitions
    const seenTerms = new Set();
    const definitions = [];
    for (const d of extracted.definitions) {
      const k = d.term.toLowerCase();
      if (seenTerms.has(k)) continue;
      seenTerms.add(k);
      definitions.push({
        term: d.term,
        definition: d.definition,
        docName: d.meta.docName,
        pageNum: d.meta.pageNum
      });
    }

    // 2. Formulas, Standards & Quantitative Thresholds
    const seenFormulas = new Set();
    const formulas = [];
    const formulaRx = /(?:[A-Za-z][A-Za-z0-9_]{0,14}\s*=\s*[^,.;]{3,})|(?:\b(?:ISO|ASTM|EN|DIN|IEC)(?:\/[A-Z]+)?\s*[0-9\-:]{3,})|(?:\b\d+(?:[.,–-]\d+)?\s*(?:°C|MPa|GPa|μm|um|mm|kW|kN|mbar|%|ATP)\b)/i;

    for (const rec of extracted.pageRecords) {
      const lines = rec.text.split('\n').map((l) => l.trim()).filter((l) => l.length >= 16 && l.length <= 240 && !l.includes('|'));
      for (const line of lines) {
        if (formulaRx.test(line)) {
          const clean = line.replace(/^[•\-–—*]\s+/, '').trim();
          const key = clean.toLowerCase();
          if (!seenFormulas.has(key)) {
            seenFormulas.add(key);
            formulas.push({
              text: clean,
              docName: rec.docName,
              pageNum: rec.pageNum
            });
          }
        }
        if (formulas.length >= 24) break;
      }
      if (formulas.length >= 24) break;
    }

    // 3. Comparison Tables
    const tables = [];
    for (const rec of extracted.pageRecords) {
      const tbls = rec.tables || (PdfParser && PdfParser.extractTablesFromText ? PdfParser.extractTablesFromText(rec.text) : []);
      for (const tbl of tbls || []) {
        if (tbl && tbl.headers && tbl.rows && tbl.rows.length >= 2) {
          tables.push({
            headers: tbl.headers,
            rows: tbl.rows,
            docName: rec.docName,
            pageNum: rec.pageNum
          });
        }
      }
    }

    // 4. Key Takeaways (high-importance prose facts not duplicated in definitions/formulas)
    const takeaways = [];
    const usedSent = new Set(definitions.map((d) => d.definition.toLowerCase()));
    for (const f of extracted.facts) {
      if (takeaways.length >= 14) break;
      const lower = f.sentence.toLowerCase();
      if (usedSent.has(lower) || seenFormulas.has(lower)) continue;
      usedSent.add(lower);
      takeaways.push({
        text: f.sentence,
        docName: f.meta.docName,
        pageNum: f.meta.pageNum
      });
    }

    return {
      language: resolvedLang,
      definitions: definitions.slice(0, 30),
      formulas,
      tables: tables.slice(0, 10),
      takeaways
    };
  }

  function buildMatchPairs(docs, count, pageFilters, language) {
    const LocalGen = StudyForge.LocalGenerator;
    const extracted = LocalGen.extractFactCandidates(docs, pageFilters || {});
    const resolvedLang = LocalGen.resolveLanguage({ language }, extracted.pageRecords);
    const maxPairs = Math.max(4, Math.min(30, count || 12));

    const pairs = [];
    const seenLeft = new Set();
    const seenRight = new Set();

    for (const d of extracted.definitions) {
      if (pairs.length >= maxPairs) break;
      const left = d.term.trim();
      let right = d.definition.trim().replace(/\.$/, '');
      if (right.length > 125) right = right.slice(0, 122).trim() + '...';
      if (seenLeft.has(left.toLowerCase()) || seenRight.has(right.toLowerCase())) continue;
      seenLeft.add(left.toLowerCase());
      seenRight.add(right.toLowerCase());
      pairs.push({
        id: `mp_${pairs.length + 1}`,
        left,
        right,
        sourceDocName: d.meta.docName,
        sourcePage: d.meta.pageNum
      });
    }

    for (const tf of extracted.tableFacts || []) {
      if (pairs.length >= maxPairs) break;
      const left = `${tf.rowKey} (${tf.header})`;
      let right = tf.value.trim();
      if (right.length > 120) right = right.slice(0, 117).trim() + '...';
      if (seenLeft.has(left.toLowerCase()) || seenRight.has(right.toLowerCase())) continue;
      seenLeft.add(left.toLowerCase());
      seenRight.add(right.toLowerCase());
      pairs.push({
        id: `mp_${pairs.length + 1}`,
        left,
        right,
        sourceDocName: tf.meta.docName,
        sourcePage: tf.meta.pageNum
      });
    }

    if (pairs.length < 2) {
      throw new Error(resolvedLang === 'fi'
        ? 'Muistiinpanoista ei löytynyt riittävästi käsitepareja yhdistelypeliin.'
        : 'Not enough term-definition or table pairs found in the selected PDFs for Tap-to-Match.');
    }

    return { language: resolvedLang, pairs };
  }

  function exportFlashcardsToAnkiTsv(title, cards) {
    const sanitizeCell = (str) => String(str || '').replace(/\t/g, ' ').replace(/\r?\n/g, '<br>').trim();
    const lines = cards.map((c) => {
      const tag = (c.sourceDocName || 'studyforge').replace(/[^\p{L}\p{N}_-]+/gu, '_');
      return `${sanitizeCell(c.front)}\t${sanitizeCell(c.back)}\t${tag}`;
    });
    const content = '\uFEFF' + lines.join('\n');
    const slug = (title || 'studyforge-flashcards')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'studyforge-flashcards';

    const blob = new Blob([content], { type: 'text/tab-separated-values;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-anki.tsv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  StudyForge.StudyTools = {
    renderQrToCanvas,
    buildCheatSheet,
    buildMatchPairs,
    exportFlashcardsToAnkiTsv
  };
})(window);
