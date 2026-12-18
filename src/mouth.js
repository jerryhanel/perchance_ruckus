// Ruckus's mouth: a thin white line under the eyes that follows the reply audio.
// Flat when quiet, wobbles with the sound while speaking, fades out toward both ends.

import { state } from './state.js';

let canvas = null, g = null, ctx = null, analyser = null, level = null, source = null;

function sizeCanvas() {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.clientWidth * dpr;
  canvas.height = canvas.clientHeight * dpr;
}

function draw() {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.width, h = canvas.height;
  const x0 = w * 0.35, span = w * 0.3, cy = h / 2;   // the line fills the middle 30%
  g.clearRect(0, 0, w, h);
  // Normal mode only: hidden in bored, sleepy and sleep, and during the wake-up video.
  if (state.currentInactivityMode || state.isWakingUp) {
    requestAnimationFrame(draw);
    return;
  }
  const grad = g.createLinearGradient(x0, 0, x0 + span, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.3, '#fff');
  grad.addColorStop(0.7, '#fff');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.lineWidth = 3 * dpr;
  g.lineJoin = 'round';
  g.strokeStyle = grad;
  g.beginPath();
  const N = analyser ? level.length : 2;
  if (analyser) analyser.getByteTimeDomainData(level);
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), taper = Math.sin(Math.PI * t);   // 0 at both ends, 1 in the middle
    const amp = analyser ? ((level[i] - 128) / 128) * (cy - 4) * 2.5 * taper : 0;
    const x = x0 + t * span, y = cy + amp;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  requestAnimationFrame(draw);
}

export function initMouth() {
  canvas = document.getElementById('mouthCanvas');
  if (!canvas) return;
  g = canvas.getContext('2d');
  sizeCanvas();
  addEventListener('resize', sizeCanvas);
  draw();
}

// Route an <audio> element through the analyser so the line follows it.
// Returns true if the mouth is hooked up. If it cannot be (no canvas, or the browser has not
// allowed sound yet), the audio is left alone so it still plays normally.
export async function attachMouth(audioEl) {
  if (!canvas) return false;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
    if (ctx.state !== 'running') return false;
    detachMouth();
    source = ctx.createMediaElementSource(audioEl);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.3;
    level = new Uint8Array(analyser.fftSize);
    source.connect(analyser);
    analyser.connect(ctx.destination);
    return true;
  } catch (e) {
    console.error('Mouth attach failed:', e);
    analyser = null;
    return false;
  }
}

// 0..1 loudness of the reply audio, or -1 when nothing is playing (the 3D body follows this).
export function getVoiceLevel() {
  if (!analyser || !level) return -1;
  analyser.getByteTimeDomainData(level);
  let sum = 0;
  for (let i = 0; i < level.length; i++) { const v = (level[i] - 128) / 128; sum += v * v; }
  return Math.min(1, Math.sqrt(sum / level.length) * 4);
}

// Back to a flat line.
export function detachMouth() {
  analyser = null;
  level = null;
  try { source && source.disconnect(); } catch {}
  source = null;
}
