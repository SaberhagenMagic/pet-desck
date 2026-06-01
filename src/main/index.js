// Proceso principal de Electron: ventana de la mascota, DPI/multi-monitor,
// bandeja, IPC, almacen de notas y bot de Telegram.
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, screen } = require('electron');

const { Store } = require('../notes/store');
const { NotesBot } = require('../bot/telegram');
const { createTray } = require('./tray');
const {
  createPetWindow,
  createNotesWindow,
  fitToWorkArea,
  displayContaining,
} = require('./windows');

let store;
let bot;
let petWin;
let notesWin = null;
let trayCtl;
let envTimer = null;
let autoTimer = null;
let busyUntil = 0;       // no auto-actuar hasta este momento (cooldown)
let currentDisplayId = null;
let dragging = false;

// ---------- Stats Tamagotchi ----------
const clamp = (v) => Math.max(0, Math.min(100, v));

function applyDecay(stats) {
  const now = Date.now();
  const hours = Math.max(0, (now - (stats.updatedAt || now)) / 3600000);
  return {
    hunger: clamp(stats.hunger - 15 * hours),
    energy: clamp(stats.energy - 10 * hours),
    happiness: clamp(stats.happiness - 12 * hours),
    updatedAt: now,
  };
}

const ACTIONS = {
  feed: (s) => ({ ...s, hunger: clamp(s.hunger + 30), happiness: clamp(s.happiness + 5) }),
  play: (s) => ({ ...s, happiness: clamp(s.happiness + 25), energy: clamp(s.energy - 10), hunger: clamp(s.hunger - 5) }),
  sleep: (s) => ({ ...s, energy: clamp(s.energy + 40) }),
  exercise: (s) => ({ ...s, energy: clamp(s.energy - 15), happiness: clamp(s.happiness + 10), hunger: clamp(s.hunger - 10) }),
  pet: (s) => ({ ...s, happiness: clamp(s.happiness + 10) }),
};

function doAction(name) {
  let stats = applyDecay(store.getStats());
  if (ACTIONS[name]) stats = ACTIONS[name](stats);
  stats = store.setStats(stats);
  // Cooldown >= clip mas largo, para no interrumpir una animacion en curso.
  busyUntil = Date.now() + 12000;
  // Indica al renderer que reproduzca la animacion correspondiente.
  send(petWin, 'pet:do', { action: name, stats });
  return stats;
}

// ---------- Comportamiento autonomo (la mascota actua sola segun su estado) ----------
// Elige una accion al azar PONDERADA por las necesidades: con hambre come, sin
// energia duerme, aburrida juega, y si esta bien alimentada y con energia hace
// ejercicio. Tambien puede no hacer nada (seguir paseando/idle).
function pickAutonomousAction(stats) {
  const { hunger, energy, happiness } = stats;
  const weights = {
    feed: hunger < 55 ? (60 - hunger) : 4,
    sleep: energy < 50 ? (60 - energy) : 3,
    play: (happiness < 70 ? (75 - happiness) : 10) * (energy > 30 ? 1 : 0.15),
    exercise: (energy > 55 && hunger > 45) ? 18 : 2,
    pet: 3,
  };
  const noneW = 12; // probabilidad de no hacer nada
  let total = noneW;
  for (const k in weights) { weights[k] = Math.max(0, weights[k]); total += weights[k]; }
  let r = Math.random() * total;
  if ((r -= noneW) < 0) return null;
  for (const k in weights) { if ((r -= weights[k]) < 0) return k; }
  return null;
}

function startAutoLoop() {
  autoTimer = setInterval(() => {
    if (!petWin || petWin.isDestroyed()) return;
    if (!store.getSettings().autonomous) return;
    if (dragging) return;
    const now = Date.now();
    if (now < busyUntil) return;
    const stats = store.setStats(applyDecay(store.getStats()));
    const action = pickAutonomousAction(stats);
    if (action) doAction(action);
    else busyUntil = now + 4000; // si no actua, reevalua pronto
  }, 4000);
}

