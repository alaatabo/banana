// Story mode, "رحلة الموزة": 10 worlds x 10 chapters x 10 stages = 1000 stages,
// and more worlds will keep being added. Everything gets harder the further you go: more rounds
// (1 -> 7), harder kinds (blind, double…), smarter robots, shorter turns, and a
// stricter goal to pass (late stages: win without losing a single round).
// Stars: ★ pass the stage · ★★ and ★★★ two extra challenges of that stage.
import { prof, save, level, RANKS, itemById } from './profile.js?v=76';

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
// The journey has no ending: new worlds get added to WORLDS over time, and
// everything (stages, stars, rewards) follows from that list.
export const STAGES_TOTAL = () => WORLDS.length * PER_WORLD;
export const STARS_TOTAL = () => (STAGES_TOTAL() + Math.floor(WORLDS.length / 10)) * 3;
export const WORLD_STARS_COINS = 1000; // all 300 stars of one world

// After every 10 worlds there is a secret stage. It opens once the boss of each
// of those 10 worlds is beaten, and it gives the best prize in the game.
// Add one here each time ten more worlds are added.
export const SECRETS = [
  { name: 'ملك الغابة الحقيقي', map: 'w5', table: 'night', twist: '٧ جولات عمياني ودابل ضد ٣ بوسات، من غير ما تخسر ولا جولة',
    boss: { img: 'lion', name: 'ملك الغابة الحقيقي', hi: 'هزمت كل ملوك العوالم العشرة… وجيت لحد عندي. يلا نشوف مين الملك.', bye: 'من النهارده… إنت الملك. خد تاجي.' },
    prize: { char: 'king', coins: 10000 } },
];

