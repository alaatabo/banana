// Player characters. Everyone starts with the girl or the boy for free; other
// characters are bought in the shop with bananas. Robots get a robot face.
export const CHARS = {
  girl: { name: 'البنت', price: 0, dances: ['girl', 'girl2'] },
  boy: { name: 'الولد', price: 0, dances: ['boy'] },
  monkey: { name: 'القرد الروش', price: 9000, dances: ['monkey'] },
  harry: { name: 'هاري', price: 18000, dances: ['harry'], sound: 'chars/harry-dance.mp3', rate: 1 },
  elking: { name: 'الكينج', price: 24000, dances: ['elking'] },
  star: { name: 'الماجيكو', price: 30000, dances: ['star'], legend: true, wide: true },
  // won only by beating the secret stage of Banana's Journey; never sold
  king: { name: 'ملك الغابة الحقيقي', price: 0, dances: ['king'], legend: true, exclusive: true, sound: 'chars/king-dance.mp3', rate: 1, noCrowd: true },
};
export const AVATAR_IDS = Object.keys(CHARS);
export const BOT_AVATARS = ['bot0', 'bot1', 'bot2', 'bot3'];

const BOT_COLORS = [
  { hi: '#fff3a0', mid: '#ffd23a', lo: '#c98a00', bg: '#2e6b4a' }, // yellow
  { hi: '#bfe6ff', mid: '#3d9cf0', lo: '#1c5aa8', bg: '#f4c542' }, // blue
  { hi: '#e7d0ff', mid: '#9b5cf0', lo: '#5d2aa8', bg: '#7fe3a0' }, // purple
  { hi: '#ffc4c4', mid: '#ef4b4b', lo: '#a01d1d', bg: '#7fd3f0' }, // red
];

function robot(i) {
  const c = BOT_COLORS[i % BOT_COLORS.length], g = 'rb' + i;
  return `<svg class="avf" viewBox="0 0 100 100" aria-hidden="true">
  <defs>
    <radialGradient id="${g}h" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="${c.hi}"/><stop offset=".55" stop-color="${c.mid}"/><stop offset="1" stop-color="${c.lo}"/></radialGradient>
    <linearGradient id="${g}v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#24323f"/><stop offset="1" stop-color="#0b1219"/></linearGradient>
    <radialGradient id="${g}e" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#9ff4ff"/><stop offset="1" stop-color="#19b8d8"/></radialGradient>
    <radialGradient id="${g}b" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="${c.bg}" stop-opacity=".9"/><stop offset="1" stop-color="#14251c"/></radialGradient>
  </defs>
  <rect width="100" height="100" fill="url(#${g}b)"/>
  <rect x="47" y="10" width="6" height="14" rx="3" fill="${c.lo}"/>
  <circle cx="50" cy="10" r="6.5" fill="url(#${g}h)" stroke="#2a1608" stroke-width="2"/>
  <rect x="9" y="42" width="12" height="22" rx="5" fill="${c.lo}" stroke="#2a1608" stroke-width="2.5"/>
  <rect x="79" y="42" width="12" height="22" rx="5" fill="${c.lo}" stroke="#2a1608" stroke-width="2.5"/>
  <rect x="17" y="22" width="66" height="60" rx="22" fill="url(#${g}h)" stroke="#2a1608" stroke-width="3"/>
  <path d="M27 30 Q 40 24 58 26" stroke="#fff" stroke-opacity=".7" stroke-width="4" fill="none" stroke-linecap="round"/>
  <rect x="25" y="38" width="50" height="28" rx="13" fill="url(#${g}v)" stroke="#2a1608" stroke-width="2.5"/>
  <circle cx="39" cy="51" r="6.5" fill="url(#${g}e)"/><circle cx="61" cy="51" r="6.5" fill="url(#${g}e)"/>
  <circle cx="37" cy="49" r="2" fill="#fff"/><circle cx="59" cy="49" r="2" fill="#fff"/>
  <path d="M40 73 h20" stroke="#2a1608" stroke-width="3" stroke-linecap="round"/>
  <path d="M44 73 v-3 M50 73 v-3 M56 73 v-3" stroke="#2a1608" stroke-width="2" stroke-linecap="round"/>
</svg>`;
}

export function avatarInner(id) {
  if (typeof id !== 'string') return null;
  const b = BOT_AVATARS.indexOf(id);
  if (b >= 0) return robot(b);
  // story bosses: "boss:monkey" -> chars/boss/monkey-head.webp
  if (/^boss:[a-z0-9-]+$/.test(id)) return `<img class="avf boss-av" src="chars/boss/${id.slice(5)}-head.webp" alt="" draggable="false">`;
  // an older version may still send its own picture ids: show the boy
  const c = CHARS[id] ? id : 'boy';
  return `<img class="avf" src="chars/${c}-head.webp" alt="" draggable="false">`;
}

