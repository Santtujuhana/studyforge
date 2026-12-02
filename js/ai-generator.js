(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  function buildContextExcerpt(docs, pageFilters, maxChars) {
    const limit = maxChars || 26000;
    const chunks = [];
    for (const doc of docs) {
      const allowed = pageFilters && pageFilters[doc.id] ? pageFilters[doc.id] : null;
      for (const page of doc.pages || []) {
        if (allowed && !allowed.has(page.pageNum)) continue;
        const text = (page.text || '').trim();
        if (!text) continue;
        chunks.push({
          header: `[Document: ${doc.name} | Page ${page.pageNum}]`,
          body: text
        });
      }
    }

    if (!chunks.length) {
      throw new Error('No readable text found in the selected pages.');
    }

    // Evenly sample chunks if total length exceeds limit
    const totalLen = chunks.reduce((acc, c) => acc + c.header.length + c.body.length + 4, 0);
    if (totalLen <= limit) {
      return chunks.map((c) => `${c.header}\n${c.body}`).join('\n\n');
    }

    const perChunkBudget = Math.max(400, Math.floor(limit / chunks.length) - 60);
    return chunks
      .map((c) => `${c.header}\n${c.body.slice(0, perChunkBudget)}`)
      .join('\n\n')
      .slice(0, limit);
  }

  function extractJsonFromResponse(text) {
    const trimmed = (text || '').trim();
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : trimmed;
    const firstBracket = candidate.search(/[\[{]/);
    if (firstBracket < 0) {
      throw new Error('AI response did not contain valid JSON.');
    }
    const lastBracket = Math.max(candidate.lastIndexOf(']'), candidate.lastIndexOf('}'));
    const jsonSlice = candidate.slice(firstBracket, lastBracket + 1);
    return JSON.parse(jsonSlice);
  }

  async function callLlm(promptText, settings) {
    const provider = settings.aiProvider;
    const apiKey = (settings.apiKey || '').trim();
    const model = (settings.aiModel || '').trim();

    if (provider === 'none') {
      throw new Error('AI Provider is set to Off. Configure Gemini, OpenAI, or Custom in Settings.');
    }
    if ((provider === 'gemini' || provider === 'openai') && !apiKey) {
      throw new Error('Please add your API key in AI & Settings first.');
    }

    if (provider === 'gemini') {
      const m = model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: 'application/json'
          }
        })
      });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Gemini API error (${res.status}): ${errBody.slice(0, 220)}`);
      }
      const data = await res.json();
      const text = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
        ? data.candidates[0].content.parts.map((p) => p.text || '').join('')
        : '';
      if (!text) throw new Error('Gemini returned an empty response.');
      return text;
    }

    // OpenAI or Custom OpenAI-Compatible
    const base = provider === 'openai'
      ? 'https://api.openai.com/v1'
      : ((settings.customBaseUrl || 'http://localhost:11434/v1').replace(/\/+$/, ''));
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || (provider === 'openai' ? 'gpt-4o-mini' : 'llama3.1'),
        temperature: 0.4,
        messages: [
          { role: 'system', content: 'You are an expert teacher who returns strictly valid JSON with no extra prose.' },
          { role: 'user', content: promptText }
        ]
      })
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`AI API error (${res.status}): ${errBody.slice(0, 220)}`);
    }
    const data = await res.json();
    const text = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : '';
    if (!text) throw new Error('AI provider returned an empty response.');
    return text;
  }

  async function generateQuestions(docs, options, settings) {
    const opts = options || {};
    const count = Math.max(1, Math.min(35, opts.count || 10));
    const types = (opts.types && opts.types.length) ? opts.types : ['mcq', 'tf', 'fill'];
    const difficulty = opts.difficulty || 'medium';
    const topicPrompt = (opts.topicPrompt || '').trim();
    const hasDocs = Array.isArray(docs) && docs.length > 0;
    const langRule = settings.outputLanguage && settings.outputLanguage !== 'auto'
      ? `Write all questions, options, hints, and explanations in ${settings.outputLanguage}.`
      : 'Write all questions, options, hints, and explanations in the same language as the study material or request.';

    const context = hasDocs ? buildContextExcerpt(docs, opts.pageFilters, 26000) : '';
    const topicClause = topicPrompt
      ? (hasDocs
        ? `\nFocus specifically on this requested topic/instructions: "${topicPrompt}".`
        : `\nRequested topic / instructions: "${topicPrompt}". Create accurate, well-structured study questions teaching this topic directly.`)
      : '';

    const prompt = `Create ${count} high-quality exam study questions ${hasDocs ? 'strictly from the study material below' : 'about the requested topic below'}.
Allowed question types: ${types.join(', ')}.
Difficulty: ${difficulty}.
${langRule}${topicClause}

Return ONLY a JSON array of objects using this exact schema:
[
  {
    "type": "mcq" | "tf" | "fill" | "short",
    "difficulty": "easy" | "medium" | "hard",
    "prompt": "Clear question text",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": "Exact matching string for mcq, 'True' or 'False' for tf, exact word/phrase for fill, or model answer for short",
    "acceptedAnswers": ["optional synonyms for fill"],
    "keyConcepts": ["3-5 core keywords for short answer grading"],
    "hint": "Helpful conceptual clue, context nudge, or memory hook that helps the student reason toward the answer without giving it away",
    "explanation": "Why this answer is correct",
    "sourceDocName": "${hasDocs ? 'Exact Document name from [Document: ...]' : (topicPrompt.slice(0, 40) || 'Custom Topic')}",
    "sourcePage": 1
  }
]

