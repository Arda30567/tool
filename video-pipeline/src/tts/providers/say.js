// macOS yerleşik "say" komutu (Türkçe ses: Yelda).
import { run, commandExists } from '../../util.js';

export default {
  name: 'say',
  ext: 'aiff',
  isAvailable: () => process.platform === 'darwin' && commandExists('say'),
  async synthesize(text, out, { voice, rate }) {
    await run('say', ['-v', voice || 'Yelda', '-r', String(Math.round(180 * rate)), '-o', out, text]);
  },
};
