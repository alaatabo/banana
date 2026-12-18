// Bots. A bot only sees what a human in its seat would see: its view and the
// events sent to it. It never peeks at hidden cards.
//
// All three levels think the same way. They follow every card that shows up
// (reveals, cards taken from the floor, swaps, Buzz, penalties) and use that
// memory to pick the best move. The difference is memory:
//   hard   — never forgets anything it saw
//   medium — about once every 3 laps forgets one card
//   easy   — forgets something almost every lap, and now and then mixes up
//            two of its own cards
import { CARD_DEFS, NUM_EFFECT, DECK_COUNTS, BEGINNER_OUT, viewFor, eventsFor } from './engine.js?v=85';

const val = (name) => CARD_DEFS[name].value;
const isCmd = (name) => CARD_DEFS[name].kind === 'cmd';
const NO_ACTIVATE = new Set(['guard', 'choose', 'copy']);

export const LEVELS = {
  //        forget: chance per lap to forget one card · mix: chance per lap to mix two own cards
  //        catch: chance to store a new card at all · gamble: chance to try a risky snap
  //        call: how low a hand must be to call banana (for 4 cards)
  easy: { forget: 0.6, mix: 0.15, catch: 0.9, gamble: 0.35, call: 8, guard: 0.6 },
  medium: { forget: 0.34, mix: 0, catch: 0.97, gamble: 0.2, call: 9, guard: 0.9 },
  hard: { forget: 0, mix: 0, catch: 1, gamble: 0.08, call: 10, guard: 1 },
  boss: { forget: 0, mix: 0, catch: 1, gamble: 0.03, call: 11, guard: 1, unk: 1 },
};

export class Bot {
  constructor(pid, level = 'medium', seed = 1) {
    this.pid = pid;
    this.level = LEVELS[level] ? level : 'medium';
    this.cfg = LEVELS[this.level];
    this.r = seed >>> 0 || 1;
    this.lastSeq = 0;
    this.resetRound();
  }
  resetRound() {
    this.known = {};        // slotId -> card name (what this bot believes is there)
    this.selfKnows = {};    // pid -> how many of their own cards that player has seen (a guess)
    this.tookBig = {};      // pid -> lap when they kept a big card they know about
    this.lastTook = {};
    this.drawn = null;
    this.turns = 0;
    this.lap = 0;
    this.caller = null;
    this.gambled = false;
  }
  rnd() { this.r = (Math.imul(this.r, 1664525) + 1013904223) >>> 0; return this.r / 4294967296; }
  pick(a) { return a[Math.floor(this.rnd() * a.length)]; }
  remember(slotId, name) {
    if (!slotId) return;
    if (this.rnd() <= this.cfg.catch) this.known[slotId] = name;
    else delete this.known[slotId];
  }

