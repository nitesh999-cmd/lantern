'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sound = require('../js/sound.js');
const mic = require('../js/mic.js');

const FRAME = 1 / 60;
const QUIET_ROOM = Array.from({ length: 180 }, (_, i) => 0.002 + (i % 5) * 0.0001);
const quiet = (cal) => ({ rms: cal.floor, peak: cal.floor * 1.5 });
const hum = (cal, times) => ({ rms: cal.humOn * times, peak: cal.humOn * times * 1.4 });
const CLAP = { rms: 0.3, peak: 0.9 };

function listen(ear, reading, seconds) {
  let state = ear;
  let claps = 0;
  let last = null;
  for (let t = 0; t < seconds; t += FRAME) {
    last = sound.hear(state, reading, FRAME);
    state = last.ear;
    if (last.clap) claps += 1;
  }
  return { ear: state, claps, lift: last.lift };
}

test('median ignores one loud outlier, percentile finds the upper range', () => {
  assert.equal(sound.median([3, 1, 2]), 2);
  assert.equal(sound.median([1, 2, 3, 100]), 2.5);
  assert.equal(sound.percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9), 9);
  assert.equal(sound.median([]), 0);
});

test('rmsAndPeak measures a sine wave correctly', () => {
  const samples = Float32Array.from({ length: 4800 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * i) / 48));
  const { rms, peak } = sound.rmsAndPeak(samples);
  assert.ok(Math.abs(rms - 0.5 / Math.SQRT2) < 0.002);
  assert.ok(Math.abs(peak - 0.5) < 0.002);
});

test('a quiet room gets a low hum line that still sits clear of the room noise', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  assert.equal(cal.room, 'quiet');
  assert.ok(cal.humOn >= cal.floor * 3);
  assert.ok(cal.humOff < cal.humOn);
  assert.ok(cal.clapPeak > cal.humFull);
});

test('a noisier room raises the hum and clap lines', () => {
  const calm = sound.calibrate(QUIET_ROOM);
  const noisy = sound.calibrate(QUIET_ROOM.map((v) => v * 12));
  assert.ok(noisy.humOn > calm.humOn * 5);
  assert.ok(noisy.clapPeak >= calm.clapPeak);
  assert.notEqual(noisy.room, 'quiet');
});

test('one cough during the three seconds does not move the noise floor', () => {
  const withCough = QUIET_ROOM.map((v, i) => (i >= 60 && i < 66 ? 0.4 : v));
  assert.equal(sound.calibrate(withCough).floor, sound.calibrate(QUIET_ROOM).floor);
});

test('a microphone that sends only zeros is reported as silent', () => {
  assert.equal(sound.calibrate(new Array(180).fill(0)).room, 'silent');
});

test('silence gives no lift and no clap', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  const result = listen(sound.createEar(cal), quiet(cal), 1);
  assert.equal(result.lift, 0);
  assert.equal(result.claps, 0);
});

test('a steady hum lifts, a louder hum lifts more, and silence lets go', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  const soft = listen(sound.createEar(cal), hum(cal, 1.5), 0.6);
  const strong = listen(sound.createEar(cal), hum(cal, 4), 0.6);
  assert.ok(soft.lift >= 0.55);
  assert.ok(strong.lift > soft.lift);
  assert.ok(strong.lift <= 1);
  assert.equal(soft.claps + strong.claps, 0);
  assert.equal(listen(strong.ear, quiet(cal), 0.8).lift, 0);
});

test('the hum line has give: a wavering hum keeps lifting, but the same level cannot start one', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  const between = { rms: cal.humOn * 0.85, peak: cal.humOn };
  const humming = listen(sound.createEar(cal), hum(cal, 2), 0.6).ear;
  assert.ok(listen(humming, between, 0.6).lift > 0);
  assert.equal(listen(sound.createEar(cal), between, 0.6).lift, 0);
});

test('a clap in a quiet room is heard once and gives no lift', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  let ear = listen(sound.createEar(cal), quiet(cal), 0.5).ear;
  const hit = sound.hear(ear, CLAP, FRAME);
  assert.equal(hit.clap, true);
  assert.equal(hit.lift, 0);
  const ringing = listen(hit.ear, { rms: 0.08, peak: 0.25 }, 0.1);
  assert.equal(ringing.claps, 0);
  assert.equal(ringing.lift, 0);
  assert.equal(listen(ringing.ear, quiet(cal), 0.5).lift, 0);
});

