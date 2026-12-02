'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const world = require('../js/world.js');

const FRAME = 1 / 60;
const QUIET = { lift: 0, clap: false };
const say = (...moves) => ({ lift: 0, clap: false, moves });
const BLAST = { lift: 0, clap: false, blast: true };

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

const empty = (state) => ({ ...state, stars: [], clouds: [], nextStar: 999, nextCloud: 999 });
const fresh = () => empty(world.createWorld({ w: 1280, seed: 5, control: 'steps' }));
const settle = (state) => fly(state, QUIET, 1.5, empty);
const cloudAt = (id, x, y) => ({
  id, x, y, vx: 0, vy: 0, r: 60, state: 'drifting', fade: 1, doom: 0, flash: 0,
  lobes: [{ dx: 0, dy: 0, r: 60 }],
});
const starOn = (state) => ({ id: 900, x: state.lantern.x, y: state.lantern.y, baseY: state.lantern.y, phase: 0 });

test('in word play the lantern hovers in place when nobody speaks', () => {
  const start = fresh();
  const later = fly(start, QUIET, 3, empty);
  assert.ok(Math.abs(later.lantern.y - start.lantern.y) < 0.5);
  assert.ok(Math.abs(later.lantern.x - start.lantern.x) < 0.5);
  assert.equal(start.lantern.y, world.rowY(world.START_ROW));
});

test('each word moves the lantern exactly one step and it glides there', () => {
  const start = fresh();
  const up = settle(world.step(start, say('up'), FRAME));
  assert.ok(Math.abs(up.lantern.y - world.rowY(world.START_ROW - 1)) < 1);
  const down = settle(world.step(start, say('down'), FRAME));
  assert.ok(Math.abs(down.lantern.y - world.rowY(world.START_ROW + 1)) < 1);
  const right = settle(world.step(start, say('right'), FRAME));
  assert.ok(Math.abs(right.lantern.x - world.colX(world.START_COL + 1, 1280)) < 1);
  const left = settle(world.step(start, say('left'), FRAME));
  assert.ok(Math.abs(left.lantern.x - world.colX(world.START_COL - 1, 1280)) < 1);

  const oneFrame = world.step(start, say('up'), FRAME);
  assert.ok(oneFrame.lantern.y < start.lantern.y && oneFrame.lantern.y > world.rowY(world.START_ROW - 1));
});

test('a spoken move lands quickly: nearly all of the way within a fifth of a second', () => {
  const start = fresh();
  const after = fly(world.step(start, say('up'), FRAME), QUIET, 0.2, empty);
  const whole = start.lantern.y - world.rowY(world.START_ROW - 1);
  const done = (start.lantern.y - after.lantern.y) / whole;
  assert.ok(done >= 0.9, `only ${Math.round(done * 100)}% of the step is done after 0.2 seconds`);
});

test('several words in one breath all count', () => {
  const moved = world.step(fresh(), say('up', 'up', 'right'), FRAME);
  assert.equal(moved.lantern.row, world.START_ROW - 2);
  assert.equal(moved.lantern.col, world.START_COL + 1);
});

test('the lantern cannot be talked out of the sky', () => {
  const many = (word) => Array.from({ length: 20 }, () => word);
  const top = settle(world.step(fresh(), say(...many('up')), FRAME));
  const bottom = settle(world.step(fresh(), say(...many('down')), FRAME));
  const farLeft = settle(world.step(fresh(), say(...many('left')), FRAME));
  const farRight = settle(world.step(fresh(), say(...many('right')), FRAME));
  assert.ok(Math.abs(top.lantern.y - world.CEILING) < 1);
  assert.ok(Math.abs(bottom.lantern.y - world.FLOOR) < 1);
  assert.ok(farLeft.lantern.x > 60 && farLeft.lantern.x < farRight.lantern.x);
  assert.ok(farRight.lantern.x < 1280 * 0.75);
  assert.equal(world.step(top, say('up'), FRAME).lantern.row, 0);
});

test('unknown words and words after the flame is out do nothing', () => {
  const start = fresh();
  assert.equal(world.step(start, say('sideways'), FRAME).lantern.row, start.lantern.row);
  const ended = { ...start, over: true, lantern: { ...start.lantern, flame: 0 } };
  assert.equal(world.step(ended, say('up'), FRAME).lantern.row, start.lantern.row);
});