// ---------------------------------------------------------------- goals
// How often each move happens, per round, for an average player. Measured by
// playing hundreds of robot matches with the same counters the game uses (tally.js).
// 'c' = can happen many times a round, 'i' = at most once a round.
const RATE = {
  throwDrawn: [4.8, 'c'], keepDeck: [3.0, 'c'], cmds: [2.7, 'c'], keepFloor: [1.2, 'c'], peekOwn: [0.9, 'c'],
  peekOther: [0.8, 'c'], snapOk: [0.48, 'c'], bananaCalls: [0.22, 'c'],
  fewCards: [0.86, 'i'], roundsWon: [0.25, 'i'], bananaWin: [0.11, 'i'], low5: [0.04, 'i'], zero: [0.012, 'i'], emptiedWin: [0.006, 'i'],
};
// Command and number cards: how often a player gets to use each one, per round.
const CARD_RATE = { swap: 0.71, choose: 0.6, n15: 0.38, n10: 0.36, n9: 0.35, n20: 0.32, n8: 0.3, n7: 0.28, clear: 0.26, freeze: 0.23, curse: 0.22, buzz: 0.22, plus: 0.21, extra: 0.19, copy: 0.18, golden: 0.11, tornado: 0.1, guard: 0.04 };
// In the first stages (beginner deck) only plain moves are asked for.
const BEGIN_OK = ['throwDrawn', 'keepDeck', 'cmds', 'keepFloor', 'fewCards', 'peekOwn', 'peekOther', 'snapOk'];
const CARD_AR = { tornado: 'Tornado', swap: 'Swap', copy: 'Copy', guard: 'Guard', curse: 'Curse', freeze: 'Freeze', plus: '+5', clear: 'Clear', choose: 'Choose', buzz: 'Buzz', extra: 'Extra', golden: 'Golden', n7: 'كارت ٧', n8: 'كارت ٨', n9: 'كارت ٩', n10: 'كارت ١٠', n15: 'كارت ١٥', n20: 'كارت ٢٠' };
const AR = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
// "مرة / مرتين / ٣ مرات" and "جولة / جولتين / ٣ جولات"
const times = (n) => (n === 1 ? 'مرة' : n === 2 ? 'مرتين' : n <= 10 ? `${AR(n)} مرات` : `${AR(n)} مرة`);
const rnds = (n) => (n === 1 ? 'جولة' : n === 2 ? 'جولتين' : n <= 10 ? `${AR(n)} جولات` : `${AR(n)} جولة`);
export function goalText(g) {
  switch (g.t) {
    case 'win': return g.lost === 0 ? 'اكسب الماتش من غير ما تخسر ولا جولة' : g.lost != null ? `اكسب الماتش وماتخسرش أكتر من ${rnds(g.lost)}` : g.rounds ? `اكسب الماتش و${rnds(g.rounds)} على الأقل` : 'اكسب الماتش';
    case 'throwDrawn': return `اسحب من الكومة وارمي الكارت ${times(g.n)}`;
    case 'keepDeck': return `بدّل كارت من كروتك بكارت من الكومة ${times(g.n)}`;
    case 'keepFloor': return `خد كارت من الأرض بدل كارت من كروتك ${times(g.n)}`;
    case 'fewCards': return `خلّص ${rnds(g.n)} ومعاك أقل من ٥ كروت`;
    case 'peekOwn': return `بُص على كروتك ${times(g.n)}`;
    case 'bananaCalls': return `قول بنانا ${times(g.n)}`;
    case 'snapOk': return `بصّر صح ${times(g.n)}`;
    case 'clean': return 'من غير ولا تبصيرة غلط';
    case 'low5': return `خلّص ${rnds(g.n)} ومجموعك ٥ أو أقل`;
    case 'zero': return `خلّص ${rnds(g.n)} ومجموعك صفر أو أقل`;
    case 'cmds': return `استخدم أوامر ${times(g.n)}`;
    case 'use': return `استخدم ${CARD_AR[g.card]} ${times(g.n)}`;
    case 'bananaWin': return `قول بنانا واكسب الجولة ${times(g.n)}`;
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
// How far a goal has got during a match: [done so far, needed], or null for yes/no goals.
export function goalProgress(g, m) {
  if (!m) return null;
  if (g.t === 'win' || g.t === 'clean') return null;
  const have = g.t === 'use' ? (m.used || {})[g.card] || 0 : g.t === 'bananaAll' ? m.bananaWin || 0 : m[g.t] || 0;
  return [Math.min(have, g.n), g.n];
}
// Chance (0…1) that an average player reaches a goal in a match of r rounds.
function poissonGE(l, k) { let p = 0, term = Math.exp(-l); for (let i = 0; i < k; i++) { p += term; term *= l / (i + 1); } return Math.max(0, 1 - p); }
function binomGE(n, q, k) {
  if (k > n) return 0;
  const c = (a, b) => { let x = 1; for (let i = 0; i < b; i++) x = (x * (a - i)) / (i + 1); return x; };
  let p = 0; for (let i = k; i <= n; i++) p += c(n, i) * q ** i * (1 - q) ** (n - i);
  return p;
}
export function goalChance(g, r) {
  if (g.t === 'clean') return Math.exp(-0.23 * r);
  if (g.t === 'use') return poissonGE(CARD_RATE[g.card] * r, g.n);
  const [rate, kind] = RATE[g.t] || [0, 'c'];
  return kind === 'i' ? binomGE(r, rate, g.n) : poissonGE(rate * r, g.n);
}
// Every goal that could be asked in a match of r rounds, with its chance.
function goalPool(r, beginner, cards) {
  const out = [];
  for (const t of Object.keys(RATE)) {
    if (beginner && !BEGIN_OK.includes(t)) continue;
    const max = RATE[t][1] === 'i' ? r : 14;
    for (let n = 1; n <= max; n++) out.push({ t, n });
  }
  if (!beginner) {
    out.push({ t: 'clean' });
    for (const card of cards) for (let n = 1; n <= 6; n++) out.push({ t: 'use', card, n });
  }
  return out.map((g) => ({ g, p: goalChance(g, r) })).filter((x) => x.p > 0.0005);
}
// The goal whose chance is closest to `target` (a little random among the closest few).
function pickGoal(pool, target, R, avoid) {
  const lt = Math.log(target);
  const ok = pool.filter((x) => !avoid.some((a) => a.t === x.g.t && a.card === x.g.card));
  ok.sort((a, b) => Math.abs(Math.log(a.p) - lt) - Math.abs(Math.log(b.p) - lt));
  return ok[Math.floor(R() * Math.min(3, ok.length))].g;
}

// ---------------------------------------------------------------- stage maker
// A small seeded random so every stage is the same for everyone, every time.
function rnd(seed) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const LV = ['easy', 'medium', 'hard', 'boss'];
const cache = new Map();
// The world (or secret stage) a stage belongs to.
export const worldOf = (w, s) => (w === 'k' ? SECRETS[s] : WORLDS[w]);
export function stage(w, s) {
  if (w === 'k') return secretStage(s);
  const key = w * PER_WORLD + s;
  if (cache.has(key)) return cache.get(key);
  const W = WORLDS[w], R = rnd(key + 7);
  const t = Math.min(1, key / 999); // 0 … 1 over the first ten worlds; later worlds stay at the top
  const inCh = s % PER_CHAPTER, chBoss = inCh === PER_CHAPTER - 1, wBoss = s === PER_WORLD - 1;
  const last = key === 999; // the 'impossible' stage at the end of the tenth world
  // rounds: 1 at the start, 7 at the end; bosses play one more
  let n = Math.min(7, 1 + Math.floor(t * 6.2 + inCh / 12) + (chBoss ? 1 : 0));
  const beginner = key < 15;
  // round kinds: the world's own kinds get more common, and from the middle of
  // the journey "blind" and "double" join every world
  const kinds = W.kinds.slice();
  if (t > 0.35) kinds.push('blind', 'double');
  if (t > 0.6) kinds.push('blind+double', 'five+blind');
  if (t > 0.85) kinds.push('blind+double', 'blind+double');
  const special = Math.min(0.95, 0.05 + t * 0.9 + (chBoss ? 0.15 : 0));
  let rounds = Array.from({ length: n }, () => (W.kinds[0] === 'normal' && t < 0.1) || R() > special ? 'normal' : kinds[Math.floor(R() * kinds.length)]);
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
  // Star goals follow how rare a move is: the first stages ask for things almost
  // every player does anyway; each world asks for rarer ones; the last worlds
  // ask for things that hardly ever happen. Worlds added later keep getting harder.
  const L = (w + s / PER_WORLD) / 10;
  const p2 = Math.max(0.003, Math.exp(Math.log(0.95) + (Math.log(0.03) - Math.log(0.95)) * Math.min(1, L)) * (L > 1 ? Math.max(0.2, 1 - (L - 1)) : 1));
  const pool = goalPool(n, beginner, Object.keys(CARD_RATE));
  const a = pickGoal(pool, p2, R, []);
  const b = pickGoal(pool, Math.max(0.002, p2 * 0.55), R, [a]);
  // a must-do on top of winning: from the second world on, more and more stages have one
  let req = null;
  if (L > 0.1 && (chBoss || R() < (L - 0.1) * 1.1)) req = pickGoal(pool, Math.min(0.9, p2 * 1.8), R, [a, b]);
  if (wBoss && w >= 4) req = { t: 'emptiedWin', n: Math.max(1, Math.round(n / 3)) };
  if (wBoss && w >= 7) req = { t: 'bananaAll', n };
  if (last) { pass = { t: 'win', lost: 0 }; req = { t: 'bananaAll', n: 7 }; }
  const st = { w, s, key, n, rounds, bots: botLv, beginner: false, timed, turnSecs, pass, req, goals: [a, b], mods: W.mods || null, chBoss, wBoss, last };
  cache.set(key, st);
  return st;
}
function secretStage(g) {
  return { w: 'k', s: g, key: 'k' + g, n: 7, rounds: ['blind', 'blind+double', 'rush+double', 'five+blind', 'blind+double', 'double', 'blind+double'], bots: ['boss', 'boss', 'boss'],
    beginner: false, timed: true, turnSecs: 8, pass: { t: 'win', lost: 0 }, req: { t: 'emptiedWin', n: 1 }, goals: [{ t: 'clean' }, { t: 'use', card: 'tornado', n: 2 }],
    mods: { freezeLeft: 5, extra: { tornado: 2, curse: 2, freeze: 2 } }, chBoss: true, wBoss: true, secret: true };
}
// The name of the robot boss of a stage, or '' for ordinary stages.
export function bossOf(st) {
  if (st.secret) return SECRETS[st.s].boss.name;
  const W = WORLDS[st.w];
  if (st.wBoss) return W.boss.name;
  if (st.chBoss) return W.minions[Math.floor(st.s / PER_CHAPTER) % W.minions.length];
  return '';
}
// The boss picture id for avatars ("boss:monkey"), or null when it has none yet.
export function bossImg(st) {
  if (st.secret) return SECRETS[st.s].boss.img;
  if (st.wBoss) return WORLDS[st.w].boss.img;
  if (st.chBoss) return `m${st.w}-${(Math.floor(st.s / PER_CHAPTER) % WORLDS[st.w].minions.length) + 1}`;
  return null;
}
export function stageTitle(st) {
  if (st.secret) return 'المرحلة السرية';
  return `${WORLDS[st.w].name} · مرحلة ${AR(st.s + 1)}`;
}

// ---------------------------------------------------------------- progress
// Stars are kept as one string of digits per world ("3210…").
const S = () => { const P = prof(); if (!P.story || P.story.v !== 2) P.story = { v: 2, st: {}, full: [] }; if (!P.story.full) P.story.full = []; return P.story; };
const row = (w) => S().st[w] || '';
export const starsOf = (w, s) => +(row(w)[s] || 0); // w can be 'k' for the secret stages
function setStars(w, s, n) {
  const r = row(w).padEnd(s + 1, '0');
  S().st[w] = r.slice(0, s) + n + r.slice(s + 1);
}
export const worldStars = (w) => [...row(w)].reduce((a, c) => a + +c, 0);
export const worldCleared = (w) => [...row(w)].filter((c) => c !== '0').length;
export const totalStars = () => WORLDS.reduce((a, _, w) => a + worldStars(w), 0) + worldStars('k');
export const worldDone = (w) => starsOf(w, PER_WORLD - 1) > 0;
export const nextStage = (w) => { const r = row(w); let s = 0; while (s < PER_WORLD && +(r[s] || 0) > 0) s++; return Math.min(s, PER_WORLD - 1); };

export function worldLock(w) {
  if (w > 0 && !worldDone(w - 1)) return `خلّص ${WORLDS[w - 1].name} الأول`;
  const need = Math.min(w, RANKS.length - 1);
  if (level().r < need) return `محتاج رتبة ${RANKS[need].name}`;
  return '';
}
// Secret stage g opens when the boss of every world from 10g to 10g+9 is beaten.
export const secretReady = (g) => WORLDS.length >= (g + 1) * 10 && Array.from({ length: 10 }, (_, k) => g * 10 + k).every((w) => worldDone(w));
export const stageOpen = (w, s) => (w === 'k' ? secretReady(s) : !worldLock(w) && (s === 0 || starsOf(w, s - 1) > 0));

// The world's own things: its frame at the chapter boss in the middle (stage 50),
// its table and its card base at the world boss (stage 100). Not sold in the store.
const REWARDS = [['fjg', 'tjg', 'bjg'], ['frv', 'gt6', 'brv'], ['fph', 'tph', 'bpha'], ['fic', 'gt4', 'bice'], ['fst', 'tst', 'bball'], ['fcv', 'tcv', 'bcv'], ['ffl', 'tfl', 'bfl'], ['fvo', 'tvo', 'bvo'], ['fol', 'tol', 'bol'], ['fvc', 'tvc', 'bvc']];
export const MID_STAGE = 49;
export const worldRewards = (w) => (REWARDS[w] || []).filter((id) => itemById(id));
export function rewardsAt(w, s) {
  const R = REWARDS[w];
  if (!R || w === 'k') return [];
  if (s === MID_STAGE) return [R[0]];
  if (s === PER_WORLD - 1) return [R[1], R[2]];
  return [];
}
export const rewardStage = (id) => { for (let w = 0; w < REWARDS.length; w++) { const i = REWARDS[w].indexOf(id); if (i >= 0) return { w, s: i ? PER_WORLD - 1 : MID_STAGE }; } return null; };

// A finished stage: which stars it earned, and the rewards.
export function finishStage(w, s, m) {
  const st = stage(w, s);
  const passed = goalMet(st.pass, m) && (!st.req || goalMet(st.req, m));
  const got = passed ? 1 + (goalMet(st.goals[0], m) ? 1 : 0) + (goalMet(st.goals[1], m) ? 1 : 0) : 0;
  const before = starsOf(w, s);
  const out = { passed, stars: got, marks: [passed, passed && goalMet(st.goals[0], m), passed && goalMet(st.goals[1], m)], best: Math.max(before, got), coins: 0, gifts: [], first: false, worldFull: false };
  if (!passed) return out;
  const P = prof(), tier = w === 'k' ? 12 : w + 1;
  if (!before && w === 'k') {
    const pz = SECRETS[s].prize;
    out.first = true; out.secret = true; out.coins += pz.coins;
    if (pz.char && !P.owned[pz.char]) { P.owned[pz.char] = true; out.prizeChar = pz.char; }
  } else if (!before) {
    out.first = true;
    out.coins += 10 + 2 * tier;
    if (st.chBoss) out.coins += 50 + 10 * tier;
    if (st.wBoss) out.coins += 400 + 60 * tier;
    for (const g of rewardsAt(w, s)) if (!P.owned[g]) { P.owned[g] = true; out.gifts.push(g); }
  }
  if (got > before) { out.coins += 5 * (got - before); setStars(w, s, got); }
  if (w !== 'k' && !S().full.includes(w) && worldStars(w) >= PER_WORLD * 3) { S().full.push(w); out.worldFull = true; out.coins += WORLD_STARS_COINS; }
  P.coins += out.coins;
  save();
  return out;
}
