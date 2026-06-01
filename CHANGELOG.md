# Changelog

## v1.0.0 — Primera versión

Mascota de escritorio **Memento** 🐐 para Windows: un personaje pixel-art que vive en tu
escritorio, se mueve, reacciona y guarda notas sincronizadas con Telegram.

### ✨ Novedades

**Mascota y movimiento**
- Personaje flotante sin marco, siempre encima, con fondo transparente y *click-through*
  (solo el personaje es interactivo; puedes clicar el escritorio a través del fondo).
- **8 direcciones reales** (frente, perfiles, espalda y diagonales): mira hacia donde camina.
- **Multi-monitor**: camina y se arrastra **entre todos los monitores**, sin parpadeo, aun con
  resoluciones/escalas distintas. Recuerda su posición.
- Animación procedural fluida a **30/60 fps** (respiración, parpadeo, rebotes, partículas).
- **Giro 360°** sobre su propio eje (doble clic o menú).
- Cuando se queda quieta, **mira al frente**.

**Acciones tipo Tamagotchi (con variantes aleatorias)**
- **Comer**, **jugar**, **dormir**, **hacer ejercicio** y **acariciar**, con stats (hambre,
  energía, felicidad) que decaen con el tiempo.
- Cada acción puede salir como efecto procedural **o** una animación dedicada, elegida al azar:
  - 🎾 Jugar → **videojuegos**.
  - 🍔 Comer → **hamburguesa** o 🍕 **pizza**.
  - 😴 Dormir → **acostarse a dormir** (con Zzz).
  - 🏃 Ejercicio → **pesas** (curls + sentadillas) o **suelo** (flexiones + abdominales).
- Las animaciones conservan el tamaño del personaje y se reproducen suaves y naturales.

**Vida autónoma** 🧠
- La mascota ejecuta acciones **sola**, al azar pero **según su estado**: con hambre come, sin
  energía duerme, aburrida juega, y bien alimentada/con energía hace ejercicio. Se autorregula.
  Se puede activar/desactivar desde la bandeja.

**Notas + Telegram** 📝
- Panel de notas local con **sincronización bidireccional** con un bot de Telegram: lo que
  escribes en la mascota llega a tu chat y lo que mandas al bot aparece en la mascota.

**Interacción**
- Arrastrar = mover (entre monitores) · clic = acariciar · doble clic = girar · clic derecho =
  menú · icono de bandeja con acciones, ajustes (FPS, tamaño, autoarranque, vida autónoma) y notas.

### 📦 Descarga
`Memento-Pet-1.0.0-win-x64.zip` — descomprime y ejecuta `Memento Pet.exe` (portable, sin instalar).

### 🔧 Notas
- Para las notas por Telegram en la versión portable: crea un bot con @BotFather y guarda su
  token en `%APPDATA%\desck-pet\token.txt`. El ejecutable no incluye ningún token.
- Telegram solo permite un consumidor por bot (long polling); usa un bot dedicado para la mascota.
