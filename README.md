# Memento — Mascota de escritorio con notas en Telegram

Una mascota de escritorio tipo Tamagotchi (tu personaje pixel-art) que flota sobre el
escritorio, se mueve, interactúa con el ratón y guarda notas sincronizadas con tu bot de
Telegram.

## Características

- 🐾 Mascota flotante sin marco, siempre encima, con fondo transparente y *click-through*
  (puedes clicar el escritorio a través del fondo; solo el personaje es interactivo).
- 🧭 **8 direcciones reales** (de la hoja `Giro.png`): frente, perfiles y espalda. La mascota
  muestra la vista correcta según hacia dónde camina/arrastras, y el **giro 360°** es una vuelta
  sobre su propio eje recorriendo las 8 vistas.
- 🎞️ Animación procedural fluida a **30 o 60 fps** (respiración, parpadeo, caminar, saltos,
  partículas: corazones, Zzz, comida, sudor, estrellas).
- 🎮 Acciones tipo Tamagotchi: **dar de comer, jugar, dormir, hacer ejercicio y acariciar**,
  con stats (hambre, energía, felicidad) que decaen con el tiempo.
- 🎲 **Variantes aleatorias por acción**: cada acción puede tener varios efectos y se elige uno
  al azar. **Jugar** a veces hace el efecto procedural y a veces la animación de la mascota
  **jugando videojuegos** (`juego1.png`); **comer** dos animaciones (**hamburguesa**
  `Comiendo1.png` y **pizza** `Comiendo2.png`); **dormir** la animación de **acostarse a dormir**
  (`dormir1.png`, se acuesta
  y luego sigue durmiendo con Zzz); **ejercicio** dos animaciones (pesas `ejercicio1.png` y suelo
  `ejercicio2.png`) elegidas al azar. Fácil de ampliar (ver “Reglas para las animaciones de acción”).
- 🙂 Cuando se queda quieta, **mira al frente**.
- 🧠 **Vida autónoma**: la mascota ejecuta acciones **sola**, al azar pero **según su estado**
  (hambre → comer, poca energía → dormir, aburrida → jugar, bien alimentada y con energía →
  ejercicio). Las acciones consumen/recuperan stats, así se autorregula. Se puede activar/desactivar
  en el menú de la bandeja (**🧠 Vida autónoma**).
- 🖱️ Interacción con el ratón: te mira, persigue el cursor al jugar, y la arrastras para moverla.
- 🖥️ **Multi-monitor / DPI**: una sola ventana cubre el monitor actual y **salta al monitor
  vecino** cuando la mascota cruza un borde (caminando o arrastrándola), así se mueve por todos
  tus monitores sin parpadeo. Mantiene su tamaño coherente entre resoluciones y recuerda su
  posición global.
- 📝 **Notas sincronizadas con Telegram** (bidireccional): lo que escribes en la mascota llega
  a tu chat, y lo que mandas al bot aparece en la mascota.

## Requisitos

- Node.js 18+ (probado con v24) y npm.

## Puesta en marcha

```powershell
npm install
npm run prepare-sprite   # genera los sprites con transparencia (ver abajo)
npm start
```

`prepare-sprite` recorta el fondo gris y produce, en `src/assets/`:
- `pet.png` (icono de bandeja) desde `img.png`.
- `dir0.png`..`dir7.png` (las 8 direcciones) cortando la hoja `Giro.png` (rejilla 4×2) con
  componentes conectados (aísla cada figura, sin trozos del vecino ni etiquetas).
- `game0.png`..`game7.png` (animación de jugar) cortando `juego1.png` (escena con TV: se alinea
  abajo-izquierda por el objeto fijo).
- `eat0.png`..`eat7.png` y `pizza0.png`..`pizza7.png` (dos animaciones de comer) cortando
  `Comiendo1.png` (hamburguesa) y `Comiendo2.png` (pizza); sin objeto fijo, se alinean por el
  personaje (centro-abajo).
- `sleep0.png`..`sleep7.png` (animación de dormir) cortando `dormir1.png` con componentes
  conectados (las poses tumbadas son anchas y se tocan entre columnas; se enmascara solo al
  personaje y se descartan las Zzz sueltas, que se re-añaden con partículas).
- `wgt0.png`..`wgt7.png` y `flr0.png`..`flr7.png` (ejercicio: pesas y suelo) cortando
  `ejercicio1.png` y `ejercicio2.png` (componentes conectados). Como la hoja de suelo no tiene
  pose de pie, ambos clips usan `fixedCharH` (la altura del personaje de pie, igual escala en las
  dos hojas) para que las flexiones no se agranden.

El token del bot se lee de `.env` (`TELEGRAM_TOKEN=...`). Usa `.env.example` como plantilla.

## Reglas para las animaciones de acción (clips)

Cada acción (jugar, comer, …) puede tener **varias variantes** y se elige una **al azar**
(`ACTION_VARIANTS` en `src/renderer/pet.js`): `'procedural'` (efecto con transformaciones) o
`'clip:<nombre>'` (una hoja de frames). Para que un clip **no se vea raro**, debe respetar:

1. **Conservar el tamaño.** Nunca se escala la escena completa: se **mide al personaje** dentro
   del frame (`charH`) y se escala por él, de modo que el cráneo quede del mismo tamaño que en
   las vistas normales. La escena puede ser un poco más alta (efectos, TV), pero el personaje
   no crece ni encoge. Si el clip **no tiene una pose de pie** (p.ej. flexiones en el suelo),
   usa `fixedCharH` (la altura del personaje de pie, misma escala de la hoja) para no agrandar
   las poses bajas.
