// Story mode, "رحلة الموزة": 10 worlds x 10 chapters x 10 stages = 1000 stages,
// then one secret stage. Everything gets harder the further you go: more rounds
// (1 -> 7), harder kinds (blind, double…), smarter robots, shorter turns, and a
// stricter goal to pass (late stages: win without losing a single round).
// Stars: ★ pass the stage · ★★ and ★★★ two extra challenges of that stage.
import { prof, save, level, RANKS } from './profile.js?v=67';

export const PER_WORLD = 100, PER_CHAPTER = 10;
export const WORLDS = [
  { id: 'jungle', name: 'الغابة', table: 'default', gift: 'gt1', kinds: ['normal'], twist: 'البداية: اتعلّم وكسّب',
    boss: { img: 'monkey', name: 'القرد العجوز', hi: 'محدش بياخد موزة من غابتي وهو ماشي على رجليه!', bye: 'ماشي يا شاطر… خد المفتاح وروح النهر.' },
    minions: ['الشمبانزي الغلس', 'الببغاء الرغاي', 'الثعبان الكسلان'] },
  { id: 'river', name: 'النهر', table: 'sea', gift: 'gt2', kinds: ['rush', 'double'], mods: { extra: { tornado: 2, swap: 2 } }, twist: 'الكومة مليانة تورنيدو وSwap',
    boss: { img: 'croc', name: 'التمساح', hi: 'محدش عدّى النهر وموزه معاه!', bye: 'آآآه سناني… عدّي يا عم، الصحرا مستنياك.' },
    minions: ['فرس النهر', 'الضفدع النطاط', 'البجعة الحشرية'] },
  { id: 'pharaoh', name: 'الفراعنة', table: 'sand', gift: 'bpha', kinds: ['blind', 'blind', 'five'], twist: 'جولات عمياني كتير',
    boss: { img: 'sphinx', name: 'أبو الهول', hi: 'عندي سؤال واحد… تقدر تكسب وإنت مش شايف؟', bye: 'جاوبت صح. اتفضل، الجليد ورا الهرم.' },
    minions: ['المومياء', 'الجعران الدهبي', 'القط الفرعوني'] },
  { id: 'ice', name: 'الجليد', table: 'sky', gift: 'bice', kinds: ['five', 'double', 'blind'], mods: { freezeLeft: 5, extra: { freeze: 2, plus: 2 } }, twist: 'التجميد بيقعد ٥ أدوار',
    boss: { img: 'bear', name: 'الدب القطبي', hi: 'هنا كل حاجة بتتجمّد… حتى أعصابك!', bye: 'برررر… ذوّبتني. روح الملعب.' },
    minions: ['البطريق', 'الفقمة', 'الذيب الأبيض'] },
  { id: 'stadium', name: 'الملعب', table: 'gt1', gift: 'bball', kinds: ['double', 'rush', 'open'], twist: 'جولات دابل: كل غلطة بتتحسب مرتين',
    boss: { img: 'rhino', name: 'الكابتن', hi: 'ده ملعبي… والماتش ده محسوم قبل ما يبدأ.', bye: 'جول في الدقيقة ٩٠… برافو عليك.' },
    minions: ['الحكم', 'الحارس', 'المهاجم'] },
  { id: 'cave', name: 'الكهف المظلم', table: 'night', gift: 'gt3', kinds: ['blind', 'five+blind', 'blind+double'], mods: { extra: { curse: 2 } }, twist: 'ضلمة: عمياني وكروت لعنة أكتر',
    boss: { img: 'bat', name: 'الخفاش العملاق', hi: 'في الضلمة… أنا بس اللي شايف.', bye: 'النور وجع عينيا… اطلع من هنا.' },
    minions: ['العنكبوت', 'العقرب', 'الخلد'] },
  { id: 'island', name: 'جزيرة الفلامنجو', table: 'pink', gift: 'gt4', kinds: ['rush', 'rush+double', 'open'], twist: 'Rush: كروت أقل ووقت أقل',
    boss: { img: 'flamingo', name: 'ملكة الفلامنجو', hi: 'على جزيرتي، اللي بيتأخر بيغرق.', bye: 'رجلي الاتنين بتترعش… مبروك.' },
    minions: ['السلطعون', 'الطوقان', 'القرش'] },
  { id: 'volcano', name: 'البركان', table: 'gt5', gift: 'gt5', kinds: ['double', 'blind+double', 'five+double'], mods: { extra: { tornado: 2, curse: 1 } }, twist: 'الأرض نار: دابل وتورنيدو',
    boss: { img: 'dragon', name: 'تنين البركان', hi: 'هحرق كروتك قبل ما تلمسها!', bye: 'النار طفت… إنت أسخن مني.' },
    minions: ['السمندل', 'الجاموس الناري', 'النسر'] },
  { id: 'olive', name: 'بلاد الزيتون', table: 'palestine', gift: 'gt6', kinds: ['blind', 'double', 'five', 'rush'], mods: { freezeLeft: 4, extra: { guard: 1, copy: 1 } }, twist: 'كل حاجة متلخبطة',
    boss: { img: 'owl', name: 'حارس الزيتون', hi: 'الشجرة دي عمرها ألف سنة… وأنا كمان.', bye: 'إنت تستاهل. الطريق لفايس سيتي مفتوح.' },
    minions: ['الحصان العربي', 'الصقر', 'الغزال'] },
  { id: 'vice', name: 'Vice City', table: 'tvc', gift: 'bvc', kinds: ['blind+double', 'rush+double', 'five+blind', 'blind'], mods: { freezeLeft: 5, extra: { tornado: 1, curse: 1, freeze: 1 } }, twist: 'المدينة الأخيرة: كل الصعب مع بعض',
    boss: { img: 'gorilla', name: 'زعيم فايس سيتي', hi: 'دي مدينتي… وهنا الموز كله بتاعي.', bye: 'إنت مش لاعب عادي… خد مفتاح المدينة.' },
    minions: ['الحرامي', 'الدي جي', 'السواق'] },
];
export const SECRET = { id: 'king', name: 'ملك الغابة الحقيقي', table: 'night', twist: '٧ جولات عمياني دابل ضد ٣ بوسات',
  boss: { img: 'lion', name: 'ملك الغابة الحقيقي', hi: 'جمعت الخريطة كلها… وجيت لحد عندي. يلا نشوف.', bye: 'من النهارده… إنت الملك.' } };
