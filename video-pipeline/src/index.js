#!/usr/bin/env node
// Tek komutla: data.json → TTS → ffprobe ölçümü → Canvas animasyonu → FFmpeg → output.mp4
//
//   node src/index.js [veri.json] [--out output/output.mp4] [--tts auto|edge|piper|say|espeak|silent]
//                     [--preview] [--fast]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TTS } from './tts/index.js';
import { buildTimeline } from './timeline.js';
import { Renderer, registerFonts } from './render.js';
import { encode } from './encode.js';
import { VIDEO } from './theme.js';
import { commandExists } from './util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const a = { data: path.join(ROOT, 'data.json'), out: null, preview: false, fast: false, tts: null };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--out' || v === '-o') a.out = argv[++i];
    else if (v === '--tts') a.tts = argv[++i];
    else if (v === '--preview') a.preview = true;
    else if (v === '--fast') a.fast = true;
    else if (!v.startsWith('-')) a.data = v;
  }
  return a;
}

function validate(d) {
  const errs = [];
  if (!d.title) errs.push('"title" eksik');
  if (!Array.isArray(d.scenes) || !d.scenes.length) errs.push('"scenes" boş olamaz');
  const ids = new Set((d.items || []).map((it, i) => String(it.id ?? i)));
  (d.items || []).forEach((it, i) => {
    if (typeof it.value !== 'number') errs.push(`items[${i}].value sayı olmalı`);
    if (!it.label) errs.push(`items[${i}].label eksik`);
  });
  (d.scenes || []).forEach((s, i) => {
    if (!s.narration) errs.push(`scenes[${i}].narration eksik`);
    if (s.reveal != null && !ids.has(String(s.reveal))) errs.push(`scenes[${i}].reveal "${s.reveal}" items içinde yok`);
  });
  if (errs.length) throw new Error('data.json geçersiz:\n  - ' + errs.join('\n  - '));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  for (const bin of ['ffmpeg', 'ffprobe']) {
    if (!(await commandExists(bin))) throw new Error(`${bin} bulunamadı. Lütfen FFmpeg kurun.`);
  }
  const data = JSON.parse(fs.readFileSync(args.data, 'utf8'));
  validate(data);
  if (args.tts) data.tts = { ...(data.tts || {}), provider: args.tts };

  const outPath = path.resolve(args.out || path.join(ROOT, 'output', 'output.mp4'));
  const workDir = path.join(path.dirname(outPath), '.work');
  fs.mkdirSync(workDir, { recursive: true });
  registerFonts(path.join(ROOT, 'fonts'));

  const t0 = Date.now();
  console.log(`\n▶ ${data.title}`);
  console.log('1) Seslendirme (TTS) + ffprobe ile süre ölçümü');
  const tts = new TTS(data.tts, path.join(ROOT, 'output', '.cache', 'tts'));
  const audioPath = path.join(workDir, 'narration.wav');
  const timeline = await buildTimeline(data, tts, audioPath);
  fs.writeFileSync(path.join(workDir, 'timeline.json'), JSON.stringify(timeline, null, 2));
  console.log(`   Toplam süre: ${timeline.duration.toFixed(2)} sn  (${timeline.totalFrames} kare @ ${VIDEO.fps} fps)`);

  const renderer = new Renderer(data, timeline);

  if (args.preview) {
    const dir = path.join(path.dirname(outPath), 'preview');
    fs.mkdirSync(dir, { recursive: true });
    for (const sc of timeline.scenes) {
      for (const [tag, f] of [['a', 0.35], ['b', 0.95]]) {
        renderer.draw(sc.start + sc.duration * f);
        fs.writeFileSync(path.join(dir, `scene${sc.index + 1}${tag}.png`), renderer.canvas.encodeSync('png'));
      }
    }
    console.log(`✔ Önizleme kareleri: ${dir}`);
    return;
  }

  console.log('2) Canvas render → FFmpeg (1080x1920, 60fps, H.264 + AAC)');
  await encode({
    renderer,
    totalFrames: timeline.totalFrames,
    audioPath,
    outPath,
    preset: args.fast ? 'veryfast' : 'medium',
    crf: args.fast ? 22 : 18,
  });
  console.log(`✔ Bitti: ${outPath}  (${((Date.now() - t0) / 1000).toFixed(1)} sn)`);
}

main().catch((e) => {
  console.error('\n✖ ' + (e.stack || e.message));
  process.exit(1);
});