test('hum play ignores spoken moves and never earns a blast', () => {
  const start = empty(world.createWorld({ w: 1280, seed: 5 }));
  assert.equal(start.control, 'float');
  const plain = world.step(start, QUIET, FRAME);
  const spoken = world.step(start, say('up', 'left'), FRAME);
  assert.deepEqual(spoken.lantern, plain.lantern);
  const rich = world.step({ ...start, score: 9, stars: [starOn(start)] }, QUIET, FRAME);
  assert.equal(rich.score, 10);
  assert.equal(rich.blasts, 0);
});

test('every tenth star earns one blast, and three is the most you can hold', () => {
  const start = fresh();
  const ninth = world.step({ ...start, score: 8, stars: [starOn(start)] }, QUIET, FRAME);
  assert.equal(ninth.blasts, 0);
  const tenth = world.step({ ...start, score: 9, stars: [starOn(start)] }, QUIET, FRAME);
  assert.equal(tenth.blasts, 1);
  assert.equal(tenth.events.filter((e) => e.type === 'earned').length, 1);
  const full = world.step({ ...start, score: 39, blasts: world.BLAST_MAX, stars: [starOn(start)] }, QUIET, FRAME);
  assert.equal(full.blasts, world.BLAST_MAX);
  assert.equal(full.events.filter((e) => e.type === 'earned').length, 0);
});

test('a blast clears every storm cloud on screen and spends one', () => {
  const start = fresh();
  const clouds = [cloudAt(1, 500, 120), cloudAt(2, 900, 560), cloudAt(3, 1200, 300), cloudAt(4, 1280 + 400, 300)];
  const fired = world.step({ ...start, blasts: 2, clouds, nextCloud: 999, nextStar: 999 }, BLAST, FRAME);
  assert.equal(fired.blasts, 1);
  assert.ok(fired.events.some((e) => e.type === 'blast'));
  assert.ok(fired.lantern.flare > 0.9);
  assert.equal(fired.pulses.length, 1);

  const seen = [];
  const later = fly(fired, QUIET, 2.5, (s) => { seen.push(...s.events); return { ...s, nextCloud: 999, nextStar: 999 }; });
  assert.deepEqual(later.clouds.map((c) => c.id), [4]);
  assert.equal(seen.filter((e) => e.type === 'cleared').length, 3);
  assert.equal(later.lantern.flame, world.FLAMES);
  assert.equal(later.lantern.flare, 0);
});

test('asking for a blast with none in hand does nothing', () => {
  const start = fresh();
  const tried = world.step({ ...start, clouds: [cloudAt(1, 700, 120)], nextCloud: 999, nextStar: 999 }, BLAST, FRAME);
  assert.equal(tried.blasts, 0);
  assert.equal(tried.pulses.length, 0);
  assert.equal(tried.clouds[0].state, 'drifting');
  assert.ok(!tried.events.some((e) => e.type === 'blast'));
});

test('a clap still clears the nearest storm cloud in word play', () => {
  const start = fresh();
  const clouds = [cloudAt(1, start.lantern.x + 320, 200), cloudAt(2, start.lantern.x + 760, 500)];
  const clapped = world.step({ ...start, clouds, nextCloud: 999, nextStar: 999 }, { lift: 0, clap: true }, FRAME);
  const later = fly(clapped, QUIET, 1.6, (s) => ({ ...s, nextCloud: 999, nextStar: 999 }));
  assert.deepEqual(later.clouds.map((c) => c.id), [2]);
});

test('word play never changes the world it was given, and replays exactly', () => {
  const start = deepFreeze({ ...fresh(), blasts: 1, clouds: [cloudAt(1, 800, 300)] });
  const input = { lift: 0, clap: true, blast: true, moves: ['up', 'right'] };
  const next = world.step(start, input, FRAME);
  assert.notEqual(next, start);
  assert.deepEqual(world.step(start, input, FRAME), next);
});

test('when the window changes width the lantern keeps its column', () => {
  const moved = settle(world.step(fresh(), say('right', 'right'), FRAME));
  const resized = fly(moved, { lift: 0, clap: false, w: 1600 }, 1.5, empty);
  assert.equal(resized.lantern.col, world.START_COL + 2);
  assert.ok(Math.abs(resized.lantern.x - world.colX(world.START_COL + 2, 1600)) < 1);
});