export const STAGES_TOTAL = WORLDS.length * PER_WORLD + 1;
export const STARS_TOTAL = STAGES_TOTAL * 3;
export const ALL_STARS_COINS = 10000, SECRET_COINS = 5000;

// ---------------------------------------------------------------- goals
// Each goal reads the counters of one match (see app.js newMx).
const CARD_AR = { tornado: 'Tornado', swap: 'Swap', copy: 'Copy', guard: 'Guard', curse: 'Curse', freeze: 'Freeze', plus: '+5', clear: 'Clear', choose: 'Choose', buzz: 'Buzz', extra: 'Extra', golden: 'Golden' };
const AR = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
// "مرة / مرتين / ٣ مرات" and "جولة / جولتين / ٣ جولات"
const times = (n) => (n === 1 ? 'مرة' : n === 2 ? 'مرتين' : `${AR(n)} مرات`);
const rnds = (n) => (n === 1 ? 'جولة' : n === 2 ? 'جولتين' : `${AR(n)} جولات`);
export function goalText(g) {
  switch (g.t) {
    case 'win': return g.lost === 0 ? 'اكسب الماتش من غير ما تخسر ولا جولة' : g.lost != null ? `اكسب الماتش وماتخسرش أكتر من ${rnds(g.lost)}` : g.rounds ? `اكسب الماتش و${rnds(g.rounds)} على الأقل` : 'اكسب الماتش';
    case 'snapOk': return `بصّر صح ${times(g.n)}`;
    case 'clean': return 'من غير ولا تبصيرة غلط';
    case 'low5': return `خلّص ${rnds(g.n)} ومجموعك ٥ أو أقل`;
    case 'zero': return `خلّص ${rnds(g.n)} ومجموعك صفر أو أقل`;
    case 'cmds': return `استخدم أوامر ${times(g.n)}`;
    case 'use': return `استخدم ${CARD_AR[g.card]} ${times(g.n)}`;
    case 'bananaWin': return `قول بنانا واكسب الجولة ${times(g.n)}`;
    case 'emptied': return `خلّص كل كروتك في ${rnds(g.n)}`;
    case 'peekOther': return `بُص على كروت غيرك ${times(g.n)}`;
    case 'roundsWon': return `اكسب ${rnds(g.n)}`;
    case 'emptiedWin': return `اكسب ${rnds(g.n)} وإنت مش معاك ولا كارت`;
    case 'bananaAll': return `إنت اللي تقول بنانا وتكسب في كل الجولات (${AR(g.n)})`;
    default: return '';
  }
}
export function goalMet(g, m) {
  switch (g.t) {
    case 'win': return m.won && (g.lost == null || m.lost <= g.lost) && (!g.rounds || m.roundsWon >= g.rounds);
    case 'clean': return !m.snapBad;
    case 'use': return ((m.used || {})[g.card] || 0) >= g.n;
    case 'bananaAll': return (m.bananaWin || 0) >= g.n;
    default: return (m[g.t] || 0) >= g.n;
  }
}