  // ---------------------------------------------------------------- memory
  observe(state) {
    for (const e of eventsFor(state, this.pid, this.lastSeq)) {
      this.lastSeq = e.seq;
      switch (e.type) {
        case 'roundStart': this.resetRound(); this.nPlayers = state.players.length; break;
        case 'turn': {
          this.turns++;
          const lap = Math.floor(this.turns / Math.max(1, this.nPlayers || state.players.length));
          if (lap > this.lap) { this.lap = lap; this.forgetSome(state); }
          break;
        }
        case 'reveal':
          for (const it of e.items) {
            if (!it.slotId) continue;
            this.remember(it.slotId, it.card);
            if (it.owner) this.selfKnows[it.owner] = (this.selfKnows[it.owner] || 0) + 1;
          }
          break;
        case 'peeked': if (e.pid === e.owner) this.selfKnows[e.pid] = (this.selfKnows[e.pid] || 0) + 1; break;
        case 'drew': this.drawn = e.card; break;
        case 'took': this.lastTook[e.pid] = e.card; break;
        case 'discarded':
          if (e.replaced) {
            const card = e.pid === this.pid ? this.drawnFor(e) : this.lastTook[e.pid];
            if (card) { this.remember(e.slotId, card); this.noteKept(e.pid, card); } else delete this.known[e.slotId];
          }
          delete this.lastTook[e.pid];
          break;
        case 'filled': {
          const card = e.pid === this.pid ? this.drawnFor(e) : this.lastTook[e.pid];
          if (card) { this.remember(e.slotId, card); this.noteKept(e.pid, card); }
          delete this.lastTook[e.pid];
          break;
        }
        case 'snap':
          if (e.ok) delete this.known[e.slotId];
          else { if (e.slotId) this.remember(e.slotId, e.card); if (e.newSlot && e.penalty) this.remember(e.newSlot, e.penalty); }
          break;
        case 'gave': this.remember(e.slotId, e.card); this.noteKept(e.pid, e.card); break;
        case 'swapped': {
          const a = this.known[e.a], b = this.known[e.b];
          delete this.known[e.a]; delete this.known[e.b];
          if (b) this.known[e.a] = b;
          if (a) this.known[e.b] = a;
          break;
        }
        case 'shuffled': case 'tornado': this.forgetPlayer(state, e.pid); this.selfKnows[e.pid] = 0; break;
        case 'replaced': delete this.known[e.slotId]; break;
        case 'activated': if (e.slotId) this.known[e.slotId] = e.card; break;
        case 'cleared': if (e.what === 'card') delete this.known[e.slotId]; break;
        case 'banana': this.caller = e.pid; break;
      }
    }
  }
  drawnFor() { const c = this.drawn; this.drawn = null; return c; }
  noteKept(pid, card) { if (val(card) >= 10) this.tookBig[pid] = this.lap + 1; }
  forgetPlayer(state, pid) {
    const p = state.players.find((x) => x.id === pid);
    if (p) for (const s of p.slots) delete this.known[s.id];
  }
  // Once per lap: lower levels lose a card from memory, easy may mix two up.
  forgetSome(state) {
    const ids = Object.keys(this.known);
    if (ids.length && this.rnd() < this.cfg.forget) delete this.known[this.pick(ids)];
    if (this.cfg.mix && this.rnd() < this.cfg.mix) {
      const me = state.players.find((p) => p.id === this.pid);
      const mine = me ? me.slots.map((s) => s.id).filter((id) => this.known[id]) : [];
      if (mine.length >= 2) {
        const a = this.pick(mine); const b = this.pick(mine.filter((x) => x !== a));
        [this.known[a], this.known[b]] = [this.known[b], this.known[a]];
      }
    }
  }