// ---------- Util ----------
function send(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// ---------- Telegram emit -> renderer ----------
function onBotEvent(event, payload) {
  if (event === 'note-added') {
    send(petWin, 'pet:react', { reason: 'note', from: 'telegram' });
    send(petWin, 'notes:changed', { type: 'add' });
    send(notesWin, 'notes:changed', { type: 'add' });
  } else if (event === 'note-deleted') {
    send(petWin, 'notes:changed', { type: 'delete' });
    send(notesWin, 'notes:changed', { type: 'delete' });
  } else if (event === 'telegram-linked') {
    send(petWin, 'telegram:linked', payload);
    send(notesWin, 'telegram:linked', payload);
  }
}

// ---------- IPC ----------
function wireIpc() {
  ipcMain.handle('app:getInit', () => ({
    stats: store.setStats(applyDecay(store.getStats())),
    settings: store.getSettings(),
    savedPos: store.getWindowPos(),
    telegramLinked: Boolean(store.get('chatId')),
    botEnabled: bot && bot.enabled,
  }));

  ipcMain.on('pet:setInteractive', (_e, v) => {
    if (petWin && !petWin.isDestroyed()) {
      petWin.setIgnoreMouseEvents(!v, { forward: true });
    }
  });

  // El renderer guarda la posicion global del personaje { gx, gy }.
  ipcMain.on('pet:savePos', (_e, pos) => store.setWindowPos(pos));

  // El renderer avisa cuando empieza/termina un arrastre, para que el bucle de
  // entorno mueva la ventana siguiendo el cursor entre monitores.
  ipcMain.on('pet:dragState', (_e, v) => { dragging = Boolean(v); });

  // El personaje cruzo un borde: mover la ventana al monitor que contiene el
  // punto y devolver los nuevos bounds (y la posicion ajustada si no se arrastra).
  ipcMain.handle('pet:ensureDisplay', (_e, { gx, gy, dragging: drag }) => {
    if (!petWin || petWin.isDestroyed()) return null;
    const target = displayContaining(gx, gy);
    let switched = false;
    if (target.id !== currentDisplayId) {
      fitToWorkArea(petWin, target);
      currentDisplayId = target.id;
      switched = true;
    }
    const wa = target.workArea;
    let ngx = gx, ngy = gy;
    if (!drag) {
      ngx = Math.max(wa.x, Math.min(wa.x + wa.width - 1, gx));
      ngy = Math.max(wa.y, Math.min(wa.y + wa.height - 1, gy));
    }
    return { switched, bounds: { x: wa.x, y: wa.y, w: wa.width, h: wa.height }, gx: ngx, gy: ngy };
  });

  ipcMain.handle('pet:action', (_e, name) => doAction(name));
  ipcMain.on('pet:setStats', (_e, stats) => store.setStats(stats));

  ipcMain.handle('notes:list', () => store.listNotes());
  ipcMain.handle('notes:add', async (_e, text) => {
    const clean = String(text || '').trim();
    if (!clean) return null;
    const note = store.addNote({ text: clean, source: 'pet' });
    if (bot) await bot.pushNote(note);
    send(petWin, 'pet:react', { reason: 'note', from: 'pet' });
    send(petWin, 'notes:changed', { type: 'add' });
    send(notesWin, 'notes:changed', { type: 'add' });
    return note;
  });
  ipcMain.handle('notes:delete', async (_e, id) => {
    const removed = store.deleteNote(id);
    if (removed && bot) await bot.pushDelete(removed);
    send(petWin, 'notes:changed', { type: 'delete' });
    send(notesWin, 'notes:changed', { type: 'delete' });
    return Boolean(removed);
  });

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:set', (_e, patch) => applySettings(patch));

  ipcMain.on('window:openNotes', openNotes);
  ipcMain.on('app:quit', () => { app.isQuitting = true; app.quit(); });
}

// ---------- Ajustes ----------
function applySettings(patch) {
  const settings = store.setSettings(patch);
  if ('scale' in patch) send(petWin, 'pet:do', { action: 'rescale', settings });
  if ('fps' in patch) send(petWin, 'pet:do', { action: 'fps', settings });
  if ('openAtLogin' in patch) {
    app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
  }
  if (trayCtl) trayCtl.rebuild();
  return settings;
}

function openNotes() {
  if (notesWin && !notesWin.isDestroyed()) {
    notesWin.show();
    notesWin.focus();
    return;
  }
  notesWin = createNotesWindow();
  notesWin.on('closed', () => { notesWin = null; });
}

// ---------- Broadcast de entorno (cursor + bounds) a 20Hz ----------
function startEnvLoop() {
  envTimer = setInterval(() => {
    if (!petWin || petWin.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    // Durante el arrastre, la ventana sigue al cursor entre monitores.
    if (dragging) {
      const d = displayContaining(cursor.x, cursor.y);
      if (d.id !== currentDisplayId) {
        fitToWorkArea(petWin, d);
        currentDisplayId = d.id;
      }
    }
    const b = petWin.getBounds();
    send(petWin, 'env', { cursor, bounds: { x: b.x, y: b.y, w: b.width, h: b.height } });
  }, 50);
}

// Token de Telegram: variable de entorno (.env en desarrollo), o un archivo
// token.txt en la carpeta de datos de la app (para la version instalada).
function resolveTelegramToken() {
  if (process.env.TELEGRAM_TOKEN) return process.env.TELEGRAM_TOKEN.trim();
  try {
    const p = path.join(app.getPath('userData'), 'token.txt');
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8').trim();
  } catch (_) {}
  return null;
}

// ---------- Arranque ----------
function init() {
  store = new Store(app.getPath('userData'));
  // Sincroniza estado de autoarranque del SO con el ajuste guardado.
  app.setLoginItemSettings({ openAtLogin: store.getSettings().openAtLogin });

  // Monitor inicial: el que contiene la posicion guardada, o el primario.
  const saved = store.getWindowPos();
  const startDisplay = (saved && typeof saved.gx === 'number')
    ? displayContaining(saved.gx, saved.gy)
    : screen.getPrimaryDisplay();
  currentDisplayId = startDisplay.id;
  petWin = createPetWindow(startDisplay);
  // Reenvia errores/advertencias del renderer al log principal.
  petWin.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) console.error('[renderer]', message);
  });
  bot = new NotesBot(resolveTelegramToken(), store, onBotEvent);

  trayCtl = createTray(store, {
    action: doAction,
    openNotes,
    setSettings: applySettings,
    quit: () => { app.isQuitting = true; app.quit(); },
  });

  wireIpc();
  startEnvLoop();
  startAutoLoop();

  // Si cambian los monitores, reubicar la ventana en un display valido.
  const onDisplaysChanged = () => {
    if (!petWin || petWin.isDestroyed()) return;
    const b = petWin.getBounds();
    const d = displayContaining(b.x + b.width / 2, b.y + b.height / 2);
    currentDisplayId = d.id;
    fitToWorkArea(petWin, d);
  };
  screen.on('display-removed', onDisplaysChanged);
  screen.on('display-added', onDisplaysChanged);
  screen.on('display-metrics-changed', onDisplaysChanged);
}

app.whenReady().then(init);

// Si todas las ventanas se cierran, salir solo si fue intencional.
// (La mascota vive siempre, asi que esto normalmente no se dispara.)
app.on('window-all-closed', () => {
  if (app.isQuitting) app.quit();
});

app.on('before-quit', () => {
  app.isQuitting = true;
  if (envTimer) clearInterval(envTimer);
  if (autoTimer) clearInterval(autoTimer);
  if (bot) bot.stop();
});
