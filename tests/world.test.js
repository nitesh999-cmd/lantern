'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const world = require('../js/world.js');

const FRAME = 1 / 60;
const SILENT = { lift: 0, clap: false };
const HUMMING = { lift: 1, clap: false };

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

function fly(start, input, seconds, each) {
  let state = start;
  for (let t = 0; t < seconds; t += FRAME) {
    state = world.step(state, input, FRAME);
    if (each) state = each(state) || state;
  }
  return state;
}

const fresh = (seed = 7) => world.createWorld({ w: 1280, seed });
const cloudAt = (id, x, y) => ({
  id, x, y, vx: 0, vy: 0, r: 60, state: 'drifting', fade: 1, doom: 0, flash: 0,
  lobes: [{ dx: 0, dy: 0, r: 60 }],
});
const withClouds = (state, clouds) => ({ ...state, clouds, nextCloud: 999, nextStar: 999 });
const eventsDuring = (start, input, seconds) => {
  const seen = [];
  const end = fly(start, input, seconds, (s) => { seen.push(...s.events); });
  return { end, seen };
};

test('silence lets the lantern sink and a steady sound makes it rise', () => {
  const start = fresh();
  assert.ok(fly(start, SILENT, 1).lantern.y > start.lantern.y + 20);
  assert.ok(fly(start, HUMMING, 1).lantern.y < start.lantern.y - 20);
});

test('the lantern stays inside the sky however long you hum or stay silent', () => {
  const calm = (s) => ({ ...s, clouds: [], nextCloud: 999 });
  const top = fly(fresh(), HUMMING, 12, calm).lantern.y;
  const bottom = fly(fresh(), SILENT, 12, calm).lantern.y;
  assert.ok(top >= world.CEILING && top < world.CEILING + 2);
  assert.ok(bottom <= world.FLOOR && bottom > world.FLOOR - 2);
});

test('step never changes the world it was given', () => {
  const start = deepFreeze(withClouds(fresh(), [cloudAt(1, 900, 300)]));
  const next = world.step(start, { lift: 1, clap: true }, FRAME);
  assert.notEqual(next, start);
  assert.equal(start.time, 0);
});

test('the same seed always gives the same flight', () => {
  const a = fly(fresh(42), HUMMING, 20);
  const b = fly(fresh(42), HUMMING, 20);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.stars, fly(fresh(43), HUMMING, 20).stars);
});

test('touching a star collects it and adds one to the score', () => {
  const start = fresh();
  const star = { id: 1, x: start.lantern.x + 4, y: start.lantern.y, baseY: start.lantern.y, phase: 0 };
  const { end, seen } = eventsDuring({ ...start, stars: [star], nextStar: 999, nextCloud: 999 }, SILENT, 0.1);
  assert.equal(end.score, 1);
  assert.equal(end.stars.length, 0);
  assert.equal(seen.filter((e) => e.type === 'star').length, 1);
});

test('a storm cloud dims the flame once, then the lantern is safe for a moment', () => {
  const start = fresh();
  const onLantern = [cloudAt(1, start.lantern.x, start.lantern.y), cloudAt(2, start.lantern.x + 10, start.lantern.y)];
  const { end, seen } = eventsDuring(withClouds(start, onLantern), SILENT, 0.3);
  assert.equal(end.lantern.flame, world.FLAMES - 1);
  assert.ok(end.lantern.shield > 0);
  assert.equal(seen.filter((e) => e.type === 'hit').length, 1);
  assert.equal(end.over, false);
});

test('the third storm cloud ends the flight', () => {
  let state = fresh();
  const seen = [];
  for (let hit = 1; hit <= world.FLAMES; hit += 1) {
    state = withClouds({ ...state, lantern: { ...state.lantern, shield: 0 } }, [
      cloudAt(hit, state.lantern.x, state.lantern.y),
    ]);
    state = world.step(state, SILENT, FRAME);
    seen.push(...state.events);
  }
  assert.equal(state.lantern.flame, 0);
  assert.equal(state.over, true);
  assert.equal(seen.filter((e) => e.type === 'over').length, 1);
  const later = fly(state, { lift: 1, clap: true }, 1);
  assert.equal(later.score, state.score);
  assert.ok(later.overTime > 0.9);
});

test('a clap sends a pulse that clears only the nearest storm cloud', () => {
  const start = fresh();
  const near = cloudAt(1, start.lantern.x + 300, start.lantern.y - 40);
  const far = cloudAt(2, start.lantern.x + 700, start.lantern.y + 120);
  const clapped = world.step(withClouds(start, [far, near]), { lift: 0, clap: true }, FRAME);
  assert.equal(clapped.pulses.length, 1);
  assert.equal(clapped.pulseCharge, 0);
  assert.ok(clapped.events.some((e) => e.type === 'pulse'));

  const { end, seen } = eventsDuring(clapped, SILENT, 1.6);
  assert.deepEqual(end.clouds.map((c) => c.id), [2]);
  assert.equal(seen.filter((e) => e.type === 'cleared').length, 1);
});

