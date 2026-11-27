import { spawn } from 'node:child_process';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInOutCubic = (t) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** 0..1 ilerleme: start anından itibaren dur saniyede */
export const prog = (t, start, dur) => clamp((t - start) / dur);

/** Komut çalıştır, stdout'u Buffer olarak döndür. */
export function run(cmd, args, { input, quiet = true } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => { err += d; if (!quiet) process.stderr.write(d); });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`${cmd} çıkış kodu ${code}\n${err.slice(-2000)}`));
    });
    if (input != null) p.stdin.end(input); else p.stdin.end();
  });
}

export async function commandExists(cmd) {
  try {
    await run('sh', ['-c', `command -v ${cmd}`]);
    return true;
  } catch {
    return false;
  }
}

/** Ondalık sayılarda bölmeden cümlelere ayır ("1.5" bölünmez, ". " bölünür). */
export function splitSentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…])\s+(?=\S)/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function formatValue(v, unit = {}) {
  const { decimals = 0, prefix = '', suffix = '', locale = 'tr-TR' } = unit;
  const s = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(v);
  return `${prefix}${s}${suffix}`;
}

/** Eksen için "güzel" adım: 1, 2, 2.5, 5 × 10^n */
export function niceStep(max, targetTicks = 4) {
  const raw = max / targetTicks;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * pow;
}
