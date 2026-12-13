/* Draws a laid-out DOM subtree straight onto a canvas with the 2D API.
   No foreignObject, no html2canvas: only boxes, text and images, so it cannot hang on iOS Safari. */
const num = v => parseFloat(v) || 0;
const clear = c => !c || c === 'transparent' || /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)$/.test(c);
function rr(g, x, y, w, h, r) {   // r = [tl, tr, br, bl]
  const [a, b, c, d] = r.map(v => Math.max(0, Math.min(v, w / 2, h / 2)));
  g.beginPath(); g.moveTo(x + a, y); g.lineTo(x + w - b, y); g.arcTo(x + w, y, x + w, y + b, b); g.lineTo(x + w, y + h - c); g.arcTo(x + w, y + h, x + w - c, y + h, c);
  g.lineTo(x + d, y + h); g.arcTo(x, y + h, x, y + h - d, d); g.lineTo(x, y + a); g.arcTo(x, y, x + a, y, a); g.closePath();
}
const gradCols = bi => (bi && /gradient/.test(bi)) ? (bi.match(/rgba?\([^)]*\)/g) || []) : [];
const fillFor = (g, bg, bi, b) => { const cols = gradCols(bi).filter(c => !clear(c)); if (cols.length > 1) { const gr = g.createLinearGradient(b.x, 0, b.x + b.w, 0); cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c)); return gr; } return cols.length ? cols[0] : bg; };
const loadImg = (src, ms = 6000) => new Promise(ok => { const im = new Image(); const t = setTimeout(() => ok(null), ms); im.onload = () => { clearTimeout(t); ok(im); }; im.onerror = () => { clearTimeout(t); ok(null); }; im.src = src; });
const svgSrc = (el, cs) => { const r = el.getBoundingClientRect(); const s = new XMLSerializer().serializeToString(el).replace(/currentColor/g, cs.color);
  const withNs = /xmlns=/.test(s) ? s : s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(withNs.replace('<svg', `<svg width="${r.width}" height="${r.height}"`)); };

