// "ازاي تلعب": a real game against 3 robots where every card is laid in a set
// order and every robot move is written in advance, so the coach can explain
// each idea at the right moment. The player can only do the move the coach asks for.
import { Host } from './host.js?v=85';

// Cards in the order they come off the pile: 4 each (me, then robot 1, 2, 3),
// the floor card, then every draw of the game in turn order.
const RIG = [
  'n2', 'n3', 'n9', 'n4', // me: I see the 2 and the 3
  'n6', 'n8', 'n10', 'n7', // robot 1
  'n5', 'n9', 'n8', 'n6', // robot 2
  'n10', 'n7', 'n3', 'n8', // robot 3 (his 3 is about to land on the floor)
  'n8', // floor
  // lap 1
  'n1', 'n4', 'n2', 'n0',
  // lap 2 (I snap: no draw)
  'n7', 'n9', 'n5',
  // lap 3
  'n25', 'n15', 'n20', 'buzz',
  // lap 4
  'n0', 'swap', 'freeze', 'plus',
  // last lap after banana
  'n2', 'n3', 'n4',
];

const NAMES = { b1: 'ميمو', b2: 'زيزي', b3: 'بوبو' };
const ARN = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

// What each robot does, step by step (other decisions, like Guard questions, are left to the robot).
const slotOf = (st, pid, k) => st.players.find((p) => p.id === pid).slots[k].id;
const SCRIPT = {
  b1: [
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: (st) => ({ t: 'keep', slotId: slotOf(st, 'b1', 1) }) },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'target', a: (st) => ({ t: 'target', mine: slotOf(st, 'b1', 0), theirs: slotOf(st, 'b3', 0) }) },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
  ],
  b2: [
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: (st) => ({ t: 'keep', slotId: slotOf(st, 'b2', 2) }) },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'target', a: (st) => ({ t: 'target', slotId: slotOf(st, 'b3', 1) }) },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'target', a: (st) => ({ t: 'target', slotId: slotOf(st, 'b3', 2) }) },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
  ],
  b3: [
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: (st) => ({ t: 'keep', slotId: slotOf(st, 'b3', 2) }) },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'target', a: { t: 'target', target: 'b1' } },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
    { kind: 'target', a: (st) => ({ t: 'target', slotId: slotOf(st, 'b1', 2) }) },
    { kind: 'turn', a: { t: 'draw' } }, { kind: 'hold', a: { t: 'throw' } },
  ],
};

// What a robot's card did, told before the next player moves.
const CARD_NOTE = {
  n7: 'رمى ٧. الـ٧ والـ٨ لما تسحبهم وترميهم: <b>بتبُص على كارت من كروتك</b> وتفتكره.',
  n9: 'رمى ٩. الـ٩ والـ١٠: <b>بتبُص على كارت عند لاعب تاني</b> من غير ما حد يعرف.',
  n5: 'رمى ٥. الـ٥ والـ٦: <b>بتكشف كارت من كروتك للكل</b>.',
  n15: 'رمى ١٥. الـ١٥: <b>بيكشف كل كروته للكل</b> — كلنا شفناها!',
  n20: 'رمى ٢٠. الـ٢٠: <b>كروته اتلخبطت أماكنها</b> — كده نسي فين كل كارت 😅',
  buzz: 'لعب <b>Buzz</b> 🐝: دبّس لاعب بالكارت اللي كان تحت الأمر على الأرض — بياخده زيادة.',
  swap: 'لعب <b>Swap</b> 🔄: بدّل كارت من كروته بكارت عند لاعب تاني.',
  freeze: 'لعب <b>Freeze</b> ❄️: جمّد خانة عند لاعب — محدش يقدر يلمسها ٣ أدوار.',
  plus: 'لعب <b>Plus</b> 🐘: حط <b>+٥</b> على خانة عند لاعب — مجموعه هيزيد ٥.',
};
const CMDS = new Set(['buzz', 'swap', 'freeze', 'plus']);

