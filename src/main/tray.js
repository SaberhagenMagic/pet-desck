// Icono de bandeja con menu de acciones y ajustes.
const path = require('path');
const { Tray, Menu, nativeImage, app } = require('electron');

function createTray(store, handlers) {
  const iconPath = path.join(__dirname, '..', 'assets', 'pet.png');
  let image = nativeImage.createFromPath(iconPath);
  if (!image.isEmpty()) {
    image = image.resize({ width: 24, height: 24 });
  }
  const tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);
  tray.setToolTip('Memento - tu mascota de notas');

  const build = () => {
    const s = store.getSettings();
    const menu = Menu.buildFromTemplate([
      { label: '🍖 Dar de comer', click: () => handlers.action('feed') },
      { label: '🎾 Jugar', click: () => handlers.action('play') },
      { label: '😴 Dormir', click: () => handlers.action('sleep') },
      { label: '🏃 Ejercicio', click: () => handlers.action('exercise') },
      { type: 'separator' },
      {
        label: '🧠 Vida autónoma',
        type: 'checkbox',
        checked: s.autonomous !== false,
        click: (item) => handlers.setSettings({ autonomous: item.checked }),
      },
      { label: '📝 Notas', click: () => handlers.openNotes() },
      {
        label: 'Ajustes',
        submenu: [
          {
            label: 'FPS',
            submenu: [
              { label: '30 FPS', type: 'radio', checked: s.fps === 30, click: () => handlers.setSettings({ fps: 30 }) },
              { label: '60 FPS', type: 'radio', checked: s.fps === 60, click: () => handlers.setSettings({ fps: 60 }) },
            ],
          },
          {
            label: 'Tamaño',
            submenu: [
              { label: 'Pequeño (1x)', type: 'radio', checked: s.scale === 1, click: () => handlers.setSettings({ scale: 1 }) },
              { label: 'Mediano (1.5x)', type: 'radio', checked: s.scale === 1.5, click: () => handlers.setSettings({ scale: 1.5 }) },
              { label: 'Grande (2x)', type: 'radio', checked: s.scale === 2, click: () => handlers.setSettings({ scale: 2 }) },
              { label: 'Enorme (3x)', type: 'radio', checked: s.scale === 3, click: () => handlers.setSettings({ scale: 3 }) },
            ],
          },
          {
            label: 'Iniciar con Windows',
            type: 'checkbox',
            checked: s.openAtLogin,
            click: (item) => handlers.setSettings({ openAtLogin: item.checked }),
          },
        ],
      },
      { type: 'separator' },
      { label: 'Salir', click: () => handlers.quit() },
    ]);
    tray.setContextMenu(menu);
  };

  build();
  tray.on('click', () => handlers.openNotes());
  tray.on('double-click', () => handlers.action('pet'));

  return { tray, rebuild: build };
}

module.exports = { createTray };