  // ---------------------------------------------------------------- estimates
  setupView(state) {
    const v = viewFor(state, this.pid);
    this.v = v;
    this.me = v.players.find((p) => p.id === this.pid);
    if (!this.ev || this.evMode !== v.mode + v.beginner) {
      // Average value of a card nobody has seen, from what is in the deck.
      let n = 0, t = 0;
      for (const [name, c] of Object.entries(DECK_COUNTS[v.mode])) {
        if (v.beginner && BEGINNER_OUT.includes(name)) continue;
        n += c; t += c * val(name);
      }
      this.ev = t / n; this.evMode = v.mode + v.beginner;
    }
    return v;
  }
  owner(slotId) { return this.v.players.find((p) => p.slots.some((s) => s.id === slotId)); }
  isMate(pid) { const o = this.v.players.find((p) => p.id === pid); return this.v.mode === 'team' && pid !== this.pid && o && o.team === this.me.team; }
  isOpp(pid) { return pid !== this.pid && !this.isMate(pid); }
  // What a slot is probably worth. The banana caller's hidden cards are likely low.
  est(slotId) {
    if (this.known[slotId]) return val(this.known[slotId]);
    const o = this.owner(slotId);
    return o && o.id === this.caller ? 3 : this.ev;
  }
  slotVal(s) { return s.has ? this.est(s.id) + 5 * s.plus : 5 * s.plus; }
  sumOf(pid) { const p = this.v.players.find((x) => x.id === pid); return p ? p.slots.reduce((a, s) => a + this.slotVal(s), 0) : 0; }
  unknownMine() { return this.me.slots.filter((s) => s.has && !this.known[s.id]); }
  free(p = this.me) { return p.slots.filter((s) => s.has && !s.frozen && !s.locked); }
  opps() { return this.v.players.filter((p) => this.isOpp(p.id) && !p.finished && p.slots.some((s) => s.has)); }
  // The opponent to hurt: whoever called banana, else the one doing best.
  leader() {
    const o = this.opps();
    if (!o.length) return null;
    const c = o.find((p) => p.id === this.caller);
    if (c) return c;
    return o.reduce((a, b) => (this.sumOf(b.id) < this.sumOf(a.id) ? b : a));
  }
  // My worst free slot (a known heavy card beats an unknown one).
  worst() {
    const f = this.free();
    if (!f.length) return null;
    return f.reduce((a, b) => {
      const d = this.slotVal(b) - this.slotVal(a);
      if (Math.abs(d) < 0.01) return this.known[b.id] && !this.known[a.id] ? b : a;
      return d > 0 ? b : a;
    });
  }
  nCards() { const k = String(this.v.roundType || 'normal'); return k.includes('five') ? 5 : k.includes('rush') ? 3 : 4; }

  // ---------------------------------------------------------------- what an effect is worth
  // Rough points gained (or saved) by throwing the card for its effect now.
  effectValue(name, depth = 0) {
    const v = this.v, unknown = this.unknownMine().length, L = this.leader();
    const late = !!this.caller || v.lastLap;
    const knownOwn = this.me.slots.filter((s) => s.has && this.known[s.id]).length;
    switch (name) {
      case 'n5': case 'n6': return unknown ? 1 : -0.5;
      case 'n7': case 'n8': return unknown && !late ? 3 : 0;
      case 'n9': case 'n10': return L && !late ? 1.5 : 0;
      case 'n15': return unknown * 0.8 - 2;
      case 'n20': return -2 * knownOwn;
      case 'golden': return late ? 0 : 2.2 * unknown;
      case 'clear': { const w = this.worst(); const plus = Math.max(0, ...this.me.slots.map((s) => 5 * s.plus)); return Math.max(w ? this.slotVal(w) : 0, plus); }
      case 'swap': {
        const w = this.worst(); if (!w || !L) return 0;
        const best = this.bestTheirs();
        return Math.max(0, this.slotVal(w) - (best ? this.est(best) : this.ev));
      }
      case 'curse': {
        const w = this.worst();
        const mine = w && this.known[w.id] ? this.est(w.id) - this.ev : 0;
        const low = this.lowOppSlot(3);
        return Math.max(mine, low ? (this.ev - this.est(low)) * 0.8 : 0, 0.5);
      }
      case 'plus': return L ? 4 : 0;
      case 'buzz': return L ? 4 : 0;
      case 'freeze': return this.highOppSlot(10) ? 3 : this.lowMineSlot(2) && L ? 1.5 : 0.5;
      case 'tornado': {
        const n = this.me.slots.filter((s) => s.has).length;
        const self = this.sumOf(this.pid) - n * this.ev;
        const opp = L ? (L.slots.filter((s) => s.has).length * this.ev - this.sumOf(L.id)) * 0.8 : 0;
        return Math.max(self, opp, 0);
      }
      case 'extra': return late ? 1 : 2;
      case 'copy': return 1.5;
      case 'guard': return this.me.slots.some((s) => s.plus > 0) ? 5 : 0;
      case 'choose': return depth ? 0 : Math.max(...this.chooseOptions().map((o) => o.u));
      default: return 0;
    }
  }
  bestTheirs() {
    // lowest card we know about on an opponent (the banana caller first)
    let best = null;
    for (const p of this.opps()) for (const s of this.free(p)) {
      if (!this.known[s.id] && p.id !== this.caller) continue;
      if (!best || this.est(s.id) < this.est(best) || (p.id === this.caller && this.est(s.id) <= this.est(best))) best = s.id;
    }
    return best;
  }
  lowOppSlot(max) { for (const p of this.opps()) for (const s of this.free(p)) if (this.known[s.id] && this.est(s.id) <= max) return s.id; return null; }
  highOppSlot(min) { for (const p of this.opps()) for (const s of this.free(p)) if (this.known[s.id] && this.est(s.id) >= min) return s.id; return null; }
  lowMineSlot(max) { const s = this.free().find((x) => this.known[x.id] && this.est(x.id) <= max); return s ? s.id : null; }
  knownCmdSlot() {
    let best = null, bu = 0.5;
    for (const s of this.free()) {
      const n = this.known[s.id];
      if (!n || !isCmd(n) || NO_ACTIVATE.has(n)) continue;
      const u = this.effectValue(n, 1);
      if (u > bu) { bu = u; best = s.id; }
    }
    return best ? { slotId: best, u: bu } : null;
  }
  chooseOptions() {
    const late = !!this.caller || this.v.lastLap;
    const L = this.leader();
    const act = this.knownCmdSlot();
    const unknownOpp = this.opps().some((p) => p.slots.some((s) => s.has && !this.known[s.id]));
    const shuffleT = this.shuffleTarget();
    return [
      { o: 'activate', u: act ? act.u : -1 },
      { o: 'skip', u: L && L.id !== this.caller ? (late ? 2.5 : 1.5 + 0.3 * this.lap) : 0 },
      { o: 'shuffle', u: shuffleT ? 2 + (this.tookBig[shuffleT] ? 1.5 : 0) : 0 },
      { o: 'observe', u: late ? 0.2 : (unknownOpp || this.unknownMine().length ? 2.6 - 0.25 * this.lap : 0.3) },
      { o: 'peek', u: 0.4 },
    ];
  }
  // Who to shuffle: an opponent who knows their own cards (or just took a big one).
  shuffleTarget() {
    let best = null, bs = 1;
    for (const p of this.opps()) {
      if (p.id === this.caller) continue;
      const s = (this.selfKnows[p.id] || 0) + (this.tookBig[p.id] ? 3 : 0);
      if (s > bs) { bs = s; best = p.id; }
    }
    return best;
  }