test('a clap while humming is heard and the hum keeps lifting', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  const humming = listen(sound.createEar(cal), hum(cal, 2), 0.6);
  const hit = sound.hear(humming.ear, CLAP, FRAME);
  assert.equal(hit.clap, true);
  assert.ok(Math.abs(hit.lift - humming.lift) < 0.05);
});

test('a slow swell to a loud sound is not a clap', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  let ear = sound.createEar(cal);
  let claps = 0;
  for (let t = 0; t < 1.5; t += FRAME) {
    const rms = cal.floor + (0.4 * t) / 1.5;
    const out = sound.hear(ear, { rms, peak: rms * 1.4 }, FRAME);
    ear = out.ear;
    if (out.clap) claps += 1;
  }
  assert.equal(claps, 0);
});

test('two claps close together count once, two claps apart count twice', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  const start = listen(sound.createEar(cal), quiet(cal), 0.3).ear;
  const clapTwice = (gap) => {
    const first = sound.hear(start, CLAP, FRAME);
    const waited = listen(first.ear, quiet(cal), gap);
    const second = sound.hear(waited.ear, CLAP, FRAME);
    return (first.clap ? 1 : 0) + waited.claps + (second.clap ? 1 : 0);
  };
  assert.equal(clapTwice(0.15), 1);
  assert.equal(clapTwice(0.9), 2);
});

test('hear does not change the ear it was given', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  const ear = Object.freeze(sound.createEar(cal));
  const out = sound.hear(ear, CLAP, FRAME);
  assert.notEqual(out.ear, ear);
});

test('the meter runs from 0 to 1 and puts the hum line below the clap line', () => {
  const cal = sound.calibrate(QUIET_ROOM);
  const at = (level) => sound.meterPosition(level, cal);
  assert.equal(at(0), 0);
  assert.equal(at(5), 1);
  assert.ok(at(cal.humOn) > at(cal.floor));
  assert.ok(at(cal.clapPeak) > at(cal.humOn));
  assert.equal(sound.meterPosition(0.2, null), 0);
});

test('space bar: holding lifts, one quick tap after a pause is a light pulse', () => {
  const held = sound.tapperPress(sound.createTapper(), 1000);
  assert.equal(sound.tapperLift(held), sound.SPACE_LIFT);
  const longHold = sound.tapperRelease(held, 1600);
  assert.equal(longHold.clap, false);
  assert.equal(sound.tapperLift(longHold.tapper), 0);

  const quick = sound.tapperRelease(sound.tapperPress(longHold.tapper, 2400), 2490);
  assert.equal(quick.clap, true);
});

test('space bar: quick taps in a fluttering run are not pulses, and key repeat is ignored', () => {
  const first = sound.tapperRelease(sound.tapperPress(sound.createTapper(), 1000), 1300);
  const flutter = sound.tapperRelease(sound.tapperPress(first.tapper, 1400), 1490);
  assert.equal(flutter.clap, false);

  const down = sound.tapperPress(sound.createTapper(), 5000);
  const repeated = sound.tapperPress(down, 5400);
  assert.equal(repeated, down);
  assert.equal(sound.tapperRelease(repeated, 5450).clap, false);
});

test('each microphone failure gets its own plain-words help', () => {
  const kinds = {
    NotAllowedError: 'blocked',
    SecurityError: 'blocked',
    NotFoundError: 'missing',
    OverconstrainedError: 'missing',
    NotReadableError: 'busy',
    AbortError: 'busy',
    Unsupported: 'unsupported',
    SomethingNew: 'unknown',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    const help = mic.explainProblem(name);
    assert.equal(help.kind, kind);
    assert.ok(help.title.length > 5);
    assert.ok(help.lead.length > 20);
    assert.ok(help.steps.length >= 1 && help.steps.every((step) => step.length > 20));
  }
  assert.equal(mic.explainProblem('silent').kind, 'silent');
  assert.equal(mic.explainProblem('ended').kind, 'ended');
});
