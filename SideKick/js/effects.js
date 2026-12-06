// effects.js — Speech synthesis + fireworks/confetti
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { getCustomAudio } from './sound.js?v=346';

// ── SPEECH SYNTHESIS ────────────────────────────
export function speakText(text) {
  // If a custom awards voice MP3 is set, play it instead of TTS
  const customVoice = getCustomAudio('awardsVoice');
  if (customVoice) {
    customVoice.currentTime = 0;
    customVoice.play().catch(() => _speakTextTTS(text));
    return;
  }
  _speakTextTTS(text);
}

function _speakTextTTS(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.rate = 0.88;
  utt.pitch = 1.0;
  utt.volume = 1.0;
  // Pick a natural voice if available
  const voices = window.speechSynthesis.getVoices();
  const preferred = voices.find(v =>
    /samantha|google us|zira|david|karen/i.test(v.name)
  ) || voices.find(v => v.lang.startsWith('en')) || voices[0];
  if (preferred) utt.voice = preferred;
  window.speechSynthesis.speak(utt);
}

// ── FIREWORKS + CONFETTI CANVAS ──────────────────
let fireworksRAF = null;
let fireworksParticles = [];
let confettiParticles = [];

export function startFireworks(playerColor) {
  startFireworksForCanvas('awards-canvas', playerColor, true);
}

export function startFireworksForCanvas(canvasId, playerColor, intense) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  fireworksParticles = [];
  confettiParticles = [];
  stopFireworks();

  function hexToRgb(hex) {
    const r = parseInt(hex.slice(1,3),16);
    const g = parseInt(hex.slice(3,5),16);
    const b = parseInt(hex.slice(5,7),16);
    return { r, g, b };
  }

  const base = hexToRgb(playerColor || '#7c3aed');
  const palette = [
    playerColor, '#ffffff', '#FFD700', '#FF69B4',
    `rgb(${Math.min(base.r+80,255)},${Math.min(base.g+80,255)},${Math.min(base.b+80,255)})`
  ];
  const confettiColors = [
    playerColor, '#FFD700', '#FF69B4', '#00e5ff', '#76ff03', '#ff6e40', '#e040fb', '#ffffff'
  ];

  function spawnBurst(x, y) {
    const count = intense ? (35 + Math.floor(Math.random() * 20)) : (15 + Math.floor(Math.random() * 10));
    for (let i = 0; i < count; i++) {
      const angle  = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed  = intense ? (4 + Math.random() * 7) : (2 + Math.random() * 4);
      fireworksParticles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        size: intense ? (3 + Math.random() * 4) : (2 + Math.random() * 3),
        color: palette[Math.floor(Math.random() * palette.length)],
        gravity: 0.12 + Math.random() * 0.08,
        decay: 0.012 + Math.random() * 0.01
      });
    }
  }

  function spawnConfettiBurst(x, y) {
    const count = intense ? (45 + Math.floor(Math.random() * 25)) : (20 + Math.floor(Math.random() * 12));
    for (let i = 0; i < count; i++) {
      const angle  = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const speed  = intense ? (3 + Math.random() * 8) : (2 + Math.random() * 5);
      confettiParticles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        alpha: 1,
        w: 4 + Math.random() * 6,
        h: 8 + Math.random() * 12,
        color: confettiColors[Math.floor(Math.random() * confettiColors.length)],
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.3,
        gravity: 0.15 + Math.random() * 0.1,
        decay: 0.006 + Math.random() * 0.005,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.05 + Math.random() * 0.08
      });
    }
  }

  function launchRandom() {
    const x = canvas.width  * (0.15 + Math.random() * 0.7);
    const y = canvas.height * (0.1  + Math.random() * 0.45);
    spawnBurst(x, y);
    spawnConfettiBurst(x, y);
  }

  function rainConfetti() {
    const count = intense ? (10 + Math.floor(Math.random() * 6)) : (5 + Math.floor(Math.random() * 4));
    for (let i = 0; i < count; i++) {
      confettiParticles.push({
        x: Math.random() * canvas.width,
        y: -10 - Math.random() * 40,
        vx: (Math.random() - 0.5) * 1.5,
        vy: 2 + Math.random() * 3,
        alpha: 0.9 + Math.random() * 0.1,
        w: 4 + Math.random() * 5,
        h: 8 + Math.random() * 10,
        color: confettiColors[Math.floor(Math.random() * confettiColors.length)],
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.2,
        gravity: 0.02 + Math.random() * 0.02,
        decay: 0.003 + Math.random() * 0.003,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.03 + Math.random() * 0.06
      });
    }
  }

  // Initial volley
  const initBursts = intense ? 5 : 2;
  for (let i = 0; i < initBursts; i++) setTimeout(launchRandom, i * 250);
  rainConfetti();
  const confettiRainInterval = setInterval(rainConfetti, intense ? 300 : 600);
  const launchInterval = setInterval(launchRandom, intense ? 700 : 1400);

  const ctx = canvas.getContext('2d');
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    fireworksParticles = fireworksParticles.filter(p => p.alpha > 0.02);
    for (const p of fireworksParticles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.98;
      p.alpha -= p.decay;
      p.size  *= 0.993;
    }

    confettiParticles = confettiParticles.filter(p => p.alpha > 0.02);
    for (const p of confettiParticles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
      p.wobble += p.wobbleSpeed;
      p.x += p.vx + Math.sin(p.wobble) * 1.2;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.99;
      p.rotation += p.rotSpeed;
      p.alpha -= p.decay;
    }

    fireworksRAF = requestAnimationFrame(draw);
  }
  draw();

  setTimeout(() => clearInterval(launchInterval), intense ? 5000 : 3000);
  setTimeout(() => clearInterval(confettiRainInterval), intense ? 5000 : 3000);
}

export function stopFireworks() {
  if (fireworksRAF) { cancelAnimationFrame(fireworksRAF); fireworksRAF = null; }
  fireworksParticles = [];
  confettiParticles = [];
  ['awards-canvas', 'vp-canvas', 'vp-canvas-winner', 'vp-canvas-spectator'].forEach(id => {
    const c = document.getElementById(id);
    if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
  });
}
