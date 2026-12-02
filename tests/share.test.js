'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const share = require('../js/share.js');

const FRAME = 1 / 60;
const VOICE = { voiced: true, heard: false, dt: FRAME };
const QUIET = { voiced: false, heard: false, dt: FRAME };
const WORDS = { voiced: true, heard: true, dt: FRAME };

/** Feeds frames for a number of seconds and reports whether the speech service was ever judged deaf. */
function listen(start, frame, seconds) {
  let watch = start;
  let deaf = false;
  for (let t = 0; t < seconds; t += FRAME) {
    const out = share.watchStep(watch, frame);
    watch = out.watch;
    deaf = deaf || out.deaf;
  }
  return { watch, deaf };
}

test('a voice on the meter with no words coming back means the speech service cannot hear', () => {
  const out = listen(share.createWatch(), VOICE, share.VOICE_SECONDS + 0.1);
  assert.equal(out.deaf, true);
});

test('a short burst of voice is not enough to decide', () => {
  const out = listen(share.createWatch(), VOICE, share.VOICE_SECONDS / 2);
  assert.equal(out.deaf, false);
});

test('a quiet room never looks like a deaf speech service', () => {
  const out = listen(share.createWatch(), QUIET, 60);
  assert.equal(out.deaf, false);
});

test('voice adds up across pauses between words', () => {
  const half = share.VOICE_SECONDS * 0.6;
  const first = listen(share.createWatch(), VOICE, half);
  const paused = listen(first.watch, QUIET, 5);
  assert.equal(paused.deaf, false);
  const second = listen(paused.watch, VOICE, half);
  assert.equal(second.deaf, true);
});

test('once any words have come back, sharing works and is never doubted again', () => {
  const some = listen(share.createWatch(), VOICE, share.VOICE_SECONDS / 2);
  const answered = share.watchStep(some.watch, WORDS);
  assert.equal(answered.deaf, false);
  const later = listen(answered.watch, VOICE, 30);
  assert.equal(later.deaf, false);
});

test('the watch is replaced, never edited in place', () => {
  const start = Object.freeze(share.createWatch());
  const out = share.watchStep(start, Object.freeze({ ...VOICE }));
  assert.notEqual(out.watch, start);
  assert.equal(start.voiced, 0);
});
