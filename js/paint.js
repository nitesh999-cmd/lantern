/*
 * Lantern: painting the sky. Reads the world and draws it; never changes it.
 * Everything is drawn in sky units (the sky is 720 tall) and scaled to the window.
 */
(function (root) {
  'use strict';

  const rules = root.Lantern.world;
  const H = rules.H;
  const MIN_W = 960; // narrower windows shrink the sky instead of cropping it
  const MIN_W_UPRIGHT = 600; // a phone held upright sees a shorter stretch of sky, drawn larger
  const TAU = Math.PI * 2;
  const STAR_WRAP = 2600;
  const MIST_WRAP = 3200;

  const SKY = [[0, '#12143a'], [0.4, '#25265a'], [0.68, '#4b3f78'], [0.86, '#8a6190'], [1, '#cf9a8f']];
  const FAR_HILLS = '#4a3c74';
  const NEAR_HILLS = '#262353';
  const BELLY = [[0, 'rgba(27,28,60,0.9)'], [0.6, 'rgba(27,28,60,0.7)'], [1, 'rgba(27,28,60,0)']];
  const CLOUD_TOP = [[0, '#8789b8'], [0.45, '#5c608f'], [0.8, 'rgba(70,73,118,0.8)'], [1, 'rgba(70,73,118,0)']];
  const SPARKS = {
    star: { count: 8, speed: 120, rise: -20, life: 0.6, size: 2.2, tint: '255,244,200' },
    cleared: { count: 18, speed: 90, rise: -50, life: 1, size: 3, tint: '226,220,255' },
    hit: { count: 12, speed: 150, rise: 30, life: 0.7, size: 2.4, tint: '160,170,230' },
    blast: { count: 28, speed: 300, rise: -10, life: 0.9, size: 3.2, tint: '255,236,180' },
  };

  const wrap = (x, span) => ((x % span) + span) % span;

  /** The far-off stars and mist never change, so they are laid out once from a fixed seed. */
  function makeBackdrop() {
    let state = 20261201;
    const next = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    return {
      stars: Array.from({ length: 120 }, () => ({
        x: next() * STAR_WRAP, y: next() * 540, size: 0.5 + next() * 1.1, glow: 0.25 + next() * 0.55, phase: next() * TAU,
      })),
      mist: Array.from({ length: 6 }, () => ({
        x: next() * MIST_WRAP, y: 180 + next() * 380, wide: 420 + next() * 380, tall: 26 + next() * 30, glow: 0.05 + next() * 0.05,
      })),
    };
  }

  function glow(ctx, x, y, r, stops, focus) {
    const from = focus || { x, y, r: 0 };
    const gradient = ctx.createRadialGradient(from.x, from.y, from.r, x, y, r);
    stops.forEach(([at, colour]) => gradient.addColorStop(at, colour));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  function drawSky(ctx, view) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, view.cssH);
    SKY.forEach(([at, colour]) => sky.addColorStop(at, colour));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, view.cssW, view.cssH);
    ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, 0, view.dpr * view.top);
  }

  function drawBackdrop(ctx, backdrop, scene, clock, calm) {
    ctx.fillStyle = '#f4f0ff';
    for (const star of backdrop.stars) {
      const x = wrap(star.x - scene.distance * 0.02, STAR_WRAP);
      if (x > scene.w + 4) continue;
      ctx.globalAlpha = star.glow * (calm ? 1 : 0.75 + 0.25 * Math.sin(clock * 1.3 + star.phase));
      ctx.beginPath();
      ctx.arc(x, star.y, star.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const moonX = scene.w * 0.89;
    glow(ctx, moonX, 104, 150, [[0, 'rgba(246,236,214,0.16)'], [1, 'rgba(246,236,214,0)']]);
    glow(ctx, moonX, 104, 30, [[0, '#fffaf0'], [0.9, '#f1e3c6'], [1, 'rgba(241,227,198,0)']]);

    for (const band of backdrop.mist) {
      const x = wrap(band.x - scene.distance * 0.1, MIST_WRAP) - band.wide;
      if (x - band.wide > scene.w) continue;
      ctx.save();
      ctx.translate(x, band.y);
      ctx.scale(1, band.tall / band.wide);
      glow(ctx, 0, 0, band.wide, [[0, `rgba(190,184,232,${band.glow})`], [1, 'rgba(190,184,232,0)']]);
      ctx.restore();
    }
  }

  function drawRidge(ctx, scene, view, base, swell, shift, colour) {
    const bottom = H + view.top / view.scale + 2;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, bottom);
    for (let x = 0; x <= scene.w + 24; x += 24) {
      const along = x + shift;
      ctx.lineTo(x, base - swell * (0.6 * Math.sin(along * 0.0041) + 0.4 * Math.sin(along * 0.0113 + 1.3)));
    }
    ctx.lineTo(scene.w + 24, bottom);
    ctx.closePath();
    ctx.fill();
  }

  function drawStar(ctx, star, clock, calm) {
    const beat = calm ? 1 : 1 + 0.08 * Math.sin(clock * 3 + star.phase);
    const turn = calm ? 0 : 0.12 * Math.sin(clock * 1.1 + star.phase);
    glow(ctx, star.x, star.y, 30 * beat, [[0, 'rgba(255,236,170,0.5)'], [1, 'rgba(255,236,170,0)']]);
    ctx.fillStyle = '#fff6d2';
    ctx.beginPath();
    for (let point = 0; point <= 4; point += 1) {
      const angle = turn + (point * TAU) / 4 - Math.PI / 2;
      const tipX = star.x + Math.cos(angle) * 13 * beat;
      const tipY = star.y + Math.sin(angle) * 13 * beat;
      if (point === 0) {
        ctx.moveTo(tipX, tipY);
      } else {
        const waist = angle - TAU / 8;
        ctx.quadraticCurveTo(star.x + Math.cos(waist) * 3.6, star.y + Math.sin(waist) * 3.6, tipX, tipY);
      }
    }
    ctx.closePath();
    ctx.fill();
  }

  /** A soft double flicker every few seconds, timed differently for each cloud. */
  function flicker(seconds) {
    const beat = seconds % 5.2;
    if (beat < 0.09) return 1;
    return beat > 0.16 && beat < 0.24 ? 0.6 : 0;
  }

  function drawCloud(ctx, cloud, clock, calm) {
    const fade = Math.max(0, cloud.fade);
    const spread = 1 + (1 - fade) * 0.5;
    ctx.globalAlpha = fade;
    for (const lobe of cloud.lobes) {
      glow(ctx, cloud.x + lobe.dx * spread, cloud.y + lobe.dy * spread + lobe.r * 0.24, lobe.r * 1.06, BELLY);
    }
    for (const lobe of cloud.lobes) {
      const x = cloud.x + lobe.dx * spread;
      const y = cloud.y + lobe.dy * spread - lobe.r * 0.1;
      glow(ctx, x, y, lobe.r * 0.96, CLOUD_TOP, { x: x - lobe.r * 0.2, y: y - lobe.r * 0.38, r: lobe.r * 0.05 });
    }
    const flash = calm || cloud.state !== 'drifting' ? 0 : flicker(clock + cloud.flash);
    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, cloud.x, cloud.y, cloud.r * 0.8, [[0, `rgba(205,218,255,${0.3 * flash})`], [1, 'rgba(205,218,255,0)']]);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }

  function drawPulse(ctx, pulse) {
    const left = 1 - pulse.r / pulse.reach;
    ctx.beginPath();
    ctx.arc(pulse.x, pulse.y, pulse.r, 0, TAU);
    ctx.lineWidth = pulse.big ? 46 : 16;
    ctx.strokeStyle = `rgba(255,240,200,${0.25 * left})`;
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = `rgba(255,246,220,${0.9 * left})`;
    ctx.stroke();
  }

  function lanternShape(ctx) {
    ctx.beginPath();
    ctx.moveTo(-15, 30);
    ctx.bezierCurveTo(-24, 12, -31, -8, -25, -22);
    ctx.bezierCurveTo(-20, -35, 20, -35, 25, -22);
    ctx.bezierCurveTo(31, -8, 24, 12, 15, 30);
    ctx.closePath();
  }

  function drawLanternBody(ctx, lit, flick) {
    ctx.strokeStyle = 'rgba(251,241,220,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 33);
    ctx.quadraticCurveTo(3, 41, -1, 48);
    ctx.stroke();

    const paper = ctx.createLinearGradient(0, -34, 0, 32);
    const colours = lit > 0 ? ['#ef8f5c', '#ffbe76', '#ffeab4'] : ['#5b4a6e', '#6a5879', '#7a6887'];
    colours.forEach((colour, i) => paper.addColorStop(i / 2, colour));
    lanternShape(ctx);
    ctx.fillStyle = paper;
    ctx.fill();
    if (lit > 0 && lit < 1) {
      ctx.fillStyle = `rgba(52,38,84,${(1 - lit) * 0.42})`;
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(140,66,40,0.22)';
    for (const rib of [-0.5, 0, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(rib * 30, 29);
      ctx.quadraticCurveTo(rib * 58, -4, rib * 34, -31);
      ctx.stroke();
    }
    ctx.fillStyle = '#6a3a2c';
    ctx.beginPath();
    ctx.roundRect(-16, 28, 32, 5, 2);
    ctx.fill();
    if (lit > 0) {
      glow(ctx, 0, 20, 15 * flick, [[0, 'rgba(255,252,235,0.95)'], [0.5, 'rgba(255,226,150,0.55)'], [1, 'rgba(255,200,120,0)']]);
    }
  }

  function drawLantern(ctx, scene, clock, look) {
    const lantern = scene.lantern;
    const lit = lantern.flame / rules.FLAMES;
    const flick = look.calm ? 1 : 0.94 + 0.06 * Math.sin(clock * 9.1) * Math.sin(clock * 5.3 + 1);
    const flare = lantern.flare || 0;
    if (flare > 0) {
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, lantern.x, lantern.y, 420 + 260 * (1 - flare), [
        [0, `rgba(255,244,214,${0.85 * flare})`],
        [0.35, `rgba(255,210,140,${0.4 * flare})`],
        [1, 'rgba(255,190,120,0)'],
      ]);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (lit > 0) {
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, lantern.x, lantern.y + 6, 190 * (0.5 + 0.5 * lit) * flick, [
        [0, `rgba(255,186,110,${0.42 * lit + 0.1})`],
        [0.4, `rgba(255,160,90,${0.14 * lit + 0.03})`],
        [1, 'rgba(255,150,80,0)'],
      ]);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.save();
    ctx.translate(lantern.x, lantern.y);
    ctx.rotate(Math.max(-0.16, Math.min(0.16, lantern.vy / 900)));
    ctx.globalAlpha = lantern.shield > 0 && !look.calm ? 0.6 + 0.4 * Math.sin(clock * 22) : 1;
    drawLanternBody(ctx, lit, flick);
    ctx.restore();

    if (look.ring && lit > 0) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgba(255,240,200,${scene.pulseCharge >= 1 ? 0.3 : 0.55})`;
      ctx.beginPath();
      ctx.arc(lantern.x, lantern.y, 47, -Math.PI / 2, -Math.PI / 2 + TAU * scene.pulseCharge);
      ctx.stroke();
    }
  }

  function burst(event, calm) {
    const kind = SPARKS[event.type];
    if (!kind) return [];
    return Array.from({ length: calm ? Math.ceil(kind.count / 3) : kind.count }, () => {
      const angle = Math.random() * TAU;
      const speed = kind.speed * (0.4 + Math.random() * 0.6);
      return {
        x: event.x, y: event.y, age: 0, tint: kind.tint,
        vx: Math.cos(angle) * speed - 90,
        vy: Math.sin(angle) * speed + kind.rise,
        life: kind.life * (0.6 + Math.random() * 0.4),
        size: kind.size * (0.6 + Math.random() * 0.6),
      };
    });
  }

  function drawSparks(ctx, sparks) {
    for (const spark of sparks) {
      const left = 1 - spark.age / spark.life;
      glow(ctx, spark.x, spark.y, spark.size * 2.4, [[0, `rgba(${spark.tint},${0.9 * left})`], [1, `rgba(${spark.tint},0)`]]);
    }
  }

  function drawVeils(ctx, view, chill, dim, flare) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (flare > 0) {
      ctx.fillStyle = `rgba(255,238,200,${0.3 * flare * flare})`;
      ctx.fillRect(0, 0, view.cssW, view.cssH);
    }
    if (chill > 0) {
      const far = Math.hypot(view.cssW, view.cssH) / 2;
      const cold = ctx.createRadialGradient(view.cssW / 2, view.cssH / 2, far * 0.35, view.cssW / 2, view.cssH / 2, far);
      cold.addColorStop(0, 'rgba(70,84,170,0)');
      cold.addColorStop(1, `rgba(70,84,170,${0.42 * chill})`);
      ctx.fillStyle = cold;
      ctx.fillRect(0, 0, view.cssW, view.cssH);
    }
    if (dim > 0) {
      ctx.fillStyle = `rgba(18,20,58,${0.5 * dim})`;
      ctx.fillRect(0, 0, view.cssW, view.cssH);
    }
  }

  /** @param {HTMLCanvasElement} canvas */
  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const backdrop = makeBackdrop();
    let view = { cssW: 1, cssH: 1, dpr: 1, scale: 1, top: 0, w: MIN_W };
    let sparks = [];
    let chill = 0;

    /** Matches the canvas to the window. Returns the width of the sky in sky units and whether it is upright. */
    function fit() {
      const cssW = canvas.clientWidth || root.innerWidth || MIN_W;
      const cssH = canvas.clientHeight || root.innerHeight || H;
      const dpr = Math.min(root.devicePixelRatio || 1, 2);
      const portrait = cssH > cssW;
      const scale = Math.min(cssH / H, cssW / (portrait ? MIN_W_UPRIGHT : MIN_W));
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      view = { cssW, cssH, dpr, scale, top: (cssH - H * scale) / 2, w: cssW / scale };
      return { w: view.w, portrait };
    }

    /** Turns what just happened in the world into sparks and a cool flash. */
    function react(events, calm) {
      sparks = [...sparks, ...events.flatMap((event) => burst(event, calm))];
      if (events.some((event) => event.type === 'hit')) chill = 1;
    }

    function frame(scene, clock, dt, look) {
      sparks = sparks
        .map((spark) => ({ ...spark, x: spark.x + spark.vx * dt, y: spark.y + spark.vy * dt, age: spark.age + dt }))
        .filter((spark) => spark.age < spark.life);
      chill = Math.max(0, chill - dt * 1.6);

      drawSky(ctx, view);
      drawBackdrop(ctx, backdrop, scene, clock, look.calm);
      drawRidge(ctx, scene, view, 642, 26, scene.distance * 0.12, FAR_HILLS);
      drawRidge(ctx, scene, view, 686, 18, scene.distance * 0.3 + 400, NEAR_HILLS);
      scene.stars.forEach((star) => drawStar(ctx, star, clock, look.calm));
      scene.clouds.forEach((cloud) => drawCloud(ctx, cloud, clock, look.calm));
      scene.pulses.forEach((pulse) => drawPulse(ctx, pulse));
      drawLantern(ctx, scene, clock, look);
      drawSparks(ctx, sparks);
      drawVeils(ctx, view, chill, look.dim, look.calm ? 0 : scene.lantern.flare || 0);
    }

    return { fit, react, frame };
  }

  root.Lantern.paint = Object.freeze({ create });
})(self);
