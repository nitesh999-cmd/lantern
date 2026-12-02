/*
 * Lantern: the rules of the sky. One pure function, step(), moves the whole world forward.
 * It never changes the world it is given, so it can be tested under `node --test`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Lantern = root.Lantern || {};
    root.Lantern.world = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The sky is always 720 units tall; its width follows the window.
  const H = 720;
  const CEILING = 52;
  const FLOOR = 610;
  const MAX_STEP = 0.05;

  // Lantern.
  const FLAMES = 3;
  const GRAVITY = 380;
  const LIFT_POWER = 900;
  const DRAG = 2.4;
  const LIFT_EASE = 0.08;
  const LANTERN_R = 24;
  const SHIELD_TIME = 1.8;

  // Stars.
  const STAR_REACH = 43;
  const STAR_TOP = 70;
  const STAR_BOTTOM = 590;
  const ARC_CHANCE = 0.3;

  // Storm clouds.
  const CALM_START = 4;
  const CLOUD_TOP = 80;
  const CLOUD_BOTTOM = 600;
  const ENTRY_ZONE = 320;
  const CLOUD_GAP = 230;
  const LOBE_BITE = 0.78; // cloud edges are soft, so only the dense middle counts as a touch
  const CLEAR_TIME = 0.55;
  const RETRY = 0.4;
  const TRIES = 6;

  // Light pulse.
  const PULSE_RECHARGE = 2.2;
  const PULSE_SPEED = 900;
  const PULSE_REACH = 460;

  // Word play: the lantern moves on a grid of rows and columns. A spoken direction moves it one step at once
  // and then keeps it going that way, a step at a time, until "stop", another direction or the edge of the sky.
  const ROWS = 7;
  const COLS = 5;
  const START_ROW = 3;
  const START_COL = 1;
  const STEP_EASE = 0.08; // seconds; short, so a spoken move is nearly done within a fifth of a second
  const STEP_EVERY = 0.6; // seconds between steps while the lantern keeps going
  const DIRECTIONS = Object.freeze(['up', 'down', 'left', 'right']);

  // The blast: clears the whole sky. Earned with stars, in word play only.
  const BLAST_EVERY = 10;
  const BLAST_MAX = 3;
  const BLAST_SPEED = 1500;
  const FLARE_TIME = 0.9;

  // How the sky gets busier.
  const BUSY_TIME = 90;
  const SPEED = [150, 235];
  const CLOUD_EVERY = [3.4, 1.15];
  const STAR_EVERY = [1.35, 0.9];
  const CLOUD_DRIFT = [5, 24];

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const lerp = (range, t) => range[0] + (range[1] - range[0]) * t;
  const lanternX = (w) => Math.max(170, w * 0.24);
  const rowY = (row) => CEILING + (row * (FLOOR - CEILING)) / (ROWS - 1);
  const colX = (col, w) => w * (0.14 + col * 0.12);

  /** A small seeded random source, so a flight can be replayed exactly. */
  function dice(seed) {
    let state = seed >>> 0;
    const roll = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return { roll, between: (low, high) => low + (high - low) * roll(), seed: () => state };
  }

  /** 0 at take-off, creeping towards 1 over a few minutes. */
  const busyness = (time) => 1 - Math.exp(-Math.max(0, time) / BUSY_TIME);
  const scrollSpeed = (time) => lerp(SPEED, busyness(time));

  /** @param {{w: number, seed: number, control?: string}} options control "steps" is word play */
  function createWorld({ w, seed, control }) {
    const steps = control === 'steps';
    const place = steps
      ? { x: colX(START_COL, w), y: rowY(START_ROW), row: START_ROW, col: START_COL, heading: null, stepIn: 0 }
      : { x: lanternX(w), y: H * 0.45 };
    return {
      control: steps ? 'steps' : 'float',
      blasts: 0,
      w,
      h: H,
      time: 0,
      distance: 0,
      seed: seed >>> 0 || 1,
      lantern: { ...place, vy: 0, lift: 0, flame: FLAMES, shield: 0, flare: 0 },
      stars: [],
      clouds: [],
      pulses: [],
      score: 0,
      pulseCharge: 1,
      nextStar: 1.2,
      nextCloud: CALM_START,
      nextId: 1,
      tally: { stars: 0, clouds: 0 },
      over: false,
      overTime: 0,
      events: [],
    };
  }

  function moveLantern(lantern, wantedLift, w, dt) {
    const lift = lantern.lift + (clamp(wantedLift, 0, 1) - lantern.lift) * (1 - Math.exp(-dt / LIFT_EASE));
    const speed = (lantern.vy + (GRAVITY - lift * LIFT_POWER) * dt) * Math.exp(-DRAG * dt);
    const y = clamp(lantern.y + speed * dt, CEILING, FLOOR);
    const resting = (y === CEILING && speed < 0) || (y === FLOOR && speed > 0);
    return { ...lantern, x: lanternX(w), y, vy: resting ? 0 : speed, lift, shield: Math.max(0, lantern.shield - dt) };
  }

  const shifted = (lantern, move) => {
    if (move === 'up') return { ...lantern, row: Math.max(0, lantern.row - 1) };
    if (move === 'down') return { ...lantern, row: Math.min(ROWS - 1, lantern.row + 1) };
    if (move === 'left') return { ...lantern, col: Math.max(0, lantern.col - 1) };
    return move === 'right' ? { ...lantern, col: Math.min(COLS - 1, lantern.col + 1) } : lantern;
  };

  /** After a step that way, keep going only if there is still sky ahead. */
  function headed(lantern, direction) {
    const ahead = shifted(lantern, direction);
    const hasRoom = ahead.row !== lantern.row || ahead.col !== lantern.col;
    return { ...lantern, heading: hasRoom ? direction : null };
  }

  /** One spoken word: "stop" holds the lantern; a direction moves it one step now and keeps it going. */
  function told(lantern, word) {
    if (word === 'stop') return { ...lantern, heading: null };
    if (!DIRECTIONS.includes(word)) return lantern;
    return { ...headed(shifted(lantern, word), word), stepIn: STEP_EVERY };
  }

  /** Between words the lantern keeps stepping the way it was last told. */
  function carriedOn(lantern, dt) {
    if (!lantern.heading) return lantern;
    const stepIn = lantern.stepIn - dt;
    if (stepIn > 0) return { ...lantern, stepIn };
    return { ...headed(shifted(lantern, lantern.heading), lantern.heading), stepIn: stepIn + STEP_EVERY };
  }

  /** Word play: spoken words steer the lantern from cell to cell, and it glides between them. */
  function stepLantern(lantern, moves, w, dt) {
    const aimed = carriedOn(moves.reduce(told, lantern), dt);
    const ease = 1 - Math.exp(-dt / STEP_EASE);
    const y = aimed.y + (rowY(aimed.row) - aimed.y) * ease;
    return {
      ...aimed,
      x: aimed.x + (colX(aimed.col, w) - aimed.x) * ease,
      y,
      vy: dt > 0 ? (y - aimed.y) / dt : 0,
      shield: Math.max(0, aimed.shield - dt),
      flare: Math.max(0, aimed.flare - dt / FLARE_TIME),
    };
  }

  function moveCloud(cloud, dt) {
    const y = cloud.y + cloud.vy * dt;
    const turned = y < CLOUD_TOP ? Math.abs(cloud.vy) : y > CLOUD_BOTTOM ? -Math.abs(cloud.vy) : cloud.vy;
    const moved = { ...cloud, x: cloud.x + cloud.vx * dt, y, vy: turned };
    if (cloud.state === 'doomed') {
      const doom = cloud.doom - dt;
      return doom > 0 ? { ...moved, doom } : { ...moved, doom: 0, state: 'clearing' };
    }
    return cloud.state === 'clearing' ? { ...moved, fade: cloud.fade - dt / CLEAR_TIME } : moved;
  }

  function driftClouds(clouds, dt) {
    const moved = clouds.map((cloud) => moveCloud(cloud, dt));
    const cleared = moved.filter((cloud, i) => cloud.state === 'clearing' && clouds[i].state === 'doomed');
    return { clouds: moved.filter((cloud) => cloud.fade > 0 && cloud.x > -(cloud.r + 80)), cleared };
  }

  function driftStars(stars, speed, time, dt) {
    return stars
      .map((star) => ({ ...star, x: star.x - speed * dt, y: star.baseY + Math.sin(time * 1.6 + star.phase) * 8 }))
      .filter((star) => star.x > -40);
  }

  function nearestCloud(clouds, lantern, w) {
    return clouds
      .filter((cloud) => cloud.state === 'drifting' && cloud.x > lantern.x - 120 && cloud.x < w + 80)
      .map((cloud) => ({ cloud, away: Math.hypot(cloud.x - lantern.x, cloud.y - lantern.y) }))
      .reduce((best, each) => (!best || each.away < best.away ? each : best), null);
  }

  /** A clap, once the light has recharged, sends a ring towards the nearest storm cloud. */
  function firePulse(world, lantern, w, clap, dt) {
    const charge = Math.min(1, world.pulseCharge + dt / PULSE_RECHARGE);
    const grown = world.pulses
      .map((pulse) => ({ ...pulse, r: pulse.r + (pulse.speed || PULSE_SPEED) * dt }))
      .filter((pulse) => pulse.r < pulse.reach);
    if (!clap || charge < 1) return { pulses: grown, clouds: world.clouds, pulseCharge: charge, fired: false };

    const target = nearestCloud(world.clouds, lantern, w);
    const reach = target ? Math.max(260, target.away + target.cloud.r * 0.6) : PULSE_REACH;
    const clouds = world.clouds.map((cloud) =>
      target && cloud.id === target.cloud.id ? { ...cloud, state: 'doomed', doom: target.away / PULSE_SPEED } : cloud
    );
    return { pulses: [...grown, { x: lantern.x, y: lantern.y, r: 0, reach }], clouds, pulseCharge: 0, fired: true };
  }

  /** The blast: the lantern flares and every storm cloud on screen breaks apart. */
  function fireBlast(inHand, lantern, clouds, w, wanted) {
    if (!wanted || inHand < 1) return { clouds, pulses: [], blasts: inHand, fired: false };
    const doomed = clouds.map((cloud) => {
      if (cloud.state !== 'drifting' || cloud.x > w + 80) return cloud;
      return { ...cloud, state: 'doomed', doom: Math.hypot(cloud.x - lantern.x, cloud.y - lantern.y) / BLAST_SPEED };
    });
    const ring = { x: lantern.x, y: lantern.y, r: 0, reach: Math.hypot(w, H), speed: BLAST_SPEED, big: true };
    return { clouds: doomed, pulses: [ring], blasts: inHand - 1, fired: true };
  }

  function gatherStars(stars, lantern) {
    const reached = (star) => Math.hypot(star.x - lantern.x, star.y - lantern.y) < STAR_REACH;
    return { stars: stars.filter((star) => !reached(star)), taken: stars.filter(reached) };
  }

  function touches(lantern, cloud) {
    return cloud.lobes.some(
      (lobe) =>
        Math.hypot(cloud.x + lobe.dx - lantern.x, cloud.y + lobe.dy - lantern.y) < LANTERN_R + lobe.r * LOBE_BITE
    );
  }

  /** A storm cloud dims the flame by one and then breaks apart. */
  function strike(lantern, clouds) {
    const index = lantern.shield > 0 ? -1 : clouds.findIndex((c) => c.state === 'drifting' && touches(lantern, c));
    if (index < 0) return { lantern, clouds, hit: false };
    return {
      lantern: { ...lantern, flame: lantern.flame - 1, shield: SHIELD_TIME, vy: lantern.vy * 0.4 },
      clouds: clouds.map((cloud, i) => (i === index ? { ...cloud, state: 'clearing' } : cloud)),
      hit: true,
    };
  }

  function pickHeight(rng, top, bottom, fits) {
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const y = rng.between(top, bottom);
      if (fits(y)) return y;
    }
    return null;
  }

  function spawnStars(timer, clouds, w, rng, busy, firstId) {
    if (timer > 0) return { stars: [], next: timer };
    const count = rng.roll() < ARC_CHANCE ? 3 + Math.floor(rng.roll() * 2) : 1;
    const entering = clouds.filter((cloud) => cloud.x > w - ENTRY_ZONE);
    const clear = (y) => entering.every((cloud) => Math.abs(y - cloud.y) > cloud.r + 30);
    const found = pickHeight(rng, STAR_TOP, STAR_BOTTOM, clear);
    const y = found === null ? rng.between(STAR_TOP, STAR_BOTTOM) : found;
    const sway = rng.between(0, Math.PI * 2);
    const stars = Array.from({ length: count }, (_, i) => {
      const baseY = clamp(y + Math.sin(sway + i * 0.9) * 46, STAR_TOP, STAR_BOTTOM);
      return { id: firstId + i, x: w + 30 + i * 64, y: baseY, baseY, phase: rng.between(0, Math.PI * 2) };
    });
    return { stars, next: lerp(STAR_EVERY, busy) * rng.between(0.7, 1.3) + (count - 1) * 0.25 };
  }

  function buildCloud(id, w, y, rng, busy, speed) {
    const size = rng.between(0.85, 1.25);
    const count = 3 + Math.floor(rng.roll() * 3);
    const lobes = Array.from({ length: count }, (_, i) => {
      const offset = i - (count - 1) / 2;
      const middle = 1 - Math.abs(offset) / count;
      return {
        dx: offset * 40 * size + rng.between(-8, 8),
        dy: rng.between(-14, 12) * size,
        r: rng.between(34, 46) * size * (0.8 + middle * 0.4),
      };
    });
    const r = Math.max(...lobes.map((lobe) => Math.hypot(lobe.dx, lobe.dy) + lobe.r));
    return {
      id, y, r, lobes,
      x: w + r + 20,
      vx: -speed * rng.between(0.85, 1.3),
      vy: rng.between(-1, 1) * lerp(CLOUD_DRIFT, busy),
      state: 'drifting', fade: 1, doom: 0, flash: rng.between(0, 10),
    };
  }

  /** New clouds keep their distance from others still arriving, so there is always a way through. */
  function spawnCloud(timer, clouds, w, rng, busy, speed, id) {
    if (timer > 0) return { clouds: [], next: timer };
    const entering = clouds.filter((cloud) => cloud.x > w - ENTRY_ZONE);
    const roomy = (y) => entering.every((cloud) => Math.abs(y - cloud.y) >= CLOUD_GAP);
    const y = pickHeight(rng, CLOUD_TOP, CLOUD_BOTTOM, roomy);
    if (y === null) return { clouds: [], next: RETRY };
    return { clouds: [buildCloud(id, w, y, rng, busy, speed)], next: lerp(CLOUD_EVERY, busy) * rng.between(0.75, 1.25) };
  }

  /** Once the flame is out the lantern drifts down and the sky carries on without it. */
  function driftAfterEnd(world, w, dt) {
    const speed = scrollSpeed(world.time);
    const sunk = moveLantern({ ...world.lantern, vy: world.lantern.vy * 0.98 }, 0, w, dt * 0.6);
    return {
      ...world,
      w,
      lantern: world.control === 'steps' ? { ...sunk, x: world.lantern.x } : sunk,
      distance: world.distance + speed * dt,
      stars: driftStars(world.stars, speed, world.time, dt),
      clouds: driftClouds(world.clouds, dt).clouds,
      pulses: [],
      overTime: world.overTime + dt,
      events: [],
    };
  }

  function happenings({ pulse, blast, drifted, gathered, struck, over, earned, at }) {
    return [
      ...(pulse.fired ? [{ type: 'pulse', x: at.x, y: at.y }] : []),
      ...(blast.fired ? [{ type: 'blast', x: at.x, y: at.y }] : []),
      ...drifted.cleared.map((cloud) => ({ type: 'cleared', x: cloud.x, y: cloud.y })),
      ...gathered.taken.map((star) => ({ type: 'star', x: star.x, y: star.y })),
      ...(earned ? [{ type: 'earned' }] : []),
      ...(struck.hit ? [{ type: 'hit', x: at.x, y: at.y }] : []),
      ...(over ? [{ type: 'over' }] : []),
    ];
  }

  /**
   * Moves the world forward by one frame.
   * @param {object} world from createWorld or a previous step
   * @param {{lift: number, clap: boolean, w?: number, moves?: string[], blast?: boolean}} input
   * @param {number} rawDt seconds since the last frame
   */
  function step(world, input, rawDt) {
    const dt = clamp(rawDt, 0, MAX_STEP);
    const w = input.w > 0 ? input.w : world.w;
    if (world.over) return driftAfterEnd(world, w, dt);

    const rng = dice(world.seed);
    const time = world.time + dt;
    const busy = busyness(time);
    const speed = scrollSpeed(time);
    const wordPlay = world.control === 'steps';

    const moved = wordPlay
      ? stepLantern(world.lantern, input.moves || [], w, dt)
      : moveLantern(world.lantern, input.lift, w, dt);
    const pulse = firePulse(world, moved, w, input.clap, dt);
    const blast = fireBlast(world.blasts, moved, pulse.clouds, w, Boolean(input.blast));
    const lit = blast.fired ? { ...moved, flare: 1 } : moved;
    const drifted = driftClouds(blast.clouds, dt);
    const gathered = gatherStars(driftStars(world.stars, speed, time, dt), lit);
    const struck = strike(lit, drifted.clouds);
    const newStars = spawnStars(world.nextStar - dt, struck.clouds, w, rng, busy, world.nextId);
    const newClouds = spawnCloud(
      world.nextCloud - dt, struck.clouds, w, rng, busy, speed, world.nextId + newStars.stars.length
    );
    const score = world.score + gathered.taken.length;
    const earned = wordPlay ? Math.floor(score / BLAST_EVERY) - Math.floor(world.score / BLAST_EVERY) : 0;
    const blasts = Math.min(BLAST_MAX, blast.blasts + earned);
    const over = struck.lantern.flame <= 0;

    return {
      ...world,
      w,
      time,
      distance: world.distance + speed * dt,
      seed: rng.seed(),
      lantern: struck.lantern,
      stars: [...gathered.stars, ...newStars.stars],
      clouds: [...struck.clouds, ...newClouds.clouds],
      pulses: [...pulse.pulses, ...blast.pulses],
      score,
      blasts,
      pulseCharge: pulse.pulseCharge,
      nextStar: newStars.next,
      nextCloud: newClouds.next,
      nextId: world.nextId + newStars.stars.length + newClouds.clouds.length,
      tally: {
        stars: world.tally.stars + newStars.stars.length,
        clouds: world.tally.clouds + newClouds.clouds.length,
      },
      over,
      overTime: 0,
      events: happenings({ pulse, blast, drifted, gathered, struck, over, earned: blasts > blast.blasts, at: lit }),
    };
  }

  return Object.freeze({
    ROWS, COLS, START_ROW, START_COL, STEP_EVERY, BLAST_EVERY, BLAST_MAX, rowY, colX,
    H, CEILING, FLOOR, FLAMES, MAX_STEP, HOVER_LIFT: GRAVITY / LIFT_POWER, CALM_START, ENTRY_ZONE, CLOUD_GAP, PULSE_RECHARGE, LANTERN_R,
    busyness,
    scrollSpeed,
    createWorld,
    step,
  });
});
