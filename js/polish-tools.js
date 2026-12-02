(function (global) {
  'use strict';

  const StudyForge = (global.StudyForge = global.StudyForge || {});

  let audioCtx = null;
  let noiseNodes = null;

  function ensureAudioCtx() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }
    const Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
      return audioCtx;
    } catch (_err) {
      return null;
    }
  }

  /**
   * Subtle offline Web Audio chimes for StudyForge feedback.
   */
  function playSound(kind, enabled) {
    if (enabled === false) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const playTone = (freq, startOffset, dur, gainPeak, type) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(gainPeak || 0.08, now + startOffset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + dur + 0.02);
      };

      if (kind === 'correct') {
        playTone(587.33, 0, 0.14, 0.08, 'triangle');
        playTone(880.0, 0.08, 0.22, 0.08, 'triangle');
      } else if (kind === 'wrong') {
        playTone(220.0, 0, 0.16, 0.06, 'sine');
        playTone(174.61, 0.09, 0.2, 0.05, 'sine');
      } else if (kind === 'match') {
        playTone(659.25, 0, 0.11, 0.07, 'sine');
        playTone(987.77, 0.06, 0.16, 0.07, 'sine');
      } else if (kind === 'complete') {
        playTone(523.25, 0, 0.14, 0.08, 'triangle');
        playTone(659.25, 0.09, 0.14, 0.08, 'triangle');
        playTone(783.99, 0.18, 0.16, 0.08, 'triangle');
        playTone(1046.5, 0.27, 0.34, 0.09, 'triangle');
      } else if (kind === 'flip') {
        playTone(440.0, 0, 0.06, 0.03, 'sine');
      }
    } catch (_err) {
      // Ignore Web Audio errors when blocked or unsupported
    }
  }

  function stopAmbientNoise() {
    if (!noiseNodes) return;
    try {
      noiseNodes.source.stop();
      noiseNodes.source.disconnect();
      noiseNodes.filter.disconnect();
      noiseNodes.gain.disconnect();
    } catch (_err) {}
    noiseNodes = null;
  }

  /**
   * Offline ambient noise synthesizer: 'off' | 'brown' | 'rain'
   */
  function setNoiseMode(mode) {
    stopAmbientNoise();
    if (!mode || mode === 'off') return false;
    const ctx = ensureAudioCtx();
    if (!ctx) return false;

    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      if (mode === 'brown') {
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 3.2;
        }
      } else {
        // 'rain': shaped pink-ish noise
        let b0 = 0; let b1 = 0; let b2 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.12) * 0.45;
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = mode === 'brown' ? 'lowpass' : 'bandpass';
      filter.frequency.value = mode === 'brown' ? 320 : 1100;
      if (mode === 'rain') filter.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = mode === 'brown' ? 0.16 : 0.11;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);

      noiseNodes = { source, filter, gain };
      return true;
    } catch (_err) {
      return false;
    }
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
        if (lines.length >= maxLines) break;
      } else {
        current = test;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines;
  }

  /**
   * Generates a crisp 1080x1350 PNG Score Card and invokes Web Share (if file-share supported) or downloads it.
   */
  async function shareOrDownloadScoreCard(data) {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Background gradient (Warm Amber & Cream Paper)
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#FEF3C7');
    bgGrad.addColorStop(0.55, '#FCFBF8');
    bgGrad.addColorStop(1, '#F5F2EB');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Outer white card
    ctx.save();
    ctx.shadowColor = 'rgba(28, 25, 23, 0.14)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    drawRoundedRectPath(ctx, 72, 84, W - 144, H - 168, 42);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Warm Copper/Amber header band inside card
    ctx.save();
    drawRoundedRectPath(ctx, 72, 84, W - 144, 240, 42);
    ctx.clip();
    const hdrGrad = ctx.createLinearGradient(72, 84, W - 72, 324);
    hdrGrad.addColorStop(0, '#D97706');
    hdrGrad.addColorStop(1, '#92400E');
    ctx.fillStyle = hdrGrad;
    ctx.fillRect(72, 84, W - 144, 240);
    ctx.restore();

    // Brand Pill
    drawRoundedRectPath(ctx, 128, 126, 236, 54, 27);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ParsecStudy', 154, 163);

    // Mode Badge on right
    const badgeLabel = String(data.modeLabel || 'STUDY RESULT').toUpperCase();
    ctx.font = 'bold 22px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FEF3C7';
    ctx.fillText(badgeLabel, W - 130, 162);

    // Title
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 42px Inter, Segoe UI, sans-serif';
    const titleLines = wrapCanvasText(ctx, data.title || 'Study Session', W - 260, 2);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, 128, 236 + idx * 50);
    });

    // Center hero metric: Score Ring or Match Time
    const cx = W / 2;
    const cy = 585;
    const r = 172;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#E7E0D4';
    ctx.lineWidth = 28;
    ctx.stroke();

    const pct = data.isMatch ? 100 : Math.max(0, Math.min(100, Number(data.scorePct) || 0));
    const ringColor = pct >= 80 ? '#059669' : pct >= 60 ? '#D97706' : '#DC2626';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * (pct / 100)));
    ctx.strokeStyle = data.isMatch ? '#D97706' : ringColor;
    ctx.lineCap = 'round';
    ctx.lineWidth = 28;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#1C1917';
    ctx.font = '800 92px Inter, Segoe UI, sans-serif';
    ctx.fillText(data.isMatch ? (data.matchTime || '0.0s') : `${pct}%`, cx, cy + 20);

    ctx.fillStyle = '#57534E';
    ctx.font = 'bold 30px Inter, Segoe UI, sans-serif';
    ctx.fillText(
      data.isMatch
        ? (data.newBest ? '🏆 NEW PERSONAL BEST' : 'TAP-TO-MATCH')
        : `Grade ${data.grade || 'A'}`,
      cx,
      cy + 78
    );

    // 3 Stat Pills
    const stats = data.stats || [];
    const pillW = 266;
    const pillGap = 24;
    const startX = (W - (pillW * 3 + pillGap * 2)) / 2;
    for (let i = 0; i < 3; i++) {
      const st = stats[i] || { label: '', value: '—' };
      const px = startX + i * (pillW + pillGap);
      const py = 860;
      drawRoundedRectPath(ctx, px, py, pillW, 152, 24);
      ctx.fillStyle = '#F5F2EB';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#78716C';
      ctx.font = 'bold 22px Inter, Segoe UI, sans-serif';
      ctx.fillText(String(st.label || '').toUpperCase(), px + pillW / 2, py + 52);

      ctx.fillStyle = '#1C1917';
      ctx.font = '800 40px Inter, Segoe UI, sans-serif';
      ctx.fillText(String(st.value || '—'), px + pillW / 2, py + 114);
    }

    // Footer bar inside card
    ctx.textAlign = 'center';
    ctx.fillStyle = '#B45309';
    ctx.font = 'bold 28px Inter, Segoe UI, sans-serif';
    ctx.fillText('santtujuhana.github.io/studyforge', cx, 1138);
    ctx.fillStyle = '#78716C';
    ctx.font = '24px Inter, Segoe UI, sans-serif';
    ctx.fillText('PDF & Slides to Quizzes, Flashcards & Exam Readiness', cx, 1184);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not render score card image.');

    const file = typeof File === 'function' ? new File([blob], 'parsecstudy-score-card.png', { type: 'image/png' }) : null;
    if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: data.title || 'ParsecStudy Score Card'
        });
        return 'shared';
      } catch (_err) {
        // Fall through to download if share sheet dismissed or blocked
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'parsecstudy-score-card.png';
    a.click();
    URL.revokeObjectURL(url);
    return 'downloaded';
  }

  function buildReportText(opts) {
    const q = opts.question;
    const lines = [
      `ParsecStudy Feedback / Report (v14)`,
      `Category: ${opts.category || 'bug'}`,
      `UI Language: ${opts.uiLanguage || 'en'}`,
      `Viewport: ${global.innerWidth || 0}x${global.innerHeight || 0}`,
      `Standalone PWA: ${Boolean((global.navigator && global.navigator.standalone) || (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches))}`,
      '',
      `Details:`,
      String(opts.details || '').trim()
    ];

    if (q) {
      lines.push(
        '',
        '--- Attached Question ---',
        `Source: ${q.sourceDocName || 'Study Notes'} (Page ${q.sourcePage || 1})`,
        `Type: ${q.type || 'mcq'} | Difficulty: ${q.difficulty || 'medium'}`,
        `Prompt: ${q.prompt || ''}`,
        q.options && q.options.length ? `Options: ${q.options.join(' | ')}` : '',
        `Expected Answer: ${q.correctAnswer || ''}`
      );
    }

    return lines.filter((l) => l !== null && l !== undefined).join('\n');
  }

  function buildGitHubIssueUrl(opts) {
    const catMap = { bug: 'Bug', question: 'Odd Question', idea: 'Idea' };
    const prefix = catMap[opts.category] || 'Feedback';
    const snippet = String(opts.details || '').trim().split('\n')[0].slice(0, 60) || 'User feedback';
    const title = encodeURIComponent(`[${prefix}] ${snippet}`);
    const body = encodeURIComponent(buildReportText(opts));
    return `https://github.com/Santtujuhana/studyforge/issues/new?title=${title}&body=${body}`;
  }

  StudyForge.Polish = {
    playSound,
    setNoiseMode,
    stopAmbientNoise,
    shareOrDownloadScoreCard,
    buildReportText,
    buildGitHubIssueUrl
  };
})(window);