export class TutorialHost extends Host {
  constructor({ me, botDelay = 900 }) {
    const players = [me, ...['b1', 'b2', 'b3'].map((id, k) => ({ id, name: NAMES[id], bot: 'easy', av: 'bot' + k }))];
    super({ mode: 'solo', players, timed: false, rounds: ['normal'], mods: { rig: RIG, first: 0 }, botDelay, seed: 4242 });
    this.q = Object.fromEntries(Object.entries(SCRIPT).map(([k, v]) => [k, v.slice()]));
    this.myIds = this.state.players[0].slots.map((s) => s.id);
    this.step = 0; // which of my moves comes next
    this.notes = [];
    this.beat = null; // an explanation waiting for "تمام"
    this.tseq = this.state.seq;
    this.cmdSeen = false;
  }

  botMove(pid, pre = null) {
    const p = this.state.pending, q = this.q[pid];
    if (!pre && p && q && q.length && q[0].kind === p.kind) { const s = q.shift(); pre = typeof s.a === 'function' ? s.a(this.state) : s.a; }
    return super.botMove(pid, pre);
  }

  afterChange() {
    const evs = this.state.events.filter((e) => e.seq > this.tseq);
    this.tseq = this.state.seq;
    for (const e of evs) this.watch(e);
    super.afterChange();
  }

  watch(e) {
    const nm = (pid) => NAMES[pid] || '';
    if (e.type === 'effect' && e.pid !== 'me' && CARD_NOTE[e.card]) {
      let t = `${nm(e.pid)} ${CARD_NOTE[e.card]}`;
      if (CMDS.has(e.card) && !this.cmdSeen) { this.cmdSeen = true; t += '<br>الأوامر قيمتها <b>١٠</b> لو فضلت معاك — فارميها!'; }
      this.notes.push(t);
    }
    if (e.type === 'discarded' && e.pid === 'me' && e.replaced) this.notes.push(`الكارت اللي شلته طلع <b>${ARN(e.card.replace(/\D/g, ''))}</b>${e.card === 'n9' ? ' — رقم كبير. كويس إنك خلصت منه!' : '.'}${this.step >= 6 ? ' كده كروتك: ٢ و ١ و ٠ — <b>مجموعك ٣ بس</b> 😎' : ''}`);
    if (e.type === 'snap' && e.pid === 'me' && e.ok) this.notes.push('برافو! ⚡ التبصير بيخلّيك تخلص من كارت ببلاش.<br>بس خلي بالك: لو بصّرت غلط بتاخد الكارت اللي على الأرض زيادة.');
    if (e.type === 'turn' && this.notes.length) { this.pause(this.notes.join('<br><br>')); this.notes = []; }
    if (e.type === 'roundEnd') this.pause('الكل كشف كروته… مجموعك <b>٣</b> — أقل واحد في الترابيزة! 🏆<br>اللي بيكسب الجولة بياخد <b>صفر</b> نقط، والباقي ياخدوا مجموع كروتهم.', true);
  }

  pause(text, end = false) { this.paused = true; clearTimeout(this.timer); this.beat = { text, end }; }
  ok() { if (!this.beat) return; this.beat = null; this.paused = false; this.schedule(); this.pushAll(); }

