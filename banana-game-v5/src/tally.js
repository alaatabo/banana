// What one player did in one match. Both the game (missions, story goals) and
// the simulation that measures how common each move is use this, so they count
// the same way.
import { CARD_INFO } from './cards.js?v=71';

export const newMx = () => ({
  roundsWon: 0, bananaWin: 0, bananaCalls: 0, cmds: 0, snapOk: 0, snapBad: 0, peekOther: 0, peekOwn: 0, n1520: 0,
  swaps: 0, guardOk: 0, copies: 0, low5: 0, zero: 0, emptied: 0, blindWin: 0, tornados: 0,
  keepDeck: 0, keepFloor: 0, throwDrawn: 0, fewCards: 0, cardsLeft: [],
  rounds: 0, lost: 0, used: {}, emptiedWin: 0, out: false, banana: false, kind: '', done: false,
});

// Count one event for player `me`. `team` is true in a 2-v-2 match.
export function tally(m, e, me, team) {
  switch (e.type) {
    case 'roundStart': m.kind = e.kind || ''; m.banana = false; m.out = false; break;
    case 'effect': if (e.pid === me) { if (CARD_INFO[e.card] && CARD_INFO[e.card].tier === 'cmd') m.cmds++; if (e.card === 'n15' || e.card === 'n20') m.n1520++; if (e.card === 'tornado') m.tornados++; m.used[e.card] = (m.used[e.card] || 0) + 1; } break;
    case 'peeked': if (e.pid === me) { if (e.owner !== me) m.peekOther++; else m.peekOwn++; } break;
    case 'snap': if (e.pid === me) { if (e.ok) m.snapOk++; else m.snapBad++; } break;
    case 'swapped': if (e.pa === me) m.swaps++; break;
    case 'guarded': if (e.pid === me && e.ok && !e.self) m.guardOk++; break;
    case 'copied': if (e.pid === me) m.copies++; break;
    case 'banana': if (e.pid === me) { m.banana = true; m.bananaCalls++; } break;
    case 'finished': if (e.pid === me) { m.emptied++; m.out = true; } break;
    case 'discarded': if (e.pid === me) { if (e.replaced && e.from === 'discard') m.keepFloor++; else if (e.replaced) m.keepDeck++; else if (e.from === 'deck') m.throwDrawn++; } break;
    case 'filled': if (e.pid === me && e.from === 'discard') m.keepFloor++; break;
    case 'roundEnd': {
      const i = (e.detail || []).findIndex((d) => d.pid === me);
      if (i < 0) break;
      const win = !!(e.wins || [])[team ? i % 2 : i], sum = e.detail[i].sum;
      const left = (e.detail[i].slots || []).filter((x) => x.card).length;
      m.rounds++; if (!win) m.lost++;
      m.cardsLeft.push(left);
      if (left < 5) m.fewCards++;
      if (win && (m.out || left === 0)) m.emptiedWin++;
      m.out = false;
      if (win) { m.roundsWon++; if (m.banana) m.bananaWin++; if (String(m.kind).includes('blind')) m.blindWin++; }
      if (sum <= 5) m.low5++;
      if (sum <= 0) m.zero++;
      m.banana = false;
      break;
    }
  }
}
