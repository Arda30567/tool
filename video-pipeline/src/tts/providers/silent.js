// Son çare / test: sessiz ses üretir (süre metin uzunluğundan tahmin edilir).
// Hiç TTS kurulu değilken bile pipeline'ın uçtan uca çalışmasını sağlar.
import { run } from '../../util.js';

export default {
  name: 'silent',
  ext: 'wav',
  isAvailable: async () => true,
  async synthesize(text, out, { rate }) {
    const dur = Math.max(1, text.length / (14 * rate));
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', dur.toFixed(3), out]);
  },
};
