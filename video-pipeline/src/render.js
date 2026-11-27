// HTML5 Canvas API (Node: @napi-rs/canvas) ile kare kare çizim.
// Her kare yalnızca global zaman T'nin saf fonksiyonudur → deterministik, atlamasız render.
import path from 'node:path';
import fs from 'node:fs';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { VIDEO, COLORS, FONT, LAYOUT } from './theme.js';
import { clamp, lerp, easeOutCubic, easeInOutCubic, prog, formatValue, niceStep } from './util.js';

const W = VIDEO.width;
const H = VIDEO.height;
const L = LAYOUT;

export function registerFonts(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (/\.(otf|ttf)$/i.test(f)) GlobalFonts.registerFromPath(path.join(dir, f), FONT);
  }
}

const SLIDE = 0.5; // satır yeniden sıralama süresi (sn)
const font = (weight, size) => `${weight} ${size}px ${FONT}`;

function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, h / 2, w / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Satır sayısını artırmadan genişliği daraltarak satırları dengele (yetim kelime kalmasın). */
function wrapBalanced(ctx, text, maxW) {
  let lines = wrap(ctx, text, maxW);
  if (lines.length < 2) return lines;
  let lo = maxW * 0.4, hi = maxW;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (wrap(ctx, text, mid).length > lines.length) lo = mid; else hi = mid;
  }
  return wrap(ctx, text, hi);
}

function withSpacing(ctx, px, fn) {
  const had = 'letterSpacing' in ctx;
  if (had) ctx.letterSpacing = `${px}px`;
  fn();
  if (had) ctx.letterSpacing = '0px';
}

/** Başlıktaki ilk sayıyı 0'dan hedefe say (ör. "8,2 milyar", "%46"). */
function countUpText(text, p, locale) {
  const m = text.match(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/);
  if (!m) return text;
  const raw = m[0];
  const decimals = raw.includes(',') ? raw.split(',')[1].length : 0;
  const val = parseFloat(raw.replace(/\./g, '').replace(',', '.'));
  const shown = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(val * p);
  return text.slice(0, m.index) + shown + text.slice(m.index + raw.length);
}

export class Renderer {
  constructor(data, timeline) {
    this.data = data;
    this.tl = timeline;
    this.canvas = createCanvas(W, H);
    this.ctx = this.canvas.getContext('2d');
    this.bg = this.buildBackground();
    this.unit = data.unit || {};
    this.locale = this.unit.locale || 'tr-TR';
    this.items = data.items || [];
    this.byId = Object.fromEntries(this.items.map((it, i) => [String(it.id ?? i), it]));
    this.prepareChart();
  }

  // ---------- Statik arka plan (bir kez çizilir) ----------
  buildBackground() {
    const c = createCanvas(W, H);
    const g = c.getContext('2d');
    const lg = g.createLinearGradient(0, 0, W * 0.3, H);
    lg.addColorStop(0, COLORS.bgTop);
    lg.addColorStop(1, COLORS.bgBottom);
    g.fillStyle = lg;
    g.fillRect(0, 0, W, H);

    // ince grid
    const step = 60;
    g.lineWidth = 1;
    for (let x = 0; x <= W; x += step) {
      g.strokeStyle = x % (step * 4) === 0 ? COLORS.gridStrong : COLORS.grid;
      g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke();
    }
    for (let y = 0; y <= H; y += step) {
      g.strokeStyle = y % (step * 4) === 0 ? COLORS.gridStrong : COLORS.grid;
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke();
    }

    // çok hafif sıcak ışık (mat, neon değil)
    const glow = g.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.9);
    glow.addColorStop(0, 'rgba(245,158,11,0.07)');
    glow.addColorStop(1, 'rgba(245,158,11,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    // vinyet
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    return c;
  }

