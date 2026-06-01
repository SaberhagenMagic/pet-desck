// Sistema de particulas para reacciones de la mascota.
// Tipos: heart (caricia), zzz (dormir), food (comer), sweat (ejercicio), star (jugar).
(function () {
  class Particle {
    constructor(type, x, y) {
      this.type = type;
      this.x = x;
      this.y = y;
      this.life = 1; // 1 -> 0
      const r = (a, b) => a + Math.random() * (b - a);
      switch (type) {
        case 'heart':
          this.vx = r(-12, 12); this.vy = r(-46, -28);
          this.size = r(10, 16); this.decay = r(0.55, 0.8); this.emoji = '❤';
          break;
        case 'zzz':
          this.vx = r(6, 14); this.vy = r(-22, -14);
          this.size = r(12, 20); this.decay = r(0.3, 0.45); this.emoji = 'z';
          break;
        case 'food':
          this.vx = r(-30, 30); this.vy = r(-10, 10);
          this.size = r(8, 12); this.decay = r(0.9, 1.3); this.emoji = '🍖';
          break;
        case 'sweat':
          this.vx = r(-20, 20); this.vy = r(-30, -10);
          this.size = r(8, 12); this.decay = r(0.9, 1.3); this.emoji = '💧';
          break;
        case 'star':
        default:
          this.vx = r(-26, 26); this.vy = r(-40, -18);
          this.size = r(10, 16); this.decay = r(0.7, 1.0); this.emoji = '✨';
          break;
      }
    }

    update(dt) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.vy += 30 * dt; // ligera gravedad
      this.life -= this.decay * dt;
      return this.life > 0;
    }

    draw(ctx) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, this.life));
      ctx.font = `${this.size}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.emoji, this.x, this.y);
      ctx.restore();
    }
  }

  class Particles {
    constructor() { this.items = []; }

    emit(type, x, y, count = 1) {
      for (let i = 0; i < count; i++) this.items.push(new Particle(type, x, y));
      if (this.items.length > 120) this.items.splice(0, this.items.length - 120);
    }

    update(dt) {
      this.items = this.items.filter((p) => p.update(dt));
    }

    draw(ctx) {
      for (const p of this.items) p.draw(ctx);
    }
  }

  window.Particles = Particles;
})();
