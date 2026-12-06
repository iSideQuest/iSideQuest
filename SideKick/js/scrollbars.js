// scrollbars.js — Custom side scrollbars
// Extracted from the main script. Shared state and helpers come from ./main.js.
import { renderWaitingLobbyView } from './lobby-table.js';
import { _inviteStatus, stopHostInviteListener } from './friends.js';
import { rescaleCurrentScreen, set_unsubscribers, unsubscribers } from './main.js';

// ── CUSTOM SIDE SCROLLBARS ──────────────────────
let _scrollInited = false;
function initCustomScrollbars() {
  const list = document.getElementById('lobby-player-list');
  const trackL = document.getElementById('scroll-track-left');
  const trackR = document.getElementById('scroll-track-right');
  const thumbL = document.getElementById('scroll-thumb-left');
  const thumbR = document.getElementById('scroll-thumb-right');
  if (!list || !trackL || !trackR) return;

  function updateVisibility() {
    const needsScroll = list.scrollHeight > list.clientHeight + 2;
    trackL.style.display = needsScroll ? '' : 'none';
    trackR.style.display = needsScroll ? '' : 'none';
    if (!needsScroll) return;
    const trackH = list.clientHeight;
    const ratio = list.clientHeight / list.scrollHeight;
    const thumbH = Math.max(30, trackH * ratio);
    [thumbL, thumbR].forEach(t => { t.style.height = thumbH + 'px'; });
    positionThumbs();
  }

  function positionThumbs() {
    const trackH = list.clientHeight;
    const scrollH = list.scrollHeight - list.clientHeight;
    if (scrollH <= 0) return;
    const ratio = list.scrollTop / scrollH;
    const trackAvail = trackH - thumbL.offsetHeight;
    const top = ratio * trackAvail;
    thumbL.style.top = top + 'px';
    thumbR.style.top = top + 'px';
  }

  list.addEventListener('scroll', positionThumbs);
  window.addEventListener('resize', updateVisibility);

  // Drag thumb to scroll
  [thumbL, thumbR].forEach(thumb => {
    let startY = 0, startScroll = 0;
    thumb.addEventListener('touchstart', e => {
      e.preventDefault();
      startY = e.touches[0].clientY;
      startScroll = list.scrollTop;
      document.addEventListener('touchmove', onMove, { passive: false });
      document.addEventListener('touchend', onEnd);
      function onMove(ev) {
        ev.preventDefault();
        const dy = ev.touches[0].clientY - startY;
        const trackH = list.clientHeight;
        const scrollH = list.scrollHeight - list.clientHeight;
        const trackAvail = trackH - thumb.offsetHeight;
        if (trackAvail <= 0) return;
        const scrollDelta = (dy / trackAvail) * scrollH;
        list.scrollTop = startScroll + scrollDelta;
      }
      function onEnd() {
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onEnd);
      }
    });
    // Mouse drag for desktop
    thumb.addEventListener('mousedown', e => {
      e.preventDefault();
      startY = e.clientY;
      startScroll = list.scrollTop;
      document.addEventListener('mousemove', onMMove);
      document.addEventListener('mouseup', onMEnd);
      function onMMove(ev) {
        const dy = ev.clientY - startY;
        const trackH = list.clientHeight;
        const scrollH = list.scrollHeight - list.clientHeight;
        const trackAvail = trackH - thumb.offsetHeight;
        if (trackAvail <= 0) return;
        const scrollDelta = (dy / trackAvail) * scrollH;
        list.scrollTop = startScroll + scrollDelta;
      }
      function onMEnd() {
        document.removeEventListener('mousemove', onMMove);
        document.removeEventListener('mouseup', onMEnd);
      }
    });
  });

  // Click track to page scroll
  [trackL, trackR].forEach(track => {
    track.addEventListener('click', e => {
      if (e.target === track) {
        const rect = track.getBoundingClientRect();
        const clickY = e.clientY - rect.top;
        const thumbRect = thumbR.getBoundingClientRect();
        const thumbMid = thumbRect.top + thumbRect.height / 2 - rect.top;
        const dir = clickY > thumbMid ? 1 : -1;
        list.scrollTop += dir * list.clientHeight * 0.8;
      }
    });
  });

  updateVisibility();
  if (!_scrollInited) {
    _scrollInited = true;
  }
}

export function renderWaitingLobbyList(players) {
  renderWaitingLobbyView(players || []);
  requestAnimationFrame(rescaleCurrentScreen);
}

export function cleanupListeners() {
  unsubscribers.forEach(fn => fn());
  set_unsubscribers([]);
  stopHostInviteListener();
  _inviteStatus.clear();
}
