// game-notes.js — Game notes
// Extracted from the main script. Shared state and helpers come from ./main.js.


// ── SAVE GAME / RESUME ──────────────────────────


let gameNotesEditId = null; // savedAt of the entry loaded for editing, or null for a new note
function readNotesList() {
  try {
    const raw = localStorage.getItem('sk_notes_list');
    if (raw) {
      const a = JSON.parse(raw);
      if (Array.isArray(a)) return a;
    }
  } catch {}
  // One-time migration from the old single-note formats
  try {
    const legacy = localStorage.getItem('sk_notes');
    if (legacy) {
      let entry = null;
      try {
        const p = JSON.parse(legacy);
        if (p && typeof p === 'object') entry = { text: p.text || '', savedAt: p.savedAt || Date.now() };
        else entry = { text: legacy, savedAt: Date.now() };
      } catch { entry = { text: legacy, savedAt: Date.now() }; }
      if (entry && entry.text) {
        try { localStorage.setItem('sk_notes_list', JSON.stringify([entry])); } catch {}
        return [entry];
      }
    }
  } catch {}
  return [];
}
function writeNotesList(list) {
  try { localStorage.setItem('sk_notes_list', JSON.stringify((list || []).slice(0, 50))); } catch {}
}
function renderNotesList() {
  const el = document.getElementById('game-notes-list');
  if (!el) return;
  const list = readNotesList();
  el.innerHTML = '';
  if (!list.length) {
    el.innerHTML = '<div style="font-size:0.78rem;color:var(--muted);text-align:center;">No saved notes yet.</div>';
    return;
  }
  list.forEach(n => {
    const row = document.createElement('div');
    const editing = gameNotesEditId != null && n.savedAt === gameNotesEditId;
    row.style.cssText = 'display:flex;align-items:center;gap:0.5rem;padding:0.5rem 0.6rem;border-radius:0.5rem;background:rgba(255,255,255,0.04);border:1px solid ' + (editing ? 'var(--accent)' : 'rgba(255,255,255,0.08)') + ';cursor:pointer;text-align:left;';
    const date = n.savedAt ? new Date(n.savedAt).toLocaleString() : '';
    row.innerHTML =
      '<div style="flex:1;min-width:0;">' +
        '<div style="font-size:0.7rem;color:var(--muted);">' + escapeHtml(date) + '</div>' +
        '<div style="font-size:0.82rem;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml((n.text || '').slice(0, 120)) + '</div>' +
      '</div>' +
      '<button type="button" style="flex-shrink:0;background:none;border:none;color:#ff5c5c;font-size:1rem;cursor:pointer;padding:0.2rem;" title="Delete note">✕</button>';
    row.querySelector('button').onclick = (e) => deleteGameNote(n.savedAt, e);
    row.onclick = () => {
      document.getElementById('game-notes-textarea').value = n.text || '';
      gameNotesEditId = n.savedAt;
      renderNotesList();
    };
    el.appendChild(row);
  });
}
window.deleteGameNote = function(savedAt, e) {
  if (e) e.stopPropagation();
  writeNotesList(readNotesList().filter(n => n.savedAt !== savedAt));
  if (gameNotesEditId === savedAt) gameNotesEditId = null;
  renderNotesList();
};
window.openGameNotes = function() {
  const overlay = document.getElementById('game-notes-overlay');
  const textarea = document.getElementById('game-notes-textarea');
  if (!overlay || !textarea) return;
  textarea.value = '';
  gameNotesEditId = null;
  renderNotesList();
  overlay.classList.add('show');
  textarea.focus();
};

window.closeGameNotes = function() {
  const overlay = document.getElementById('game-notes-overlay');
  if (overlay) overlay.classList.remove('show');
};

window.saveGameNotes = function() {
  const textarea = document.getElementById('game-notes-textarea');
  if (!textarea) return;
  const text = textarea.value;
  if (!text.trim()) { closeGameNotes(); return; }
  const list = readNotesList();
  if (gameNotesEditId != null) {
    const idx = list.findIndex(n => n.savedAt === gameNotesEditId);
    if (idx !== -1) list[idx] = { text, savedAt: Date.now() };
    else list.unshift({ text, savedAt: Date.now() });
  } else {
    list.unshift({ text, savedAt: Date.now() });
  }
  writeNotesList(list);
  gameNotesEditId = null;
  closeGameNotes();
};

export function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}
