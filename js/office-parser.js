(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});
  const textDecoder = new TextDecoder('utf-8');

  /**
   * Minimal zero-dependency ZIP reader for .pptx and .docx archives.
   * Reads Central Directory entries so sizes stay accurate even with data descriptors.
   */
  function parseCentralDirectory(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocdOffset = -1;
    const minOff = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOff; i--) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x05 &&
        bytes[i + 3] === 0x06
      ) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) {
      throw new Error('Not a valid Office ZIP document.');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const entries = new Map();
    let ptr = cdOffset;

    for (let i = 0; i < totalEntries && ptr + 46 <= bytes.length; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compressionMethod = view.getUint16(ptr + 10, true);
      const compressedSize = view.getUint32(ptr + 20, true);
      const uncompressedSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);
      const fileName = textDecoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen)).replace(/\\/g, '/');

      entries.set(fileName, {
        fileName,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset
      });
      ptr += 46 + nameLen + extraLen + commentLen;
    }

    return { bytes, view, entries };
  }

  async function extractEntryBytes(archive, entry) {
    const { bytes, view } = archive;
    const off = entry.localHeaderOffset;
    if (off + 30 > bytes.length || view.getUint32(off, true) !== 0x04034b50) {
      throw new Error(`Corrupt ZIP header for ${entry.fileName}`);
    }
    const localNameLen = view.getUint16(off + 26, true);
    const localExtraLen = view.getUint16(off + 28, true);
    const dataStart = off + 30 + localNameLen + localExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + entry.compressedSize);

    if (entry.compressionMethod === 0) {
      return slice;
    }
    if (entry.compressionMethod === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('This browser lacks DecompressionStream support for .pptx/.docx files.');
      }
      const stream = new Blob([slice]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error(`Unsupported ZIP compression method (${entry.compressionMethod}).`);
  }

  async function readZipEntryText(archive, name) {
    const entry = archive.entries.get(name);
    if (!entry) return null;
    const raw = await extractEntryBytes(archive, entry);
    return textDecoder.decode(raw);
  }

  function formatTableRows(rows) {
    const cleanRows = rows.filter((r) => r.some((cell) => cell.trim().length > 0));
    if (cleanRows.length < 2) {
      return cleanRows.map((r) => r.join(' — '));
    }
    const colCount = Math.max(...cleanRows.map((r) => r.length));
    const padRow = (r) => {
      const cells = r.slice();
      while (cells.length < colCount) cells.push('');
      return '| ' + cells.map((c) => c.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()).join(' | ') + ' |';
    };
    const out = [padRow(cleanRows[0]), '| ' + new Array(colCount).fill('---').join(' | ') + ' |'];
    for (let i = 1; i < cleanRows.length; i++) {
      out.push(padRow(cleanRows[i]));
    }
    return out;
  }

  function extractPptxSlideText(xmlStr) {
    const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
    const lines = [];
    const headings = [];

    const collectTextRuns = (node) => {
      const tNodes = node.getElementsByTagName('*');
      const parts = [];
      for (let i = 0; i < tNodes.length; i++) {
        if (tNodes[i].localName === 't' && tNodes[i].textContent) {
          parts.push(tNodes[i].textContent);
        }
      }
      return parts.join('').replace(/\s+/g, ' ').trim();
    };

    const spNodes = [];
    const all = doc.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const ln = all[i].localName;
      if (ln === 'sp' || ln === 'tbl') spNodes.push(all[i]);
    }

    for (const node of spNodes) {
      if (node.localName === 'tbl') {
        const rows = [];
        const trs = node.getElementsByTagName('*');
        for (let i = 0; i < trs.length; i++) {
          if (trs[i].localName !== 'tr') continue;
          const cells = [];
          const tcs = trs[i].getElementsByTagName('*');
          for (let j = 0; j < tcs.length; j++) {
            if (tcs[j].localName === 'tc') {
              cells.push(collectTextRuns(tcs[j]));
            }
          }
          if (cells.length) rows.push(cells);
        }
        lines.push(...formatTableRows(rows));
        continue;
      }

      // Check placeholder type (title / ctrTitle)
      let isTitle = false;
      const phs = node.getElementsByTagName('*');
      for (let i = 0; i < phs.length; i++) {
        if (phs[i].localName === 'ph') {
          const tp = phs[i].getAttribute('type') || '';
          if (tp === 'title' || tp === 'ctrTitle') isTitle = true;
        }
      }

      const paras = node.getElementsByTagName('*');
      for (let i = 0; i < paras.length; i++) {
        if (paras[i].localName !== 'p') continue;
        const txt = collectTextRuns(paras[i]);
        if (!txt) continue;
        if (isTitle && !headings.includes(txt)) headings.push(txt);
        lines.push(txt);
      }
    }

    return {
      text: lines.join('\n'),
      headings: headings.slice(0, 5)
    };
  }

  function extractDocxPages(xmlStr) {
    const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
    const all = doc.getElementsByTagName('*');
    let body = null;
    for (let i = 0; i < all.length; i++) {
      if (all[i].localName === 'body') {
        body = all[i];
        break;
      }
    }
    if (!body) return [];

    const collectRuns = (el) => {
      const descendants = el.getElementsByTagName('*');
      const out = [];
      for (let i = 0; i < descendants.length; i++) {
        const ln = descendants[i].localName;
        if (ln === 't' && descendants[i].textContent) out.push(descendants[i].textContent);
        else if (ln === 'tab') out.push(' ');
        else if (ln === 'br') out.push('\n');
      }
      return out.join('').replace(/[ \t]+/g, ' ').trim();
    };

    const blocks = [];
    for (let i = 0; i < body.children.length; i++) {
      const child = body.children[i];
      if (child.localName === 'p') {
        const txt = collectRuns(child);
        if (!txt) continue;
        let isHeading = false;
        const pStyles = child.getElementsByTagName('*');
        for (let j = 0; j < pStyles.length; j++) {
          if (pStyles[j].localName === 'pStyle') {
            const val = pStyles[j].getAttribute('w:val') || pStyles[j].getAttribute('val') || '';
            if (/^(Heading|Title|Otsikko)/i.test(val)) isHeading = true;
          }
        }
        blocks.push({ kind: isHeading ? 'heading' : 'para', lines: [txt], wordCount: txt.split(/\s+/).length });
      } else if (child.localName === 'tbl') {
        const rows = [];
        for (let r = 0; r < child.children.length; r++) {
          const rowEl = child.children[r];
          if (rowEl.localName !== 'tr') continue;
          const cells = [];
          for (let c = 0; c < rowEl.children.length; c++) {
            const cellEl = rowEl.children[c];
            if (cellEl.localName === 'tc') cells.push(collectRuns(cellEl));
          }
          if (cells.length) rows.push(cells);
        }
        const tblLines = formatTableRows(rows);
        if (tblLines.length) {
          blocks.push({ kind: 'table', lines: tblLines, wordCount: tblLines.join(' ').split(/\s+/).length });
        }
      }
    }

    const pages = [];
    let currLines = [];
    let currHeadings = [];
    let currWords = 0;
    const PdfParser = StudyForge.PdfParser;

    const flush = () => {
      if (!currLines.length) return;
      const text = currLines.join('\n');
      pages.push({
        pageNum: pages.length + 1,
        text,
        headings: currHeadings.slice(0, 6),
        tables: PdfParser && PdfParser.extractTablesFromText ? PdfParser.extractTablesFromText(text) : []
      });
      currLines = [];
      currHeadings = [];
      currWords = 0;
    };

    for (const blk of blocks) {
      if (blk.kind === 'heading' && currWords >= 220) {
        flush();
      }
      if (blk.kind === 'heading') currHeadings.push(blk.lines[0]);
      currLines.push(...blk.lines);
      currWords += blk.wordCount;
      if (currWords >= 460 && blk.kind !== 'heading') {
        flush();
      }
    }
    flush();

    return pages;
  }

  async function parseOfficeFile(file, onProgress) {
    const report = typeof onProgress === 'function' ? onProgress : () => {};
    const lower = (file.name || '').toLowerCase();
    const isPptx = lower.endsWith('.pptx');
    const isDocx = lower.endsWith('.docx');
    if (!isPptx && !isDocx) {
      throw new Error('Unsupported Office file format.');
    }

    report(10, 'Reading archive...');
    const buf = await file.arrayBuffer();
    const archive = parseCentralDirectory(new Uint8Array(buf));
    const PdfParser = StudyForge.PdfParser;
    const pages = [];

    if (isPptx) {
      const slideNames = Array.from(archive.entries.keys())
        .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
        .sort((a, b) => {
          const na = parseInt(a.match(/(\d+)\.xml$/i)[1], 10);
          const nb = parseInt(b.match(/(\d+)\.xml$/i)[1], 10);
          return na - nb;
        });

      if (!slideNames.length) {
        throw new Error('No slides found in this .pptx file.');
      }

      for (let i = 0; i < slideNames.length; i++) {
        const pct = 15 + Math.round(((i + 1) / slideNames.length) * 80);
        report(pct, `Slide ${i + 1}/${slideNames.length}`);
        const xmlStr = await readZipEntryText(archive, slideNames[i]);
        if (!xmlStr) continue;
        const parsedSlide = extractPptxSlideText(xmlStr);
        const notesName = `ppt/notesSlides/notesSlide${slideNames[i].match(/(\d+)\.xml$/i)[1]}.xml`;
        const notesXml = await readZipEntryText(archive, notesName);
        let fullSlideText = parsedSlide.text;
        if (notesXml) {
          const notesParsed = extractPptxSlideText(notesXml);
          if (notesParsed.text && notesParsed.text.length > 10) {
            fullSlideText += `\n${notesParsed.text}`;
          }
        }
        if (fullSlideText.trim()) {
          pages.push({
            pageNum: pages.length + 1,
            text: fullSlideText.trim(),
            headings: parsedSlide.headings,
            tables: PdfParser && PdfParser.extractTablesFromText ? PdfParser.extractTablesFromText(fullSlideText) : []
          });
        }
      }
    } else {
      report(35, 'Extracting Word document...');
      const docXml = await readZipEntryText(archive, 'word/document.xml');
      if (!docXml) {
        throw new Error('Could not read word/document.xml from this .docx file.');
      }
      pages.push(...extractDocxPages(docXml));
    }

    report(98, 'Finalizing...');
    const wordCount = pages.reduce((sum, p) => sum + p.text.split(/\s+/).filter(Boolean).length, 0);
    if (!pages.length || wordCount < 5) {
      throw new Error('No readable text found inside this Office file.');
    }

    return {
      name: file.name,
      fileSize: file.size,
      pageCount: pages.length,
      wordCount,
      pages,
      topics: PdfParser && PdfParser.deriveTopics ? PdfParser.deriveTopics(pages) : [],
      warning: null,
      addedAt: Date.now()
    };
  }

  StudyForge.OfficeParser = {
    parseOfficeFile
  };
})(window);
