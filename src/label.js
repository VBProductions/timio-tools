// Timio disc label: drawing at true size + a tiny A4 PDF writer.
// Needs LABEL_ICONS and DISC_PROFILE (label_data.js).
(function (root) {
  'use strict';
  const DISC_MM = 114;                 // across the flat sides (124 mm across the corners)
  const PAL = ['#F26B5B', '#F6A33B', '#E9B91E', '#7DC36B', '#3FB6B2', '#4C8DE0', '#8A6BD9', '#E46FAE', '#F26B5B', '#F6A33B', '#7DC36B', '#3FB6B2'];
  const PASTEL = ['#FFD6D1', '#FFE7B8', '#FFF4B0', '#D9F2C2', '#C9ECF0', '#D4DDFB', '#E6D6F7', '#FBD3E6', '#FFD6D1', '#FFE7B8', '#D9F2C2', '#C9ECF0'];
  const NOTE = () => LABEL_ICONS['eighth-notes'] || 'M9 18V5l11-2v13';

  function prof(t) { // radius factor of the Timio outline at angle t (0 = top, clockwise)
    let a = ((t * 180 / Math.PI) % 90 + 90) % 90; a = Math.min(a, 90 - a);
    const i = Math.floor(a), f = a - i;
    return DISC_PROFILE[i] * (1 - f) + DISC_PROFILE[Math.min(i + 1, 45)] * f;
  }
  function outline(ctx, C, mm) {
    ctx.beginPath();
    for (let k = 0; k <= 360; k++) {
      const t = k * Math.PI / 180, r = 57 * mm * prof(t);
      const x = C + r * Math.sin(t), y = C - r * Math.cos(t);
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  const pos = (C, r, n) => { const t = n * Math.PI / 6; return [C + r * Math.sin(t), C - r * Math.cos(t)]; };
  function icon(ctx, d, cx, cy, size, color, width) {
    ctx.save(); ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const part of d.split('|')) ctx.stroke(new Path2D(part));
    ctx.restore();
  }
  function picture(ctx, img, cx, cy, r) {
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.clip();
    const s = Math.max(2 * r / img.width, 2 * r / img.height), w = img.width * s, h = img.height * s;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h); ctx.restore();
  }

  // ---- small Timio Tools logo in the bottom-right corner, where Timio puts its own logo ----
  const BRAND_DARK = { night: 1, ocean: 1, bold: 1 };
  function brandMark(ctx, cfg, C, mm) {
    if (cfg.brand === false) return;
    const st = cfg.style || 'candy', dark = BRAND_DARK[st] || !!cfg.bg;
    const ink = dark ? '#FFFFFF' : (st === 'kraft' ? '#4A3220' : '#22262B'), acc = dark ? '#FFE3A3' : (st === 'colour' || st === 'minimal' || st === 'blank' ? ink : '#1F8F8B');
    const mono = st === 'colour' || st === 'minimal' || st === 'blank';
    const r = 56.3 * mm, a = 3 * Math.PI / 4, m = 6.4 * mm, fs = 3.1 * mm;
    ctx.save();
    ctx.translate(C + r * Math.sin(a), C - r * Math.cos(a)); ctx.rotate(-Math.PI / 4);
    ctx.font = '600 ' + fs + 'px Fredoka, Inter, system-ui, sans-serif';
    const w1 = ctx.measureText('Timio ').width, w2 = ctx.measureText('Tools').width, gap = 1.1 * mm, W = m + gap + w1 + w2;
    let x = -W / 2;
    if (dark) { ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 0.6 * mm; }
    // the mark: disc shape, 12 dots, teal centre
    const k = m / 124;
    ctx.save(); ctx.translate(x + m / 2, 0);
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) { const t = i * Math.PI / 60, rr = 57 * k * prof(t), px = rr * Math.sin(t), py = -rr * Math.cos(t); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.closePath(); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3 * k; ctx.strokeStyle = mono ? ink : '#1F8F8B'; ctx.stroke();
    for (let n = 1; n <= 12; n++) { const [px, py] = pos(0, 44.45 * k, n); ctx.beginPath(); ctx.arc(px, py, 8.6 * k, 0, 2 * Math.PI); ctx.fillStyle = mono ? ink : PAL[n - 1]; ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0, 25 * k, 0, 2 * Math.PI); ctx.fillStyle = mono ? ink : '#1F8F8B'; ctx.fill();
    ctx.beginPath(); ctx.arc(17 * k, 17 * k, 11.5 * k, 0, 2 * Math.PI); ctx.fillStyle = mono ? ink : '#F26B5B'; ctx.fill(); ctx.lineWidth = 2.5 * k; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
    ctx.restore();
    if (dark) { ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 0.6 * mm; }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    x += m + gap;
    ctx.fillStyle = ink; ctx.fillText('Timio ', x, 0.15 * mm);
    ctx.fillStyle = acc; ctx.fillText('Tools', x + w1, 0.15 * mm);
    ctx.restore();
  }

  // cfg: { style: 'candy'|'pastel'|'colour'|'blank', title, subtitle, slots: [{icon, img}] x12 (index 0 = location 1), font }
  // draws the label into a square of side 114 mm * mm, starting at (ox, oy)
  function drawClassic(ctx, cfg, mm, ox = 0, oy = 0) {
    const S = DISC_MM * mm, C = S / 2, R = 44.45 * mm, cr = 24 * mm, dot = 8 * mm, isz = 9.5 * mm;
    const st = cfg.style || 'candy', font = cfg.font || 'Fredoka, Inter, system-ui, sans-serif';
    ctx.save(); ctx.translate(ox, oy);
    // background + wedges, clipped to the disc shape
    ctx.save(); outline(ctx, C, mm); ctx.clip();
    ctx.fillStyle = st === 'candy' ? '#FFFDF7' : '#FFFFFF'; ctx.fillRect(0, 0, S, S);
    if (cfg.bg && st !== 'blank') { // own background picture, cover-fit over the whole disc
      const b = cfg.bg, k = Math.max(S / b.width, S / b.height), w = b.width * k, h = b.height * k;
      ctx.drawImage(b, (S - w) / 2, (S - h) / 2, w, h);
    }
    for (let n = 1; n <= 12; n++) {
      if ((st !== 'candy' && st !== 'pastel') || (cfg.bg && st !== 'blank')) break;
      ctx.beginPath(); ctx.moveTo(C, C);
      const [x1, y1] = pos(C, S, n - 0.5), [x2, y2] = pos(C, S, n + 0.5);
      ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath();
      ctx.globalAlpha = st === 'candy' ? 0.18 : 1; ctx.fillStyle = st === 'candy' ? PAL[n - 1] : PASTEL[n - 1]; ctx.fill();
      ctx.globalAlpha = 1;
      if (st === 'pastel') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.5 * mm; ctx.stroke(); }
    }
    if (st === 'colour' || st === 'blank') { // ring and spokes to colour in
      ctx.strokeStyle = '#2B2B33'; ctx.lineWidth = 0.35 * mm;
      if (st === 'colour') {
        ctx.beginPath(); ctx.arc(C, C, R + 10.5 * mm, 0, 2 * Math.PI); ctx.stroke();
        for (let n = 1; n <= 12; n++) {
          const [a, b] = pos(C, cr + 2 * mm, n + 0.5), [c, d] = pos(C, R + 10.5 * mm, n + 0.5);
          ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
        }
      }
    }
    ctx.restore();
    // centre
    ctx.beginPath(); ctx.arc(C, C, cr, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill();
    if (st === 'candy') {
      ctx.save(); ctx.setLineDash([0.5 * mm, 1.8 * mm]); ctx.lineCap = 'round'; ctx.lineWidth = 0.8 * mm; ctx.strokeStyle = '#F6A33B';
      ctx.beginPath(); ctx.arc(C, C, cr + 1.6 * mm, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    } else if (st !== 'pastel') { ctx.strokeStyle = '#2B2B33'; ctx.lineWidth = 0.35 * mm; ctx.stroke(); }
    if (st !== 'blank') {
      const title = (cfg.title || '').trim(), sub = (cfg.subtitle || '').trim();
      const hasT = !!title, hasS = !!sub;
      icon(ctx, NOTE(), C, C - (hasT ? 7.5 : 0) * mm - (hasS ? 1.2 : 0) * mm, 7 * mm, st === 'colour' ? '#2B2B33' : '#E2584A', 2);
      ctx.fillStyle = '#2B2B33'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (hasT) {
        let fs = 5.6 * mm;
        ctx.font = '600 ' + fs + 'px ' + font;
        while (ctx.measureText(title).width > 2 * cr - 6 * mm && fs > 2.6 * mm) { fs -= 0.2 * mm; ctx.font = '600 ' + fs + 'px ' + font; }
        ctx.fillText(title, C, C + 1.6 * mm - (hasS ? 1.2 : 0) * mm);
      }
      if (hasS) { ctx.font = '500 ' + 2.7 * mm + 'px ' + font; ctx.fillStyle = '#555560'; ctx.fillText(sub, C, C + 6.3 * mm); }
    }
    // the 12 locations
    for (let n = 1; n <= 12; n++) {
      const s = (cfg.slots || [])[n - 1] || {}, [x, y] = pos(C, R, n), d = LABEL_ICONS[s.icon];
      ctx.beginPath(); ctx.arc(x, y, dot, 0, 2 * Math.PI);
      if (st === 'candy') { ctx.fillStyle = PAL[n - 1]; ctx.fill(); }
      else { ctx.fillStyle = '#fff'; ctx.fill(); if (st !== 'pastel') { ctx.strokeStyle = '#2B2B33'; ctx.lineWidth = 0.45 * mm; ctx.stroke(); } }
      if (st === 'blank') continue;
      if (s.img) { picture(ctx, s.img, x, y, dot - (st === 'candy' ? 0.7 * mm : 0.25 * mm)); }
      else if (d) icon(ctx, d, x, y, isz, st === 'candy' ? '#FFFFFF' : '#2B2B33', st === 'candy' ? 2.1 : 1.8);
    }
    brandMark(ctx, cfg, C, mm);
    // cut line
    ctx.save(); outline(ctx, C, mm); ctx.setLineDash([1.1 * mm, 0.8 * mm]); ctx.lineWidth = 0.25 * mm; ctx.strokeStyle = '#2B2B33'; ctx.stroke(); ctx.restore();
    ctx.restore();
  }

  // ---- extra styles, described as themes ----
  const BRIGHT = ['#E8453C', '#F28C28', '#F5C21B', '#6DB33F', '#1FA595', '#2F7FD8', '#7A4FC9', '#D9468F', '#E8453C', '#F28C28', '#6DB33F', '#1FA595'];
  const OCEAN = ['#0E7C9A', '#1593B3', '#1FA6C4', '#2C8FD1', '#3A77C9', '#2A5EA8', '#1E4C8F', '#2A5EA8', '#3A77C9', '#2C8FD1', '#1FA6C4', '#1593B3'];
  function rnd(seed) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }
  function star(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; i ? ctx.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)) : ctx.moveTo(x + q * Math.cos(a), y + q * Math.sin(a)); }
    ctx.closePath(); ctx.fill();
  }
  const THEMES = {
    bold: { // full-colour sections, white circles with coloured icons
      bg: '#FFFFFF', wedges: (n) => BRIGHT[n - 1], sep: '#FFFFFF',
      centre: '#FFFFFF', ring: null, title: '#2B2B33', sub: '#555560', note: '#E8453C',
      dot: () => '#FFFFFF', dotLine: null, ico: (n) => BRIGHT[n - 1], icoW: 2.2,
    },
    rainbow: { // white, rainbow rings around each location
      bg: '#FFFFFF', centre: '#FFFFFF', rainbowRing: true, title: '#2B2B33', sub: '#555560', note: '#7A4FC9',
      dot: () => '#FFFFFF', dotLine: (n) => BRIGHT[n - 1], dotW: 1.1, ico: (n) => BRIGHT[n - 1], icoW: 2.1,
    },
    night: { // dark blue sky with stars, gold circles
      bg: '#1D2747', stars: true, centre: '#26335C', ring: '#F5C84B', ringDash: true, title: '#FFFFFF', sub: '#C9D3F0', note: '#F5C84B',
      dot: () => '#F5C84B', dotLine: null, ico: () => '#1D2747', icoW: 2.1,
    },
    ocean: { // light-to-deep blue water with waves, white circles
      bg: 'ocean', waves: true, centre: '#FFFFFF', ring: '#FFFFFF', title: '#16476B', sub: '#3D6F91', note: '#1593B3',
      dot: () => '#FFFFFF', dotLine: null, ico: (n) => OCEAN[n - 1], icoW: 2.1,
    },
    kraft: { // brown paper look, cream circles, dark brown icons
      bg: '#D9B98C', speckle: true, centre: '#FFF8EC', ring: '#6B4A2B', ringDash: true, title: '#4A3220', sub: '#6B4A2B', note: '#B5532E',
      dot: () => '#FFF8EC', dotLine: () => '#6B4A2B', dotW: 0.35, dotDash: true, ico: () => '#4A3220', icoW: 1.9,
    },
    minimal: { // white with thin grey lines, black icons
      bg: '#FFFFFF', centre: '#FFFFFF', centreLine: '#B9B9C2', title: '#1E1E24', sub: '#6A6A75', note: '#1E1E24', thin: true,
      dot: () => '#FFFFFF', dotLine: () => '#B9B9C2', dotW: 0.3, ico: () => '#1E1E24', icoW: 1.6,
    },
  };
  function drawThemed(ctx, cfg, mm, ox = 0, oy = 0) {
    const th = THEMES[cfg.style];
    const S = DISC_MM * mm, C = S / 2, R = 44.45 * mm, cr = 24 * mm, dot = 8 * mm, isz = 9.5 * mm;
    const font = cfg.font || 'Fredoka, Inter, system-ui, sans-serif';
    ctx.save(); ctx.translate(ox, oy);
    ctx.save(); outline(ctx, C, mm); ctx.clip();
    if (th.bg === 'ocean') {
      const g = ctx.createRadialGradient(C, C, cr, C, C, 0.62 * S); g.addColorStop(0, '#BFEAF3'); g.addColorStop(0.55, '#5FB8D6'); g.addColorStop(1, '#2A7DB0');
      ctx.fillStyle = g;
    } else ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, S, S);
    if (cfg.bg) { const b = cfg.bg, k = Math.max(S / b.width, S / b.height), w = b.width * k, h = b.height * k; ctx.drawImage(b, (S - w) / 2, (S - h) / 2, w, h); }
    else {
      if (th.wedges) for (let n = 1; n <= 12; n++) {
        ctx.beginPath(); ctx.moveTo(C, C);
        const [x1, y1] = pos(C, S, n - 0.5), [x2, y2] = pos(C, S, n + 0.5);
        ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.fillStyle = th.wedges(n); ctx.fill();
        if (th.sep) { ctx.strokeStyle = th.sep; ctx.lineWidth = 0.6 * mm; ctx.stroke(); }
      }
      if (th.stars) {
        const r = rnd(7); ctx.fillStyle = '#FFFFFF';
        for (let i = 0; i < 70; i++) {
          const a = r() * 2 * Math.PI, d = cr + 3 * mm + r() * (0.62 * S - cr), x = C + d * Math.sin(a), y = C - d * Math.cos(a);
          ctx.globalAlpha = 0.35 + 0.5 * r(); star(ctx, x, y, (0.35 + r() * 0.9) * mm);
        }
        ctx.globalAlpha = 1;
      }
      if (th.waves) {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.5 * mm; ctx.lineCap = 'round';
        for (let k = 0; k < 4; k++) {
          const rr = cr + 5 * mm + k * 9.5 * mm; ctx.beginPath();
          for (let i = 0; i <= 720; i++) { const a = i * Math.PI / 360, q = rr + 0.9 * mm * Math.sin(a * 24 + k), x = C + q * Math.sin(a), y = C - q * Math.cos(a); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
          ctx.stroke();
        }
      }
      if (th.speckle) {
        const r = rnd(3);
        for (let i = 0; i < 900; i++) { ctx.fillStyle = r() < 0.5 ? 'rgba(120,80,40,0.18)' : 'rgba(255,240,215,0.25)'; ctx.beginPath(); ctx.arc(r() * S, r() * S, (0.08 + r() * 0.22) * mm, 0, 2 * Math.PI); ctx.fill(); }
      }
      if (th.thin) { // fine guide circle through the locations
        ctx.strokeStyle = '#E2E2E8'; ctx.lineWidth = 0.25 * mm; ctx.beginPath(); ctx.arc(C, C, R, 0, 2 * Math.PI); ctx.stroke();
      }
    }
    ctx.restore();
    // centre
    ctx.beginPath(); ctx.arc(C, C, cr, 0, 2 * Math.PI); ctx.fillStyle = th.centre; ctx.fill();
    if (th.centreLine) { ctx.strokeStyle = th.centreLine; ctx.lineWidth = 0.3 * mm; ctx.stroke(); }
    if (th.rainbowRing) {
      for (let n = 1; n <= 12; n++) {
        ctx.beginPath(); ctx.arc(C, C, cr + 1.4 * mm, (n - 3.5) * Math.PI / 6 + 0.04, (n - 2.5) * Math.PI / 6 - 0.04);
        ctx.strokeStyle = BRIGHT[n - 1]; ctx.lineWidth = 1.3 * mm; ctx.lineCap = 'round'; ctx.stroke();
      }
    } else if (th.ring) {
      ctx.save(); if (th.ringDash) { ctx.setLineDash([0.5 * mm, 1.8 * mm]); ctx.lineCap = 'round'; }
      ctx.lineWidth = 0.8 * mm; ctx.strokeStyle = th.ring; ctx.beginPath(); ctx.arc(C, C, cr + 1.6 * mm, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    }
    const title = (cfg.title || '').trim(), sub = (cfg.subtitle || '').trim(), hasT = !!title, hasS = !!sub;
    icon(ctx, NOTE(), C, C - (hasT ? 7.5 : 0) * mm - (hasS ? 1.2 : 0) * mm, 7 * mm, th.note, 2);
    ctx.fillStyle = th.title; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (hasT) {
      let fs = 5.6 * mm; ctx.font = '600 ' + fs + 'px ' + font;
      while (ctx.measureText(title).width > 2 * cr - 6 * mm && fs > 2.6 * mm) { fs -= 0.2 * mm; ctx.font = '600 ' + fs + 'px ' + font; }
      ctx.fillText(title, C, C + 1.6 * mm - (hasS ? 1.2 : 0) * mm);
    }
    if (hasS) { ctx.font = '500 ' + 2.7 * mm + 'px ' + font; ctx.fillStyle = th.sub; ctx.fillText(sub, C, C + 6.3 * mm); }
    // locations
    for (let n = 1; n <= 12; n++) {
      const s = (cfg.slots || [])[n - 1] || {}, [x, y] = pos(C, R, n), d = LABEL_ICONS[s.icon];
      ctx.beginPath(); ctx.arc(x, y, dot, 0, 2 * Math.PI); ctx.fillStyle = th.dot(n); ctx.fill();
      if (th.dotLine) { ctx.save(); if (th.dotDash) ctx.setLineDash([0.9 * mm, 0.7 * mm]); ctx.strokeStyle = th.dotLine(n); ctx.lineWidth = (th.dotW || 0.45) * mm; ctx.stroke(); ctx.restore(); }
      if (s.img) picture(ctx, s.img, x, y, dot - (th.dotLine ? ((th.dotW || 0.45) / 2 + 0.1) * mm : 0.7 * mm));
      else if (d) icon(ctx, d, x, y, isz, th.ico(n), th.icoW);
    }
    brandMark(ctx, cfg, C, mm);
    ctx.save(); outline(ctx, C, mm); ctx.setLineDash([1.1 * mm, 0.8 * mm]); ctx.lineWidth = 0.25 * mm; ctx.strokeStyle = '#2B2B33'; ctx.stroke(); ctx.restore();
    ctx.restore();
  }
  function draw(ctx, cfg, mm, ox = 0, oy = 0) { return (THEMES[cfg.style] ? drawThemed : drawClassic)(ctx, cfg, mm, ox, oy); }

  // ---- minimal PDF: A4 page, one JPEG placed at true size, some Helvetica text and a 5 cm check line ----
  const PT = 72 / 25.4; // points per mm
  function pdfText(s) { return '(' + String(s).replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1') + ')'; }
  function makePdf(img, pxW, pxH, heading, flate) {
    const f = (v) => v.toFixed(2);
    const W = 210 * PT, H = 297 * PT, size = DISC_MM * PT, x = (W - size) / 2, y = H - 40 * PT - size;
    const lines = [
      'BT /F1 13 Tf ' + (20 * PT).toFixed(2) + ' ' + (H - 22 * PT).toFixed(2) + ' Td ' + pdfText(heading) + ' Tj ET',
      'BT /F1 9 Tf ' + (20 * PT).toFixed(2) + ' ' + (32 * PT).toFixed(2) + ' Td ' + pdfText('Print at 100% / actual size (not "fit to page"). Cut along the dashed line: 114 mm across the sides, 124 mm across the corners.') + ' Tj ET',
      'BT /F1 9 Tf ' + (20 * PT).toFixed(2) + ' ' + (20 * PT).toFixed(2) + ' Td ' + pdfText('Check: the line below must measure exactly 5 cm.') + ' Tj ET',
      '0.6 w 0.17 0.17 0.2 RG ' + f(20 * PT) + ' ' + f(14 * PT) + ' m ' + f(70 * PT) + ' ' + f(14 * PT) + ' l S',
      f(20 * PT) + ' ' + f(12.5 * PT) + ' m ' + f(20 * PT) + ' ' + f(15.5 * PT) + ' l S ' + f(70 * PT) + ' ' + f(12.5 * PT) + ' m ' + f(70 * PT) + ' ' + f(15.5 * PT) + ' l S',
      'q ' + size.toFixed(3) + ' 0 0 ' + size.toFixed(3) + ' ' + x.toFixed(3) + ' ' + y.toFixed(3) + ' cm /Im0 Do Q',
    ].join('\n');
    const enc = new TextEncoder(), parts = [], offs = [];
    let len = 0;
    const push = (b) => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length; };
    const obj = (n, body) => { offs[n] = len; push(n + ' 0 obj\n'); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W.toFixed(2) + ' ' + H.toFixed(2) + '] /Resources << /Font << /F1 5 0 R >> /XObject << /Im0 6 0 R >> >> /Contents 4 0 R >>');
    obj(4, ['<< /Length ' + enc.encode(lines).length + ' >>\nstream\n', lines, '\nendstream']);
    obj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(6, ['<< /Type /XObject /Subtype /Image /Width ' + pxW + ' /Height ' + pxH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /' + (flate ? 'FlateDecode' : 'DCTDecode') + ' /Length ' + img.length + ' >>\nstream\n', img, '\nendstream']);
    const xref = len;
    let x2 = 'xref\n0 7\n0000000000 65535 f \n';
    for (let i = 1; i <= 6; i++) x2 += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    push(x2 + 'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }

  // render cfg at 600 dpi and wrap in an A4 PDF
  async function labelPdf(cfg, heading) {
    const mm = 600 / 25.4, px = Math.round(DISC_MM * mm);
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, px, px);
    draw(ctx, cfg, px / DISC_MM);
    if (typeof CompressionStream !== 'undefined') { // lossless: raw RGB, zlib-compressed
      const d = ctx.getImageData(0, 0, px, px).data, rgb = new Uint8Array(px * px * 3);
      for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
      const z = new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      return makePdf(z, px, px, heading, true);
    }
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.95));
    return makePdf(new Uint8Array(await blob.arrayBuffer()), px, px, heading, false);
  }

  const TimioLabel = { draw, labelPdf, makePdf, DISC_MM, ICONS: () => Object.keys(LABEL_ICONS), PAL };
  if (typeof module !== 'undefined') module.exports = TimioLabel; else root.TimioLabel = TimioLabel;
})(this);
