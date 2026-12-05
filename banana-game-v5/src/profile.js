// The player's account: bananas (coins), level, what he owns and wears,
// daily gift, daily missions, friends. Kept on the phone, and when the player
// signs in with Google also in Firebase under users/{uid}.
import { getStore, isLocalOnly } from './store.js?v=61';
import { CHARS, FRAMES } from './avatars.js?v=61';

const KEY = 'banana.profile';
const LV = 300; // XP per level
export const LEVEL_COINS = 100;
export const DAILY = [10, 15, 20, 25, 30, 40, 100];
export const BOT_CAP = 100;

// Things in the shop. Free ones are owned by everyone.
export const TABLE_GIFTS = [
  { id: 'gt1', price: 1000 }, { id: 'gt2', price: 1000 }, { id: 'gt3', price: 1200 },
  { id: 'gt4', price: 1200 }, { id: 'gt5', price: 1500 }, { id: 'gt6', price: 1500 },
];
export const SHOP = [
  ...Object.entries(CHARS).map(([id, c]) => ({ id, kind: 'char', name: c.name, price: c.price })),
  ...Object.entries(FRAMES).map(([id, f]) => ({ id, kind: 'frame', name: f.name, price: f.price })),
  ...TABLE_GIFTS.map((t, i) => ({ id: t.id, kind: 'table', name: 'ترابيزة ' + (i + 1), price: t.price, src: `gifts/table${t.id.slice(2)}.webp` })),
];
export const itemById = (id) => SHOP.find((x) => x.id === id);

// ---------------------------------------------------------------- missions
// key = counter filled from one match (see app.js matchCounters)
export const MISSIONS = [
  { id: 'play1', tier: 0, key: 'matches', goal: 1, text: 'العب ماتش كامل' },
  { id: 'rounds2', tier: 0, key: 'roundsWon', goal: 2, text: 'اكسب جولتين' },
  { id: 'cmd3', tier: 0, key: 'cmds', goal: 3, text: 'استخدم أي أمر ٣ مرات' },
  { id: 'snap1', tier: 0, key: 'snapOk', goal: 1, text: 'بصّر صح مرة' },
  { id: 'peek2', tier: 0, key: 'peekOther', goal: 2, text: 'بص على كارت عند لاعب تاني مرتين' },
  { id: 'n1520', tier: 0, key: 'n1520', goal: 1, text: 'اكشف كروتك بـ ١٥ أو اخلطها بـ ٢٠' },
  { id: 'team1', tier: 0, key: 'teamMatch', goal: 1, text: 'العب ماتش زوجي' },
  { id: 'banana1', tier: 1, key: 'bananaWin', goal: 1, text: 'قول بنانا واكسب الجولة' },
  { id: 'snap3', tier: 1, key: 'snapOk', goal: 3, text: 'بصّر صح ٣ مرات' },
  { id: 'swap2', tier: 1, key: 'swaps', goal: 2, text: 'اعمل Swap مرتين' },
  { id: 'guard1', tier: 1, key: 'guardOk', goal: 1, text: 'احمي نفسك بـ Guard صح' },
  { id: 'low5', tier: 1, key: 'low5', goal: 1, text: 'خلّص جولة ومجموعك ٥ أو أقل' },
  { id: 'copy1', tier: 1, key: 'copies', goal: 1, text: 'استخدم Copy' },
  { id: 'winOn', tier: 2, key: 'winOnline', goal: 1, text: 'اكسب ماتش أونلاين' },
  { id: 'zero', tier: 2, key: 'zero', goal: 1, text: 'خلّص جولة ومجموعك صفر أو أقل' },
  { id: 'empty', tier: 2, key: 'emptied', goal: 1, text: 'خلّص كل كروتك في جولة' },
  { id: 'blind', tier: 2, key: 'blindWin', goal: 1, text: 'اكسب جولة عمياني' },
  { id: 'clean', tier: 2, key: 'cleanWin', goal: 1, text: 'اكسب ماتش من غير ولا تبصيرة غلط' },
];
export const MISSION_PAY = [20, 30, 40];
const missionById = (id) => MISSIONS.find((m) => m.id === id);
export const missionText = (id) => (missionById(id) || {}).text || '';

