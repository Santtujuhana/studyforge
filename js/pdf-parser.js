(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});
  const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  function normalizeLigatures(text) {
    return (text || '')
      .replace(/\uFB01/g, 'fi')
      .replace(/\uFB02/g, 'fl')
      .replace(/\uFB00/g, 'ff')
      .replace(/\uFB03/g, 'ffi')
      .replace(/\uFB04/g, 'ffl')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u00A0/g, ' ');
  }

  function cleanPageText(raw) {
    let text = normalizeLigatures(raw);
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // Rejoin words hyphenated across line breaks
    text = text.replace(/(\p{L})-\n(\p{L})/gu, '$1$2');
    // Collapse multiple spaces on a line
    text = text.replace(/[ \t]+/g, ' ');
    // Trim each line and collapse 3+ newlines
    text = text
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return text;
  }

  function stripRepeatedHeadersFooters(pages) {
    if (pages.length < 3) return pages;
    const firstLineCounts = new Map();
    const lastLineCounts = new Map();

    const pageLines = pages.map((p) => {
      const lines = p.text.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length > 2) {
        const first = lines[0];
        const last = lines[lines.length - 1];
        if (first.length <= 80) firstLineCounts.set(first, (firstLineCounts.get(first) || 0) + 1);
        if (last.length <= 80) lastLineCounts.set(last, (lastLineCounts.get(last) || 0) + 1);
      }
      return lines;
    });

    const threshold = Math.ceil(pages.length * 0.55);
    return pages.map((p, idx) => {
      const lines = pageLines[idx];
      if (lines.length <= 2) return p;
      let start = 0;
      let end = lines.length;
      if ((firstLineCounts.get(lines[0]) || 0) >= threshold) start = 1;
      if ((lastLineCounts.get(lines[lines.length - 1]) || 0) >= threshold) end = lines.length - 1;
      return Object.assign({}, p, { text: lines.slice(start, end).join('\n').trim() });
    });
  }

  function extractHeadingsFromText(text, explicitHeadings) {
    const found = new Set(explicitHeadings || []);
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (found.size >= 8) break;
      if (line.length >= 4 && line.length <= 75 && !/[.!?]$/.test(line)) {
        if (/^#{1,4}\s+/.test(line)) {
          found.add(line.replace(/^#{1,4}\s+/, '').trim());
        } else if (/^(\d+(\.\d+)*\.?\s+|Chapter\s+\d+|Unit\s+\d+|Section\s+\d+)/i.test(line)) {
          found.add(line);
        } else if (line === line.toUpperCase() && /\p{L}{3,}/u.test(line)) {
          found.add(line);
        }
      }
    }
    return Array.from(found).slice(0, 8);
  }

  function reconstructPageFromPdfJsItems(items) {
    if (!items || !items.length) return { text: '', headings: [] };

    const heights = [];
    const tokens = [];
    for (const item of items) {
      const str = (item.str || '').replace(/\s+/g, ' ');
      if (!str.trim() && !item.hasEOL) continue;
      const tr = item.transform || [12, 0, 0, 12, 0, 0];
      const fontSize = Math.abs(tr[0]) || Math.abs(item.height) || 11;
      heights.push(fontSize);
      tokens.push({
        str: item.str || '',
        x: tr[4] || 0,
        y: tr[5] || 0,
        fontSize,
        hasEOL: !!item.hasEOL
      });
    }

    if (!tokens.length) return { text: '', headings: [] };

    heights.sort((a, b) => a - b);
    const medianFont = heights[Math.floor(heights.length / 2)] || 11;

    // Group into visual lines by Y proximity
    const lines = [];
    let currentLine = null;
    for (const tok of tokens) {
      const tolerance = Math.max(3, tok.fontSize * 0.45);
      if (!currentLine || Math.abs(currentLine.y - tok.y) > tolerance) {
        if (currentLine) lines.push(currentLine);
        currentLine = { y: tok.y, fontSize: tok.fontSize, parts: [tok] };
      } else {
        currentLine.parts.push(tok);
        currentLine.fontSize = Math.max(currentLine.fontSize, tok.fontSize);
      }
      if (tok.hasEOL) {
        lines.push(currentLine);
        currentLine = null;
      }
    }
    if (currentLine) lines.push(currentLine);

    const outLines = [];
    const headings = [];
    let prevY = null;

    for (const line of lines) {
      line.parts.sort((a, b) => a.x - b.x);
      let lineText = '';
      let prevEnd = null;
      for (const part of line.parts) {
        const s = part.str;
        if (!s) continue;
        if (prevEnd !== null && part.x - prevEnd > Math.max(2, part.fontSize * 0.22) && !lineText.endsWith(' ') && !s.startsWith(' ')) {
          lineText += ' ';
        }
        lineText += s;
        prevEnd = part.x + (s.length * part.fontSize * 0.48);
      }

      const cleaned = lineText.trim();
      if (!cleaned) continue;

      if (prevY !== null && Math.abs(prevY - line.y) > medianFont * 1.75) {
        outLines.push('');
      }
      outLines.push(cleaned);
      prevY = line.y;

      if (line.fontSize >= medianFont * 1.18 && cleaned.length >= 4 && cleaned.length <= 85 && !/[.!?]$/.test(cleaned)) {
        headings.push(cleaned);
      }
    }

    const finalText = cleanPageText(outLines.join('\n'));
    return {
      text: finalText,
      headings: extractHeadingsFromText(finalText, headings)
    };
  }

  async function parseWithPdfJs(arrayBuffer, onProgress) {
    const pdfjs = global.pdfjsLib;
    if (!pdfjs || typeof pdfjs.getDocument !== 'function') {
      throw new Error('PDF.js unavailable');
    }

    const canUseWorker = global.location && (global.location.protocol === 'http:' || global.location.protocol === 'https:');
    if (canUseWorker && pdfjs.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    }

    let pdfDoc;
    try {
      const task = pdfjs.getDocument({
        data: arrayBuffer.slice(0),
        disableWorker: !canUseWorker
      });
      pdfDoc = await task.promise;
    } catch (_workerErr) {
      const fallbackTask = pdfjs.getDocument({
        data: arrayBuffer.slice(0),
        disableWorker: true
      });
      pdfDoc = await fallbackTask.promise;
    }

    const pages = [];
    const total = pdfDoc.numPages || 0;
    for (let p = 1; p <= total; p++) {
      if (onProgress) onProgress(Math.round((p / Math.max(1, total)) * 90), `Extracting page ${p} of ${total}...`);
      const page = await pdfDoc.getPage(p);
      const content = await page.getTextContent();
      const parsed = reconstructPageFromPdfJsItems(content.items || []);
      pages.push({
        pageNum: p,
        text: parsed.text,
        headings: parsed.headings
      });
    }
    return pages;
  }

  // ---------- Pure-JS Fallback PDF Parser (Offline / No CDN) ----------
  function decodePdfLiteralString(raw) {
    let out = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === '\\' && i + 1 < raw.length) {
        const next = raw[++i];
        if (next === 'n') out += '\n';
        else if (next === 'r') out += '\r';
        else if (next === 't') out += '\t';
        else if (next === 'b') out += '\b';
        else if (next === 'f') out += '\f';
        else if (next === '(' || next === ')' || next === '\\') out += next;
        else if (/[0-7]/.test(next)) {
          let oct = next;
          if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
          if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
          out += String.fromCharCode(parseInt(oct, 8));
        } else if (next === '\n' || next === '\r') {
          if (next === '\r' && raw[i + 1] === '\n') i++;
        } else {
          out += next;
        }
      } else {
        out += ch;
      }
    }
    // Check UTF-16BE BOM
    if (out.length >= 2 && out.charCodeAt(0) === 0xFE && out.charCodeAt(1) === 0xFF) {
      let utf16 = '';
      for (let i = 2; i + 1 < out.length; i += 2) {
        utf16 += String.fromCharCode((out.charCodeAt(i) << 8) | out.charCodeAt(i + 1));
      }
      return utf16;
    }
    return out;
  }

  async function decompressFlateBytes(bytes) {
    if (typeof DecompressionStream !== 'function') return bytes;
    const formats = ['deflate', 'deflate-raw'];
    for (const fmt of formats) {
      try {
        const ds = new DecompressionStream(fmt);
        const writer = ds.writable.getWriter();
        writer.write(bytes);
        writer.close();
        const buf = await new Response(ds.readable).arrayBuffer();
        return new Uint8Array(buf);
      } catch (_err) {
        // Try next format
      }
    }
    return bytes;
  }

  function extractTextOperatorsFromStream(streamText) {
    const blocks = [];
    const btRegex = /BT\b([\s\S]*?)\bET/g;
    let btMatch;
    while ((btMatch = btRegex.exec(streamText)) !== null) {
      const block = btMatch[1];
      const parts = [];
      let i = 0;
      while (i < block.length) {
        const ch = block[i];
        if (ch === '(') {
          let depth = 1;
          let raw = '';
          i++;
          while (i < block.length && depth > 0) {
            const c = block[i];
            if (c === '\\') {
              raw += c + (block[i + 1] || '');
              i += 2;
              continue;
            }
            if (c === '(') depth++;
            else if (c === ')') {
              depth--;
              if (depth === 0) { i++; break; }
            }
            raw += c;
            i++;
          }
          parts.push(decodePdfLiteralString(raw));
        } else if (ch === 'T' && (block[i + 1] === 'd' || block[i + 1] === 'D' || block[i + 1] === '*')) {
          parts.push('\n');
          i += 2;
        } else {
          i++;
        }
      }
      const joined = parts.join(' ').replace(/ +/g, ' ').trim();
      if (joined) blocks.push(joined);
    }
    return blocks.join('\n');
  }

  async function parseWithPureJsFallback(arrayBuffer, onProgress) {
    if (onProgress) onProgress(30, 'Parsing PDF offline...');
    const bytes = new Uint8Array(arrayBuffer);
    const latin = new TextDecoder('latin1').decode(bytes);
    const extractedChunks = [];

    const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n/g;
    let match;
    while ((match = streamRegex.exec(latin)) !== null) {
      const dict = match[1];
      const startIdx = match.index + match[0].length;
      const endIdx = latin.indexOf('endstream', startIdx);
      if (endIdx < 0) continue;

      let slice = bytes.subarray(startIdx, endIdx);
      if (/\/FlateDecode\b/.test(dict)) {
        slice = await decompressFlateBytes(slice);
      }
      const decoded = new TextDecoder('latin1').decode(slice);
      if (decoded.includes('BT') && decoded.includes('ET')) {
        const txt = extractTextOperatorsFromStream(decoded);
        if (txt && txt.trim()) extractedChunks.push(cleanPageText(txt));
      }
    }

    if (!extractedChunks.length) {
      return [{ pageNum: 1, text: '', headings: [] }];
    }

    return extractedChunks.map((text, idx) => ({
      pageNum: idx + 1,
      text,
      headings: extractHeadingsFromText(text, [])
    }));
  }

  function parsePlainTextDocument(rawText) {
    const cleaned = cleanPageText(rawText);
    if (!cleaned) return [{ pageNum: 1, text: '', headings: [] }];

    // Split by markdown H1/H2 headings or roughly ~450 words per logical page
    const sections = cleaned.split(/\n(?=#{1,2}\s+)/);
    const pages = [];
    let buffer = '';
    let wordCounter = 0;

    const flush = () => {
      const t = buffer.trim();
      if (t) {
        pages.push({
          pageNum: pages.length + 1,
          text: t,
          headings: extractHeadingsFromText(t, [])
        });
      }
      buffer = '';
      wordCounter = 0;
    };

    for (const sec of sections) {
      const secWords = sec.split(/\s+/).filter(Boolean).length;
      if (wordCounter > 0 && wordCounter + secWords > 480) {
        flush();
      }
      if (secWords > 520) {
        const paragraphs = sec.split(/\n{2,}/);
        for (const para of paragraphs) {
          const pw = para.split(/\s+/).filter(Boolean).length;
          if (wordCounter > 0 && wordCounter + pw > 450) flush();
          buffer += (buffer ? '\n\n' : '') + para;
          wordCounter += pw;
        }
      } else {
        buffer += (buffer ? '\n\n' : '') + sec;
        wordCounter += secWords;
      }
    }
    flush();

    return pages.length ? pages : [{ pageNum: 1, text: cleaned, headings: [] }];
  }

  function deriveTopics(pages) {
    const headings = [];
    const seen = new Set();
    for (const p of pages) {
      for (const h of p.headings || []) {
        const clean = h.trim();
        if (clean && !seen.has(clean.toLowerCase())) {
          seen.add(clean.toLowerCase());
          headings.push(clean);
        }
      }
    }
    if (headings.length >= 3) return headings.slice(0, 8);

    // Fallback: extract frequent capitalized terms / key phrases
    const counts = new Map();
    for (const p of pages) {
      const matches = (p.text || '').match(/\b[\p{Lu}][\p{Ll}]{3,}(?:\s+[\p{Lu}][\p{Ll}]{3,})?\b/gu) || [];
      for (const m of matches) {
        if (/^(The|This|That|These|Those|When|Where|Which|However|Therefore|Because|During|After|Before)$/.test(m)) continue;
        counts.set(m, (counts.get(m) || 0) + 1);
      }
    }
    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map((e) => e[0]);

    for (const term of ranked) {
      if (!seen.has(term.toLowerCase())) {
        seen.add(term.toLowerCase());
        headings.push(term);
      }
      if (headings.length >= 8) break;
    }
    return headings;
  }

  async function parseFile(file, onProgress) {
    const name = file.name || 'Untitled';
    const ext = name.split('.').pop().toLowerCase();
    let pages;

    if (ext === 'pdf' || file.type === 'application/pdf') {
      if (onProgress) onProgress(10, 'Reading PDF file...');
      const buffer = await file.arrayBuffer();
      try {
        pages = await parseWithPdfJs(buffer, onProgress);
      } catch (_pdfjsErr) {
        pages = await parseWithPureJsFallback(buffer, onProgress);
      }
      pages = stripRepeatedHeadersFooters(pages);
    } else if (ext === 'txt' || ext === 'md' || (file.type && file.type.startsWith('text/'))) {
      if (onProgress) onProgress(40, 'Reading text notes...');
      const raw = await file.text();
      pages = parsePlainTextDocument(raw);
    } else {
      throw new Error(`Unsupported file format ".${ext}". Please upload .pdf, .txt, or .md files.`);
    }

    if (onProgress) onProgress(95, 'Indexing study topics...');

    const nonEmptyPages = pages.map((p, i) => ({
      pageNum: p.pageNum || i + 1,
      text: (p.text || '').trim(),
      headings: p.headings || []
    }));

    const fullText = nonEmptyPages.map((p) => p.text).join('\n').trim();
    const wordCount = fullText ? fullText.split(/\s+/).filter(Boolean).length : 0;
    const topics = deriveTopics(nonEmptyPages);
    const warning = fullText.length < 30 ? 'SCANNED_PDF' : null;

    if (onProgress) onProgress(100, 'Ready');

    return {
      name,
      fileType: ext,
      fileSize: file.size || 0,
      pageCount: nonEmptyPages.length,
      wordCount,
      pages: nonEmptyPages,
      topics,
      warning,
      uploadedAt: Date.now()
    };
  }

  function parsePageRangeFilter(rangeStr, totalPages) {
    if (!rangeStr || !rangeStr.trim()) return null;
    const set = new Set();
    const parts = rangeStr.split(',').map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      const dash = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (dash) {
        const start = Math.max(1, parseInt(dash[1], 10));
        const end = Math.min(totalPages || 9999, parseInt(dash[2], 10));
        for (let p = start; p <= end; p++) set.add(p);
      } else if (/^\d+$/.test(part)) {
        const p = parseInt(part, 10);
        if (p >= 1 && p <= (totalPages || 9999)) set.add(p);
      }
    }
    return set.size ? set : null;
  }

  StudyForge.PdfParser = {
    parseFile,
    parsePageRangeFilter,
    cleanPageText
  };
})(window);
