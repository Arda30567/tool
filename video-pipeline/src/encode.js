// Ham RGBA kareleri FFmpeg'e boru (pipe) ile akıt, ses iziyle birleştirip H.264/AAC MP4 üret.
import { spawn } from 'node:child_process';
import { VIDEO } from './theme.js';

export async function encode({ renderer, totalFrames, audioPath, outPath, preset = 'medium', crf = 18 }) {
  const { width, height, fps } = VIDEO;
  const args = [
    '-y', '-v', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0',
    '-i', audioPath,
    '-map', '0:v', '-map', '1:a',
    '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p',
    '-profile:v', 'high', '-r', String(fps), '-g', String(fps * 2),
    '-c:a', 'aac', '-b:a', '192k', '-ar', String(VIDEO.sampleRate),
    '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-movflags', '+faststart',
    outPath,
  ];
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (d) => (err += d));
  const done = new Promise((res, rej) => {
    ff.on('error', rej);
    ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg hata (${c}):\n${err.slice(-3000)}`))));
  });

  const t0 = Date.now();
  let lastPct = -1;
  for (let f = 0; f < totalFrames; f++) {
    renderer.draw(f / fps);
    // canvas.data(): ham RGBA yüzey (getImageData native bellek sızdırır). Kopyala → pipe güvenli.
    const buf = Buffer.from(renderer.canvas.data());
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    const pct = Math.floor(((f + 1) / totalFrames) * 100);
    if (pct % 5 === 0 && pct !== lastPct) {
      lastPct = pct;
      const el = (Date.now() - t0) / 1000;
      process.stdout.write(`\r  🎞  ${String(pct).padStart(3)}%  kare ${f + 1}/${totalFrames}  (${((f + 1) / el).toFixed(1)} fps)   `);
    }
  }
  ff.stdin.end();
  await done;
  process.stdout.write('\n');
}
