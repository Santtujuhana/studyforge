(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  function bytesToBase64Url(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(b64) {
    let norm = b64.replace(/-/g, '+').replace(/_/g, '/');
    while (norm.length % 4) norm += '=';
    const bin = atob(norm);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function compressBytes(bytes) {
    if (typeof CompressionStream !== 'function') return null;
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return new Uint8Array(buf);
    } catch (_err) {
      return null;
    }
  }

  async function decompressBytes(bytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('This browser does not support compressed quiz links.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  function compactExamPayload(exam, challenge) {
    const out = {
      v: 1,
      t: exam.title || 'Shared Quiz',
      m: exam.mode === 'exam' ? 'exam' : 'practice',
      l: (exam.config && exam.config.timeLimitMin) || 15,
      q: (exam.questions || []).map((q) => {
        const item = {
          y: q.type,
          d: q.difficulty || 'medium',
          g: q.language || 'en',
          p: q.prompt,
          a: q.correctAnswer,
          e: q.explanation || '',
          h: q.hint || '',
          s: q.sourceDocName || 'Shared Study Notes',
          n: q.sourcePage || 1
        };
        if (Array.isArray(q.options) && q.options.length) item.o = q.options;
        if (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length) item.aa = q.acceptedAnswers;
        if (Array.isArray(q.keyConcepts) && q.keyConcepts.length) item.k = q.keyConcepts;
        return item;
      })
    };
    const ch = challenge || exam.challenge;
    if (ch && typeof ch.scorePct === 'number') {
      out.c = {
        n: String(ch.name || 'Friend').slice(0, 32),
        s: Math.round(ch.scorePct),
        t: Math.max(1, Math.round(ch.durationSec || 1)),
        ok: Number(ch.correctCount) || 0,
        tot: Number(ch.totalCount) || (exam.questions ? exam.questions.length : 0)
      };
    }
    return out;
  }

  function inflatePayloadToExam(payload) {
    if (!payload || !Array.isArray(payload.q) || !payload.q.length) {
      throw new Error('Invalid or empty shared quiz.');
    }

    const questions = payload.q
      .filter((item) => item && item.p && item.a !== undefined)
      .map((item, idx) => ({
        id: `shq_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
        type: ['mcq', 'tf', 'fill', 'short'].includes(item.y) ? item.y : 'mcq',
        difficulty: ['easy', 'medium', 'hard'].includes(item.d) ? item.d : 'medium',
        language: item.g || 'en',
        prompt: String(item.p),
        options: Array.isArray(item.o) ? item.o.map(String) : undefined,
        correctAnswer: String(item.a),
        acceptedAnswers: Array.isArray(item.aa) ? item.aa.map(String) : undefined,
        keyConcepts: Array.isArray(item.k) ? item.k.map(String) : undefined,
        explanation: item.e ? String(item.e) : '',
        hint: item.h ? String(item.h) : '',
        sourceDocName: item.s ? String(item.s) : 'Shared Quiz',
        sourcePage: Number(item.n) || 1
      }));

    if (!questions.length) {
      throw new Error('Shared quiz did not contain valid questions.');
    }

    const docNames = Array.from(new Set(questions.map((q) => q.sourceDocName)));
    return {
      id: StudyForge.Storage ? StudyForge.Storage.uid('exm') : `exm_${Date.now()}`,
      title: String(payload.t || 'Shared Quiz'),
      mode: payload.m === 'exam' ? 'exam' : 'practice',
      engine: 'shared',
      isShared: true,
      challenge: payload.c ? {
        name: String(payload.c.n || 'Friend'),
        scorePct: Number(payload.c.s) || 0,
        durationSec: Number(payload.c.t) || 0,
        correctCount: Number(payload.c.ok) || 0,
        totalCount: Number(payload.c.tot) || questions.length
      } : null,
      sourceDocIds: [],
      sourceDocNames: docNames,
      config: {
        count: questions.length,
        difficulty: 'mixed',
        types: Array.from(new Set(questions.map((q) => q.type))),
        timeLimitMin: Number(payload.l) || 15
      },
      questions,
      createdAt: Date.now(),
      status: 'in_progress',
      savedState: null
    };
  }

  async function encodeExamToHash(exam, challenge) {
    const payload = compactExamPayload(exam, challenge);
    const json = JSON.stringify(payload);
    const rawBytes = new TextEncoder().encode(json);
    const compressed = await compressBytes(rawBytes);

    const token = compressed && compressed.length < rawBytes.length
      ? `z:${bytesToBase64Url(compressed)}`
      : `u:${bytesToBase64Url(rawBytes)}`;

    const hash = `#quiz=${token}`;
    const baseUrl = (global.location ? `${global.location.origin}${global.location.pathname}` : '');
    const url = `${baseUrl}${hash}`;

    return {
      hash,
      url,
      tooLong: url.length > 8000
    };
  }

  async function decodeHashToExam(hashString) {
    const raw = (hashString || '').replace(/^#/, '');
    if (!raw.startsWith('quiz=')) return null;
    const token = raw.slice(5);
    let jsonBytes;

    if (token.startsWith('z:')) {
      const compressed = base64UrlToBytes(token.slice(2));
      jsonBytes = await decompressBytes(compressed);
    } else if (token.startsWith('u:')) {
      jsonBytes = base64UrlToBytes(token.slice(2));
    } else {
      throw new Error('Unsupported shared quiz link format.');
    }

    const jsonStr = new TextDecoder().decode(jsonBytes);
    const payload = JSON.parse(jsonStr);
    return inflatePayloadToExam(payload);
  }

  function exportExamFile(exam, challenge) {
    const payload = Object.assign({ studyforgeQuiz: true }, compactExamPayload(exam, challenge));
    const slug = (exam.title || 'studyforge-quiz')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'studyforge-quiz';
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.studyforge.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function parseQuizFileText(jsonText) {
    const data = JSON.parse(jsonText);
    if (data && Array.isArray(data.q)) {
      return inflatePayloadToExam(data);
    }
    if (data && Array.isArray(data.questions)) {
      return inflatePayloadToExam(compactExamPayload(data));
    }
    throw new Error('Not a valid .studyforge.json quiz file.');
  }

  StudyForge.Share = {
    encodeExamToHash,
    decodeHashToExam,
    exportExamFile,
    parseQuizFileText
  };
})(window);