export const isPlayerAvatar = (id) => AVATAR_IDS.includes(id);

// The whole character, dancing (a still picture that sways if it has no dance yet).
// The whole character, dancing. A dance is a video: the picture on top, its
// see-through mask below; dance.js joins the two on a canvas.
export const isLegend = (id) => !!(CHARS[id] && CHARS[id].legend);
export function dancerHTML(id, cls = '', any = false) {
  if (BOT_AVATARS.includes(id)) return `<div class="dancer robo ${cls}"><div class="avatar">${avatarInner(id)}</div></div>`;
  if (/^boss:[a-z0-9-]+$/.test(id)) return `<div class="dancer boss-d ${cls}"><img class="dance-still sway" src="chars/boss/${id.slice(5)}.webp" alt="" draggable="false"></div>`;
  const c = CHARS[id] ? id : 'boy';
  const ds = CHARS[c].dances || [];
  const d = any ? ds[Math.floor(Math.random() * ds.length)] : ds[0];
  if (CHARS[c].legend) cls += ' legend';
  if (CHARS[c].wide) cls += ' wide';
  return d
    ? `<div class="dancer ${cls}"><img class="dance-still" src="chars/${c}.webp" alt="" draggable="false"><canvas data-dance="chars/${d}-dance.mp4"${CHARS[c].sound ? ` data-sound="${CHARS[c].sound}"` : ''}${CHARS[c].rate ? ` data-rate="${CHARS[c].rate}"` : ''} aria-hidden="true"></canvas></div>`
    : `<div class="dancer sway ${cls}"><img src="chars/${c}.webp" alt="" draggable="false"></div>`;
}

// Next free robot colour at a table.
export function nextBotAvatar(used = []) {
  return BOT_AVATARS.find((x) => !used.includes(x)) || BOT_AVATARS[0];
}

// Frames: a ring drawn around a player's picture. Each frame picture is
// centred on its hole; k is its size compared with the picture.
export const FRAMES = {
  fb: { name: 'إطار الموزة', price: 0, src: 'gifts/frame-banana.webp', k: 2.469 },
  fm: { name: 'إطار القرد', price: 4000, src: 'gifts/frame-monkey.webp', k: 1.818 },
  fvc: { name: 'Vice City', price: 7000, story: 9, src: 'gifts/frame-vc.webp', k: 1.329, set: 'vc' },
  fpx: { name: 'بيكسل', price: 7000, src: 'gifts/frame-pixel.webp', k: 1.511, set: 'px' },
  fcl: { name: 'الأساسية', price: 0, src: 'gifts/frame-classic.webp', k: 1.304 },
  fsk: { name: 'سما', price: 0, src: 'gifts/frame-sky.webp', k: 1.257 },
  fsd: { name: 'رملي', price: 0, src: 'gifts/frame-sand.webp', k: 1.207 },
  fse: { name: 'بحر', price: 0, src: 'gifts/frame-sea.webp', k: 1.321 },
  fng: { name: 'ليل', price: 0, src: 'gifts/frame-night.webp', k: 1.273 },
  fpk: { name: 'بمبي', price: 0, src: 'gifts/frame-pink.webp', k: 1.243 },
  fps: { name: 'فلسطين', price: 0, src: 'gifts/frame-palestine.webp', k: 1.257 },
  fjg: { name: 'الغابة', price: 0, src: 'gifts/frame-jungle.webp', k: 1.18, story: 0 },
  frv: { name: 'النهر', price: 0, src: 'gifts/frame-river.webp', k: 1.382, story: 1 },
  fph: { name: 'الفراعنة', price: 0, src: 'gifts/frame-pharaoh.webp', k: 1.265, story: 2 },
  fic: { name: 'الجليد', price: 0, src: 'gifts/frame-ice.webp', k: 1.288, story: 3 },
  fst: { name: 'الملعب', price: 0, src: 'gifts/frame-stadium.webp', k: 1.273, story: 4 },
  fcv: { name: 'الكهف', price: 0, src: 'gifts/frame-cave.webp', k: 1.186, story: 5 },
  ffl: { name: 'الفلامنجو', price: 0, src: 'gifts/frame-flamingo.webp', k: 1.148, story: 6 },
  fvo: { name: 'البركان', price: 0, src: 'gifts/frame-volcano.webp', k: 1.273, story: 7 },
  fol: { name: 'بلاد الزيتون', price: 0, src: 'gifts/frame-olive.webp', k: 1.448, story: 8 },
};
export function frameHTML(fr) {
  const f = FRAMES[fr];
  if (!f) return '';
  return `<img class="frame" data-f="${fr}" src="${f.src}" alt="" draggable="false" style="width:${(f.k * 100).toFixed(1)}%;height:${(f.k * 100).toFixed(1)}%">`;
}