2. **Conservar la posición.** Se ancla por el personaje (`charCX`, pies al nivel del suelo de la
   mascota). Los objetos extra (TV, comida, marcas) aparecen **al lado**, no desplazan al
   personaje ni lo hacen “saltar” al iniciar/terminar.
3. **Movimientos suaves y naturales.** FPS **bajo** (~3) para que se vea pausado, como de verdad,
   no frenético. Y **alinear los frames por el personaje** (centro-abajo) al cortar la hoja, así
   solo se mueven los detalles/efectos y el personaje no “vibra” entre frames.
4. **Suelo y fondo.** Frames alineados abajo (pies en el suelo). Fondo gris plano, recortado por
   flood-fill; celdas separadas por huecos limpios en la hoja.
5. **Interrupción.** Durante el clip la mascota se queda quieta; al terminar vuelve a *idle*
   mirando al frente. Arrastrarla o lanzar otra acción **interrumpe** el clip.

**Añadir un clip nuevo:** (a) deja la hoja PNG (rejilla 4×2) en la raíz; (b) en
`scripts/prepare-sprite.js` córtala con `sliceAnimationSheet` (escena con objeto fijo),
`sliceCharAnimationSheet` (personaje centrado) o `sliceCharCCAnimationSheet` (poses anchas que se
tocan, p.ej. tumbado); (c) registra el clip en `clips` con su `measure` (`'right'` o `'center'`),
cárgalo con `loadClip`, y añádelo a `ACTION_VARIANTS`.

Opciones útiles del clip: `fps`, `dur`, `scale`, `fixedCharH` (tamaño fijo), `emit` (partícula:
`zzz`/`sweat`/…), `loopFrom` (reproduce una vez y luego repite desde ese frame, p.ej. dormir), y
`phases` (lista de rangos `[ini,fin]` que se reproducen en orden, cada uno en bucle; p.ej.
ejercicio usa `[[0,4],[4,8]]` para hacer primero las 4 poses de arriba y luego las 4 de abajo).

## Uso

- **Clic izquierdo + arrastrar** sobre la mascota: moverla por la pantalla (y entre monitores).
- **Clic izquierdo** (sin arrastrar): acariciar (corazones, sube felicidad).
- **Doble clic**: gira 360° sobre su propio eje.
- **Clic derecho** sobre la mascota: menú (Comer, Jugar, Dormir, Ejercicio, Girar, Notas, Salir).
- **Icono de bandeja**: las mismas acciones + Ajustes (FPS, tamaño, iniciar con Windows) y Salir.
- **Notas**: abre el panel desde el menú o el icono de bandeja. `Ctrl+Enter` guarda.

### Comandos del bot de Telegram

Escribe `/start` a tu bot una vez para activar la sincronización (captura tu chat). Después:

- Enviar texto o `/nota <texto>` → guarda una nota.
- `/notas` → listar.
- `/borrar <id>` → eliminar.

## ⚠️ Importante: un bot por proceso

Telegram **solo permite un consumidor por long polling**. Si otro proceso usa el mismo token
(por ejemplo, el plugin de Telegram de Claude Code apuntando a `@RememberLuizun_bot`), verás en
consola `409 Conflict` y los mensajes no llegarán de forma fiable. **Recomendación: crea un bot
dedicado para la mascota con @BotFather** y pon su token en `.env`.

> Seguridad: el token actual se compartió en un chat. Conviene regenerarlo con @BotFather.

## Descarga (versión lista para usar)

En la sección **[Releases](https://github.com/Luizun777/pet-desck/releases)** está la versión
portable de Windows: descarga `Memento-Pet-<versión>-win-x64.zip`, descomprímelo y ejecuta
**`Memento Pet.exe`** (no necesita instalación). La mascota vive en la bandeja del sistema.

Para activar las **notas por Telegram** en la versión instalada (el instalador no incluye ningún
token): crea un bot con @BotFather y guarda su token en un archivo de texto llamado `token.txt`
dentro de la carpeta de datos de la app:

```
%APPDATA%\desck-pet\token.txt
```

(una sola línea con el token). Reinicia la mascota y escribe `/start` a tu bot. En desarrollo se
usa `.env` (`TELEGRAM_TOKEN=...`) en su lugar.

## Empaquetado (construir el ejecutable)

```powershell
npm install
npm run prepare-sprite
npm run build   # genera dist\Memento-Pet-<versión>-win-x64.zip (app portable)
```

> Para un **instalador NSIS** en vez del zip, añade `"nsis"` al `build.win.target` en
> `package.json`. En Windows requiere el **Modo de desarrollador** activado (electron-builder crea
> enlaces simbólicos al preparar las herramientas de firma).

## Estructura

```
src/
  main/      proceso principal: ventanas, DPI, bandeja, IPC, stats
  preload/   puente seguro contextBridge
  bot/       bot de Telegram (long polling)
  notes/     almacén JSON (notas, stats, ajustes, chat_id)
  renderer/  animación procedural, máquina de estados, panel de notas
  assets/    pet.png + dir0..dir7.png (sprites con transparencia, generados)
scripts/
  prepare-sprite.js   recorta el fondo y corta Giro.png en 8 direcciones
  start.js            lanza Electron limpiando NODE_OPTIONS
```
