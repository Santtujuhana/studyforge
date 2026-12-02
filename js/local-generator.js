(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  const STOP_WORDS = new Set([
    // English
    'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out',
    'has', 'have', 'been', 'were', 'they', 'their', 'this', 'that', 'with', 'from', 'into', 'than', 'then',
    'them', 'these', 'those', 'when', 'where', 'which', 'while', 'will', 'would', 'could', 'should', 'what',
    'there', 'about', 'after', 'before', 'other', 'some', 'such', 'only', 'also', 'more', 'most', 'very',
    'each', 'both', 'between', 'through', 'during', 'under', 'over', 'within', 'without', 'because', 'however',
    'therefore', 'although', 'since', 'many', 'much', 'used', 'using', 'make', 'made', 'called', 'known',
    // Finnish
    'olla', 'ole', 'ovat', 'oli', 'olisi', 'että', 'joka', 'jotka', 'mutta', 'sekä', 'myös', 'kuin', 'koska',
    'vaikka', 'kun', 'niin', 'tämä', 'nämä', 'tuo', 'nuo', 'hän', 'heidän', 'meidän', 'teidän', 'sillä',
    'jossa', 'josta', 'johon', 'kanssa', 'voidaan', 'voi', 'kuten', 'esimerkiksi', 'avulla', 'kautta',
    'mukaan', 'lisäksi', 'kuitenkin', 'jolloin', 'jonka', 'joiden', 'joissa', 'näin', 'tällöin', 'siten',
    'yleensä', 'usein', 'hyvin', 'paljon', 'erittäin', 'tämän', 'tässä', 'tästä', 'siitä', 'siinä',
    'niiden', 'niitä', 'kaikki', 'monet', 'toinen', 'ensimmäinen', 'uusi', 'suuri', 'pieni', 'siksi',
    'jotta', 'ennen', 'jälkeen', 'aikana', 'välillä', 'lisää', 'enemmän', 'vähemmän', 'mikä', 'mitä',
    // Swedish
    'och', 'att', 'det', 'som', 'för', 'med', 'till', 'den', 'har', 'inte', 'var', 'från', 'eller', 'men',
    'också', 'efter', 'under', 'genom', 'mellan', 'när', 'där', 'vilket', 'dessa', 'denna', 'detta',
    // German / French / Spanish common
    'der', 'die', 'das', 'und', 'ist', 'sind', 'ein', 'eine', 'mit', 'für', 'auf', 'von', 'auch', 'nicht',
    'les', 'des', 'une', 'est', 'sont', 'dans', 'pour', 'par', 'avec', 'plus', 'qui', 'que', 'sur',
    'los', 'las', 'una', 'con', 'por', 'para', 'como', 'pero', 'más', 'entre', 'sobre', 'está', 'son'
  ]);

  const FI_DETECT_WORDS = new Set([
    'on', 'ja', 'että', 'joka', 'jotka', 'myös', 'sekä', 'mutta', 'voidaan', 'tarkoittaa',
    'kanssa', 'avulla', 'kuten', 'jossa', 'tämä', 'nämä', 'koska', 'jolloin', 'jonka',
    'ovat', 'oli', 'kuitenkin', 'lisäksi', 'esimerkiksi', 'mikä', 'siten', 'yleensä'
  ]);

  const EN_DETECT_WORDS = new Set([
    'the', 'and', 'with', 'that', 'from', 'which', 'this', 'for', 'are', 'into', 'used',
    'between', 'through', 'during', 'because', 'however', 'such', 'other', 'their'
  ]);

  const POLARITY_SWAPS_EN = [
    ['increases', 'decreases'],
    ['decreases', 'increases'],
    ['increase', 'decrease'],
    ['decrease', 'increase'],
    ['always', 'never'],
    ['never', 'always'],
    ['requires', 'does not require'],
    ['required', 'not required'],
    ['produces', 'consumes'],
    ['consumes', 'produces'],
    ['higher', 'lower'],
    ['lower', 'higher'],
    ['larger', 'smaller'],
    ['smaller', 'larger'],
    ['faster', 'slower'],
    ['slower', 'faster'],
    ['prevents', 'causes'],
    ['is not', 'is'],
    ['are not', 'are'],
    ['cannot', 'can']
  ];

  const POLARITY_SWAPS_FI = [
    ['kasvaa', 'pienenee'],
    ['pienenee', 'kasvaa'],
    ['lisää', 'vähentää'],
    ['vähentää', 'lisää'],
    ['nostaa', 'laskee'],
    ['laskee', 'nostaa'],
    ['aina', 'ei koskaan'],
    ['ei koskaan', 'aina'],
    ['vaatii', 'ei vaadi'],
    ['parantaa', 'heikentää'],
    ['heikentää', 'parantaa'],
    ['nopeampi', 'hitaampi'],
    ['hitaampi', 'nopeampi'],
    ['suurempi', 'pienempi'],
    ['pienempi', 'suurempi'],
    ['korkeampi', 'matalampi'],
    ['matalampi', 'korkeampi'],
    ['estää', 'aiheuttaa'],
    ['ei ole', 'on'],
    ['voidaan', 'ei voida']
  ];

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function makeWordRegex(term, flags) {
    const f = (flags || '').includes('u') ? flags : `${flags || ''}u`;
    return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, f);
  }

  function capitalizeFirst(s) {
    if (!s) return '';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function isAcronymOrFormula(word) {
    if (!word) return false;
    const letters = word.replace(/[^\p{L}]/gu, '');
    if (letters.length >= 2 && letters === letters.toUpperCase()) return true;
    if (/[0-9\-/]/.test(word) && /[\p{Lu}]/u.test(word)) return true;
    return false;
  }

  function matchCasing(candidate, template) {
    if (!candidate) return '';
    if (!template) return candidate;
    if (isAcronymOrFormula(candidate)) return candidate;
    // If candidate is a multi-word proper phrase where words are capitalized, preserve it
    if (/\s/.test(candidate) && /^[\p{Lu}][\p{Ll}]+(?:\s+[\p{Lu}][\p{Ll}]+)+$/u.test(candidate)) {
      return candidate;
    }
    if (/^\p{Lu}/u.test(template)) {
      return capitalizeFirst(candidate);
    }
    return candidate.charAt(0).toLowerCase() + candidate.slice(1);
  }

  function tokenizeWords(text) {
    return (text || '').match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) || [];
  }

  function hasBalancedParens(s) {
    let paren = 0;
    let bracket = 0;
    for (const ch of s) {
      if (ch === '(') paren++;
      else if (ch === ')') paren--;
      else if (ch === '[') bracket++;
      else if (ch === ']') bracket--;
      if (paren < 0 || bracket < 0) return false;
    }
    return paren === 0 && bracket === 0;
  }

  function isUsefulSentence(s) {
    if (!s) return false;
    const len = s.length;
    if (len < 38 || len > 360) return false;
    if (/\.{4,}|_{4,}|={4,}/.test(s)) return false;
    if (s.includes('|')) return false;
    if (/^https?:\/\//i.test(s)) return false;
    // Reject lowercase continuation fragments or stray symbol starts
    if (!/^[\p{Lu}\d]/u.test(s)) return false;
    if (!hasBalancedParens(s)) return false;
    const semicolons = (s.match(/;/g) || []).length;
    if (semicolons > 3) return false;
    const words = s.split(/\s+/).filter(Boolean);
    if (words.length < 6 || words.length > 58) return false;
    const digitsRatio = (s.replace(/[^\d]/g, '').length) / len;
    if (digitsRatio > 0.35) return false;
    if (!/[\p{L}]{3,}/u.test(s)) return false;
    return true;
  }

  function splitIntoSentences(text) {
    if (!text) return [];
    // Protect common English & Finnish abbreviations, decimals, and file extensions
    let protectedText = text
      .replace(/(?<![\p{L}\p{N}])(e\.g|i\.e|vs|etc|Dr|Mr|Ms|Prof|Fig|Eq|St|No|approx|min|max|esim|mm|jne|ks|ym|ns|ts|vrt|klo)\./giu, '$1<DOT>')
      .replace(/(\d)\.(\d)/g, '$1<DOT>$2')
      .replace(/\s\.(stl|step|3mf|pdf|txt|md)\b/gi, ' <DOT>$1');

    // Join single line breaks inside ordinary paragraphs, keep blank lines & table lines separated
    const rawLines = protectedText.split('\n');
    const joinedLines = [];
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) {
        joinedLines.push('');
        continue;
      }
      if (trimmed.includes('|')) {
        joinedLines.push('');
        joinedLines.push(trimmed);
        joinedLines.push('');
        continue;
      }
      const prev = joinedLines.length ? joinedLines[joinedLines.length - 1] : '';
      const isBullet = /^[•\-–—*]\s+|^\d+[.)]\s+/.test(trimmed);
      const isNumberedHeading = /^\d{1,3}(?:\.\d+)*\s+[\p{Lu}]/u.test(trimmed) && !/[.!?]$/.test(trimmed);
      const prevWasHeading = prev && !/[.!?]$/.test(prev) && (
        (/^\d{1,3}(?:\.\d+)*\s+[\p{Lu}]/u.test(prev) && prev.length <= 95) ||
        (/^(?:Chapter|Unit|Section|Luku|Osa)\s+\d+/iu.test(prev) && prev.length <= 95) ||
        (joinedLines.length === 1 && prev.length <= 75 && !prev.includes(','))
      );
      if (prev && prev !== '' && !/[.!?]$/.test(prev) && !isBullet && !isNumberedHeading && !prevWasHeading) {
        joinedLines[joinedLines.length - 1] = `${prev} ${trimmed}`;
      } else {
        if (prevWasHeading) joinedLines.push('');
        joinedLines.push(trimmed);
      }
    }

    const combined = joinedLines.join('\n');
    const rawChunks = combined.split(/(?<=[.!?])\s+|\n{2,}/);
    const sentences = [];
    for (let chunk of rawChunks) {
      chunk = chunk.replace(/<DOT>/g, '.').replace(/\s+/g, ' ').trim();
      chunk = chunk.replace(/^[•\-–—*]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
      if (isUsefulSentence(chunk)) {
        sentences.push(chunk);
      }
    }
    return sentences;
  }

  function detectLanguage(pageRecords) {
    const sample = pageRecords.map((r) => r.text).join(' ').slice(0, 12000);
    const words = tokenizeWords(sample).map((w) => w.toLowerCase());
    if (!words.length) return 'en';

    let fiScore = 0;
    let enScore = 0;
    for (const w of words) {
      if (FI_DETECT_WORDS.has(w)) fiScore += 2;
      if (EN_DETECT_WORDS.has(w)) enScore += 2;
    }
    const fiChars = (sample.match(/[äöåÄÖÅ]/g) || []).length;
    fiScore += fiChars * 0.4;

    return fiScore > enScore * 1.05 && fiScore >= 6 ? 'fi' : 'en';
  }

  function resolveLanguage(opts, pageRecords) {
    const requested = (opts && opts.language) ? String(opts.language).toLowerCase() : 'auto';
    if (requested === 'fi' || requested === 'finnish' || requested === 'suomi') return 'fi';
    if (requested === 'en' || requested === 'english') return 'en';
    return detectLanguage(pageRecords);
  }

  function computeTfIdfTerms(pageRecords) {
    const docFreq = new Map();
    const totalFreq = new Map();
    const variantFreq = new Map(); // lower -> Map(surfaceForm -> count)

    for (const rec of pageRecords) {
      const seenInPage = new Set();
      const words = tokenizeWords(rec.text);
      for (const w of words) {
        const lower = w.toLowerCase();
        if (lower.length < 4 || STOP_WORDS.has(lower) || /^\d+$/.test(lower)) continue;
        totalFreq.set(lower, (totalFreq.get(lower) || 0) + 1);
        if (!variantFreq.has(lower)) variantFreq.set(lower, new Map());
        const vMap = variantFreq.get(lower);
        vMap.set(w, (vMap.get(w) || 0) + 1);
        if (!seenInPage.has(lower)) {
          seenInPage.add(lower);
          docFreq.set(lower, (docFreq.get(lower) || 0) + 1);
        }
      }
    }

    const numPages = Math.max(1, pageRecords.length);
    const scores = new Map();
    const canonicalForm = new Map();

    for (const [term, tf] of totalFreq.entries()) {
      const df = docFreq.get(term) || 1;
      const idf = Math.log(1 + numPages / df);
      const vMap = variantFreq.get(term);
      let bestForm = term;
      let bestCount = -1;
      let hasCapitalized = false;
      for (const [form, cnt] of vMap.entries()) {
        if (/^\p{Lu}/u.test(form)) hasCapitalized = true;
        if (cnt > bestCount) {
          bestCount = cnt;
          bestForm = form;
        }
      }
      canonicalForm.set(term, bestForm);
      const capBoost = hasCapitalized ? 1.22 : 1.0;
      scores.set(term, tf * idf * capBoost);
    }

    return { scores, canonicalForm };
  }

  function extractDefinitionFacts(sentence, meta) {
    const patterns = [
      // English & Finnish verbal definitions
      /^([\p{Lu}][\p{L}\p{N}\s\-()\/]{2,52}?)\s+(?:is defined as|refers to|means|is known as|is a|is an|is the|are the|tarkoittaa|määritellään|viittaa|kuvaa|kutsutaan|on prosessi|on menetelmä|on tekniikka|on ilmiö|on laite|on rakenne|on järjestelmä|innebär)\s+(.{18,240})$/u,
      // "Term: explanation" or "Term — explanation"
      /^([\p{Lu}][\p{L}\p{N}\s\-()\/]{2,45}?)\s*[:—–]\s+(.{18,240})$/u
    ];

    for (const rx of patterns) {
      const m = sentence.match(rx);
      if (!m) continue;
      const term = m[1].trim().replace(/^(The|A|An)\s+/i, '');
      const def = capitalizeFirst(m[2].trim()).replace(/[.]+$/, '') + '.';
      const termWords = term.split(/\s+/);
      if (termWords.length > 5 || term.length < 3) continue;
      if (STOP_WORDS.has(term.toLowerCase())) continue;
      if (/^(This|That|These|Those|It|They|However|Therefore|During|In|On|At|For|When|Tämä|Nämä|Kuitenkin|Lisäksi|Esimerkiksi)\b/i.test(term)) continue;
      return {
        kind: 'definition',
        term,
        definition: def,
        sentence,
        score: 3.0,
        meta
      };
    }
    return null;
  }

  function extractKeyTermForSentence(sentence, tfidfScores) {
    const capPhrases = sentence.match(/[\p{Lu}][\p{Ll}]{2,}(?:\s+[\p{Lu}][\p{Ll}]{2,}){0,2}/gu) || [];
    const candidates = [];

    for (const phrase of capPhrases) {
      const clean = phrase.trim();
      if (sentence.startsWith(clean) && !/\s/.test(clean)) continue;
      if (STOP_WORDS.has(clean.toLowerCase())) continue;
      const baseScore = tfidfScores.get(clean.toLowerCase()) || 1.5;
      candidates.push({ word: clean, score: baseScore * (clean.includes(' ') ? 1.5 : 1.1) });
    }

    const words = tokenizeWords(sentence);
    for (const w of words) {
      const lower = w.toLowerCase();
      if (lower.length < 5 || STOP_WORDS.has(lower) || /^\d+$/.test(lower)) continue;
      const sc = tfidfScores.get(lower) || 0.8;
      candidates.push({ word: w, score: sc });
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates.length ? candidates[0].word : null;
  }

  function extractFactCandidates(docs, pageFilters) {
    const pageRecords = [];
    for (const doc of docs) {
      const allowedSet = pageFilters && pageFilters[doc.id] ? pageFilters[doc.id] : null;
      for (const page of doc.pages || []) {
        if (allowedSet && !allowedSet.has(page.pageNum)) continue;
        if (!page.text || !page.text.trim()) continue;
        pageRecords.push({
          docId: doc.id,
          docName: doc.name,
          subject: doc.subject || 'General',
          pageNum: page.pageNum,
          section: (page.headings && page.headings[0]) || '',
          text: page.text,
          tables: Array.isArray(page.tables) ? page.tables : null
        });
      }
    }

    const { scores: tfidfScores, canonicalForm } = computeTfIdfTerms(pageRecords);
    const definitions = [];
    const facts = [];
    const termPool = new Set();

    for (const rec of pageRecords) {
      const sentences = splitIntoSentences(rec.text);
      for (let si = 0; si < sentences.length; si++) {
        const sentence = sentences[si];
        const prevSentence = si > 0 ? sentences[si - 1] : '';
        const nextSentence = si + 1 < sentences.length ? sentences[si + 1] : '';
        const meta = {
          docId: rec.docId,
          docName: rec.docName,
          subject: rec.subject,
          pageNum: rec.pageNum,
          section: rec.section
        };

        const defFact = extractDefinitionFacts(sentence, meta);
        if (defFact) {
          defFact.prevSentence = prevSentence;
          defFact.nextSentence = nextSentence;
          definitions.push(defFact);
          termPool.add(defFact.term);
        }

        const keyTerm = extractKeyTermForSentence(sentence, tfidfScores);
        if (keyTerm) termPool.add(keyTerm);

        const hasYear = /\b(1[4-9]\d{2}|20[0-2]\d)\b/.test(sentence);
        const hasPercentOrUnit = /\b\d+(?:\.\d+)?\s*(%|percent|prosenttia|kg|mg|mol|ATP|Hz|kW|km|mm|μm|MPa|°C|years|vuotta|million|billion)\b/i.test(sentence);
        const hasCausalVerb = /(?:causes|produces|converts|requires|consists of|prevents|increases|decreases|regulates|transforms|leads to|results in|known as|discovered|invented|established|aiheuttaa|johtaa|tuottaa|muodostaa|vaatii|vähentää|parantaa|estää|mahdollistaa)/iu.test(sentence);

        let importance = 1.0;
        if (defFact) importance += 1.2;
        if (hasYear) importance += 1.0;
        if (hasPercentOrUnit) importance += 0.9;
        if (hasCausalVerb) importance += 0.8;
        if (keyTerm) importance += Math.min(2.0, (tfidfScores.get(keyTerm.toLowerCase()) || 0.5) * 0.35);

        facts.push({
          kind: hasYear ? 'date' : hasPercentOrUnit ? 'quant' : hasCausalVerb ? 'concept' : 'statement',
          sentence,
          prevSentence,
          nextSentence,
          keyTerm,
          importance,
          meta
        });
      }
    }

    // Add top TF-IDF terms using their natural casing from the source PDF
    const topTerms = Array.from(tfidfScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60)
      .map((e) => canonicalForm.get(e[0]) || e[0]);
    for (const t of topTerms) {
      termPool.add(t);
    }

    facts.sort((a, b) => b.importance - a.importance);
    const tableFacts = extractTableFacts(pageRecords);
    return {
      definitions,
      facts,
      tableFacts,
      termPool: Array.from(termPool),
      pageRecords
    };
  }

  function extractTableFacts(pageRecords) {
    const parser = StudyForge.PdfParser;
    const tableFacts = [];

    for (const rec of pageRecords) {
      const tables = rec.tables || (parser && parser.extractTablesFromText ? parser.extractTablesFromText(rec.text) : []);
      if (!tables || !tables.length) continue;
      const meta = {
        docId: rec.docId,
        docName: rec.docName,
        subject: rec.subject,
        pageNum: rec.pageNum,
        section: rec.section
      };

      for (const tbl of tables) {
        if (!tbl.headers || tbl.headers.length < 2 || !tbl.rows || tbl.rows.length < 2) continue;
        const rowKeys = tbl.rows.map((r) => (r[0] || '').trim()).filter(Boolean);
        const uniqueRowKeys = Array.from(new Set(rowKeys));
        if (uniqueRowKeys.length < 2) continue;

        for (let r = 0; r < tbl.rows.length; r++) {
          const row = tbl.rows[r];
          const rowKey = (row[0] || '').trim();
          if (!rowKey || rowKey.length < 2 || rowKey.length > 75) continue;

          for (let c = 1; c < tbl.headers.length; c++) {
            const header = (tbl.headers[c] || '').trim();
            const value = (row[c] || '').trim();
            if (!header || !value || value.length < 2 || value.length > 170) continue;

            const colValues = tbl.rows
              .map((otherRow) => (otherRow[c] || '').trim())
              .filter((v) => v && v.toLowerCase() !== value.toLowerCase());

            const otherColumns = [];
            for (let oc = 1; oc < tbl.headers.length; oc++) {
              if (oc === c) continue;
              const oHead = (tbl.headers[oc] || '').trim();
              const oVal = (row[oc] || '').trim();
              if (oHead && oVal && oVal.length >= 2 && oVal.length <= 140) {
                otherColumns.push({ header: oHead, value: capitalizeFirst(oVal) });
              }
            }

            const rowMap = tbl.rows
              .filter((otherRow) => {
                const rk = (otherRow[0] || '').trim();
                const rv = (otherRow[c] || '').trim();
                return rk && rv && rk.toLowerCase() !== rowKey.toLowerCase() && rv.toLowerCase() !== value.toLowerCase();
              })
              .slice(0, 6)
              .map((otherRow) => ({
                rowKey: (otherRow[0] || '').trim(),
                value: capitalizeFirst((otherRow[c] || '').trim())
              }));

            tableFacts.push({
              kind: 'table',
              rowKey,
              header,
              value: capitalizeFirst(value),
              colValues: Array.from(new Set(colValues)).map(capitalizeFirst),
              rowKeys: uniqueRowKeys,
              otherColumns,
              rowMap,
              meta
            });
          }
        }
      }
    }
    return shuffle(tableFacts);
  }

  function trimSnippet(str, maxLen) {
    const clean = String(str || '').replace(/\s+/g, ' ').trim();
    const limit = maxLen || 145;
    if (clean.length <= limit) return clean;
    const cut = clean.slice(0, limit);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
  }

  function maskTermInText(text, term, isFi) {
    if (!text || !term) return String(text || '');
    const placeholder = isFi ? '[tämä käsite]' : '[this concept]';
    let out = String(text);
    try {
      out = out.replace(makeWordRegex(term, 'gi'), placeholder);
      const cleanTerm = term.trim();
      // Also mask parenthesized acronyms (e.g. "ATP" from "Adenosine triphosphate (ATP)") and multi-word core terms
      const acronyms = cleanTerm.match(/\b[A-ZÅÄÖ]{2,8}\b/g) || [];
      for (const acr of acronyms) {
        out = out.replace(makeWordRegex(acr, 'g'), placeholder);
      }
      const noParens = cleanTerm.replace(/\([^)]*\)/g, ' ').trim();
      if (noParens && noParens.length >= 4 && noParens !== cleanTerm) {
        out = out.replace(makeWordRegex(noParens, 'gi'), placeholder);
      }
      if (cleanTerm.length >= 6 && !/\s/.test(cleanTerm)) {
        const stem = cleanTerm.slice(0, Math.max(5, cleanTerm.length - 2));
        const stemRx = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(stem)}[\\p{L}\\p{N}]*(?![\\p{L}\\p{N}])`, 'giu');
        out = out.replace(stemRx, placeholder);
      }
    } catch (_err) {
      // Safe fallback if regex fails
    }
    return out;
  }

  function hintLeaksAnswer(hint, answer) {
    if (!hint) return false;
    if (/starts with|alkaa kirjaimella/i.test(hint)) return true;
    const rawAns = String(answer || '').trim();
    const cleanAns = rawAns.toLowerCase();
    if (cleanAns.length < 2) return false;
    const cleanHint = String(hint).toLowerCase();
    if (cleanAns.length >= 3 && cleanHint.includes(cleanAns)) return true;
    const rawParts = rawAns.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return rawParts.some((rawPart) => {
      const w = rawPart.toLowerCase();
      const isAcronym = rawPart.length >= 2 && rawPart === rawPart.toUpperCase() && /\p{Lu}/u.test(rawPart);
      if (!isAcronym && (w.length < 4 || STOP_WORDS.has(w))) return false;
      try {
        return makeWordRegex(w, 'iu').test(cleanHint);
      } catch (_err) {
        return cleanHint.includes(w);
      }
    });
  }

  function describeYearEra(yearStr, isFi) {
    const yr = parseInt(yearStr, 10);
    if (!Number.isFinite(yr)) return '';
    const centuryBase = Math.floor(yr / 100) * 100;
    const rem = yr % 100;
    if (isFi) {
      const part = rem < 35 ? 'alkupuolelta' : rem < 70 ? 'puolivälistä' : 'loppupuolelta';
      return `Tapahtui ${centuryBase}-luvun ${part}.`;
    }
    const part = rem < 35 ? 'early' : rem < 70 ? 'mid' : 'late';
    return `Look for a year from the ${part} ${centuryBase}s.`;
  }

  function findContextClueSentence(target, currentSentence, factOrDef, allFacts, isFi) {
    const cleanCur = String(currentSentence || '').trim();
    const factsList = Array.isArray(allFacts) ? allFacts : [];

    // 1. Search another sentence in the notes that mentions the same target concept
    if (target && target.length >= 3) {
      let rx = null;
      try {
        rx = makeWordRegex(target, 'iu');
      } catch (_err) {
        rx = null;
      }
      if (rx) {
        const candidates = factsList.filter((f) => {
          if (!f || !f.sentence || f.sentence.trim() === cleanCur) return false;
          return rx.test(f.sentence);
        });
        // Prefer same document first
        const sameDoc = factOrDef && factOrDef.meta
          ? candidates.find((f) => f.meta && f.meta.docId === factOrDef.meta.docId)
          : null;
        const picked = sameDoc || candidates[0];
        if (picked) {
          const masked = trimSnippet(maskTermInText(picked.sentence, target, isFi), 140);
          if (masked.length >= 24 && !hintLeaksAnswer(masked, target)) {
            return isFi
              ? `Lisävihje muistiinpanoista (sivu ${picked.meta.pageNum}): "${masked}"`
              : `Another clue from your notes (Page ${picked.meta.pageNum}): "${masked}"`;
          }
        }
      }
    }

    // 2. Fallback to immediately adjacent context sentences on the same page
    const meta = (factOrDef && factOrDef.meta) || {};
    const neighbors = [factOrDef && factOrDef.prevSentence, factOrDef && factOrDef.nextSentence].filter(Boolean);
    for (const nb of neighbors) {
      if (nb.trim() === cleanCur) continue;
      const masked = trimSnippet(maskTermInText(nb, target, isFi), 140);
      if (masked.length >= 24 && !hintLeaksAnswer(masked, target)) {
        return isFi
          ? `Lähikonteksti sivulta ${meta.pageNum || 1}: "${masked}"`
          : `Nearby context on Page ${meta.pageNum || 1}: "${masked}"`;
      }
    }

    return null;
  }

  function buildEliminationHint(distractors, allDefinitions, correctAnswer, isFi) {
    if (!Array.isArray(distractors) || !distractors.length || !Array.isArray(allDefinitions) || !allDefinitions.length) {
      return null;
    }
    for (const dist of distractors) {
      const cleanDist = String(dist || '').trim().toLowerCase();
      if (!cleanDist) continue;
      const match = allDefinitions.find((d) => d && d.term && d.term.trim().toLowerCase() === cleanDist);
      if (match && match.definition) {
        const clue = isFi
          ? `Sulje pois "${match.term}" — se tarkoittaa: ${trimSnippet(match.definition, 95)}`
          : `Rule out "${match.term}" — that refers to: ${trimSnippet(match.definition, 95)}`;
        if (!hintLeaksAnswer(clue, correctAnswer)) return clue;
      }
    }
    return null;
  }

  function buildContextualFallbackHint(meta, sentence, target, isFi) {
    const cleanTarget = String(target || '').toLowerCase();
    const targetParts = new Set(cleanTarget.split(/[^a-zäöåüşığç0-9]+/i).filter(Boolean));
    const related = Array.from(new Set(
      tokenizeWords(sentence || '')
        .filter((w) => {
          const low = w.toLowerCase();
          return low.length >= 5 && !STOP_WORDS.has(low) && !targetParts.has(low) && !cleanTarget.includes(low);
        })
    )).slice(0, 2);

    const loc = (meta && meta.section)
      ? `"${meta.section}" (${isFi ? 'sivu' : 'Page'} ${meta.pageNum || 1})`
      : `${(meta && meta.docName) || (isFi ? 'muistiinpanot' : 'notes')} (${isFi ? 'sivu' : 'Page'} ${(meta && meta.pageNum) || 1})`;

    if (related.length >= 2) {
      return isFi
        ? `Mieti, miten tämä liittyy sanoihin "${related[0]}" ja "${related[1]}" kohdassa ${loc}.`
        : `Think about how this connects to "${related[0]}" and "${related[1]}" in ${loc}.`;
    }
    if (related.length === 1) {
      return isFi
        ? `Yhdistä tämä sanaan "${related[0]}" kohdassa ${loc}.`
        : `Connect this concept with "${related[0]}" from ${loc}.`;
    }
    return isFi
      ? `Palauta mieleen osion pääidea kohdasta ${loc}.`
      : `Recall the main idea discussed in ${loc}.`;
  }

  function buildTrueFalseHint(shownSentence, meta, prevSentence, nextSentence, isFi) {
    const pageNum = (meta && meta.pageNum) || 1;
    const loc = (meta && meta.section)
      ? `"${meta.section}" (${isFi ? 'sivu' : 'Page'} ${pageNum})`
      : `${(meta && meta.docName) || (isFi ? 'muistiinpanot' : 'notes')} (${isFi ? 'sivu' : 'Page'} ${pageNum})`;

    if (/\b(1[4-9]\d{2}|20[0-2]\d)\b|\d+/.test(shownSentence)) {
      return isFi
        ? `Tarkista tarkka luku, vuosiluku tai yksikkö kohdasta ${loc}.`
        : `Double-check the exact number, date, or unit in ${loc}.`;
    }
    if (/(?:increase|decrease|always|never|requires|causes|prevents|higher|lower|faster|slower|kasvaa|pienenee|aina|koskaan|vaatii|aiheuttaa|estää|suurempi|pienempi)/iu.test(shownSentence)) {
      return isFi
        ? `Tarkista suunta ja syy–seuraussuhde (kasvaako vai väheneekö) kohdasta ${loc}.`
        : `Verify the direction and cause-and-effect relationship (more vs. less / causes vs. prevents) in ${loc}.`;
    }
    const nb = [prevSentence, nextSentence].find((s) => s && s.trim().length >= 24);
    if (nb) {
      return isFi
        ? `Lähikonteksti sivulta ${pageNum}: "${trimSnippet(nb, 125)}"`
        : `Nearby context on Page ${pageNum}: "${trimSnippet(nb, 125)}"`;
    }
    return isFi
      ? `Vertaa väitteen ydintermiä kohtaan ${loc}.`
      : `Compare the core relationship here with ${loc}.`;
  }

  function buildMcqFromTable(tFact, termPool, difficulty, lang) {
    const isFi = lang === 'fi';
    const askValue = tFact.colValues.length >= 2 && Math.random() < 0.6;
    const siblingCol = (tFact.otherColumns || []).find((c) => !hintLeaksAnswer(c.value, askValue ? tFact.value : tFact.rowKey));

    if (askValue) {
      let distractors = pickDistractors(tFact.value, tFact.colValues, 3, false);
      if (distractors.length < 3) {
        const extra = pickDistractors(tFact.value, termPool, 3 - distractors.length, true);
        distractors = distractors.concat(extra);
      }
      if (distractors.length < 3) return null;
      const options = shuffle([tFact.value].concat(distractors.slice(0, 3)));
      const valueHint = siblingCol
        ? (isFi
            ? `Saman rivin (${tFact.rowKey}) kohdalla "${siblingCol.header}" on: "${siblingCol.value}".`
            : `On the same row ("${tFact.rowKey}"), ${siblingCol.header} is listed as "${siblingCol.value}".`)
        : (isFi
            ? `Palauta mieleen kohteen "${tFact.rowKey}" tiedot sarakkeesta "${tFact.header}" (sivu ${tFact.meta.pageNum}).`
            : `Recall how "${tFact.rowKey}" is characterized under "${tFact.header}" (Page ${tFact.meta.pageNum}).`);
      return {
        type: 'mcq',
        difficulty,
        language: lang,
        prompt: isFi
          ? `Mikä on taulukon mukaan kohteen "${tFact.rowKey}" ${tFact.header.toLowerCase()}?`
          : `According to the comparison table, what is the ${tFact.header} for "${tFact.rowKey}"?`,
        options,
        correctAnswer: tFact.value,
        explanation: `${tFact.rowKey} — ${tFact.header}: ${tFact.value}`,
        hint: valueHint,
        sourceDocName: tFact.meta.docName,
        sourcePage: tFact.meta.pageNum,
        sourceSection: tFact.meta.section,
        sourceExcerpt: `${tFact.rowKey} | ${tFact.header}: ${tFact.value}`
      };
    }

    let distractors = pickDistractors(tFact.rowKey, tFact.rowKeys, 3, false);
    if (distractors.length < 3) {
      const extra = pickDistractors(tFact.rowKey, termPool, 3 - distractors.length, true);
      distractors = distractors.concat(extra);
    }
    if (distractors.length < 3) return null;
    const options = shuffle([tFact.rowKey].concat(distractors.slice(0, 3)));
    const wrongRow = (tFact.rowMap || []).find((rm) => distractors.some((d) => d.toLowerCase() === rm.rowKey.toLowerCase()));
    let rowHint;
    if (siblingCol) {
      rowHint = isFi
        ? `Tämän kohteen "${siblingCol.header}" taulukossa on: "${siblingCol.value}".`
        : `In the same row of the table, its ${siblingCol.header} is "${siblingCol.value}".`;
    } else if (wrongRow && !hintLeaksAnswer(wrongRow.value, tFact.rowKey)) {
      rowHint = isFi
        ? `Sulje pois "${wrongRow.rowKey}" — sen ${tFact.header.toLowerCase()} on "${wrongRow.value}".`
        : `Rule out "${wrongRow.rowKey}" — its ${tFact.header} is "${wrongRow.value}".`;
    } else {
      rowHint = isFi
        ? `Etsi taulukosta rivi, jonka "${tFact.header}" täsmää kuvaukseen (sivu ${tFact.meta.pageNum}).`
        : `Match this ${tFact.header} description to its row in the table on Page ${tFact.meta.pageNum}.`;
    }
    return {
      type: 'mcq',
      difficulty,
      language: lang,
      prompt: isFi
        ? `Mikä taulukon vaihtoehdoista vastaa kuvausta (${tFact.header})?\n"${tFact.value}"`
        : `Which item in the table matches this ${tFact.header}?\n"${tFact.value}"`,
      options,
      correctAnswer: tFact.rowKey,
      explanation: `${tFact.rowKey} — ${tFact.header}: ${tFact.value}`,
      hint: rowHint,
      sourceDocName: tFact.meta.docName,
      sourcePage: tFact.meta.pageNum,
      sourceSection: tFact.meta.section,
      sourceExcerpt: `${tFact.rowKey} | ${tFact.header}: ${tFact.value}`
    };
  }

  function buildTrueFalseFromTable(tFact, difficulty, lang) {
    const isFi = lang === 'fi';
    const tfOptions = isFi ? ['Totta', 'Tarua'] : ['True', 'False'];
    const makeFalse = tFact.colValues.length >= 1 && Math.random() < 0.5;
    const siblingCol = (tFact.otherColumns || [])[0];
    const tableHint = siblingCol
      ? (isFi
          ? `Muista saman rivin ("${tFact.rowKey}") toinen sarake "${siblingCol.header}": "${siblingCol.value}".`
          : `Compare against the same row ("${tFact.rowKey}") — its ${siblingCol.header} is "${siblingCol.value}".`)
      : (isFi
          ? `Vertaa kohteen "${tFact.rowKey}" riviä ja saraketta "${tFact.header}" (sivu ${tFact.meta.pageNum}).`
          : `Verify "${tFact.rowKey}" under the "${tFact.header}" column on Page ${tFact.meta.pageNum}.`);

    if (!makeFalse) {
      return {
        type: 'tf',
        difficulty,
        language: lang,
        prompt: isFi
          ? `Totta vai tarua (taulukosta): Kohteen ${tFact.rowKey} ${tFact.header.toLowerCase()} on "${tFact.value}".`
          : `True or False (from table): For ${tFact.rowKey}, ${tFact.header} is "${tFact.value}".`,
        options: tfOptions,
        correctAnswer: tfOptions[0],
        explanation: isFi
          ? `Totta — taulukossa (${tFact.meta.docName}, sivu ${tFact.meta.pageNum}): ${tFact.rowKey} → ${tFact.value}.`
          : `True — from table in ${tFact.meta.docName} (Page ${tFact.meta.pageNum}): ${tFact.rowKey} → ${tFact.value}.`,
        hint: tableHint,
        sourceDocName: tFact.meta.docName,
        sourcePage: tFact.meta.pageNum,
        sourceSection: tFact.meta.section,
        sourceExcerpt: `${tFact.rowKey} | ${tFact.header}: ${tFact.value}`
      };
    }

    const wrongVal = tFact.colValues[Math.floor(Math.random() * tFact.colValues.length)];
    return {
      type: 'tf',
      difficulty,
      language: lang,
      prompt: isFi
        ? `Totta vai tarua (taulukosta): Kohteen ${tFact.rowKey} ${tFact.header.toLowerCase()} on "${wrongVal}".`
        : `True or False (from table): For ${tFact.rowKey}, ${tFact.header} is "${wrongVal}".`,
      options: tfOptions,
      correctAnswer: tfOptions[1],
      explanation: isFi
        ? `Tarua. Kohteen ${tFact.rowKey} oikea ${tFact.header.toLowerCase()} on "${tFact.value}".`
        : `False. For ${tFact.rowKey}, the accurate ${tFact.header} is "${tFact.value}".`,
      hint: tableHint,
      sourceDocName: tFact.meta.docName,
      sourcePage: tFact.meta.pageNum,
      sourceSection: tFact.meta.section,
      sourceExcerpt: `${tFact.rowKey} | ${tFact.header}: ${tFact.value}`
    };
  }

  function makeNumericDistractors(numStr) {
    const isYear = /^(1[4-9]\d{2}|20[0-2]\d)$/.test(numStr);
    const val = parseFloat(numStr);
    if (Number.isNaN(val)) return [];
    const offsets = isYear ? [-15, -5, 5, 12, 25, -25] : [-20, -10, 10, 20, 50, -5];
    const results = new Set();
    for (const off of shuffle(offsets)) {
      const candidate = Number.isInteger(val) ? val + off : +(val + off * 0.1).toFixed(1);
      if (candidate > 0 && String(candidate) !== numStr) {
        results.add(String(candidate));
      }
      if (results.size >= 3) break;
    }
    return Array.from(results);
  }

  function pickDistractors(correct, pool, count, alignToTargetCasing) {
    const cleanCorrect = correct.trim().toLowerCase();
    const candidates = shuffle(pool).filter((item) => {
      const c = item.trim().toLowerCase();
      if (!c || c === cleanCorrect) return false;
      if (c.includes(cleanCorrect) || cleanCorrect.includes(c)) return false;
      return true;
    });
    const picked = candidates.slice(0, count);
    return alignToTargetCasing ? picked.map((p) => matchCasing(p, correct)) : picked;
  }

  function buildMcqFromDefinition(def, allDefinitions, termPool, difficulty, lang, allFacts) {
    const isFi = lang === 'fi';
    const askTerm = Math.random() < 0.55;
    if (askTerm) {
      const distractors = pickDistractors(def.term, termPool, 3, true);
      if (distractors.length < 3) return null;
      const options = shuffle([def.term].concat(distractors));
      const hint = findContextClueSentence(def.term, def.sentence, def, allFacts, isFi)
        || buildEliminationHint(distractors, allDefinitions, def.term, isFi)
        || buildContextualFallbackHint(def.meta, def.definition, def.term, isFi);
      return {
        type: 'mcq',
        difficulty,
        language: lang,
        prompt: isFi
          ? `Mikä käsite vastaa parhaiten seuraavaa kuvausta?\n"${def.definition}"`
          : `Which term best matches this description?\n"${def.definition}"`,
        options,
        correctAnswer: def.term,
        explanation: `${def.term}: ${def.definition}`,
        hint,
        sourceDocName: def.meta.docName,
        sourcePage: def.meta.pageNum,
        sourceSection: def.meta.section,
        sourceExcerpt: def.sentence
      };
    }

    const defPool = allDefinitions
      .filter((d) => d.term !== def.term && d.definition.length <= 180)
      .map((d) => capitalizeFirst(d.definition));
    const distractors = pickDistractors(def.definition, defPool, 3, false);
    if (distractors.length < 3) return null;
    const cleanCorrectDef = capitalizeFirst(def.definition);
    const options = shuffle([cleanCorrectDef].concat(distractors));
    const altDefHint = findContextClueSentence(def.term, def.sentence, def, allFacts, isFi)
      || buildContextualFallbackHint(def.meta, def.sentence, def.definition, isFi);
    return {
      type: 'mcq',
      difficulty,
      language: lang,
      prompt: isFi ? `Mitä tarkoitetaan käsitteellä ${def.term}?` : `What is ${def.term}?`,
      options,
      correctAnswer: cleanCorrectDef,
      explanation: def.sentence,
      hint: altDefHint,
      sourceDocName: def.meta.docName,
      sourcePage: def.meta.pageNum,
      sourceSection: def.meta.section,
      sourceExcerpt: def.sentence
    };
  }

  function buildMcqCloze(fact, termPool, difficulty, lang, allFacts, allDefinitions) {
    const isFi = lang === 'fi';
    const yearMatch = fact.sentence.match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
    let target = null;
    let distractors = [];
    let isYearTarget = false;

    if (yearMatch && fact.kind === 'date') {
      target = yearMatch[1];
      distractors = makeNumericDistractors(target);
      isYearTarget = true;
    } else if (fact.keyTerm) {
      target = fact.keyTerm;
      distractors = pickDistractors(target, termPool, 3, true);
    }

    if (!target || distractors.length < 3) return null;

    const rx = makeWordRegex(target);
    if (!rx.test(fact.sentence)) return null;
    const blanked = fact.sentence.replace(rx, '________');
    const options = shuffle([target].concat(distractors));

    let hint;
    if (isYearTarget) {
      const era = describeYearEra(target, isFi);
      const sec = fact.meta && fact.meta.section ? ` (${fact.meta.section}, ${isFi ? 'sivu' : 'Page'} ${fact.meta.pageNum})` : ` (${isFi ? 'sivu' : 'Page'} ${fact.meta.pageNum})`;
      hint = `${era}${sec}`;
    } else {
      hint = findContextClueSentence(target, fact.sentence, fact, allFacts, isFi)
        || buildEliminationHint(distractors, allDefinitions, target, isFi)
        || buildContextualFallbackHint(fact.meta, fact.sentence, target, isFi);
    }

    return {
      type: 'mcq',
      difficulty,
      language: lang,
      prompt: isFi
        ? `Täydennä opiskelumuistiinpanojen väite:\n"${blanked}"`
        : `Complete the statement from your study notes:\n"${blanked}"`,
      options,
      correctAnswer: target,
      explanation: fact.sentence,
      hint,
      sourceDocName: fact.meta.docName,
      sourcePage: fact.meta.pageNum,
      sourceSection: fact.meta.section,
      sourceExcerpt: fact.sentence
    };
  }

  function buildTrueFalse(fact, termPool, difficulty, lang) {
    const isFi = lang === 'fi';
    const tfOptions = isFi ? ['Totta', 'Tarua'] : ['True', 'False'];
    const trueVal = tfOptions[0];
    const falseVal = tfOptions[1];

    const makeFalse = Math.random() < 0.5;
    if (!makeFalse) {
      return {
        type: 'tf',
        difficulty,
        language: lang,
        prompt: isFi ? `Totta vai tarua: ${fact.sentence}` : `True or False: ${fact.sentence}`,
        options: tfOptions,
        correctAnswer: trueVal,
        explanation: isFi
          ? `Totta — mainittu suoraan materiaalissa ${fact.meta.docName} (Sivu ${fact.meta.pageNum}).`
          : `True — directly stated in ${fact.meta.docName} (Page ${fact.meta.pageNum}).`,
        hint: buildTrueFalseHint(fact.sentence, fact.meta, fact.prevSentence, fact.nextSentence, isFi),
        sourceDocName: fact.meta.docName,
        sourcePage: fact.meta.pageNum,
        sourceSection: fact.meta.section,
        sourceExcerpt: fact.sentence
      };
    }

    let mutated = null;
    const swaps = isFi ? POLARITY_SWAPS_FI.concat(POLARITY_SWAPS_EN) : POLARITY_SWAPS_EN.concat(POLARITY_SWAPS_FI);
    for (const [word, rep] of swaps) {
      const rx = makeWordRegex(word, 'i');
      const m = fact.sentence.match(rx);
      if (m) {
        const matchedStr = m[0];
        const alignedRep = /^\p{Lu}/u.test(matchedStr) ? capitalizeFirst(rep) : rep;
        mutated = fact.sentence.replace(rx, alignedRep);
        break;
      }
    }

    if (!mutated) {
      const yearMatch = fact.sentence.match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
      if (yearMatch) {
        const fakeYears = makeNumericDistractors(yearMatch[1]);
        if (fakeYears.length) {
          mutated = fact.sentence.replace(yearMatch[1], fakeYears[0]);
        }
      }
    }

    if (!mutated && fact.keyTerm) {
      const replacements = pickDistractors(fact.keyTerm, termPool, 1, true);
      if (replacements.length) {
        const rx = makeWordRegex(fact.keyTerm);
        if (rx.test(fact.sentence)) {
          mutated = fact.sentence.replace(rx, replacements[0]);
        }
      }
    }

    if (!mutated || mutated === fact.sentence) {
      return {
        type: 'tf',
        difficulty,
        language: lang,
        prompt: isFi ? `Totta vai tarua: ${fact.sentence}` : `True or False: ${fact.sentence}`,
        options: tfOptions,
        correctAnswer: trueVal,
        explanation: isFi
          ? `Totta — mainittu materiaalissa ${fact.meta.docName} (Sivu ${fact.meta.pageNum}).`
          : `True — stated in ${fact.meta.docName} (Page ${fact.meta.pageNum}).`,
        hint: buildTrueFalseHint(fact.sentence, fact.meta, fact.prevSentence, fact.nextSentence, isFi),
        sourceDocName: fact.meta.docName,
        sourcePage: fact.meta.pageNum,
        sourceSection: fact.meta.section,
        sourceExcerpt: fact.sentence
      };
    }

    return {
      type: 'tf',
      difficulty,
      language: lang,
      prompt: isFi ? `Totta vai tarua: ${mutated}` : `True or False: ${mutated}`,
      options: tfOptions,
      correctAnswer: falseVal,
      explanation: isFi
        ? `Tarua. Oikea muotoilu materiaalissa on: "${fact.sentence}"`
        : `False. The accurate statement from your notes is: "${fact.sentence}"`,
      hint: buildTrueFalseHint(mutated, fact.meta, fact.prevSentence, fact.nextSentence, isFi),
      sourceDocName: fact.meta.docName,
      sourcePage: fact.meta.pageNum,
      sourceSection: fact.meta.section,
      sourceExcerpt: fact.sentence
    };
  }

  function buildFillBlank(fact, difficulty, lang, allFacts, allDefinitions) {
    const isFi = lang === 'fi';
    const target = fact.keyTerm;
    if (!target || target.length < 4) return null;
    const rx = makeWordRegex(target);
    if (!rx.test(fact.sentence)) return null;

    const blanked = fact.sentence.replace(rx, '________');
    let hint = findContextClueSentence(target, fact.sentence, fact, allFacts, isFi);
    if (!hint && Array.isArray(allDefinitions)) {
      const defMatch = allDefinitions.find((d) => d && d.term && d.term.trim().toLowerCase() === target.trim().toLowerCase() && d.sentence !== fact.sentence);
      if (defMatch && defMatch.definition) {
        const maskedDef = trimSnippet(maskTermInText(defMatch.definition, target, isFi), 130);
        if (!hintLeaksAnswer(maskedDef, target)) {
          hint = isFi ? `Määritelmävihje: ${maskedDef}` : `Definition clue: ${maskedDef}`;
        }
      }
    }
    if (!hint) {
      hint = buildContextualFallbackHint(fact.meta, fact.sentence, target, isFi);
    }

    return {
      type: 'fill',
      difficulty,
      language: lang,
      prompt: isFi
        ? `Täydennä puuttuva sana tai käsite:\n"${blanked}"`
        : `Fill in the blank:\n"${blanked}"`,
      correctAnswer: target,
      acceptedAnswers: [target],
      explanation: fact.sentence,
      hint,
      sourceDocName: fact.meta.docName,
      sourcePage: fact.meta.pageNum,
      sourceSection: fact.meta.section,
      sourceExcerpt: fact.sentence
    };
  }

  function buildShortAnswer(fact, defMatch, difficulty, lang) {
    const isFi = lang === 'fi';
    const answerText = defMatch ? `${defMatch.term}: ${defMatch.definition}` : fact.sentence;
    const keywords = Array.from(new Set(
      tokenizeWords(answerText)
        .map((w) => w.toLowerCase())
        .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
    )).slice(0, 6);

    let prompt;
    if (isFi) {
      prompt = defMatch
        ? `Määrittele ja selitä lyhyesti käsite "${defMatch.term}" muistiinpanojesi pohjalta.`
        : (fact.keyTerm
            ? `Selitä käsitteen "${fact.keyTerm}" merkitys tai toiminta materiaalin ${fact.meta.docName} (Sivu ${fact.meta.pageNum}) perusteella.`
            : `Tiivistä pääidea aiheesta: "${fact.sentence.split(' ').slice(0, 5).join(' ')}..."`);
    } else {
      prompt = defMatch
        ? `Define and briefly explain "${defMatch.term}" based on your notes.`
        : (fact.keyTerm
            ? `Explain the significance or role of "${fact.keyTerm}" according to ${fact.meta.docName} (Page ${fact.meta.pageNum}).`
            : `Summarize the key idea around: "${fact.sentence.split(' ').slice(0, 5).join(' ')}..."`);
    }

    const promptLower = prompt.toLowerCase();
    const hintKeywords = keywords.filter((kw) => !promptLower.includes(kw)).slice(0, 3);
    const secNote = fact.meta && fact.meta.section
      ? ` (${isFi ? 'osio' : 'section'}: "${fact.meta.section}", ${isFi ? 'sivu' : 'Page'} ${fact.meta.pageNum})`
      : ` (${isFi ? 'sivu' : 'Page'} ${fact.meta.pageNum})`;

    return {
      type: 'short',
      difficulty,
      language: lang,
      prompt,
      correctAnswer: answerText,
      keyConcepts: keywords,
      explanation: isFi
        ? `Mallivastaus (Sivu ${fact.meta.pageNum}): ${answerText}`
        : `Model answer from Page ${fact.meta.pageNum}: ${answerText}`,
      hint: isFi
        ? (hintKeywords.length ? `Käsittele vastauksessasi esim. aiheita: ${hintKeywords.join(', ')}${secNote}.` : `Selitä pääidea omin sanoin 1–2 virkkeellä${secNote}.`)
        : (hintKeywords.length ? `Try connecting these core ideas: ${hintKeywords.join(', ')}${secNote}.` : `Explain the main role or effect in 1–2 clear sentences${secNote}.`),
      sourceDocName: fact.meta.docName,
      sourcePage: fact.meta.pageNum,
      sourceSection: fact.meta.section,
      sourceExcerpt: fact.sentence
    };
  }

  function generateQuestions(docs, options) {
    const opts = options || {};
    const count = Math.max(1, Math.min(40, opts.count || 10));
    const types = (opts.types && opts.types.length) ? opts.types : ['mcq', 'tf', 'fill'];
    const difficulty = opts.difficulty || 'medium';
    const pageFilters = opts.pageFilters || {};

    const extracted = extractFactCandidates(docs, pageFilters);
    const { definitions, facts, tableFacts, termPool, pageRecords } = extracted;
    const lang = resolveLanguage(opts, pageRecords);

    if (!facts.length && !definitions.length && !tableFacts.length) {
      throw new Error(lang === 'fi'
        ? 'Valituista PDF-sivuista ei löytynyt riittävästi luettavia virkkeitä. Kokeile valita lisää sivuja.'
        : 'Could not extract enough readable sentences from the selected PDF(s). Try selecting more pages or uploading a text-based PDF.');
    }

    let orderedFacts = facts.slice();
    if (difficulty === 'easy') {
      orderedFacts.sort((a, b) => a.sentence.length - b.sentence.length);
    } else if (difficulty === 'hard') {
      orderedFacts.sort((a, b) => b.importance - a.importance || b.sentence.length - a.sentence.length);
    } else {
      orderedFacts = shuffle(orderedFacts.slice(0, Math.max(count * 3, 40)));
    }

    const orderedDefs = shuffle(definitions);
    const orderedTables = tableFacts.slice();
    const questions = [];
    const usedSentences = new Set();
    let typeIdx = 0;
    let defCursor = 0;
    let factCursor = 0;
    let tableCursor = 0;

    const maxAttempts = Math.max(80, count * 6);
    let attempts = 0;

    while (questions.length < count && attempts < maxAttempts) {
      attempts++;
      const targetType = types[typeIdx % types.length];
      typeIdx++;

      const qDiff = difficulty === 'mixed'
        ? (['easy', 'medium', 'hard'][questions.length % 3])
        : difficulty;

      let q = null;

      if (targetType === 'mcq') {
        const tryTableFirst = tableCursor < orderedTables.length && (questions.length % 2 === 1 || (defCursor >= orderedDefs.length && !orderedFacts.length));
        if (tryTableFirst) {
          const tf = orderedTables[tableCursor++];
          const key = `tbl:${tf.rowKey}|${tf.header}`;
          if (!usedSentences.has(key)) {
            q = buildMcqFromTable(tf, termPool, qDiff, lang);
            if (q) usedSentences.add(key);
          }
        }
        if (!q && defCursor < orderedDefs.length) {
          const def = orderedDefs[defCursor++];
          if (!usedSentences.has(def.sentence)) {
            q = buildMcqFromDefinition(def, orderedDefs, termPool, qDiff, lang, facts);
            if (q) usedSentences.add(def.sentence);
          }
        }
        if (!q && factCursor < orderedFacts.length) {
          const fact = orderedFacts[factCursor++];
          if (!usedSentences.has(fact.sentence)) {
            q = buildMcqCloze(fact, termPool, qDiff, lang, facts, definitions);
            if (q) usedSentences.add(fact.sentence);
          }
        }
        if (!q && tableCursor < orderedTables.length) {
          const tf = orderedTables[tableCursor++];
          const key = `tbl:${tf.rowKey}|${tf.header}`;
          if (!usedSentences.has(key)) {
            q = buildMcqFromTable(tf, termPool, qDiff, lang);
            if (q) usedSentences.add(key);
          }
        }
      } else if (targetType === 'tf') {
        if (tableCursor < orderedTables.length && (questions.length % 3 === 1 || !orderedFacts.length)) {
          const tf = orderedTables[tableCursor++];
          const key = `tbl:${tf.rowKey}|${tf.header}`;
          if (!usedSentences.has(key)) {
            q = buildTrueFalseFromTable(tf, qDiff, lang);
            if (q) usedSentences.add(key);
          }
        } else if (orderedFacts.length) {
          const fact = orderedFacts[factCursor % orderedFacts.length];
          factCursor++;
          if (fact && !usedSentences.has(fact.sentence)) {
            q = buildTrueFalse(fact, termPool, qDiff, lang);
            if (q) usedSentences.add(fact.sentence);
          }
        }
      } else if (targetType === 'fill' && orderedFacts.length) {
        const fact = orderedFacts[factCursor % orderedFacts.length];
        factCursor++;
        if (fact && !usedSentences.has(fact.sentence)) {
          q = buildFillBlank(fact, qDiff, lang, facts, definitions);
          if (q) usedSentences.add(fact.sentence);
        }
      } else if (targetType === 'short') {
        if (defCursor < orderedDefs.length) {
          const def = orderedDefs[defCursor++];
          if (!usedSentences.has(def.sentence)) {
            q = buildShortAnswer({ sentence: def.sentence, keyTerm: def.term, meta: def.meta }, def, qDiff, lang);
            if (q) usedSentences.add(def.sentence);
          }
        } else if (orderedFacts.length) {
          const fact = orderedFacts[factCursor % orderedFacts.length];
          factCursor++;
          if (fact && !usedSentences.has(fact.sentence)) {
            q = buildShortAnswer(fact, null, qDiff, lang);
            if (q) usedSentences.add(fact.sentence);
          }
        }
      }

      if (!q && attempts > count * 2) {
        if (tableCursor < orderedTables.length) {
          const tf = orderedTables[tableCursor++];
          const key = `tbl:${tf.rowKey}|${tf.header}`;
          if (!usedSentences.has(key)) {
            q = buildTrueFalseFromTable(tf, qDiff, lang);
            if (q) usedSentences.add(key);
          }
        } else if (orderedFacts.length) {
          const fallbackFact = orderedFacts[attempts % orderedFacts.length];
          if (fallbackFact && !usedSentences.has(fallbackFact.sentence)) {
            q = types.includes('tf')
              ? buildTrueFalse(fallbackFact, termPool, qDiff, lang)
              : (buildFillBlank(fallbackFact, qDiff, lang, facts, definitions) || buildTrueFalse(fallbackFact, termPool, qDiff, lang));
            if (q) usedSentences.add(fallbackFact.sentence);
          }
        }
      }

      if (q) {
        q.id = `q_${questions.length + 1}_${Math.random().toString(36).slice(2, 6)}`;
        questions.push(q);
      }
    }

    if (!questions.length) {
      throw new Error(lang === 'fi'
        ? 'Kysymyksiä ei saatu muodostettua näistä sivuista. Kokeile muita kysymystyyppejä tai lisää sivuja.'
        : 'Could not generate questions from these pages. Try including more text or different question types.');
    }

    return questions;
  }

  function generateFlashcards(docs, options) {
    const opts = options || {};
    const count = Math.max(3, Math.min(40, opts.count || 12));
    const extracted = extractFactCandidates(docs, opts.pageFilters || {});
    const lang = resolveLanguage(opts, extracted.pageRecords);
    const isFi = lang === 'fi';
    const cards = [];
    const seenFront = new Set();

    for (const def of extracted.definitions) {
      if (cards.length >= count) break;
      const key = def.term.toLowerCase();
      if (seenFront.has(key)) continue;
      seenFront.add(key);
      cards.push({
        id: `fc_${cards.length + 1}`,
        front: def.term,
        back: def.definition,
        sourceDocName: def.meta.docName,
        sourcePage: def.meta.pageNum,
        mastered: false
      });
    }

    for (const tf of extracted.tableFacts || []) {
      if (cards.length >= count) break;
      const front = `${tf.rowKey} — ${tf.header}`;
      if (seenFront.has(front.toLowerCase())) continue;
      seenFront.add(front.toLowerCase());
      cards.push({
        id: `fc_${cards.length + 1}`,
        front,
        back: tf.value,
        sourceDocName: tf.meta.docName,
        sourcePage: tf.meta.pageNum,
        mastered: false
      });
    }

    for (const fact of extracted.facts) {
      if (cards.length >= count) break;
      if (!fact.keyTerm) continue;
      const rx = makeWordRegex(fact.keyTerm);
      if (!rx.test(fact.sentence)) continue;
      const front = isFi
        ? `Täydennä / palauta mieleen käsite:\n"${fact.sentence.replace(rx, '________')}"`
        : `Fill in / recall the concept:\n"${fact.sentence.replace(rx, '________')}"`;
      if (seenFront.has(front.toLowerCase())) continue;
      seenFront.add(front.toLowerCase());
      cards.push({
        id: `fc_${cards.length + 1}`,
        front,
        back: isFi
          ? `${fact.keyTerm}\n\nKonteksti: ${fact.sentence}`
          : `${fact.keyTerm}\n\nFull context: ${fact.sentence}`,
        sourceDocName: fact.meta.docName,
        sourcePage: fact.meta.pageNum,
        mastered: false
      });
    }

    if (!cards.length) {
      throw new Error(isFi
        ? 'Muistikorttien luomiseen ei löytynyt tarpeeksi luettavaa tekstiä.'
        : 'Not enough readable content to build flashcards from these documents.');
    }

    return cards;
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function matchesStemOrExact(answerLower, answerWords, keyword) {
    const kw = keyword.toLowerCase();
    if (answerLower.includes(kw)) return true;
    // Support Finnish inflections by matching common prefix >= 6 chars
    if (kw.length >= 6) {
      const stem = kw.slice(0, Math.min(kw.length - 1, 7));
      for (const w of answerWords) {
        if (w.length >= 6 && (w.startsWith(stem) || kw.startsWith(w.slice(0, 6)))) {
          return true;
        }
      }
    }
    return false;
  }

  function gradeAnswer(question, userAnswer, uiLang) {
    const lang = question.language || uiLang || 'en';
    const isFi = lang === 'fi';
    const raw = (userAnswer == null ? '' : String(userAnswer)).trim();
    if (!raw) {
      return {
        isCorrect: false,
        score: 0,
        status: 'wrong',
        feedback: isFi ? 'Ei vastausta.' : 'No answer provided.'
      };
    }

    if (question.type === 'mcq' || question.type === 'tf') {
      const ok = raw.toLowerCase() === String(question.correctAnswer).trim().toLowerCase();
      return {
        isCorrect: ok,
        score: ok ? 1 : 0,
        status: ok ? 'correct' : 'wrong',
        feedback: ok
          ? (isFi ? 'Oikein!' : 'Correct!')
          : (isFi ? `Oikea vastaus: ${question.correctAnswer}` : `Correct answer: ${question.correctAnswer}`)
      };
    }

    if (question.type === 'fill') {
      const normalize = (s) => s.toLowerCase().replace(/^["'`.,;:!?()]+|["'`.,;:!?()]+$/g, '').replace(/\s+/g, ' ').trim();
      const ans = normalize(raw);
      const accepted = (question.acceptedAnswers && question.acceptedAnswers.length
        ? question.acceptedAnswers
        : [question.correctAnswer]).map(normalize);

      for (const target of accepted) {
        if (ans === target) {
          return { isCorrect: true, score: 1, status: 'correct', feedback: isFi ? 'Täsmälleen oikein!' : 'Exact match!' };
        }
        const maxDist = target.length >= 9 ? 2 : target.length >= 5 ? 1 : 0;
        if (maxDist > 0 && levenshtein(ans, target) <= maxDist) {
          return {
            isCorrect: true,
            score: 1,
            status: 'correct',
            feedback: isFi
              ? `Hyväksytty (tarkka kirjoitusasu: "${question.correctAnswer}").`
              : `Accepted (exact spelling: "${question.correctAnswer}").`
          };
        }
      }
      return {
        isCorrect: false,
        score: 0,
        status: 'wrong',
        feedback: isFi ? `Odotettu vastaus: ${question.correctAnswer}` : `Expected: ${question.correctAnswer}`
      };
    }

    if (question.type === 'short') {
      const lower = raw.toLowerCase();
      const answerWords = tokenizeWords(lower);
      const keywords = question.keyConcepts || [];
      if (!keywords.length) {
        const ok = raw.length >= 12;
        return {
          isCorrect: ok,
          score: ok ? 1 : 0,
          status: ok ? 'correct' : 'partial',
          feedback: isFi ? 'Vertaa vastaustasi alla olevaan mallivastaukseen.' : 'Compare your response with the model answer below.'
        };
      }
      let matched = 0;
      for (const kw of keywords) {
        if (matchesStemOrExact(lower, answerWords, kw)) matched++;
      }
      const ratio = matched / keywords.length;
      if (ratio >= 0.5) {
        return {
          isCorrect: true,
          score: 1,
          status: 'correct',
          feedback: isFi ? `Sisälsi ${matched}/${keywords.length} avainkäsitettä.` : `Covered ${matched}/${keywords.length} key concepts.`
        };
      }
      if (matched > 0 || raw.length >= 25) {
        return {
          isCorrect: false,
          score: 0.5,
          status: 'partial',
          feedback: isFi
            ? `Osittaiset pisteet: ${matched}/${keywords.length} avainkäsitettä (${keywords.join(', ')}).`
            : `Partial credit: covered ${matched}/${keywords.length} key concepts (${keywords.join(', ')}).`
        };
      }
      return {
        isCorrect: false,
        score: 0,
        status: 'wrong',
        feedback: isFi
          ? `Puuttuvia avainkäsitteitä (${keywords.join(', ')}).`
          : `Missing key concepts (${keywords.join(', ')}).`
      };
    }

    return { isCorrect: false, score: 0, status: 'wrong', feedback: '' };
  }

  StudyForge.LocalGenerator = {
    generateQuestions,
    generateFlashcards,
    gradeAnswer,
    detectLanguage,
    extractFactCandidates,
    resolveLanguage
  };
})(window);