  // The move the coach is asking for right now (null = nothing for me to do).
  coach() {
    if (this.beat) return { text: this.beat.text, ok: true };
    const p = this.state.pending;
    if (!p) return null;
    const mine = p.pid === 'me' || (p.pids && p.pids.includes('me') && !(p.answers && 'me' in p.answers));
    if (!mine) return null;
    const [s0, s1, s2, s3] = this.myIds;
    if (p.kind === 'ready') return { text: 'قدامك <b>٤ كروت</b> مقلوبة.<br>في الأول بتبُص على <b>أول كارتين</b> بس (اللي على اليمين): <b>٢</b> و <b>٣</b>.<br>احفظهم كويس — هيتقلبوا تاني! وبعدين دوس <b>«حفظتهم»</b>.', hl: '[data-a="ready"]', allow: (a) => a.t === 'ready' };
    if (p.kind === 'roundOver') return { text: 'دوس عشان تشوف النتيجة 👇', allow: () => true };
    switch (this.step) {
      case 0: return p.kind === 'turn' && { text: 'ده دورك! 🎉<br><b>اسحب كارت</b> من الكومة.', hl: '[data-pile="deck"]', allow: (a) => a.t === 'draw', next: 1 };
      case 1: return p.kind === 'hold' && { text: 'طلعلك <b>١</b> — رقم صغير! 👍<br>هدفك إن مجموع كروتك يبقى <b>أصغر حاجة</b>، فالأرقام الصغيرة <b>احتفظ بيها</b>.<br>دوس على <b>الكارت التالت</b> (المقلوب) عشان تحط الـ١ مكانه.', hl: `[data-slot="${s2}"]`, allow: (a) => a.t === 'keep' && a.slotId === s2, next: 2 };
      case 2: return p.kind === 'turn' && { text: 'بص على الأرض: <b>٣</b>… وعندك <b>٣</b> زيه بالظبط!<br>لما كارت الأرض يبقى زي كارت عندك <b>بصّر</b>: دوس <b>«بصّر»</b> وبعدين دوس على الـ٣ بتاعك.', hl: (sel) => (sel.mode === 'snap' ? `[data-slot="${s1}"]` : '[data-ui="snap-mode"]'), allow: (a) => a.t === 'snap' && a.slotId === s1, next: 3 };
      case 3: return p.kind === 'turn' && { text: 'دورك تاني. <b>اسحب</b> من الكومة.', hl: '[data-pile="deck"]', allow: (a) => a.t === 'draw', next: 4 };
      case 4: return p.kind === 'hold' && { text: 'ده <b>٢٥</b> — أكبر كارت في اللعبة! 😱<br>الأرقام الكبيرة <b>ارميها على الأرض</b>. دوس <b>«ارمي»</b>.', hl: '[data-a="throw"]', allow: (a) => a.t === 'throw', next: 5 };
      case 5: return p.kind === 'turn' && { text: 'الكارت اللي على الأرض ده <b>أمر</b> 🪄 — الأوامر <b>لونها أصفر وعليها علامة</b>.<br><b>مينفعش تاخد أمر من الأرض.</b> الأوامر بتشتغل بس لما تسحبها من الكومة وترميها.<br>اسحب من الكومة.', hl: '[data-pile="deck"]', allow: (a) => a.t === 'draw', next: 6 };
      case 6: return p.kind === 'hold' && { text: '<b>صفر!</b> أحسن رقم 🤩<br>حطه مكان <b>آخر كارت</b> (الرابع) اللي لسه مش عارفه.', hl: `[data-slot="${s3}"]`, allow: (a) => a.t === 'keep' && a.slotId === s3, next: 7 };
      case 7: return p.kind === 'turn' && { text: 'كروتك: ٢ و ١ و ٠ = <b>٣ بس</b> — أقل من الكل!<br>لما تحس إن مجموعك صغير خالص <b>اضغط مطوّل</b> على زرار <b>بانانا</b> 🍌<br>كل واحد هياخد <b>دور أخير</b>، وبعدين الكل يكشف كروته.', hl: '.banana-btn', allow: (a) => a.t === 'banana', next: 8 };
      default: return null;
    }
  }

  // Only the move the coach asked for goes through.
  tryAct(a) {
    const c = this.coach();
    if (!c || c.ok || !c.allow || !c.allow(a)) return { ok: false, error: 'tutorial' };
    const r = this.act('me', a);
    if (r.ok && c.next != null) this.step = c.next;
    return r;
  }
}
