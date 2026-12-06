// drag-reorder.js — Drag to reorder
// Extracted from the main script. Shared state and helpers come from ./main.js.


// ── DRAG-TO-REORDER ──────────────────────────────
// Shared drag logic for both lobby list and manage list
export function makeDraggable(listEl, onReorder) {
  let dragSrc = null;
  let touchDragSrc = null;
  let ghostEl = null;

  function createGhost(item, x, y) {
    const rect = item.getBoundingClientRect();
    ghostEl = item.cloneNode(true);
    ghostEl.classList.add('drag-ghost');
    ghostEl.style.width = rect.width + 'px';
    ghostEl.style.left = (x - rect.width / 2) + 'px';
    ghostEl.style.top = (y - rect.height / 2) + 'px';
    document.body.appendChild(ghostEl);
  }

  function moveGhost(x, y) {
    if (!ghostEl) return;
    const rect = ghostEl.getBoundingClientRect();
    ghostEl.style.left = (x - rect.width / 2) + 'px';
    ghostEl.style.top = (y - rect.height / 2) + 'px';
  }

  function removeGhost() {
    if (ghostEl) { ghostEl.remove(); ghostEl = null; }
  }

  listEl.querySelectorAll('[data-drag-id]').forEach(item => {
    const handle = item.querySelector('.drag-handle, .manage-drag-handle') || item;

    // ── HTML5 drag (desktop/mouse) ──
    handle.addEventListener('mousedown', () => { item.setAttribute('draggable', 'true'); });
    document.addEventListener('mouseup', () => {
      listEl.querySelectorAll('[data-drag-id]').forEach(i => i.setAttribute('draggable', 'false'));
    }, { once: false });

    item.addEventListener('dragstart', e => {
      dragSrc = item;
      item.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
      listEl.querySelectorAll('[data-drag-id]').forEach(i => i.classList.remove('drag-over'));
      dragSrc = null;
    });
    item.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dragSrc && dragSrc !== item) {
        listEl.querySelectorAll('[data-drag-id]').forEach(i => i.classList.remove('drag-over'));
        item.classList.add('drag-over');
      }
    });
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', e => {
      e.preventDefault();
      item.classList.remove('drag-over');
      if (dragSrc && dragSrc !== item) {
        const srcId  = dragSrc.dataset.dragId;
        const destId = item.dataset.dragId;
        dragSrc = null;
        onReorder(srcId, destId);
      }
    });

    // ── Touch drag (immediate, with ghost) ──
    handle.addEventListener('touchstart', e => {
      if (touchDragSrc) return; // already dragging another tile
      touchDragSrc = item;
      item.classList.add('dragging');
      const t = e.touches[0];
      createGhost(item, t.clientX, t.clientY);
    }, { passive: true });

    handle.addEventListener('touchmove', e => {
      if (!touchDragSrc) return;
      e.preventDefault();
      const touch = e.touches[0];
      moveGhost(touch.clientX, touch.clientY);
      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      const target = el && el.closest('[data-drag-id]');
      listEl.querySelectorAll('[data-drag-id]').forEach(i => i.classList.remove('drag-over'));
      if (target && target !== touchDragSrc && listEl.contains(target)) {
        target.classList.add('drag-over');
      }
    }, { passive: false });

    handle.addEventListener('touchend', e => {
      removeGhost();
      if (!touchDragSrc) return;
      const touch = e.changedTouches[0];
      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      const target = el && el.closest('[data-drag-id]');
      listEl.querySelectorAll('[data-drag-id]').forEach(i => {
        i.classList.remove('drag-over');
        i.classList.remove('dragging');
      });
      if (target && target !== touchDragSrc && listEl.contains(target)) {
        const srcId  = touchDragSrc.dataset.dragId;
        const destId = target.dataset.dragId;
        touchDragSrc = null;
        onReorder(srcId, destId);
      } else {
        touchDragSrc = null;
      }
    }, { passive: true });

    handle.addEventListener('touchcancel', () => {
      removeGhost();
      touchDragSrc = null;
      listEl.querySelectorAll('[data-drag-id]').forEach(i => {
        i.classList.remove('drag-over');
        i.classList.remove('dragging');
      });
    });
  });
}
