// Story mode, "رحلة الموزة": five worlds of six stages against robots. The
// sixth stage of each world is its boss. Each world has its own twist, and the
// later worlds open only at a high enough rank. Progress lives in the profile.
import { prof, save, level, RANKS } from './profile.js?v=62';

const N = (r) => Array(r).fill('normal');
export const WORLDS = [
  {
    id: 'jungle', name: 'الغابة', table: 'default', rank: 0, gift: 'gt1',
    twist: 'عالم التعليم: من غير شروط',
    boss: { name: 'القرد العجوز', hi: 'محدش بياخد موزة من غابتي وهو ماشي على رجليه!', bye: 'ماشي يا شاطر… خد المفتاح وروح النهر.' },
    stages: [
      { bots: ['easy', 'easy', 'easy'], rounds: N(1), beginner: true },
      { bots: ['easy', 'easy', 'easy'], rounds: N(2), beginner: true },
      { bots: ['easy', 'easy', 'medium'], rounds: N(2) },
      { bots: ['easy', 'medium', 'medium'], rounds: N(3) },
      { bots: ['medium', 'medium', 'medium'], rounds: ['normal', 'double', 'normal'] },
      { bots: ['medium', 'medium', 'boss'], rounds: N(3) },
    ],
  },
  {
    id: 'river', name: 'النهر', table: 'sea', rank: 1, gift: 'gt2', mods: { extra: { tornado: 2, swap: 2 } },
    twist: 'الكومة مليانة تورنيدو وSwap',
    boss: { name: 'التمساح', hi: 'محدش عدّى النهر وموزه معاه!', bye: 'آآآه سناني… عدّي يا عم، الصحرا مستنياك.' },
    stages: [
      { bots: ['easy', 'medium', 'medium'], rounds: N(2) },
      { bots: ['medium', 'medium', 'medium'], rounds: N(3) },
      { bots: ['medium', 'medium', 'medium'], rounds: ['normal', 'rush', 'normal'] },
      { bots: ['medium', 'medium', 'hard'], rounds: N(3) },
      { bots: ['medium', 'hard', 'hard'], rounds: ['normal', 'double', 'rush'] },
      { bots: ['medium', 'hard', 'boss'], rounds: ['normal', 'rush', 'normal', 'double'] },
    ],
  },
  {
    id: 'pharaoh', name: 'الفراعنة', table: 'sand', rank: 2, gift: 'gt3',
    twist: 'جولات عمياني: مش هتبُص على كروتك',
    boss: { name: 'أبو الهول', hi: 'عندي سؤال واحد… تقدر تكسب وإنت مش شايف؟', bye: 'جاوبت صح. اتفضل، الجليد ورا الهرم.' },
    stages: [
      { bots: ['medium', 'medium', 'medium'], rounds: ['normal', 'blind'] },
      { bots: ['medium', 'medium', 'medium'], rounds: ['blind', 'normal', 'blind'] },
      { bots: ['medium', 'medium', 'hard'], rounds: ['blind', 'blind', 'normal'] },
      { bots: ['medium', 'hard', 'hard'], rounds: ['blind', 'five+blind', 'normal'] },
      { bots: ['hard', 'hard', 'hard'], rounds: ['blind', 'blind', 'blind'] },
      { bots: ['hard', 'hard', 'boss'], rounds: ['blind', 'blind+double', 'normal', 'blind'] },
    ],
  },
  {
    id: 'ice', name: 'الجليد', table: 'sky', rank: 3, gift: 'gt4', mods: { freezeLeft: 5, extra: { freeze: 2, plus: 2 } },
    twist: 'التجميد بيقعد ٥ أدوار، والكومة فيها تجميد أكتر',
    boss: { name: 'الدب القطبي', hi: 'هنا كل حاجة بتتجمّد… حتى أعصابك!', bye: 'برررر… ذوّبتني. Vice City مستنياك.' },
    stages: [
      { bots: ['medium', 'medium', 'hard'], rounds: N(3) },
      { bots: ['medium', 'hard', 'hard'], rounds: ['normal', 'five', 'normal'] },
      { bots: ['hard', 'hard', 'hard'], rounds: N(3) },
      { bots: ['hard', 'hard', 'hard'], rounds: ['five', 'blind', 'double'] },
      { bots: ['hard', 'hard', 'hard'], rounds: ['normal', 'five+double', 'blind', 'normal'] },
      { bots: ['hard', 'hard', 'boss'], rounds: ['five', 'normal', 'blind', 'double'] },
    ],
  },
  {
    id: 'vice', name: 'Vice City', table: 'tvc', rank: 5, gift: 'bvc', timed: true, turnSecs: 10,
    twist: 'كل دور ١٠ ثواني بس',
    boss: { name: 'زعيم فايس سيتي', hi: 'دي مدينتي… وهنا الموز كله بتاعي.', bye: 'إنت مش لاعب عادي… خد مفتاح المدينة.' },
    stages: [
      { bots: ['hard', 'hard', 'hard'], rounds: N(3) },
      { bots: ['hard', 'hard', 'hard'], rounds: ['rush', 'normal', 'rush'] },
      { bots: ['hard', 'hard', 'boss'], rounds: ['normal', 'open', 'double'] },
      { bots: ['hard', 'boss', 'boss'], rounds: ['rush', 'blind', 'normal'] },
      { bots: ['boss', 'boss', 'boss'], rounds: ['normal', 'rush+double', 'blind', 'normal'] },
      { bots: ['hard', 'boss', 'boss'], rounds: ['rush', 'normal', 'blind', 'double', 'normal'] },
    ],
  },
];
// The hidden stage: it opens once all five map pieces are found.
export const SECRET = {
  id: 'king', name: 'ملك الغابة الحقيقي', table: 'night', gift: null,
  twist: 'كل حاجة مع بعض',
  boss: { name: 'ملك الغابة الحقيقي', hi: 'جمعت الخريطة كلها… وجيت لحد عندي. يلا نشوف.', bye: 'من النهارده… إنت الملك.' },
  stages: [{ bots: ['boss', 'boss', 'boss'], rounds: ['normal', 'blind', 'rush+double', 'five', 'blind+double'], mods: { freezeLeft: 4, extra: { tornado: 1, freeze: 1 } }, timed: true, turnSecs: 12 }],
};
export const STAGES_TOTAL = WORLDS.reduce((a, w) => a + w.stages.length, 0) + 1;
export const STARS_TOTAL = STAGES_TOTAL * 3;
export const SECRET_COINS = 2000;
export const ALL_STARS_COINS = 5000;

