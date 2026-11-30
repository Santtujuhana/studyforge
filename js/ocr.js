(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});
  const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

  let tesseractLoadPromise = null;

  function loadTesseract() {
    if (global.Tesseract && typeof global.Tesseract.recognize === 'function') {
      return Promise.resolve(global.Tesseract);
    }
    if (tesseractLoadPromise) return tesseractLoadPromise;

    tesseractLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TESSERACT_CDN;
      script.async = true;
      script.onload = () => {
        if (global.Tesseract && typeof global.Tesseract.recognize === 'function') {
          resolve(global.Tesseract);
        } else {
          tesseractLoadPromise = null;
          reject(new Error('OCR engine loaded unexpectedly.'));
        }
      };
      script.onerror = () => {
        tesseractLoadPromise = null;
        reject(new Error('OCR requires an internet connection on first use to load Tesseract.js.'));
      };
      document.head.appendChild(script);
    });
    return tesseractLoadPromise;
  }

  function cleanOcrText(raw) {
    if (StudyForge.PdfParser && typeof StudyForge.PdfParser.cleanPageText === 'function') {
      return StudyForge.PdfParser.cleanPageText(raw);
    }
    return (raw || '').replace(/\s+/g, ' ').trim();
  }

  async function runOcrOnPdfBuffer(arrayBuffer, ocrLang, onProgress) {
    const pdfjs = global.pdfjsLib;
    if (!pdfjs || typeof pdfjs.getDocument !== 'function') {
      throw new Error('PDF renderer is required for PDF OCR. Check your internet connection.');
    }

    if (onProgress) onProgress(5, 'Loading OCR engine (EN + FI)...');
    const Tesseract = await loadTesseract();

    const canUseWorker = global.location && (global.location.protocol === 'http:' || global.location.protocol === 'https:');
    const task = pdfjs.getDocument({
      data: arrayBuffer.slice(0),
      disableWorker: !canUseWorker
    });
    const pdfDoc = await task.promise;
    const total = pdfDoc.numPages || 0;
    const pages = [];

    for (let p = 1; p <= total; p++) {
      if (onProgress) onProgress(Math.round(((p - 0.5) / Math.max(1, total)) * 90), `OCR page ${p} of ${total}...`);
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1.9 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;

      const result = await Tesseract.recognize(canvas, ocrLang || 'eng+fin');
      const cleaned = cleanOcrText((result && result.data && result.data.text) || '');
      pages.push({
        pageNum: p,
        text: cleaned,
        headings: [],
        tables: []
      });
    }

    const fullText = pages.map((p) => p.text).join('\n').trim();
    const wordCount = fullText ? fullText.split(/\s+/).filter(Boolean).length : 0;
    if (onProgress) onProgress(100, 'OCR complete');

    return {
      pages,
      pageCount: pages.length,
      wordCount,
      warning: fullText.length < 25 ? 'SCANNED_PDF' : null
    };
  }

  async function runOcrOnImageFile(imageFile, ocrLang, onProgress) {
    if (onProgress) onProgress(15, 'Loading OCR engine (EN + FI)...');
    const Tesseract = await loadTesseract();

    if (onProgress) onProgress(45, `Reading text from ${imageFile.name}...`);
    const result = await Tesseract.recognize(imageFile, ocrLang || 'eng+fin');
    const cleaned = cleanOcrText((result && result.data && result.data.text) || '');
    const wordCount = cleaned ? cleaned.split(/\s+/).filter(Boolean).length : 0;
    if (onProgress) onProgress(100, 'OCR complete');

    return {
      name: imageFile.name,
      fileType: 'ocr',
      fileSize: imageFile.size || 0,
      pageCount: 1,
      wordCount,
      pages: [{
        pageNum: 1,
        text: cleaned,
        headings: [],
        tables: []
      }],
      topics: [],
      warning: cleaned.length < 25 ? 'SCANNED_PDF' : null,
      uploadedAt: Date.now()
    };
  }

  StudyForge.Ocr = {
    runOcrOnPdfBuffer,
    runOcrOnImageFile
  };
})(window);
