// Procesa sprites con transparencia:
//  - img.png  -> src/assets/pet.png        (icono de bandeja, vista frontal)
//  - Giro.png -> src/assets/dir0..dir7.png  (8 direcciones, hoja 4x2)
//
// La hoja tiene columnas de ancho IRREGULAR (los cuernos ensanchan unos sprites)
// y una etiqueta de texto bajo cada figura. Para recortar limpio usamos
// COMPONENTES CONECTADOS: quitamos el fondo, etiquetamos cada "isla" de pixeles
// y, por cada celda de la rejilla, tomamos la isla mas grande cuyo centro cae en
// esa celda (= el sprite), copiando SOLO sus pixeles. Asi no entran trozos del
// vecino, ni la etiqueta, ni se corta la tunica.
//
// Uso: npm run prepare-sprite
const path = require('path');
const fs = require('fs');
const Jimp = require('jimp');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'src', 'assets');

function bgColor(data, width, height) {
  const c = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]];
  let r = 0, g = 0, b = 0;
  for (const [x, y] of c) { const i = (y * width + x) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; }
  return [Math.round(r / 4), Math.round(g / 4), Math.round(b / 4)];
}

// Pone alfa 0 en el fondo conectado a los bordes.
function removeBackground(image, tol) {
  const { width, height, data } = image.bitmap;
  const [br, bg, bb] = bgColor(data, width, height);
  const visited = new Uint8Array(width * height);
  const stack = [];
  const isBg = (i) =>
    Math.abs(data[i] - br) <= tol && Math.abs(data[i + 1] - bg) <= tol && Math.abs(data[i + 2] - bb) <= tol;
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (visited[p]) return;
    if (isBg(p * 4)) { visited[p] = 1; stack.push(p); }
  };
  for (let x = 0; x < width; x++) { push(x, 0); push(x, height - 1); }
  for (let y = 0; y < height; y++) { push(0, y); push(width - 1, y); }
  while (stack.length) {
    const p = stack.pop();
    data[p * 4 + 3] = 0;
    const x = p % width, y = (p / width) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
}

// Etiqueta componentes conectados (8-conn) de pixeles opacos (alfa>16).
// Devuelve { labels:Int32Array, comps:[{id,area,minX,minY,maxX,maxY,cx,cy}] }.
function connectedComponents(image) {
  const { width, height, data } = image.bitmap;
  const labels = new Int32Array(width * height).fill(0);
  const comps = [];
  const stack = new Int32Array(width * height);
  let cur = 0;
  const opaque = (p) => data[p * 4 + 3] > 16;
  for (let p0 = 0; p0 < width * height; p0++) {
    if (labels[p0] || !opaque(p0)) continue;
    cur++;
    let sp = 0; stack[sp++] = p0; labels[p0] = cur;
    let area = 0, minX = width, minY = height, maxX = 0, maxY = 0, sumX = 0, sumY = 0;
    while (sp) {
      const p = stack[--sp];
      const x = p % width, y = (p / width) | 0;
      area++; sumX += x; sumY += y;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const np = ny * width + nx;
          if (!labels[np] && opaque(np)) { labels[np] = cur; stack[sp++] = np; }
        }
      }
    }
    comps.push({ id: cur, area, minX, minY, maxX, maxY, cx: sumX / area, cy: sumY / area });
  }
  return { labels, comps };
}

// Recorta una imagen de un solo sprite (fondo + bbox), sin tocar etiquetas.
function keyAndTrimSingle(image, tol) {
  removeBackground(image, tol);
  const { width, height, data } = image.bitmap;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 16) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return image;
  const pad = 2;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad);
  return image.crop(minX, minY, maxX - minX + 1, maxY - minY + 1);
}

