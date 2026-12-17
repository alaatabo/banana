// Winter: from 15 December to the end of January the game wears its snowy look,
// then goes back to normal by itself. ?winter / ?nowinter force it for testing.
export function isWinter(d = new Date()) {
  const q = typeof location !== 'undefined' ? location.search : '';
  if (/nowinter/.test(q)) return false;
  if (/winter/.test(q)) return true;
  const m = d.getMonth() + 1, day = d.getDate();
  return (m === 12 && day >= 15) || m === 1;
}
export const WINTER = isWinter();
// a few soft snowflakes drifting down (pure CSS, no pictures)
export const snowHTML = (n = 26) => `<div class="snow" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i style="left:${(i * 37 + 11) % 100}%;--s:${(0.5 + ((i * 7) % 10) / 10).toFixed(2)};--d:${(7 + ((i * 13) % 9)).toFixed(1)}s;animation-delay:-${((i * 1.7) % 12).toFixed(1)}s"></i>`).join('')}</div>`;
