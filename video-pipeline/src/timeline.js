// Sahne zaman çizelgesi: TTS üret → ffprobe ile ölç → sahne süresini sese eşitle → tek ses izi.
import fs from 'node:fs';
import { VIDEO } from './theme.js';
import { run, splitSentences } from './util.js';

export async function probeDuration(file) {
  const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const d = parseFloat(out.toString().trim());
  if (!Number.isFinite(d)) throw new Error(`ffprobe süre okuyamadı: ${file}`);
  return d;
}

/** Herhangi bir ses dosyasını 48 kHz mono s16le ham PCM'e çevir. */
async function toPCM(file) {
  return run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(VIDEO.sampleRate), '-f', 's16le', '-']);
}

/**
 * Her sahne için:
 *   cümleler → TTS klipleri → gerçek süreler (ffprobe)
 *   sahne süresi = Σ klip + cümle araları + 0.3 sn nefes  (kare sınırına yuvarlanır)
 * Ses klipleri, kare-hassas başlangıç örneklerine yerleştirilerek tek WAV izinde birleştirilir.
 */
export async function buildTimeline(data, tts, audioOut) {
  const { fps, sampleRate, breath, sentenceGap, endHold } = VIDEO;
  const spf = sampleRate / fps; // kare başına örnek (48000/60 = 800, tam sayı → kayma yok)
  const scenes = [];
  const clips = []; // { startSample, pcm }
  let frame = 0;

  for (let i = 0; i < data.scenes.length; i++) {
    const sc = data.scenes[i];
    const sentences = splitSentences(sc.narration || '');
    console.log(`  [${i + 1}/${data.scenes.length}] ${sentences.length} cümle`);
    const subs = [];
    let t = 0;
    for (let j = 0; j < sentences.length; j++) {
      const file = await tts.synthesize(sentences[j]);
      const dur = await probeDuration(file);
      const pcm = await toPCM(file);
      const startSample = Math.round((frame / fps + t) * sampleRate);
      // PCM'i ffprobe süresine tam oturt (kodlayıcı kenar farklarını temizle)
      const want = Math.round(dur * sampleRate) * 2;
      const fitted = Buffer.alloc(want);
      pcm.copy(fitted, 0, 0, Math.min(pcm.length, want));
      clips.push({ startSample, pcm: fitted });
      subs.push({ text: sentences[j], start: t, end: t + dur });
      t += dur + (j < sentences.length - 1 ? sentenceGap : 0);
    }
    const audioDur = t;
    const duration = audioDur + breath;
    const frames = Math.ceil(duration * fps);
    scenes.push({
      ...sc,
      index: i,
      subs,
      audioDur,
      startFrame: frame,
      frames,
      start: frame / fps,
      duration: frames / fps,
    });
    console.log(`      ses ${audioDur.toFixed(2)} sn → sahne ${(frames / fps).toFixed(2)} sn (${frames} kare)`);
    frame += frames;
  }

  const totalFrames = frame + Math.round(endHold * fps);
  const totalSamples = totalFrames * spf;
  const track = Buffer.alloc(totalSamples * 2);
  for (const c of clips) {
    // örtüşme olmaz ama güvenli olsun diye karıştırarak (toplayıp kırparak) yaz
    for (let k = 0; k < c.pcm.length; k += 2) {
      const pos = c.startSample * 2 + k;
      if (pos + 1 >= track.length) break;
      const v = track.readInt16LE(pos) + c.pcm.readInt16LE(k);
      track.writeInt16LE(Math.max(-32768, Math.min(32767, v)), pos);
    }
  }
  fs.writeFileSync(audioOut, wavHeader(track.length, sampleRate));
  fs.appendFileSync(audioOut, track);

  return { scenes, totalFrames, duration: totalFrames / fps };
}

function wavHeader(dataLen, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + dataLen, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(dataLen, 40);
  return h;
}