  // ---------------------------------------------------------------- decisions
  decide(state) {
    this.observe(state);
    const v = this.setupView(state);
    const p = v.pending;
    if (!p) return null;
    switch (p.kind) {
      case 'turn': return this.turn();
      case 'hold': return this.hold(p);
      case 'extra': return this.extra(p);
      case 'target': return this.target(p);
      case 'guard': return this.guard(p);
      case 'delegate': { const w = this.delegateTo(p); return p.stage === 'ask' ? { t: 'delegate', who: w } : w === this.pid ? { t: 'delegate', who: this.pid } : { t: 'pass' }; }
      case 'snapWindow': { const s = this.snapSlot(); return s ? { t: 'snap', slotId: s } : { t: 'pass' }; }
      case 'roundOver': return { t: 'next' };
      case 'ready': return { t: 'ready' };
      default: return { t: 'timeout' };
    }
  }

  // A sure snap: a card I know matches the floor. Now and then a risky guess.
  snapSlot() {
    const top = this.v.discardTop;
    if (!top) return null;
    const sure = this.free().find((s) => this.known[s.id] === top);
    if (sure) return sure.id;
    // a risky guess, at most once a round (it's what a real player does sometimes)
    const unk = this.free().filter((s) => !this.known[s.id]);
    if (!this.gambled && unk.length && val(top) >= 8 && this.v.pending && this.v.pending.kind === 'turn') {
      this.gambled = true;
      if (this.rnd() < this.cfg.gamble) return this.pick(unk).id;
    }
    return null;
  }