Rules:
- For "mcq", include exactly 4 distinct plausible options and set "correctAnswer" equal to one of them.
- For "tf", set "options" to ["True", "False"] and "correctAnswer" to "True" or "False".
- For "fill", include "________" in the prompt where the key term goes.
- For "hint", write a real conceptual or contextual clue. NEVER write lazy hints like "Starts with X" or "N letters/characters", and NEVER include the exact correct answer inside the hint.${hasDocs ? '\n- Cite accurate "sourceDocName" and integer "sourcePage" from the [Document: Name | Page X] markers.' : ''}
${hasDocs ? `\nStudy Material:\n${context}` : ''}`;

    const raw = await callLlm(prompt, settings);
    const parsed = extractJsonFromResponse(raw);
    const items = Array.isArray(parsed) ? parsed : (parsed.questions || []);
    const fallbackDoc = hasDocs ? docs[0].name : (topicPrompt.slice(0, 48) || 'Custom Topic');

    const normalized = items
      .filter((q) => q && q.prompt && q.correctAnswer)
      .map((q, idx) => {
        const type = ['mcq', 'tf', 'fill', 'short'].includes(q.type) ? q.type : 'mcq';
        return {
          id: `aiq_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
          type,
          difficulty: ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium',
          prompt: String(q.prompt).trim(),
          options: type === 'tf' ? ['True', 'False'] : (Array.isArray(q.options) ? q.options.map(String) : undefined),
          correctAnswer: String(q.correctAnswer).trim(),
          acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.map(String) : undefined,
          keyConcepts: Array.isArray(q.keyConcepts) ? q.keyConcepts.map(String) : undefined,
          hint: q.hint ? String(q.hint) : '',
          explanation: q.explanation ? String(q.explanation) : '',
          sourceDocName: q.sourceDocName ? String(q.sourceDocName) : fallbackDoc,
          sourcePage: Number(q.sourcePage) || 1
        };
      });

    if (!normalized.length) {
      throw new Error('AI did not return usable questions.');
    }
    return normalized;
  }

  async function generateFlashcards(docs, options, settings) {
    const opts = options || {};
    const count = Math.max(3, Math.min(35, opts.count || 12));
    const topicPrompt = (opts.topicPrompt || '').trim();
    const hasDocs = Array.isArray(docs) && docs.length > 0;
    const context = hasDocs ? buildContextExcerpt(docs, opts.pageFilters, 24000) : '';
    const langRule = settings.outputLanguage && settings.outputLanguage !== 'auto'
      ? `Write cards in ${settings.outputLanguage}.`
      : 'Use the same language as the study material or request.';
    const topicClause = topicPrompt
      ? (hasDocs
        ? `\nFocus specifically on this requested topic/instructions: "${topicPrompt}".`
        : `\nRequested topic / instructions: "${topicPrompt}". Generate useful, accurate flashcards teaching this topic directly.`)
      : '';

    const prompt = `Create ${count} active-recall study flashcards ${hasDocs ? 'from the material below' : 'for the requested topic'}.
${langRule}${topicClause}
Return ONLY a JSON array:
[
  { "front": "Question, word, or key term", "back": "Concise, accurate translation, answer, or definition", "sourceDocName": "${hasDocs ? 'Document name' : (topicPrompt.slice(0, 40) || 'Custom Topic')}", "sourcePage": 1 }
]
${hasDocs ? `\nStudy Material:\n${context}` : ''}`;

    const raw = await callLlm(prompt, settings);
    const parsed = extractJsonFromResponse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed.flashcards || []);
    const fallbackDoc = hasDocs ? docs[0].name : (topicPrompt.slice(0, 48) || 'Custom Topic');
    const cards = arr
      .filter((c) => c && c.front && c.back)
      .map((c, idx) => ({
        id: `aifc_${idx + 1}`,
        front: String(c.front).trim(),
        back: String(c.back).trim(),
        sourceDocName: c.sourceDocName ? String(c.sourceDocName) : fallbackDoc,
        sourcePage: Number(c.sourcePage) || 1,
        mastered: false
      }));

    if (!cards.length) throw new Error('AI did not return valid flashcards.');
    return cards;
  }

  async function gradeShortAnswer(question, userAnswer, settings) {
    const prompt = `Grade this student's short answer fairly.
Question: ${question.prompt}
Model Answer: ${question.correctAnswer}
Student Answer: ${userAnswer}

Return ONLY JSON:
{ "isCorrect": true/false, "scorePct": 0-100, "feedback": "1-2 helpful sentences explaining what was good or missing" }`;

    const raw = await callLlm(prompt, settings);
    const parsed = extractJsonFromResponse(raw);
    const scorePct = Math.max(0, Math.min(100, Number(parsed.scorePct) || 0));
    return {
      isCorrect: Boolean(parsed.isCorrect) || scorePct >= 65,
      score: scorePct / 100,
      status: scorePct >= 65 ? 'correct' : scorePct >= 35 ? 'partial' : 'wrong',
      feedback: String(parsed.feedback || '')
    };
  }

  async function testConnection(settings) {
    const raw = await callLlm('Reply with JSON: {"ok": true, "message": "Connected"}', settings);
    const parsed = extractJsonFromResponse(raw);
    return parsed && parsed.ok !== false;
  }

  StudyForge.AiGenerator = {
    generateQuestions,
    generateFlashcards,
    gradeShortAnswer,
    testConnection
  };
})(window);
