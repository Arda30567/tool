# Dark Psikoloji – Manipülasyon Video Serisi (HyperFrames)

Dikey (1080x1920) kısa videolar; manipülasyon taktiklerini **tanıyıp korunmak** üzerine.

## Akış
1. Konu ver → hook + içerik + CTA içeren **seslendirme metni** yazılır.
2. Metni seslendir → ses dosyasını (mp3/wav/m4a) ver.
3. Ses transkript edilir (kelime zamanlamaları), animasyonlar sese senkronlanır, MP4 render edilir.

## Kurulum
```
npm install -g hyperframes   # v0.9.102 ile test edildi
hyperframes telemetry disable
```

Her video `videos/<konu-slug>/` klasöründe ayrı bir HyperFrames projesidir.
Render: `cd videos/<konu-slug> && npx hyperframes render`