// Corta una hoja de ANIMACION (cada celda es una escena con varios objetos) en
// n frames del mismo tamaño, alineados abajo-izquierda para que el bucle no salte.
function sliceAnimationSheet(sheet, colCut, rowCut, n, tol) {
  removeBackground(sheet, tol);
  const { width, data } = sheet.bitmap;
  const ncol = colCut.length - 1;
  const boxes = [];
  for (let i = 0; i < n; i++) {
    const col = i % ncol, row = Math.floor(i / ncol);
    const x0 = colCut[col], x1 = colCut[col + 1], y0 = rowCut[row], y1 = rowCut[row + 1];
    let minX = x1, minY = y1, maxX = x0 - 1, maxY = y0 - 1;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (data[(y * width + x) * 4 + 3] > 16) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    boxes.push(maxX < x0 ? null : { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 });
  }
  const commonW = Math.max(...boxes.map((b) => (b ? b.w : 0)));
  const commonH = Math.max(...boxes.map((b) => (b ? b.h : 0)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const b = boxes[i];
    const img = new Jimp(commonW, commonH, 0x00000000);
    if (b) {
      const od = img.bitmap.data;
      const offY = commonH - b.h; // alinear abajo (suelo)
      for (let y = b.minY; y <= b.maxY; y++) {
        for (let x = b.minX; x <= b.maxX; x++) {
          const sp = (y * width + x) * 4;
          if (data[sp + 3] <= 16) continue;
          const op = ((offY + (y - b.minY)) * commonW + (x - b.minX)) * 4; // alinear izquierda
          od[op] = data[sp]; od[op + 1] = data[sp + 1]; od[op + 2] = data[sp + 2]; od[op + 3] = data[sp + 3];
        }
      }
    }
    out.push(img);
  }
  return out;
}

// Como sliceAnimationSheet pero alinea por el PERSONAJE (centro-abajo), no por
// el recuadro de contenido. Necesario cuando no hay un objeto fijo (TV) y las
// marcas de efecto aparecen en distintos lados: asi el personaje no "baila".
// El personaje se detecta por filas "anchas" (umbral del conteo por fila),
// ignorando las marcas finas.
function sliceCharAnimationSheet(sheet, colCut, rowCut, n, tol) {
  removeBackground(sheet, tol);
  const { width, height, data } = sheet.bitmap;
  const ncol = colCut.length - 1;
  const cells = [];
  for (let i = 0; i < n; i++) {
    const col = i % ncol, row = Math.floor(i / ncol);
    const x0 = colCut[col], x1 = colCut[col + 1], y0 = rowCut[row], y1 = rowCut[row + 1];
    let minX = x1, minY = y1, maxX = x0 - 1, maxY = y0 - 1, maxC = 0;
    const rowCount = new Array(y1).fill(0);
    for (let y = y0; y < y1; y++) {
      let c = 0;
      for (let x = x0; x < x1; x++) {
        if (data[(y * width + x) * 4 + 3] > 16) {
          c++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
      rowCount[y] = c; if (c > maxC) maxC = c;
    }
    if (maxX < x0) { cells.push(null); continue; }
    const thr = maxC * 0.18; // filas del personaje (anchas); excluye marcas finas
    let cTop = y0, cBot = y1 - 1;
    for (let y = y0; y < y1; y++) { if (rowCount[y] > thr) { cTop = y; break; } }
    for (let y = y1 - 1; y >= y0; y--) { if (rowCount[y] > thr) { cBot = y; break; } }
    let sx = 0, cnt = 0;
    for (let y = cTop; y <= cBot; y++) for (let x = x0; x < x1; x++) if (data[(y * width + x) * 4 + 3] > 16) { sx += x; cnt++; }
    cells.push({ minX, minY, maxX, maxY, charCX: cnt ? sx / cnt : (x0 + x1) / 2, charBottom: cBot });
  }
  let L = 0, R = 0, U = 0, D = 0;
  for (const c of cells) {
    if (!c) continue;
    L = Math.max(L, c.charCX - c.minX); R = Math.max(R, c.maxX - c.charCX);
    U = Math.max(U, c.charBottom - c.minY); D = Math.max(D, c.maxY - c.charBottom);
  }
  L = Math.ceil(L); R = Math.ceil(R); U = Math.ceil(U); D = Math.ceil(D);
  const AX = L, canvasW = L + R + 1, anchorRow = U, canvasH = U + D + 1;
  const out = [];
  for (const c of cells) {
    const img = new Jimp(canvasW, canvasH, 0x00000000);
    if (c) {
      const od = img.bitmap.data;
      for (let y = c.minY; y <= c.maxY; y++) {
        for (let x = c.minX; x <= c.maxX; x++) {
          const sp = (y * width + x) * 4;
          if (data[sp + 3] <= 16) continue;
          const ox = Math.round(AX + (x - c.charCX)), oy = Math.round(anchorRow + (y - c.charBottom));
          if (ox < 0 || oy < 0 || ox >= canvasW || oy >= canvasH) continue;
          const op = (oy * canvasW + ox) * 4;
          od[op] = data[sp]; od[op + 1] = data[sp + 1]; od[op + 2] = data[sp + 2]; od[op + 3] = data[sp + 3];
        }
      }
    }
    out.push(img);
  }
  return out;
}

// Como sliceCharAnimationSheet pero usa COMPONENTES CONECTADOS: asigna cada
// figura a la celda de su centroide (rejilla uniforme) y enmascara SOLO al
// personaje (componente mayor). Robusto cuando las poses son anchas y se tocan
// entre columnas (p.ej. dormir tumbado). Descarta marcas sueltas (Zzz, corazones).
function sliceCharCCAnimationSheet(sheet, cols, rows, n, tol) {
  removeBackground(sheet, tol);
  const { width, height, data } = sheet.bitmap;
  const { labels, comps } = connectedComponents(sheet);
  const cellW = width / cols, cellH = height / rows;
  const cells = new Array(n).fill(null);
  for (const c of comps) {
    if (c.area < 400) continue; // ignora motas/marcas pequeñas
    const col = Math.min(cols - 1, Math.floor(c.cx / cellW));
    const row = Math.min(rows - 1, Math.floor(c.cy / cellH));
    const i = row * cols + col;
    if (i < 0 || i >= n) continue;
    if (!cells[i] || c.area > cells[i].area) cells[i] = c;
  }
  let L = 0, R = 0, U = 0;
  for (const c of cells) {
    if (!c) continue;
    const cx = (c.minX + c.maxX) / 2;
    L = Math.max(L, cx - c.minX); R = Math.max(R, c.maxX - cx);
    U = Math.max(U, c.maxY - c.minY);
  }
  L = Math.ceil(L); R = Math.ceil(R); U = Math.ceil(U);
  const AX = L, canvasW = L + R + 1, anchorRow = U, canvasH = U + 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = cells[i];
    const img = new Jimp(canvasW, canvasH, 0x00000000);
    if (c) {
      const od = img.bitmap.data;
      const cx = (c.minX + c.maxX) / 2;
      for (let y = c.minY; y <= c.maxY; y++) {
        for (let x = c.minX; x <= c.maxX; x++) {
          const p = y * width + x;
          if (labels[p] !== c.id) continue; // solo el personaje
          const sp = p * 4;
          const ox = Math.round(AX + (x - cx)), oy = Math.round(anchorRow + (y - c.maxY));
          if (ox < 0 || oy < 0 || ox >= canvasW || oy >= canvasH) continue;
          const op = (oy * canvasW + ox) * 4;
          od[op] = data[sp]; od[op + 1] = data[sp + 1]; od[op + 2] = data[sp + 2]; od[op + 3] = data[sp + 3];
        }
      }
    }
    out.push(img);
  }
  return out;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Icono de bandeja.
  if (fs.existsSync(path.join(ROOT, 'img.png'))) {
    const front = await Jimp.read(path.join(ROOT, 'img.png'));
    keyAndTrimSingle(front, 28);
    await front.writeAsync(path.join(OUT_DIR, 'pet.png'));
    console.log(`img.png -> src/assets/pet.png (${front.bitmap.width}x${front.bitmap.height})`);
  }

  const giroPath = path.join(ROOT, 'Giro.png');
  if (!fs.existsSync(giroPath)) { console.warn('(omitido) no existe Giro.png'); return; }

  const sheet = await Jimp.read(giroPath);
  removeBackground(sheet, 30);
  const { width, height } = sheet.bitmap;
  const { labels, comps } = connectedComponents(sheet);

  const cols = 4, rows = 2;
  const cellW = width / cols, cellH = height / rows;
  const sdata = sheet.bitmap.data;

  for (let i = 0; i < 8; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const x0 = col * cellW, x1 = (col + 1) * cellW;
    const y0 = row * cellH, y1 = (row + 1) * cellH;
    // isla mas grande cuyo centroide cae en la celda
    let best = null;
    for (const c of comps) {
      if (c.cx >= x0 && c.cx < x1 && c.cy >= y0 && c.cy < y1) {
        if (!best || c.area > best.area) best = c;
      }
    }
    if (!best) { console.warn(`celda ${i}: sin componente`); continue; }

    const w = best.maxX - best.minX + 1, h = best.maxY - best.minY + 1;
    const out = new Jimp(w, h, 0x00000000);
    const odata = out.bitmap.data;
    for (let y = best.minY; y <= best.maxY; y++) {
      for (let x = best.minX; x <= best.maxX; x++) {
        const p = y * width + x;
        if (labels[p] !== best.id) continue;
        const si = p * 4, oi = ((y - best.minY) * w + (x - best.minX)) * 4;
        odata[oi] = sdata[si]; odata[oi + 1] = sdata[si + 1];
        odata[oi + 2] = sdata[si + 2]; odata[oi + 3] = sdata[si + 3];
      }
    }
    await out.writeAsync(path.join(OUT_DIR, `dir${i}.png`));
    console.log(`Giro[${i}] -> src/assets/dir${i}.png (${w}x${h}) area=${best.area}`);
  }

  // Animacion "jugar videojuegos" (hoja 4x2).
  const juegoPath = path.join(ROOT, 'juego1.png');
  if (fs.existsSync(juegoPath)) {
    const js = await Jimp.read(juegoPath);
    const frames = sliceAnimationSheet(js, [0, 309, 622, 922, 1254], [0, 613, 1254], 8, 24);
    for (let i = 0; i < frames.length; i++) {
      await frames[i].writeAsync(path.join(OUT_DIR, `game${i}.png`));
    }
    console.log(`juego1.png -> src/assets/game0..7.png (${frames[0].bitmap.width}x${frames[0].bitmap.height})`);
  }

  // Animacion "comer" (hoja 4x2, sin objeto fijo -> alinear por el personaje).
  const comerPath = path.join(ROOT, 'Comiendo1.png');
  if (fs.existsSync(comerPath)) {
    const cs = await Jimp.read(comerPath);
    const frames = sliceCharAnimationSheet(cs, [0, 328, 625, 934, 1254], [0, 619, 1254], 8, 24);
    for (let i = 0; i < frames.length; i++) {
      await frames[i].writeAsync(path.join(OUT_DIR, `eat${i}.png`));
    }
    console.log(`Comiendo1.png -> src/assets/eat0..7.png (${frames[0].bitmap.width}x${frames[0].bitmap.height})`);
  }

  // Animacion "comer" 2 (pizza), misma estructura que Comiendo1.
  const comer2Path = path.join(ROOT, 'Comiendo2.png');
  if (fs.existsSync(comer2Path)) {
    const cs = await Jimp.read(comer2Path);
    const frames = sliceCharAnimationSheet(cs, [0, 314, 622, 936, 1254], [0, 633, 1254], 8, 24);
    for (let i = 0; i < frames.length; i++) {
      await frames[i].writeAsync(path.join(OUT_DIR, `pizza${i}.png`));
    }
    console.log(`Comiendo2.png -> src/assets/pizza0..7.png (${frames[0].bitmap.width}x${frames[0].bitmap.height})`);
  }

  // Animacion "dormir" (poses anchas tumbadas -> componentes conectados).
  const dormirPath = path.join(ROOT, 'dormir1.png');
  if (fs.existsSync(dormirPath)) {
    const ds = await Jimp.read(dormirPath);
    const frames = sliceCharCCAnimationSheet(ds, 4, 2, 8, 24);
    for (let i = 0; i < frames.length; i++) {
      await frames[i].writeAsync(path.join(OUT_DIR, `sleep${i}.png`));
    }
    console.log(`dormir1.png -> src/assets/sleep0..7.png (${frames[0].bitmap.width}x${frames[0].bitmap.height})`);
  }

  // Ejercicio: pesas (poses anchas con barra) y suelo (flexiones/abdominales).
  const exSheets = [
    { src: 'ejercicio1.png', prefix: 'wgt' },
    { src: 'ejercicio2.png', prefix: 'flr' },
  ];
  for (const ex of exSheets) {
    const p = path.join(ROOT, ex.src);
    if (!fs.existsSync(p)) continue;
    const sh = await Jimp.read(p);
    const frames = sliceCharCCAnimationSheet(sh, 4, 2, 8, 24);
    for (let i = 0; i < frames.length; i++) await frames[i].writeAsync(path.join(OUT_DIR, `${ex.prefix}${i}.png`));
    console.log(`${ex.src} -> src/assets/${ex.prefix}0..7.png (${frames[0].bitmap.width}x${frames[0].bitmap.height})`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