  // ---------- Grafik olay zamanları ----------
  prepareChart() {
    const visible = [];
    this.events = []; // her açılış anı: { id, t, grow, max, ranks }
    let max = 0;
    for (const sc of this.tl.scenes) {
      if (sc.reveal == null) continue;
      const id = String(sc.reveal);
      const it = this.byId[id];
      if (!it) throw new Error(`Sahne ${sc.index + 1}: "${id}" kimlikli öğe items içinde yok`);
      const prevRanks = this.events.length ? this.events[this.events.length - 1].ranks : {};
      visible.push(id);
      max = Math.max(max, it.value);
      const ranks = {};
      [...visible].sort((a, b) => this.byId[b].value - this.byId[a].value).forEach((v, i) => (ranks[v] = i));
      // Mevcut satırlar yer değiştirecekse önce kayarak yer açılır, yeni çubuk sonra girer (çakışma olmaz)
      const shifts = Object.keys(prevRanks).some((k) => prevRanks[k] !== ranks[k]);
      const t = sc.start + 0.1;
      this.events.push({
        id,
        t,                                   // kayma başlangıcı
        appear: t + (shifts ? SLIDE : 0),    // yeni çubuğun girişi + büyüme + count-up başlangıcı
        grow: clamp(sc.duration * 0.55, 0.9, 1.8),
        max,
        ranks,
      });
    }
    this.firstRevealT = this.events.length ? this.events[0].appear : Infinity;
    const n = Math.max(1, this.items.length);
    this.slotH = (L.chartBottom - L.chartTop) / n;
    this.stacked = this.slotH >= 118;
  }

  sceneAt(T) {
    const s = this.tl.scenes;
    for (let i = s.length - 1; i >= 0; i--) if (T >= s[i].start) return s[i];
    return s[0];
  }

  /** Ölçek: her yeni sıra geldiğinde en büyük değere easeOutCubic ile yumuşak geçiş. */
  scaleAt(T) {
    let s = this.events.length ? this.events[0].max : 1;
    for (const e of this.events) {
      if (T < e.appear) break;
      s = lerp(s, e.max, easeOutCubic((T - e.appear) / e.grow));
    }
    return s;
  }

  slotY(rank) {
    return L.chartTop + rank * this.slotH;
  }

  // ---------- Kare çizimi ----------
  draw(T) {
    const ctx = this.ctx;
    ctx.drawImage(this.bg, 0, 0);
    const scene = this.sceneAt(T);
    const local = T - scene.start;

    this.drawProgress(T);
    this.drawHeader(T);

    // Başlık kartı varken grafik soluklaşır
    const cardOn = scene.headline ? easeOutCubic(prog(local, 0.05, 0.5)) : 0;
    const hasBars = T >= this.firstRevealT;
    if (hasBars) {
      ctx.save();
      ctx.globalAlpha = lerp(1, 0.22, cardOn);
      this.drawChart(T, scene, local);
      ctx.restore();
    }
    if (scene.headline) this.drawHeadline(scene, local, hasBars);
    this.drawSubtitle(scene, local);
    return ctx;
  }