// ---------------------------------------------------------------- stage maker
// A small seeded random so every stage is the same for everyone, every time.
function rnd(seed) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const LV = ['easy', 'medium', 'hard', 'boss'];
const BEGIN_CARDS = ['swap', 'clear', 'plus', 'golden', 'buzz'];
const ALL_CARDS = ['swap', 'clear', 'plus', 'golden', 'buzz', 'tornado', 'copy', 'guard', 'curse', 'freeze', 'choose', 'extra'];
const cache = new Map();
export function stage(w, s) {
  if (w === 'k') return secretStage();
  const key = w * PER_WORLD + s;
  if (cache.has(key)) return cache.get(key);
  const W = WORLDS[w], R = rnd(key + 7);
  const t = key / (WORLDS.length * PER_WORLD - 1); // 0 … 1 over the whole journey
  const inCh = s % PER_CHAPTER, chBoss = inCh === PER_CHAPTER - 1, wBoss = s === PER_WORLD - 1;
  const last = key === WORLDS.length * PER_WORLD - 1;
  // rounds: 1 at the start, 7 at the end; bosses play one more
  let n = Math.min(7, 1 + Math.floor(t * 6.2 + inCh / 12) + (chBoss ? 1 : 0));
  const beginner = key < 15;
  // round kinds: the world's own kinds get more common, and from the middle of
  // the journey "blind" and "double" join every world
  const pool = W.kinds.slice();
  if (t > 0.35) pool.push('blind', 'double');
  if (t > 0.6) pool.push('blind+double', 'five+blind');
  if (t > 0.85) pool.push('blind+double', 'blind+double');
  const special = Math.min(0.95, 0.05 + t * 0.9 + (chBoss ? 0.15 : 0));
  let rounds = Array.from({ length: n }, () => (W.kinds[0] === 'normal' && t < 0.1) || R() > special ? 'normal' : pool[Math.floor(R() * pool.length)]);
  if (beginner) rounds = rounds.map(() => 'normal');
  if (last) { n = 7; rounds = Array(7).fill('blind+double'); }
  // robots: their total strength climbs from 0 (3 easy) to 9 (3 bosses)
  const power = Math.max(0, Math.min(9, Math.round(t * 9.4 + (inCh - 4) / 6 + (chBoss ? 1 : 0) + (wBoss ? 1 : 0))));
  const bots = [0, 0, 0];
  for (let k = 0; k < power; k++) bots[2 - (k % 3)]++;
  const botLv = bots.map((b) => LV[Math.min(3, b)]).sort((a, b) => LV.indexOf(a) - LV.indexOf(b));
  if (chBoss && botLv[2] !== 'boss' && t > 0.15) botLv[2] = LV[Math.min(3, LV.indexOf(botLv[2]) + 1)];
  // time: from world 3 on, every turn is timed, and the clock shrinks to 7 seconds
  const timed = w >= 2;
  const turnSecs = timed ? Math.max(7, Math.round(15 - t * 8.5 - (chBoss ? 1 : 0))) : 0;
  // what it takes to pass (★): in the late game you may not lose a single round
  let pass = { t: 'win' };
  if (last || (wBoss && w >= 6)) pass = { t: 'win', lost: 0 };
  else if (t > 0.75) pass = { t: 'win', lost: Math.max(0, Math.floor(n * (1 - t) * 1.6 - (chBoss ? 1 : 0))) };
  else if (t > 0.45) pass = { t: 'win', lost: Math.max(1, Math.floor(n / 2) - (chBoss ? 1 : 0)) };
  else if (t > 0.2 && n >= 3) pass = { t: 'win', rounds: Math.ceil(n / 2) };
  // two star challenges, harder with time; some ask for a given command card
  const cards = beginner ? BEGIN_CARDS : ALL_CARDS;
  const scale = (base, per) => Math.max(1, Math.round(base + per * t * n));
  const makers = [
    () => ({ t: 'snapOk', n: scale(1, 0.9) }),
    () => ({ t: 'clean' }),
    () => ({ t: 'low5', n: Math.min(n, scale(1, 0.4)) }),
    () => ({ t: 'cmds', n: scale(2, 1.2) }),
    () => ({ t: 'use', card: cards[Math.floor(R() * cards.length)], n: Math.max(1, Math.round(1 + t * n * 0.35)) }),
    () => ({ t: 'use', card: cards[Math.floor(R() * cards.length)], n: Math.max(1, Math.round(1 + t * n * 0.35)) }),
    () => ({ t: 'roundsWon', n: Math.min(n, scale(1, 0.75)) }),
    () => ({ t: 'peekOther', n: scale(1, 0.8) }),
  ];
  if (t > 0.25) makers.push(() => ({ t: 'bananaWin', n: Math.min(n, scale(1, 0.3)) }), () => ({ t: 'zero', n: Math.min(n, scale(1, 0.25)) }));
  if (t > 0.5) makers.push(() => ({ t: 'emptied', n: Math.min(n, scale(1, 0.15)) }));
  const a = makers[Math.floor(R() * makers.length)]();
  let b = makers[Math.floor(R() * makers.length)]();
  for (let k = 0; k < 6 && b.t === a.t && b.card === a.card; k++) b = makers[Math.floor(R() * makers.length)]();
  // a must-do on top of winning: more and more stages ask for one, and harder ones
  let req = null;
  const hardReq = [
    () => ({ t: 'emptiedWin', n: Math.max(1, Math.min(n, Math.round(t * n * 0.45))) }),
    () => ({ t: 'bananaWin', n: Math.max(1, Math.min(n, Math.round(t * n * 0.7))) }),
    () => ({ t: 'zero', n: Math.max(1, Math.min(n, Math.round(t * n * 0.35))) }),
    () => ({ t: 'clean' }),
    () => ({ t: 'snapOk', n: Math.max(2, Math.round(t * n * 1.2)) }),
  ];
  if (!beginner && t > 0.15 && (chBoss || R() < (t - 0.15) * 0.9)) req = hardReq[Math.floor(R() * hardReq.length)]();
  if (wBoss && w >= 4) req = { t: 'emptiedWin', n: Math.max(1, Math.round(n / 3)) };
  if (wBoss && w >= 7) req = { t: 'bananaAll', n };
  if (last) { pass = { t: 'win', lost: 0 }; req = { t: 'bananaAll', n: 7 }; }
  if (req && (req.t === a.t || req.t === b.t)) req = req.t === 'clean' ? { t: 'snapOk', n: Math.max(2, Math.round(t * n)) } : { t: 'clean' };
  const st = { w, s, key, n, rounds, bots: botLv, beginner, timed, turnSecs, pass, req, goals: [a, b], mods: W.mods || null, chBoss, wBoss, last };
  cache.set(key, st);
  return st;
}
function secretStage() {
  return { w: 'k', s: 0, key: 'k', n: 7, rounds: Array(7).fill('blind+double'), bots: ['boss', 'boss', 'boss'], beginner: false, timed: true, turnSecs: 7,
    pass: { t: 'win', lost: 0 }, req: { t: 'bananaAll', n: 7 }, goals: [{ t: 'clean' }, { t: 'emptiedWin', n: 2 }], mods: { freezeLeft: 5, extra: { tornado: 2, curse: 2, freeze: 2 } }, chBoss: true, wBoss: true, secret: true };
}