test('a cloud the pulse is about to reach can no longer hurt the lantern', () => {
  const start = fresh();
  const close = cloudAt(1, start.lantern.x + 70, start.lantern.y);
  const clapped = world.step(withClouds(start, [{ ...close, vx: -400 }]), { lift: 0, clap: true }, FRAME);
  const end = fly(clapped, SILENT, 1);
  assert.equal(end.lantern.flame, world.FLAMES);
});

test('the pulse needs a moment to recharge before a second clap works', () => {
  const start = withClouds(fresh(), [cloudAt(1, 700, 200), cloudAt(2, 1000, 500)]);
  const first = world.step(start, { lift: 0, clap: true }, FRAME);
  const second = world.step(first, { lift: 0, clap: true }, FRAME);
  assert.equal(second.pulses.length, 1);
  const recharged = fly(second, SILENT, world.PULSE_RECHARGE + 0.1);
  assert.equal(recharged.pulseCharge, 1);
  assert.ok(world.step(recharged, { lift: 0, clap: true }, FRAME).events.some((e) => e.type === 'pulse'));
});

test('a clap with no storm clouds in the sky still shows a pulse', () => {
  const next = world.step(withClouds(fresh(), []), { lift: 0, clap: true }, FRAME);
  assert.equal(next.pulses.length, 1);
});

test('the first seconds are clear of storm clouds, then stars and clouds arrive', () => {
  const early = fly(fresh(), HUMMING, world.CALM_START - 0.2);
  assert.equal(early.tally.clouds, 0);
  const later = fly(fresh(), HUMMING, 20);
  assert.ok(later.tally.clouds > 0);
  assert.ok(later.tally.stars > 5);
});

test('the sky slowly gets busier', () => {
  assert.equal(world.busyness(0), 0);
  let previous = -1;
  for (let t = 0; t <= 600; t += 30) {
    const now = world.busyness(t);
    assert.ok(now > previous && now < 1);
    previous = now;
  }
  assert.ok(world.scrollSpeed(300) > world.scrollSpeed(0));

  const keepFlying = (s) => ({ ...s, lantern: { ...s.lantern, flame: world.FLAMES } });
  const firstMinute = fly(fresh(3), SILENT, 60, keepFlying);
  const thirdMinute = fly(fly(firstMinute, SILENT, 60, keepFlying), SILENT, 60, keepFlying);
  const secondTally = fly(firstMinute, SILENT, 60, keepFlying).tally.clouds;
  assert.ok(thirdMinute.tally.clouds - secondTally > firstMinute.tally.clouds * 1.4);
});

test('new storm clouds never arrive stacked into a wall', () => {
  const keepFlying = (s) => ({ ...s, lantern: { ...s.lantern, flame: world.FLAMES } });
  let previousIds = new Set();
  fly(fresh(11), SILENT, 240, (s) => {
    const arrivals = s.clouds.filter((c) => !previousIds.has(c.id));
    for (const cloud of arrivals) {
      const neighbours = s.clouds.filter((c) => c.id !== cloud.id && c.x > s.w - world.ENTRY_ZONE);
      for (const other of neighbours) {
        assert.ok(Math.abs(other.y - cloud.y) >= world.CLOUD_GAP, `cloud ${cloud.id} arrived beside ${other.id}`);
      }
    }
    previousIds = new Set(s.clouds.map((c) => c.id));
    return keepFlying(s);
  });
});

test('things that drift off the left edge are removed', () => {
  const start = withClouds(fresh(), [{ ...cloudAt(1, -300, 300), vx: -100 }]);
  const end = fly({ ...start, stars: [{ id: 9, x: -80, y: 100, baseY: 100, phase: 0 }] }, SILENT, 0.2);
  assert.equal(end.clouds.length, 0);
  assert.equal(end.stars.length, 0);
});

test('resizing the window changes the width of the sky', () => {
  const next = world.step(fresh(), { lift: 0, clap: false, w: 1600 }, FRAME);
  assert.equal(next.w, 1600);
  assert.equal(next.h, world.H);
});

test('a long frame is treated as a short one so nothing jumps', () => {
  const start = fresh();
  const jumped = world.step(start, SILENT, 5);
  assert.ok(jumped.time <= world.MAX_STEP + 1e-9);
  assert.ok(Math.abs(jumped.lantern.y - start.lantern.y) < 10);
});
