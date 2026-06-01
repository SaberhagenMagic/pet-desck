// Creacion de ventanas. La mascota usa UNA ventana que cubre el area de trabajo
// del monitor actual; cuando el personaje cruza un borde, el proceso principal
// mueve la ventana al monitor vecino (un solo movimiento, sin parpadeo continuo).
//
// En Windows, crear/mover una ventana transparente directamente al tamaño de un
// monitor con distinto DPI la deja mal dimensionada. El truco fiable: nacer
// pequeña en el origen del monitor y luego setBounds() (dos veces).
const path = require('path');
const { BrowserWindow, screen } = require('electron');

const PET_BASE = 128;
function petPixelSize(scale) {
  return Math.round(PET_BASE * scale);
}

function displayContaining(x, y) {
  return screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) });
}

function fitToWorkArea(win, display) {
  const wa = display.workArea;
  win.setBounds(wa);
  win.setBounds(wa); // segunda llamada: corrige el DPI por-monitor en Windows
  return wa;
}

function createPetWindow(display) {
  const wa = display.workArea;
  const win = new BrowserWindow({
    x: wa.x,
    y: wa.y,
    width: 200,
    height: 200,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  fitToWorkArea(win, display);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'pet.html'));
  return win;
}

function createNotesWindow() {
  const win = new BrowserWindow({
    width: 420,
    height: 560,
    title: 'Notas de Memento',
    show: false,
    resizable: true,
    minimizable: true,
    maximizable: false,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'notes.html'));
  win.once('ready-to-show', () => win.show());
  return win;
}

module.exports = {
  createPetWindow,
  createNotesWindow,
  fitToWorkArea,
  displayContaining,
  petPixelSize,
};
