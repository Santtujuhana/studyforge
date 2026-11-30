(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function compressImageFileToDataUrl(file, maxWidth) {
    const targetMax = maxWidth || 1100;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read diagram image.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Unsupported image format.'));
        img.onload = () => {
          const scale = img.width > targetMax ? targetMax / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Interactive draw-boxes editor for hiding labels on a diagram image.
   */
  function mountEditor(container, deck, onChange) {
    if (!container) return;
    deck.boxes = Array.isArray(deck.boxes) ? deck.boxes : [];

    const render = () => {
      if (!deck.imageDataUrl) {
        container.innerHTML = `<div class="helper-text" style="text-align:center;padding:24px 12px;">Upload a diagram, schematic, or labeled slide image above, then drag across any label to hide it.</div>`;
        return;
      }

      container.innerHTML = `
        <div class="occlusion-stage" id="occ-editor-stage">
          <img src="${deck.imageDataUrl}" alt="${escapeHtml(deck.title || 'Diagram')}" draggable="false" />
          ${deck.boxes.map((b, idx) => `
            <div class="occlusion-box" data-box-idx="${idx}" style="left:${(b.x * 100).toFixed(2)}%;top:${(b.y * 100).toFixed(2)}%;width:${(b.w * 100).toFixed(2)}%;height:${(b.h * 100).toFixed(2)}%;">
              <span class="occ-badge">${idx + 1}</span>
              <button type="button" class="occ-del-btn" data-del-idx="${idx}" title="Remove box">&times;</button>
            </div>
          `).join('')}
          <div class="occlusion-draft hidden" id="occ-draft-box"></div>
        </div>
      `;

      const stage = container.querySelector('#occ-editor-stage');
      const draftEl = container.querySelector('#occ-draft-box');

      stage.querySelectorAll('.occ-del-btn').forEach((btn) => {
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const i = parseInt(btn.dataset.delIdx, 10);
          deck.boxes.splice(i, 1);
          if (onChange) onChange(deck.boxes);
          render();
        });
      });

      let dragStart = null;
      const getNormPoint = (evt) => {
        const rect = stage.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (evt.clientX - rect.left) / Math.max(1, rect.width)));
        const y = Math.max(0, Math.min(1, (evt.clientY - rect.top) / Math.max(1, rect.height)));
        return { x, y };
      };

      stage.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.occ-del-btn')) return;
        e.preventDefault();
        stage.setPointerCapture(e.pointerId);
        dragStart = getNormPoint(e);
        draftEl.classList.remove('hidden');
        draftEl.style.left = `${(dragStart.x * 100).toFixed(2)}%`;
        draftEl.style.top = `${(dragStart.y * 100).toFixed(2)}%`;
        draftEl.style.width = '0%';
        draftEl.style.height = '0%';
      });

      stage.addEventListener('pointermove', (e) => {
        if (!dragStart) return;
        const curr = getNormPoint(e);
        const x = Math.min(dragStart.x, curr.x);
        const y = Math.min(dragStart.y, curr.y);
        const w = Math.abs(curr.x - dragStart.x);
        const h = Math.abs(curr.y - dragStart.y);
        draftEl.style.left = `${(x * 100).toFixed(2)}%`;
        draftEl.style.top = `${(y * 100).toFixed(2)}%`;
        draftEl.style.width = `${(w * 100).toFixed(2)}%`;
        draftEl.style.height = `${(h * 100).toFixed(2)}%`;
      });

      const finishDrag = (e) => {
        if (!dragStart) return;
        const end = getNormPoint(e);
        const x = Math.min(dragStart.x, end.x);
        const y = Math.min(dragStart.y, end.y);
        const w = Math.abs(end.x - dragStart.x);
        const h = Math.abs(end.y - dragStart.y);
        dragStart = null;
        draftEl.classList.add('hidden');
        if (w >= 0.03 && h >= 0.025) {
          deck.boxes.push({
            id: `occ_${Date.now().toString(36)}_${deck.boxes.length + 1}`,
            x: Number(x.toFixed(4)),
            y: Number(y.toFixed(4)),
            w: Number(w.toFixed(4)),
            h: Number(h.toFixed(4))
          });
          if (onChange) onChange(deck.boxes);
          render();
        }
      };

      stage.addEventListener('pointerup', finishDrag);
      stage.addEventListener('pointercancel', () => {
        dragStart = null;
        draftEl.classList.add('hidden');
      });
    };

    render();
  }

  /**
   * Study player for Image Occlusion decks: supports free-tap reveal + Quiz One-by-One mode.
   */
  function mountPlayer(container, deck, tFn, onCompleteDeck) {
    if (!container || !deck) return;
    const boxes = deck.boxes || [];
    const revealedSet = new Set();
    const masteredSet = new Set();
    let quizMode = boxes.length > 0;
    let activeIdx = 0;
    let finishedNotified = false;

    const render = () => {
      const doneCount = masteredSet.size;
      const activeBoxId = quizMode && boxes[activeIdx] ? boxes[activeIdx].id : null;
      const activeRevealed = activeBoxId ? revealedSet.has(activeBoxId) : false;

      container.innerHTML = `
        <div class="inline-actions wrap" style="justify-content:space-between;margin-bottom:12px;">
          <div class="inline-actions wrap">
            <button type="button" class="btn btn-sm ${quizMode ? 'btn-primary' : 'btn-secondary'}" id="btn-occ-mode-quiz">${escapeHtml(tFn('occQuizOneByOne'))} (${doneCount}/${boxes.length})</button>
            <button type="button" class="btn btn-sm btn-secondary" id="btn-occ-reveal-all">${escapeHtml(tFn('occRevealAll'))}</button>
            <button type="button" class="btn btn-sm btn-secondary" id="btn-occ-hide-all">${escapeHtml(tFn('occHideAll'))}</button>
          </div>
        </div>

        <div class="occlusion-stage">
          <img src="${deck.imageDataUrl}" alt="${escapeHtml(deck.title || 'Diagram')}" />
          ${boxes.map((b, idx) => {
            const isRev = revealedSet.has(b.id);
            const isActive = quizMode && idx === activeIdx;
            const isDone = masteredSet.has(b.id);
            return `
              <button type="button"
                class="occlusion-mask ${isRev ? 'revealed' : ''} ${isActive ? 'active-target' : ''} ${isDone ? 'mastered' : ''}"
                data-mask-idx="${idx}"
                style="left:${(b.x * 100).toFixed(2)}%;top:${(b.y * 100).toFixed(2)}%;width:${(b.w * 100).toFixed(2)}%;height:${(b.h * 100).toFixed(2)}%;">
                <span>${idx + 1}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${quizMode && boxes.length ? `
          <div class="inline-actions wrap" style="justify-content:center;margin-top:14px;">
            ${!activeRevealed
              ? `<button type="button" class="btn btn-primary" id="btn-occ-reveal-curr">${escapeHtml(tFn('occRevealTarget', { n: activeIdx + 1 }))}</button>`
              : `
                <button type="button" class="btn btn-danger-outline" id="btn-occ-again">${escapeHtml(tFn('fcStillLearning'))}</button>
                <button type="button" class="btn btn-success" id="btn-occ-knew">${escapeHtml(tFn('fcMastered'))}</button>
              `}
          </div>
        ` : ''}
      `;

      container.querySelectorAll('[data-mask-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.dataset.maskIdx, 10);
          const id = boxes[i].id;
          if (revealedSet.has(id)) revealedSet.delete(id);
          else revealedSet.add(id);
          render();
        });
      });

      const quizBtn = container.querySelector('#btn-occ-mode-quiz');
      if (quizBtn) {
        quizBtn.addEventListener('click', () => {
          quizMode = !quizMode;
          render();
        });
      }

      const revAllBtn = container.querySelector('#btn-occ-reveal-all');
      if (revAllBtn) {
        revAllBtn.addEventListener('click', () => {
          boxes.forEach((b) => revealedSet.add(b.id));
          render();
        });
      }

      const hideAllBtn = container.querySelector('#btn-occ-hide-all');
      if (hideAllBtn) {
        hideAllBtn.addEventListener('click', () => {
          revealedSet.clear();
          masteredSet.clear();
          activeIdx = 0;
          finishedNotified = false;
          render();
        });
      }

      const revCurrBtn = container.querySelector('#btn-occ-reveal-curr');
      if (revCurrBtn && activeBoxId) {
        revCurrBtn.addEventListener('click', () => {
          revealedSet.add(activeBoxId);
          render();
        });
      }

      const knewBtn = container.querySelector('#btn-occ-knew');
      if (knewBtn && activeBoxId) {
        knewBtn.addEventListener('click', () => {
          masteredSet.add(activeBoxId);
          if (masteredSet.size >= boxes.length && !finishedNotified) {
            finishedNotified = true;
            if (onCompleteDeck) onCompleteDeck(boxes.length);
          } else {
            const nextUnmastered = boxes.findIndex((b, idx) => idx > activeIdx && !masteredSet.has(b.id));
            const fallback = boxes.findIndex((b) => !masteredSet.has(b.id));
            activeIdx = nextUnmastered >= 0 ? nextUnmastered : (fallback >= 0 ? fallback : (activeIdx + 1) % boxes.length);
          }
          render();
        });
      }

      const againBtn = container.querySelector('#btn-occ-again');
      if (againBtn && activeBoxId) {
        againBtn.addEventListener('click', () => {
          revealedSet.delete(activeBoxId);
          masteredSet.delete(activeBoxId);
          activeIdx = (activeIdx + 1) % boxes.length;
          render();
        });
      }
    };

    render();
  }

  StudyForge.Occlusion = {
    compressImageFileToDataUrl,
    mountEditor,
    mountPlayer
  };
})(window);
