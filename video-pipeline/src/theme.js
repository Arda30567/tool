// Tasarım dili: koyu mat arka plan + sıcak amber/altın/turuncu vurgular.
export const VIDEO = {
  width: 1080,
  height: 1920,
  fps: 60,
  sampleRate: 48000,
  breath: 0.3,        // her sahne: ses süresi + 0.3 sn nefes payı
  sentenceGap: 0.12,  // aynı sahnedeki cümleler arası küçük duraklama
  endHold: 0.6,       // videonun sonunda sessiz bekleme
};

export const COLORS = {
  bgTop: '#0B0D10',
  bgBottom: '#12161C',
  grid: 'rgba(255,255,255,0.035)',
  gridStrong: 'rgba(255,255,255,0.06)',

  amber: '#F59E0B',
  gold: '#FFB703',
  orange: '#D97706',
  amberDeep: '#B45309',

  text: '#F3F4F6',
  textDim: '#9CA3AF',
  textMuted: '#6B7280',

  track: 'rgba(255,255,255,0.05)',
  panel: 'rgba(18,22,28,0.92)',
  panelBorder: 'rgba(245,158,11,0.22)',
};

export const FONT = 'Inter';

export const LAYOUT = {
  margin: 72,
  progressH: 8,
  eyebrowY: 150,
  titleY: 196,
  titleSize: 76,
  titleLineH: 88,
  chartTop: 600,
  chartBottom: 1330,
  tickLabelY: 1372,
  subtitleCenterY: 1545,
  subtitleSize: 48,
  subtitleLineH: 62,
};
