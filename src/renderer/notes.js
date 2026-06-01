// Panel de notas: crear, listar y borrar. Sincronizado con el main/bot via IPC.
(function () {
  const listEl = document.getElementById('list');
  const inputEl = document.getElementById('input');
  const addBtn = document.getElementById('add');
  const statusEl = document.getElementById('status');

  function fmt(ts) {
    const d = new Date(ts);
    return d.toLocaleString();
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
    ));
  }

  async function refresh() {
    const notes = await window.api.listNotes();
    if (!notes || !notes.length) {
      listEl.innerHTML = '<div class="empty">Aun no hay notas.<br>Escribe una arriba o mandasela al bot de Telegram.</div>';
      return;
    }
    listEl.innerHTML = notes.map((n) => `
      <div class="note" data-id="${n.id}">
        <div class="meta">
          <span class="id">#${n.id}</span>
          <span class="src ${n.source === 'telegram' ? 'telegram' : ''}">${n.source === 'telegram' ? 'Telegram' : 'Mascota'}</span>
          <span class="when">${fmt(n.createdAt)}</span>
          <button class="del" data-id="${n.id}">borrar</button>
        </div>
        <div class="text">${esc(n.text)}</div>
      </div>
    `).join('');
  }

  async function addNote() {
    const text = inputEl.value.trim();
    if (!text) return;
    inputEl.value = '';
    await window.api.addNote(text);
    await refresh();
  }

  addBtn.addEventListener('click', addNote);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addNote(); }
  });

  listEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('.del');
    if (!btn) return;
    await window.api.deleteNote(Number(btn.dataset.id));
    await refresh();
  });

  function setLinked(linked) {
    statusEl.textContent = linked ? 'Telegram sincronizado ✓' : 'Envia /start a tu bot para sincronizar';
    statusEl.classList.toggle('linked', linked);
  }

  window.api.onNotesChanged(() => refresh());
  window.api.onTelegramLinked(() => setLinked(true));

  async function init() {
    const data = await window.api.getInit();
    setLinked(Boolean(data && data.telegramLinked));
    await refresh();
    inputEl.focus();
  }
  init();
})();
