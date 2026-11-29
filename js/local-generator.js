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
    'olla', 'että', 'joka', 'jotka', 'mutta', 'sekä', 'myös', 'kuin', 'koska', 'vaikka', 'kun', 'niin', 'tämä',
    'nämä', 'tuo', 'nuo', 'hän', 'heidän', 'meidän', 'teidän', 'sillä', 'jossa', 'josta', 'johon', 'kanssa',
    // Swedish
    'och', 'att', 'det', 'som', 'för', 'med', 'till', 'den', 'har', 'inte', 'var', 'från', 'eller', 'men',
    'också', 'efter', 'under', 'genom', 'mellan', 'när', 'där', 'vilket', 'dessa', 'denna', 'detta',
    // German / French / Spanish common
    'der', 'die', 'das', 'und', 'ist', 'sind', 'ein', 'eine', 'mit', 'für', 'auf', 'von', 'auch', 'nicht',
    'les', 'des', 'une', 'est', 'sont', 'dans', 'pour', 'par', 'avec', 'plus', 'qui', 'que', 'sur',
    'los', 'las', 'una', 'con', 'por', 'para', 'como', 'pero', 'más', 'entre', 'sobre', 'está', 'son'
  ]);

  const POLARITY_SWAPS = [
    [/\bincreases\b/i, 'decreases'],
    [/\bdecreases\b/i, 'increases'],
    [/\bincrease\b/i, 'decrease'],
    [/\bdecrease\b/i, 'increase'],
    [/\balways\b/i, 'never'],
    [/\bnever\b/i, 'always'],
    [/\brequires\b/i, 'does not require'],
    [/\brequired\b/i, 'not required'],
    [/\bproduces\b/i, 'consumes'],
    [/\bconsumes\b/i, 'produces'],
    [/\bhigher\b/i, 'lower'],
    [/\blower\b/i, 'higher'],
    [/\blarger\b/i, 'smaller'],
    [/\bsmaller\b/i, 'larger'],
    [/\bfaster\b/i, 'slower'],
    [/\bslower\b/i, 'faster'],
    [/\bprevents\b/i, 'causes'],
    [/\bis not\b/i, 'is'],
    [/\bare not\b/i, 'are'],
    [/\bcannot\b/i, 'can']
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

  function tokenizeWords(text) {
    return (text || '').match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) || [];
  }

  function isUsefulSentence(s) {
    if (!s) return false;
    const len = s.length;
    if (len < 38 || len > 360) return false;
    if (/\.{4,}|_{4,}|={4,}/.test(s)) return false;
    if (/^https?:\/\//i.test(s)) return false;
    const words = s.split(/\s+/).filter(Boolean);
    if (words.length < 6 || words.length > 58) return false;
    const digitsRatio = (s.replace(/[^\d]/g, '').length) / len;
    if (digitsRatio > 0.35) return false;
    if (!/[\p{L}]{3,}/u.test(s)) return false;
    return true;
  }

  function splitIntoSentences(text) {
    if (!text) return [];
    // Protect common abbreviations and decimals before splitting
    let protectedText = text
      .replace(/\b(e\.g|i\.e|vs|etc|Dr|Mr|Ms|Prof|Fig|Eq|St|No|approx)\./gi, '$1<DOT>')
      .replace(/(\d)\.(\d)/g, '$1<DOT>$2');

    // Join single line breaks inside paragraphs so wrapped PDF lines form complete sentences
    protectedText = protectedText.replace(/([^\n.!?])\n([^\n])/g, '$1 $2');

    const rawChunks = protectedText.split(/(?<=[.!?])\s+|\n{2,}/);
    const sentences = [];
    for (let chunk of rawChunks) {
      chunk = chunk.replace(/<DOT>/g, '.').replace(/\s+/g, ' ').trim();
      // Remove leading bullet symbols
      chunk = chunk.replace(/^[•\-–—*]\s+/, '').trim();
      if (isUsefulSentence(chunk)) {
        sentences.push(chunk);
      }
    }
    return sentences;
  }

  function computeTfIdfTerms(pageRecords) {
    const docFreq = new Map();
    const totalFreq = new Map();
    const capitalizedSet = new Set();

    for (const rec of pageRecords) {
      const seenInPage = new Set();
      const words = tokenizeWords(rec.text);
      for (const w of words) {
        const lower = w.toLowerCase();
        if (lower.length < 4 || STOP_WORDS.has(lower) || /^\d+$/.test(lower)) continue;
        totalFreq.set(lower, (totalFreq.get(lower) || 0) + 1);
        if (/^\p{Lu}/u.test(w)) capitalizedSet.add(lower);
        if (!seenInPage.has(lower)) {
          seenInPage.add(lower);
          docFreq.set(lower, (docFreq.get(lower) || 0) + 1);
        }
      }
    }

    const numPages = Math.max(1, pageRecords.length);
    const scores = new Map();
    for (const [term, tf] of totalFreq.entries()) {
      const df = docFreq.get(term) || 1;
      const idf = Math.log(1 + numPages / df);
      const capBoost = capitalizedSet.has(term) ? 1.25 : 1.0;
      scores.set(term, tf * idf * capBoost);
    }
    return scores;
  }

  function extractDefinitionFacts(sentence, meta) {
    const patterns = [
      // "Photosynthesis is the process by which..." / "ATP refers to..." / "Mitosis is defined as..."
      /^([\p{Lu}][\p{L}\p{N}\s\-()\/]{2,52}?)\s+(?:is defined as|refers to|means|is known as|is a|is an|is the|are the|tarkoittaa|on prosessi|innebär)\s+(.{18,240})$/u,
      // "Term: explanation" or "Term — explanation"
      /^([\p{Lu}][\p{L}\p{N}\s\-()\/]{2,45}?)\s*[:—–]\s+(.{18,240})$/u
    ];

    for (const rx of patterns) {
      const m = sentence.match(rx);
      if (!m) continue;
      let term = m[1].trim().replace(/^(The|A|An)\s+/i, '');
      const def = m[2].trim();
      const termWords = term.split(/\s+/);
      if (termWords.length > 5 || term.length < 3) continue;
      if (STOP_WORDS.has(term.toLowerCase())) continue;
      if (/^(This|That|These|Those|It|They|However|Therefore|During|In|On|At|For|When)\b/i.test(term)) continue;
      return {
        kind: 'definition',
        term,
        definition: def.replace(/[.]+$/, '') + '.',
        sentence,
        score: 3.0,
        meta
      };
    }
    return null;
  }

  function extractKeyTermForSentence(sentence, tfidf) {
    // Prefer multi-word capitalized phrase or highest TF-IDF word inside sentence
    const capPhrases = sentence.match(/\b[\p{Lu}][\p{Ll}]{2,}(?:\s+[\p{Lu}][\p{Ll}]{2,}){0,2}\b/gu) || [];
    const candidates = [];

    for (const phrase of capPhrases) {
      const clean = phrase.trim();
      if (sentence.startsWith(clean) && !/\s/.test(clean)) continue; // skip ordinary sentence-start word
      if (STOP_WORDS.has(clean.toLowerCase())) continue;
      const baseScore = tfidf.get(clean.toLowerCase()) || 1.5;
      candidates.push({ word: clean, score: baseScore * (clean.includes(' ') ? 1.5 : 1.1) });
    }

    const words = tokenizeWords(sentence);
    for (const w of words) {
      const lower = w.toLowerCase();
      if (lower.length < 5 || STOP_WORDS.has(lower) || /^\d+$/.test(lower)) continue;
      const sc = tfidf.get(lower) || 0.8;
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
          text: page.text
        });
      }
    }

    const tfidf = computeTfIdfTerms(pageRecords);
    const definitions = [];
    const facts = [];
    const termPool = new Set();

    for (const rec of pageRecords) {
      const sentences = splitIntoSentences(rec.text);
      for (const sentence of sentences) {
        const meta = {
          docId: rec.docId,
          docName: rec.docName,
          subject: rec.subject,
          pageNum: rec.pageNum,
          section: rec.section
        };

        const defFact = extractDefinitionFacts(sentence, meta);
        if (defFact) {
          definitions.push(defFact);
          termPool.add(defFact.term);
        }

        const keyTerm = extractKeyTermForSentence(sentence, tfidf);
        if (keyTerm) termPool.add(keyTerm);

        const hasYear = /\b(1[4-9]\d{2}|20[0-2]\d)\b/.test(sentence);
        const hasPercentOrUnit = /\b\d+(?:\.\d+)?\s*(%|percent|kg|mg|mol|ATP|Hz|kW|km|miles|years|million|billion)\b/i.test(sentence);
        const hasCausalVerb = /\b(causes|produces|converts|requires|consists of|prevents|increases|decreases|regulates|transforms|leads to|results in|known as|discovered|invented|established|aiheuttaa|johtaa)\b/i.test(sentence);

        let importance = 1.0;
        if (defFact) importance += 1.2;
        if (hasYear) importance += 1.0;
        if (hasPercentOrUnit) importance += 0.9;
        if (hasCausalVerb) importance += 0.8;
        if (keyTerm) importance += Math.min(2.0, (tfidf.get(keyTerm.toLowerCase()) || 0.5) * 0.35);

        facts.push({
          kind: hasYear ? 'date' : hasPercentOrUnit ? 'quant' : hasCausalVerb ? 'concept' : 'statement',
          sentence,
          keyTerm,
          importance,
          meta
        });
      }
    }

    // Add top TF-IDF single words to term pool for distractors
    const topTerms = Array.from(tfidf.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60)
      .map((e) => e[0]);
    for (const t of topTerms) {
      termPool.add(t.charAt(0).toUpperCase() + t.slice(1));
    }

    facts.sort((a, b) => b.importance - a.importance);
    return {
      definitions,
      facts,
      termPool: Array.from(termPool),
      pageRecords
    };
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

  function pickDistractors(correct, pool, count) {
    const cleanCorrect = correct.trim().toLowerCase();
    const candidates = shuffle(pool).filter((item) => {
      const c = item.trim().toLowerCase();
      if (!c || c === cleanCorrect) return false;
      if (c.includes(cleanCorrect) || cleanCorrect.includes(c)) return false;
      return true;
    });
    return candidates.slice(0, count);
  }

  function buildMcqFromDefinition(def, allDefinitions, termPool, difficulty) {
    const askTerm = Math.random() < 0.55;
    if (askTerm) {
      const distractors = pickDistractors(def.term, termPool, 3);
      if (distractors.length < 3) return null;
      const options = shuffle([def.term].concat(distractors));
      return {
        type: 'mcq',
        difficulty,
        prompt: `Which term best matches this description?\n"${def.definition}"`,
        options,
        correctAnswer: def.term,
        explanation: `${def.term}: ${def.definition}`,
        hint: `Starts with "${def.term.charAt(0).toUpperCase()}" (${def.term.length} characters).`,
        sourceDocName: def.meta.docName,
        sourcePage: def.meta.pageNum,
        sourceSection: def.meta.section,
        sourceExcerpt: def.sentence
      };
    } else {
      const defPool = allDefinitions
        .filter((d) => d.term !== def.term && d.definition.length <= 180)
        .map((d) => d.definition);
      const distractors = pickDistractors(def.definition, defPool, 3);
      if (distractors.length < 3) return null;
      const options = shuffle([def.definition].concat(distractors));
      return {
        type: 'mcq',
        difficulty,
        prompt: `What is ${def.term}?`,
        options,
        correctAnswer: def.definition,
        explanation: def.sentence,
        hint: `Focus on the primary role or definition of ${def.term}.`,
        sourceDocName: def.meta.docName,
        sourcePage: def.meta.pageNum,
        sourceSection: def.meta.section,
        sourceExcerpt: def.sentence
      };
    }
  }

  function buildMcqCloze(fact, termPool, difficulty) {
    // Prefer blanking a year or key term
    const yearMatch = fact.sentence.match(/\b(1[4-9]\d{2}|20[0-2]\d)\b/);
    let target = null;
    let distractors = [];

    if (yearMatch && fact.kind === 'date') {
      target = yearMatch[1];
      distractors = makeNumericDistractors(target);
    } else if (fact.keyTerm) {
      target = fact.keyTerm;
      distractors = pickDistractors(target, termPool, 3);
    }

    if (!target || distractors.length < 3) return null;

    const rx = new RegExp(`\\b${escapeRegExp(target)}\\b`);
    if (!rx.test(fact.sentence)) return null;
    const blanked = fact.sentence.replace(rx, '________');
    const options = shuffle([target].concat(distractors));

    return {
      type: 'mcq',
      difficulty,
      prompt: `Complete the statement from your study notes:\n"${blanked}"`,
      options,
      correctAnswer: target,
      explanation: fact.sentence,
      hint: `Starts with "${target.charAt(0).toUpperCase()}".`,
      sourceDocName: fact.meta.docName,
      sourcePage: fact.meta.pageNum,
      sourceSection: fact.meta.section,
      sourceExcerpt: fact.sentence
    };
  }

  function buildTrueFalse(fact, termPool, difficulty) {
    const makeFalse = Math.random() < 0.5;
    if (!makeFalse) {
      return {
        type: 'tf',
        difficulty,
        prompt: `True or False: ${fact.sentence}`,
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: `True — directly stated in ${fact.meta.docName} (Page ${fact.meta.pageNum}).`,
        hint: 'Check carefully whether every detail matches your notes.',
        sourceDocName: fact.meta.docName,
        sourcePage: fact.meta.pageNum,
        sourceSection: fact.meta.section,
        sourceExcerpt: fact.sentence
      };
    }

    // Mutate the sentence cleanly to make a plausible false statement
    let mutated = null;
    for (const [rx, rep] of POLARITY_SWAPS) {
      if (rx.test(fact.sentence)) {
        mutated = fact.sentence.replace(rx, rep);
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
      const replacements = pickDistractors(fact.keyTerm, termPool, 1);
      if (replacements.length) {
        const rx = new RegExp(`\\b${escapeRegExp(fact.keyTerm)}\\b`);
        if (rx.test(fact.sentence)) {
          mutated = fact.sentence.replace(rx, replacements[0]);
        }
      }
    }

    if (!mutated || mutated === fact.sentence) {
      // Fallback to True if no safe mutation found
      return {
        type: 'tf',
        difficulty,
        prompt: `True or False: ${fact.sentence}`,
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: `True — stated in ${fact.meta.docName} (Page ${fact.meta.pageNum}).`,
        hint: 'Compare this statement directly with your study material.',
        sourceDocName: fact.meta.docName,
        sourcePage: fact.meta.pageNum,
        sourceSection: fact.meta.section,
        sourceExcerpt: fact.sentence
      };
    }

    return {
      type: 'tf',
      difficulty,
      prompt: `True or False: ${mutated}`,
      options: ['True', 'False'],
      correctAnswer: 'False',
      explanation: `False. The accurate statement from your notes is: "${fact.sentence}"`,
      hint: 'Look closely at key terms, numbers, or cause-and-effect words.',
      sourceDocName: fact.meta.docName,
      sourcePage: fact.meta.pageNum,
      sourceSection: fact.meta.section,
      sourceExcerpt: fact.sentence
    };
  }

  function buildFillBlank(fact, difficulty) {
    const target = fact.keyTerm;
    if (!target || target.length < 4) return null;
    const rx = new RegExp(`\\b${escapeRegExp(target)}\\b`);
    if (!rx.test(fact.sentence)) return null;

    const blanked = fact.sentence.replace(rx, '________');
    return {
      type: 'fill',
      difficulty,
      prompt: `Fill in the blank:\n"${blanked}"`,
      correctAnswer: target,
      acceptedAnswers: [target],
      explanation: fact.sentence,
      hint: `Starts with "${target.charAt(0).toUpperCase()}" (${target.length} characters).`,
      sourceDocName: fact.meta.docName,
      sourcePage: fact.meta.pageNum,
      sourceSection: fact.meta.section,
      sourceExcerpt: fact.sentence
    };
  }

  function buildShortAnswer(fact, defMatch, difficulty) {
    const answerText = defMatch ? `${defMatch.term}: ${defMatch.definition}` : fact.sentence;
    const keywords = Array.from(new Set(
      tokenizeWords(answerText)
        .map((w) => w.toLowerCase())
        .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
    )).slice(0, 6);

    const prompt = defMatch
      ? `Define and briefly explain "${defMatch.term}" based on your notes.`
      : (fact.keyTerm
          ? `Explain the significance or role of "${fact.keyTerm}" according to ${fact.meta.docName} (Page ${fact.meta.pageNum}).`
          : `Summarize the key idea around: "${fact.sentence.split(' ').slice(0, 5).join(' ')}..."`);

    return {
      type: 'short',
      difficulty,
      prompt,
      correctAnswer: answerText,
      keyConcepts: keywords,
      explanation: `Model answer from Page ${fact.meta.pageNum}: ${answerText}`,
      hint: keywords.length ? `Try to include key concepts like: ${keywords.slice(0, 3).join(', ')}` : 'Write 1–2 clear sentences.',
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
    const { definitions, facts, termPool } = extracted;

    if (!facts.length && !definitions.length) {
      throw new Error('Could not extract enough readable sentences from the selected PDF(s). Try selecting more pages or uploading a text-based PDF.');
    }

    // Order facts based on difficulty preference
    let orderedFacts = facts.slice();
    if (difficulty === 'easy') {
      orderedFacts.sort((a, b) => a.sentence.length - b.sentence.length);
    } else if (difficulty === 'hard') {
      orderedFacts.sort((a, b) => b.importance - a.importance || b.sentence.length - a.sentence.length);
    } else {
      orderedFacts = shuffle(orderedFacts.slice(0, Math.max(count * 3, 40)));
    }

    const orderedDefs = shuffle(definitions);
    const questions = [];
    const usedSentences = new Set();
    let typeIdx = 0;
    let defCursor = 0;
    let factCursor = 0;

    // Prioritize definitions first for MCQ / Short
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
        if (defCursor < orderedDefs.length) {
          const def = orderedDefs[defCursor++];
          if (!usedSentences.has(def.sentence)) {
            q = buildMcqFromDefinition(def, orderedDefs, termPool, qDiff);
            if (q) usedSentences.add(def.sentence);
          }
        }
        if (!q && factCursor < orderedFacts.length) {
          const fact = orderedFacts[factCursor++];
          if (!usedSentences.has(fact.sentence)) {
            q = buildMcqCloze(fact, termPool, qDiff);
            if (q) usedSentences.add(fact.sentence);
          }
        }
      } else if (targetType === 'tf') {
        const fact = orderedFacts[factCursor % orderedFacts.length];
        factCursor++;
        if (fact && !usedSentences.has(fact.sentence)) {
          q = buildTrueFalse(fact, termPool, qDiff);
          if (q) usedSentences.add(fact.sentence);
        }
      } else if (targetType === 'fill') {
        const fact = orderedFacts[factCursor % orderedFacts.length];
        factCursor++;
        if (fact && !usedSentences.has(fact.sentence)) {
          q = buildFillBlank(fact, qDiff);
          if (q) usedSentences.add(fact.sentence);
        }
      } else if (targetType === 'short') {
        if (defCursor < orderedDefs.length) {
          const def = orderedDefs[defCursor++];
          if (!usedSentences.has(def.sentence)) {
            q = buildShortAnswer({ sentence: def.sentence, keyTerm: def.term, meta: def.meta }, def, qDiff);
            if (q) usedSentences.add(def.sentence);
          }
        } else {
          const fact = orderedFacts[factCursor % orderedFacts.length];
          factCursor++;
          if (fact && !usedSentences.has(fact.sentence)) {
            q = buildShortAnswer(fact, null, qDiff);
            if (q) usedSentences.add(fact.sentence);
          }
        }
      }

      // If requested type couldn't be built on this pass, allow fallback to T/F or Fill
      if (!q && attempts > count * 2) {
        const fallbackFact = orderedFacts[attempts % orderedFacts.length];
        if (fallbackFact && !usedSentences.has(fallbackFact.sentence)) {
          q = types.includes('tf')
            ? buildTrueFalse(fallbackFact, termPool, qDiff)
            : (buildFillBlank(fallbackFact, qDiff) || buildTrueFalse(fallbackFact, termPool, qDiff));
          if (q) usedSentences.add(fallbackFact.sentence);
        }
      }

      if (q) {
        q.id = `q_${questions.length + 1}_${Math.random().toString(36).slice(2, 6)}`;
        questions.push(q);
      }
    }

    if (!questions.length) {
      throw new Error('Could not generate questions from these pages. Try including more text or different question types.');
    }

    return questions;
  }

  function generateFlashcards(docs, options) {
    const opts = options || {};
    const count = Math.max(3, Math.min(40, opts.count || 12));
    const extracted = extractFactCandidates(docs, opts.pageFilters || {});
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

    for (const fact of extracted.facts) {
      if (cards.length >= count) break;
      if (!fact.keyTerm) continue;
      const rx = new RegExp(`\\b${escapeRegExp(fact.keyTerm)}\\b`);
      if (!rx.test(fact.sentence)) continue;
      const front = `Fill in / recall the concept:\n"${fact.sentence.replace(rx, '________')}"`;
      if (seenFront.has(front.toLowerCase())) continue;
      seenFront.add(front.toLowerCase());
      cards.push({
        id: `fc_${cards.length + 1}`,
        front,
        back: `${fact.keyTerm}\n\nFull context: ${fact.sentence}`,
        sourceDocName: fact.meta.docName,
        sourcePage: fact.meta.pageNum,
        mastered: false
      });
    }

    if (!cards.length) {
      throw new Error('Not enough readable content to build flashcards from these documents.');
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

  function gradeAnswer(question, userAnswer) {
    const raw = (userAnswer == null ? '' : String(userAnswer)).trim();
    if (!raw) {
      return { isCorrect: false, score: 0, status: 'wrong', feedback: 'No answer provided.' };
    }

    if (question.type === 'mcq' || question.type === 'tf') {
      const ok = raw.toLowerCase() === String(question.correctAnswer).trim().toLowerCase();
      return {
        isCorrect: ok,
        score: ok ? 1 : 0,
        status: ok ? 'correct' : 'wrong',
        feedback: ok ? 'Correct!' : `Correct answer: ${question.correctAnswer}`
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
          return { isCorrect: true, score: 1, status: 'correct', feedback: 'Exact match!' };
        }
        const maxDist = target.length >= 9 ? 2 : target.length >= 5 ? 1 : 0;
        if (maxDist > 0 && levenshtein(ans, target) <= maxDist) {
          return { isCorrect: true, score: 1, status: 'correct', feedback: `Accepted (exact spelling: "${question.correctAnswer}").` };
        }
      }
      return {
        isCorrect: false,
        score: 0,
        status: 'wrong',
        feedback: `Expected: ${question.correctAnswer}`
      };
    }

    if (question.type === 'short') {
      const lower = raw.toLowerCase();
      const keywords = question.keyConcepts || [];
      if (!keywords.length) {
        const ok = raw.length >= 12;
        return {
          isCorrect: ok,
          score: ok ? 1 : 0,
          status: ok ? 'correct' : 'partial',
          feedback: 'Compare your response with the model answer below.'
        };
      }
      let matched = 0;
      for (const kw of keywords) {
        if (lower.includes(kw.toLowerCase())) matched++;
      }
      const ratio = matched / keywords.length;
      if (ratio >= 0.5) {
        return {
          isCorrect: true,
          score: 1,
          status: 'correct',
          feedback: `Covered ${matched}/${keywords.length} key concepts.`
        };
      }
      if (matched > 0 || raw.length >= 25) {
        return {
          isCorrect: false,
          score: 0.5,
          status: 'partial',
          feedback: `Partial credit: covered ${matched}/${keywords.length} key concepts (${keywords.join(', ')}).`
        };
      }
      return {
        isCorrect: false,
        score: 0,
        status: 'wrong',
        feedback: `Missing key concepts (${keywords.join(', ')}).`
      };
    }

    return { isCorrect: false, score: 0, status: 'wrong', feedback: '' };
  }

  StudyForge.LocalGenerator = {
    generateQuestions,
    generateFlashcards,
    gradeAnswer
  };
})(window);
