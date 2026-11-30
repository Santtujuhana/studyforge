(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  const PACKS = [
    {
      id: 'pack_fi_tr',
      title: 'Finnish–Turkish Everyday Words (FI ↔ TR)',
      keywords: ['turkish', 'turkki', 'türkçe', 'turk', 'fi-tr', 'finnish turkish', 'suomi turkki', 'fince türkçe'],
      requiresBothOrExact: ['turkish', 'turkki', 'türkçe', 'turk', 'fi-tr', 'fince'],
      pairs: [
        { front: 'Kiitos', back: 'Teşekkürler (Thank you)', example: 'Kiitos avusta! — Yardımın için teşekkürler!' },
        { front: 'Hei / Moi', back: 'Merhaba (Hello)', example: 'Moi, mitä kuuluu? — Merhaba, nasılsın?' },
        { front: 'Huomenta', back: 'Günaydın (Good morning)', example: 'Hyvää huomenta! — Günaydın!' },
        { front: 'Anteeksi', back: 'Affedersiniz / Özür dilerim (Sorry / Excuse me)', example: 'Anteeksi, missä luokka on? — Affedersiniz, sınıf nerede?' },
        { front: 'Kyllä', back: 'Evet (Yes)', example: 'Kyllä, se käy. — Evet, olur.' },
        { front: 'Ei', back: 'Hayır (No)', example: 'Ei kiitos. — Hayır, teşekkürler.' },
        { front: 'Vesi', back: 'Su (Water)', example: 'Saanko lasin vettä? — Bir bardak su alabilir miyim?' },
        { front: 'Kahvi', back: 'Kahve (Coffee)', example: 'Juodaanko kahvia? — Kahve içelim mi?' },
        { front: 'Opiskelija', back: 'Öğrenci (Student)', example: 'Olen yliopisto-opiskelija. — Üniversite öğrencisiyim.' },
        { front: 'Tentti', back: 'Sınav (Exam)', example: 'Tentti on ensi viikolla. — Sınav haftaya.' },
        { front: 'Kirja', back: 'Kitap (Book)', example: 'Tämä kirja on hyvä. — Bu kitap iyi.' },
        { front: 'Perhe', back: 'Aile (Family)', example: 'Perheeni asuu Suomessa. — Ailem Finlandiya’da yaşıyor.' },
        { front: 'Ystävä', back: 'Arkadaş (Friend)', example: 'Hän on hyvä ystävä. — O iyi bir arkadaş.' },
        { front: 'Työ', back: 'İş (Work)', example: 'Menen töihin. — İşe gidiyorum.' },
        { front: 'Koti', back: 'Ev (Home)', example: 'Olen kotona. — Evdeyim.' },
        { front: 'Aika', back: 'Zaman (Time)', example: 'Onko sinulla aikaa? — Zamanın var mı?' },
        { front: 'Hyvä', back: 'İyi / Güzel (Good)', example: 'Tämä on hyvä idea. — Bu iyi bir fikir.' },
        { front: 'Uusi', back: 'Yeni (New)', example: 'Opin uusia sanoja. — Yeni kelimeler öğreniyorum.' }
      ]
    },
    {
      id: 'pack_finnish_words',
      title: 'Everyday Finnish Vocabulary (FI ↔ EN)',
      keywords: ['finnish', 'suomi', 'suomea', 'suomen', 'words', 'sanat', 'sanasto', 'vocab', 'vocabulary', 'fince', 'finska', 'language', 'kieli'],
      pairs: [
        { front: 'Kiitos', back: 'Thank you', example: 'Kiitos avusta! — Thank you for the help!' },
        { front: 'Anteeksi', back: 'Sorry / Excuse me', example: 'Anteeksi, että olen myöhässä.' },
        { front: 'Huomenta', back: 'Good morning', example: 'Hyvää huomenta kaikille!' },
        { front: 'Opiskella', back: 'To study', example: 'Opiskelen konetekniikkaa LUTissa.' },
        { front: 'Tentti', back: 'Exam / Test', example: 'Harjoittelen huomiseen tenttiin.' },
        { front: 'Luento', back: 'Lecture', example: 'Luento alkaa kello kymmenen.' },
        { front: 'Kirjasto', back: 'Library', example: 'Nähdään kirjastossa!' },
        { front: 'Yliopisto', back: 'University', example: 'Yliopisto on Lappeenrannassa.' },
        { front: 'Kokous', back: 'Meeting', example: 'Meillä on tiimikokous iltapäivällä.' },
        { front: 'Aikataulu', back: 'Schedule / Timetable', example: 'Tarkistetaan projektin aikataulu.' },
        { front: 'Tavoite', back: 'Goal / Target', example: 'Tavoitteena on läpäistä kurssi.' },
        { front: 'Lämpötila', back: 'Temperature', example: 'Lämpötila nousee prosessin aikana.' },
        { front: 'Kysymys', back: 'Question', example: 'Minulla on yksi kysymys.' },
        { front: 'Vastaus', back: 'Answer', example: 'Oikea vastaus löytyy kalvoilta.' },
        { front: 'Harjoitella', back: 'To practice', example: 'Kannattaa harjoitella joka päivä.' },
        { front: 'Ymmärtää', back: 'To understand', example: 'Ymmärrän tämän kaavan nyt.' },
        { front: 'Huomenna', back: 'Tomorrow', example: 'Palautus on huomenna.' },
        { front: 'Tänään', back: 'Today', example: 'Tänään on hyvä opiskelupäivä.' },
        { front: 'Kahvi', back: 'Coffee', example: 'Otetaan kuppi kahvia.' },
        { front: 'Työpaikka', back: 'Workplace / Job', example: 'Teen töitä opintojen ohessa.' },
        { front: 'Kone', back: 'Machine', example: 'Tämä kone käyttää laseria.' },
        { front: 'Aina', back: 'Always', example: 'Tarkista yksiköt aina ensin.' },
        { front: 'Joskus', back: 'Sometimes', example: 'Joskus etäopiskelu on parasta.' },
        { front: 'Hyvä', back: 'Good', example: 'Tämä on erittäin hyvä tulos.' }
      ]
    },
    {
      id: 'pack_physics_formulas',
      title: 'Physics & Engineering Core Formulas',
      keywords: ['physics', 'fysiikka', 'formula', 'formulas', 'kaava', 'kaavat', 'engineering', 'mechanics', 'fizik', 'fysik', 'unit', 'units', 'formel'],
      pairs: [
        { front: 'Force (F)', back: 'm * a (mass × acceleration, unit: N)', formula: 'F = m * a' },
        { front: 'Voltage (V)', back: 'I * R (current × resistance, Ohm’s law, unit: V)', formula: 'V = I * R' },
        { front: 'Electrical Power (P)', back: 'V * I (voltage × current, unit: W)', formula: 'P = V * I' },
        { front: 'Energy (E)', back: 'P * t (power × time, unit: J)', formula: 'E = P * t' },
        { front: 'Average Speed (v)', back: 'd / t (distance ÷ time, unit: m/s)', formula: 'v = d / t' },
        { front: 'Density (rho)', back: 'm / V (mass ÷ volume, unit: kg/m³)', formula: 'rho = m / V' },
        { front: 'Mechanical Stress (sigma)', back: 'F / A (force ÷ cross-sectional area, unit: Pa)', formula: 'sigma = F / A' },
        { front: 'Thermal Heat (Q)', back: 'm * c * dT (mass × specific heat × temperature change)', formula: 'Q = m * c * dT' },
        { front: 'Volumetric Energy Density (VED)', back: 'P / (v * h * t) (laser energy per volume, J/mm³)', formula: 'VED = P / (v * h * t)' },
        { front: 'Mechanical Work (W)', back: 'F * d (force × displacement, unit: J)', formula: 'W = F * d' },
        { front: 'Mechanical Power (P)', back: 'W / t (work ÷ time, unit: W)', formula: 'P = W / t' },
        { front: 'Frequency (f)', back: '1 / T (reciprocal of period, unit: Hz)', formula: 'f = 1 / T' }
      ]
    },
    {
      id: 'pack_startup_basics',
      title: 'Startup & Entrepreneurship Essentials',
      keywords: ['startup', 'entrepreneur', 'entrepreneurship', 'business', 'yrittäjyys', 'yritys', 'lean', 'mvp', 'marketing', 'girişim', 'företag'],
      pairs: [
        { front: 'MVP (Minimum Viable Product)', back: 'Smallest product version that lets you test real user demand and learn quickly' },
        { front: 'Product-Market Fit', back: 'Stage where a product strongly satisfies a real market need with organic retention' },
        { front: 'CAC (Customer Acquisition Cost)', back: 'Total sales & marketing spend divided by new customers acquired' },
        { front: 'LTV (Customer Lifetime Value)', back: 'Total net profit expected from one customer across their entire relationship' },
        { front: 'Burn Rate', back: 'How much cash a startup spends net per month before becoming profitable' },
        { front: 'Runway', back: 'How many months a startup can keep operating before running out of cash' },
        { front: 'Value Proposition', back: 'Clear promise explaining what problem you solve and why users should choose you' },
        { front: 'Pivot', back: 'Structured strategic change in product, target market, or business model after learning' },
        { front: 'Churn Rate', back: 'Percentage of customers or subscribers who stop using a product over a given period' },
        { front: 'Gross Margin', back: 'Revenue minus direct cost of goods sold, expressed as a percentage of revenue' },
        { front: 'Freemium', back: 'Model offering core features free while charging for advanced pro tiers' },
        { front: 'TAM / SAM / SOM', back: 'Total Addressable, Serviceable Available, and Serviceable Obtainable Market sizes' },
        { front: 'Break-Even Point', back: 'Sales volume where total revenue equals total fixed and variable costs' },
        { front: 'Traction', back: 'Measurable evidence of real user growth, engagement, or revenue momentum' },
        { front: 'Unit Economics', back: 'Direct revenue vs. cost associated with serving a single customer or transaction' }
      ]
    }
  ];

  const STARTER_CHIPS = [
    {
      id: 'pack_finnish_words',
      labels: { en: '🇫🇮 Finnish Words', fi: '🇫🇮 Suomea', tr: '🇫🇮 Fince Kelimeler', sv: '🇫🇮 Finska ord' },
      prompts: {
        en: 'Flashcards about everyday Finnish words',
        fi: 'Arkielämän suomen sanoja',
        tr: 'Günlük Fince kelimeler',
        sv: 'Vardagliga finska ord'
      }
    },
    {
      id: 'pack_fi_tr',
      labels: { en: '🇫🇮🇹🇷 FI–TR Words', fi: '🇫🇮🇹🇷 Suomi–Turkki', tr: '🇫🇮🇹🇷 Fince–Türkçe', sv: '🇫🇮🇹🇷 Finska–Turkiska' },
      prompts: {
        en: 'Finnish Turkish everyday words',
        fi: 'Suomi turkki perussanat',
        tr: 'Fince Türkçe günlük kelimeler',
        sv: 'Finska turkiska ord'
      }
    },
    {
      id: 'pack_physics_formulas',
      labels: { en: '⚡ Physics Formulas', fi: '⚡ Fysiikan kaavat', tr: '⚡ Fizik Formülleri', sv: '⚡ Fysikformler' },
      prompts: {
        en: 'Physics and engineering formulas',
        fi: 'Fysiikan ja tekniikan kaavat',
        tr: 'Fizik ve mühendislik formülleri',
        sv: 'Fysik och teknikformler'
      }
    },
    {
      id: 'pack_startup_basics',
      labels: { en: '🚀 Startup Basics', fi: '🚀 Yrittäjyys', tr: '🚀 Girişimcilik', sv: '🚀 Startupgrunder' },
      prompts: {
        en: 'Startup and entrepreneurship basics',
        fi: 'Yrittäjyyden ja startupin peruskäsitteet',
        tr: 'Girişimcilik ve startup temelleri',
        sv: 'Startup och entreprenörskap'
      }
    }
  ];

  function getStarterChips() {
    return STARTER_CHIPS;
  }

  function matchBuiltInPack(promptText) {
    const q = String(promptText || '').toLowerCase().trim();
    if (!q) return null;

    let bestPack = null;
    let bestScore = 0;

    for (const pack of PACKS) {
      let score = 0;
      for (const kw of pack.keywords) {
        if (q.includes(kw)) score += kw.length >= 6 ? 2 : 1;
      }
      if (pack.requiresBothOrExact) {
        const hitSpecific = pack.requiresBothOrExact.some((kw) => q.includes(kw));
        if (!hitSpecific) score = 0;
        else score += 3;
      }
      if (score > bestScore) {
        bestScore = score;
        bestPack = pack;
      }
    }

    return bestScore > 0 ? bestPack : null;
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function buildPackDocument(pack) {
    const lines = [`# ${pack.title}`];
    for (const p of pack.pairs) {
      if (p.formula) {
        lines.push(`${p.front}: ${p.back}`);
        lines.push(p.formula);
      } else {
        lines.push(`${p.front} means ${p.back}.`);
      }
    }
    const text = lines.join('\n');
    return {
      id: pack.id,
      name: pack.title,
      subject: pack.title,
      pageCount: 1,
      wordCount: text.split(/\s+/).filter(Boolean).length,
      pages: [
        {
          pageNum: 1,
          text,
          headings: [pack.title],
          tables: []
        }
      ],
      topics: [pack.title]
    };
  }

  function buildPackFlashcards(pack, count) {
    const target = Math.max(4, Math.min(pack.pairs.length, count || pack.pairs.length));
    return shuffle(pack.pairs).slice(0, target).map((p, idx) => ({
      id: `${pack.id}_fc_${idx + 1}`,
      front: p.front,
      back: p.example ? `${p.back}\n(${p.example})` : p.back,
      sourceDocName: pack.title,
      sourcePage: 1,
      mastered: false
    }));
  }

  function buildPackQuestions(pack, count, types, difficulty, uiLang) {
    const target = Math.max(3, Math.min(pack.pairs.length, count || 10));
    const allowed = Array.isArray(types) && types.length ? types.filter((t) => t !== 'short') : ['mcq', 'tf', 'fill'];
    if (!allowed.length) allowed.push('mcq');
    const isFi = uiLang === 'fi';
    const isTr = uiLang === 'tr';
    const isSv = uiLang === 'sv';

    const items = shuffle(pack.pairs).slice(0, target);
    const questions = [];

    items.forEach((item, idx) => {
      const qType = allowed[idx % allowed.length];
      const others = shuffle(pack.pairs.filter((o) => o.front !== item.front)).slice(0, 3);
      const id = `tpq_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`;

      if (qType === 'tf') {
        const isTrue = idx % 2 === 0;
        const shownBack = isTrue ? item.back : (others[0] ? others[0].back : item.back);
        const tfTrue = isFi ? 'Totta' : 'True';
        const tfFalse = isFi ? 'Tarua' : 'False';
        questions.push({
          id,
          type: 'tf',
          difficulty: difficulty || 'medium',
          language: uiLang || 'en',
          prompt: isFi
            ? `Totta vai tarua: "${item.front}" = "${shownBack}"`
            : isTr
              ? `Doğru mu Yanlış mı: "${item.front}" = "${shownBack}"`
              : isSv
                ? `Sant eller falskt: "${item.front}" = "${shownBack}"`
                : `True or False: "${item.front}" matches "${shownBack}"`,
          options: [tfTrue, tfFalse],
          correctAnswer: isTrue ? tfTrue : tfFalse,
          hint: item.example || '',
          explanation: `${item.front} = ${item.back}`,
          sourceDocName: pack.title,
          sourcePage: 1
        });
      } else if (qType === 'fill') {
        questions.push({
          id,
          type: 'fill',
          difficulty: difficulty || 'medium',
          language: uiLang || 'en',
          prompt: isFi
            ? `Kirjoita oikea käsite / sana merkitykselle: "${item.back}" → ________`
            : isTr
              ? `Bu anlamın karşılığı olan kelime/terimi yaz: "${item.back}" → ________`
              : isSv
                ? `Skriv rätt ord/begrepp för: "${item.back}" → ________`
                : `Type the word or term for "${item.back}": ________`,
          correctAnswer: item.front,
          acceptedAnswers: [item.front, item.front.split('(')[0].trim()],
          hint: `Starts with "${item.front[0]}"`,
          explanation: `${item.front} = ${item.back}`,
          sourceDocName: pack.title,
          sourcePage: 1
        });
      } else {
        const opts = shuffle([item.back, ...others.map((o) => o.back)]);
        questions.push({
          id,
          type: 'mcq',
          difficulty: difficulty || 'medium',
          language: uiLang || 'en',
          prompt: isFi
            ? `Mitä "${item.front}" tarkoittaa?`
            : isTr
              ? `"${item.front}" ne anlama gelir?`
              : isSv
                ? `Vad betyder "${item.front}"?`
                : `What does "${item.front}" mean?`,
          options: opts,
          correctAnswer: item.back,
          hint: item.example || '',
          explanation: item.example ? `${item.front} = ${item.back} (${item.example})` : `${item.front} = ${item.back}`,
          sourceDocName: pack.title,
          sourcePage: 1
        });
      }
    });

    return questions;
  }

  function filterDocsByTopic(docs, topicText) {
    const raw = String(topicText || '').trim().toLowerCase();
    const tokens = raw.split(/[^a-zäöåüşığç0-9]+/i).filter((w) => w.length >= 3);
    if (!tokens.length || !docs || !docs.length) {
      return { docs: docs || [], matched: false };
    }

    const filteredDocs = [];
    let matchedPages = 0;

    for (const doc of docs) {
      const scoredPages = (doc.pages || []).map((p) => {
        const txtLower = (p.text || '').toLowerCase();
        let hits = 0;
        for (const tok of tokens) {
          if (txtLower.includes(tok)) hits++;
        }
        return { page: p, hits };
      }).filter((item) => item.hits > 0)
        .sort((a, b) => b.hits - a.hits);

      if (scoredPages.length) {
        matchedPages += scoredPages.length;
        filteredDocs.push(Object.assign({}, doc, {
          pages: scoredPages.map((s) => s.page)
        }));
      }
    }

    if (!matchedPages) {
      return { docs, matched: false };
    }
    return { docs: filteredDocs, matched: true };
  }

  StudyForge.TopicPacks = {
    getStarterChips,
    matchBuiltInPack,
    buildPackDocument,
    buildPackFlashcards,
    buildPackQuestions,
    filterDocsByTopic
  };
})(window);
