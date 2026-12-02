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

  /**
   * Safe recursive-descent arithmetic evaluator (+, -, *, /, ^, parentheses).
   * Avoids eval/new Function entirely.
   */
  function safeEvalExpr(expr, env) {
    const src = String(expr || '')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-');

    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (/[0-9.]/.test(ch)) {
        let num = ch;
        i++;
        while (i < src.length && /[0-9.]/.test(src[i])) {
          num += src[i++];
        }
        tokens.push({ type: 'num', val: parseFloat(num) });
        continue;
      }
      if (/[A-Za-z_α-ωΑ-Ω]/.test(ch)) {
        let id = ch;
        i++;
        while (i < src.length && /[A-Za-z0-9_α-ωΑ-Ω]/.test(src[i])) {
          id += src[i++];
        }
        tokens.push({ type: 'id', val: id });
        continue;
      }
      if ('+-*/^()'.includes(ch)) {
        tokens.push({ type: 'op', val: ch });
        i++;
        continue;
      }
      return NaN;
    }

    let pos = 0;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];

    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
        const op = consume().val;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parsePower();
      while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/')) {
        const op = consume().val;
        const right = parsePower();
        left = op === '*' ? left * right : left / right;
      }
      return left;
    }

    function parsePower() {
      const base = parseUnary();
      if (peek() && peek().type === 'op' && peek().val === '^') {
        consume();
        return Math.pow(base, parsePower());
      }
      return base;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && peek().val === '-') {
        consume();
        return -parseUnary();
      }
      if (peek() && peek().type === 'op' && peek().val === '+') {
        consume();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) return NaN;
      if (tok.type === 'num') {
        consume();
        return tok.val;
      }
      if (tok.type === 'id') {
        consume();
        if (env && Object.prototype.hasOwnProperty.call(env, tok.val)) {
          return Number(env[tok.val]);
        }
        return NaN;
      }
      if (tok.type === 'op' && tok.val === '(') {
        consume();
        const val = parseExpr();
        if (peek() && peek().type === 'op' && peek().val === ')') consume();
        return val;
      }
      return NaN;
    }

    const out = parseExpr();
    if (pos !== tokens.length) return NaN;
    return out;
  }

  function parseAlgebraicFormula(line) {
    // Match `Volumetric Energy Density (VED) = P / (v * h * t)` or `F = m * a`
    const m = line.match(/^([A-Za-z][A-Za-z0-9_α-ωΑ-Ω\s()/-]{0,42}?)\s*=\s*([^,.;]{3,90})$/);
    if (!m) return null;
    let lhs = m[1].trim();
    const parenAbbrev = lhs.match(/\(([A-Za-z0-9_]{1,8})\)$/);
    const shortLhs = parenAbbrev ? parenAbbrev[1] : lhs;
    const rhs = m[2].trim();

    if (!/[+\-*/^×÷]/.test(rhs)) return null;
    const cleanedRhs = rhs.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    const vars = Array.from(new Set(
      (cleanedRhs.match(/\b[A-Za-z][A-Za-z0-9_]{0,5}\b/g) || [])
        .filter((v) => !['sin', 'cos', 'tan', 'log', 'sqrt', 'exp'].includes(v.toLowerCase()))
    ));
    if (!vars.length || vars.length > 6) return null;

    // Sanity-test evaluation with unit values
    const env = {};
    vars.forEach((v, idx) => { env[v] = idx + 2; });
    const probe = safeEvalExpr(cleanedRhs, env);
    if (!Number.isFinite(probe)) return null;

    return {
      isAlgebraic: true,
      lhs: shortLhs,
      fullLhs: lhs,
      rhs: cleanedRhs,
      raw: line,
      variables: vars
    };
  }

  function extractFormulas(docs, pageFilters) {
    const LocalGen = StudyForge.LocalGenerator;
    const extracted = LocalGen.extractFactCandidates(docs, pageFilters || {});
    const seen = new Set();
    const formulas = [];

    const equationRx = /(?:^|\s)[A-Za-z][A-Za-z0-9_()\s/-]{0,36}\s*=\s*[^,.;]{3,}/;
    const stdOrUnitRx = /(?:\b(?:ISO|ASTM|EN|DIN|IEC)(?:\/[A-Z]+)?\s*[0-9\-:]{3,})|(?:\b\d+(?:[.,–-]\d+)?\s*(?:°C|MPa|GPa|μm|um|mm|kW|kN|mbar|J\/mm|W|%|ATP)\b)/i;

    for (const rec of extracted.pageRecords) {
      const lines = rec.text.split('\n').map((l) => l.trim()).filter((l) => l.length >= 7 && l.length <= 240 && !l.includes('|'));
      for (const line of lines) {
        const clean = line.replace(/^[•\-–—*]\s+/, '').trim();
        if (!equationRx.test(clean) && !stdOrUnitRx.test(clean)) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);

        const alg = parseAlgebraicFormula(clean);
        formulas.push({
          text: clean,
          isAlgebraic: Boolean(alg),
          lhs: alg ? alg.lhs : null,
          fullLhs: alg ? alg.fullLhs : null,
          rhs: alg ? alg.rhs : null,
          variables: alg ? alg.variables : [],
          docName: rec.docName,
          pageNum: rec.pageNum
        });
        if (formulas.length >= 28) break;
      }
      if (formulas.length >= 28) break;
    }

    return formulas;
  }

  function buildCheatSheet(docs, pageFilters, language) {
    const LocalGen = StudyForge.LocalGenerator;
    const PdfParser = StudyForge.PdfParser;
    const extracted = LocalGen.extractFactCandidates(docs, pageFilters || {});
    const resolvedLang = LocalGen.resolveLanguage({ language }, extracted.pageRecords);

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

    const formulas = extractFormulas(docs, pageFilters);
    const seenFormulas = new Set(formulas.map((f) => f.text.toLowerCase()));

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

  function shuffleArr(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function roundSmart(num) {
    if (Math.abs(num) >= 100) return Number(num.toFixed(1));
    if (Math.abs(num) >= 1) return Number(num.toFixed(2));
    return Number(num.toFixed(4));
  }

  /**
   * Builds a Formula & Calculation Drill deck from formulas/standards in docs.
   */
  function buildFormulaDrill(docs, count, pageFilters, language) {
    const LocalGen = StudyForge.LocalGenerator;
    const extracted = LocalGen.extractFactCandidates(docs, pageFilters || {});
    const resolvedLang = LocalGen.resolveLanguage({ language }, extracted.pageRecords);
    const isFi = resolvedLang === 'fi';
    const targetCount = Math.max(4, Math.min(25, count || 10));

    const allFormulas = extractFormulas(docs, pageFilters);
    const algFormulas = allFormulas.filter((f) => f.isAlgebraic);
    if (!allFormulas.length) {
      throw new Error(isFi
        ? 'Valituista materiaaleista ei löytynyt kaavoja tai lukuarvovakioita.'
        : 'No formulas or quantitative equations were found in the selected notes.');
    }

    const questions = [];
    const uid = () => `fq_${Math.random().toString(36).slice(2, 9)}`;

    // 1. Algebraic Calculation & Proportionality Questions
    for (const f of algFormulas) {
      // A) Formula identification MCQ
      const wrongRhs = [];
      if (f.rhs.includes('/')) {
        wrongRhs.push(f.rhs.replace('/', '*'));
      } else if (f.rhs.includes('*')) {
        wrongRhs.push(f.rhs.replace('*', '/'));
      } else {
        wrongRhs.push(`(${f.rhs}) / 2`);
      }
      wrongRhs.push(`${f.rhs} + ${f.variables[0]}`);
      wrongRhs.push(`1 / (${f.rhs})`);
      const idOpts = shuffleArr(Array.from(new Set([`${f.lhs} = ${f.rhs}`, ...wrongRhs.map((r) => `${f.lhs} = ${r}`)]))).slice(0, 4);
      while (idOpts.length < 4) idOpts.push(`${f.lhs} = ${f.variables[0]}^2`);

      const hasRatio = f.rhs.includes('/');
      const hasProduct = f.rhs.includes('*');
      const eqHint = isFi
        ? (hasRatio && hasProduct
            ? `Kaava yhdistää kertolaskun ja jakolaskun suureilla ${f.variables.join(', ')}. Mieti, mitkä suureet kuuluvat osoittajaan ja mitkä nimittäjään.`
            : hasRatio
              ? `Kaava on kahden suureen suhde (${f.variables.join(' ja ')}): mieti, kumpi on osoittajassa ja kumpi nimittäjässä.`
              : `Kaava kertoo keskenään muuttujat ${f.variables.join(' ja ')}.`)
        : (hasRatio && hasProduct
            ? `Combines multiplication and division of ${f.variables.join(', ')} — check which terms drive the effect up (numerator) vs. scale it down (denominator).`
            : hasRatio
              ? `It is a ratio relating ${f.variables.join(' and ')} — check which quantity belongs on top vs. on the bottom.`
              : `It multiplies the quantities ${f.variables.join(' and ')} directly.`);

      questions.push({
        id: uid(),
        type: 'mcq',
        difficulty: 'easy',
        language: resolvedLang,
        prompt: isFi
          ? `Mikä on oikea kaava suureelle ${f.fullLhs}?`
          : `Which equation correctly defines ${f.fullLhs}?`,
        options: idOpts,
        correctAnswer: `${f.lhs} = ${f.rhs}`,
        hint: eqHint,
        explanation: f.text,
        sourceDocName: f.docName,
        sourcePage: f.pageNum
      });

      // B) Numeric Plug-in Calculation (generate 2 variations per algebraic formula if needed)
      for (let round = 0; round < 2; round++) {
        const env = {};
        f.variables.forEach((v, idx) => {
          env[v] = (round + 1) * (idx + 2) + (idx === 0 ? 10 : 0);
        });
        const ans = safeEvalExpr(f.rhs, env);
        if (!Number.isFinite(ans) || ans === 0) continue;

        const cleanAns = roundSmart(ans);
        const envStr = Object.entries(env).map(([k, val]) => `${k} = ${val}`).join(', ');
        const distractors = [
          roundSmart(ans * 2),
          roundSmart(ans / 2),
          roundSmart(ans * (f.variables.length + 1))
        ].filter((d) => d !== cleanAns && Number.isFinite(d));

        const opts = shuffleArr(Array.from(new Set([String(cleanAns), ...distractors.map(String)]))).slice(0, 4);
        while (opts.length < 4) {
          opts.push(String(roundSmart(cleanAns + opts.length * 1.5)));
        }

        const calcHint = isFi
          ? (f.rhs.includes('(')
              ? `Laske ensin sulkeiden sisällä olevat termit kaavassa ${f.rhs}, ja jaa/kerro vasta sen jälkeen.`
              : `Sijoita annetut luvut suoraan muotoon ${f.rhs} ja laske kerto- ja jakolaskut järjestyksessä.`)
          : (f.rhs.includes('(')
              ? `Evaluate inside the parentheses of ${f.rhs} first, then finish the outer division/multiplication.`
              : `Substitute each given number straight into ${f.rhs} and watch order of operations.`);

        questions.push({
          id: uid(),
          type: 'mcq',
          difficulty: 'medium',
          language: resolvedLang,
          prompt: isFi
            ? `Laske ${f.lhs}, kun kaava on ${f.lhs} = ${f.rhs} ja arvot ovat ${envStr}:`
            : `Calculate ${f.lhs} using ${f.lhs} = ${f.rhs} when ${envStr}:`,
          options: opts,
          correctAnswer: String(cleanAns),
          hint: calcHint,
          explanation: `${f.lhs} = ${f.rhs} -> ${envStr} => ${cleanAns}`,
          sourceDocName: f.docName,
          sourcePage: f.pageNum
        });
      }

      // C) Proportionality effect per variable
      for (const v of f.variables.slice(0, 2)) {
        const baseEnv = {};
        const doubledEnv = {};
        f.variables.forEach((vr, idx) => {
          const val = idx + 2;
          baseEnv[vr] = val;
          doubledEnv[vr] = vr === v ? val * 2 : val;
        });
        const y1 = safeEvalExpr(f.rhs, baseEnv);
        const y2 = safeEvalExpr(f.rhs, doubledEnv);
        if (!Number.isFinite(y1) || !Number.isFinite(y2) || y1 === 0) continue;

        const ratio = y2 / y1;
        const incDouble = isFi ? `${f.lhs} kaksinkertaistuu (×2)` : `${f.lhs} doubles (×2)`;
        const decHalf = isFi ? `${f.lhs} puolittuu (÷2)` : `${f.lhs} is halved (÷2)`;
        const staysSame = isFi ? `${f.lhs} pysyy samana` : `${f.lhs} stays unchanged`;
        const quad = isFi ? `${f.lhs} nelinkertaistuu (×4)` : `${f.lhs} quadruples (×4)`;

        let correctOpt = staysSame;
        if (Math.abs(ratio - 2) < 0.05) correctOpt = incDouble;
        else if (Math.abs(ratio - 0.5) < 0.05) correctOpt = decHalf;
        else if (Math.abs(ratio - 4) < 0.05) correctOpt = quad;
        else if (ratio > 1.05) correctOpt = isFi ? `${f.lhs} kasvaa` : `${f.lhs} increases`;
        else if (ratio < 0.95) correctOpt = isFi ? `${f.lhs} pienenee` : `${f.lhs} decreases`;

        const propOpts = Array.from(new Set([correctOpt, incDouble, decHalf, staysSame, quad])).slice(0, 4);
        const propHint = isFi
          ? `Suoraan verrannollinen suure on osoittajassa (kaksinkertaistus kasvattaa ${f.lhs}-arvoa); nimittäjässä oleva suure puolestaan pienentää sitä.`
          : `Variables in the numerator scale ${f.lhs} up directly; variables in the denominator scale ${f.lhs} down inversely (also watch for exponents).`;
        questions.push({
          id: uid(),
          type: 'mcq',
          difficulty: 'hard',
          language: resolvedLang,
          prompt: isFi
            ? `Kaavassa ${f.lhs} = ${f.rhs}: mitä tapahtuu suureelle ${f.lhs}, jos muuttuja ${v} kaksinkertaistetaan muiden pysyessä vakiona?`
            : `In ${f.lhs} = ${f.rhs}, what happens to ${f.lhs} if ${v} is doubled while all other variables stay constant?`,
          options: shuffleArr(propOpts),
          correctAnswer: correctOpt,
          hint: propHint,
          explanation: `${f.lhs} = ${f.rhs} (${v} ×2 -> factor ${ratio.toFixed(2)})`,
          sourceDocName: f.docName,
          sourcePage: f.pageNum
        });
      }
    }

    // 2. Quantitative facts / standards fallback if needed to reach targetCount
    const nonAlg = allFormulas.filter((f) => !f.isAlgebraic);
    for (const f of nonAlg) {
      if (questions.length >= targetCount * 2) break;
      const numMatch = f.text.match(/\b(\d+(?:[.,]\d+)?)\s*(°C|MPa|GPa|μm|um|mm|kW|kN|mbar|W|%)\b/i);
      if (!numMatch) continue;
      const valStr = `${numMatch[1]} ${numMatch[2]}`;
      const numVal = parseFloat(numMatch[1].replace(',', '.'));
      if (!Number.isFinite(numVal) || numVal === 0) continue;

      const blanked = f.text.replace(numMatch[0], '_____');
      const d1 = `${roundSmart(numVal * 2)} ${numMatch[2]}`;
      const d2 = `${roundSmart(Math.max(1, numVal / 2))} ${numMatch[2]}`;
      const d3 = `${roundSmart(numVal + 15)} ${numMatch[2]}`;
      const opts = shuffleArr(Array.from(new Set([valStr, d1, d2, d3]))).slice(0, 4);
      const scaleDesc = numVal < 10 ? (isFi ? 'pieni yksikköarvo (alle 10)' : 'single-digit magnitude (< 10)')
        : numVal < 100 ? (isFi ? 'kymmenien suuruusluokkaa (10–99)' : 'tens magnitude (10–99)')
        : numVal < 1000 ? (isFi ? 'satojen suuruusluokkaa (100–999)' : 'hundreds magnitude (100–999)')
        : (isFi ? 'tuhansien suuruusluokkaa (1000+)' : 'thousands magnitude (1000+)');

      questions.push({
        id: uid(),
        type: 'mcq',
        difficulty: 'medium',
        language: resolvedLang,
        prompt: isFi
          ? `Täydennä oikea lukuarvo: "${blanked}"`
          : `Identify the correct quantitative value: "${blanked}"`,
        options: opts,
        correctAnswer: valStr,
        hint: isFi
          ? `Tarkastele suuruusluokkaa (${f.docName}, sivu ${f.pageNum}) — arvo on ${scaleDesc}.`
          : `Think about the physical scale in ${f.docName} (Page ${f.pageNum}) — it sits in the ${scaleDesc}.`,
        explanation: f.text,
        sourceDocName: f.docName,
        sourcePage: f.pageNum
      });
    }

    if (!questions.length) {
      throw new Error(isFi
        ? 'Valituista muistiinpanoista ei löytynyt laskettavia kaavoja.'
        : 'Could not generate calculation questions from the formulas found.');
    }

    return shuffleArr(questions).slice(0, targetCount);
  }

  /**
   * Computes subject mastery (0..100), pass gap, and daily study target toward an exam date.
   */
  function computeSubjectReadiness(subject, docs, attempts, weakSpots, examDateStr, passTarget) {
    const subjLower = (subject || '').trim().toLowerCase();
    const targetPct = Math.max(50, Math.min(100, Number(passTarget) || 80));
    const subjDocs = (docs || []).filter((d) => (d.subject || '').trim().toLowerCase() === subjLower);
    const subjDocNames = new Set(subjDocs.map((d) => d.name));

    // Page coverage across attempts
    const totalPages = Math.max(1, subjDocs.reduce((s, d) => s + (d.pageCount || 1), 0));
    const totalWords = subjDocs.reduce((s, d) => s + (d.wordCount || 0), 0);

    let earned = 0;
    let answered = 0;
    for (const att of attempts || []) {
      const byDoc = att.breakdownByDoc || {};
      for (const [docName, stat] of Object.entries(byDoc)) {
        if (subjDocNames.has(docName) || docName.toLowerCase().includes(subjLower)) {
          earned += Number(stat.earned) || 0;
          answered += Number(stat.total) || 0;
        }
      }
    }

    const subjWeakCount = (weakSpots || []).filter((w) => {
      const n = (w.sourceDocName || '').toLowerCase();
      return subjDocNames.has(w.sourceDocName) || (subjLower && n.includes(subjLower));
    }).length;

    const accuracyPct = answered > 0 ? Math.round((earned / answered) * 100) : 0;
    const expectedPracticeQuestions = Math.max(12, Math.min(80, Math.round(totalWords / 65) || totalPages * 4));
    const coveragePct = answered > 0 ? Math.min(100, Math.round((answered / expectedPracticeQuestions) * 100)) : 0;

    // Combined mastery score: 65% weighted accuracy + 35% coverage minus small weak-spot penalty
    let masteryPct = answered > 0
      ? Math.round(accuracyPct * 0.65 + coveragePct * 0.35 - Math.min(12, subjWeakCount * 2))
      : 0;
    masteryPct = Math.max(0, Math.min(100, masteryPct));

    const remainingPct = Math.max(0, targetPct - masteryPct);
    const estQuestionsLeft = remainingPct === 0
      ? Math.max(0, subjWeakCount)
      : Math.max(5, Math.ceil((remainingPct / 100) * expectedPracticeQuestions) + subjWeakCount);

    let diffDays = null;
    if (examDateStr) {
      const parts = examDateStr.split('-').map((n) => parseInt(n, 10));
      if (parts.length === 3) {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const targetMs = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
        diffDays = Math.round((targetMs - todayStart) / 86400000);
      }
    }

    const dailyTarget = diffDays && diffDays > 0
      ? Math.max(5, Math.min(50, Math.ceil(estQuestionsLeft / diffDays)))
      : Math.min(25, Math.max(5, estQuestionsLeft));

    return {
      subject,
      docCount: subjDocs.length,
      totalWords,
      masteryPct,
      coveragePct,
      accuracyPct,
      weakCount: subjWeakCount,
      passTarget: targetPct,
      remainingPct,
      estQuestionsLeft,
      diffDays,
      dailyTarget,
      examDateStr
    };
  }

  /**
   * Downloads an RFC 5545 .ics calendar file with a daily study reminder up to exam day + an Exam Day alert.
   */
  function downloadStudyRemindersIcs(subject, examDateStr, dailyTime, dailyQuestions, lang) {
    if (!examDateStr) throw new Error('Exam date is required.');
    const parts = examDateStr.split('-').map((n) => parseInt(n, 10));
    if (parts.length !== 3) throw new Error('Invalid exam date format.');

    const [hh, mm] = String(dailyTime || '18:00').split(':').map((n) => parseInt(n, 10) || 0);
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const formatLocalStamp = (d) =>
      `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;

    const startStudy = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    if (startStudy.getTime() < now.getTime()) {
      startStudy.setDate(startStudy.getDate() + 1);
    }
    const endStudy = new Date(startStudy.getTime() + 20 * 60000);

    const examDateCompact = `${parts[0]}${pad2(parts[1])}${pad2(parts[2])}`;
    const examEndObj = new Date(parts[0], parts[1] - 1, parts[2] + 1);
    const examEndCompact = `${examEndObj.getFullYear()}${pad2(examEndObj.getMonth() + 1)}${pad2(examEndObj.getDate())}`;
    const untilStamp = `${examDateCompact}T235959`;

    const isFi = lang === 'fi';
    const uidBase = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const appUrl = (global.location ? `${global.location.origin}${global.location.pathname}` : 'https://santtujuhana.github.io/studyforge/');

    const studySummary = isFi
      ? `Opiskele: ${subject} (~${dailyQuestions} kys)`
      : `Study ${subject} (~${dailyQuestions} q)`;
    const studyDesc = isFi
      ? `ParsecStudy-kertaushetki kokeeseen (${subject}). Avaa: ${appUrl}`
      : `Daily ParsecStudy session for ${subject}. Open: ${appUrl}`;
    const examSummary = isFi ? `KOEPÄIVÄ: ${subject}` : `EXAM DAY: ${subject}`;

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ParsecStudy//Exam Reminders//EN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:study-${uidBase}@parsecstudy`,
      `DTSTAMP:${formatLocalStamp(now)}Z`,
      `DTSTART:${formatLocalStamp(startStudy)}`,
      `DTEND:${formatLocalStamp(endStudy)}`,
      `RRULE:FREQ=DAILY;UNTIL=${untilStamp}`,
      `SUMMARY:${studySummary}`,
      `DESCRIPTION:${studyDesc}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT10M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${studySummary}`,
      'END:VALARM',
      'END:VEVENT',
      'BEGIN:VEVENT',
      `UID:exam-${uidBase}@studyforge`,
      `DTSTAMP:${formatLocalStamp(now)}Z`,
      `DTSTART;VALUE=DATE:${examDateCompact}`,
      `DTEND;VALUE=DATE:${examEndCompact}`,
      `SUMMARY:${examSummary}`,
      `DESCRIPTION:${examSummary}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${examSummary}`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const slug = (subject || 'exam').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'exam';
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyforge-${slug}-reminders.ics`;
    a.click();
    URL.revokeObjectURL(url);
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
    safeEvalExpr,
    extractFormulas,
    buildCheatSheet,
    buildMatchPairs,
    buildFormulaDrill,
    computeSubjectReadiness,
    downloadStudyRemindersIcs,
    exportFlashcardsToAnkiTsv
  };
})(window);