  drawProgress(T) {
    const ctx = this.ctx;
    const w = W * clamp(T / this.tl.duration);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 0, W, L.progressH);
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, COLORS.orange);
    g.addColorStop(1, COLORS.gold);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, L.progressH);
  }

  drawHeader(T) {
    const ctx = this.ctx;
    const d = this.data;
    const m = L.margin;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    // eyebrow
    const a0 = easeOutCubic(prog(T, 0.05, 0.6));
    ctx.save();
    ctx.globalAlpha = a0;
    ctx.fillStyle = COLORS.amber;
    roundRect(ctx, m, L.eyebrowY - 26, 44 * a0, 8, 4);
    ctx.fill();
    ctx.font = font(700, 30);
    withSpacing(ctx, 4, () => ctx.fillText((d.eyebrow || '').toUpperCase(), m + 60, L.eyebrowY - 14));
    ctx.restore();

    // başlık (otomatik küçülen, en fazla 3 satır)
    let size = L.titleSize;
    let lines;
    for (; size >= 48; size -= 4) {
      ctx.font = font(800, size);
      lines = wrap(ctx, d.title || '', W - m * 2);
      if (lines.length <= 3) break;
    }
    const lh = size * 1.16;
    lines.forEach((line, i) => {
      const p = easeOutCubic(prog(T, 0.15 + i * 0.12, 0.7));
      ctx.save();
      ctx.globalAlpha = p;
      ctx.fillStyle = COLORS.text;
      ctx.font = font(800, size);
      ctx.fillText(line, m, L.titleY + size + i * lh + (1 - p) * 28);
      ctx.restore();
    });
    this.headerBottom = L.titleY + size + (lines.length - 1) * lh;

    // kaynak
    if (d.source) {
      const p = easeOutCubic(prog(T, 0.5, 0.7));
      ctx.save();
      ctx.globalAlpha = p;
      ctx.fillStyle = COLORS.textDim;
      ctx.font = font(500, 30);
      ctx.fillText(d.source, m, this.headerBottom + 58);
      ctx.restore();
    }
  }

  drawChart(T, scene, local) {
    const ctx = this.ctx;
    const m = L.margin;
    const scale = this.scaleAt(T);
    const chartIn = easeOutCubic(prog(T, this.firstRevealT - 0.15, 0.5));

    // geometri
    const st = this.stacked;
    const labelColW = st ? 0 : 300;
    const valueColW = st ? 0 : 230;
    const x0 = m + labelColW;
    const barMaxW = W - m * 2 - labelColW - valueColW;
    const barH = st ? Math.min(58, this.slotH - 82) : Math.min(64, this.slotH * 0.62);
    const barOffset = st ? 66 : (this.slotH - barH) / 2;

    // dinamik eksen çizgileri
    ctx.save();
    ctx.globalAlpha *= chartIn;
    const step = niceStep(scale, 4);
    ctx.font = font(600, 26);
    ctx.textAlign = 'center';
    for (let v = 0; v <= scale * 1.001; v += step) {
      const x = x0 + (v / scale) * barMaxW;
      ctx.strokeStyle = v === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 2;
      ctx.setLineDash(v === 0 ? [] : [6, 10]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, L.chartTop - 10);
      ctx.lineTo(Math.round(x) + 0.5, L.chartBottom);
      ctx.stroke();
      // kenara çok yakın etiketleri gizle (çakışma olmasın)
      const edgeFade = clamp((x0 + barMaxW + 30 - x) / 60);
      ctx.fillStyle = `rgba(156,163,175,${0.85 * edgeFade})`;
      ctx.fillText(formatValue(v, { ...this.unit, decimals: 0, suffix: '' }), x, L.tickLabelY);
    }
    ctx.setLineDash([]);
    ctx.restore();

    // aktif (vurgulanan) öğe
    const activeId = scene.reveal != null ? String(scene.reveal) : scene.highlight != null ? String(scene.highlight) : null;

    for (let ei = 0; ei < this.events.length; ei++) {
      const ev = this.events[ei];
      if (T < ev.t) break;
      if (T < ev.appear) continue;
      const id = ev.id;
      const it = this.byId[id];

      // satır konumu: her olayda sıraya göre kayarak yeniden diz
      let y = this.slotY(ev.ranks[id]);
      let rank = ev.ranks[id];
      for (let k = ei + 1; k < this.events.length; k++) {
        const e2 = this.events[k];
        if (T < e2.t) break;
        y = lerp(y, this.slotY(e2.ranks[id]), easeInOutCubic((T - e2.t) / SLIDE));
        rank = e2.ranks[id];
      }

      const p = easeOutCubic((T - ev.appear) / ev.grow); // büyüme + count-up (senkron)
      const enter = easeOutCubic((T - ev.appear) / 0.4);
      const hl = activeId === id ? easeOutCubic(prog(local, 0, 0.35)) : 0;
      const value = it.value * p;
      const bw = Math.max(barH, (value / scale) * barMaxW);
      const by = y + barOffset;
      const dx = (1 - enter) * 40;

      ctx.save();
      ctx.globalAlpha *= enter;
      ctx.translate(dx, 0);

      // iz (track)
      ctx.fillStyle = COLORS.track;
      roundRect(ctx, x0, by, barMaxW, barH, barH / 2.6);
      ctx.fill();

      // çubuk: pasif = turuncu/derin amber, aktif = altın
      const g1 = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
      g1.addColorStop(0, COLORS.amberDeep);
      g1.addColorStop(1, COLORS.orange);
      ctx.fillStyle = g1;
      ctx.globalAlpha *= 0.9;
      roundRect(ctx, x0, by, bw, barH, barH / 2.6);
      ctx.fill();
      ctx.globalAlpha /= 0.9;
      if (hl > 0) {
        ctx.save();
        ctx.globalAlpha *= hl;
        const g2 = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
        g2.addColorStop(0, COLORS.amber);
        g2.addColorStop(1, COLORS.gold);
        ctx.fillStyle = g2;
        ctx.shadowColor = 'rgba(245,158,11,0.35)';
        ctx.shadowBlur = 24;
        roundRect(ctx, x0, by, bw, barH, barH / 2.6);
        ctx.fill();
        ctx.restore();
      }
      // üst kenar parlaklığı (mat derinlik)
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      roundRect(ctx, x0 + 6, by + 4, Math.max(0, bw - 12), Math.max(2, barH * 0.18), barH * 0.09);
      ctx.fill();

      const valueText = formatValue(value, this.unit);
      const valueColor = hl > 0.5 ? COLORS.gold : COLORS.text;
      ctx.textBaseline = 'alphabetic';

      if (st) {
        // [rozet] [etiket] .............. [değer]
        const ly = y + 46;
        ctx.fillStyle = hl > 0.5 ? 'rgba(255,183,3,0.18)' : 'rgba(245,158,11,0.10)';
        roundRect(ctx, x0, y + 4, 54, 54, 14);
        ctx.fill();
        ctx.fillStyle = hl > 0.5 ? COLORS.gold : COLORS.amber;
        ctx.font = font(800, 30);
        ctx.textAlign = 'center';
        ctx.fillText(String(rank + 1), x0 + 27, y + 42);

        let lx = x0 + 74;
        if (it.tag) {
          ctx.font = font(700, 22);
          const tw = ctx.measureText(it.tag).width + 22;
          ctx.strokeStyle = 'rgba(245,158,11,0.45)';
          ctx.lineWidth = 2;
          roundRect(ctx, lx, y + 15, tw, 34, 9);
          ctx.stroke();
          ctx.fillStyle = COLORS.amber;
          ctx.fillText(it.tag, lx + tw / 2, y + 40);
          lx += tw + 16;
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = COLORS.text;
        ctx.font = font(700, 44);
        ctx.fillText(it.label, lx, ly);

        ctx.textAlign = 'right';
        ctx.fillStyle = valueColor;
        ctx.font = font(800, 44);
        ctx.fillText(valueText, x0 + barMaxW, ly);
      } else {
        // kompakt: etiket solda, değer çubuğun sağında
        const fs = Math.round(clamp(barH * 0.62, 24, 38));
        const cy = by + barH / 2 + fs * 0.36;
        ctx.textAlign = 'right';
        ctx.fillStyle = COLORS.text;
        ctx.font = font(700, fs);
        ctx.fillText(it.label, x0 - 20, cy);
        ctx.textAlign = 'left';
        ctx.fillStyle = valueColor;
        ctx.font = font(800, fs);
        ctx.fillText(valueText, x0 + bw + 16, cy);
      }
      ctx.restore();
    }
  }

  drawHeadline(scene, local, overChart) {
    const ctx = this.ctx;
    const p = easeOutCubic(prog(local, 0.05, 0.6));
    const out = 1 - easeOutCubic(prog(local, scene.duration - 0.25, 0.25));
    const isLast = scene.index === this.tl.scenes.length - 1;
    const a = p * (isLast ? 1 : out);
    if (a <= 0) return;

    const cy = (L.chartTop + L.chartBottom) / 2;
    const countP = easeOutCubic(prog(local, 0.1, 1.3));
    const text = countUpText(scene.headline, countP, this.locale);

    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(W / 2, cy);
    const s = lerp(0.92, 1, p);
    ctx.scale(s, s);

    let size = 168;
    ctx.font = font(900, size);
    while (ctx.measureText(scene.headline).width > W - L.margin * 2 - 80 && size > 80) {
      size -= 8;
      ctx.font = font(900, size);
    }
    ctx.font = font(500, 40);
    const capLines = scene.caption ? wrapBalanced(ctx, scene.caption, W - L.margin * 2 - 80) : [];
    const boxH = size + 74 + capLines.length * 54 + 40;

    if (overChart) {
      ctx.fillStyle = 'rgba(18,22,28,0.97)';
      roundRect(ctx, -(W - L.margin * 2) / 2, -boxH / 2, W - L.margin * 2, boxH, 36);
      ctx.fill();
      ctx.strokeStyle = COLORS.panelBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const g = ctx.createLinearGradient(0, -boxH / 2, 0, -boxH / 2 + size + 40);
    g.addColorStop(0, COLORS.gold);
    g.addColorStop(1, COLORS.amber);
    ctx.fillStyle = g;
    ctx.font = font(900, size);
    const hy = -boxH / 2 + 30 + size * 0.86;
    ctx.fillText(text, 0, hy);

    ctx.fillStyle = COLORS.textDim;
    ctx.font = font(500, 40);
    capLines.forEach((l, i) => ctx.fillText(l, 0, hy + 84 + i * 54));
    ctx.restore();
  }

  drawSubtitle(scene, local) {
    const subs = scene.subs;
    if (!subs.length) return;
    let idx = 0;
    for (let i = 0; i < subs.length; i++) if (local >= subs[i].start) idx = i;
    const sub = subs[idx];
    const ctx = this.ctx;
    const maxTextW = W - L.margin * 2 - 96;

    let size = L.subtitleSize;
    let lines;
    for (; size >= 34; size -= 4) {
      ctx.font = font(700, size);
      lines = wrapBalanced(ctx, sub.text, maxTextW);
      if (lines.length <= 3) break;
    }
    const lh = size * 1.3;
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = Math.min(W - L.margin * 2, textW + 96);
    const boxH = lines.length * lh + 56;

    const p = easeOutCubic(prog(local, sub.start, 0.22));
    ctx.save();
    ctx.globalAlpha = p;
    ctx.translate(W / 2, L.subtitleCenterY + (1 - p) * 14);

    ctx.fillStyle = COLORS.panel;
    roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 28);
    ctx.fill();
    ctx.strokeStyle = COLORS.panelBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    // üstte küçük amber vurgu
    ctx.fillStyle = COLORS.amber;
    roundRect(ctx, -36, -boxH / 2 - 3, 72, 6, 3);
    ctx.fill();

    // sözcük sözcük çiz: sayı içerenler altın rengi
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = font(700, size);
    const space = ctx.measureText(' ').width;
    lines.forEach((line, i) => {
      const lw = ctx.measureText(line).width;
      let x = -lw / 2;
      const y = -boxH / 2 + 28 + size * 0.95 + i * lh;
      for (const w of line.split(' ')) {
        ctx.fillStyle = /\d/.test(w) ? COLORS.gold : COLORS.text;
        ctx.fillText(w, x, y);
        x += ctx.measureText(w).width + space;
      }
    });
    ctx.restore();
  }
}
