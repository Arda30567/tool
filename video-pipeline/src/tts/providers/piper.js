// Piper — tamamen yerel nöral TTS (https://github.com/rhasspy/piper).
// Kurulum: pip install piper-tts  +  bir ses modeli (.onnx), ör. tr_TR-dfki-medium.onnx
// Model yolu: data.json → tts.voice.piper  veya  PIPER_MODEL ortam değişkeni.
import fs from 'node:fs';
import { run, commandExists } from '../../util.js';

const model = (voice) => voice || process.env.PIPER_MODEL;

export default {
  name: 'piper',
  ext: 'wav',
  async isAvailable({ voice }) {
    const m = model(voice);
    return !!m && fs.existsSync(m) && (await commandExists('piper'));
  },
  async synthesize(text, out, { voice, rate }) {
    await run('piper', ['--model', model(voice), '--length_scale', String(1 / rate), '--output_file', out], { input: text });
  },
};