const S = () => { const P = prof(); if (!P.story) P.story = { stars: {}, pieces: [], allStars: false }; return P.story; };
export const sid = (w, i) => `${w}:${i}`;
export const starsOf = (w, i) => S().stars[sid(w, i)] || 0;
export const totalStars = () => Object.values(S().stars).reduce((a, n) => a + n, 0);
export const worldStars = (w) => WORLDS[w].stages.reduce((a, _, i) => a + starsOf(w, i), 0);
export const worldDone = (w) => starsOf(w, WORLDS[w].stages.length - 1) > 0;
export const hasPiece = (w) => S().pieces.includes(w);
export const secretOpen = () => WORLDS.every((_, w) => hasPiece(w));
export const secretDone = () => starsOf('k', 0) > 0;

// Why a world is still shut, or '' when it is open.
export function worldLock(w) {
  if (w > 0 && !worldDone(w - 1)) return `خلّص ${WORLDS[w - 1].name} الأول`;
  if (level().r < WORLDS[w].rank) return `محتاج رتبة ${RANKS[WORLDS[w].rank].name}`;
  return '';
}
export const stageOpen = (w, i) => !worldLock(w) && (i === 0 || starsOf(w, i - 1) > 0);

export function stageInfo(w, i) {
  if (w === 'k') return { world: SECRET, st: SECRET.stages[0], boss: true, title: SECRET.name };
  const W = WORLDS[w], st = W.stages[i];
  return { world: W, st, boss: i === W.stages.length - 1, title: `${W.name} ${['١', '٢', '٣', '٤', '٥', '٦'][i]}` };
}

// A finished stage: stars (win, a round at 5 or less, no wrong snap) and the rewards.
export function finishStage(w, i, { won, low5, clean }) {
  const got = won ? 1 + (low5 ? 1 : 0) + (clean ? 1 : 0) : 0;
  const key = w === 'k' ? sid('k', 0) : sid(w, i);
  const before = S().stars[key] || 0;
  const out = { won, stars: got, best: Math.max(before, got), coins: 0, piece: false, gift: null, first: false, secret: false, allStars: false };
  if (!won) return out;
  const P = prof();
  const tier = w === 'k' ? 6 : w + 1;
  if (!before) { out.first = true; out.coins += 30 + 15 * tier; }
  if (got > before) { out.coins += 15 * (got - before); S().stars[key] = got; }
  const boss = w === 'k' || i === WORLDS[w].stages.length - 1;
  if (boss && !before) {
    if (w === 'k') { out.secret = true; out.coins += SECRET_COINS; }
    else {
      if (!S().pieces.includes(w)) { S().pieces.push(w); out.piece = true; }
      const g = WORLDS[w].gift;
      if (g && !P.owned[g]) { P.owned[g] = true; out.gift = g; }
    }
  }
  if (!S().allStars && totalStars() >= STARS_TOTAL) { S().allStars = true; out.allStars = true; out.coins += ALL_STARS_COINS; }
  P.coins += out.coins;
  save();
  return out;
}
