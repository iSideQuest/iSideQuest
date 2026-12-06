// qr.js — QR code display + camera scanner
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { haptic } from './haptics.js';
import { joinStep, renderJoinStep, roomCode, set_joinStep, status } from './main.js';

// ── QR CODE ──────────────────────────────────
let qrVisible = false;

window.closeQROverlay = function() {
  document.getElementById('qr-overlay').style.display = 'none';
  qrVisible = false;
};

// ── QR SCANNER (Camera) ──
export let scannerStream = null;
export let scannerAnimFrame = null;

window.openQRScanner = async function() {
  const overlay = document.getElementById('scanner-overlay');
  const video = document.getElementById('scanner-video');
  const statusEl = document.getElementById('scanner-status');
  overlay.style.display = 'flex';
  statusEl.textContent = 'Requesting camera access...';
  try {
    scannerStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    video.srcObject = scannerStream;
    await video.play();
    statusEl.textContent = 'Point camera at QR code';
    startQRDetection(video, statusEl);
  } catch (e) {
    statusEl.textContent = 'Camera access denied. Type code instead.';
    setTimeout(() => closeQRScanner(), 2000);
  }
};

function startQRDetection(video, statusEl) {
  if ('BarcodeDetector' in window) {
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    const detect = async () => {
      if (!scannerStream) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length > 0) {
          handleScannedQR(codes[0].rawValue);
          return;
        }
      } catch (e) {}
      scannerAnimFrame = requestAnimationFrame(detect);
    };
    detect();
  } else if (typeof jsQR === 'function') {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const detect = () => {
      if (!scannerStream) return;
      if (video.readyState >= video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        try {
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code && code.data) {
            handleScannedQR(code.data);
            return;
          }
        } catch (e) {}
      }
      scannerAnimFrame = requestAnimationFrame(detect);
    };
    detect();
  } else {
    statusEl.textContent = 'QR scanning not supported. Type code instead.';
  }
}

function handleScannedQR(value) {
  haptic(10);
  let code = '';
  const joinMatch = value.match(/[?&]join=([A-Z]{4})/i);
  if (joinMatch) {
    code = joinMatch[1].toUpperCase();
  } else {
    const clean = value.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (clean.length === 4) code = clean;
  }
  if (code) {
    const joinInput = document.getElementById('join-code');
    if (joinInput) joinInput.value = code;
    updateJoinCollapseSummary();
    closeQRScanner();
    set_joinStep(2);
    renderJoinStep();
    // Name already entered on Step 1 → go straight into the Player Lobby
    if (document.getElementById('join-name').value.trim()) {
      try {
        const r = window.joinRoom();
        if (r && r.catch) r.catch(() => status('join-status', 'Could not join. Tap Join Room.', 'error'));
      } catch {
        status('join-status', 'Could not join. Tap Join Room.', 'error');
      }
    }
    else status('join-status', 'Code scanned: ' + code, '');
  } else {
    document.getElementById('scanner-status').textContent = 'Invalid QR code. Try again.';
    if (scannerStream) {
      scannerAnimFrame = requestAnimationFrame(() => startQRDetection(video, document.getElementById('scanner-status')));
    }
  }
}

window.closeQRScanner = function() {
  const video = document.getElementById('scanner-video');
  if (scannerAnimFrame) { cancelAnimationFrame(scannerAnimFrame); scannerAnimFrame = null; }
  if (scannerStream) {
    scannerStream.getTracks().forEach(t => t.stop());
    scannerStream = null;
  }
  if (video) video.srcObject = null;
  document.getElementById('scanner-overlay').style.display = 'none';
};

function generateQR() {
  const box = document.getElementById('qr-code-overlay');
  if (!box) return;
  box.innerHTML = '';
  const base = window.location.href.split('?')[0].split('#')[0];
  const joinUrl = base + '?join=' + roomCode;
  new QRCode(box, {
    text: joinUrl,
    width: 130,
    height: 130,
    colorDark: '#000000',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
}

// Generate QR into the always-visible lobby card
export function generateLobbyQR() {
  const box = document.getElementById('qr-code-lobby');
  if (!box) return;
  box.innerHTML = '';
  const base = window.location.href.split('?')[0].split('#')[0];
  const joinUrl = base + '?join=' + roomCode;
  new QRCode(box, {
    text: joinUrl,
    width: 67,
    height: 67,
    colorDark: '#000000',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
}




// Setters so other modules can update this module's state
export function set_scannerStream(v) { return (scannerStream = v); }
export function set_scannerAnimFrame(v) { return (scannerAnimFrame = v); }
