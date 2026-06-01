// Almacen persistente basado en JSON (sin dependencias nativas).
// Guarda notas, estado del Tamagotchi, ajustes y chat_id de Telegram
// en la carpeta userData de la app. Escrituras atomicas.
const fs = require('fs');
const path = require('path');

class Store {
  constructor(userDataPath) {
    this.file = path.join(userDataPath, 'data.json');
    this.data = {
      notes: [],          // { id, text, createdAt, source, tgMessageId }
      kv: {},             // chatId, etc.
      stats: { hunger: 70, energy: 70, happiness: 70, updatedAt: Date.now() },
      settings: { fps: 60, scale: 1.5, openAtLogin: false, autonomous: true },
      seq: 1,
    };
    this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data = { ...this.data, ...raw };
        this.data.settings = { ...{ fps: 60, scale: 1.5, openAtLogin: false, autonomous: true }, ...(raw.settings || {}) };
        this.data.stats = { ...{ hunger: 70, energy: 70, happiness: 70, updatedAt: Date.now() }, ...(raw.stats || {}) };
      }
    } catch (e) {
      console.error('No se pudo leer data.json, usando valores por defecto:', e.message);
    }
  }

  _save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  // ---- KV ----
  get(key) { return this.data.kv[key]; }
  set(key, value) { this.data.kv[key] = value; this._save(); }

  // ---- Ajustes ----
  getSettings() { return this.data.settings; }
  setSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this._save();
    return this.data.settings;
  }

  // ---- Posicion ventana (offset relativo al display) ----
  getWindowPos() { return this.data.kv.windowPos || null; }
  setWindowPos(pos) { this.data.kv.windowPos = pos; this._save(); }

  // ---- Stats Tamagotchi ----
  getStats() { return this.data.stats; }
  setStats(stats) {
    this.data.stats = { ...stats, updatedAt: Date.now() };
    this._save();
    return this.data.stats;
  }

  // ---- Notas ----
  listNotes() {
    return [...this.data.notes].sort((a, b) => b.createdAt - a.createdAt);
  }

  addNote({ text, source = 'pet', tgMessageId = null }) {
    const note = {
      id: this.data.seq++,
      text: String(text).trim(),
      createdAt: Date.now(),
      source,
      tgMessageId,
    };
    this.data.notes.push(note);
    this._save();
    return note;
  }

  getNote(id) {
    return this.data.notes.find((n) => n.id === Number(id)) || null;
  }

  updateNote(id, patch) {
    const n = this.getNote(id);
    if (!n) return null;
    Object.assign(n, patch);
    this._save();
    return n;
  }

  deleteNote(id) {
    const idx = this.data.notes.findIndex((n) => n.id === Number(id));
    if (idx === -1) return null;
    const [removed] = this.data.notes.splice(idx, 1);
    this._save();
    return removed;
  }
}

module.exports = { Store };
