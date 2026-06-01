// Motor de animacion procedural + maquina de estados de la mascota.
// La ventana cubre el monitor actual; el personaje usa coordenadas GLOBALES
// (de todo el escritorio) y, al cruzar un borde, pide al proceso principal que
// mueva la ventana al monitor vecino. Asi camina y se arrastra entre monitores
// sin parpadeo.
(function () {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const menuEl = document.getElementById('menu');
  const bubbleEl = document.getElementById('bubble');

  // 8 direcciones (de la hoja Giro): 0=frente,1=frente-dcha,2=dcha,3=espalda-dcha,
  // 4=espalda,5=espalda-izq,6=izq,7=frente-izq.
  const dirs = [];
  for (let i = 0; i < 8; i++) dirs.push({ img: new Image(), alpha: null, w: 0, h: 0 });
  function loadDir(d, src) {
    d.img.onload = () => {
      d.w = d.img.naturalWidth; d.h = d.img.naturalHeight;
      const off = document.createElement('canvas');
      off.width = d.w; off.height = d.h;
      const o = off.getContext('2d');
      o.drawImage(d.img, 0, 0);
      try { d.alpha = o.getImageData(0, 0, d.w, d.h); } catch (_) { d.alpha = null; }
    };
    d.img.src = src;
  }

  // Indice de direccion (0..7) a partir del vector velocidad, o null si quieto.
  // OJO: en la hoja, "RIGHT" mira a la IZQUIERDA y "LEFT" a la DERECHA (las
  // etiquetas son la rotacion del personaje, espejada respecto a la pantalla).
  // Por eso el frame que MIRA hacia el movimiento cumple: angulo = theta - 90.
  //   theta = atan2(vy, vx) en pantalla (y hacia abajo).
  //   idx 0=frente(abajo), 2=izquierda, 4=espalda(arriba), 6=derecha.
  function dirIndex(vx, vy) {
    if (Math.hypot(vx, vy) < 22) return null;
    const theta = Math.atan2(vy, vx) * 180 / Math.PI;
    let A = (theta - 90) % 360;
    if (A < 0) A += 360;
    return Math.round(A / 45) % 8;
  }

  let settings = { fps: 60, scale: 1.5 };
  let stats = { hunger: 70, energy: 70, happiness: 70 };

  const S = {
    state: 'idle',
    stateUntil: 0,
    t: 0,
    face: 1,
    dir: 0,                       // indice de direccion actual (0..7)
    gx: 0, gy: 0,                 // posicion GLOBAL de los pies (coords de escritorio)
    vx: 0, vy: 0,
    wanderUntil: 0,
    blinkAt: 1.5,
    lastBlink: 0,
    cursor: { x: 0, y: 0 },        // cursor GLOBAL (de main)
    bounds: { x: 0, y: 0, w: 0, h: 0 }, // bounds GLOBAL de la ventana
    spin: { active: false, t: 0, dur: 0.7, turns: 0 },
    clip: null,                   // animacion de hoja en curso (p.ej. jugar)
    placed: false,
  };

  const particles = new Particles();
  let lastDraw = { x: 0, y: 0, scale: 1, flip: false, drawW: 0, drawH: 0 };
  let crossPending = false;

  function spriteSize() { return 128 * (settings.scale || 1.5); }
  const localX = () => S.gx - S.bounds.x;
  const localY = () => S.gy - S.bounds.y;

  // ---------- Canvas / DPR ----------
  function resize() {
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);

  // Mantiene al personaje dentro del rango vertical del monitor actual.
  function clampVertical() {
    const size = spriteSize();
    S.gy = Math.max(S.bounds.y + size, Math.min(S.bounds.y + S.bounds.h - 4, S.gy));
  }

  // ---------- Sprites ----------
  for (let i = 0; i < 8; i++) loadDir(dirs[i], `../assets/dir${i}.png`);

  // ---------- Clips de animacion (hojas de varios frames) ----------
  const clips = {
    // fps bajo = animacion lenta y natural. El tamaño se calcula midiendo al
    // personaje dentro de la escena (charH/charCX) para que CONSERVE su tamaño y
    // posicion. 'measure': 'right' (personaje a la derecha, p.ej. con TV) o
    // 'center' (personaje centrado). 'scale' es un ajuste fino opcional.
    gaming: { frames: [], fps: 3, dur: 7, scale: 1.0, measure: 'right', charH: 0, charCX: 0 },
    eating: { frames: [], fps: 3, dur: 6, scale: 1.0, measure: 'center', charH: 0, charCX: 0 },
    eatpizza: { frames: [], fps: 3, dur: 6, scale: 1.0, measure: 'center', charH: 0, charCX: 0 },
    // dormir: reproduce 0->7 (se acuesta) y luego repite solo los frames tumbado
    // (loopFrom). Emite Zzz con particulas (en la hoja venian sueltos y se quitaron).
    sleeping: { frames: [], fps: 1.8, dur: 11, scale: 1.0, measure: 'center', loopFrom: 4, emit: 'zzz', charH: 0, charCX: 0 },
    // ejercicio: 'fixedCharH' = altura del personaje de pie (misma escala en ambas
    // hojas), asi las poses de suelo no se agrandan. Emite gotas de sudor.
    liftweights: { frames: [], fps: 5, dur: 8, scale: 1.0, measure: 'center', fixedCharH: 303, emit: 'sweat', phases: [[0, 4], [4, 8]], charH: 0, charCX: 0 },
    floorwork: { frames: [], fps: 5, dur: 8, scale: 1.0, measure: 'center', fixedCharH: 303, emit: 'sweat', phases: [[0, 4], [4, 8]], charH: 0, charCX: 0 },
  };

  // Mide al personaje (lado derecho de la escena) en el primer frame del clip,
  // para escalar/anclar por el personaje y no por la escena completa.
  function ensureClipMetrics(clip) {
    if (clip.charH || !clip.frames[0] || !clip.frames[0].w) return;
    const fr = clip.frames[0], w = fr.w, h = fr.h, a = fr.alpha;
    if (!a) { clip.charH = h; clip.charCX = w / 2; return; }
    if (clip.measure === 'right') {
      // personaje en la derecha de la escena (ignora la TV de la izquierda)
      const x0 = Math.floor(w * 0.42);
      let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
      for (let y = 0; y < h; y++) {
        for (let x = x0; x < w; x++) {
          if (a.data[(y * w + x) * 4 + 3] > 40) {
            found = true;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }
      if (!found) { clip.charH = h; clip.charCX = w * 0.7; return; }
      clip.charH = maxY - minY + 1; clip.charCX = (minX + maxX) / 2;
    } else {
      // 'center': filas anchas = personaje; ignora marcas finas de efecto
      const rowCount = new Array(h).fill(0); let maxC = 0;
      for (let y = 0; y < h; y++) {
        let c = 0;
        for (let x = 0; x < w; x++) if (a.data[(y * w + x) * 4 + 3] > 40) c++;
        rowCount[y] = c; if (c > maxC) maxC = c;
      }
      const thr = maxC * 0.18;
      let top = 0, bot = h - 1;
      for (let y = 0; y < h; y++) { if (rowCount[y] > thr) { top = y; break; } }
      for (let y = h - 1; y >= 0; y--) { if (rowCount[y] > thr) { bot = y; break; } }
      let sx = 0, nn = 0;
      for (let y = top; y <= bot; y++) for (let x = 0; x < w; x++) if (a.data[(y * w + x) * 4 + 3] > 40) { sx += x; nn++; }
      clip.charH = bot - top + 1; clip.charCX = nn ? sx / nn : w / 2;
    }
  }
  function loadClip(clip, prefix, n) {
    for (let i = 0; i < n; i++) {
      const fr = { img: new Image(), alpha: null, w: 0, h: 0 };
      fr.img.onload = () => {
        fr.w = fr.img.naturalWidth; fr.h = fr.img.naturalHeight;
        const off = document.createElement('canvas');
        off.width = fr.w; off.height = fr.h;
        const o = off.getContext('2d');
        o.drawImage(fr.img, 0, 0);
        try { fr.alpha = o.getImageData(0, 0, fr.w, fr.h); } catch (_) { fr.alpha = null; }
      };
      fr.img.src = `../assets/${prefix}${i}.png`;
      clip.frames.push(fr);
    }
  }
  loadClip(clips.gaming, 'game', 8);
  loadClip(clips.eating, 'eat', 8);
  loadClip(clips.eatpizza, 'pizza', 8);
  loadClip(clips.sleeping, 'sleep', 8);
  loadClip(clips.liftweights, 'wgt', 8);
  loadClip(clips.floorwork, 'flr', 8);

  // Variantes por accion: 'procedural' o 'clip:<nombre>'. Se elige una al azar.
  const ACTION_VARIANTS = {
    feed: ['procedural', 'clip:eating', 'clip:eatpizza'],
    play: ['procedural', 'clip:gaming'],
    sleep: ['procedural', 'clip:sleeping'],
    exercise: ['procedural', 'clip:liftweights', 'clip:floorwork'],
    pet: ['procedural'],
  };

  // ---------- Hit-test (coords locales CSS) sobre la vista dibujada ----------
  function spriteAlphaAt(cssX, cssY) {
    const d = lastDraw;
    if (!d.drawW) return false;
    if (!d.alpha) {
      return cssX > d.x && cssX < d.x + d.drawW && cssY > d.y && cssY < d.y + d.drawH;
    }
    let ix = (cssX - d.x) / d.scale;
    const iy = (cssY - d.y) / d.scale;
    if (d.flip) ix = d.iw - ix;
    const px = Math.floor(ix), py = Math.floor(iy);
    if (px < 0 || py < 0 || px >= d.iw || py >= d.ih) return false;
    return d.alpha.data[(py * d.iw + px) * 4 + 3] > 40;
  }

  // ---------- Estados ----------
  function setState(state, durationMs) {
    S.state = state;
    S.stateUntil = durationMs ? performance.now() + durationMs : 0;
  }
  function startSpin(turns) { S.spin.active = true; S.spin.t = 0; S.spin.turns = turns; }

  function proceduralAction(action) {
    switch (action) {
      case 'feed': setState('eat', 2600); break;
      case 'play': setState('play', 3200); break;
      case 'sleep': setState('sleep', 4500); break;
      case 'exercise': setState('exercise', 3000); startSpin(1); break;
      case 'pet': setState('pet', 1500); break;
      case 'spin': startSpin(2); break;
    }
  }

  function startClip(name) {
    const c = clips[name];
    if (!c || !c.frames.length || !c.frames[0].w) return false; // aun no cargado
    S.clip = { c, t: 0 };
    S.state = 'clip';
    S.vx = 0; S.vy = 0;
    return true;
  }

  // Elige una variante al azar para la accion (efecto procedural o un clip).
  function onActionAnim(action) {
    S.clip = null; // una accion nueva interrumpe el clip anterior
    const variants = ACTION_VARIANTS[action] || ['procedural'];
    const choice = variants[Math.floor(Math.random() * variants.length)];
    if (choice.startsWith('clip:') && startClip(choice.slice(5))) return;
    proceduralAction(action);
  }

  // ---------- Cruce de monitores (sin arrastre) ----------
  function requestCross() {
    if (crossPending) return;
    crossPending = true;
    window.api.ensureDisplay({ gx: S.gx, gy: S.gy, dragging: false }).then((res) => {
      crossPending = false;
      if (!res) return;
      S.bounds = res.bounds;
      S.gx = res.gx; S.gy = res.gy;
      if (!res.switched) { S.vx = -S.vx; S.face = -S.face; } // sin vecino: rebota
    });
  }

  // ---------- Locomocion (coords globales) ----------
  function updateLocomotion(dt) {
    if (!S.bounds.w || S.clip) return; // durante un clip la mascota se queda quieta
    const now = performance.now();
    const dxc = S.cursor.x - S.gx;

    if (Math.abs(dxc) > 24 && (S.state === 'idle' || S.state === 'walk' || S.state === 'play')) {
      S.face = dxc > 0 ? 1 : -1;
    }

    if (S.state === 'drag') return; // gobernado por el arrastre

    if (S.state === 'play') {
      const dx = S.cursor.x - S.gx;
      const dy = S.cursor.y - S.gy;
      const dist = Math.hypot(dx, dy);
      if (dist > 70) {
        const speed = 240;
        S.vx = (dx / dist) * speed;
        S.vy = (dy / dist) * speed;
      } else { S.vx *= 0.8; S.vy *= 0.8; }
    } else if (S.state === 'walk') {
      S.vy = 0;
      if (now > S.wanderUntil) { setState('idle'); S.vx = 0; }
    } else if (S.state === 'idle') {
      S.vx *= 0.85; S.vy = 0;
      if (now > S.wanderUntil && Math.random() < 0.004) {
        S.face = Math.random() < 0.5 ? -1 : 1;
        S.vx = S.face * (50 + Math.random() * 60);
        S.wanderUntil = now + 1200 + Math.random() * 2200;
        setState('walk');
        S.stateUntil = S.wanderUntil;
      }
    } else { S.vx *= 0.8; S.vy *= 0.8; }

    S.gx += S.vx * dt;
    S.gy += S.vy * dt;
    clampVertical();

    // Cruce horizontal cuando el centro alcanza un borde del monitor.
    if (S.gx <= S.bounds.x || S.gx >= S.bounds.x + S.bounds.w) {
      requestCross();
    }
  }

  function updateState() {
    if (S.stateUntil && performance.now() > S.stateUntil &&
        ['eat', 'sleep', 'play', 'exercise', 'pet'].includes(S.state)) {
      setState('idle');
    }
  }

  // ---------- Particulas ----------
  function emitForState(dt, cx, topY) {
    switch (S.state) {
      case 'pet':
        if (Math.random() < dt * 6) particles.emit('heart', cx + (Math.random() - 0.5) * 30, topY, 1);
        break;
      case 'sleep':
        if (Math.random() < dt * 1.5) particles.emit('zzz', cx + 18, topY + 6, 1);
        break;
      case 'eat':
        if (Math.random() < dt * 5) particles.emit('food', cx + (Math.random() - 0.5) * 20, topY + 40, 1);
        break;
      case 'exercise':
        if (Math.random() < dt * 4) particles.emit('sweat', cx + (Math.random() - 0.5) * 40, topY + 10, 1);
        break;
      case 'play':
        if (Math.random() < dt * 4) particles.emit('star', cx + (Math.random() - 0.5) * 40, topY, 1);
        break;
    }
  }

  // ---------- Render ----------
  function render(dt) {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (!dirs[0].w || !S.bounds.w) return;

    const t = S.t;
    const size = spriteSize();
    const cx = localX();
    const baseY = localY();

    // Clip de animacion (p.ej. jugar videojuegos): reemplaza el render normal.
    if (S.clip) {
      S.clip.t += dt;
      if (S.clip.t >= S.clip.c.dur) { S.clip = null; setState('idle'); }
      else {
        const c = S.clip.c;
        ensureClipMetrics(c);
        const total = c.frames.length;
        let fi;
        if (c.phases) {
          // Reproduce cada fase (rango de frames) en bucle durante dur/nfases.
          // Ej. ejercicio: primero repite los 4 de arriba, luego los 4 de abajo.
          const pdur = c.dur / c.phases.length;
          const pi = Math.min(c.phases.length - 1, Math.floor(S.clip.t / pdur));
          const [s, e] = c.phases[pi];
          fi = s + (Math.floor((S.clip.t - pi * pdur) * c.fps) % (e - s));
        } else {
          const raw = Math.floor(S.clip.t * c.fps);
          if (raw < total) fi = raw;               // intro completa una vez
          else if (c.loopFrom != null) fi = c.loopFrom + ((raw - total) % (total - c.loopFrom));
          else fi = raw % total;
        }
        let fr = c.frames[fi]; if (!fr.w) fr = c.frames[0];
        // Escala por el PERSONAJE para conservar su tamaño. 'fixedCharH' fija la
        // altura de referencia (útil si no hay pose erguida en el clip, p.ej. suelo).
        const sc = (size * (c.scale || 1)) / (c.fixedCharH || c.charH || fr.h);
        const dW = fr.w * sc, dH = fr.h * sc;
        const drawX = cx - (c.charCX || fr.w / 2) * sc; // ancla al personaje en cx
        ctx.drawImage(fr.img, drawX, baseY - dH, dW, dH);
        lastDraw = { x: drawX, y: baseY - dH, scale: sc, flip: false, drawW: dW, drawH: dH, alpha: fr.alpha, iw: fr.w, ih: fr.h };
        if (c.emit && Math.random() < dt * 1.2) particles.emit(c.emit, cx + dW * 0.12, baseY - dH * 0.62, 1);
        particles.update(dt);
        particles.draw(ctx);
        if (bubbleVisible) { bubbleEl.style.left = cx + 'px'; bubbleEl.style.top = Math.max(2, baseY - dH - 22) + 'px'; }
        return;
      }
    }

    let sx = 1, sy = 1, tilt = 0, yOff = 0;
    const breath = Math.sin(t * 2.2);

    switch (S.state) {
      case 'idle':
        sy = 1 + breath * 0.03; sx = 1 - breath * 0.02;
        tilt = Math.sin(t * 1.2) * 0.02; break;
      case 'walk': {
        const f = 9; const step = Math.abs(Math.sin(t * f));
        yOff = -step * size * 0.16; tilt = Math.sin(t * f) * 0.06 * S.face;
        sy = 1 + (1 - step) * 0.05; sx = 1 - (1 - step) * 0.04; break;
      }
      case 'eat': {
        const nod = Math.sin(t * 11);
        yOff = -Math.abs(nod) * size * 0.1; tilt = nod * 0.05;
        sy = 1 + nod * 0.04; sx = 1 - nod * 0.03; break;
      }
      case 'sleep': {
        const b = Math.sin(t * 1.1);
        sy = 1 + b * 0.05; sx = 1 - b * 0.04;
        tilt = 0.06 + Math.sin(t * 0.8) * 0.02; break;
      }
      case 'play': {
        const hop = Math.abs(Math.sin(t * 7));
        yOff = -hop * size * 0.4; sy = 1 + hop * 0.08; sx = 1 - hop * 0.06;
        tilt = Math.sin(t * 7) * 0.05; break;
      }
      case 'exercise': {
        const jump = Math.abs(Math.sin(t * 12));
        yOff = -jump * size * 0.22; tilt = Math.sin(t * 24) * 0.05;
        sy = 1 + jump * 0.06; sx = 1 - jump * 0.05; break;
      }
      case 'pet': {
        const w = Math.sin(t * 14); tilt = w * 0.07;
        sy = 1 + Math.abs(w) * 0.04; sx = 1 - Math.abs(w) * 0.03; break;
      }
      case 'drag': {
        tilt = Math.max(-0.4, Math.min(0.4, -S.vx * 0.002)) + Math.sin(t * 6) * 0.04;
        sy = 1.05; sx = 0.97; break;
      }
    }

    // Parpadeo
    S.lastBlink += dt;
    if (S.lastBlink > S.blinkAt) {
      if (S.lastBlink < S.blinkAt + 0.12) sy *= 0.9;
      else { S.lastBlink = 0; S.blinkAt = 1.8 + Math.random() * 3.5; }
    }

    // Direccion del frame (giro 360 como vuelta de 8 frames sobre su eje, o la
    // direccion de movimiento).
    let idx = S.dir;
    if (S.spin.active) {
      S.spin.t += dt;
      const total = S.spin.dur * S.spin.turns;
      const p = Math.min(1, S.spin.t / total);
      const angle = ((p * 360 * S.spin.turns) % 360 + 360) % 360;
      idx = Math.round(angle / 45) % 8;
      yOff += -Math.sin(p * Math.PI) * size * 0.2;
      if (p >= 1) S.spin.active = false;
    } else if (S.state === 'walk' || S.state === 'play' || S.state === 'drag') {
      const di = dirIndex(S.vx, S.vy);
      if (di !== null) { idx = di; S.dir = di; }
    } else if (S.state === 'eat' || S.state === 'sleep' || S.state === 'pet' || S.state === 'exercise') {
      idx = 0; // de frente para ver bien la animacion
    } else {
      idx = 0; S.dir = 0; // quieto (idle): mira al frente
    }

    let frame = dirs[idx];
    if (!frame || !frame.w) frame = dirs[0];
    const baseScale = size / frame.h;    // misma altura en todas las direcciones
    const drawW = frame.w * baseScale;
    const drawH = frame.h * baseScale;

    ctx.save();
    ctx.translate(cx, baseY + yOff - drawH / 2); // pivote en el centro
    ctx.rotate(tilt);
    ctx.scale(sx, sy);
    ctx.drawImage(frame.img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    lastDraw = {
      x: cx - drawW / 2, y: baseY - drawH, scale: baseScale, flip: false, drawW, drawH,
      alpha: frame.alpha, iw: frame.w, ih: frame.h,
    };

    emitForState(dt, cx, baseY - drawH);
    particles.update(dt);
    particles.draw(ctx);

    if (bubbleVisible) {
      bubbleEl.style.left = cx + 'px';
      bubbleEl.style.top = Math.max(2, baseY - drawH - 22) + 'px';
    }
  }

  // ---------- Bucle con cap de FPS ----------
  let lastTs = performance.now();
  let acc = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    const interval = 1000 / (settings.fps || 60);
    acc += ts - lastTs;
    lastTs = ts;
    if (acc < interval) return;
    const dt = Math.min(acc, 100) / 1000;
    acc = acc % interval;
    S.t += dt;
    updateState();
    updateLocomotion(dt);
    render(dt);
  }

  // ---------- Interaccion ----------
  let interactive = false;
  let menuOpen = false;
  let bubbleVisible = false;

  function evalInteractive(overSprite) {
    const want = overSprite || menuOpen || (down && down.moved);
    if (want !== interactive) { interactive = want; window.api.setInteractive(want); }
    bubbleVisible = overSprite || menuOpen;
    bubbleEl.classList.toggle('show', bubbleVisible);
  }

  let down = null; // { grabGX, grabGY, moved, sx, sy, lastGX }

  canvas.addEventListener('mousemove', (e) => {
    if (down) {
      const dist = Math.hypot(e.clientX - down.sx, e.clientY - down.sy);
      if (!down.moved && dist > 5) {
        down.moved = true;
        S.clip = null; // arrastrar interrumpe cualquier clip
        setState('drag');
        window.api.setDragState(true);
      }
      if (down.moved) {
        const gX = e.clientX + S.bounds.x;
        const gY = e.clientY + S.bounds.y;
        S.vx = (gX - (down.lastGX ?? gX)) * 25;
        S.vy = (gY - (down.lastGY ?? gY)) * 25;
        down.lastGX = gX; down.lastGY = gY;
        S.gx = gX - down.grabGX;
        S.gy = gY - down.grabGY;
      }
      return;
    }
    evalInteractive(spriteAlphaAt(e.clientX, e.clientY));
  });

  canvas.addEventListener('mouseleave', () => {
    if (!down && !menuOpen) evalInteractive(false);
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (!spriteAlphaAt(e.clientX, e.clientY)) return;
    hideMenu();
    down = {
      sx: e.clientX, sy: e.clientY,
      grabGX: (e.clientX + S.bounds.x) - S.gx,
      grabGY: (e.clientY + S.bounds.y) - S.gy,
      moved: false,
    };
  });

  window.addEventListener('mouseup', () => {
    if (!down) return;
    if (down.moved) {
      S.vx = 0;
      setState('idle');
      window.api.setDragState(false);
      window.api.savePos(S.gx, S.gy);
    } else {
      window.api.action('pet').then((s) => { if (s) { stats = s; updateBubble(); } });
      // 'pet:do' dispara la animacion de caricia.
    }
    down = null;
  });

  canvas.addEventListener('dblclick', (e) => {
    if (!spriteAlphaAt(e.clientX, e.clientY)) return;
    startSpin(2);
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!spriteAlphaAt(e.clientX, e.clientY)) return;
    showMenu(e.clientX, e.clientY);
  });

  function showMenu(x, y) {
    menuEl.style.left = Math.min(x, window.innerWidth - 170) + 'px';
    menuEl.style.top = Math.min(y, window.innerHeight - 250) + 'px';
    menuEl.classList.add('open');
    menuOpen = true;
    evalInteractive(true);
  }
  function hideMenu() {
    if (!menuOpen) return;
    menuEl.classList.remove('open');
    menuOpen = false;
    evalInteractive(false);
  }

  menuEl.addEventListener('click', (e) => {
    const item = e.target.closest('.item');
    if (!item) return;
    const act = item.dataset.act;
    hideMenu();
    if (act === 'notes') { window.api.openNotes(); return; }
    if (act === 'quit') { window.api.quit(); return; }
    if (act === 'spin') { startSpin(2); return; }
    if (act === 'bigger' || act === 'smaller') {
      const step = act === 'bigger' ? 0.25 : -0.25;
      const ns = Math.round(Math.max(0.75, Math.min(3.5, (settings.scale || 1.5) + step)) * 100) / 100;
      window.api.setSettings({ scale: ns }).then((s) => { if (s) applySettings(s); });
      return;
    }
    window.api.action(act).then((s) => { if (s) { stats = s; updateBubble(); } });
    // La animacion la dispara el eco 'pet:do' del proceso principal (un solo camino).
  });

  window.addEventListener('mousedown', (e) => {
    if (menuOpen && !menuEl.contains(e.target)) hideMenu();
  });

  function updateBubble() {
    bubbleEl.textContent =
      `❤ ${Math.round(stats.happiness)}  🍖 ${Math.round(stats.hunger)}  ⚡ ${Math.round(stats.energy)}`;
  }

  // ---------- IPC ----------
  window.api.onEnv((data) => {
    S.cursor = data.cursor;
    S.bounds = data.bounds;
    if (!S.placed) {
      // Primera posicion: usa la guardada o abajo-derecha del monitor actual.
      if (!S.gxFromSave) {
        S.gx = data.bounds.x + data.bounds.w * 0.82;
        S.gy = data.bounds.y + data.bounds.h * 0.85;
      }
      clampVertical();
      S.placed = true;
    }
    // Backup del arrastre entre monitores (cuando faltan eventos DOM).
    if (down && down.moved) {
      S.gx = S.cursor.x - down.grabGX;
      S.gy = S.cursor.y - down.grabGY;
    }
  });

  window.api.onAction((data) => {
    if (data.stats) { stats = data.stats; updateBubble(); }
    if (data.settings) applySettings(data.settings);
    if (data.action && ['feed', 'play', 'sleep', 'exercise', 'pet', 'spin'].includes(data.action)) {
      onActionAnim(data.action);
    }
  });

  window.api.onReact(() => {
    setState('play', 1600);
    startSpin(1);
    particles.emit('star', localX(), localY() - spriteSize(), 8);
  });

  window.api.onNotesChanged(() => {});
  window.api.onTelegramLinked(() => {});

  function applySettings(s) { settings = { ...settings, ...s }; clampVertical(); }

  // ---------- Init ----------
  async function init() {
    resize();
    const data = await window.api.getInit();
    if (data) {
      settings = { ...settings, ...data.settings };
      stats = data.stats || stats;
      if (data.savedPos && typeof data.savedPos.gx === 'number') {
        S.gx = data.savedPos.gx; S.gy = data.savedPos.gy; S.gxFromSave = true;
      }
      updateBubble();
    }
    requestAnimationFrame((ts) => { lastTs = ts; requestAnimationFrame(loop); });
  }
  init();
})();