  wantBanana() {
    const v = this.v, me = this.me;
    if (v.banana || v.lastLap || me.turnsPlayed < 3) return false;
    const n = this.nCards();
    const unk = this.unknownMine().length;
    let mine = this.sumOf(this.pid);
    let them = Math.min(...this.opps().map((p) => this.sumOf(p.id)));
    if (v.mode === 'team') {
      const mate = v.players.find((x) => this.isMate(x.id));
      mine += mate ? this.sumOf(mate.id) : 0;
      const opp = this.opps();
      them = opp.reduce((t, x) => t + this.sumOf(x.id), 0);
      mine /= 2; them /= 2;
    }
    const limit = this.cfg.call * n / 4 + 1.5 * Math.max(0, this.lap - 3);
    if (unk > (this.cfg.unk ?? (this.level === 'easy' ? 2 : 1)) && this.lap < 6) return false;
    return mine <= limit && mine <= them - (this.cfg.margin ?? 2);
  }

  turn() {
    const me = this.me;
    if (this.wantBanana()) return { t: 'banana' };
    // A Guard in hand can wipe a +5 or a freeze off my cards.
    const g = this.free().find((x) => this.known[x.id] === 'guard');
    const t = me.slots.find((x) => x.plus > 0) || me.slots.find((x) => x.frozen && x.has && this.known[x.id] && val(this.known[x.id]) >= 10);
    if (g && t && t.id !== g.id) return { t: 'guardRemove', guardSlot: g.id, targetSlot: t.id, what: t.plus > 0 ? 'plus' : 'freeze' };
    const top = this.v.discardTop;
    if (top) {
      const s = this.snapSlot();
      if (s) return { t: 'snap', slotId: s };
      if (!isCmd(top)) {
        const w = this.worst();
        if (w && val(top) <= this.slotVal(w) - (this.cfg.takeGap ?? 3) && val(top) <= (this.cfg.takeMax ?? 6)) return { t: 'take' };
      }
    }
    return { t: 'draw' };
  }

  // Keep the card (replacing my worst) or throw it for its effect?
  keepOrThrow(name, fromFloor) {
    const w = this.worst();
    if (fromFloor) return { keep: w };
    if (!w) return { throw: true };
    if (name === 'minus' || val(name) <= 1) return { keep: w };
    let worth = val(name);
    if (name === 'guard') worth -= 4; // a Guard in hand protects me later
    const gain = this.slotVal(w) - worth;
    // Throwing costs nothing unless the effect hurts me (a 20 scrambles cards I know).
    const effect = this.effectValue(name) * (this.cfg.fx ?? 1.5);
    return gain > effect ? { keep: w } : { throw: true };
  }
  hold(p) {
    const d = this.keepOrThrow(p.name, p.from === 'discard');
    if (d.keep) { this.known[d.keep.id] = p.name; this.drawn = p.name; return { t: 'keep', slotId: d.keep.id }; }
    this.drawn = null;
    return { t: 'throw' };
  }
  extra(p) {
    const i = 0;
    const d = this.keepOrThrow(p.cards[i].name, false);
    if (d.keep) { this.known[d.keep.id] = p.cards[i].name; this.drawn = p.cards[i].name; return { t: 'keep', i, slotId: d.keep.id }; }
    return { t: 'throw', i };
  }

  guard(p) {
    const s = this.free().find((x) => this.known[x.id] === 'guard');
    if (!s || this.rnd() > this.cfg.guard) return { t: 'noGuard' };
    const harm = {
      swap: 4, curse: 3, buzz: 5, plus: 5, tornado: this.sumOf(this.pid) < this.me.slots.length * this.ev ? 6 : 0,
      freeze: 1, choose: p.option === 'skip' ? 2 : p.option === 'shuffle' ? Math.min(4, this.me.slots.filter((x) => this.known[x.id]).length) : 1,
    }[p.card] ?? 0;
    return harm >= 3 ? { t: 'guard', slotId: s.id } : { t: 'noGuard' };
  }

