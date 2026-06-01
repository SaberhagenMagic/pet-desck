// Puente seguro renderer <-> main mediante contextBridge.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Inicializacion
  getInit: () => ipcRenderer.invoke('app:getInit'),

  // Mascota / ventana
  setInteractive: (v) => ipcRenderer.send('pet:setInteractive', v),
  savePos: (gx, gy) => ipcRenderer.send('pet:savePos', { gx, gy }),
  setDragState: (v) => ipcRenderer.send('pet:dragState', v),
  ensureDisplay: (p) => ipcRenderer.invoke('pet:ensureDisplay', p),

  // Acciones tamagotchi
  action: (name) => ipcRenderer.invoke('pet:action', name),
  saveStats: (stats) => ipcRenderer.send('pet:setStats', stats),

  // Notas
  listNotes: () => ipcRenderer.invoke('notes:list'),
  addNote: (text) => ipcRenderer.invoke('notes:add', text),
  deleteNote: (id) => ipcRenderer.invoke('notes:delete', id),

  // Ajustes
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),

  // Ventanas / app
  openNotes: () => ipcRenderer.send('window:openNotes'),
  quit: () => ipcRenderer.send('app:quit'),

  // Eventos main -> renderer
  onEnv: (cb) => ipcRenderer.on('env', (_e, data) => cb(data)),
  onNotesChanged: (cb) => ipcRenderer.on('notes:changed', (_e, data) => cb(data)),
  onReact: (cb) => ipcRenderer.on('pet:react', (_e, data) => cb(data)),
  onTelegramLinked: (cb) => ipcRenderer.on('telegram:linked', (_e, data) => cb(data)),
  onAction: (cb) => ipcRenderer.on('pet:do', (_e, data) => cb(data)),
});
