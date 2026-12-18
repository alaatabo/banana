import { learnHTML, LEARN } from './learn.js?v=85';
import { pickBotNames } from './bot.js?v=85';
import { play as sfx, soundOn, setSound } from './sfx.js?v=85';
import { onSecretTap, unlockAll } from './secret.js?v=85';
import { CHARS, FRAMES, avatarInner, frameHTML, dancerHTML, BOT_AVATARS, isLegend } from './avatars.js?v=85';
import { wakeDances, preloadDance } from './dance.js?v=85';
import * as PF from './profile.js?v=85';
import * as ST from './story.js?v=85';
import { newMx, tally } from './tally.js?v=85';
import { Host } from './host.js?v=85';
import { TutorialHost } from './tutorial.js?v=85';
import { WINTER, snowHTML } from './season.js?v=85';
import { cardSVG, backSVG, CARD_INFO, CARD_DESC, setCardSkin } from './cards.js?v=85';
import { NUM_EFFECT, DECK_COUNTS } from './engine.js?v=85';
import * as Net from './net.js?v=85';
import { isLocalOnly } from './store.js?v=85';
import * as FX from './fx.js?v=85';

const $app = document.getElementById('app');
const APP_DATE = '١٨ ديسمبر ٢٠٢٦ (٣)';
const APP_V = 22; // keep in step with the cache name in sw.js
const LS = {
  get(k, d) { try { const v = localStorage.getItem('banana.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('banana.' + k, JSON.stringify(v)); } catch {} },
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ui = {
  screen: 'home',
  setup: LS.get('setup', { mode: 'solo', count: 4, level: 'medium', timed: true }),
  name: PF.prof().name || LS.get('name', ''),
  conn: null, // { act(a), leave(), isHost, room }
  me: null,
  view: null,
  reveals: {}, // slotId -> { card, until }
  peek: null, // { card, until }
  logs: [],
  banner: null,
  sel: {},
  selKey: '',
  lastRoundEnd: null,
  sheet: null, // extra sheet: 'scores' | 'menu' | 'rules'
  lobby: null,
  error: '',
  lit: {}, // slotId -> until (glow after a move)
  ghost: {}, // slotId -> until (hidden while a card flies in)
};
if (/[?&]fast/.test(location.search)) { window.__ui = ui; setTimeout(() => { window.__render = render; window.__anim = (evs) => { const B = FX.snapshot($app); animate(evs, B, B, ui.view); }; window.__apply = (evs) => applyUpdate(ui.view, evs); }); } // tests only

// ------------------------------------------------------------ helpers
const cardName = (n) => (CARD_INFO[n].tier === 'cmd' ? CARD_INFO[n].label[0] + CARD_INFO[n].label.slice(1).toLowerCase() : CARD_INFO[n].num);
const pname = (pid) => {
  if (!ui.view) return '';
  if (pid === ui.me) return 'إنت';
  const p = ui.view.players.find((x) => x.id === pid);
  return p ? p.name : '';
};
const meP = () => ui.view.players.find((p) => p.id === ui.me);
const OPTION_AR = {
  observe: ['Observe', 'بُص على كارت واحد عند كل لاعب (وعندك)'],
  shuffle: ['Shuffle', 'اخلط كروت لاعب تختاره'],
  skip: ['Skip', 'خلّي لاعب يفوّت دوره الجاي'],
  peek: ['Peek', 'بُص على أول كارت في الكومة'],
  activate: ['Activate', 'فعّل أمر من كروتك — لو طلع مش أمر تلبس كارت'],
};
const PROMPT = {
  revealOwn: 'اختار كارت من كروتك تكشفه للكل',
  peekOwn: 'اختار كارت من كروتك تبُص عليه',
  peekOther: 'اختار كارت عند لاعب تاني تبُص عليه',
  buzz: 'اختار اللاعب اللي هتلبّسه الكارت',
  curse: 'اختار الكارت اللي هيتغيّر',
  plus: 'اختار الخانة اللي هتاخد +5',
  freeze: 'اختار الخانة اللي هتتجمّد ٣ أدوار',
  swap: 'اختار كارت من كروتك، وبعدين كارت عند لاعب تاني',
  tornado: 'اختار اللاعب اللي كل كروته هتتغيّر',
  choose_shuffle: 'اختار لاعب تخلط كروته',
  choose_skip: 'اختار لاعب يفوّت دوره',
  observe: 'اختار كارت واحد عند كل لاعب، وبعدين أكّد',
  activate: 'اختار الكارت اللي هتفعّله',
};

function log(text) {
  const id = Math.random();
  ui.logs.push({ id, text });
  if (ui.logs.length > 3) ui.logs.shift();
  setTimeout(() => {
    ui.logs = ui.logs.filter((l) => l.id !== id);
    const el = $app.querySelector(`.log [data-log="${id}"]`);
    if (el) el.remove();
  }, 3200);
}
function banner(text, ms = 1100) {
  ui.banner = text;
  setTimeout(() => { if (ui.banner === text) { ui.banner = null; render(); } }, ms);
}
function buzz() { try { navigator.vibrate && navigator.vibrate([70, 50, 70]); } catch {} }

// ------------------------------------------------------------ incoming updates
// Updates are applied in order. When a card's power is played, the big
// announcement shows first (3s) and everything that follows waits for it.
const updQ = [];
function resetUpdates() { updQ.length = 0; ui.gated = false; ui.pumping = false; ui.gen = (ui.gen || 0) + 1; }
function throwBanana(e) {
  if (ui.screen !== 'game') return;
  const from = document.querySelector(`[data-who="${e.from}"] .avatar`);
  const to = document.querySelector(`[data-who="${e.to}"] .avatar`);
  sfx('whoosh');
  FX.bananaThrow(from, to, { onHit: () => sfx('splat') });
}

function onUpdate(view, events) {
  // thrown bananas play right away, outside the game's step-by-step queue
  const emotes = events.filter((e) => e.type === 'emote');
  if (emotes.length) { emotes.forEach(throwBanana); events = events.filter((e) => e.type !== 'emote'); }
  updQ.push([view, events]); pumpUpdates();
}
// What the choose option does, told to everyone after the choice.
const CHOSE_AR = {
  observe: ['هيبُص على كارت عند كل لاعب', 'هيختار كارت من عند كل لاعب ويبُص عليه لوحده — وكل لاعب يقدر يحمي كارته بـ Guard'],
  shuffle: ['هيخلط كروت لاعب', 'هيختار لاعب وكروته هتتلخبط أماكنها، ومش هيعرف فين كل كارت'],
  skip: ['هيخلّي لاعب يفوّت دوره', 'هيختار لاعب مش هيلعب الدور الجاي بتاعه'],
  peek: ['هيبُص على أول كارت في الكومة', 'هيعرف الكارت اللي هيتسحب بعد كده من الكومة'],
  activate: ['هيشغّل أمر من كروته', 'هيختار كارت من كروته — لو طلع أمر هيشتغل، ولو طلع مش أمر هيلبس كارت زيادة'],
};

// Events that stop the game for a big announcement before anything else.
// One box per command: "X هينفذ Y على A و B". Cards that pick a target are
// announced once the target is known; the target himself gets the same box
// with the Guard question instead (see guardBox).
const TARGETING = new Set(['swap', 'buzz', 'curse', 'tornado', 'plus', 'freeze', 'choose', 'copy']);
// Number cards whose power is shown by an animal instead of a flying card.
const NUM_FX = new Set(['n5', 'n6', 'n7', 'n8', 'n9', 'n10', 'n15', 'n20']);
function gateOf(e) {
  if (e._flown) return null;
  const fast = /[?&]fast/.test(location.search);
  const nm = (c) => cardName(c);
  // every command is shown by its card flying to whoever it's played on
  if (e.type === 'effect' && NUM_FX.has(e.card)) return null;
  // Curse goes to whoever plays it first; he then picks the card to curse.
  if (e.type === 'effect' && CARD_INFO[e.card] && (CARD_INFO[e.card].tier === 'cmd' || CARD_DESC[e.card]) && (!TARGETING.has(e.card) || e.card === 'curse')) {
    return { fly: { card: e.card, label: nm(e.card) + (e.viaCopy ? ' · Copy' : ''), to: [e.pid] } };
  }
  if (e.type === 'copied' && !TARGETING.has(e.card)) return { fly: { card: 'copy', label: `Copy · ${nm(e.card)}`, to: [e.pid] } };
  if (e.type === 'chose' && e.option === 'peek') return { fly: { card: 'choose', label: 'Choose · Peek', to: 'deck' } };
  if (e.type === 'chose' && e.option === 'activate') return { fly: { card: 'choose', label: 'Choose · Activate', to: [e.pid] } };
  if (e.type === 'targeted' && !e.option && (NUM_FX.has(e.card) || e.card === 'curse')) return null;
  if (e.type === 'targeted') {
    const ts = e.targets || [e.target];
    const label = e.option ? `Choose · ${OPTION_EN[e.option] || e.option}` : nm(e.card) + (e.viaCopy ? ' · Copy' : '');
    return { fly: { card: e.option ? 'choose' : e.card, label, to: ts, hot: ts.includes(ui.me) && e.by !== ui.me } };
  }
  if (e.type === 'guarded' && e.self && e.ok) return { fly: { card: 'guard', label: 'Guard', to: [e.pid] } };
  if (e.type === 'banana') return { after: fast ? 200 : 2400 };
  // End of a round / the game: let the last move finish and be seen first.
  if (e.type === 'roundEnd' || e.type === 'gameOver') return { pause: fast ? 200 : 1600 };
  return null;
}
const OPTION_EN = { observe: 'Observe', shuffle: 'Shuffle', skip: 'Skip', peek: 'Peek', activate: 'Activate' };
function flyCmd(f) {
  const from = $app.querySelector('[data-pile="discard"]');
  const to = f.to === 'deck' ? [$app.querySelector('[data-pile="deck"]')] : f.to.map((pid) => $app.querySelector(`[data-who="${pid}"] .avatar`));
  sfx(FX_CARD[f.card] || 'magic');
  return FX.cmdFly(from, to, f.card, f.label, { hot: f.hot });
}
// Animals are a bit bigger than a card; this keeps them in proportion on any phone.
const CH = () => Math.max(84, Math.min(118, window.innerWidth * 0.27));
// The spot in front of a card or a seat, toward the middle of the table:
// above my cards, under the cards of the player facing me, inside for the sides.
function frontOf(rect, size) {
  const mid = $app.querySelector('[data-pile="discard"]'), deck = $app.querySelector('[data-pile="deck"]');
  const m = mid && deck ? FX.rectCenter({ left: Math.min(mid.getBoundingClientRect().left, deck.getBoundingClientRect().left), top: mid.getBoundingClientRect().top, width: Math.abs(deck.getBoundingClientRect().right - mid.getBoundingClientRect().left), height: mid.getBoundingClientRect().height }) : { x: innerWidth / 2, y: innerHeight / 2 };
  const c = FX.rectCenter(rect);
  const dx = m.x - c.x, dy = m.y - c.y, horiz = Math.abs(dx) > Math.abs(dy) * 1.4;
  const d = (horiz ? rect.width : rect.height) / 2 + size * 0.5;
  return horiz ? { x: c.x + Math.sign(dx) * d, y: c.y } : { x: c.x, y: c.y + Math.sign(dy) * d };
}
async function gorillaSlam(s, at) {
  s.src = 'cards/chars/gorilla1.webp';
  await s.animate([{ transform: `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)` }, { transform: `translate(${at.x}px, ${at.y - 24}px) translate(-50%, -50%) scale(1.1)` }], { duration: 160, fill: 'forwards' }).finished.catch(() => {});
  s.src = 'cards/chars/gorilla2.webp';
  await s.animate([{ transform: `translate(${at.x}px, ${at.y - 24}px) translate(-50%, -50%) scale(1.1)` }, { transform: `translate(${at.x}px, ${at.y + 8}px) translate(-50%, -50%) scaleY(.92) scaleX(1.06)` }, { transform: `translate(${at.x}px, ${at.y + 4}px) translate(-50%, -50%)` }], { duration: 160, fill: 'forwards' }).finished.catch(() => {});
  sfx('cSlam'); FX.shakeScreen(); FX.puffs({ x: at.x, y: at.y + 30 }, 7);
  await FX.wait(450);
}

const fxIdle = () => new Promise((res) => FX.enqueue(() => res()));

async function pumpUpdates() {
  if (ui.pumping) return;
  ui.pumping = true;
  const gen = ui.gen;
  try {
    while (updQ.length) {
      const [view, events] = updQ.shift();
      // nothing of a new turn shows (or can be tapped) until this step finishes playing
      if (ui.screen === 'game') ui.gated = true;
      // Extra cards stay hidden until the octopus brings them
      if (events.some((e) => e.type === 'effect' && e.card === 'extra')) ui.xReady = false;
      if (ui.screen !== 'game') { applyUpdate(view, events); continue; }
      let rest = events;
      for (;;) {
        const k = rest.findIndex(gateOf);
        if (k < 0) { applyUpdate(view, rest); break; }
        const g = gateOf(rest[k]);
        ui.gated = true;
        if (g.pause) {
          applyUpdate(view, rest.slice(0, k));
          await fxIdle();
          if (gen !== ui.gen) return;
          await FX.wait(g.pause);
          if (gen !== ui.gen) return;
          // apply the end-of-round event itself, then keep going after it
          applyUpdate(view, rest.slice(k, k + 1));
          rest = rest.slice(k + 1);
          continue;
        }
        if (g.fly) {
          // the card flies to the player first; what it does comes after
          applyUpdate(view, rest.slice(0, k));
          await fxIdle();
          if (gen !== ui.gen) return;
          if (!/[?&]fast/.test(location.search)) await flyCmd(g.fly);
          if (gen !== ui.gen) return;
          rest = rest.slice(k); rest[0]._flown = true;
          continue;
        }
        applyUpdate(view, rest.slice(0, k + 1));
        await fxIdle();
        if (gen !== ui.gen) return;
        if (g.after) { await FX.wait(g.after); if (gen !== ui.gen) return; rest = rest.slice(k + 1); continue; }
        if (g.card) await announce(g.card, g.title, g.hot, g.desc);
        if (gen !== ui.gen) return;
        rest = rest.slice(k + 1);
      }
      // Let every card move of this step finish before the next one shows.
      ui.gated = true;
      await fxIdle();
      if (gen !== ui.gen) return;
    }
    ui.gated = false;
    if (ui.screen === 'game' && ui.view) render();
  } finally {
    if (gen === ui.gen) ui.pumping = false;
  }
}

function applyUpdate(view, events) {
  const wasMyTurn = ui.view && ui.view.current === ui.me && ui.view.waitingKind === 'turn';
  const before = ui.screen === 'game' && ui.view ? FX.snapshot($app) : null;
  const oldView = ui.view;
  ui.view = view;
  for (const e of events) handleEvent(e);
  for (const e of events) {
    if (e.type !== 'cleared' || e.what !== 'card' || !oldView) continue;
    const op = oldView.players.find((x) => x.slots.some((s) => s.id === e.slotId));
    const np = op && view.players.find((x) => x.id === op.id);
    if (np && !np.slots.some((s) => s.id === e.slotId)) { ui.keepSlot = { pid: op.id, idx: op.slots.findIndex((s) => s.id === e.slotId), id: e.slotId, until: Date.now() + 3000 }; setTimeout(render, 3050); }
  }
  const key = view.pending ? JSON.stringify([view.pending.kind, view.pending.step, view.pending.card, view.pending.spec, view.pending.cards && view.pending.cards.length]) : '';
  if (key !== ui.selKey) { ui.selKey = key; ui.sel = {}; }
  if (!wasMyTurn && view.pending && view.pending.kind === 'turn') { buzz(); sfx('turn'); }
  if (view.pending && ['guard', 'delegate'].includes(view.pending.kind) && ui.selKey !== ui.buzzKey) { ui.buzzKey = ui.selKey; buzz(); }
  // Hide cards that are about to fly in, so they land instead of popping up.
  if (before) planGhosts(events);
  render();
  if (before && events.length) {
    const after = FX.snapshot($app);
    animate(events, before, after, oldView);
  }
}

const GHOST_MS = 4000;
function ghostSlot(id, ms = GHOST_MS) { if (id) ui.ghost[id] = Date.now() + ms; }
function planGhosts(events) {
  for (const e of events) {
    if (e.type === 'discarded' && e.slotId) ghostSlot(e.slotId);
    if (e.type === 'filled' || e.type === 'gave' || e.type === 'replaced') ghostSlot(e.slotId);
    if (e.type === 'snap' && !e.ok) ghostSlot(e.newSlot);
    if (e.type === 'guardUsed' && !e.ok) ghostSlot(e.newSlot);
    if (e.type === 'swapped') { ghostSlot(e.a); ghostSlot(e.b); }
    if (e.type === 'activated') ghostSlot(e.slotId);
  }
}
function lightUp(ids, cls = 'land') {
  const now = Date.now();
  for (const id of ids) {
    if (!id) continue;
    delete ui.ghost[id];
    ui.lit[id] = now + 1800;
  }
  render();
  for (const id of ids) {
    const el = id && $app.querySelector(`[data-slot="${id}"]`);
    if (el) { el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 600); }
  }
  setTimeout(render, 1850);
}
// Show reveals that waited for their animal.
function release(ids, tag) {
  const now = Date.now();
  for (const id of ids) {
    const rv = id && ui.reveals[id];
    if (rv && rv.hold && (!tag || rv.hold === tag)) { rv.hold = false; rv.start = now; rv.until = rv.dur ? now + rv.dur : Infinity; if (rv.dur) setTimeout(render, rv.dur + 30); }
  }
  render();
}
// Sprites are sized by height; this is how wide each one is.
const ASPECT = { giraffe1: 0.51, giraffe2: 0.624, peacock1: 1.094, peacock2: 1.117, owl: 0.748, cat: 0.89, chameleon: 0.61 };
function slotsOf(view, pid) { const p = view && view.players.find((x) => x.id === pid); return p ? p.slots.map((s) => s.id) : []; }

function announce(card, title, onMe = false, desc = null) {
  return FX.announce({ html: cardSVG(card), title, desc: desc ?? (CARD_DESC[card] || ''), hot: onMe, cc: (CARD_INFO[card] && CARD_INFO[card].color) || '#ffb300' });
}

function animate(events, B, A, oldView) {
  const hand = (pid) => A['hand:' + pid] || B['hand:' + pid];
  const handB = (pid) => B['hand:' + pid] || A['hand:' + pid];
  const C = FX.rectCenter;
  const faces = {};
  for (const e of events) if (e.type === 'reveal') for (const it of e.items) if (it.slotId && it.card) faces[it.slotId] = it.card;
  const av = (pid) => { const el = $app.querySelector(`[data-who="${pid}"] .avatar`); return el ? C(el.getBoundingClientRect()) : C(hand(pid)); };
  for (const e of events) {
    switch (e.type) {
      case 'roundStart': {
        FX.enqueue(async () => {
          const ids = [];
          let i = 0;
          for (const p of ui.view.players) for (const sid of slotsOf(ui.view, p.id)) { ids.push(sid); FX.fly(A.deck, A[sid], { dur: 380, delay: 45 * i++ }); }
          await FX.wait(380 + 45 * i);
          for (const id of ids) delete ui.ghost[id];
          render();
        });
        break;
      }
      case 'drewHidden': case 'took':
        break; // the card stays lifted over its pile until the player decides
      case 'discarded': {
        const src = e.from === 'discard' ? 'discard' : 'deck';
        const from = B.held || B[src];
        const mine = e.pid === ui.me;
        const keptFace = mine && oldView && oldView.pending && oldView.pending.name ? oldView.pending.name : (e.from === 'discard' && ui.heldPublic ? ui.heldPublic.card : null);
        FX.enqueue(async () => {
          if (e.slotId && e.from === 'discard' && keptFace) {
            // a floor card everyone saw: it grows, travels face-up, then turns over
            await Promise.all([
              FX.flyShow(from, A[e.slotId], keptFace),
              FX.fly(B[e.slotId] || A[e.slotId], A.discard, { flipTo: e.card, dur: 750, delay: 650 }),
            ]);
            lightUp([e.slotId]);
          } else if (e.slotId) {
            await Promise.all([
              FX.fly(from, A[e.slotId], keptFace ? { face: keptFace, flipTo: 'back', dur: 750 } : { dur: 750 }),
              FX.fly(B[e.slotId] || A[e.slotId], A.discard, { flipTo: e.card, dur: 750, delay: 60 }),
            ]);
            lightUp([e.slotId]);
          } else {
            await FX.fly(from, A.discard, { face: e.card, dur: 650 });
          }
          ui.heldPublic = null;
        });
        break;
      }
      case 'filled':
        FX.enqueue(async () => { await FX.fly(B.held || B.deck, A[e.slotId], { dur: 650 }); lightUp([e.slotId]); });
        break;
      case 'peeked': {
        if (e._skip) { release([e.slotId], e); break; }
        const nf = e._nf;
        FX.enqueue(async () => {
          const r0 = A[e.slotId] || B[e.slotId];
          const to = hand(e.pid);
          const d = C(B.discard || A.discard || r0);
          let animal = null, rest = null, back = null;
          if (nf && r0 && e.pid === e.owner) {
            // 7 / 8: the owl comes to the card, its eyes light up and go out, then the card shows
            const z = CH(); rest = frontOf(r0, z * 0.85); animal = FX.sprite('owl', z);
            sfx('cOwl'); await FX.pop(animal, d);
            await FX.move(animal, d, rest, 800, { lift: 40 });
            await FX.eyes(animal, [[0.153, 0.279], [0.441, 0.262]], 0.2, 3);
          } else if (nf && r0) {
            // 9 / 10: the giraffe stands by the card and stretches its neck right over it
            const H = CH() * 1.35, c = C(r0); rest = frontOf(r0, H * 0.62); animal = FX.sprite('giraffe1', H);
            const flip = c.x < rest.x - 4 ? -1 : 1; if (flip < 0) animal.dataset.flip = '1';
            sfx('cGiraffe'); await FX.pop(animal, d);
            await FX.move(animal, d, rest, 850, { lift: 30 });
            animal.src = 'cards/chars/giraffe2.webp';
            const reach = { x: c.x - flip * (0.73 - 0.5) * ASPECT.giraffe2 * H, y: c.y - (0.1 - 0.5) * H };
            await FX.move(animal, rest, reach, 420, { lift: 0, ease: 'ease-out' });
            back = reach;
          }
          release([e.slotId], e);
          const known = e.pid === ui.me && ui.reveals[e.slotId] ? ui.reveals[e.slotId].card : null;
          ghostSlot(e.slotId, 2500); render();
          if (e.pid === e.owner) {
            // looking at your own card: it lifts and turns toward you, then goes back
            await FX.fly(r0, { left: r0.left, top: r0.top - 40, width: r0.width, height: r0.height }, known ? { face: known, dur: 450 } : { dur: 450 });
            await FX.wait(known ? 700 : 300);
            await FX.fly({ left: r0.left, top: r0.top - 40, width: r0.width, height: r0.height }, r0, known ? { face: known, flipTo: 'back', dur: 400 } : { dur: 400 });
          } else {
            await FX.fly(r0, to, known ? { face: known, dur: 550 } : { dur: 550 });
            await FX.wait(known ? 700 : 250);
            await FX.fly(to, r0, known ? { face: known, flipTo: 'back', dur: 500 } : { dur: 500 });
          }
          lightUp([e.slotId]);
          if (animal && back) { animal.src = 'cards/chars/giraffe1.webp'; await FX.move(animal, back, rest, 300, { lift: 0 }); }
          if (animal) FX.vanish(animal, rest);
        });
        break;
      }
      case 'markerOff':
        FX.enqueue(() => FX.fly(B[e.slotId] || A[e.slotId], A.discard, { face: e.card, dur: 600 }));
        break;
      case 'snap':
        FX.enqueue(async () => {
          if (e.ok) { await FX.fly(B[e.slotId], A.discard, { flipTo: e.card, dur: 560 }); }
          else {
            const el = $app.querySelector(`[data-slot="${e.slotId}"]`);
            if (el) { el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 520); }
            await FX.wait(450);
            if (e.newSlot) await FX.flyShow(B.discard, A[e.newSlot], e.penalty);
            lightUp([e.newSlot, e.slotId]);
          }
        });
        break;
      case 'gave':
        FX.enqueue(async () => {
          const r = A[e.slotId];
          if (e.penalty || !r || !B.discard) { if (e.card) await FX.flyShow(B.discard, A[e.slotId], e.card); else await FX.fly(B.discard, A[e.slotId], { dur: 620 }); lightUp([e.slotId]); return; }
          // the bee picks the card up off the floor and carries it, swaying, to the slot
          const z = CH() * 0.8, bee = FX.sprite('bee', z);
          sfx('cBee'); await FX.pop(bee, FX.carryEnd(bee, B.discard, r));
          await FX.wait(150);
          await FX.carry(bee, B.discard, r, { face: e.card || null, flipTo: e.card ? 'back' : undefined, dur: 1400, wiggle: 16, waves: 4, lift: 60 });
          lightUp([e.slotId]); await FX.wait(150); FX.vanish(bee, FX.carryEnd(bee, r));
        });
        break;
      case 'swapped':
        FX.enqueue(async () => {
          const ra = B[e.a] || A[e.a], rb = B[e.b] || A[e.b];
          if (!ra || !rb) { await Promise.all([FX.fly(B[e.a], A[e.b], { dur: 700 }), FX.fly(B[e.b], A[e.a], { dur: 700 })]); lightUp([e.a, e.b]); return; }
          // the glowing-eyed monkey stands at the player who swaps, the sad one at the victim
          const z = CH() * 0.85, fa = frontOf(ra, z), fb = frontOf(rb, z);
          const m1 = FX.sprite('monkeyHappy', z), m2 = FX.sprite('monkeySad', z);
          sfx('cSwap'); await Promise.all([FX.pop(m1, fa), FX.pop(m2, fb)]);
          await FX.wait(250);
          // they pick the cards up…
          ghostSlot(e.a, 4000); ghostSlot(e.b, 4000); render();
          m1.src = 'cards/chars/monkeyHappyCard.webp'; m2.src = 'cards/chars/monkeySadCard.webp';
          await FX.wait(200);
          // …and swap places
          const ta = frontOf(A[e.b] || rb, z), tb = frontOf(A[e.a] || ra, z);
          await Promise.all([FX.move(m1, fa, ta, 800, { lift: 50 }), FX.move(m2, fb, tb, 800, { lift: 50 })]);
          m1.src = 'cards/chars/monkeyHappy.webp'; m2.src = 'cards/chars/monkeySad.webp';
          lightUp([e.a, e.b]); await FX.wait(250);
          FX.vanish(m1, ta); FX.vanish(m2, tb);
        });
        break;
      case 'replaced':
        FX.enqueue(async () => {
          const r = A[e.slotId] || B[e.slotId];
          const old = faces[e.slotId];
          if (!r) return;
          const z = CH() * 0.9, f = frontOf(r, z), m = FX.sprite('mummy', z), p = C(r), d = C(B.discard || A.discard || r);
          ghostSlot(e.slotId, 8000); render();
          sfx('cCurse'); await FX.pop(m, d);
          // the cursed card turns face-up for everyone while the mummy walks to it…
          const shown = old ? FX.showAt(r, old) : null;
          await FX.move(m, d, f, 900, { lift: 30 });
          if (shown) await FX.wait(250);
          // …it touches it and the card crumbles to dust, never to be seen again
          await m.animate([{ translate: '0 0' }, { translate: `${(p.x - f.x) * 0.25}px ${(p.y - f.y) * 0.25}px` }, { translate: '0 0' }], { duration: 300 }).finished.catch(() => {});
          if (shown) { FX.puffs(p, 10, 'radial-gradient(circle, rgba(230,200,130,.9), rgba(120,80,30,0))'); await shown.dissolve(); }
          // then it fetches a new card from the deck and puts it in the same slot
          const dk = A.deck || B.deck, top = FX.carryEnd(m, dk, r);
          await FX.move(m, f, top, 450, { lift: 30 });
          await FX.carry(m, dk, r, { dur: 900, wiggle: 6, waves: 2, lift: 30 });
          lightUp([e.slotId]); await FX.wait(150); FX.vanish(m, FX.carryEnd(m, r));
        });
        break;
      case 'tornado':
        FX.enqueue(async () => {
          const ids = slotsOf(ui.view, e.pid);
          const h = hand(e.pid); if (!h) return;
          const z = CH() * 1.1, c = frontOf(h, z), t = FX.sprite('tornado-anim', z);
          sfx('cTornado'); FX.pop(t, c);
          for (const id of ids) ghostSlot(id, 3500); render();
          const lifted = (r) => ({ left: r.left - r.width * 0.15, top: r.top - r.height * 0.15, width: r.width * 1.3, height: r.height * 1.3 });
          // the cards turn face-up for a moment, then the wind takes them
          await Promise.all(ids.map((id) => { const r = B[id] || A[id]; return r ? FX.fly(r, lifted(r), { face: faces[id], dur: 300 }) : null; }));
          await Promise.all(ids.map((id) => { const r = B[id] || A[id]; return r ? FX.fly(lifted(r), lifted(r), { face: faces[id], dur: 700 }) : null; }));
          const spot = (i) => ({ left: c.x - 22 + Math.cos(i * 1.6) * 34, top: c.y - z * 0.45 + Math.sin(i * 1.6) * 26, width: 44, height: 62 });
          await Promise.all(ids.map((id, i) => { const r = B[id] || A[id]; return r ? FX.fly(lifted(r), spot(i), { face: faces[id], dur: 800 }) : null; }));
          await Promise.all(ids.map((id, i) => FX.fly(spot(i), A.discard, { face: faces[id], dur: 520, delay: i * 70 })));
          FX.vanish(t, c);
          await Promise.all(ids.map((id, i) => FX.fly(A.deck, A[id], { dur: 480, delay: i * 70 })));
          lightUp(ids);
        });
        break;
      case 'shuffled': {
        const nf = e._nf;
        FX.enqueue(async () => {
          const ids = slotsOf(ui.view, e.pid);
          let w = null, f = null;
          // 20 (the cat) and Choose · Shuffle (the wizard monkey): it runs from the floor
          // to the player and shakes hard and fast while his cards get mixed up
          const who = nf ? 'cat' : ui.chooseOpt === 'shuffle' ? 'wizard' : null;
          if (ui.chooseOpt === 'shuffle') ui.chooseOpt = null;
          const h = who && hand(e.pid);
          if (h) {
            const z = CH() * (who === 'cat' ? 1 : 0.9), d = C(B.discard || A.discard || h); f = frontOf(h, z * 0.9); w = FX.sprite(who, z);
            sfx(who === 'cat' ? 'cCat' : 'cMagic'); await FX.pop(w, d); await FX.move(w, d, f, 750, { lift: 40 });
            const kf = []; for (let i = 0; i < 14; i++) kf.push({ transform: FX.place(w, f.x + (i % 2 ? 9 : -9), f.y + (i % 4 < 2 ? -1 : 1) * 4, `rotate(${i % 2 ? 7 : -7}deg)`) });
            kf.push({ transform: FX.place(w, f.x, f.y) });
            w.animate(kf, { duration: 900 });
            if (who === 'wizard') FX.sparks(C(h), 12, 50);
          }
          for (const id of ids) { const el = $app.querySelector(`[data-slot="${id}"]`); if (el) { el.classList.add('shuffling'); setTimeout(() => el.classList.remove('shuffling'), 720); } }
          await FX.wait(w ? 900 : 720);
          if (w) FX.vanish(w, f);
          lightUp(ids, 'none');
        });
        break;
      }
      case 'willSkip':
        FX.enqueue(async () => {
          const h = hand(e.pid); if (!h) return;
          const z = CH() * 0.85, f = frontOf(h, z), w = FX.sprite('wizard', z);
          sfx('cMagic'); await FX.pop(w, f); FX.sparks(av(e.pid), 12, 46);
          await FX.wait(700); FX.vanish(w, f);
        });
        break;
      case 'skipped':
        FX.enqueue(async () => {
          const at = av(e.pid); const t = document.createElement('div'); t.className = 'skip-pop'; t.textContent = 'فوّت دوره ⏭';
          t.style.left = at.x + 'px'; t.style.top = at.y + 'px'; document.getElementById('fx').appendChild(t);
          await t.animate([{ transform: 'translate(-50%,-50%) scale(0)' }, { transform: 'translate(-50%,-90%) scale(1.15)', offset: 0.25 }, { transform: 'translate(-50%,-90%) scale(1)', offset: 0.85 }, { transform: 'translate(-50%,-110%) scale(1)', opacity: 0 }], { duration: 1500 }).finished.catch(() => {});
          t.remove();
        });
        break;
      case 'chose':
        ui.chooseOpt = e.option;
        if (e.option === 'peek') FX.enqueue(async () => {
          const dk = A.deck; if (!dk) return;
          const z = CH() * 0.85, f = frontOf(dk, z), w = FX.sprite('wizard', z);
          sfx('cMagic'); await FX.pop(w, f); FX.sparks(C(dk), 10, 40); await FX.wait(600); FX.vanish(w, f);
        });
        break;
      case 'copied':
        FX.enqueue(async () => {
          const d = A.discard; if (!d) return;
          const z = CH() * 0.9, f = frontOf(d, z), pr = FX.sprite('parrot', z), p = C(d);
          sfx('cParrot'); await FX.pop(pr, f);
          const big = { left: p.x - d.width * 0.8, top: p.y - d.height * 0.8, width: d.width * 1.6, height: d.height * 1.6 };
          await FX.fly(d, big, { face: e.card, dur: 300 }); FX.sparks(p, 12, 55);
          await FX.fly(big, big, { face: e.card, dur: 700 }); await FX.fly(big, d, { face: e.card, dur: 250 });
          FX.vanish(pr, f);
        });
        break;
      case 'effect':
        // golden played by someone else: the golden monkey runs to his hand just like
        // the 15's chameleon, but his cards stay hidden from me (only he sees them)
        if (e.card === 'golden' && e.pid !== ui.me) FX.enqueue(async () => {
          const h = hand(e.pid);
          if (!h) return;
          const z = CH() * 0.95, d = C(B.discard || A.discard || h), ch = FX.sprite('gold1', z);
          const to = { x: C(h).x, y: C(h).y - h.height * 0.1 };
          sfx('cGolden'); await FX.pop(ch, d);
          ch.dataset.flip = to.x > d.x ? '1' : '';
          const tk = FX.flicker(ch, 'gold1', 'gold2');
          await FX.walk(ch, d, to, 700);
          FX.sparks(to, 10, 34);
          await FX.wait(700); clearInterval(tk); FX.vanish(ch, to);
        });
        if (e.card === 'extra') FX.enqueue(async () => {
          // the octopus pops out of the deck, takes two cards and lays them in front
          // of the player, where he plays them from; then it goes and they stay
          const dk = A.deck || B.deck;
          const spots = [...$app.querySelectorAll(`[data-xtra="${e.pid}"] .xc`)].map((el) => el.getBoundingClientRect());
          if (!dk || !spots.length) { ui.xReady = true; render(); return; }
          const mine = e.pid === ui.me && ui.view.pending && ui.view.pending.kind === 'extra' ? ui.view.pending.cards.map((c) => c.name) : [];
          const z = CH(), p = C(dk), o = FX.sprite('octopus', z), o0 = { x: p.x, y: p.y - z * 0.3 };
          sfx('cBubble'); await FX.pop(o, o0);
          await FX.wait(200);
          const xs = spots.map(C), mid = { x: xs.reduce((a, b) => a + b.x, 0) / xs.length, y: xs.reduce((a, b) => a + b.y, 0) / xs.length };
          const near = frontOf({ left: mid.x - 1, top: mid.y - spots[0].height / 2, width: 2, height: spots[0].height }, z);
          await Promise.all([
            FX.move(o, o0, near, 800, { lift: 40 }),
            ...spots.map((sp, i) => FX.fly(dk, sp, mine[i] ? { flipTo: mine[i], dur: 800, delay: 80 + i * 110 } : { dur: 800, delay: 80 + i * 110 })),
          ]);
          ui.xReady = true; render();
          await FX.wait(250); FX.vanish(o, near);
        });
        break;
      case 'plus':
        FX.enqueue(async () => {
          const r = A[e.slotId]; if (!r) return;
          const z = CH(), p = C(r), d = C(B.discard || r), el = FX.sprite('elephant1', z);
          sfx('cElephant'); await FX.pop(el, d);
          const seat = { x: p.x, y: p.y - z * 0.18 };
          await Promise.all([FX.move(el, d, frontOf(r, z), 650, { lift: 20 }), FX.fly(B.discard, A[e.slotId], { face: e.card, dur: 650 })]);
          el.src = 'cards/chars/elephant2.webp';
          await FX.move(el, frontOf(r, z), seat, 220, { lift: 30, ease: 'ease-in', to: 'scaleY(.88) scaleX(1.08)' });
          sfx('cThud'); FX.shakeScreen(); FX.puffs({ x: p.x, y: p.y + 10 }, 7);
          lightUp([e.slotId]); await FX.wait(550); FX.vanish(el, seat);
        });
        break;
      case 'freeze':
        FX.enqueue(async () => {
          const r = A[e.slotId]; if (!r) return;
          const z = CH() * 0.9, p = C(r), d = C(B.discard || r), f = frontOf(r, z), pg = FX.sprite('penguin', z);
          sfx('cFreeze'); await FX.pop(pg, d);
          await Promise.all([FX.move(pg, d, f, 650, { lift: 10, to: 'rotate(8deg)' }), FX.fly(B.discard, A[e.slotId], { face: e.card, dur: 650 })]);
          sfx('cCrack'); FX.sparks(p, 10, 34);
          const ice = document.createElement('div'); ice.className = 'chr-ice';
          Object.assign(ice.style, { left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px' });
          document.getElementById('fx').appendChild(ice);
          ice.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.3 }, { transform: 'scale(1)', opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1100 }).finished.catch(() => {}).then(() => ice.remove());
          lightUp([e.slotId]); await FX.wait(500); FX.vanish(pg, f);
        });
        break;
      case 'cleared':
        if (e.what === 'card') FX.enqueue(async () => {
          const r = B[e.slotId]; if (!r || e.card === 'guard') return FX.fly(B[e.slotId], A.discard, { flipTo: ui.view.discardTop, dur: 520 });
          // the bin stands on the floor pile in the middle; the card leaves its plank and drops in
          const d = A.discard || B.discard, dc = C(d), z = CH() * 1.05, at = { x: dc.x, y: dc.y - z * 0.15 }, can = FX.sprite('trash', z);
          await FX.pop(can, at);
          await FX.fly(r, { left: at.x - r.width * 0.35, top: at.y - z * 0.55, width: r.width * 0.7, height: r.height * 0.7 }, { flipTo: ui.view.discardTop, dur: 560 });
          can.src = 'cards/chars/trashCard.webp'; sfx('cTrash'); setTimeout(() => sfx('cWin'), 250);
          can.animate([0, -12, 10, -5, 0].map((r) => ({ transform: FX.place(can, at.x, at.y, `rotate(${r}deg)`) })), { duration: 320 });
          FX.puffs({ x: at.x, y: at.y - z * 0.35 }, 4); await FX.wait(800); FX.vanish(can, at);
        });
        break;
      case 'activated':
        FX.enqueue(async () => {
          const r0 = B[e.slotId] || A[e.slotId];
          if (r0) { const z = CH() * 0.85, f = frontOf(r0, z), w = FX.sprite('wizard', z); sfx('cMagic'); await FX.pop(w, f); FX.sparks(C(r0), 14, 46); await FX.wait(450); FX.vanish(w, f); }
          await Promise.all([FX.fly(B[e.slotId], A.discard, { face: e.card, dur: 560 }), FX.fly(B.discard, A[e.slotId], { face: 'choose', flipTo: 'back', dur: 560, delay: 150 })]);
          lightUp([e.slotId]);
        });
        break;
      case 'guarded':
        if (e.ok) FX.enqueue(async () => { const h = hand(e.pid); if (!h) return; const z = CH(), at = frontOf(h, z), g = FX.sprite('gorilla1', z); sfx('cGorilla'); await FX.pop(g, at); await gorillaSlam(g, at); FX.vanish(g, at); });
        break;
      case 'guardUsed':
        FX.enqueue(async () => {
          if (e.ok) { const h = hand(e.pid); if (h) { const z = CH(), at = frontOf(h, z), g = FX.sprite('gorilla1', z); sfx('cGorilla'); await FX.pop(g, at); await gorillaSlam(g, at); FX.vanish(g, at); } }
          if (e.ok) { await FX.fly(B[e.guardSlot], A.discard, { face: 'guard', dur: 560 }); lightUp([e.slotId]); }
          else if (e.newSlot) { await FX.flyShow(B.discard, A[e.newSlot], e.penalty); lightUp([e.newSlot]); }
        });
        break;
      case 'reveal': {
        const nf = e._nf;
        if (nf) {
          const ids = e.items.map((it) => it.slotId).filter((id) => A[id]);
          if (nf.card === 'n15' || nf.card === 'golden') FX.enqueue(async () => {
            // 15 (and the golden card, same show and same timing): the animal runs onto
            // the hand and every card turns over at once
            if (!ids.length) return release(e.items.map((it) => it.slotId), e);
            const gold = nf.card === 'golden';
            const z = CH() * 0.95, d = C(B.discard || A.discard || A[ids[0]]), ch = FX.sprite(gold ? 'gold1' : 'chameleon', z);
            const mid = A[ids[Math.floor((ids.length - 1) / 2)]], to = { x: C(mid).x, y: C(mid).y - mid.height * 0.1 };
            sfx(gold ? 'cGolden' : 'cChameleon'); await FX.pop(ch, d);
            ch.dataset.flip = to.x > d.x ? '1' : '';
            const tk = gold ? FX.flicker(ch, 'gold1', 'gold2') : 0;
            await FX.walk(ch, d, to, 700);
            release(ids, e); for (const id of ids) FX.sparks(C(A[id]), 8, 30);
            await FX.wait(700); if (tk) clearInterval(tk); FX.vanish(ch, to);
          });
          else FX.enqueue(async () => {
            // 5 / 6: the peacock walks to the card and fans its tail as the card turns over
            const id = ids[0]; if (!id) return release(e.items.map((it) => it.slotId), e);
            const r = A[id], z = CH(), d = C(B.discard || A.discard || r), f = frontOf(r, z * 0.85), pk = FX.sprite('peacock1', z);
            sfx('cPeacock'); await FX.pop(pk, d);
            await FX.move(pk, d, f, 850, { lift: 40 });
            pk.src = 'cards/chars/peacock2.webp';
            pk.animate([0.9, 1.15, 1].map((k) => ({ transform: FX.place(pk, f.x, f.y, `scale(${k})`) })), { duration: 380, easing: 'ease-out' });
            release([id], e); FX.sparks(C(r), 12, 46);
            await FX.wait(1400); FX.vanish(pk, f);
          });
          break;
        }
        if (ui.chooseOpt === 'observe' && e.items.length > 1) { ui.chooseOpt = null; FX.enqueue(async () => {
          const r = A.discard; if (!r) return; const z = CH() * 0.85, f = frontOf(r, z), w = FX.sprite('wizard', z);
          sfx('cMagic'); await FX.pop(w, f); for (const it of e.items) if (A[it.slotId]) FX.sparks(C(A[it.slotId]), 8, 30);
          await FX.wait(800); FX.vanish(w, f); }); }
        for (const it of e.items) if (it.slotId) lightUp([it.slotId], 'none');
        break;
      }
    }
  }
}

const FX_CARD = { freeze: 'freeze', plus: 'plus', golden: 'golden', tornado: 'tornado' };
function soundFor(e) {
  switch (e.type) {
    case 'drewHidden': case 'took': return sfx('draw');
    case 'discarded': case 'filled': case 'gave': case 'cleared': case 'markerOff': return sfx('place');
    case 'replaced': case 'swapped': return sfx('swap');
    case 'snap': return sfx(e.ok ? 'snapOk' : 'snapBad');
    case 'shuffled': case 'reshuffle': return sfx('shuffle');
    case 'tornado': return sfx('tornado');
    case 'roundStart': return sfx('deal');
    case 'reveal': case 'peeked': return e.type === 'peeked' && ui.numFx && ui.numFx.card === 'golden' && ui.numFx.pid === e.pid ? null : sfx('flip');
    case 'targeted': if ((e.targets || [e.target]).includes(ui.me) && e.by !== ui.me) sfx('alert'); return;
    case 'guarded': if (e.ok) sfx('guard'); return;
    case 'guardUsed': if (e.ok) sfx('guard'); return;
    case 'banana': return sfx('banana');
    case 'roundEnd': return sfx('drum');
    case 'gameOver': return sfx((e.winners || []).includes(ui.me) ? 'win' : 'lose');
  }
}

// "كارت رقم 2 عند بيبو" — slot numbers as shown on the table
function slotNo(owner, slotId) {
  const p = ui.view && ui.view.players.find((x) => x.id === owner);
  const i = p ? p.slots.findIndex((x) => x.id === slotId) : -1;
  return i >= 0 ? i + 1 : null;
}
function cardAt(owner, slotId, me = false) {
  const k = slotNo(owner, slotId);
  const who = owner === ui.me ? (me ? 'كارتك' : 'كارتك') : `كارت ${pname(owner)}`;
  return k ? `${who} رقم ${k}` : who;
}

function handleEvent(e) {
  soundFor(e);
  const n = (pid) => pname(pid);
  const now = Date.now();
  // a number card's power: its animal shows the result (see animate)
  if (e.type === 'effect') { ui.numFx = NUM_FX.has(e.card) || e.card === 'golden' ? { card: e.card, pid: e.pid } : null; if (e.card === 'extra') { ui.xReady = false; setTimeout(() => { if (ui.xReady === false) { ui.xReady = true; render(); } }, 9000); } }
  // Each event is tagged with the number card it belongs to right here, in order,
  // because later events of the same batch may already end the turn.
  const nfx = ui.numFx;
  // golden: no card-by-card look, only the 15-style show of the whole hand
  if (nfx && e.type === 'peeked' && nfx.card === 'golden' && nfx.pid === e.pid) e._skip = true;
  if (nfx && e.type === 'peeked' && ['n7', 'n8', 'n9', 'n10'].includes(nfx.card) && nfx.pid === e.pid) { e._nf = nfx; ui.numFx = null; ui.numHold = { slot: e.slotId, tag: e }; }
  if (nfx && e.type === 'shuffled' && nfx.card === 'n20' && nfx.pid === e.pid) { e._nf = nfx; ui.numFx = null; }
  if (nfx && e.type === 'reveal' && ['n5', 'n6', 'n15', 'golden'].includes(nfx.card) && e.items.length && e.items.every((it) => it.owner === nfx.pid)) { e._nf = nfx; ui.numFx = null; }
  if (e.type === 'discarded' || e.type === 'roundStart' || e.type === 'roundEnd') { ui.numFx = null; ui.numHold = null; }
  // a cursed card is gone for good: it never shows again in its old slot
  if (e.type === 'replaced') delete ui.reveals[e.slotId];
  countMatch(e);
  switch (e.type) {
    case 'roundStart': {
      ui.reveals = {}; ui.lastRoundEnd = null;
      const kind = e.tiebreak ? 'جولة فاصلة' : e.kind && e.kind !== 'normal' ? `جولة ${kindLabel(e.kind)}` : '';
      banner(`الجولة ${e.round}${kind ? '<br><small style="font-size:.5em">' + kind + '</small>' : ''}`, 1400);
      break;
    }
    case 'reveal':
      for (const it of e.items) {
        if (it.deckTop) ui.peek = { card: it.card, until: now + e.dur };
        else ui.reveals[it.slotId] = { card: it.card, until: e.dur ? now + e.dur : Infinity, start: now, dur: e.dur, hold: e._nf ? e : ui.numHold && ui.numHold.slot === it.slotId ? ui.numHold.tag : false };
      }
      if (e.dur) setTimeout(render, e.dur + 30);
      ui.numHold = null;
      break;
    case 'go':
      for (const k of Object.keys(ui.reveals)) if (ui.reveals[k].until === Infinity) ui.reveals[k].until = now;
      banner('يلا!', 900);
      break;
    case 'ready': if (e.pid !== ui.me) log(`${n(e.pid)} جاهز`); break;
    case 'peeked': log(e.pid === e.owner ? `${n(e.pid)} بص على ${e.owner === ui.me ? 'كارتك' : 'كارته'} رقم ${slotNo(e.owner, e.slotId) || ''}` : `${n(e.pid)} بص على ${cardAt(e.owner, e.slotId)}`); break;
    case 'targeted': { const ts = (e.targets || [e.target]).filter((t) => t !== e.by); if (ts.length) log(`${n(e.by)} لعب ${e.option ? 'Choose · ' + OPTION_AR[e.option][0] : cardName(e.card)}${e.viaCopy ? ' بـ Copy' : ''} على ${ts.map(n).join(' و')}`); break; }
    case 'discarded': if (!e.timeout) log(e.replaced ? `${n(e.pid)} بدّل ورمى ${cardName(e.card)}` : `${n(e.pid)} رمى ${cardName(e.card)}`); else log(`${n(e.pid)} خلص وقته`); break;
    case 'took': log(`${n(e.pid)} خد ${cardName(e.card)} من الأرض`); ui.heldPublic = { pid: e.pid, card: e.card }; break;
    case 'snap': log(e.ok ? `${n(e.pid)} بصّر ${cardName(e.card)} ✓` : e.penalty ? `${n(e.pid)} بصّر غلط (${cardName(e.card)}) ولبس ${cardName(e.penalty)}${e.under ? ' اللي كان تحت الأمر' : ''}` : `${n(e.pid)} بصّر غلط (${cardName(e.card)})`); break;
    case 'banana': ui.bananaCall = { pid: e.pid, at: Date.now() }; setTimeout(() => { if (ui.bananaCall && Date.now() - ui.bananaCall.at >= 2300) { ui.bananaCall = null; render(); } }, 2400); log(`${n(e.pid)} قال بانانا — كل واحد ليه دور أخير`); break;
    case 'effect': if (CARD_INFO[e.card].tier === 'cmd') log(`${n(e.pid)} شغّل ${cardName(e.card)}${e.viaCopy ? ' (Copy)' : ''}`); break;
    case 'gave': log(`${n(e.pid)} لبس ${cardName(e.card)} في الخانة رقم ${slotNo(e.pid, e.slotId) || ''}`); break;
    case 'swapped': log(`اتبدل ${cardAt(e.pa, e.a)} مع ${cardAt(e.pb, e.b)}`); break;
    case 'shuffled': log(`كروت ${n(e.pid)} اتخلطت`); break;
    case 'tornado': log(`إعصار غيّر كروت ${n(e.pid)}`); break;
    case 'plus': log(`+5 على ${cardAt(e.owner, e.slotId)}`); break;
    case 'freeze': log(`${cardAt(e.owner, e.slotId)} اتجمد ❄️`); break;
    case 'unfreeze': log(`التجميد خلص عند ${n(e.owner)}`); break;
    case 'guardUsed': log(e.ok ? `${n(e.pid)} استخدم Guard وشال ${e.what === 'plus' ? '+5' : 'التجميد'}` : `${n(e.pid)} كشف كارت غلط ولبس ${cardName(e.penalty || 'n0')}`); break;
    case 'guarded':
      if (e.self) {
        log(e.ok ? `${n(e.pid)} رفض ${cardName(e.card)} بـ Guard` : `${n(e.pid)} كشف كارت غلط ولبس كارت — و${cardName(e.card)} هيتنفذ`);
      } else log(e.ok ? `${n(e.pid)} صدّ ${cardName(e.card)} بـ Guard!` : `${n(e.pid)} كشف كارت غلط ولبس كارت`);
      break;
    case 'skipped': log(`${n(e.pid)} فوّت دوره`); break;
    case 'willSkip': log(`${n(e.pid)} هيفوّت دوره الجاي`); break;
    case 'delegated': if (e.owner !== e.exec) log(`${n(e.exec)} هينفذ بدل ${n(e.owner)}`); break;
    case 'finished': log(`${n(e.pid)} خلّص كروته!`); break;
    case 'finalLap': log('آخر لفة!'); break;
    case 'reshuffle': log('الأرض اتخلطت وبقت كومة جديدة'); break;
    case 'activated': log(`${n(e.pid)} فعّل ${cardName(e.card)}`); break;
    case 'activateFailed': log(`${n(e.pid)} فعّل كارت مش أمر ولبس كارت`); break;
    case 'chose': log(`${n(e.pid)} اختار ${OPTION_AR[e.option][0]}`); break;
    case 'peekedDeck': if (e.pid !== ui.me) log(`${n(e.pid)} شاف أول كارت في الكومة`); break;
    case 'noEffect':
      if (e.taken) log(`${cardName(e.card)} اتاخد من الأرض — قوته راحت`);
      else if (e.card === 'guard') log('الـ Guard مالقاش +5 ولا تجميد يشيله');
      break;
    case 'cleared': log(e.card === 'guard' ? `${n(e.pid)} شال ${e.what === 'plus' ? '+5' : 'التجميد'} من ${cardAt(e.pid, e.slotId)} بالـ Guard` : `${n(e.pid)} استخدم Clear على ${cardAt(e.pid, e.slotId)}`); break;
    case 'roundEnd': ui.lastRoundEnd = e; break;
    case 'gameOver': ui.gameOver = e; break;
  }
}

// ------------------------------------------------------------ actions
function send(a) {
  if (!ui.conn) return;
  ui.conn.act(a);
}

function startBots() {
  const s = ui.setup;
  LS.set('setup', s);
  const n = s.mode === 'solo' && s.count === 3 ? 3 : 4;
  const botNames = pickBotNames(n - 1, LS.get('lastBots') || []);
  LS.set('lastBots', botNames);
  const players = [{ id: 'me', name: ui.name || 'أنا', av: myAvatar(), fr: myFrame() }];
  for (let i = 1; i < n; i++) players.push({ id: 'b' + i, name: botNames[i - 1], bot: s.level, av: 'bot' + (i - 1) });
  const host = new Host({ mode: s.mode, players, timed: s.timed, rounds: validRounds(s.rounds), beginner: !!s.beginner, botDelay: /fast/.test(location.search) ? 40 : 550 });
  ui.me = 'me';
  ui.conn = { act: (a) => host.act('me', a), leave: () => host.destroy(), isHost: true, host, local: true };
  ui.screen = 'game';
  ui.view = null; ui.reveals = {}; ui.logs = []; ui.gameOver = null; ui.lastRoundEnd = null; resetUpdates();
  host.subscribe('me', onUpdate);
}

// ------------------------------------------------------------ how to play: a guided game
function startTutorial() {
  const host = new TutorialHost({ me: { id: 'me', name: ui.name || 'أنا', av: myAvatar(), fr: myFrame() }, botDelay: /fast/.test(location.search) ? 40 : 900 });
  ui.tutorial = host; ui.story = null; ui.sheet = null; ui.me = 'me';
  ui.conn = { act: (a) => { const r = host.tryAct(a); if (!r.ok) tutNudge(); return r; }, leave: () => host.destroy(), isHost: true, host, local: true };
  ui.screen = 'game';
  ui.view = null; ui.reveals = {}; ui.logs = []; ui.gameOver = null; ui.lastRoundEnd = null; resetUpdates();
  host.subscribe('me', onUpdate);
}
function tutNudge() {
  ui.sel = {};
  const b = $app.querySelector('.tut-coach');
  if (b) { b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge'); }
  render();
}
function tutHTML() {
  const h = ui.tutorial;
  if (!h || updQ.length || ui.gameOver) return '';
  const c = h.coach();
  if (!c) return '';
  return `<div class="tut-coach ${c.ok ? 'ok' : ''}" role="status"><img class="tut-parrot" src="cards/ui/parrot.webp" alt="" draggable="false"><div class="tut-bub"><p>${c.text}</p>${c.ok ? '<button class="plank gold mini" data-ui="tut-ok">تمام 👍</button>' : ''}</div></div>`;
}
function tutHighlight() {
  const h = ui.tutorial;
  if (!h || updQ.length) return;
  const c = h.coach();
  if (!c || c.ok || !c.hl) return;
  const sel = typeof c.hl === 'function' ? c.hl(ui.sel || {}) : c.hl;
  const el = $app.querySelector(sel);
  if (el) el.classList.add('tut-hl');
}

// ------------------------------------------------------------ story mode
function startStory(w, i) {
  const st = ST.stage(w, i), W = ST.worldOf(w, i), boss = ST.bossOf(st);
  const names = pickBotNames(3, LS.get('lastBots') || []);
  const players = [{ id: 'me', name: ui.name || 'أنا', av: myAvatar(), fr: myFrame() }];
  const bImg = ST.bossImg(st);
  st.bots.forEach((lv, k) => players.push({ id: 'b' + (k + 1), name: boss && k === 2 ? boss : names[k], bot: lv, av: boss && k === 2 && bImg ? 'boss:' + bImg : 'bot' + k }));
  const host = new Host({ mode: 'solo', players, timed: st.timed, turnSecs: st.turnSecs, rounds: st.rounds, beginner: st.beginner, mods: st.mods, botDelay: /fast/.test(location.search) ? 40 : 550 });
  ui.story = { w, i, table: W.table }; ui.storyRes = null; ui.turnSecs = st.turnSecs || 0; ui.sheet = null;
  ui.me = 'me';
  ui.conn = { act: (a) => host.act('me', a), leave: () => host.destroy(), isHost: true, host, local: true };
  ui.screen = 'game';
  ui.view = null; ui.reveals = {}; ui.logs = []; ui.gameOver = null; ui.lastRoundEnd = null; resetUpdates();
  host.subscribe('me', onUpdate);
}
function storyResult(won, m) {
  const { w, i } = ui.story;
  ui.storyRes = { ...ST.finishStage(w, i, { ...m, won }), w, i };
}
const STAR_I = '<img class="star-i sm" src="cards/ui/star.webp" alt="">';
const starRow = (n, cls = '') => `<span class="st-stars ${cls}">${[1, 2, 3].map((k) => `<img class="star-i" src="cards/ui/${k <= n ? 'star' : 'star-off'}.webp" alt="" draggable="false">`).join('')}</span>`;
// on the map: only the stars actually won, small, under the stage number
const starsWon = (n) => (n ? `<span class="st-won">${Array.from({ length: n }, () => '<img src="cards/ui/star.webp" alt="" draggable="false">').join('')}</span>` : '');
function goalsHTML(st, marks) {
  const first = ST.goalText(st.pass) + (st.req ? ` + ${ST.goalText(st.req)}` : '');
  return `<ul class="st-why"><li class="main ${marks && marks[0] ? 'ok' : ''}">${STAR_I} ${esc(first)}</li>${st.goals.map((g, k) => `<li class="${marks && marks[k + 1] ? 'ok' : ''}">${STAR_I} ${esc(ST.goalText(g))}</li>`).join('')}</ul>`;
}
function storyOverHTML() {
  const r = ui.storyRes, st = ST.stage(r.w, r.i), W = ST.worldOf(r.w, r.i), boss = ST.bossOf(st);
  const nextOk = r.passed && r.w !== 'k' && (r.i < ST.PER_WORLD - 1 || (r.w + 1 < ST.WORLDS.length && !ST.worldLock(r.w + 1)));
  const lines = [];
  if (r.coins) lines.push(`<div class="pr-pay">${COIN}+${fmtN(r.coins)}</div>`);
  for (const g of r.gifts || []) { const it = PF.itemById(g); lines.push(`<div class="pr-gift">🎁 ${({ frame: 'إطار', table: 'ترابيزة', base: 'قاعدة كروت' })[it.kind] || 'هدية'} ${esc(it.name)} بقى بتاعك!</div>`); }
  if (r.prizeChar) lines.push(`<div class="pr-gift big">👑 كسبت الشخصية الحصرية <b>${esc(CHARS[r.prizeChar].name)}</b>! البسها من البروفايل</div>`);
  if (r.worldFull) lines.push(`<div class="pr-gift">🌟 جمعت كل نجوم ${esc(W.name)}! +${fmtN(ST.WORLD_STARS_COINS)}</div>`);
  const talk = st.wBoss ? `<div class="st-talk"><b>${esc(boss)}:</b> ${esc(r.passed ? W.boss.bye : 'هاهاها! ارجع اتمرّن وتعالى تاني.')}</div>` : boss && !r.passed ? `<div class="st-talk"><b>${esc(boss)}:</b> مش النهارده يا صاحبي.</div>` : '';
  return boardWrap(r.passed ? 'عدّيت المرحلة!' : 'المرحلة غلبتك', `
    <div class="st-res"><div class="st-res-t">${esc(ST.stageTitle(st))}</div>${starRow(r.stars, 'big')}
    ${goalsHTML(st, r.marks)}${talk}${lines.join('')}</div>
    ${ui.view && ui.view.players ? `<h4 class="gs-h st-sc-h">النتيجة</h4><div class="plist st-plist">${scoreRows(ui.view, ui.view.winners || (ui.gameOver && ui.gameOver.winners) || [])}</div><p class="wb-hint">دوس على أي لاعب تشوف كروته في كل جولة</p>` : ''}
    <div class="row">
      ${nextOk ? '<button class="plank gold" data-ui="story-next">اللي بعدها</button>' : ''}
      <button class="plank ${nextOk ? 'cream' : 'gold'}" data-ui="story-again">${r.passed ? 'عيدها' : 'جرّب تاني'}</button>
    </div>
    <button class="plank cream" data-ui="story-map">الخريطة</button>`);
}
function storyStageSheet() {
  const { w, i } = ui.stagePick, st = ST.stage(w, i), W = ST.worldOf(w, i), boss = ST.bossOf(st);
  const lv = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', boss: 'بوس' };
  const line = st.wBoss ? W.boss.hi : st.chBoss ? 'عشان تعدّي الفصل لازم تعدّي عليا الأول!' : '';
  return panelSheet('quests st-pnl', esc(ST.stageTitle(st)), `<div class="st-sheet">
    ${boss ? `<div class="st-boss ${ST.bossImg(st) ? 'big' : ''}">${ST.bossImg(st) ? `<img class="st-boss-full" src="chars/boss/${ST.bossImg(st)}.webp" alt="">` : avatarInner('bot2')}<div><b>${esc(boss)}</b>${line ? `<p>«${esc(line)}»</p>` : ''}</div></div>` : ''}
    <div class="st-facts"><span>الروبوتات: ${st.bots.map((b) => lv[b]).join('، ')}</span><span>الجولات (${fmtN(st.n)}): ${st.rounds.map(kindLabel).join(' · ')}</span>${st.timed ? `<span>الدور ${fmtN(st.turnSecs)} ثانية</span>` : '<span>الوقت مفتوح</span>'}${st.beginner ? '<span>كروت المبتدئين</span>' : ''}${W.twist ? `<span>${esc(W.twist)}</span>` : ''}</div>
    ${starRow(ST.starsOf(w, i))}${goalsHTML(st, null)}<p class="pnl-hint">النجمة الأولى لازم عشان المرحلة اللي بعدها تتفتح.</p></div>
    <div class="row"><button class="plank gold" data-ui="story-go">${boss ? 'واجهه!' : 'يلا'}</button><button class="plank cream" data-close="1">رجوع</button></div>`);
}
function renderStory() {
  if (ui.storyW != null) return renderStoryWorld(ui.storyW);
  const total = ST.totalStars();
  // each world is its banner picture: dark with a "?" until it opens, then its boss shows up
  // where the two white bars sit on each world's picture: [top, bottom, left, right] in %
  const WB_POS = [
    [[54.4, 67.9, 44, 73], [83.5, 96.6, 45, 95]], [[52.5, 68, 3, 28], [83.3, 96.6, 2, 60]],
    [[54, 67.4, 44, 72], [83, 96.4, 45, 92]], [[54.6, 69.6, 3, 28], [84.5, 97, 2, 46]],
    [[44.3, 59.9, 47, 72], [73.3, 84.5, 48, 92]], [[57.3, 69.8, 3, 28], [84.1, 96.6, 2, 45]],
    [[52, 64.5, 45, 73], [79.7, 92, 46, 92]], [[57, 69.6, 3, 28], [84, 94.7, 2, 30]],
    [[46.2, 57.1, 47, 72], [69.7, 80.5, 50, 92]], [[55.8, 68.8, 3, 28], [83.8, 96.7, 2, 50]],
  ];
  const at = ([t, b, l, r]) => `top:${t}%;height:${(b - t).toFixed(1)}%;left:${l}%;width:${r - l}%`;
  const banner = (w) => {
    const W = ST.WORLDS[w], lock = ST.worldLock(w), done = ST.worldCleared(w);
    const img = lock && w > 0 ? `cards/worlds/w${w}-lock.webp` : `cards/worlds/w${w}.webp`;
    return `<button class="wb ${lock ? 'lock' : ''}" ${lock ? 'disabled' : `data-sw="${w}"`} aria-label="${esc(W.name)}">
      <img src="${img}" alt="" draggable="false">
      <span class="wb-stars" style="${at((WB_POS[w] || WB_POS[0])[0])}">${fmtN(ST.worldStars(w))} / ${fmtN(ST.PER_WORLD * 3)}</span>
      <span class="wb-sub" style="${at((WB_POS[w] || WB_POS[0])[1])}">${lock ? `🔒 ${esc(lock)}` : done >= ST.PER_WORLD ? 'خلّصته كله ✓' : `${fmtN(done)} / ${fmtN(ST.PER_WORLD)} مرحلة`}</span>
    </button>`;
  };
  const secret = (g) => {
    const S = ST.SECRETS[g], open = ST.secretReady(g), n = ST.starsOf('k', g);
    return `<section class="st-world secret ${open ? '' : 'lock'}" style="background-image:url('cards/maps/${S.map}.webp')">
      <div class="st-head"><b>${open ? esc(S.name) : 'المرحلة السرية ؟؟؟'}</b></div>
      <p class="st-tw">${open ? esc(S.twist) : `🔒 اهزم بوسات العوالم من ${fmtN(g * 10 + 1)} لـ ${fmtN(g * 10 + 10)} عشان تتفتح`}</p>
      <div class="sec-prize">🏆 الجايزة: <b>شخصية حصرية</b> + ${COIN}${fmtN(S.prize.coins)} + لقب</div>
      ${open ? `<div class="st-path one"><button class="st-stone boss ${n ? 'done' : ''}" data-stg="k|${g}"><b>👑</b>${starRow(n)}</button></div>` : ''}
    </section>`;
  };
  let list = '';
  ST.WORLDS.forEach((_, w) => { list += banner(w); if ((w + 1) % 10 === 0 && ST.SECRETS[(w + 1) / 10 - 1]) list += secret((w + 1) / 10 - 1); });
  const soon = `<section class="st-world soon"><div class="st-head"><b>عوالم جديدة جاية قريب 🚧</b></div><p class="st-tw">لسه الرحلة طويلة… خلّص اللي قدامك وخليك جاهز.</p></section>`;
  $app.innerHTML = screen(`
    <div class="pf-bar">${backBtn('home')}${coinPill()}</div>
    <div class="store-title"><span>رحلة الموزة</span></div>
    <div class="st-total"><img class="star-i" src="cards/ui/star.webp" alt=""> <b>${fmtN(total)} / ${fmtN(ST.STARS_TOTAL())}</b></div>
    ${list}${soon}
    ${ui.sheet === 'stage' ? storyStageSheet() : inviteSheet()}`);
}
// The world map: one long picture you scroll up, with a winding path of 100
// stages. Every 10th stage is a chapter boss; the last one is the world boss.
const MAP_GAP = 92, MAP_BOTTOM = 150, MAP_TOP = 330;
const mapX = (i) => 50 + 30 * Math.sin(i * 0.72) + 6 * Math.sin(i * 0.23);
function mapPath(pts) {
  // smooth line through the points (Catmull-Rom as cubic Béziers)
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let k = 0; k < pts.length - 1; k++) {
    const p0 = pts[k - 1] || pts[k], p1 = pts[k], p2 = pts[k + 1], p3 = pts[k + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d;
}
function renderStoryWorld(w) {
  const W = ST.WORLDS[w], cur = ST.nextStage(w), N = ST.PER_WORLD;
  const H = MAP_BOTTOM + (N - 1) * MAP_GAP + MAP_TOP;
  const yOf = (i) => H - (MAP_BOTTOM + i * MAP_GAP);
  const pts = Array.from({ length: N }, (_, i) => [mapX(i), yOf(i)]);
  const doneTo = Math.min(cur, N - 1);
  const nodes = pts.map(([x, y], i) => {
    const st = ST.stage(w, i), open = ST.stageOpen(w, i), n = ST.starsOf(w, i), boss = ST.bossOf(st), img = ST.bossImg(st);
    const cls = `mp-n ${open ? '' : 'lock'} ${n ? 'done' : ''} ${i === cur && open && !n ? 'cur' : ''} ${st.wBoss ? 'wboss' : st.chBoss ? 'cboss' : ''}`;
    const face = st.wBoss ? (img ? `<img class="mp-full" src="chars/boss/${img}.webp" alt="">` : `<span class="mp-face">${avatarInner('bot2')}</span>`)
      : st.chBoss ? `<span class="mp-face">${img ? `<img class="avf" src="chars/boss/${img}-head.webp" alt="">` : avatarInner('bot2')}</span>` : `<img class="mp-disc" src="cards/ui/btn/quests.webp" alt="" draggable="false"><b>${fmtN(i + 1)}</b>`;
    const tag = boss ? `<span class="mp-name">${esc(boss)}</span>` : '';
    const sign = i % ST.PER_CHAPTER === 0 ? `<span class="mp-ch" style="left:${x > 50 ? x - 30 : x + 30}%;top:${y}px">الفصل ${fmtN(i / ST.PER_CHAPTER + 1)}</span>` : '';
    return `${sign}<button class="${cls}" ${open ? `data-stg="${w}|${i}"` : 'disabled'} style="left:${x}%;top:${y}px">${face}${starsWon(n)}${tag}</button>`;
  }).join('');
  const [cx, cy] = pts[Math.min(cur, N - 1)];
  const cst = ST.stage(w, Math.min(cur, N - 1)), lift = cst.wBoss ? 95 : cst.chBoss ? 14 : 0;
  const pin = `<img class="mp-pin" src="cards/ui/pin.webp" alt="" style="left:${cx}%;top:${cy - lift}px">`;
  const nextW = w + 1 < ST.WORLDS.length ? ST.WORLDS[w + 1] : null;
  const top = nextW ? `<button class="mp-next ${ST.worldLock(w + 1) ? 'lock' : ''}" ${ST.worldLock(w + 1) ? 'disabled' : `data-sw="${w + 1}"`}>${ST.worldLock(w + 1) ? '🔒 ' : ''}العالم الجاي: ${esc(nextW.name)}</button>` : '';
  const start = `<div class="mp-start" style="top:${H - 60}px">بداية ${esc(W.name)}</div>`;
  $app.innerHTML = `<div class="smap">
    <div class="smap-top"><button class="round" data-sw="-1" aria-label="رجوع">${ICON.back}</button><div class="smap-t"><b>${esc(W.name)}</b><span><img class="star-i" src="cards/ui/star.webp" alt=""> ${fmtN(ST.worldStars(w))}/${fmtN(N * 3)}</span></div>${coinPill()}</div>
    <div class="smap-scroll"><div class="smap-in" style="height:${H}px;background-image:url('cards/maps/w${w}.webp')">
      <svg class="mp-path" viewBox="0 0 100 ${H}" preserveAspectRatio="none" aria-hidden="true">
        <path d="${mapPath(pts)}" class="mp-road"/>
        <path d="${mapPath(pts)}" class="mp-dots"/>
        ${doneTo > 0 ? `<path d="${mapPath(pts.slice(0, doneTo + 1))}" class="mp-gold"/>` : ''}
      </svg>
      ${top}${start}${nodes}${pin}
    </div></div>
    <button class="ic-btn quests-ic" data-stg="${w}|${Math.min(cur, N - 1)}" aria-label="مهام المرحلة الجاية"><img src="cards/ui/btn/quests.webp" alt="" draggable="false"></button>
    ${ui.sheet === 'stage' ? storyStageSheet() : inviteSheet()}
  </div>`;
  const sc = $app.querySelector('.smap-scroll');
  if (ui.storyScroll !== w) { ui.storyScroll = w; ui.mapTop = Math.max(0, cy - sc.clientHeight * 0.6); }
  sc.scrollTop = ui.mapTop ?? 0;
  sc.addEventListener('scroll', () => { ui.mapTop = sc.scrollTop; }, { passive: true });
}

function leaveGame() {
  ui.tbPicked = false;
  ui.tutorial = null;
  ui.story = null; ui.storyRes = null; ui.turnSecs = 0;
  if (ui.statusRoom) { ui.statusRoom = null; PF.setStatus(true, null); }
  const c = ui.conn;
  ui.conn = null;
  if (c) c.leave(); resetUpdates(); ui.inviteCode = null; ui.view = null; ui.screen = 'home'; ui.sheet = null; ui.lobby = null;
  render();
}

// ------------------------------------------------------------ rendering
// Every card face of the deck in use is loaded and decoded ahead, so a drawn card
// never shows up as an empty white card while its picture is still on its way.
const CARD_CACHE = new Map();
function preloadCards(sk) {
  const key = (sk && sk.dir) || 'default';
  if (CARD_CACHE.has(key)) return;
  const imgs = [...Object.keys(CARD_INFO), 'back'].map((n) => { const im = new Image(); im.decoding = 'async'; im.src = skinCard(sk, n); if (im.decode) im.decode().catch(() => {}); return im; });
  CARD_CACHE.set(key, imgs);
}
function render() {
  const sc = $app.querySelector('.screen');
  const keep = sc && ui._lastScreen === ui.screen ? sc.scrollTop : 0;
  ui._lastScreen = ui.screen;
  const SK = PF.CARD_SKINS[PF.myCardSkin()];
  setCardSkin(SK);
  preloadCards(null); preloadCards(SK);
  renderScreen();
  if (keep) { const n = $app.querySelector('.screen'); if (n) n.scrollTop = keep; }
  wakeDances($app);
}
// Promotion: the new rank's animal jumps in with its sound.
// After the match: one full-screen celebration per new rank and per new title,
// the badge (or the title) huge in the middle. Tap to go to the next one.
function showPromo() {
  const E = ui.promoPending;
  ui.promoPending = null;
  if (!E) return;
  const slides = [];
  const conf = () => Array.from({ length: 30 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${((i * 0.21) % 2.6).toFixed(2)}s;background:${['#ffd84d', '#ff4f8b', '#2aa2b1', '#7fe3a0', '#fff3cf'][i % 5]}"></i>`).join('');
  if (E.rankUp >= 0) {
    const R = PF.RANKS[E.rankUp];
    const gift = R.gift && E.gifts.includes(R.gift) ? `<div class="cb-gift">🎁 هدية الرتبة: <b>${esc(PF.itemById(R.gift).name)}</b></div>` : '';
    slides.push({ snd: R.snd, html: `<div class="cb-k">رتبة جديدة!</div><div class="cb-big rank"><img src="cards/ui/ranks/r${E.rankUp}.webp" alt="" draggable="false"></div><div class="cb-name">${esc(R.name)}</div><div class="cb-pay">${COIN}+${fmtN(PF.rankPay(E.rankUp) + PF.levelPay(E.rankUp))}</div>${gift}` });
  }
  for (const g of E.gifts) if (!(E.rankUp >= 0 && PF.RANKS[E.rankUp].gift === g)) { const it = PF.itemById(g); slides.push({ html: `<div class="cb-k">هدية!</div><div class="cb-big gift">${shopPreview(it, true)}</div><div class="cb-name">${esc(it.name)}</div>` }); }
  for (const t of E.newTitles) slides.push({ html: `<div class="cb-k">لقب جديد!</div><div class="cb-big title"><img src="cards/ui/star.webp" alt="" draggable="false"><span>🏅</span></div><div class="cb-name">${esc(t)}</div><div class="cb-sub">البسه من البروفايل عشان يظهر تحت اسمك</div>` });
  if (!slides.length) return;
  let k = 0;
  const d = document.createElement('div');
  d.className = 'celeb';
  const show = () => {
    const S = slides[k];
    d.innerHTML = `<div class="cb-rays"></div><div class="cb-conf">${conf()}</div><div class="cb-in">${S.html}<button class="plank gold">${k < slides.length - 1 ? 'التالي' : 'يلا!'}</button></div>`;
    sfx(S.snd || 'gift');
  };
  d.addEventListener('click', () => {
    if (++k < slides.length) return show();
    d.classList.add('out'); setTimeout(() => d.remove(), 300);
  });
  show();
  document.body.appendChild(d);
}
// A rank's badge: its animal in a stone ring, with the five levels as little bananas.
function rankBadge(r, sub, big) {
  const R = PF.RANKS[r] || PF.RANKS[0];
  return `<span class="rk-badge r${r} ${big ? 'big' : ''}" title="${esc(R.name)}"><img class="rk-img" src="cards/ui/ranks/r${r}.webp" alt="" draggable="false">${sub ? `<i class="rk-subs">${[1, 2, 3, 4, 5].map((n) => `<b class="${n <= sub ? 'on' : ''}"></b>`).join('')}</i>` : ''}</span>`;
}
const rankOfLvl = (lvl) => { const l = Math.max(1, Math.min(PF.MAX_LVL, lvl || 1)); return { r: Math.floor((l - 1) / 5), sub: ((l - 1) % 5) + 1 }; };
const lvlLabel = (lvl) => { const k = rankOfLvl(lvl); return PF.rankLabel({ name: PF.RANKS[k.r].name, sub: k.sub }); };
function renderScreen() {
  if (ui.promoPending && !ui.danceUntil) setTimeout(showPromo, 300);
  if (ui.screen === 'home') return renderHome();
  if (ui.screen === 'profile') return renderProfile();
  if (ui.screen === 'store') return renderStore();
  if (ui.screen === 'story') return renderStory();
  if (ui.screen === 'friends') return renderFriends();
  if (ui.screen === 'bots') return renderBotSetup();
  if (ui.screen === 'online') return renderOnline();
  if (ui.screen === 'lobby') return renderLobby();
  if (ui.screen === 'rules') return renderRules();
  if (ui.screen === 'cards') return renderCards();
  if (ui.screen === 'game') return renderGame();
}

// Rounds: how many (1-7) and what kind each one is. A kind can mix
// one card count (High 5 / Rush), one view (blind / open) and double.
const DEF_ROUNDS = ['normal', 'normal', 'normal', 'double', 'blind'];
const KTOK = [['five', 'High 5'], ['rush', 'Rush'], ['blind', 'عمياني'], ['open', 'ع المكشوف'], ['double', 'دابل ×٢']];
const KCLASH = { five: 'rush', rush: 'five', blind: 'open', open: 'blind' };
const AR = ['١', '٢', '٣', '٤', '٥', '٦', '٧'];
const kToks = (k) => (k && k !== 'normal' ? k.split('+') : []);
const kJoin = (t) => ['five', 'rush', 'blind', 'open', 'double'].filter((x) => t.includes(x)).join('+') || 'normal';
const kOk = (k) => typeof k === 'string' && (k === 'normal' || (kToks(k).every((x) => KCLASH[x] !== undefined || x === 'double') && !kToks(k).some((x) => KCLASH[x] && kToks(k).includes(KCLASH[x]))));
const validRounds = (r) => (Array.isArray(r) && r.length >= 1 && r.length <= 7 && r.every(kOk) ? r : DEF_ROUNDS.slice());
const kindLabel = (k) => (k === 'normal' ? 'عادي' : kToks(k).map((x) => KTOK.find((y) => y[0] === x)[1]).join(' + '));
function roundsPicker(scope, rounds, editable) {
  rounds = validRounds(rounds);
  if (!editable) return `<div class="rp ro">${rounds.map((k, i) => `<span><b>${AR[i]}</b>${kindLabel(k)}</span>`).join('')}</div>`;
  return `<div class="rp">
    <div class="rp-count">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button class="stn sq" data-rc="${scope}|${n}" aria-pressed="${rounds.length === n}"><span>${AR[n - 1]}</span></button>`).join('')}</div>
    ${rounds.map((k, i) => { const open = ui.openRound === `${scope}|${i}`; return `<div class="rp-row ${open ? 'open' : ''}">
      <button class="rp-head" data-ro="${scope}|${i}" aria-expanded="${open}"><span class="rp-n">الجولة ${AR[i]}</span><span class="rp-kind">${kindLabel(k)}</span><i class="rp-arr">${open ? '▲' : '▼'}</i></button>
      ${open ? `<div class="seg rp-seg">
      <button class="stn lf" data-rk="${scope}|${i}|normal" aria-pressed="${k === 'normal'}"><span>عادي</span></button>
      ${KTOK.map(([v, l]) => `<button class="stn lf" data-rk="${scope}|${i}|${v}" aria-pressed="${kToks(k).includes(v)}"><span>${l}</span></button>`).join('')}</div>` : ''}</div>`; }).join('')}
  </div>`;
}
// Tap a mode: switch it on/off; anything that clashes with it goes off.
function toggleKind(k, tok) {
  if (tok === 'normal') return 'normal';
  let t = kToks(k);
  if (t.includes(tok)) t = t.filter((x) => x !== tok);
  else { t = t.filter((x) => x !== KCLASH[tok]); t.push(tok); }
  return kJoin(t);
}
function setRounds(scope, rounds) {
  if (scope === 'l' && ui.lobby) { ui.lobby.updateSettings({ rounds }); return; }
  ui.setup.rounds = rounds; LS.set('setup', ui.setup); render();
}

function seg(name, options, value) {
  return `<div class="seg" role="group">${options.map(([v, label]) => `<button class="stn" data-seg="${name}" data-val="${esc(JSON.stringify(v))}" aria-pressed="${v === value}"><span>${label}</span></button>`).join('')}</div>`;
}

const ICON = {
  paw: '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><ellipse cx="6" cy="10" rx="2.2" ry="2.8"/><ellipse cx="10" cy="6" rx="2.2" ry="2.8"/><ellipse cx="14" cy="6" rx="2.2" ry="2.8"/><ellipse cx="18" cy="10" rx="2.2" ry="2.8"/><path d="M12 11c-3 0-6 4-6 6.5 0 2 1.6 2.5 3 2.2 1.2-.3 2-.7 3-.7s1.8.4 3 .7c1.4.3 3-.2 3-2.2C18 15 15 11 12 11z"/><path class="pw-x" d="M3 3l18 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  book: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6v14"/></svg>',
  back: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  goals: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8l1.5 1.5L13 7M9 14l1.5 1.5L13 13M15 8h1M15 14h1"/></svg>',
  trophy: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/></svg>',
  menu: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>',
  share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.7l6.8-4M8.6 13.3l6.8 4"/></svg>',
};
ICON.snd = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10.2v3.6c0 .7.5 1.2 1.2 1.2h1.6l1.4 4.1c.2.5.6.8 1.1.8h1.1c.7 0 1.1-.6.9-1.2L9.1 15l7.4 3.6c.8.4 1.5-.2 1.5-1V6.4c0-.8-.7-1.4-1.5-1L8.6 9H4.2C3.5 9 3 9.5 3 10.2z"/><path d="M19.5 9.2c.9.7 1.4 1.7 1.4 2.8s-.5 2.1-1.4 2.8M21.2 6.8c1.5 1.3 2.3 3.1 2.3 5.2s-.8 3.9-2.3 5.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
ICON.mute = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10.2v3.6c0 .7.5 1.2 1.2 1.2h1.6l1.4 4.1c.2.5.6.8 1.1.8h1.1c.7 0 1.1-.6.9-1.2L9.1 15l7.4 3.6c.8.4 1.5-.2 1.5-1V6.4c0-.8-.7-1.4-1.5-1L8.6 9H4.2C3.5 9 3 9.5 3 10.2z"/><path d="M2 3l20 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const BANANA_FACE = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M10 34 C 6 22, 12 10, 26 5 C 28 4, 30 6, 29 8 C 20 14, 18 24, 22 32 C 23 36, 12 38, 10 34 Z" fill="#ffd84d" stroke="#2a1608" stroke-width="2.5" stroke-linejoin="round"/><circle cx="17" cy="18" r="2" fill="#2a1608"/><circle cx="22" cy="17" r="2" fill="#2a1608"/><path d="M16 23 q4 3 7 -1" stroke="#2a1608" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
function leafSVG(cls, style) {
  return `<svg class="leaf ${cls}" style="${style}" width="260" height="190" viewBox="-10 -180 270 190" aria-hidden="true"><path d="M0 0 C 30 -70, 110 -150, 250 -170 C 200 -90, 110 -20, 0 0 Z" fill="#43a43b" stroke="#2a1608" stroke-width="5" stroke-linejoin="round"/><path d="M8 -6 C 80 -60, 160 -120, 240 -164" stroke="#2f7d2e" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M70 -40 l 30 -10 M120 -78 l 32 -6 M170 -112 l 30 -2" stroke="#2a1608" stroke-width="3" stroke-linecap="round"/></svg>`;
}
const LEAVES = leafSVG('', 'left:-70px;bottom:-30px;transform:rotate(-10deg)') + leafSVG('', 'right:-80px;bottom:60px;transform:scaleX(-1) rotate(-14deg)') + leafSVG('', 'left:-90px;top:-40px;transform:rotate(30deg) scale(.7)') + leafSVG('', 'right:-90px;top:-50px;transform:scaleX(-1) rotate(30deg) scale(.7)');

const pct = (v, of) => `${(v / of * 100).toFixed(3)}%`;
// Home picture (943×1668) with the parrot and the monkey as separate moving pieces.
function jungleStage(interactive) {
  const mk = (m) => (interactive ? `data-mk="${m}"` : '');
  return `<div class="stage" aria-hidden="true"><div class="stage-in"><img class="stage-bg" src="cards/ui/home-bg${WINTER ? '-winter' : ''}.webp" alt="" draggable="false"><img class="lay parrot" ${mk('L')} src="cards/ui/parrot${WINTER ? '-winter' : ''}.webp" alt="" draggable="false"><img class="lay monkey" ${mk('R')} src="cards/ui/monkey${WINTER ? '-winter' : ''}.webp" alt="" draggable="false"></div>${WINTER ? snowHTML() : ''}</div>`;
}

function screen(inner, { photo = false, cls = '' } = {}) {
  if (photo) return `<div class="screen photo home2 ${cls}">${jungleStage(cls === 'home')}<div class="screen-in">${inner}</div></div>`;
  const bg = ['bots', 'online', 'lobby'].includes(ui.screen) ? 'bg-play' : ui.screen === 'story' ? 'bg-story' : '';
  return `<div class="screen jungle ${bg} ${cls}"><div class="screen-in">${inner}</div></div>`;
}
const backBtn = (to) => `<button class="round" data-go="${to}" aria-label="رجوع" style="align-self:flex-start">${ICON.back}</button>`;


// ------------------------------------------------------------ bananas, profile, friends
const COIN = '<img class="coin" src="cards/ui/coin.webp" alt="موزة" draggable="false">';
const fmtN = (n) => Number(n || 0).toLocaleString('ar-EG');
const GICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
function coinPill() { return `<button class="coin-pill cp2" data-go="profile" aria-label="الموز بتاعك: ${PF.prof().coins}"><img class="cp-ic" src="cards/ui/coin-icon.webp" alt="" draggable="false"><b>${fmtN(PF.prof().coins)}</b></button>`; }
function coinBurst(el, n) {
  const r = el.getBoundingClientRect(), d = document.createElement('div');
  d.className = 'coin-burst'; d.innerHTML = `${COIN}+${fmtN(n)}`;
  d.style.left = r.left + r.width / 2 + 'px'; d.style.top = r.top + 'px';
  document.body.appendChild(d); setTimeout(() => d.remove(), 1400);
}
// The mission panels: bamboo for the daily missions, treasure map for the story missions.
const panelSheet = (kind, title, body) => `<div class="sheet-bg wbg" data-close="1"><div class="pnl pnl-${kind} pop"><div class="pnl-t">${title}</div><div class="pnl-body">${body}</div></div></div>`;
const woodSheet = (title, body) => `<div class="sheet-bg wbg" data-close="1"><div class="woodboard pop"><div class="wb-title">${title}</div><div class="wb-body">${body}</div></div></div>`;

function homeSheet() {
  if (ui.sheet === 'gift') return giftSheet();
  if (ui.sheet === 'owner') return ownerSheet();
  if (ui.sheet === 'pickChar') return pickCharSheet();
  if (ui.sheet === 'daily') return dailySheet();
  if (ui.sheet === 'missions') return missionsSheet();
  return inviteSheet();
}
function inviteSheet() {
  const inv = PF.friends.invites[0];
  if (!inv || ui.screen === 'game' || ui.screen === 'lobby') return '';
  return woodSheet('عزومة!', `<div class="parch gift-body"><div class="avatar gift-av">${avatarInner(inv.av || 'boy')}</div><p class="gift-title">${esc(inv.from)} بيعزمك تلعب معاه</p></div>
    <div class="row"><button class="plank gold" data-ij="${inv.key}">ادخل</button><button class="plank cream" data-ix="${inv.key}">مش دلوقتي</button></div>`);
}
function pickCharSheet() {
  return `<div class="sheet-bg wbg"><div class="woodboard pop"><div class="wb-title">اختار شخصيتك</div><div class="wb-body">
    <div class="pick2c">${['girl', 'boy'].map((id) => `<button class="pick-char" data-av="${id}"><img src="chars/${id}.webp" alt="" draggable="false"><b>${CHARS[id].name}</b></button>`).join('')}</div>
    <p class="wb-hint">تقدر تغيّرها بعدين من البروفايل.</p></div></div></div>`;
}
function dailySheet() {
  const d = PF.dailyState();
  const boxes = PF.DAILY.map((n, i) => {
    const day = i + 1, st = !d.can ? (day <= d.day ? 'got' : '') : day < d.day ? 'got' : day === d.day ? 'now' : '';
    return `<div class="dbox ${st} ${day === 7 ? 'big' : ''}"><small>يوم ${fmtN(day)}</small>${COIN}<b>${fmtN(n)}</b></div>`;
  }).join('');
  return woodSheet('هدية النهارده', `<div class="parch"><div class="dgrid">${boxes}</div><p class="wb-hint">ارجع كل يوم عشان الهدية تكبر. لو فوّت يوم ترجع من الأول.</p></div>
    ${d.can ? '<button class="plank gold" data-ui="daily">استلم</button>' : '<button class="plank cream" data-close="1">تمام</button>'}`);
}
// During a match: the stage's star goals (story) with how far you've got, and today's missions.
function goalsSheet() {
  const m = ui.mx && !ui.mx.done ? ui.mx : null;
  let story = '';
  if (ui.story) {
    const st = ST.stage(ui.story.w, ui.story.i);
    const line = (g, k, extra) => { const pr = ST.goalProgress(g, m); const ok = m && ST.goalMet(g, { ...m, won: false }) && g.t !== 'win'; return `<div class="ms-row ${ok ? 'got' : ''}"><div class="ms-t"><b>${STAR_I} ${esc(ST.goalText(g))}${extra || ''}</b>${pr ? `<div class="xpbar"><i style="width:${(pr[0] / pr[1]) * 100}%"></i></div><small>${fmtN(pr[0])} من ${fmtN(pr[1])}</small>` : ''}</div>${ok ? '<span class="ms-ok">✓</span>' : ''}</div>`; };
    story = `<h4 class="gs-h">${esc(ST.stageTitle(st))}</h4>
      ${line(st.pass, 0)}${st.req ? line(st.req, 0, ' <small>(لازم)</small>') : ''}${line(st.goals[0], 1)}${line(st.goals[1], 2)}
      <p class="wb-hint">النجمة الأولى: ${esc(ST.goalText(st.pass))}${st.req ? ' + الشرط اللي جنبه (لازم)' : ''}.</p>`;
  }
  const M = PF.missions();
  const daily = M.list.map((x) => { const def = PF.MISSIONS.find((d) => d.id === x.id); return `<div class="ms-row ${x.got || x.done ? 'got' : ''}"><div class="ms-t"><b>${esc(def.text)}</b><div class="xpbar"><i style="width:${(x.n / def.goal) * 100}%"></i></div><small>${fmtN(x.n)} من ${fmtN(def.goal)}${x.done && !x.got ? ' · استلمها من الرئيسية' : ''}</small></div><span class="ms-pay">${COIN}${fmtN(PF.MISSION_PAY[def.tier])}</span></div>`; }).join('');
  return panelSheet(ui.story ? 'quests' : 'daily', ui.story ? 'مهام المرحلة' : 'المهام', `<div class="ms-list">${story}<h4 class="gs-h">مهام النهارده</h4>${daily}<p class="pnl-hint">مهام النهارده بتتحسب لما الماتش يخلص.</p></div><button class="plank cream" data-close="1">رجوع للماتش</button>`);
}
function missionsSheet() {
  const M = PF.missions();
  const rows = M.list.map((m, i) => {
    const def = PF.MISSIONS.find((x) => x.id === m.id), pay = PF.MISSION_PAY[def.tier];
    const act = m.got ? '<span class="ms-ok">✓</span>' : m.done ? `<button class="mini-btn gold" data-mc="${i}">استلم</button>` : !M.rerolled ? `<button class="mini-btn" data-mr="${i}" aria-label="غيّر المهمة">↻</button>` : '';
    return `<div class="ms-row ${m.got ? 'got' : ''}"><div class="ms-t"><b>${esc(def.text)}</b><div class="xpbar"><i style="width:${(m.n / def.goal) * 100}%"></i></div><small>${fmtN(m.n)} من ${fmtN(def.goal)}</small></div><span class="ms-pay">${COIN}${fmtN(pay)}</span>${act}</div>`;
  }).join('');
  return panelSheet('daily', 'مهام النهارده', `<div class="ms-list">${rows}<p class="pnl-hint">${M.rerolled ? 'المهام بتتغير كل يوم الساعة ١٢ بالليل.' : 'تقدر تغيّر مهمة واحدة ببلاش ↻'}</p></div><button class="plank cream" data-close="1">تمام</button>`);
}

const itemWorn = (it) => ({ char: myAvatar(), frame: myFrame(), table: myTable(), cards: PF.myCardSkin(), base: PF.myBase() }[it.kind] === it.id);
function shopPreview(it, big) {
  if (it.kind === 'char') return `<div class="avatar shop-av">${avatarInner(it.id)}</div>`;
  if (it.kind === 'frame') return `<div class="avatar framed shop-av fr">${avatarInner(myAvatar())}${frameHTML(it.id)}</div>`;
  if (it.kind === 'cards') return `<span class="shop-cards">${it.dir ? ['n0', 'n5', 'n7'].map((n) => `<img src="${it.dir}/${n}.webp" alt="" draggable="false">`).join('') : ['n0', 'n5', 'n7'].map((n) => `<img src="cards/${n}.webp" alt="" draggable="false">`).join('')}</span>`;
  if (it.kind === 'base') { const setSk = it.set && Object.values(PF.CARD_SKINS).find((c) => c.set === it.set); return `<span class="shop-base b-${it.id}"><i></i><img src="${(setSk || PF.CARD_SKINS[PF.myCardSkin()]).dir || 'cards'}/n7.webp" alt="" draggable="false"></span>`; }
  if (it.kind === 'pack') return `<span class="shop-pack ${big ? 'big' : ''}">${it.items.map((x) => `<span class="pk-one">${shopPreview(PF.itemById(x))}</span>`).join('')}</span>`;
  return `<span class="shop-tb" style="background-image:url('${it.src}')"></span>`;
}
function shopItemHTML(it) {
  const own = PF.owns(it.id), worn = own && it.kind !== 'pack' && itemWorn(it);
  const cost = PF.priceOf(it);
  const st = it.kind === 'pack' ? (own ? 'معاك كلها ✓' : `${COIN}${fmtN(cost)}`) : worn ? 'لابسه ✓' : own ? (PF.isTrial(it.id) ? 'هدية ٢٤ ساعة' : 'معاك') : it.exclusive ? '🔒 من المرحلة السرية' : it.story != null ? '<i class="earn">اكسبها في رحلة الموزة</i>' : `${COIN}${fmtN(it.price)}`;
  const tag = it.story != null && !own ? '<span class="lg-tag story">🗺️</span>' : it.exclusive ? '<span class="lg-tag excl">حصري</span>' : it.kind === 'char' && isLegend(it.id) ? '<span class="lg-tag">أسطوري</span>' : it.soon ? '<span class="lg-tag soon">لسه بتكمل</span>' : it.kind === 'pack' && !own ? `<span class="lg-tag save">وفّر ${fmtN(it.full - it.price)}</span>` : '';
  const was = it.kind === 'pack' && !own ? `<s class="was">${fmtN(it.full)}</s>` : '';
  return `<button class="shop-it k-${it.kind} ${worn ? 'on' : ''} ${own ? 'own' : ''} ${it.kind === 'char' && isLegend(it.id) ? 'legend-it' : ''}" data-shop="${it.id}">${tag}${shopPreview(it)}<b>${esc(it.name)}</b>${was}<span class="pr">${st}</span></button>`;
}
// A card's picture in a given card set (falls back to the usual face when the set doesn't have it).
const skinCard = (sk, name) => (sk && sk.dir && sk.has.includes(name) ? `${sk.dir}/${name}.webp` : `cards/${name}.webp`);
function wearToggle(it) {
  const id = it.id;
  if (it.kind === 'frame' && myFrame() === id) PF.equip('frame', null);
  else if (it.kind === 'cards' && PF.myCardSkin() === id) PF.equip('cards', null);
  else if (it.kind === 'base' && PF.myBase() === id) PF.equip('base', null);
  else if (it.kind === 'table' && myTable() === id) PF.equip('table', null);
  else PF.equip(it.kind, id);
  if (it.kind === 'table' && !isShopTable(myTable())) LS.set('table', 'default');
}
// Big preview in the store: every card of a set, a card base with a card coming
// and going on it, or a table with cards dealt on it.
function storyEarnText(it) {
  const at = ST.rewardStage(it.id), W = at && ST.WORLDS[at.w];
  const pk = it.set && PF.SHOP.find((x) => x.kind === 'pack' && x.set === it.set);
  const or = pk ? ` — أو اشتري باكة <b>${esc(pk.name)}</b> كاملة من المتجر` : '';
  return W ? `اكسبها في رحلة الموزة: اهزم ${at.s === ST.MID_STAGE ? 'بوس المرحلة ٥٠' : 'بوس آخر العالم'} في عالم <b>${esc(W.name)}</b>${or}` : 'اكسبها في رحلة الموزة' + or;
}
function earnSheet() {
  const it = PF.itemById(ui.earnId);
  if (!it) return '';
  return woodSheet(esc(it.name), `<div class="parch gift-body">${shopPreview(it, true)}<p class="gift-title">${esc(it.name)}</p><p>دي مش بتتباع بالموز.</p><p>${storyEarnText(it)}</p></div><div class="row"><button class="plank gold" data-go="story">روح رحلة الموزة</button><button class="plank cream" data-close="1">رجوع</button></div>`);
}
function exclSheet() {
  const c = CHARS[ui.exclId];
  return woodSheet('شخصية حصرية', `<div class="parch gift-body"><div class="excl-pic"><img src="chars/${ui.exclId}.webp" alt=""></div><p class="gift-title">${esc(c.name)}</p><p>الشخصية دي مش بتتباع بالموز. الطريقة الوحيدة إنك تاخدها: <b>تكسب المرحلة السرية في رحلة الموزة</b>.</p></div><button class="plank cream" data-close="1">رجوع</button>`);
}
function previewSheet() {
  const it = PF.itemById(ui.pvId);
  if (!it) return '';
  const own = PF.owns(it.id), worn = own && itemWorn(it);
  let body = '';
  if (it.kind === 'cards') {
    const names = Object.keys(DECK_COUNTS.solo);
    if (ui.pvCard) {
      const n = ui.pvCard, info = CARD_INFO[n] || {}, cnt = DECK_COUNTS.solo[n];
      const what = info.ar || (CARD_DESC[n] || '') || (info.tier === 'low' ? 'كارت رقم: كل ما يقل أحسن' : info.tier === 'scary' ? 'أعلى رقم في اللعبة: خلّص منه بسرعة' : info.tier === 'minus' ? 'بيقلّل مجموعك' : '');
      body = `<div class="pv-zoom"><img class="pv-big" src="${skinCard(it, n)}" alt="" draggable="false"><b>${esc(info.label || n)}${info.num && info.tier !== 'cmd' ? ` (${esc(info.num)})` : ''}</b>${what ? `<p>${esc(what)}</p>` : ''}<p class="pv-cnt">في الكومة: ${fmtN(cnt)} ${cnt === 1 ? 'كارت' : cnt === 2 ? 'كارتين' : 'كروت'}${it.dir && !it.has.includes(n) ? ' · لسه بشكله العادي في المجموعة دي' : ''}</p><button class="plank cream mini" data-pvc="">كل الكروت</button></div>`;
    } else {
      body = `<div class="pv-grid">${names.map((n) => `<button class="pv-card" data-pvc="${n}"><img src="${skinCard(it, n)}" alt="" loading="lazy" draggable="false"><i>×${fmtN(DECK_COUNTS.solo[n])}</i></button>`).join('')}</div><p class="wb-hint">دوس على أي كارت عشان تشوفه كبير.</p>`;
    }
  } else if (it.kind === 'base') {
    const sk = PF.CARD_SKINS[PF.myCardSkin()];
    body = `<div class="pv-stage"><span class="shop-base pv-base b-${it.id}"><i></i>${['n7', 'swap', 'n3'].map((n, k) => `<img class="pv-pop" style="--d:${k * 2}s" src="${skinCard(sk, n)}" alt="" draggable="false">`).join('')}</span></div>`;
  } else if (it.kind === 'table') {
    const sk = PF.CARD_SKINS[PF.myCardSkin()];
    const deal = ['back', 'n5', 'back', 'swap', 'back', 'n9', 'back', 'n0'];
    body = `<div class="pv-table" style="background-image:url('${it.src}')">${deal.map((n, k) => `<img class="pv-deal" style="--k:${k};--d:${(k * 0.45).toFixed(2)}s" src="${n === 'back' ? (sk.dir && sk.has.includes('back') ? sk.dir + '/back.webp' : 'cards/back.webp') : skinCard(sk, n)}" alt="" draggable="false">`).join('')}</div>`;
  }
  const act = own ? `<button class="plank ${worn ? 'cream' : 'gold'}" data-ui="pv-wear">${worn ? 'لابسه ✓ (اقلعه)' : 'البسه'}</button>` : it.story != null ? `<p class="story-earn">${storyEarnText(it)}</p>` : `<button class="plank gold" data-ui="pv-buy">اشتري · ${fmtN(PF.priceOf(it))} موزة</button>`;
  return woodSheet(esc(it.name), `<div class="parch pv-body">${body}</div><div class="row">${act}<button class="plank cream" data-close="1">رجوع</button></div>`);
}
function shopTap(id) {
  const it = PF.itemById(id);
  if (!it) return;
  if (['cards', 'base', 'table'].includes(it.kind)) { ui.pvId = id; ui.pvCard = null; ui.sheet = 'pv'; return render(); }
  if (it.exclusive && !PF.owns(id)) { ui.sheet = 'excl'; ui.exclId = id; return render(); }
  if (it.story != null && !PF.owns(id)) { ui.sheet = 'earn'; ui.earnId = id; return render(); }
  if (PF.owns(id)) {
    if (it.kind === 'pack') return;
    if (it.kind === 'frame' && myFrame() === id) PF.equip('frame', null);
    else if (it.kind === 'cards' && PF.myCardSkin() === id) PF.equip('cards', null);
    else if (it.kind === 'base' && PF.myBase() === id) PF.equip('base', null);
    else if (it.kind === 'table' && myTable() === id) PF.equip('table', null);
    else PF.equip(it.kind, id);
    if (it.kind === 'table' && !isShopTable(myTable())) LS.set('table', 'default');
    return render();
  }
  ui.buyId = id; ui.sheet = 'buy'; render();
}
function buySheet() {
  const it = PF.itemById(ui.buyId), P = PF.prof();
  if (!it) return '';
  const cost = PF.priceOf(it), short = cost - P.coins;
  const pk = it.kind === 'pack' ? `<p class="pk-note">فيها: ${it.items.map((x) => esc(KIND_NAME[PF.itemById(x).kind])).join('، ')}.<br>لو اشتريتهم لوحدهم بـ ${fmtN(it.full)}${cost < it.price ? '، وخصمنا تمن اللي معاك' : ''}.</p>` : '';
  return woodSheet('المتجر', `<div class="parch gift-body">${shopPreview(it, true)}<p class="gift-title">${esc(it.kind === 'pack' ? 'باكة ' + it.name : it.name)}</p>${pk}<p>${COIN} <b>${fmtN(cost)}</b> موزة</p>
    ${short > 0 ? `<p>محتاج <b>${fmtN(short)}</b> موزة كمان. العب ماتشات وخلّص المهام عشان تجمعهم.</p>` : ''}</div>
    <div class="row">${short > 0 ? '' : '<button class="plank gold" data-ui="buy-yes">اشتري</button>'}<button class="plank cream" data-close="1">رجوع</button></div>`);
}

const PF_TABS = [['cards', 'الكروت'], ['frame', 'الإطارات'], ['char', 'الشخصيات'], ['table', 'الترابيزات'], ['base', 'قواعد الكروت'], ['pack', 'الباكات']];
const KIND_NAME = { char: 'شخصية', frame: 'إطار', table: 'ترابيزة', cards: 'كروت', base: 'قاعدة كروت', pack: 'باكة' };
function ranksSheet() {
  const L = PF.level();
  const rows = PF.RANKS.map((R, r) => `<div class="rk-row ${r === L.r ? 'now' : r < L.r ? 'done' : 'lock'}">${rankBadge(r, r < L.r ? 5 : r === L.r ? L.sub : 0)}<div class="rk-t"><b>${esc(R.name)}</b><small>${fmtN(R.xp)} خبرة لكل مستوى${R.gift ? ` · هدية: ${esc(PF.itemById(R.gift).name)}` : ''}${R.crown ? ' · تاج 👑' : ''}</small></div>${r < L.r ? '<span class="ms-ok">✓</span>' : r === L.r ? '<span class="rk-you">إنت هنا</span>' : ''}</div>`).join('');
  return woodSheet('رتب الغابة', `<div class="parch ms-list">${rows}<p class="wb-hint">كل رتبة ٥ مستويات. كل ما تعلى، المستوى بياخد خبرة أكتر وبيديك موز أكتر.</p></div><button class="plank cream" data-close="1">تمام</button>`);
}
function titlesSheet() {
  const cur = PF.prof().title;
  const rows = PF.TITLES.map((t) => { const n = PF.titleCount(t), got = n >= t.goal; return `<div class="ms-row ${got ? '' : 'lock'}"><div class="ms-t"><b>${got ? '🏅 ' : ''}${esc(t.name)}</b><small>${esc(t.how)}</small>${got ? '' : `<div class="xpbar"><i style="width:${(n / t.goal) * 100}%"></i></div><small>${fmtN(n)} من ${fmtN(t.goal)}</small>`}</div>${got ? (cur === t.id ? '<button class="mini-btn gold" data-ttl="">لابسه ✓</button>' : `<button class="mini-btn" data-ttl="${t.id}">البسه</button>`) : ''}</div>`; }).join('');
  return woodSheet('الألقاب', `<div class="parch ms-list">${rows}<p class="wb-hint">اللقب بيظهر تحت اسمك عند أصحابك.</p></div><button class="plank cream" data-close="1">تمام</button>`);
}
function renderStore() {
  const tab = ui.stab || 'pack';
  const items = PF.SHOP.filter((x) => x.kind === tab);
  $app.innerHTML = screen(`
    <div class="pf-bar">${backBtn('home')}${coinPill()}</div>
    <div class="store-title"><span>المتجر</span></div>
    <div class="st-tabs">${PF_TABS.map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-stab="${k}">${n}</button>`).join('')}</div>
    <div class="shop-grid ${tab}">${items.map(shopItemHTML).join('')}</div>
    ${ui.sheet === 'buy' ? buySheet() : ui.sheet === 'pv' ? previewSheet() : ui.sheet === 'excl' ? exclSheet() : ui.sheet === 'earn' ? earnSheet() : inviteSheet()}`);
}
function renderProfile() {
  const P = PF.prof(), L = PF.level(), au = PF.auth, tab = ui.ptab || 'char';
  const items = PF.SHOP.filter((x) => x.kind === tab && PF.owns(x.id));
  const acc = au.user
    ? `<div class="pf-acc"><span>✓ متسجّل بجوجل</span><button class="mini-btn" data-ui="signout">خروج</button></div>${P.code ? `<div class="pf-code">كود الصداقة <b dir="ltr">${P.code}</b></div>` : ''}`
    : `<button class="plank gold g-btn" data-ui="signin" ${au.busy ? 'disabled' : ''}>${GICON}<span>سجّل بجوجل</span></button><p class="pf-note">عشان موزك وتقدمك يتحفظوا، وتضيف أصحاب.</p>`;
  $app.innerHTML = screen(`
    <div class="pf-bar">${backBtn('home')}${coinPill()}</div>
    <div class="pf-top">
      <div class="pf-stage ${isLegend(myAvatar()) ? 'legend-stage' : ''}">${isLegend(myAvatar()) ? LEGEND_FX(10) : ''}${dancerHTML(myAvatar(), 'big')}${isLegend(myAvatar()) && !CHARS[myAvatar()].noCrowd ? '<img class="lg-crowd mini" src="cards/ui/crowd.webp" alt="" aria-hidden="true">' : ''}</div>
      <div class="pf-info">
        <div class="field"><span class="ribbon wdy">اسمك</span><input id="nm" class="wdp" maxlength="14" value="${esc(ui.name)}" placeholder="مثلاً: محمد" aria-label="اسمك"></div>
        <div class="pf-lvl">${rankBadge(L.r, L.sub)}<div class="pf-rk"><span class="lv">${esc(PF.rankLabel(L))}</span>${PF.myTitle() ? `<span class="pf-title">${esc(PF.myTitle())}</span>` : ''}<div class="xpbar"><i style="width:${(L.into / L.need) * 100}%"></i></div><small>${L.max ? 'وصلت لآخر رتبة!' : `${fmtN(L.into)} / ${fmtN(L.need)} نقطة خبرة`}</small></div></div>
        <div class="pf-row2">${P.streak && P.streak.n >= 2 ? `<span class="streak">🔥 ${fmtN(P.streak.n)} ورا بعض</span>` : ''}<button class="mini-btn" data-sheet="ranks">الرتب</button><button class="mini-btn" data-sheet="titles">الألقاب</button></div>
        <div class="pf-stats"><div><b>${fmtN(P.stats.matches)}</b><span>ماتش</span></div><div><b>${fmtN(P.stats.wins)}</b><span>فوز</span></div><div><b>${fmtN(P.stats.rounds)}</b><span>جولة كسبتها</span></div><div><b>${fmtN(P.stats.bananas)}</b><span>بنانا ناجحة</span></div></div>
        ${acc}${au.error ? `<p class="err">${esc(au.error)}</p>` : ''}
      </div>
    </div>
    <h3 class="pf-h">حاجاتك</h3>
    <div class="seg pf-tabs five">${PF_TABS.filter(([k]) => k !== 'pack').map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-ptab="${k}">${n}</button>`).join('')}</div>
    <div class="shop-grid ${tab}">${items.map(shopItemHTML).join('')}</div>
    <button class="plank gold" data-go="store">روح المتجر</button>
    ${ui.sheet === 'buy' ? buySheet() : ui.sheet === 'pv' ? previewSheet() : ui.sheet === 'excl' ? exclSheet() : ui.sheet === 'earn' ? earnSheet() : ui.sheet === 'ranks' ? ranksSheet() : ui.sheet === 'titles' ? titlesSheet() : inviteSheet()}`);
}

function lastSeen(at) {
  if (!at) return 'أوفلاين';
  const m = Math.floor((Date.now() - at) / 60000);
  if (m < 2) return 'لسه كان هنا';
  if (m < 60) return `آخر ظهور من ${fmtN(m)} دقيقة`;
  const h = Math.floor(m / 60);
  if (h < 24) return `آخر ظهور من ${fmtN(h)} ساعة`;
  return `آخر ظهور من ${fmtN(Math.floor(h / 24))} يوم`;
}
function friendsHTML(inLobby) {
  const au = PF.auth;
  if (!au.user) return `<h2>الأصحاب</h2><p class="hint">سجّل بجوجل الأول عشان تضيف أصحاب وتشوف مين أونلاين.</p><button class="plank gold g-btn" data-ui="signin" ${au.busy ? 'disabled' : ''}>${GICON}<span>سجّل بجوجل</span></button>${au.error ? `<p class="err">${esc(au.error)}</p>` : ''}`;
  const P = PF.prof(), F = PF.friends.list.slice().sort((a, b) => (b.on - a.on) || ((b.at || 0) - (a.at || 0)));
  const ids = new Set(F.map((f) => f.uid));
  const rows = F.map((f) => {
    const sent = ui.invited && ui.invited[f.uid] && Date.now() - ui.invited[f.uid] < 60e3;
    const btn = inLobby ? (f.on ? `<button class="mini-btn gold" data-inv="${f.uid}" ${sent ? 'disabled' : ''}>${sent ? 'اتبعتت ✓' : 'اعزمه'}</button>` : '') : `<button class="mini-btn x" data-fx="${f.uid}" aria-label="شيل ${esc(f.name)} من أصحابك">✕</button>`;
    return `<div class="fr-row">${avatarHTML('f' + f.uid, { small: true }, f.av, f.fr)}<div class="fr-n"><b>${esc(f.name)}</b><small><i class="dot ${f.on ? 'on' : ''}"></i>${f.on ? (f.room ? 'في أوضة دلوقتي' : 'أونلاين') : lastSeen(f.at)} · ${esc(lvlLabel(f.lvl))}${f.title ? ` · ${esc(f.title)}` : ''}</small></div>${btn}</div>`;
  }).join('');
  const rec = Object.entries(P.recent || {}).filter(([id]) => !ids.has(id)).sort((a, b) => b[1].at - a[1].at).slice(0, 6)
    .map(([id, r]) => `<div class="fr-row">${avatarHTML('r' + id, { small: true }, r.av)}<div class="fr-n"><b>${esc(r.name)}</b><small>لعبت معاه</small></div><button class="mini-btn" data-fd="${id}">ضيفه</button></div>`).join('');
  return `<h2>الأصحاب</h2>
    ${inLobby ? '' : `<div class="fr-code">الكود بتاعك <b dir="ltr">${P.code || '…'}</b><button class="mini-btn" data-ui="share-fcode">ابعته</button></div>
    <div class="fr-add"><input id="fcode" inputmode="numeric" maxlength="6" placeholder="كود صاحبك" aria-label="كود صاحبك" dir="ltr"><button class="mini-btn gold" data-ui="add-friend">ضيف</button></div>`}
    ${ui.friendMsg ? `<p class="hint">${esc(ui.friendMsg)}</p>` : ''}
    <div class="fr-list">${rows || '<p class="hint">لسه مفيش أصحاب. ابعت الكود بتاعك لصحابك.</p>'}</div>
    ${rec && !inLobby ? `<h3>لعبت معاهم قريب</h3><div class="fr-list">${rec}</div>` : ''}`;
}
function renderFriends() {
  $app.innerHTML = screen(`<div class="pf-bar">${backBtn('home')}${coinPill()}</div><div class="board fr-board">${friendsHTML(false)}</div>${inviteSheet()}`);
}

// What I did in this match, for bananas and missions.
function countMatch(e) {
  const me = ui.me;
  if (!me) return;
  if (e.type === 'roundStart') {
    if (e.round === 1 && !e.tiebreak && (!ui.mx || ui.mx.done)) { ui.mx = newMx(); const c = CHARS[myAvatar()]; if (c && c.dances) preloadDance(`chars/${c.dances[0]}-dance.mp4`); }
    if (ui.mx) tally(ui.mx, e, me);
    return;
  }
  const m = ui.mx;
  if (!m || m.done) return;
  if (e.type !== 'gameOver') return tally(m, e, me, !!(ui.view && ui.view.mode === 'team'));
  switch (e.type) {
    case 'gameOver': {
      m.done = true;
      if (ui.tutorial) { LS.set('tut', 1); LS.set('learned', 1); ui.earned = null; break; }
      const won = (e.winners || []).includes(me), online = !(ui.conn && ui.conn.local), team = !!(ui.view && ui.view.mode === 'team');
      ui.earned = PF.awardMatch({ ...m, matches: 1, won, online, teamMatch: team ? 1 : 0, winOnline: won && online ? 1 : 0, cleanWin: won && !m.snapBad ? 1 : 0, story: !!ui.story, xpBonus: ui.story ? 40 : 0 });
      if (ui.story) storyResult(won, m);
      if (ui.earned.rankUp >= 0 || ui.earned.newTitles.length || ui.earned.gifts.length) ui.promoPending = ui.earned;
      ui.danceUntil = Date.now() + 7000; ui.cheered = false;
      setTimeout(() => { if (ui.danceUntil && Date.now() >= ui.danceUntil - 60) { ui.danceUntil = 0; render(); } }, 7050);
      break;
    }
  }
}
// The stage show for the legendary character: lights, a cheering crowd, flashes.
function LEGEND_FX(n) {
  const fl = Array.from({ length: n }, (_, i) => `<i style="left:${(i * 53 + 7) % 96}%;top:${(i * 29 + 11) % 70}%;animation-delay:${((i * 0.37) % 2.2).toFixed(2)}s"></i>`).join('');
  return `<div class="lg-fx" aria-hidden="true"><div class="lg-beams"><span></span><span></span><span></span><span></span></div><div class="lg-flash">${fl}</div><div class="lg-glow"></div></div>`;
}
function danceHTML(winners) {
  const v = ui.view, iWon = winners.includes(ui.me);
  const ws = winners.map((w) => v.players.find((p) => p.id === w)).filter(Boolean);
  const legend = ws.some((p) => isLegend(p.av));
  // the lion king brings his own music; other legends get the crowd's cheer
  if (legend && !ui.cheered) { ui.cheered = true; if (!ws.some((p) => CHARS[p.av] && CHARS[p.av].sound)) sfx('cheer'); }
  const E = ui.earned;
  const conf = Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${((i * 0.23) % 2.4).toFixed(2)}s;background:${['#ffd84d', '#ff4f8b', '#2aa2b1', '#7fe3a0', '#fff3cf'][i % 5]}"></i>`).join('');
  if (!ui.danceSrc) ui.danceSrc = {};
  const dz = ws.map((p) => `<div class="dance-one">${ui.danceSrc[p.id] || (ui.danceSrc[p.id] = dancerHTML(p.av || 'boy', 'big', true))}<b>${esc(p.id === ui.me ? 'إنت' : p.name)}</b></div>`).join('');
  const earn = E ? `<div class="earn">${COIN}<b>+${fmtN(E.coins + E.levelCoins)}</b>${E.streak >= 3 ? `<span class="streak-l">🔥 ${fmtN(E.streak)} ماتشات ورا بعض! +${fmtN(E.streakBonus)}</span>` : ''}${E.ups && E.rankUp < 0 ? `<span>مستوى جديد: ${esc(PF.rankLabel(E.level))}</span>` : ''}${E.done.length ? `<span>خلّصت مهمة: ${esc(PF.missionText(E.done[0]))}</span>` : ''}${E.capped ? '<span>خلص موز الروبوتات النهارده، العب أونلاين</span>' : ''}</div>` : '';
  const crowd = !ws.some((p) => CHARS[p.av] && CHARS[p.av].noCrowd);
  const lg = legend ? `${LEGEND_FX(18)}${crowd ? '<img class="lg-crowd" src="cards/ui/crowd.webp" alt="" aria-hidden="true">' : ''}` : '';
  const lgw = ws.find((p) => isLegend(p.av));
  const title = legend ? `<div class="dance-title legend-title ${CHARS[lgw.av].name.length > 10 ? 'long' : ''}">${esc(CHARS[lgw.av].name)} كسب!</div>` : `<div class="dance-title">${iWon ? 'كسبت!' : 'بطل البنانا'}</div>`;
  return `<div class="dance-bg ${legend ? 'legend-show' : ''}" data-ui="skip-dance">${lg}<div class="confetti" aria-hidden="true">${conf}</div>${title}<div class="dance-row">${dz}</div>${earn}<p class="dance-skip">دوس في أي حتة تكمّل</p></div>`;
}

function renderHome() {
  if (!ui.sheet && PF.needsChar()) ui.sheet = 'pickChar';
  else if (!ui.sheet && !ui.dailySeen && PF.dailyState().can) { ui.dailySeen = true; ui.sheet = 'daily'; }
  $app.innerHTML = screen(`
    <img class="logo" data-mk="logo" src="cards/ui/${WINTER ? 'logo-winter' : 'logo'}.webp" alt="بانانا" draggable="false">
    <div class="spacer"></div>
    <div class="me-row"><div class="me-av"><button class="avatar pick-av ${myFrame() ? 'framed' : ''}" data-go="profile" aria-label="البروفايل بتاعك">${avatarInner(myAvatar())}${frameHTML(myFrame())}</button>${PF.prof().streak && PF.prof().streak.n >= 2 ? `<span class="me-fire">🔥${fmtN(PF.prof().streak.n)}</span>` : ''}</div>
    <div class="field" style="flex:1"><span class="ribbon wdy">اسمك في اللعبة</span><input id="nm" class="wdp" maxlength="14" value="${esc(ui.name)}" placeholder="مثلاً: محمد" aria-label="اسمك">${(() => { const L = PF.level(); return `<button class="me-rk" data-go="profile">${rankBadge(L.r)}<b>${esc(PF.rankLabel(L))}</b>${PF.myTitle() ? `<small>${esc(PF.myTitle())}</small>` : ''}</button>`; })()}</div></div>${homeSheet()}
    <div class="home-row"><button class="plank mini-pl" data-go="store">المتجر</button><button class="plank mini-pl" data-go="friends">الأصحاب${PF.friends.invites.length ? `<i class="badge">${PF.friends.invites.length}</i>` : ''}</button></div>
    <div class="hm-btns">
      <button class="hbtn hb-story" data-go="story"><img src="cards/ui/btn/story.webp" alt="" draggable="false"><span>رحلة الموزة</span></button>
      <button class="hbtn hb-friends" data-go="online"><img src="cards/ui/btn/friends.webp" alt="" draggable="false"><span>العب مع صحابك</span></button>
      <button class="hbtn hb-bots" data-go="bots"><img src="cards/ui/btn/bots.webp" alt="" draggable="false"><span>العب ضد الروبوتات</span></button>
      <button class="hbtn hb-howto ${LS.get('learned') ? '' : 'pulse'}" data-ui="tutorial"><img src="cards/ui/btn/howto.webp" alt="" draggable="false"><span>${LS.get('learned') ? 'ازاي تلعب؟' : 'أول مرة؟ اتعلم تلعب'}</span></button>
    </div>
    <button class="ic-btn daily-ic" data-sheet="missions" aria-label="مهام النهارده"><img src="cards/ui/btn/daily.webp" alt="" draggable="false">${PF.missionsReady() ? `<i class="badge">${PF.missionsReady()}</i>` : ''}</button>
    <div class="ver">آخر تحديث: ${APP_DATE}</div>
    ${coinPill()}
    <button class="round snd-home" data-ui="sound" aria-label="${soundOn() ? 'اقفل الصوت' : 'شغّل الصوت'}">${soundOn() ? ICON.snd : ICON.mute}</button>
    <button class="round anim-home ${FX.opts.noAnimals ? 'off' : ''}" data-ui="animals" aria-label="${FX.opts.noAnimals ? 'شغّل الحيوانات' : 'اقفل الحيوانات'}">${ICON.paw}</button>`, { photo: true, cls: 'home' });
}

function renderBotSetup() {
  const s = ui.setup;
  $app.innerHTML = screen(`
    ${backBtn('home')}
    <img class="wordmark ${WINTER ? 'wide-w' : ''}" src="cards/ui/${WINTER ? 'logo-wide-winter' : 'wordmark'}.webp" alt="BANANA">
    <div class="board" style="display:flex;flex-direction:column;gap:14px">
      <div class="field"><span class="ribbon">المود</span>${seg('mode', [['solo', 'فردي'], ['team', 'زوجي ٢ ضد ٢']], s.mode)}</div>
      ${s.mode === 'solo' ? `<div class="field"><span class="ribbon">عدد اللاعيبة</span>${seg('count', [[4, '٤ لاعيبة'], [3, '٣ لاعيبة']], s.count === 3 ? 3 : 4)}</div><p class="hint">إنت ضد ${s.count === 3 ? 'روبوتين' : '٣ روبوتات'}.</p>` : '<p class="hint">إنت وروبوت شريكك، ضد روبوتين.</p>'}
      <div class="field"><span class="ribbon">مستوى الروبوتات</span>${seg('level', [['easy', 'سهل'], ['medium', 'متوسط'], ['hard', 'صعب']], s.level)}</div>
      <div class="field"><span class="ribbon">الوقت</span>${seg('timed', [[true, '١٥ ثانية للدور'], [false, 'مفتوح']], s.timed)}</div>
      <div class="field"><span class="ribbon">الكروت</span>${seg('beginner', [[false, 'كل الكروت'], [true, 'مبتدئين']], !!s.beginner)}</div>${s.beginner ? '<p class="hint">من غير Guard وChoose وCopy وTornado وCurse وExtra وFreeze و20. الكومة أصغر.</p>' : ''}
      <div class="field"><span class="ribbon">عدد الجولات ونوعها</span>${roundsPicker('b', s.rounds, true)}</div>
    </div>
    <button class="plank stngo" data-act-ui="start-bots"><div class="go-in"><span>ابدأ</span><img class="go-arrow" src="cards/ui/arrow.webp" alt="" draggable="false"></div></button>`);
}

function renderRules() {
  const i = Math.min(ui.learnPage || 0, LEARN.length - 1);
  $app.innerHTML = screen(`
    <div style="display:flex;justify-content:space-between;align-items:center;width:100%">${backBtn('home')}<button class="mini-btn" data-go="cards">كل الكروت</button></div>
    ${learnHTML(i)}`, { photo: true });
  LS.set('learned', 1);
}

function renderCards() {
  const names = Object.keys(CARD_INFO);
  $app.innerHTML = screen(`
    ${backBtn('rules')}
    <div class="glossary big">${names.map((n) => `<div class="gl">${cardSVG(n)}<p>${CARD_DESC[n] || ({ minus: 'سالب ١ — أحلى كارت' }[n] || 'رقم عادي')}</p></div>`).join('')}</div>`, { photo: true });
}

function renderOnline() {
  if (!navigator.onLine) {
    $app.innerHTML = screen(`${backBtn('home')}<div class="board"><p style="margin:0">اللعب مع صحابك محتاج نت. وإنت أوفلاين تقدر تلعب ضد الروبوتات.</p></div><button class="plank cheese" data-go="bots">العب ضد الروبوتات</button>`);
    return;
  }
  if (isLocalOnly() && !/localnet/.test(location.search)) {
    $app.innerHTML = screen(`${backBtn('home')}<div class="board"><p style="margin:0">اللعب أونلاين هيشتغل أول ما نربط السيرفر. جرّب ضد الروبوتات.</p></div><button class="plank cheese" data-go="bots">العب ضد الروبوتات</button>`);
    return;
  }
  $app.innerHTML = screen(`
    ${backBtn('home')}
    <img class="wordmark ${WINTER ? 'wide-w' : ''}" src="cards/ui/${WINTER ? 'logo-wide-winter' : 'wordmark'}.webp" alt="BANANA">
    <button class="plank wood" data-act-ui="create-room" style="min-height:70px;font-size:1.8rem">اعمل أوضة</button>
    <div class="board" style="display:flex;flex-direction:column;gap:10px">
      ${ui.inviteCode ? `<div class="field"><span class="ribbon">اسمك في اللعبة</span><input id="nm" maxlength="14" value="${esc(ui.name || '')}" placeholder="مثلاً: محمد" aria-label="اسمك"></div>` : ''}
      <div class="field"><span class="ribbon">${ui.inviteCode ? 'كود الأوضة اللي اتبعتلك' : 'أو ادخل بكود أوضة'}</span><input id="code" inputmode="numeric" maxlength="6" placeholder="مثلاً 4821" aria-label="كود الأوضة" value="${esc(ui.inviteCode || '')}"></div>
      <button class="plank ice" data-act-ui="join-room">ادخل</button>
    </div>
    ${ui.error ? `<p class="err">${esc(ui.error)}</p>` : ''}`);
}

const myAvatar = () => PF.myChar();
const myFrame = () => PF.myFrameId();

function avatarHTML(pid, opts = {}, av = null, fr = null) {
  const cls = ['avatar'];
  if (fr) cls.push('framed');
  if (opts.active) cls.push('active');
  if (opts.small) cls.push('small');
  if (isLegend(av)) cls.push('legend-av');
  return `<div class="${cls.join(' ')}">${(av && avatarInner(av)) || BANANA_FACE}${frameHTML(fr)}${opts.ring ? `<i class="ring" id="ring-${pid}"></i>` : ''}</div>`;
}

function renderLobby() {
  const L = ui.lobby;
  if (!L) return;
  PF.noteRecent(L.seats.filter(Boolean));
  if (ui.statusRoom !== L.code) { ui.statusRoom = L.code; PF.setStatus(true, L.code); }
  const s = L.settings;
  const isHost = L.isHost;
  const max = s.mode === 'team' ? 4 : s.count === 3 ? 3 : 4;
  const list = [];
  for (let i = 0; i < max; i++) {
    const p = L.seats[i];
    const team = s.mode === 'team' ? (i % 2 === 0 ? 'فريق أ' : 'فريق ب') : '';
    if (!p) {
      list.push(`<div class="seat-row empty"><div class="avatar" style="opacity:.4"></div><span class="nm">مكان فاضي</span>${team ? `<span class="ribbon">${team}</span>` : ''}${isHost ? `<button class="mini-btn" data-lobby="bot" data-i="${i}">+ روبوت</button>` : ''}</div>`);
    } else {
      list.push(`<div class="seat-row">${avatarHTML('l' + i, {}, p.av, p.fr)}<span class="nm">${esc(p.name)}</span>${p.host ? '<span class="ribbon gold">صاحب الأوضة</span>' : ''}${team ? `<span class="ribbon">${team}</span>` : ''}${isHost && p.bot ? `<button class="mini-btn c-pink" data-lobby="kick" data-i="${i}">شيل</button>` : ''}</div>`);
    }
  }
  const full = L.seats.slice(0, max).filter(Boolean).length === max;
  $app.innerHTML = screen(`
    <button class="round" data-lobby="leave" aria-label="اخرج من الأوضة" style="align-self:flex-start">${ICON.back}</button>
    <div class="plank wood" style="flex-direction:column;gap:6px;padding:16px">
      <span style="font-size:1.3rem">كود الأوضة</span>
      <div class="code-big">${esc(L.code)}</div>
      <button class="mini-btn" data-lobby="share" style="display:flex;gap:6px;align-items:center;font-family:var(--body);text-shadow:none">${ICON.share} ابعته لصحابك</button>
    </div>
    ${isHost ? `<div class="board" style="display:flex;flex-direction:column;gap:12px">
      <div class="field"><span class="ribbon">المود</span>${seg('lmode', [['solo', 'فردي'], ['team', 'زوجي']], s.mode)}</div>
      ${s.mode === 'solo' ? `<div class="field"><span class="ribbon">عدد اللاعيبة</span>${seg('lcount', [[4, '٤ لاعيبة'], [3, '٣ لاعيبة']], s.count === 3 ? 3 : 4)}</div>` : ''}

      <div class="field"><span class="ribbon">الوقت</span>${seg('ltimed', [[true, '١٥ ثانية'], [false, 'مفتوح']], s.timed)}</div>
      <div class="field"><span class="ribbon">الكروت</span>${seg('lbeginner', [[false, 'كل الكروت'], [true, 'مبتدئين']], !!s.beginner)}</div>
      <div class="field"><span class="ribbon">مستوى الروبوتات</span>${seg('llevel', [['easy', 'سهل'], ['medium', 'متوسط'], ['hard', 'صعب']], s.level)}</div>
      <div class="field"><span class="ribbon">عدد الجولات ونوعها</span>${roundsPicker('l', s.rounds, true)}</div>
    </div>` : `<div class="board" style="display:flex;flex-direction:column;gap:8px"><p class="hint" style="margin:0">${s.mode === 'team' ? 'زوجي' : s.count === 3 ? 'فردي ٣ لاعيبة' : 'فردي'} — ${s.timed ? '١٥ ثانية للدور' : 'وقت مفتوح'}. مستنيين صاحب الأوضة يبدأ.</p>${roundsPicker('l', s.rounds, false)}</div>`}
    <div style="display:flex;flex-direction:column;gap:10px">${list.join('')}</div>
    ${!full && PF.auth.user ? '<button class="plank cream" data-sheet="friends">اعزم أصحابك</button>' : ''}${ui.sheet === 'friends' ? `<div class="sheet-bg" data-close="1"><div class="sheet">${friendsHTML(true)}<button class="plank cream" data-close="1" style="width:100%;margin-top:12px">رجوع</button></div></div>` : ''}
    ${isHost ? `<button class="plank stngo" data-lobby="start" ${full ? '' : 'disabled'}><div class="go-in"><span>ابدأ</span><img class="go-arrow" src="cards/ui/arrow.webp" alt="" draggable="false"></div></button>` : ''}
    ${ui.error ? `<p class="err">${esc(ui.error)}</p>` : ''}`);
}

// ---------- game table
function slotHTML(s, owner, opts = {}) {
  const now = Date.now();
  const rv = ui.reveals[s.id];
  const showing = rv && rv.until > now && !rv.hold;
  const cls = ['slot'];
  if (!s.has) cls.push('empty');
  if (s.frozen || s.locked) cls.push('frozen');
  if (showing && now - rv.start < 350) cls.push('revealed');
  if (showing) cls.push('known');
  if (showing && owner !== ui.me) cls.push('open');
  if (opts.pickable) cls.push('pickable');
  if (opts.picked) cls.push('picked');
  if (ui.lit[s.id] > now) cls.push('lit');
  if (ui.ghost[s.id] > now) cls.push('ghost');
  const face = s.has ? (showing ? cardSVG(rv.card) : backSVG()) : '';
  return `<div class="${cls.join(' ')}" data-slot="${s.id}" data-owner="${owner}" ${opts.pickable ? 'role="button" tabindex="0"' : ''}>
    <i class="plk"></i>${face}
    ${(s.markers || []).map((m, i) => `<span class="mk" style="--i:${i}">${cardSVG(m)}</span>`).join('')}
    ${s.freezeCard ? `<span class="mk fz" style="--i:${(s.markers || []).length}">${cardSVG(s.freezeCard)}<b>${s.frozen}</b></span>` : ''}
    ${s.locked ? '<span class="badge freeze-b">مقفول</span>' : ''}
    ${opts.pos ? `<span class="pos">${opts.pos}</span>` : ''}
  </div>`;
}

function pickableSlots() {
  if (ui.gated) return new Set();
  const v = ui.view, p = v.pending, sel = ui.sel;
  const set = new Set();
  if (!p) return set;
  const mine = meP().slots;
  const add = (ids) => ids.forEach((i) => set.add(i));
  if (sel.mode === 'snap' || sel.mode === 'guard' || sel.mode === 'gr2' || sel.mode === 'selfg' || (p && p.kind === 'snapWindow' && !sel.mode)) add(mine.filter((s) => s.has && !s.frozen && !s.locked).map((s) => s.id));
  else if (p.kind === 'hold' || (p.kind === 'extra' && sel.extraIdx != null)) add(mine.filter((s) => !s.frozen && !s.locked).map((s) => s.id));
  else if (p.kind === 'target') {
    const sp = p.spec;
    if (sp.type === 'ownSlot' || sp.type === 'slot') add(sp.options);
    if (sp.type === 'swap') add(sel.mine ? sp.theirs : sp.mine);
    if (sp.type === 'observe') for (const ids of Object.values(sp.groups)) add(ids);
    if (sp.type === 'multiSlot') add(sp.options);
    if (sp.type === 'clear') add(sp.options.filter((o) => o.what === 'card').map((o) => o.slotId));
  }
  return set;
}
function pickedSlots() {
  const s = new Set();
  if (ui.sel.mine) s.add(ui.sel.mine);
  if (ui.sel.picks) Object.values(ui.sel.picks).forEach((x) => s.add(x));
  if (ui.sel.multi) ui.sel.multi.forEach((x) => s.add(x));
  return s;
}
function pickablePlayers() {
  const p = ui.view.pending;
  if (p && p.kind === 'target' && p.spec.type === 'player') return new Set(p.spec.options);
  return new Set();
}

function statusText() {
  const v = ui.view, p = v.pending;
  if (!p) {
    const w = v.waitingOn[0];
    if (!w) return '';
    const who = `<b>${esc(pname(w))}</b>`;
    switch (v.waitingKind) {
      case 'turn': return `دور ${who}`;
      case 'guard': return '';
      case 'snapWindow': return `${who} ممكن يبصّر دلوقتي`;
      case 'delegate': return v.waitingKind === 'delegate' && v.waitingOn[0] && v.players.find((x) => x.id === v.waitingOn[0]) ? '' : '';
      case 'target': return `${who} بيختار…`;
      case 'roundOver': return 'مستنيين الجولة الجاية';
      case 'ready': return `مستنيين: ${v.waitingOn.map((q) => esc(pname(q))).join('، ')}`;
      default: return `${who} بيلعب…`;
    }
  }
  const sel = ui.sel;
  if (sel.mode === 'snap') return 'اضغط على الكارت اللي هتبصّره';
  if (sel.mode === 'guard') return 'اضغط على كارت الـ Guard بتاعك';
  if (sel.mode === 'selfg') return 'اضغط على كارت الـ Guard بتاعك عشان تلغي الأمر — لو طلع غلط هتاخد كارت والأمر هيتنفذ';
  if (sel.mode === 'gr2') return 'اضغط على كارت الـ Guard بتاعك — لو طلع غلط هتلبس آخر كارت على الأرض';
  switch (p.kind) {
    case 'ready': return p.answered ? `مستنيين: ${v.waitingOn.map((q) => esc(pname(q))).join('، ')}` : (String(v.roundType).includes('open') ? '<b>ع المكشوف! احفظ كروتك وكروت الكل</b><br>هتتقفل لما الكل يدوس جاهز' : '<b>بُص على أول كارتين عندك واحفظهم!</b><br>اللعب هيبدأ لما الكل يدوس جاهز');
    case 'turn': return '<b>دورك!</b> اسحب، أو خد من الأرض، أو بصّر';
    case 'hold': return p.from === 'deck' ? 'بدّله بكارت من كروتك، أو ارميه' : 'اختار الكارت اللي هتبدّله';
    case 'extra': return sel.extraIdx == null ? 'Extra: اختار كارت من الاتنين' : 'اضغط على كارت تبدّله، أو ارمي';
    case 'snapWindow': return `معاك <b>${cardName(p.top)}</b>؟ دوس على كارتك بسرعة وبصّر!`;
    case 'guard': return `<b>${esc(pname(p.by))}</b> هيعمل ${p.option ? 'Choose · ' + (OPTION_EN[p.option] || '') : cardName(p.card)} عليك! معاك Guard؟ دوس بسرعة`;
    case 'delegate': return p.stage === 'ask' ? '<b>صاحبك عايز يلعب الأمر</b>' : `<b>${esc(pname(p.owner))}</b> رمى ${cardName(p.card)} — عايز تلعبه إنت؟ دوس «سيبهولي»`;
    case 'target': {
      if (p.step === 'tornadoPick') return `الكومة فيها ${p.spec.n} بس — اختار ${p.spec.n} كروت تتغيّر`;
      if (p.spec.type === 'swap' && sel.mine) return 'دلوقتي اختار كارت عند لاعب تاني';
      return PROMPT[p.step] || 'اختار';
    }
    default: return '';
  }
}

// Seat positions around the table: me at the bottom, then in turn order.
function seatLayout(n) {
  if (n === 3) return ['bottom', 'right', 'left'];
  return ['bottom', 'right', 'top', 'left'];
}

function seatHTML(o, pos, pick, picked, pplayers) {
  const v = ui.view, me = meP();
  const tags = [];
  if (v.banana === o.id) tags.push('<span class="ribbon gold">بانانا</span>');
  if (o.finished) tags.push('<span class="ribbon sky">خلّص</span>');
  if (o.skipNext) tags.push('<span class="ribbon pink">هيفوّت</span>');
  const partner = v.mode === 'team' && o.team === me.team && o.id !== ui.me;
  if (partner) tags.push('<span class="ribbon sky">شريكك</span>');
  const waiting = v.waitingOn.includes(o.id);
  const cls = ['seat', pos];
  if (partner) cls.push('partner');
  if (pplayers.has(o.id)) cls.push('pickable');
  if (o.slots.length > 4) cls.push('many');
  if (waiting && v.waitingKind === 'guard') cls.push('hit');
  const isMe = o.id === ui.me;
  const list = o.slots.slice();
  const ks = ui.keepSlot;
  if (ks && ks.pid === o.id && ks.until > Date.now()) list.splice(Math.min(ks.idx, list.length), 0, { id: ks.id + 'k', has: false });
  const slots = list.map((s, i) => slotHTML(s, o.id, { pickable: pick.has(s.id), picked: picked.has(s.id), pos: i + 1 })).join('');
  // Extra: the drawn cards wait in front of the player (face-up only for him)
  let xtra = '';
  if (v.holding && v.holding.extra && v.holding.pid === o.id) {
    const pc = isMe && v.pending && v.pending.kind === 'extra' ? v.pending.cards : null;
    const n = pc ? pc.length : v.holding.n;
    const held = isMe ? (ui.sel.extraIdx ?? 0) : n - 1;
    xtra = `<div class="xtra ${ui.xReady === false ? 'pre' : ''}" data-xtra="${o.id}">${Array.from({ length: n }, (_, i) => `<div class="xc ${pc && ui.sel.extraIdx === i ? 'sel' : ''}" ${pc ? `data-extra="${i}" role="button" tabindex="0"` : ''} ${held === i ? 'data-pile="held"' : ''}>${pc ? cardSVG(pc[i].name) : backSVG()}</div>`).join('')}</div>`;
  }
  const name = isMe ? 'إنت' : esc(o.name);
  return `<div class="${cls.join(' ')}" data-player="${o.id}" style="--n:${Math.max(4, o.slots.length)}">
    <div class="who" data-who="${o.id}">${avatarHTML(o.id, { active: v.current === o.id, ring: waiting && v.deadline, small: isMe }, o.av, o.fr)}<span class="nmr wood ${v.current === o.id ? 'turn' : ''}"><span class="pn">${name}</span><span class="ps">${o.total}</span></span>${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}</div>
    <div class="hand" data-hand="${o.id}">${slots || '<span class="ribbon">مفيش كروت</span>'}</div>${xtra}
  </div>`;
}

const TABLES = [['default', 'الأساسية'], ['sky', 'سما'], ['sand', 'رملي'], ['sea', 'بحر'], ['night', 'ليل'], ['pink', 'بمبي'], ['palestine', 'فلسطين']];
function myTable() {
  const g = PF.myTableGift(); if (g) return g;
  const t = LS.get('table'); return TABLES.some((x) => x[0] === t) ? t : 'default';
}
const isShopTable = (id) => { const it = PF.itemById(id); return !!(it && it.kind === 'table'); };
const tableSrc = (id) => (isShopTable(id) ? PF.itemById(id).src : `cards/tables/${id}.webp`);
function tableSheet() {
  const cur = myTable();
  return `<div class="sheet-bg" data-close="1"><div class="sheet"><h2>لون الترابيزة</h2><p>اختار اللون اللي يريحك — تقدر تغيّره في أي وقت.</p>
    <div class="tb-grid">${TABLES.concat(PF.TABLE_GIFTS.filter((g) => PF.owns(g.id)).map((g) => [g.id, g.name || 'من المحل'])).map(([id, nm]) => `<button class="tb-opt ${id === cur ? 'on' : ''}" data-tb="${id}"><span style="background-image:url('${tableSrc(id)}')"></span><b>${nm}</b></button>`).join('')}</div>
    <button class="plank cream" data-close="1" style="width:100%;margin-top:12px">رجوع</button></div></div>`;
}
function basesSheet() {
  const cur = PF.myBase(), sk = PF.CARD_SKINS[PF.myCardSkin()];
  const list = Object.keys(PF.BASES).filter((id) => PF.owns(id));
  return `<div class="sheet-bg" data-close="1"><div class="sheet"><h2>قاعدة الكروت</h2><p>القاعدة اللي الكروت بتقعد عليها في الترابيزة.</p>
    <div class="tb-grid bs-grid">${list.map((id) => `<button class="tb-opt bs-opt ${id === cur ? 'on' : ''}" data-bs="${id}"><span class="shop-base b-${id}"><i></i><img src="${skinCard(sk, 'n7')}" alt="" draggable="false"></span><b>${esc(PF.BASES[id].name)}</b></button>`).join('')}</div>
    ${list.length < 2 ? '<p class="wb-hint dark">اشتري قواعد من المتجر أو اكسبها في رحلة الموزة.</p>' : ''}
    <button class="plank cream" data-close="1" style="width:100%;margin-top:12px">رجوع</button></div></div>`;
}
const PROPS = `<svg class="prop" style="left:22%;top:63%;transform:rotate(-14deg)" width="96" height="62" viewBox="0 0 110 70" aria-hidden="true"><path d="M8 40 C 20 62, 70 66, 100 34 C 104 30, 100 26, 96 28 C 70 48, 36 48, 16 32 C 10 28, 4 34, 8 40 Z" fill="#ffd84d" stroke="#2a1608" stroke-width="4" stroke-linejoin="round"/><path d="M14 22 C 26 44, 72 46, 98 16 C 102 12, 98 8, 94 10 C 70 30, 38 30, 20 14 C 14 10, 10 16, 14 22 Z" fill="#ffe680" stroke="#2a1608" stroke-width="4" stroke-linejoin="round"/><path d="M94 10 l8 -6 M96 28 l8 -4" stroke="#6d4c1d" stroke-width="5" stroke-linecap="round"/></svg>
<svg class="prop" style="right:16%;top:9%;transform:rotate(10deg)" width="58" height="58" viewBox="0 0 74 74" aria-hidden="true"><circle cx="12" cy="34" r="10" fill="#a0612d" stroke="#2a1608" stroke-width="4"/><circle cx="62" cy="34" r="10" fill="#a0612d" stroke="#2a1608" stroke-width="4"/><circle cx="37" cy="36" r="27" fill="#a0612d" stroke="#2a1608" stroke-width="4"/><path d="M18 40 C 18 26, 30 22, 37 30 C 44 22, 56 26, 56 40 C 56 54, 46 60, 37 60 C 28 60, 18 54, 18 40 Z" fill="#f2c59a" stroke="#2a1608" stroke-width="3"/><circle cx="30" cy="36" r="3.4" fill="#2a1608"/><circle cx="44" cy="36" r="3.4" fill="#2a1608"/><path d="M30 48 q7 6 14 0" stroke="#2a1608" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;

function renderGame() {
  const v = ui.view;
  if (!v) { $app.innerHTML = '<div class="game"><p class="status" style="margin:40vh auto 0">بنوزّع الكروت…</p></div>'; return; }
  const n = v.players.length;
  const myIdx = v.players.findIndex((p) => p.id === ui.me);
  const layout = seatLayout(n);
  const pick = pickableSlots(), picked = pickedSlots(), pplayers = pickablePlayers();
  const p = v.pending;
  const seats = [];
  for (let d = 0; d < n; d++) seats.push(seatHTML(v.players[(myIdx + d) % n], layout[d], pick, picked, pplayers));

  const top = v.discardTop;
  const canTake = p && p.kind === 'turn' && top && CARD_INFO[top].tier !== 'cmd';
  const canDraw = p && p.kind === 'turn';
  const typeChip = v.tiebreak ? 'فاصلة' : v.roundType && v.roundType !== 'normal' ? kindLabel(v.roundType).replace('دابل ×٢', '×2') : '';
  const deck = v.deckCount ? `<span class="stack">${backSVG()}</span><span class="stack">${backSVG()}</span><span class="stack">${backSVG()}</span>` : '';
  let heldDeck = '', heldFloor = '';
  if (v.holding && !v.holding.extra) {
    const mine = v.holding.pid === ui.me;
    const fromFloor = v.holding.from === 'discard';
    const face = mine && p && p.kind === 'hold' ? p.name : fromFloor && ui.heldPublic ? ui.heldPublic.card : null;
    const el = `<div class="held ${mine ? 'mine' : ''}" data-pile="held">${face ? cardSVG(face) : backSVG()}${v.holding.n > 1 ? `<span class="ribbon">×${v.holding.n}</span>` : ''}</div>`;
    if (fromFloor) heldFloor = el; else heldDeck = el;
  }

  $app.innerHTML = `<div class="game base-${PF.myBase()}" style="background-image:url('${tableSrc(ui.story && !ui.tbPicked ? ui.story.table : myTable())}')${';background-position:center'}">
  <div class="topbar">
    <span class="round-chip wood">الجولة ${v.round}/${planOf(v).length}${typeChip ? `<small>${typeChip}</small>` : ''}</span>
    <span class="row">
      <button class="round" data-sheet="scores" aria-label="السكور">${ICON.trophy}</button>
      <button class="round ic-goals" data-sheet="goals" aria-label="المهام"><img src="cards/ui/btn/${ui.story ? 'quests' : 'daily'}.webp" alt="" draggable="false"></button>
      <button class="round" data-sheet="menu" aria-label="القائمة">${ICON.menu}</button>
    </span>
  </div>
  <div class="table-area">
    ${seats.join('')}
    <div class="center">
      <div class="piles">
        <div class="pile ${canDraw ? 'pickable' : ''}" data-pile="deck" ${canDraw ? 'role="button" tabindex="0" aria-label="اسحب"' : ''}>${deck}${heldDeck}<span class="ribbon lbl">الكومة ${v.deckCount}</span></div>
        <div class="pile ${top ? '' : 'none'} ${canTake ? 'pickable' : ''} ${v.waitingKind === 'snapWindow' && !ui.gated ? 'snapglow' : ''}" data-pile="discard" ${canTake ? 'role="button" tabindex="0" aria-label="خد من الأرض"' : ''}>${top ? cardSVG(top) : ''}${heldFloor}${v.waitingKind === 'snapWindow' && !ui.gated ? '<i class="snapbar"></i>' : ''}<span class="ribbon lbl">الأرض</span></div>
      </div>
      <div class="status" aria-live="polite">${statusText() || '&nbsp;'}</div>
      <div class="log">${ui.logs.map((l) => `<div data-log="${l.id}">${esc(l.text)}</div>`).join('')}</div>
    </div>
  </div>
  ${v.deadline && v.timed && v.waitingOn.includes(ui.me) ? '<div class="timer-line" id="timer"><i></i></div>' : ''}
  <div class="actions">${actionsHTML()}</div>
  ${ui.peek && ui.peek.until > Date.now() ? `<div class="peek-toast">${cardSVG(ui.peek.card)}</div>` : ''}
  ${ui.bananaCall ? `<div class="banana-call"><div class="bc-rays"></div><img src="cards/ui/wordmark.webp" alt="بانانا!"><div class="bc-who">${esc(ui.bananaCall.pid === ui.me ? 'إنت قلت بانانا!' : pname(ui.bananaCall.pid) + ' قال بانانا!')}</div><div class="bc-sub">كل واحد ليه دور أخير</div></div>` : ''}
  ${ui.banner ? `<div class="banner"><span class="ink-text">${ui.banner}</span></div>` : ''}
  ${boardOrSheet()}
  ${tutHTML()}
  </div>`;
  tutHighlight();
  startTimerBar();
}

function actionsHTML() {
  if (ui.gated) return '';
  const v = ui.view, p = v.pending, sel = ui.sel, me = meP();
  if (!p) return '';
  const snapBtn = (label = 'بصّر') => `<button class="plank teal snap-btn ${sel.mode === 'snap' ? 'on' : ''}" data-ui="snap-mode" ${v.discardTop ? '' : 'disabled'}>${label}</button>`;
  switch (p.kind) {
    case 'ready':
      return p.answered ? '' : '<button class="plank gold ready-btn" data-a="ready">حفظتهم — جاهز</button>';
    case 'guard':
      return sel.mode === 'guard' ? '<button class="plank cream" data-a="noGuard">سيبه يتنفذ</button>' : '<button class="plank pinky guard-btn hot" data-ui="guard-mode" aria-label="Guard"></button>';
    case 'delegate':
      return p.stage === 'offer' ? '<button class="plank gold leave-me" data-ui="leave-me">سيبهولي</button>' : '';
    case 'turn': {
      const canBanana = !v.banana && !v.lastLap && me.turnsPlayed >= 3;
      const top = v.discardTop;
      return `<button class="plank wood" data-a="draw">اسحب</button>
        <button class="plank wood" data-a="take" ${top && CARD_INFO[top].tier !== 'cmd' ? '' : 'disabled'}>خد من الأرض</button>
        ${snapBtn()}
        ${me.slots.some((x) => x.plus > 0 || x.frozen) ? `<button class="plank pinky guard-btn" data-ui="gr1" aria-label="Guard"></button>` : ''}
        ${!v.lastLap || v.banana ? `<button class="plank gold banana-btn" data-ban="1" ${canBanana ? '' : 'disabled'} aria-label="${canBanana ? 'بانانا!' : v.banana ? 'بانانا اتقالت' : `بانانا بعد ${3 - me.turnsPlayed} ${3 - me.turnsPlayed === 1 ? 'دور' : 'أدوار'}`}"></button>` : ''}`;
    }
    case 'hold':
      return p.from === 'deck' ? `<button class="plank wood" data-a="throw">ارمي${effectNote(p.name)}</button>${CARD_INFO[p.name].tier === 'cmd' && p.name !== 'guard' ? `<button class="plank pinky" data-ui="selfg">${sel.mode === 'selfg' ? 'إلغاء' : 'ارفضه بالـ Guard'}</button>` : ''}` : '';
    case 'extra':
      return `${sel.extraIdx != null ? `<button class="plank wood" data-ui="extra-throw">ارمي${effectNote(p.cards[sel.extraIdx].name)}</button>` : ''}
        `;
    case 'snapWindow':
      return ''; // no question: just tap your matching card while the floor card glows
    case 'target': {
      const sp = p.spec;
      if (sp.type === 'player') return `<div class="pick2">${sp.options.map((id) => `<button class="plank wood" data-target="${id}">${esc(pname(id))}</button>`).join('')}</div>`;
      if (sp.type === 'observe') {
        const done = Object.keys(sp.groups).every((pid) => sel.picks && sel.picks[pid]);
        return `<button class="plank gold" data-ui="observe-ok" ${done ? '' : 'disabled'}>تمام، وريني</button>`;
      }
      if (sp.type === 'multiSlot') return `<button class="plank gold" data-ui="multi-ok" ${(sel.multi || []).length === sp.n ? '' : 'disabled'}>تمام</button>`;
      if (sp.type === 'swap' && sel.mine) return '<button class="plank cream" data-ui="unpick">غيّر اختيارك</button>';
      return '';
    }
    default: return '';
  }
}
function effectNote(name) {
  if (CARD_INFO[name].tier === 'cmd' || NUM_EFFECT[name]) return ' وشغّله';
  return '';
}

const ccOf = (card) => (CARD_INFO[card] && CARD_INFO[card].color ? `data-cc="${card}"` : '');
const hasCC = (card) => !!(CARD_INFO[card] && CARD_INFO[card].color);
function boardOrSheet() {
  if (ui.gated && !['menu', 'scores', 'rules-mini', 'learn', 'table', 'bases'].includes(ui.sheet)) return '';
  const h = sheetHTML();
  if (!h.includes('woodboard')) ui.boardShown = null;
  return h;
}

function sheetHTML() {
  const v = ui.view, p = v.pending;
  if (ui.sheet === 'scores') return scoresSheet();
  if (ui.sheet === 'goals') return goalsSheet();
  if (ui.sheet === 'menu') {
    return `<div class="sheet-bg" data-close="1"><div class="sheet">
      <h2>القائمة</h2>
      ${ui.conn && ui.conn.room ? `<div class="room-code"><span>كود الأوضة</span><b>${esc(ui.conn.room)}</b><button class="plank teal" data-ui="share-code">ابعته</button><small>لو حد خرج، يدخل "العب مع صحابك" ويكتب الكود ده ويرجع مكانه</small></div>` : ''}
      <div class="opts">
        <button class="opt" data-sheet="learn"><b>ازاي ألعب؟</b><span>شرح بسيط للعبة خطوة بخطوة</span></button>
        <button class="opt" data-ui="sound"><b>الأصوات: ${soundOn() ? 'شغالة 🔊' : 'مقفولة 🔇'}</b><span>دوس عشان ${soundOn() ? 'تقفلها' : 'تشغلها'}</span></button>
        <button class="opt" data-ui="animals"><b>الحيوانات: ${FX.opts.noAnimals ? 'مقفولة' : 'شغالة 🐾'}</b><span>${FX.opts.noAnimals ? 'الكروت بتتحرك عادي من غير حيوانات — دوس عشان ترجّعها' : 'دوس عشان تقفلها: الكروت هتتحرك عادي من غير حيوانات'}</span></button>
        <div class="opt-row"><button class="opt" data-sheet="table"><b>غيّر الترابيزة</b><span>الألوان واللي معاك من المتجر</span></button><button class="opt" data-sheet="bases"><b>غيّر قاعدة الكروت</b><span>القواعد اللي معاك</span></button></div>
        <button class="opt" data-sheet="rules-mini"><b>الكروت</b><span>شوف كل كارت بيعمل إيه</span></button>
        <button class="opt" data-ui="leave"><b>اخرج من الجيم</b><span>${ui.conn && ui.conn.local ? 'الجيم هيتقفل' : ui.conn && ui.conn.isHost ? 'إنت صاحب الأوضة — لو خرجت الجيم هيتقفل للكل' : 'روبوت هيلعب مكانك لحد ما ترجع بالكود'}</span></button>
        <button class="plank cream" data-close="1">رجوع</button>
      </div></div></div>`;
  }
  if (ui.sheet === 'learn') {
    return `<div class="sheet-bg" data-close="1"><div class="sheet">${learnHTML(Math.min(ui.learnPage || 0, LEARN.length - 1), { inGame: true })}</div></div>`;
  }
  if (ui.sheet === 'table') return tableSheet();
  if (ui.sheet === 'bases') return basesSheet();
  if (ui.sheet === 'rules-mini') {
    return `<div class="sheet-bg" data-close="1"><div class="sheet"><h2>الكروت</h2><div class="glossary">${Object.keys(CARD_INFO).map((n) => `<div>${cardSVG(n)}</div>`).join('')}</div><button class="plank cream" data-close="1" style="width:100%;margin-top:10px">رجوع</button></div></div>`;
  }
  if (ui.gameOver || ((v.over || (p && p.kind === 'gameOver')) && !updQ.length)) return gameOverSheet();
  if (ui.lastRoundEnd && (v.waitingKind === 'roundOver')) return roundSheet();
  if (!p) return '';
  if (ui.sel.mode === 'gr1' && p.kind === 'turn') {
    const me = meP();
    const pos = (sid) => me.slots.findIndex((x) => x.id === sid) + 1;
    const opts = [];
    for (const x of me.slots) {
      if (x.plus > 0) opts.push(`<button class="opt" data-gr="${x.id}|plus"><b>شيل +5 من الخانة ${pos(x.id)}</b></button>`);
      if (x.frozen) opts.push(`<button class="opt" data-gr="${x.id}|freeze"><b>فك التجميد من الخانة ${pos(x.id)}</b></button>`);
    }
    return `<div class="sheet-bg"><div class="sheet sheet-dark" ${ccOf('guard')}><div class="plate"><h2>استخدم Guard</h2></div><p class="psub">ده هيبقى دورك كله. بعدها هتضغط على كارت الـ Guard بتاعك، ولو طلع مش Guard هتلبس آخر كارت على الأرض.</p><div class="opts same">${opts.join('')}<button class="plank cream" data-ui="gr1">رجوع</button></div></div></div>`;
  }
  if (p.kind === 'hold') return '';
  if (p.kind === 'extra') {
    return '';
  }
  if (p.kind === 'delegate') {
    if (p.stage !== 'ask') return '';
    const mate = v.players.find((x) => x.id === p.mate);
    return `<div class="sheet-bg"><div class="sheet sheet-dark" ${ccOf(p.card)}>
      <div class="plate"><h2>صاحبك عايز يلعب الأمر</h2></div><p class="psub"><b>${esc(mate ? mate.name : '')}</b> عايز يلعب ${cardName(p.card)} بدالك. مين يلعب؟</p>
      <div class="float-wrap"><div class="float-card small">${cardSVG(p.card)}</div></div>
      <div class="row"><button class="plank ${hasCC(p.card) ? `gem g-${p.card}` : 'gold'}" data-delegate="${ui.me}">أنا</button><button class="plank cream" data-delegate="${p.mate}">${esc(mate ? mate.name : 'شريكي')}</button></div>
    </div></div>`;
  }
  if (p.kind === 'target' && p.spec.type === 'option') {
    return `<div class="sheet-bg"><div class="sheet"><div class="plate"><h2>Choose<br>اختار أمر</h2></div><div class="opts same redopts">
      ${p.spec.options.map((o) => `<button class="opt" data-option="${o}"><b>${OPTION_AR[o][0]}</b><span>${OPTION_AR[o][1]}</span></button>`).join('')}
    </div></div></div>`;
  }
  if (p.kind === 'target' && p.spec.type === 'clear') {
    const me = meP();
    const pos = (sid) => me.slots.findIndex((s) => s.id === sid) + 1;
    const label = { card: (o) => `ارمي الكارت رقم ${pos(o.slotId)}`, plus: (o) => `شيل +5 من الخانة ${pos(o.slotId)}`, freeze: (o) => `فك التجميد من الخانة ${pos(o.slotId)}` };
    const isGuard = p.step === 'guardFix';
    return `<div class="sheet-bg"><div class="sheet sheet-dark" ${ccOf(isGuard ? 'guard' : 'clear')}><div class="plate"><h2>${isGuard ? 'Guard' : 'Clear'}</h2></div><p class="psub">${isGuard ? 'اختار تشيل +5 أو التجميد من واحدة من خاناتك.' : 'ارمي أي كارت من كروتك، أو شيل +5 أو تجميد من خاناتك.'}</p><div class="opts same">
      ${p.spec.options.map((o) => `<button class="opt" data-clear="${o.slotId}|${o.what}"><b>${label[o.what](o)}</b></button>`).join('')}
    </div></div></div>`;
  }
  return '';
}

const RN = ['١', '٢', '٣', '٤', '٥', '٦', '٧'];

const planOf = (v) => validRounds(v && v.rounds);

function boardWrap(title, body, { close = false, sub = '' } = {}) {
  const fresh = ui.boardShown !== title;
  ui.boardShown = title;
  return `<div class="sheet-bg wbg" ${close ? 'data-close="1"' : ''}><div class="woodboard ${fresh ? 'pop' : ''}">
    <div class="wb-title">${title}</div>${sub ? `<div class="wb-sub">${sub}</div>` : ''}
    <div class="wb-body">${body}</div></div></div>`;
}

function teamTag(v, p) { return v.mode === 'team' ? `<span class="ribbon ${p.team === 0 ? 'sky' : 'pink'}">${p.team === 0 ? 'فريق أ' : 'فريق ب'}</span>` : ''; }

// Every player has a colour on the score boards.
const PCOL = ['yellow', 'blue', 'green', 'purple'];
const pcol = (p) => `data-g="${PCOL[Math.max(0, ui.view.players.findIndex((x) => x.id === p.id)) % 4]}"`;
const meName = (p) => (p.id === ui.me ? 'إنت' : esc(p.name));

// One player's whole game: score and cards of every round.
function playerRounds(p) {
  const v = ui.view;
  const hands = p.roundHands || [];
  const rows = p.roundScores.map((sc, r) => {
    const h = hands[r] || {};
    const pk = planOf(v)[r];
    const label = r < planOf(v).length ? `الجولة ${RN[r]}${pk && pk !== 'normal' ? ` (${kindLabel(pk)})` : ''}` : 'جولة فاصلة';
    return `<div class="prow-box gem ${h.win ? 'win' : ''}" ${pcol(p)}>
      <div class="rtop"><b class="rlabel">${label}</b>${h.win ? '<span class="chip gold">كسب 👑</span>' : ''}<span class="chip">كروته <b>${h.sum ?? '·'}</b></span><span class="chip dark">السكور <b>${sc}</b></span></div>
      ${h.slots ? miniHand(h.slots) : ''}
    </div>`;
  }).join('') || '<p class="wb-hint">لسه مفيش جولات خلصت</p>';
  return `<div class="prow gem" ${pcol(p)}>${avatarHTML(p.id, {}, p.av, p.fr)}<div class="pn2"><b>${meName(p)}</b>${teamTag(v, p)}</div><span class="big">${p.total}</span></div>
    <div class="plist">${rows}</div>
    <button class="plank cream" data-ph="">رجوع للسكور</button>`;
}

function roundChips(p) {
  const plan = planOf(ui.view);
  return `<div class="rds">${plan.map((k, r) => `<i class="${kToks(k).includes('double') ? 'x2' : ''}"><u>ج${RN[r]}</u> ${p.roundScores[r] ?? '·'}</i>`).join('')}${p.roundScores.length > plan.length ? p.roundScores.slice(plan.length).map((x) => `<i>فاصلة: ${x}</i>`).join('') : ''}</div>`;
}

function scoresSheet() {
  const v = ui.view;
  const sel = ui.scorePid && v.players.find((x) => x.id === ui.scorePid);
  if (sel) return boardWrap('السكور', playerRounds(sel), { close: true });
  const rows = v.players.map((p) => `<div class="prow gem tap" ${pcol(p)} data-ph="${p.id}">${avatarHTML(p.id, { small: true }, p.av, p.fr)}<div class="pn2"><b>${meName(p)}</b>${roundChips(p)}</div><span class="big">${p.total}</span><i class="more">‹</i></div>`).join('');
  return boardWrap('السكور', `<div class="plist">${rows}</div>
    <p class="wb-hint">دوس على أي لاعب تشوف كروته في كل جولة 🍌</p>
    <button class="plank cream" data-close="1">رجوع</button>`, { close: true });
}

function miniHand(slots) {
  return `<div class="mini-hand">${slots.map((s, i) => `<div class="m ${s.frozen ? 'fz' : ''}">${s.card ? cardSVG(s.card) : ''}<em class="mn">${i + 1}</em>${s.plus ? `<small>+${5 * s.plus}</small>` : ''}</div>`).join('')}</div>`;
}

function roundSheet() {
  const e = ui.lastRoundEnd, v = ui.view;
  const isHost = v.pending && v.pending.kind === 'roundOver';
  const rows = e.detail.map((d, i) => {
    const p = v.players.find((x) => x.id === d.pid);
    const u = v.mode === 'team' ? p.team : i;
    const win = e.wins[u];
    return `<div class="prow-box gem ${win ? 'win' : ''}" ${pcol(p)}>
      <div class="prow">${avatarHTML(p.id, {}, p.av, p.fr)}${win ? '<span class="crown2">👑</span>' : ''}
        <div class="pn2"><b>${meName(p)}</b>${teamTag(v, p)}</div><span class="big">${p.total}</span></div>
      <div class="rtop"><span class="chip">كروته <b>${d.sum}</b></span><span class="chip ${win ? 'gold' : ''}">${win ? 'كسب الجولة' : 'السكور'} <b>${e.scores[u]}</b></span></div>
      ${miniHand(d.slots)}
    </div>`;
  }).join('');
  const title = e.tiebreak ? 'الجولة الفاصلة' : `آخر الجولة ${RN[e.round - 1] || e.round}`;
  const sub = [e.mult === 2 ? 'الجولة دي النقط فيها × ٢' : '', v.mode === 'team' ? 'سكور الفريق = مجموع كروت الشريكين' : '', 'اللي كسب الجولة بياخد صفر'].filter(Boolean).join(' · ');
  return boardWrap(title, `<div class="plist">${rows}</div>
    ${isHost ? '<button class="plank gold" data-a="next">الجولة الجاية</button>' : '<p class="wb-hint">مستنيين صاحب الأوضة يبدأ الجولة الجاية…</p>'}`, { sub });
}

// Everyone's final score, lowest first (tap a player to see his cards round by round).
function scoreRows(v, winners) {
  const ranked = v.players.slice().sort((a, b) => a.total - b.total);
  const medal = ['🥇', '🥈', '🥉', '4'];
  let rank = 0;
  return ranked.map((p, k) => {
    if (k > 0 && p.total !== ranked[k - 1].total) rank = k;
    const w = winners.includes(p.id);
    return `<div class="prow gem tap ${w ? 'win' : ''}" ${pcol(p)} data-ph="${p.id}"><span class="medal">${medal[rank]}</span>${avatarHTML(p.id, {}, p.av, p.fr)}
      <div class="pn2"><b>${meName(p)}</b>${teamTag(v, p)}${roundChips(p)}</div><span class="big">${p.total}</span></div>`;
  }).join('');
}
function gameOverSheet() {
  const v = ui.view;
  const winners = v.winners || (ui.gameOver && ui.gameOver.winners) || [];
  const iWon = winners.includes(ui.me);
  if (ui.danceUntil > Date.now()) return danceHTML(winners);
  if (ui.tutorial) return boardWrap('كسبت! 🍌👑', `<div class="parch gift-body"><img class="tut-done" src="cards/ui/parrot.webp" alt=""><p class="gift-title">كده إنت عارف تلعب بنانا! 🎉</p><p>افتكر: احفظ كروتك 🧠 · بدّل الكبير بالصغير 🔄 · بصّر لما تلاقي زيه ⚡ · قول بنانا في الوقت الصح 🍌</p><p>فيه أوامر تانية كتير — كل أمر هيظهر كبير ومكتوب بيعمل إيه وإنت بتلعب.</p></div>
    <div class="row"><button class="plank gold" data-ui="tut-bots">العب ضد الروبوتات</button><button class="plank cream" data-ui="leave">الرئيسية</button></div><button class="plank wood" data-ui="tut-rules">اقرا كل القواعد</button>`);
  if (ui.storyRes && !ui.scorePid) return storyOverHTML();
  const rows = scoreRows(v, winners);
  const champ = winners.map((w) => esc(w === ui.me ? 'إنت' : pname(w))).join(' و');
  const sel = ui.scorePid && v.players.find((x) => x.id === ui.scorePid);
  if (sel) return boardWrap(iWon ? 'كسبت! 🍌👑' : 'خلصت اللعبة!', playerRounds(sel));
  return boardWrap(iWon ? 'كسبت! 🍌👑' : 'خلصت اللعبة!', `
    <div class="go-champ">${winners.slice(0, 2).map((w) => { const p = v.players.find((x) => x.id === w); return p ? avatarHTML(p.id, {}, p.av, p.fr) : ''; }).join('')}<div>بطل البنانا: <b>${champ}</b></div></div>
    <div class="plist">${rows}</div>
    <p class="wb-hint">دوس على أي لاعب تشوف كروته في كل جولة</p>
    <div class="row">
      ${ui.conn && ui.conn.local ? '<button class="plank gold" data-ui="again">العب تاني</button>' : ''}
      <button class="plank cream" data-ui="leave">الرئيسية</button>
    </div>`);
}

let timerRAF = null;
function startTimerBar() {
  cancelAnimationFrame(timerRAF);
  const v = ui.view;
  if (!v || !v.deadline) return;
  const pk = v.pending || {};
  const total = v.waitingKind === 'snapWindow' ? 2500 : v.waitingKind === 'guard' ? (pk.held ? 5000 : 2500) : v.waitingKind === 'delegate' ? (pk.stage === 'ask' ? 8000 : 2000) : (ui.turnSecs || 15) * 1000;
  const tick = () => {
    const left = Math.max(0, ui.view.deadline - Date.now());
    const f = Math.min(1, left / total);
    const bar = document.querySelector('#timer i');
    if (bar) { bar.style.transform = `scaleX(${f})`; bar.parentElement.classList.toggle('low', left < 4000); }
    for (const r of document.querySelectorAll('.ring')) {
      const c = left < 4000 ? '#ff4f8b' : '#ffd84d';
      r.style.background = `conic-gradient(${c} ${f * 360}deg, rgba(42,22,8,.35) 0)`;
    }
    const sec = Math.ceil(left / 1000);
    if (left > 0 && sec <= 5 && sec !== ui.lastTick && ui.view.pending) { ui.lastTick = sec; sfx('tick'); }
    if (left > 0) timerRAF = requestAnimationFrame(tick);
  };
  tick();
}

// ------------------------------------------------------------ input
function onSlotTap(slotId, owner) {
  const v = ui.view, p = v.pending, sel = ui.sel;
  if (!p) return;
  const pick = pickableSlots();
  if (!pick.has(slotId)) return;
  if (sel.mode === 'snap' || (ui.view.pending && ui.view.pending.kind === 'snapWindow' && !sel.mode)) { send({ t: 'snap', slotId }); ui.sel = {}; return; }
  if (sel.mode === 'guard') { send({ t: 'guard', slotId }); ui.sel = {}; return; }
  if (sel.mode === 'selfg') { ui.sel = {}; return send({ t: 'throwGuard', slotId }); }
  if (sel.mode === 'gr2') { send({ t: 'guardRemove', guardSlot: slotId, targetSlot: sel.target, what: sel.what }); ui.sel = {}; return; }
  if (p.kind === 'hold') return send({ t: 'keep', slotId });
  if (p.kind === 'extra') { const i = sel.extraIdx; ui.sel = {}; return send({ t: 'keep', i, slotId }); }
  if (p.kind === 'target') {
    const sp = p.spec;
    if (sp.type === 'ownSlot' || sp.type === 'slot') return send({ slotId });
    if (sp.type === 'clear') return send({ slotId, what: 'card' });
    if (sp.type === 'swap') {
      if (!sel.mine) { sel.mine = slotId; return render(); }
      return send({ mine: sel.mine, theirs: slotId });
    }
    if (sp.type === 'observe') {
      sel.picks = sel.picks || {};
      for (const [pid, ids] of Object.entries(sp.groups)) if (ids.includes(slotId)) sel.picks[pid] = slotId;
      return render();
    }
    if (sp.type === 'multiSlot') {
      sel.multi = sel.multi || [];
      if (sel.multi.includes(slotId)) sel.multi = sel.multi.filter((x) => x !== slotId);
      else if (sel.multi.length < sp.n) sel.multi.push(slotId);
      return render();
    }
  }
}

// Double-tap another player's picture in a game: throw a banana at them.
let lastWhoTap = { id: null, t: 0 };
$app.addEventListener('pointerdown', (ev) => {
  if (ui.screen !== 'game' || !ui.conn) return;
  const w = ev.target.closest('[data-who] .avatar');
  if (!w) return;
  const id = w.closest('[data-who]').dataset.who;
  if (id === ui.me) return;
  const now = Date.now();
  if (lastWhoTap.id === id && now - lastWhoTap.t < 400) { lastWhoTap = { id: null, t: 0 }; send({ t: 'emote', kind: 'banana', to: id }); return; }
  lastWhoTap = { id, t: now };
});

// Touching the monkeys or the logo on the home screen (and the secret code).
// Taps count only on the painted pixels of the parrot, the monkey or the logo
// (never on their empty corners), so the three never overlap.
const alphaCache = new Map();
function alphaAt(img, x, y) {
  const r = img.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom || !img.naturalWidth) return 0;
  let c = alphaCache.get(img.src);
  if (!c) {
    const cv = document.createElement('canvas');
    cv.width = Math.min(img.naturalWidth, 320); cv.height = Math.round(cv.width * img.naturalHeight / img.naturalWidth);
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, cv.width, cv.height);
    try { c = { w: cv.width, h: cv.height, d: g.getImageData(0, 0, cv.width, cv.height).data }; } catch { return 1; }
    alphaCache.set(img.src, c);
  }
  // the moving pieces are rotated a little; sampling the box is close enough
  const px = Math.floor((x - r.left) / r.width * c.w), py = Math.floor((y - r.top) / r.height * c.h);
  return c.d[(Math.min(c.h - 1, py) * c.w + Math.min(c.w - 1, px)) * 4 + 3] / 255;
}
function mkAt(x, y) {
  for (const sel of ['.logo', '.lay.monkey', '.lay.parrot']) {
    const el = $app.querySelector(sel);
    if (el && el.dataset.mk && alphaAt(el, x, y) > 0.35) return el.dataset.mk;
  }
  return null;
}
$app.addEventListener('pointerdown', (ev) => {
  if (ui.screen !== 'home' || ui.sheet || ev.target.closest('button, input, .avatar')) return;
  const mk = mkAt(ev.clientX, ev.clientY);
  if (!mk) return;
  sfx(mk === 'logo' ? 'tap' : mk === 'R' ? 'monkeyTap' : 'parrotTap');
  onSecretTap($app, mk, (gift) => {
    sfx('gift');
    // the gift becomes yours right away (you can still change it)
    ui.gift = gift; ui.sheet = 'gift'; ui.sheetAt = Date.now(); render();
  }, () => { sfx('magic'); ui.sheet = 'owner'; ui.sheetAt = Date.now(); ui.gift = null; render(); setTimeout(() => { const i = document.getElementById('pin'); if (i) i.focus(); }, 50); });
});

function giftSheet() {
  const g = ui.gift;
  let body;
  if (ui.ownerWelcome) body = '<p class="gift-title">أهلاً بيك يا صاحب اللعبة 👑</p><p>كل حاجة في المحل بقت معاك لحد ما تقفل اللعبة.</p>';
  else if (g) {
    const prev = g.kind === 'frame' ? `<div class="avatar framed gift-av">${avatarInner(myAvatar())}${frameHTML(g.id)}</div>`
      : g.kind === 'char' ? `<div class="avatar gift-av">${avatarInner(g.id)}</div>`
      : `<div class="gift-table" style="background-image:url('${g.src}')"></div>`;
    body = `<p class="gift-title">مبروك! ${esc(g.name)} معاك ببلاش ٢٤ ساعة 🎉</p>${prev}<p>لو عجبك، تقدر تشتريه من البروفايل.</p>`;
  } else body = '';
  return `<div class="sheet-bg wbg" data-close="1"><div class="woodboard pop">
    <div class="wb-title">🎁 هدية!</div>
    <div class="wb-body"><div class="parch gift-body">${body}</div><button class="plank gold" data-close="1">تمام</button></div></div></div>`;
}

function ownerSheet() {
  return `<div class="sheet-bg wbg" data-close="1"><div class="woodboard pop">
    <div class="wb-title">🔒</div>
    <div class="wb-body"><div class="parch gift-body"><input id="pin" class="pin" type="text" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="الرقم" dir="ltr"></div>
    <button class="plank gold" data-pin="1">تمام</button></div></div></div>`;
}

// A tap anywhere during a show finishes it at once.
// My short window (snap / Guard / "leave it to me"): a tap anywhere else
// means "no thanks" and the game goes on at once. A tap also finishes a show.
document.addEventListener('pointerdown', (ev) => {
  if (ui.screen !== 'game') return;
  if (FX.busy()) FX.skipAll();
  const p = ui.view && ui.view.pending;
  if (!p || !ui.conn || ui.sheet) return;
  const t = ev.target;
  if (p.kind === 'snapWindow' && !t.closest('[data-slot]')) send({ t: 'pass' });
  else if (p.kind === 'guard' && !p.held && ui.sel.mode !== 'guard' && !t.closest('[data-ui="guard-mode"]')) send({ t: 'noGuard' });
  else if (p.kind === 'delegate' && p.stage === 'offer' && !t.closest('[data-ui="leave-me"]')) send({ t: 'pass' });
}, true);
function hint(msg) {
  const h = document.createElement('div'); h.className = 'quick-hint'; h.textContent = msg; document.body.appendChild(h);
  setTimeout(() => h.remove(), 1600);
}
// Banana needs a long press, so nobody says it by mistake.
let bananaHold = null;
document.addEventListener('pointerdown', (ev) => {
  const b = ev.target.closest && ev.target.closest('.banana-btn');
  if (!b || b.disabled || ui.screen !== 'game') return;
  b.classList.add('holding');
  clearTimeout(bananaHold);
  bananaHold = setTimeout(() => { bananaHold = null; b.classList.remove('holding'); buzz(); send({ t: 'banana' }); }, 700);
});
const bananaUp = () => {
  if (!bananaHold) return;
  clearTimeout(bananaHold); bananaHold = null;
  const b = $app.querySelector('.banana-btn.holding');
  if (b) { b.classList.remove('holding'); b.classList.add('nudge'); setTimeout(() => b.classList.remove('nudge'), 500); hint('اضغط مطوّل على بانانا 🍌'); }
};
['pointerup', 'pointercancel'].forEach((e) => document.addEventListener(e, bananaUp));
FX.opts.noAnimals = LS.get('noAnimals') === 1;
$app.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-shop],[data-ptab],[data-stab],[data-ttl],[data-stg],[data-sw],[data-pvc],[data-mc],[data-mr],[data-fd],[data-fx],[data-inv],[data-ij],[data-ix],[data-ro],[data-rc],[data-rk],[data-fr],[data-pin],[data-ph],[data-tb],[data-av],[data-lp],[data-gr],[data-go],[data-seg],[data-act-ui],[data-a],[data-ui],[data-slot],[data-pile],[data-target],[data-player],[data-option],[data-clear],[data-delegate],[data-extra],[data-sheet],[data-close],[data-lobby]');
  if (!t) return;
  const d = t.dataset;
  if (ui.gated && ui.screen === 'game' && ((d.a && d.a !== 'next') || d.pile || d.slot || d.extra != null || d.option || d.target || d.player || d.clear || d.delegate || d.gr || ['snap-mode', 'guard-mode', 'leave-me', 'extra-throw', 'observe-ok', 'multi-ok', 'selfg', 'gr1'].includes(d.ui))) return;
  if (t.tagName === 'BUTTON' && !d.slot) sfx('tap');
  const nm = document.getElementById('nm');
  if (nm) { ui.name = nm.value.trim().slice(0, 14); LS.set('name', ui.name); PF.setName(ui.name); }
  if (d.close && ev.target === t) { if ((ui.sheet === 'owner' || ui.sheet === 'gift') && Date.now() - (ui.sheetAt || 0) < 800) return; ui.sheet = null; ui.ownerWelcome = false; return render(); }
  if (d.close) { if (t.tagName === 'BUTTON') { if ((ui.sheet === 'owner' || ui.sheet === 'gift') && Date.now() - (ui.sheetAt || 0) < 800) return; ui.sheet = null; ui.ownerWelcome = false; render(); } return; }
  if (d.lp != null) { ui.learnPage = +d.lp; return render(); }
  if (d.go === 'rules') ui.learnPage = 0;
  if (d.go === 'story') ui.storyW = null;
  if (d.go) { ui.error = ''; ui.screen = d.go; return render(); }
  if (d.ro) { ui.openRound = ui.openRound === d.ro ? null : d.ro; return render(); }
  if (d.rc) { const [sc, n] = d.rc.split('|'); const cur = validRounds(sc === 'l' ? ui.lobby && ui.lobby.settings.rounds : ui.setup.rounds); const next = Array.from({ length: +n }, (_, i) => cur[i] || 'normal'); return setRounds(sc, next); }
  if (d.rk) { const [sc, i, k] = d.rk.split('|'); const cur = validRounds(sc === 'l' ? ui.lobby && ui.lobby.settings.rounds : ui.setup.rounds).slice(); cur[+i] = toggleKind(cur[+i], k); return setRounds(sc, cur); }
  if (d.seg) {
    const val = JSON.parse(d.val);
    if (d.seg.startsWith('l') && ui.lobby) { ui.lobby.updateSettings({ [d.seg.slice(1)]: val }); return; }
    ui.setup[d.seg] = val; LS.set('setup', ui.setup); return render();
  }
  if (d.actUi === 'start-bots') return startBots();
  if (d.actUi === 'create-room') return Net.createRoom(netCtx());
  if (d.actUi === 'join-room') {
    const code = (document.getElementById('code').value || '').replace(/\D/g, '');
    if (code.length < 4) { ui.error = 'اكتب الكود اللي صاحبك بعته (٤ أرقام).'; return render(); }
    return Net.joinRoom(netCtx(), code);
  }
  if (d.lobby) return ui.lobby && ui.lobby.handle(d.lobby, +d.i);
  if (d.pin) {
    const v = (document.getElementById('pin') || {}).value || '';
    if (unlockAll(v)) { ui.ownerWelcome = true; ui.sheet = 'gift'; ui.sheetAt = Date.now(); } else ui.sheet = null;
    return render();
  }
  if (d.ph != null) { ui.scorePid = d.ph || null; return render(); }
  if (d.bs) { PF.equip('base', d.bs === 'bdef' ? null : d.bs); return render(); }
  if (d.tb) { ui.tbPicked = true; if (isShopTable(d.tb)) PF.equip('table', d.tb); else { PF.equip('table', null); LS.set('table', d.tb); } return render(); }
  if (d.av) { PF.equip('char', d.av); if (ui.sheet === 'pickChar') ui.sheet = PF.dailyState().can ? 'daily' : null; return render(); }
  if (d.shop) return shopTap(d.shop);
  if (d.ptab) { ui.ptab = d.ptab; return render(); }
  if (d.stab) { ui.stab = d.stab; return render(); }
  if (t.dataset.pvc != null) { ui.pvCard = t.dataset.pvc || null; return render(); }
  if (d.sw != null) { ui.storyW = +d.sw < 0 ? null : +d.sw; ui.storyScroll = null; return render(); }
  if (d.stg) { const [w, i] = d.stg.split('|'); ui.stagePick = { w: w === 'k' ? 'k' : +w, i: +i }; ui.sheet = 'stage'; return render(); }
  if (t.dataset.ttl != null) { PF.setTitle(t.dataset.ttl); return render(); }
  if (d.mc != null) { const pay = PF.claimMission(+d.mc); if (pay) { sfx('gift'); coinBurst(t, pay); } return render(); }
  if (d.mr != null) { PF.rerollMission(+d.mr); return render(); }
  if (d.fd) { ui.friendMsg = ''; return PF.addFriendUid(d.fd).then(() => { ui.friendMsg = 'اتضاف ✓'; render(); }); }
  if (d.fx) { PF.removeFriend(d.fx); return; }
  if (d.inv) { const c = ui.lobby && ui.lobby.code; if (c) { PF.invite(d.inv, c); ui.invited = { ...(ui.invited || {}), [d.inv]: Date.now() }; render(); } return; }
  if (d.ij) { const inv = PF.friends.invites.find((x) => x.key === d.ij); PF.dropInvite(d.ij); if (inv && ui.screen !== 'game') { ui.sheet = null; ui.inviteCode = inv.code; ui.screen = 'online'; render(); if (ui.name) Net.joinRoom(netCtx(), inv.code); } return; }
  if (d.ix) { PF.dropInvite(d.ix); return; }
  if (d.sheet) { ui.scorePid = null; if (d.sheet === 'learn') ui.learnPage = 0; ui.sheet = d.sheet; return render(); }
  if (d.a) {
    if (d.a === 'next') ui.lastRoundEnd = null;
    return send({ t: d.a });
  }
  if (d.ui === 'snap-mode') { ui.sel = ui.sel.mode === 'snap' ? {} : { ...ui.sel, mode: 'snap' }; return render(); }
  if (d.ui === 'guard-mode') { ui.sel = { mode: 'guard' }; send({ t: 'wait' }); return render(); }
  if (d.ui === 'leave-me') return send({ t: 'delegate', who: ui.me });
  if (d.ui === 'guard-cancel') { ui.sel = {}; return render(); }
  if (d.ui === 'daily') { const pay = PF.claimDaily(); if (pay) { sfx('gift'); coinBurst(t, pay); } ui.sheet = null; return render(); }
  if (d.ui === 'signin') return PF.signIn();
  if (d.ui === 'signout') return PF.signOut();
  if (d.ui === 'add-friend') { const v = (document.getElementById('fcode') || {}).value || ''; ui.friendMsg = '…'; render(); return PF.addFriend(v).then((err) => { ui.friendMsg = err || 'اتضاف ✓'; render(); }); }
  if (d.ui === 'share-fcode') { const c = PF.prof().code; if (c) { const tx = `ضيفني صاحب في بانانا 🍌 الكود بتاعي: ${c}`; if (navigator.share) navigator.share({ text: tx }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(tx).catch(() => {}); } return; }
  if (d.ui === 'story-go') { const { w, i } = ui.stagePick; return startStory(w, i); }
  if (d.ui === 'story-again' || d.ui === 'story-next' || d.ui === 'story-map') {
    const r = ui.storyRes || ui.story; let { w, i } = r;
    leaveGame();
    if (d.ui === 'story-map') { ui.screen = 'story'; ui.storyW = w === 'k' ? null : w; ui.storyScroll = null; return render(); }
    if (d.ui === 'story-next') { if (i < ST.PER_WORLD - 1) i++; else { w++; i = 0; } }
    return startStory(w, i);
  }
  if (d.ui === 'skip-dance') { ui.danceUntil = 0; return render(); }
  if (d.ui === 'pv-wear') { const it = PF.itemById(ui.pvId); if (it) wearToggle(it); return render(); }
  if (d.ui === 'pv-buy') { ui.buyId = ui.pvId; ui.sheet = 'buy'; return render(); }
  if (d.ui === 'buy-yes') { const r = PF.buy(ui.buyId); if (r.ok) { sfx('gift'); ui.sheet = null; } return render(); }
  if (d.ui === 'sound') { setSound(!soundOn()); if (soundOn()) sfx('tap'); return render(); }
  if (d.ui === 'animals') { FX.opts.noAnimals = !FX.opts.noAnimals; LS.set('noAnimals', FX.opts.noAnimals ? 1 : 0); return render(); }
  if (d.ui === 'share-code') { const c = ui.conn && ui.conn.room; if (c) { const t = `تعالى نلعب بانانا 🍌\nدوس على اللينك وهتدخل الأوضة على طول:\n${location.origin}${location.pathname}?room=${c}`; if (navigator.share) navigator.share({ text: t }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => { log('الكود اتنسخ'); render(); }).catch(() => {}); } return; }
  if (d.ui === 'selfg') { ui.sel = ui.sel.mode === 'selfg' ? {} : { mode: 'selfg' }; return render(); }
  if (d.ui === 'gr1') { ui.sel = ui.sel.mode === 'gr1' ? {} : { mode: 'gr1' }; return render(); }
  if (d.gr) { const [target, what] = d.gr.split('|'); ui.sel = { mode: 'gr2', target, what }; return render(); }
  if (d.ui === 'extra-throw') { const i = ui.sel.extraIdx; ui.sel = {}; return send({ t: 'throw', i }); }
  if (d.ui === 'observe-ok') return send({ picks: ui.sel.picks });
  if (d.ui === 'multi-ok') return send({ slotIds: ui.sel.multi });
  if (d.ui === 'unpick') { ui.sel = {}; return render(); }
  if (d.ui === 'leave') return leaveGame();
  if (d.ui === 'tutorial') { ui.sheet = null; return startTutorial(); }
  if (d.ui === 'tut-ok') { if (ui.tutorial) ui.tutorial.ok(); return render(); }
  if (d.ui === 'tut-bots') { leaveGame(); ui.screen = 'bots'; ui.setup = { ...ui.setup, beginner: true, level: 'easy' }; return render(); }
  if (d.ui === 'tut-rules') { leaveGame(); ui.screen = 'rules'; ui.learnPage = 0; return render(); }
  if (d.ui === 'again') { leaveGame(); ui.screen = 'bots'; return startBots(); }
  if (d.extra != null) { ui.sel = { extraIdx: +d.extra }; return render(); }
  if (d.option) return send({ option: d.option });
  if (d.clear) { const [slotId, what] = d.clear.split('|'); return send({ slotId, what }); }
  if (d.delegate) return send({ t: 'delegate', who: d.delegate });
  if (d.target) return send({ target: d.target });
  if (d.player) { if (pickablePlayers().has(d.player)) send({ target: d.player }); return; }
  if (d.pile === 'deck') { if (ui.view?.pending?.kind === 'turn') send({ t: 'draw' }); return; }
  if (d.pile === 'discard') { if (ui.view?.pending?.kind === 'turn') send({ t: 'take' }); return; }
  if (d.slot) { ev.stopPropagation(); return onSlotTap(d.slot, d.owner); }
});
$app.addEventListener('keydown', (ev) => {
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[role=button]')) { ev.preventDefault(); ev.target.click(); }
});

// The network layer talks to the UI through this small context.
function netCtx() {
  return {
    name: () => ui.name || 'لاعب',
    avatar: () => myAvatar(),
    frame: () => myFrame(),
    uid: () => PF.myUid(),
    setup: () => ui.setup,
    showLobby(lobby) { ui.lobby = lobby; ui.screen = 'lobby'; ui.error = ''; render(); },
    lobbyChanged() { if (ui.screen === 'lobby') render(); },
    startGame(conn, pid) {
      ui.conn = conn; ui.me = pid; ui.screen = 'game';
      ui.view = null; ui.reveals = {}; ui.logs = []; ui.gameOver = null; ui.lastRoundEnd = null; resetUpdates();
      render();
    },
    update: onUpdate,
    error(msg) { ui.error = msg; if (ui.screen !== 'game') ui.screen = 'online'; render(); },
    toast(msg) { log(msg); render(); },
    left() { leaveGame(); },
  };
}

// The loading screen (its picture is already in index.html): at least 2 seconds,
// then sign in with Google or play as a guest. Players who signed in before go straight in.
function bootScreen() {
  const B = document.getElementById('boot');
  if (!B) return;
  if (/[?&]fast/.test(location.search) && !/[?&]boot/.test(location.search)) return B.remove();
  const fill = B.querySelector('.bt-fill'), coin = B.querySelector('.bt-coin'), pct = B.querySelector('.bt-pct'), tip = B.querySelector('.bt-t'), btns = B.querySelector('.bt-btns');
  if (WINTER) B.insertAdjacentHTML('beforeend', snowHTML(34));
  else for (let i = 0; i < 9; i++) { const l = document.createElement('i'); l.className = 'bt-leaf'; l.style.left = ((10 + i * 11) % 100) + '%'; l.style.animationDuration = (6 + (i % 4)) + 's'; l.style.animationDelay = (-i * 1.3) + 's'; B.appendChild(l); }
  const TIPS = ['بنصحّي الورود…', 'بنوزّع الكروت…', 'بنكلّم القرود…', 'بنشوف سفروت…', 'بنحمي الكتكوت…', 'بنجري من الأسود…', 'اخلص يا محمود…', 'اقفل الكابوت…', 'الرجل العنكبوت…', 'زبادي بالتوت…'];
  if (WINTER) TIPS.push('بنعمل كاكاو…', 'بنلبس الجاكيت…', 'بنبني راجل تلج…');
  const tip0 = Math.floor(Math.random() * TIPS.length);
  const MIN = 3800, t0 = performance.now();
  const close = () => { B.classList.add('out'); setTimeout(() => B.remove(), 450); };
  const signedBefore = () => { try { return !!localStorage.getItem('banana.signedIn'); } catch { return false; } };
  const ask = (err) => {
    if (!navigator.onLine) {
      btns.innerHTML = `<button class="bt-guest" data-bt="guest">العب أوفلاين</button><div class="bt-note">مفيش نت دلوقتي — تقدر تلعب ضد الروبوتات وتعمل التعليم عادي</div>`;
      return;
    }
    btns.innerHTML = `<button class="bt-g" data-bt="g" ${PF.auth.busy ? 'disabled' : ''}>${GICON.replace('width="18" height="18"', '')}<span>${PF.auth.busy ? 'لحظة…' : 'سجّل دخول بجوجل'}</span></button>
      <button class="bt-guest" data-bt="guest">العب كضيف</button>
      <div class="bt-note ${err ? 'err' : ''}">${esc(err || 'كضيف، الموز والتقدم مش هيتحفظوا')}</div>`;
  };
  btns.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-bt]');
    if (!b) return;
    sfx('tap');
    if (b.dataset.bt === 'guest') return close();
    ask(); btns.querySelector('.bt-g').disabled = true;
    await PF.signIn();
    if (PF.auth.user) close(); else ask(PF.auth.error || 'ما اتسجلتش. جرّب تاني أو العب كضيف.');
  });
  const step = (now) => {
    const k = Math.min(1, (now - t0) / MIN), p = Math.round((1 - (1 - k) ** 2) * 100);
    fill.style.width = p + '%'; coin.style.right = (100 - p) + '%'; pct.textContent = fmtN(p) + '٪';
    tip.textContent = TIPS[(tip0 + Math.floor((now - t0) / 750)) % TIPS.length];
    if (k < 1) return requestAnimationFrame(step);
    setTimeout(() => {
      if (PF.auth.user || signedBefore()) return close();
      ask(); B.classList.add('ready');
    }, 250);
  };
  requestAnimationFrame(step);
}

// Invite link (?room=1234): go straight into that room.
{
  const m = /[?&]room=(\d{4,6})/.exec(location.search);
  if (m) {
    ui.inviteCode = m[1];
    try { history.replaceState(null, '', location.pathname + location.search.replace(/([?&])room=\d+&?/, '$1').replace(/[?&]$/, '')); } catch {}
    ui.screen = 'online';
  }
}
PF.onChange((P) => {
  if (P.name && P.name !== ui.name && !(document.activeElement && document.activeElement.id === 'nm')) ui.name = P.name;
  if (ui.screen === 'game' || (document.activeElement && document.activeElement.tagName === 'INPUT')) return;
  if (['home', 'profile', 'store', 'story', 'friends', 'lobby'].includes(ui.screen)) render();
});
PF.initAuth();
render();
bootScreen();
if (ui.inviteCode && ui.name && !(isLocalOnly() && !/localnet/.test(location.search))) Net.joinRoom(netCtx(), ui.inviteCode);
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // A new version takes over at once; reload so the player sees it (not mid-game).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && ui.screen !== 'game' && ui.screen !== 'lobby') location.reload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
}