/** Collects what to draw (needs layout), loads images, then paints. root must be attached and laid out. */
export async function drawTree(root, g, scale, cancel = {}) {
  const R = root.getBoundingClientRect(); const jobs = [];
  const items = [];
  const walk = (el, alpha) => {
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.classList.contains('noex')) return;
    const o = alpha * (cs.opacity === '' ? 1 : num(cs.opacity)); const r = el.getBoundingClientRect(); const tag = el.tagName;
    const box = {x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height};
    const clips = cs.overflow !== 'visible' || cs.overflowX !== 'visible';
    items.push({k: 'box', box, cs: {bg: cs.backgroundColor, bi: cs.backgroundImage, rad: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(c => num(cs['border' + c + 'Radius'])), bw: ['Top', 'Right', 'Bottom', 'Left'].map(s => num(cs['border' + s + 'Width'])),
      bc: ['Top', 'Right', 'Bottom', 'Left'].map(s => cs['border' + s + 'Color']), bs: ['Top', 'Right', 'Bottom', 'Left'].map(s => cs['border' + s + 'Style'])}, o, clips});
    const pb = getComputedStyle(el, '::before');   // simple decorative bars (header stripe, calendar top)
    if (pb.content !== 'none' && pb.display === 'block' && pb.position !== 'absolute' && (!clear(pb.backgroundColor) || gradCols(pb.backgroundImage).length) && num(pb.height) > 0)
      items.push({k: 'box', box: {x: box.x + num(cs.borderLeftWidth), y: box.y + num(cs.borderTopWidth) + num(cs.paddingTop), w: box.w - num(cs.borderLeftWidth) - num(cs.borderRightWidth), h: num(pb.height)}, cs: {bg: pb.backgroundColor, bi: pb.backgroundImage, rad: [0, 0, 0, 0], bw: [0, 0, 0, 0], bc: [], bs: []}, o, clips: false}), items.push({k: 'end'});
    if (tag === 'IMG') { const it = {k: 'img', box, o, fit: cs.objectFit, rad: num(cs.borderTopLeftRadius), im: null}; items.push(it); jobs.push(loadImg(el.currentSrc || el.src).then(im => { it.im = im; })); }
    else if (tag === 'svg' || tag === 'SVG') { const it = {k: 'img', box, o, fit: 'fill', rad: 0, im: null}; items.push(it); jobs.push(loadImg(svgSrc(el, cs)).then(im => { it.im = im; })); }
    else if (tag === 'VIDEO' || tag === 'CANVAS' || tag === 'INPUT' || tag === 'SELECT') { /* nothing to paint */ }
    else for (const n of el.childNodes) {
      if (n.nodeType === 1) walk(n, o);
      else if (n.nodeType === 3 && n.textContent.trim()) {
        const f = `${cs.fontStyle === 'italic' ? 'italic ' : ''}${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; const up = cs.textTransform === 'uppercase';
        const re = /\S+/g; let m; const rg = document.createRange(); const words = [];
        while ((m = re.exec(n.textContent))) { rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const q = rg.getBoundingClientRect(); if (q.width) words.push({t: up ? m[0].toUpperCase() : m[0], x: q.left - R.left, y: q.top - R.top, w: q.width, h: q.height}); }
        items.push({k: 'txt', f, c: cs.color, o, words, ul: /underline/.test(cs.textDecorationLine)});
      }
    }
    items.push({k: 'end'});
  };
  walk(root, 1);
  await Promise.all(jobs); if (cancel.stop) throw new Error('abgebrochen');
  g.save(); g.scale(scale, scale);
  const stack = [];
  for (const it of items) {
    if (it.k === 'end') { if (stack.pop()) g.restore(); continue; }
    if (it.k === 'box') { const {box: b, cs: s} = it; g.globalAlpha = it.o;
      if (b.w > 0 && b.h > 0) {
        if (!clear(s.bg) || gradCols(s.bi).length) { g.fillStyle = fillFor(g, s.bg, s.bi, b); rr(g, b.x, b.y, b.w, b.h, s.rad); g.fill(); }
        const vis = s.bw.map((w, i) => w > 0 && s.bs[i] !== 'none' && !clear(s.bc[i]));
        if (vis.some(Boolean)) {
          const uni = s.bw.every(w => w === s.bw[0]) && s.bc.every(c => c === s.bc[0]) && s.bs.every(t => t === s.bs[0]);
          if (uni) { const w = s.bw[0]; g.strokeStyle = s.bc[0]; g.lineWidth = w; g.setLineDash(s.bs[0] === 'dashed' ? [w * 3, w * 2] : s.bs[0] === 'dotted' ? [w, w] : []);
            rr(g, b.x + w / 2, b.y + w / 2, b.w - w, b.h - w, s.rad.map(v => Math.max(0, v - w / 2))); g.stroke(); g.setLineDash([]); }
          else { g.save(); rr(g, b.x, b.y, b.w, b.h, s.rad); g.clip();
            const [t, r, bo, l] = s.bw; const side = (i, x, y, w, h) => { if (vis[i]) { g.fillStyle = s.bc[i]; g.fillRect(x, y, w, h); } };
            side(0, b.x, b.y, b.w, t); side(2, b.x, b.y + b.h - bo, b.w, bo); side(3, b.x, b.y, l, b.h); side(1, b.x + b.w - r, b.y, r, b.h); g.restore(); }
        }
      }
      if (it.clips) { g.save(); rr(g, b.x, b.y, b.w, b.h, s.rad); g.clip(); stack.push(true); } else stack.push(false);
      continue; }
    if (it.k === 'img') { const {box: b, im} = it; if (!im) continue; g.globalAlpha = it.o; g.save(); if (it.rad) { rr(g, b.x, b.y, b.w, b.h, [it.rad, it.rad, it.rad, it.rad]); g.clip(); }
      let dx = b.x, dy = b.y, dw = b.w, dh = b.h; const iw = im.naturalWidth || b.w, ih = im.naturalHeight || b.h;
      if (it.fit === 'cover' || it.fit === 'contain') { const k = (it.fit === 'cover' ? Math.max : Math.min)(b.w / iw, b.h / ih); dw = iw * k; dh = ih * k; dx = b.x + (b.w - dw) / 2; dy = b.y + (b.h - dh) / 2; }
      try { g.drawImage(im, dx, dy, dw, dh); } catch (e) {} g.restore(); continue; }
    if (it.k === 'txt') { g.globalAlpha = it.o; g.font = it.f; g.fillStyle = it.c; g.textBaseline = 'alphabetic';
      for (const w of it.words) { const mt = g.measureText(w.t); const asc = mt.fontBoundingBoxAscent ?? w.h * .8, des = mt.fontBoundingBoxDescent ?? w.h * .2; const y = w.y + (w.h - (asc + des)) / 2 + asc;
        g.fillText(w.t, w.x, y); if (it.ul) g.fillRect(w.x, y + 2, w.w, 1.5); } }
  }
  while (stack.length) if (stack.pop()) g.restore();
  g.restore(); g.globalAlpha = 1;
}
