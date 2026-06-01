// Bot de Telegram (long polling). Sincronizacion bidireccional de notas.
// Anti-eco: las notas con source='telegram' no se reenvian a Telegram.
const TelegramBot = require('node-telegram-bot-api');

class NotesBot {
  /**
   * @param {string} token
   * @param {import('../notes/store').Store} store
   * @param {(event: string, payload: any) => void} emit  notifica al main/renderer
   */
  constructor(token, store, emit) {
    this.store = store;
    this.emit = emit || (() => {});
    this.enabled = Boolean(token);
    if (!this.enabled) {
      console.warn('[telegram] Sin TELEGRAM_TOKEN: el bot no se inicia.');
      return;
    }
    this.bot = new TelegramBot(token, { polling: true });
    this._wire();
  }

  get chatId() {
    return this.store.get('chatId') || null;
  }

  _wire() {
    this.bot.on('polling_error', (e) => {
      const status = e.response && e.response.statusCode;
      if (status === 409) {
        // Otro consumidor (p.ej. otro bot/plugin) esta haciendo getUpdates con
        // el mismo token. node-telegram-bot-api reintenta automaticamente.
        console.warn('[telegram] 409 Conflict: el token ya esta en uso por otro proceso (long polling). Reintentando...');
      } else {
        console.error('[telegram] polling_error:', e.code, status || '', e.message);
      }
    });

    this.bot.onText(/^\/start/, (msg) => {
      this.store.set('chatId', msg.chat.id);
      this.emit('telegram-linked', { chatId: msg.chat.id });
      this.bot.sendMessage(
        msg.chat.id,
        'Hola, soy Memento. Sincronizacion activada.\n\n' +
        'Comandos:\n' +
        '/nota <texto> o solo escribe para guardar una nota\n' +
        '/notas para listar\n' +
        '/borrar <id> para eliminar'
      );
    });

    this.bot.onText(/^\/notas/, (msg) => {
      const notes = this.store.listNotes();
      if (!notes.length) {
        this.bot.sendMessage(msg.chat.id, 'No tienes notas todavia.');
        return;
      }
      const text = notes
        .map((n) => `#${n.id} ${new Date(n.createdAt).toLocaleString()}\n${n.text}`)
        .join('\n\n');
      this.bot.sendMessage(msg.chat.id, text);
    });

    this.bot.onText(/^\/borrar(?:\s+(\d+))?/, (msg, match) => {
      const id = match[1];
      if (!id) {
        this.bot.sendMessage(msg.chat.id, 'Uso: /borrar <id>');
        return;
      }
      const removed = this.store.deleteNote(id);
      if (!removed) {
        this.bot.sendMessage(msg.chat.id, `No existe la nota #${id}.`);
        return;
      }
      this.emit('note-deleted', { id: removed.id, source: 'telegram' });
      this.bot.sendMessage(msg.chat.id, `Nota #${id} borrada.`);
    });

    this.bot.onText(/^\/nota(?:\s+([\s\S]+))?/, (msg, match) => {
      const text = (match[1] || '').trim();
      if (!text) {
        this.bot.sendMessage(msg.chat.id, 'Uso: /nota <texto>');
        return;
      }
      this._saveIncoming(msg, text);
    });

    // Cualquier mensaje de texto que no sea comando -> nota.
    this.bot.on('message', (msg) => {
      if (!msg.text) return;
      if (msg.text.startsWith('/')) return;
      this._saveIncoming(msg, msg.text.trim());
    });
  }

  _saveIncoming(msg, text) {
    if (!this.store.get('chatId')) this.store.set('chatId', msg.chat.id);
    const note = this.store.addNote({ text, source: 'telegram', tgMessageId: msg.message_id });
    this.emit('note-added', { note, source: 'telegram' });
    this.bot.sendMessage(msg.chat.id, `Guardada como nota #${note.id}.`);
  }

  // ---- Push mascota -> Telegram ----
  async pushNote(note) {
    if (!this.enabled || !this.chatId) return;
    if (note.source === 'telegram') return; // anti-eco
    try {
      const sent = await this.bot.sendMessage(this.chatId, `📝 Nota #${note.id}\n${note.text}`);
      this.store.updateNote(note.id, { tgMessageId: sent.message_id });
    } catch (e) {
      console.error('[telegram] pushNote error:', e.message);
    }
  }

  async pushDelete(note) {
    if (!this.enabled || !this.chatId) return;
    if (note.source === 'telegram') return; // anti-eco
    try {
      await this.bot.sendMessage(this.chatId, `🗑️ Nota #${note.id} eliminada.`);
    } catch (e) {
      console.error('[telegram] pushDelete error:', e.message);
    }
  }

  stop() {
    if (this.enabled && this.bot) {
      try { this.bot.stopPolling(); } catch (_) {}
    }
  }
}

module.exports = { NotesBot };
