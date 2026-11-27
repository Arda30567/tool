# Veri Görselleştirme Video Hattı

`data.json` → **TTS dış ses** → **ffprobe ile süre ölçümü** → **Canvas kare kare animasyon** → **FFmpeg** → `output/output.mp4`
(1080×1920, 60 fps, H.264 + AAC, dikey)

Hafif yapı: Node.js + `@napi-rs/canvas` (HTML5 Canvas API'si, tarayıcı gerekmez) + FFmpeg. Framework yok.

## Kurulum (bir kez)

```bash
cd video-pipeline
npm install
# Gereken: Node 18+, ffmpeg + ffprobe
# Önerilen TTS (doğal Türkçe ses, ücretsiz):  pip install edge-tts
# Tamamen çevrimdışı yedek:                    apt install espeak-ng  /  brew install espeak-ng
```

## Tek komutla video

```bash
npm run build                          # data.json → output/output.mp4
node src/index.js konular/kahve.json -o output/kahve.mp4   # başka bir veri dosyası
node src/index.js --tts espeak         # TTS sağlayıcısını zorla
node src/index.js --preview            # sadece PNG önizleme kareleri (hızlı kontrol)
node src/index.js --fast               # hızlı kodlama (taslak)
```

## data.json şeması

```jsonc
{
  "title": "Başlık",                       // üstte, otomatik küçülür (≤3 satır)
  "eyebrow": "KAYNAK • 2024",              // başlık üstü küçük amber etiket
  "source": "Kaynak: …",
  "unit": { "suffix": " milyon", "decimals": 1, "locale": "tr-TR" },   // değer biçimi (prefix de olabilir)
  "tts": {
    "provider": "auto",                    // auto | edge | piper | say | espeak | silent
    "voice": { "edge": "tr-TR-AhmetNeural", "espeak": "tr", "say": "Yelda", "piper": "/yol/model.onnx" },
    "rate": 1.0
  },
  "items": [ { "id": "IN", "label": "Hindistan", "value": 1450.9, "tag": "IN" } ],
  "scenes": [
    { "headline": "8,2 milyar", "caption": "…", "narration": "…" },   // büyük sayı kartı (sayı count-up yapar)
    { "reveal": "IN", "narration": "…" },                            // bu sahnede bu çubuk girer
    { "highlight": "IN", "headline": "%46", "caption": "…", "narration": "…" }  // kapanış
  ]
}
```

- Her `narration` cümlelere bölünür, her cümle ayrı seslendirilir ve **ffprobe** ile ölçülür.
  Sahne süresi = Σ cümle süresi + 0,12 sn cümle arası + **0,3 sn nefes payı** (kareye yuvarlanır).
  Ses klipleri kare-hassas örnek konumlarına yerleştirilir → ses/görüntü kayması olmaz.
- Alt yazı kutusu o an okunan cümleyi gösterir; sayı içeren kelimeler altın rengindedir.
- Çubuklar `easeOutCubic` ile büyür, değerler aynı eğriyle 0'dan sayar; her yeni sırada ölçek
  en büyük değere yumuşakça güncellenir, satırlar değere göre kayarak yeniden dizilir.
- 6'dan fazla öğede otomatik olarak kompakt düzen kullanılır (≈12 öğeye kadar okunaklı).

## TTS sağlayıcıları (`src/tts/providers/`)

| Sağlayıcı | Kalite | Gereken |
|---|---|---|
| `edge` | Doğal nöral ses (önerilen) | `pip install edge-tts` + internet |
| `piper` | Yerel nöral ses | `pip install piper-tts` + `.onnx` model |
| `say` | macOS yerleşik | macOS |
| `espeak` | Robotik, her yerde çalışır | `espeak-ng` |
| `silent` | Sessiz (test) | — |

`auto` bu sırayla dener; ilk başarılı olan tüm video için kilitlenir. Sesler `output/.cache/tts/`
altında önbelleğe alınır (yalnızca değişen cümleler yeniden üretilir).
Yeni sağlayıcı: `{ name, ext, isAvailable(), synthesize(text, out, opts) }` dışa aktaran bir dosya
yazıp `src/tts/index.js` içindeki listeye ekleyin.

## Dosyalar

```
src/index.js      orkestratör (CLI)
src/timeline.js   TTS → ffprobe → sahne süreleri → tek WAV ses izi
src/render.js     Canvas çizimi (arka plan, başlık, çubuklar, ölçek, alt yazı)
src/encode.js     ham RGBA kareleri FFmpeg'e akıtır
src/theme.js      renkler, ölçüler, fps
fonts/            Inter (SIL OFL 1.1)
```
