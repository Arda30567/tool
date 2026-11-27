// Microsoft Edge çevrimiçi TTS (ücretsiz, doğal Türkçe sesler).
// Kurulum: pip install edge-tts   — Sesler: tr-TR-AhmetNeural, tr-TR-EmelNeural
import { run, commandExists } from '../../util.js';

export default {
  name: 'edge',
  ext: 'mp3',
  isAvailable: () => commandExists('edge-tts'),
  async synthesize(text, out, { voice, rate }) {
    const pct = Math.round((rate - 1) * 100);
    const args = [
      '--voice', voice || 'tr-TR-AhmetNeural',
      `--rate=${pct >= 0 ? '+' : ''}${pct}%`,
      '--text', text,
      '--write-media', out,
    ];
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    if (proxy) args.push('--proxy', proxy);
    await run('edge-tts', args);
  },
};
