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

  // cfg: { style: 'candy'|'pastel'|'colour'|'blank', title, subtitle, slots: [{icon, img}] x12 (index 0 = location 1), font }
  // draws the label into a square of side 114 mm * mm, starting at (ox, oy)
  function draw(ctx, cfg, mm, ox = 0, oy = 0) {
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
    // cut line
    ctx.save(); outline(ctx, C, mm); ctx.setLineDash([1.1 * mm, 0.8 * mm]); ctx.lineWidth = 0.25 * mm; ctx.strokeStyle = '#2B2B33'; ctx.stroke(); ctx.restore();
    ctx.restore();
  }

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
