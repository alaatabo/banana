// Plays the dance videos. Each video holds the picture in its top half and a
// black-and-white mask in its bottom half; a small WebGL shader turns the mask
// into transparency, so the dancer stands on whatever is behind it. Works on
// iPhone and Android alike, and is far lighter than an animated picture.
import { soundOn } from './sfx.js?v=73';
const vids = new Map(); // src -> <video>, kept so a redraw doesn't reload it
const SPEED = 1.25;
const sounds = new Map(); // dance src -> { audio, at } for dances that come with their own music

function video(src, rate = SPEED) {
  let v = vids.get(src);
  if (v) return v;
  v = document.createElement('video');
  Object.assign(v, { src, muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' });
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  v.playbackRate = rate;
  v.addEventListener('loadedmetadata', () => { v.playbackRate = rate; });
  vids.set(src, v);
  return v;
}
export function preloadDance(src) { if (src) video(src).load(); }

const VS = 'attribute vec2 p;varying vec2 t;void main(){t=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
const FS = 'precision mediump float;uniform sampler2D s;varying vec2 t;void main(){vec3 c=texture2D(s,vec2(t.x,t.y*.5)).rgb;float a=texture2D(s,vec2(t.x,.5+t.y*.5)).r;gl_FragColor=vec4(c*a,a);}';

function setupGL(cv) {
  const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true });
  if (!gl) return null;
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr); gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.clearColor(0, 0, 0, 0);
  return gl;
}

// 2D fallback for phones without WebGL
function draw2d(cv, v, w, h) {
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.clearRect(0, 0, w, h);
  c.drawImage(v, 0, 0, w, h, 0, 0, w, h);
  const top = c.getImageData(0, 0, w, h);
  c.drawImage(v, 0, h, w, h, 0, 0, w, h);
  const m = c.getImageData(0, 0, w, h).data, d = top.data;
  for (let i = 0; i < d.length; i += 4) d[i + 3] = m[i];
  c.putImageData(top, 0, 0);
}

function bind(cv) {
  cv.dataset.bound = '1';
  const v = video(cv.dataset.dance, +cv.dataset.rate || SPEED);
  const box = cv.parentElement;
  // A dance with music: start it from the top with its sound (at most once every
  // 15 seconds, so moving around the profile doesn't replay it over and over).
  let audio = null;
  if (cv.dataset.sound && soundOn()) {
    const k = cv.dataset.dance, prev = sounds.get(k);
    if (!prev || Date.now() - prev.at > 15000) {
      if (prev) prev.audio.pause();
      audio = new Audio(cv.dataset.sound);
      sounds.set(k, { audio, at: Date.now() });
      try { v.currentTime = 0; } catch {}
      audio.play().catch(() => {});
    }
  }
  let gl = null, tried = false, raf = 0;
  const tick = () => {
    if (!cv.isConnected) { cancelAnimationFrame(raf); if (audio) audio.pause(); return; }
    raf = requestAnimationFrame(tick);
    if (v.readyState < 2 || !v.videoWidth) return;
    const w = v.videoWidth, h = v.videoHeight / 2;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (!tried) { tried = true; gl = setupGL(cv); }
    if (gl) {
      gl.viewport(0, 0, w, h);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else draw2d(cv, v, w, h);
    if (box && !box.classList.contains('playing')) box.classList.add('playing');
  };
  const p = v.play(); if (p && p.catch) p.catch(() => {});
  raf = requestAnimationFrame(tick);
}

// Call after each render: starts any dance canvas on the page.
export function wakeDances(root = document) {
  for (const cv of root.querySelectorAll('canvas[data-dance]:not([data-bound])')) bind(cv);
}
// Browsers block playback until the first touch: retry then.
addEventListener('pointerdown', () => { for (const v of vids.values()) if (v.paused) v.play().catch(() => {}); }, { capture: true });