// The name of the robot boss of a stage, or '' for ordinary stages.
export function bossOf(st) {
  if (st.secret) return SECRET.boss.name;
  const W = WORLDS[st.w];
  if (st.wBoss) return W.boss.name;
  if (st.chBoss) return W.minions[Math.floor(st.s / PER_CHAPTER) % W.minions.length];
  return '';
}
// The boss picture id for avatars ("boss:monkey"), or null when it has none yet.
export function bossImg(st) {
  if (st.secret) return SECRET.boss.img;
  if (st.wBoss) return WORLDS[st.w].boss.img;
  if (st.chBoss) return `m${st.w}-${(Math.floor(st.s / PER_CHAPTER) % WORLDS[st.w].minions.length) + 1}`;
  return null;
}
export function stageTitle(st) {
  if (st.secret) return SECRET.name;
  return `${WORLDS[st.w].name} · مرحلة ${AR(st.s + 1)}`;
}

// ---------------------------------------------------------------- progress
// Stars are kept as one string of digits per world ("3210…").
const S = () => { const P = prof(); if (!P.story || P.story.v !== 2) P.story = { v: 2, st: {}, pieces: [], allStars: false }; return P.story; };
const row = (w) => S().st[w] || '';
export const starsOf = (w, s) => (w === 'k' ? +(S().st.k || 0) : +(row(w)[s] || 0));
function setStars(w, s, n) {
  if (w === 'k') { S().st.k = String(n); return; }
  const r = row(w).padEnd(s + 1, '0');
  S().st[w] = r.slice(0, s) + n + r.slice(s + 1);
}
export const worldStars = (w) => [...row(w)].reduce((a, c) => a + +c, 0);
export const worldCleared = (w) => [...row(w)].filter((c) => c !== '0').length;
export const totalStars = () => WORLDS.reduce((a, _, w) => a + worldStars(w), 0) + starsOf('k', 0);
export const worldDone = (w) => starsOf(w, PER_WORLD - 1) > 0;
export const hasPiece = (w) => S().pieces.includes(w);
export const secretOpen = () => WORLDS.every((_, w) => hasPiece(w));
export const secretDone = () => starsOf('k', 0) > 0;
export const nextStage = (w) => { const r = row(w); let s = 0; while (s < PER_WORLD && +(r[s] || 0) > 0) s++; return Math.min(s, PER_WORLD - 1); };