// ---------------------------------------------------------------- state
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const yesterday = () => { const d = new Date(Date.now() - 864e5); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const fresh = () => ({
  v: 1, name: '', coins: 200, xp: 0, owned: {}, equip: { av: null, fr: 'fb', tb: null },
  stats: { matches: 0, wins: 0, rounds: 0, bananas: 0 },
  daily: { last: null, streak: 0 }, missions: null, bots: { day: null, n: 0 }, trial: null, code: null, recent: {},
});
// The football player left the shop: whoever bought him gets his bananas back.
function migrate(p) {
  if (p.owned && p.owned.player) { delete p.owned.player; p.coins += 500; }
  if (p.equip && p.equip.av === 'player') p.equip.av = 'boy';
  if (p.trial && p.trial.id === 'player') p.trial = null;
  return p;
}
function load() {
  try { const p = JSON.parse(localStorage.getItem(KEY)); if (p && p.v === 1) return migrate({ ...fresh(), ...p }); } catch {}
  return fresh();
}
let P = load();
let ownerAll = false;
const subs = new Set();
export const prof = () => P;
export const onChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const changed = () => { for (const f of subs) try { f(P); } catch {} };

let saveT = null;
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(P)); } catch {}
  if (auth.user) {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const st = getStore(), uid = auth.user.uid;
      st.update(`users/${uid}`, { ...P, at: Date.now() }).catch(() => {});
      st.set(`public/${uid}`, { name: P.name || auth.user.displayName || 'لاعب', av: P.equip.av || 'boy', fr: P.equip.fr || null, lvl: level().lvl }).catch(() => {});
    }, 400);
  }
  changed();
}

// ---------------------------------------------------------------- owning things
export function owns(id) {
  const it = itemById(id);
  if (!it) return false;
  if (it.price === 0 || ownerAll || P.owned[id]) return true;
  return !!(P.trial && P.trial.id === id && P.trial.until > Date.now());
}
export const isTrial = (id) => !P.owned[id] && !!(P.trial && P.trial.id === id && P.trial.until > Date.now());
export function buy(id) {
  const it = itemById(id);
  if (!it || owns(id) && !isTrial(id)) return { ok: false, why: 'owned' };
  if (P.coins < it.price) return { ok: false, why: 'coins', need: it.price - P.coins };
  P.coins -= it.price; P.owned[id] = true;
  if (P.trial && P.trial.id === id) P.trial = null;
  equip(it.kind, id);
  return { ok: true };
}
export function equip(kind, id) {
  if (id && !owns(id)) return false;
  if (kind === 'char') P.equip.av = id;
  if (kind === 'frame') P.equip.fr = id || null;
  if (kind === 'table') P.equip.tb = id || null;
  save();
  return true;
}
export const myChar = () => (P.equip.av && owns(P.equip.av) ? P.equip.av : 'boy');
export const myFrameId = () => (P.equip.fr && owns(P.equip.fr) ? P.equip.fr : null);
export const myTableGift = () => (P.equip.tb && owns(P.equip.tb) ? P.equip.tb : null);
export const needsChar = () => !P.equip.av;
export function setName(n) { if (P.name !== n) { P.name = n; save(); } }

// The secret code: one shop item, free for 24 hours.
export function giveTrial() {
  const pool = SHOP.filter((x) => x.price > 0 && !P.owned[x.id]);
  if (!pool.length) return null;
  const it = pool[Math.floor(Math.random() * pool.length)];
  P.trial = { id: it.id, until: Date.now() + 864e5 };
  equip(it.kind, it.id);
  return it;
}
export function ownerUnlock() { ownerAll = true; changed(); }

// ---------------------------------------------------------------- level
export function level(xp = P.xp) {
  const lvl = 1 + Math.floor(xp / LV);
  return { lvl, into: xp % LV, need: LV };
}

// ---------------------------------------------------------------- daily gift
export function dailyState() {
  const d = P.daily;
  const can = d.last !== today();
  const next = can ? (d.last === yesterday() ? d.streak % 7 + 1 : 1) : d.streak;
  return { can, day: next, rewards: DAILY };
}
export function claimDaily() {
  const s = dailyState();
  if (!s.can) return 0;
  const pay = DAILY[s.day - 1];
  P.daily = { last: today(), streak: s.day };
  P.coins += pay;
  save();
  return pay;
}