  // Team: the partner who knows more about the cards that matter does it.
  delegateTo(p) {
    const mate = this.v.players.find((x) => this.isMate(x.id));
    if (!mate) return this.pid;
    const card = p.card;
    const knowMine = this.me.slots.filter((s) => s.has && this.known[s.id]).length;
    const knowMate = mate.slots.filter((s) => s.has && this.known[s.id]).length; // what I know about mate's cards ≈ what mate saw
    if (['golden', 'n7', 'n8', 'n5', 'n6'].includes(card)) return knowMine >= this.me.slots.filter((s) => s.has).length - 1 ? mate.id : this.pid;
    if (['swap', 'curse', 'clear', 'tornado'].includes(card)) {
      const mineU = this.effectValue(card);
      return mineU >= 2 || knowMine >= knowMate ? this.pid : mate.id;
    }
    return this.pid;
  }

  target(p) {
    const spec = p.spec;
    const unknownIn = (ids) => ids.filter((id) => !this.known[id]);
    const byEst = (ids, hi = true) => ids.slice().sort((a, b) => (hi ? this.est(b) - this.est(a) : this.est(a) - this.est(b)));
    const mineIds = (ids) => ids.filter((id) => { const o = this.owner(id); return o && o.id === this.pid; });
    const oppIds = (ids) => ids.filter((id) => { const o = this.owner(id); return o && this.isOpp(o.id); });
    const L = this.leader();
    const ofLeader = (ids) => (L ? ids.filter((id) => this.owner(id) && this.owner(id).id === L.id) : []);
    switch (spec.type) {
      case 'ownSlot': {
        if (p.step === 'activate') { const k = this.knownCmdSlot(); return { slotId: k && spec.options.includes(k.slotId) ? k.slotId : this.pick(spec.options) }; }
        const u = unknownIn(spec.options);
        if (p.step === 'revealOwn') return { slotId: u.length ? this.pick(u) : byEst(spec.options)[0] };
        return { slotId: u.length ? this.pick(u) : this.pick(spec.options) };
      }
      case 'slot': {
        const opts = spec.options, mine = mineIds(opts), opp = oppIds(opts);
        if (p.step === 'peekOther') {
          const pool = unknownIn(ofLeader(opts)).length ? unknownIn(ofLeader(opts)) : unknownIn(opp).length ? unknownIn(opp) : opts;
          return { slotId: this.pick(pool) };
        }
        if (p.step === 'curse') {
          const hi = mine.filter((id) => this.known[id] && this.est(id) >= 12);
          if (hi.length) return { slotId: byEst(hi)[0] };
          const lo = opp.filter((id) => this.known[id] && this.est(id) <= 3);
          if (lo.length) return { slotId: byEst(lo, false)[0] };
          const lead = ofLeader(opts);
          return { slotId: this.pick(lead.length ? lead : opp.length ? opp : opts) };
        }
        if (p.step === 'plus') {
          // on a card they will keep: their known low card, else any of the leader's
          const lo = ofLeader(opts).filter((id) => this.known[id] && this.est(id) <= 4);
          const lead = ofLeader(opts);
          return { slotId: lo.length ? lo[0] : this.pick(lead.length ? lead : opp.length ? opp : opts) };
        }
        if (p.step === 'freeze') {
          // lock an opponent's heavy card in, or protect my own low card — never freeze my own heavy card
          const hi = opp.filter((id) => this.known[id] && this.est(id) >= 10);
          if (hi.length) return { slotId: byEst(hi)[0] };
          const myLow = mine.filter((id) => this.known[id] && this.est(id) <= 2);
          if (myLow.length) return { slotId: myLow[0] };
          const safe = opp.length ? opp : opts.filter((id) => !mine.includes(id) || this.est(id) <= 4);
          return { slotId: this.pick(safe.length ? safe : opts) };
        }
        return { slotId: this.pick(opp.length ? opp : opts) };
      }
      case 'player': {
        const opts = spec.options;
        const opps = opts.filter((id) => this.isOpp(id));
        if (p.step === 'tornado') {
          const n = this.me.slots.filter((s) => s.has).length;
          if (opts.includes(this.pid) && this.sumOf(this.pid) - n * this.ev >= 6) return { target: this.pid };
        }
        if (p.step === 'choose_shuffle') {
          const s = this.shuffleTarget();
          if (s && opts.includes(s)) return { target: s };
        }
        if (opps.length) {
          if (this.caller && opps.includes(this.caller) && p.step !== 'choose_skip') return { target: this.caller };
          return { target: L && opps.includes(L.id) ? L.id : this.pick(opps) };
        }
        const notMe = opts.filter((id) => id !== this.pid && !this.isMate(id));
        return { target: notMe.length ? this.pick(notMe) : this.pick(opts) };
      }
      case 'clear': {
        let best = spec.options[0], bu = -Infinity;
        for (const o of spec.options) {
          const s = this.me.slots.find((x) => x.id === o.slotId);
          const u = o.what === 'plus' ? 5 * (s ? s.plus : 1) : o.what === 'freeze' ? (this.known[o.slotId] ? this.est(o.slotId) - 6 : 0) : this.est(o.slotId);
          if (u > bu) { bu = u; best = o; }
        }
        return { slotId: best.slotId, what: best.what };
      }
      case 'swap': {
        const mine = byEst(spec.mine)[0];
        const opp = oppIds(spec.theirs);
        let theirs = null;
        const knownLow = byEst(opp.filter((id) => this.known[id]), false);
        if (knownLow.length && this.est(knownLow[0]) < this.est(mine) - 1) theirs = knownLow[0];
        if (!theirs && this.caller) { const c = opp.filter((id) => this.owner(id).id === this.caller); if (c.length) theirs = this.pick(c); }
        if (!theirs) { const u = unknownIn(ofLeader(spec.theirs)); theirs = u.length ? this.pick(u) : this.pick(opp.length ? opp : spec.theirs); }
        const a = this.known[mine], b = this.known[theirs];
        delete this.known[mine]; delete this.known[theirs];
        if (b) this.known[mine] = b;
        if (a) this.known[theirs] = a;
        return { mine, theirs };
      }
      case 'option': {
        const opts = this.chooseOptions().filter((o) => spec.options.includes(o.o));
        const best = opts.reduce((a, b) => (b.u > a.u ? b : a));
        return { option: best.o };
      }
      case 'observe': {
        const picks = {};
        for (const [pid, opts] of Object.entries(spec.groups)) {
          const u = unknownIn(opts);
          picks[pid] = this.pick(u.length ? u : opts);
        }
        return { picks };
      }
      case 'multiSlot': {
        const first = spec.options[0];
        const o = this.owner(first);
        const mineSide = o && (o.id === this.pid || this.isMate(o.id));
        const sorted = byEst(spec.options, mineSide); // replace my worst / their best
        return { slotIds: sorted.slice(0, spec.n) };
      }
      default: return { t: 'timeout' };
    }
  }
}

// Bot names — picked at random each game so the table always feels different.
export const BOT_NAMES = ['الولا بوداااا', 'البت ليال', 'الماجيكو أبوتريكة', 'الزئبقي بركات', 'القناص متعب', 'الصخرة جمعة', 'الحاوي سليمان', 'الدليفري معلول', 'الأخطبوط شناوي', 'بيبو'];
export function pickBotNames(n, avoid = []) {
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = shuffle(BOT_NAMES.filter((x) => !avoid.includes(x)));
  const rest = shuffle(BOT_NAMES.filter((x) => avoid.includes(x)));
  return fresh.concat(rest).slice(0, n);
}