export function worldLock(w) {
  if (w > 0 && !worldDone(w - 1)) return `خلّص ${WORLDS[w - 1].name} الأول`;
  if (level().r < w) return `محتاج رتبة ${RANKS[w].name}`;
  return '';
}
export const stageOpen = (w, s) => (w === 'k' ? secretOpen() : !worldLock(w) && (s === 0 || starsOf(w, s - 1) > 0));

// A finished stage: which stars it earned, and the rewards.
export function finishStage(w, s, m) {
  const st = stage(w, s);
  const passed = goalMet(st.pass, m) && (!st.req || goalMet(st.req, m));
  const got = passed ? 1 + (goalMet(st.goals[0], m) ? 1 : 0) + (goalMet(st.goals[1], m) ? 1 : 0) : 0;
  const before = starsOf(w, s);
  const out = { passed, stars: got, marks: [passed, passed && goalMet(st.goals[0], m), passed && goalMet(st.goals[1], m)], best: Math.max(before, got), coins: 0, piece: false, gift: null, first: false, secret: false, allStars: false };
  if (!passed) return out;
  const P = prof(), tier = w === 'k' ? 12 : w + 1;
  if (!before) {
    out.first = true;
    out.coins += 10 + 2 * tier;
    if (st.chBoss) out.coins += 50 + 10 * tier;
    if (st.wBoss && w !== 'k') {
      out.coins += 400 + 60 * tier;
      if (!S().pieces.includes(w)) { S().pieces.push(w); out.piece = true; }
      const g = WORLDS[w].gift;
      if (g && !P.owned[g]) { P.owned[g] = true; out.gift = g; }
    }
    if (w === 'k') { out.secret = true; out.coins += SECRET_COINS; }
  }
  if (got > before) { out.coins += 5 * (got - before); setStars(w, s, got); }
  if (!S().allStars && totalStars() >= STARS_TOTAL) { S().allStars = true; out.allStars = true; out.coins += ALL_STARS_COINS; }
  P.coins += out.coins;
  save();
  return out;
}