// ---------------------------------------------------------------- missions
function hashStr(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export function missions() {
  if (!P.missions || P.missions.day !== today()) {
    const seed = hashStr(today() + (auth.user ? auth.user.uid : 'g'));
    const list = [0, 1, 2].map((t) => {
      const pool = MISSIONS.filter((m) => m.tier === t);
      const m = pool[(seed >>> (t * 5)) % pool.length];
      return { id: m.id, n: 0, done: false, got: false };
    });
    P.missions = { day: today(), list, rerolled: false };
    save();
  }
  return P.missions;
}
export function rerollMission(i) {
  const M = missions(), cur = M.list[i];
  if (M.rerolled || !cur || cur.done) return false;
  const tier = missionById(cur.id).tier;
  const pool = MISSIONS.filter((m) => m.tier === tier && !M.list.some((x) => x.id === m.id));
  if (!pool.length) return false;
  M.list[i] = { id: pool[Math.floor(Math.random() * pool.length)].id, n: 0, done: false, got: false };
  M.rerolled = true;
  save();
  return true;
}
export function claimMission(i) {
  const M = missions(), m = M.list[i];
  if (!m || !m.done || m.got) return 0;
  m.got = true;
  const pay = MISSION_PAY[missionById(m.id).tier];
  P.coins += pay;
  save();
  return pay;
}
export const missionsReady = () => missions().list.filter((m) => m.done && !m.got).length;

// ---------------------------------------------------------------- end of a match
// c: counters from the match (app.js). Returns what was earned.
export function awardMatch(c) {
  const won = !!c.won;
  let coins = 20 + (won ? (c.teamMatch ? 25 : 30) : 0) + 5 * c.roundsWon + 10 * c.bananaWin;
  if (!c.online) {
    coins = Math.floor(coins / 2);
    if (P.bots.day !== today()) P.bots = { day: today(), n: 0 };
    coins = Math.max(0, Math.min(coins, BOT_CAP - P.bots.n));
    P.bots.n += coins;
  }
  const xp = 50 + 20 * c.roundsWon + (won ? 50 : 0);
  const before = level().lvl;
  P.xp += xp;
  const ups = level().lvl - before;
  P.coins += coins + ups * LEVEL_COINS;
  P.stats.matches++; if (won) P.stats.wins++;
  P.stats.rounds += c.roundsWon; P.stats.bananas += c.bananaWin;
  const done = [];
  for (const m of missions().list) {
    if (m.done) continue;
    const def = missionById(m.id);
    m.n = Math.min(def.goal, m.n + (c[def.key] || 0));
    if (m.n >= def.goal) { m.done = true; done.push(m.id); }
  }
  save();
  return { coins, xp, ups, levelCoins: ups * LEVEL_COINS, done, capped: !c.online && coins === 0 };
}

// ---------------------------------------------------------------- Google sign-in
export const auth = { user: null, busy: false, error: '' };
let A = null; // firebase auth module + instance
async function authMod() {
  if (A) return A;
  const st = getStore();
  await st.ready;
  const m = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
  A = { m, a: m.getAuth(st.app) };
  m.onAuthStateChanged(A.a, (u) => onUser(u));
  return A;
}
export function initAuth() {
  if (isLocalOnly()) return;
  // only load the sign-in code for players who signed in before (or come back from Google)
  if (localStorage.getItem('banana.signedIn') || /[?&]auth=1/.test(location.search)) authMod().then(({ m, a }) => m.getRedirectResult(a).catch(() => {})).catch(() => {});
}
export async function signIn() {
  if (isLocalOnly()) { auth.error = 'الحسابات بتشتغل على النسخة اللي على النت بس.'; changed(); return; }
  auth.busy = true; auth.error = ''; changed();
  try {
    const { m, a } = await authMod();
    const prov = new m.GoogleAuthProvider();
    try { await m.signInWithPopup(a, prov); }
    catch (e) {
      if (/popup-blocked|operation-not-supported|popup-closed-by-user/.test(e.code || '')) {
        if (e.code === 'auth/popup-closed-by-user') throw e;
        try { localStorage.setItem('banana.signedIn', '1'); } catch {}
        await m.signInWithRedirect(a, prov); return;
      }
      throw e;
    }
  } catch (e) {
    const c = (e && e.code) || '';
    auth.error = c === 'auth/popup-closed-by-user' ? '' : /operation-not-allowed|configuration-not-found|unauthorized-domain/.test(c)
      ? 'تسجيل الدخول بجوجل لسه مش متفعّل في السيرفر.' : 'مقدرتش أسجّل دلوقتي. جرّب تاني.';
  }
  auth.busy = false; changed();
}
export async function signOut() {
  if (!A) return;
  await setStatus(false);
  await A.m.signOut(A.a);
}
async function onUser(u) {
  auth.user = u ? { uid: u.uid, displayName: u.displayName, photo: u.photoURL } : null;
  if (!u) { try { localStorage.removeItem('banana.signedIn'); } catch {} stopFriends(); changed(); return; }
  try { localStorage.setItem('banana.signedIn', '1'); } catch {}
  const st = getStore();
  try {
    const remote = await st.get(`users/${u.uid}`);
    if (remote && remote.v === 1) {
      const { friends, ...rest } = remote;
      P = migrate({ ...fresh(), ...rest });
    } else if (!P.name && u.displayName) P.name = u.displayName.split(' ')[0].slice(0, 14);
    if (!P.code) P.code = await claimCode(u.uid);
  } catch {}
  save();
  setStatus(true);
  startFriends();
}
async function claimCode(uid) {
  const st = getStore();
  for (let i = 0; i < 10; i++) {
    const c = String(100000 + Math.floor(Math.random() * 900000));
    const had = await st.get(`codes/${c}`);
    if (!had) { await st.set(`codes/${c}`, uid); return c; }
  }
  return null;
}

// ---------------------------------------------------------------- online status
let room = null;
export async function setStatus(on, inRoom = room) {
  room = inRoom || null;
  if (!auth.user) return;
  const st = getStore(); await st.ready;
  const r = st.f.ref(st.db, `status/${auth.user.uid}`);
  if (on) {
    st.f.onDisconnect(r).set({ on: false, at: st.f.serverTimestamp() });
    await st.f.set(r, { on: true, at: st.f.serverTimestamp(), room }).catch(() => {});
  } else await st.f.set(r, { on: false, at: st.f.serverTimestamp() }).catch(() => {});
}

// ---------------------------------------------------------------- friends
export const friends = { list: [], invites: [] };
let unsub = [];
function stopFriends() { unsub.forEach((f) => f()); unsub = []; friends.list = []; friends.invites = []; }
function startFriends() {
  stopFriends();
  const st = getStore(), me = auth.user.uid;
  const watch = {};
  unsub.push(st.onValue(`users/${me}/friends`, (v) => {
    const ids = Object.keys(v || {});
    for (const id of Object.keys(watch)) if (!ids.includes(id)) { watch[id].forEach((f) => f()); delete watch[id]; }
    friends.list = friends.list.filter((f) => ids.includes(f.uid));
    for (const id of ids) {
      if (watch[id]) continue;
      let f = friends.list.find((x) => x.uid === id);
      if (!f) { f = { uid: id, name: '…', av: 'boy', lvl: 1, on: false, at: 0 }; friends.list.push(f); }
      watch[id] = [
        st.onValue(`public/${id}`, (p) => { if (p) Object.assign(f, { name: p.name, av: p.av, fr: p.fr, lvl: p.lvl }); changed(); }),
        st.onValue(`status/${id}`, (s) => { f.on = !!(s && s.on); f.at = (s && s.at) || 0; f.room = (s && s.room) || null; changed(); }),
      ];
    }
    changed();
  }));
  unsub.push(() => { for (const id of Object.keys(watch)) watch[id].forEach((f) => f()); });
  unsub.push(st.onChildAdded(`invites/${me}`, (k, inv) => {
    if (inv && Date.now() - (inv.at || 0) < 5 * 60e3) friends.invites.push({ key: k, ...inv });
    else st.remove(`invites/${me}/${k}`).catch(() => {});
    changed();
  }));
}
export async function addFriend(code) {
  if (!auth.user) return 'سجّل دخول الأول.';
  code = String(code || '').trim();
  if (!/^\d{6}$/.test(code)) return 'الكود ٦ أرقام.';
  const st = getStore();
  const uid = await st.get(`codes/${code}`).catch(() => null);
  if (!uid) return 'مفيش لاعب بالكود ده.';
  if (uid === auth.user.uid) return 'ده الكود بتاعك 😄';
  await addFriendUid(uid);
  return '';
}
export async function addFriendUid(uid) {
  if (!auth.user || uid === auth.user.uid) return;
  const st = getStore(), me = auth.user.uid;
  await st.set(`users/${me}/friends/${uid}`, true).catch(() => {});
  await st.set(`users/${uid}/friends/${me}`, true).catch(() => {});
}
export async function removeFriend(uid) {
  if (!auth.user) return;
  const st = getStore(), me = auth.user.uid;
  await st.remove(`users/${me}/friends/${uid}`).catch(() => {});
  await st.remove(`users/${uid}/friends/${me}`).catch(() => {});
}
export async function invite(uid, code) {
  if (!auth.user) return;
  await getStore().push(`invites/${uid}`, { from: P.name || 'صاحبك', fromUid: auth.user.uid, av: myChar(), code, at: Date.now() }).catch(() => {});
}
export function dropInvite(key) {
  friends.invites = friends.invites.filter((x) => x.key !== key);
  if (auth.user) getStore().remove(`invites/${auth.user.uid}/${key}`).catch(() => {});
  changed();
}
// People you played with online (for "add as friend").
export function noteRecent(list) {
  let ch = false;
  for (const p of list) {
    if (!p.uid || (auth.user && p.uid === auth.user.uid)) continue;
    if (!P.recent[p.uid] || P.recent[p.uid].name !== p.name) { P.recent[p.uid] = { name: p.name, av: p.av || 'boy', at: Date.now() }; ch = true; }
  }
  const ids = Object.keys(P.recent).sort((a, b) => P.recent[b].at - P.recent[a].at);
  for (const id of ids.slice(12)) { delete P.recent[id]; ch = true; }
  if (ch) save();
}
export const myUid = () => (auth.user ? auth.user.uid : null);
