// eSpeak NG — her yerde çalışan, tamamen yerel ve hafif TTS (robotik ama güvenilir yedek).
// Kurulum: apt install espeak-ng  |  brew install espeak-ng  |  choco install espeak-ng
import { run, commandExists } from '../../util.js';

async function bin() {
  if (await commandExists('espeak-ng')) return 'espeak-ng';
  if (await commandExists('espeak')) return 'espeak';
  return null;
}

export default {
  name: 'espeak',
  ext: 'wav',
  isAvailable: async () => !!(await bin()),
  async synthesize(text, out, { voice, rate }) {
    await run(await bin(), ['-v', voice || 'tr', '-s', String(Math.round(175 * rate)), '-g', '2', '-w', out, text]);
  },
};
