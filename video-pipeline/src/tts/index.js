// Modüler TTS katmanı.
// Yeni bir sağlayıcı eklemek için: providers/ altına { name, isAvailable(), synthesize() }
// dışa aktaran bir dosya yazıp aşağıdaki PROVIDERS listesine ekleyin.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import edge from './providers/edge.js';
import piper from './providers/piper.js';
import say from './providers/say.js';
import espeak from './providers/espeak.js';
import silent from './providers/silent.js';

const PROVIDERS = { edge, piper, say, espeak, silent };
// "auto" modunda denenecek sıra (kaliteliden basite)
const AUTO_ORDER = ['edge', 'piper', 'say', 'espeak', 'silent'];

export class TTS {
  constructor(cfg = {}, cacheDir) {
    this.cfg = cfg;
    this.cacheDir = cacheDir;
    this.locked = null; // tüm video boyunca tek ses kullanılsın diye ilk başarılı sağlayıcı kilitlenir
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  candidates() {
    const wanted = (process.env.TTS_PROVIDER || this.cfg.provider || 'auto').toLowerCase();
    if (wanted === 'auto') return AUTO_ORDER;
    if (!PROVIDERS[wanted]) throw new Error(`Bilinmeyen TTS sağlayıcı: ${wanted}`);
    return [wanted];
  }

  opts(name) {
    const v = this.cfg.voice;
    return {
      voice: typeof v === 'string' ? v : v?.[name],
      rate: this.cfg.rate ?? 1.0,
      lang: this.cfg.lang ?? 'tr',
    };
  }

  /** Metni sese çevirir, dosya yolunu döndürür (önbellekli). */
  async synthesize(text) {
    const order = this.locked ? [this.locked] : this.candidates();
    let lastErr;
    for (const name of order) {
      const p = PROVIDERS[name];
      const o = this.opts(name);
      // anahtar: sağlayıcı + ses ayarları + metin + sağlayıcı kodu (parametre değişince önbellek yenilenir)
      const key = crypto.createHash('sha1').update(JSON.stringify([name, o, text, p.synthesize.toString()])).digest('hex').slice(0, 16);
      const out = path.join(this.cacheDir, `${name}-${key}.${p.ext}`);
      if (fs.existsSync(out) && fs.statSync(out).size > 0) {
        this.lock(name);
        return out;
      }
      if (!this.locked && !(await p.isAvailable(o))) continue;
      try {
        await p.synthesize(text, out, o);
        if (!fs.existsSync(out) || fs.statSync(out).size === 0) throw new Error('boş ses dosyası');
        this.lock(name);
        return out;
      } catch (e) {
        lastErr = e;
        try { fs.unlinkSync(out); } catch {}
        if (this.locked) throw e;
        console.warn(`  ! TTS "${name}" başarısız (${e.message.split('\n')[0]}), sıradakine geçiliyor…`);
      }
    }
    throw lastErr || new Error('Kullanılabilir TTS sağlayıcı bulunamadı');
  }

  lock(name) {
    if (!this.locked) {
      this.locked = name;
      console.log(`  🔊 TTS sağlayıcı: ${name}${this.opts(name).voice ? ` (${this.opts(name).voice})` : ''}`);
    }
  }
}
