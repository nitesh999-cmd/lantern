/*
 * Lantern: turning sound levels into game input.
 * Pure functions only, so the same file runs in the browser and under `node --test`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Lantern = root.Lantern || {};
    root.Lantern.sound = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Sensitivity, set from the three-second room measurement.
  const FLOOR_FACTOR = 3; // hum line sits this far above the room's usual noise
  const SPREAD_FACTOR = 1.8; // ...and this far above its louder moments
  const MIN_HUM = 0.004;
  const HUM_RELEASE = 0.7; // a hum may waver down to this share of the line before it lets go
  const HUM_RANGE = 5; // a hum this many times the line gives full lift
  const CLAP_FACTOR = 12;
  const MIN_CLAP = 0.1;
  const MAX_CLAP = 0.8;
  const SILENT_BELOW = 0.00001;
  const QUIET_BELOW = 0.008;
  const LOUD_ABOVE = 0.03;

  // Listening.
  const ATTACK = 0.05; // seconds for the level to follow a rising sound
  const RELEASE = 0.09; // seconds for it to fall away
  const CLAP_JUMP = 4; // a clap must be this many times louder than the moment before
  const CLAP_REST = 0.45; // seconds before another clap can count
  const CLAP_HOLD = 0.22; // seconds the level is frozen so a clap never lifts the lantern
  const BASE_LIFT = 0.7; // the softest hum that counts still rises gently

  // Space bar.
  const SPACE_LIFT = 0.9;
  const TAP_MAX_MS = 170;
  const TAP_PAUSE_MS = 300;

  const clamp01 = (value) => Math.min(1, Math.max(0, value));

  /** @param {ArrayLike<number>} values @param {number} share between 0 and 1 */
  function percentile(values, share) {
    if (!values.length) return 0;
    const sorted = Array.from(values).sort((a, b) => a - b);
    const rank = Math.ceil(share * sorted.length - 1e-9);
    return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
  }

  /** @param {ArrayLike<number>} values */
  function median(values) {
    if (!values.length) return 0;
    const sorted = Array.from(values).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  /** @param {ArrayLike<number>} samples raw audio between -1 and 1 */
  function rmsAndPeak(samples) {
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const value = Math.abs(samples[i]);
      sum += value * value;
      if (value > peak) peak = value;
    }
    return { rms: samples.length ? Math.sqrt(sum / samples.length) : 0, peak };
  }

  function describeRoom(floor) {
    if (floor < SILENT_BELOW) return 'silent';
    if (floor < QUIET_BELOW) return 'quiet';
    return floor < LOUD_ABOVE ? 'some-noise' : 'loud';
  }

  /**
   * Sets the sensitivity from a few seconds of room noise.
   * @param {ArrayLike<number>} rmsReadings one loudness reading per frame
   */
  function calibrate(rmsReadings) {
    const floor = median(rmsReadings);
    const humOn = Math.max(floor * FLOOR_FACTOR, percentile(rmsReadings, 0.9) * SPREAD_FACTOR, MIN_HUM);
    return Object.freeze({
      floor,
      humOn,
      humOff: humOn * HUM_RELEASE,
      humFull: humOn * HUM_RANGE,
      clapPeak: Math.min(MAX_CLAP, Math.max(humOn * CLAP_FACTOR, MIN_CLAP)),
      room: describeRoom(floor),
    });
  }

  function createEar(calibration) {
    return { cal: calibration, level: calibration.floor, humming: false, clapWait: 0, hold: 0 };
  }

  function follow(level, target, dt) {
    const time = target > level ? ATTACK : RELEASE;
    return level + (target - level) * (1 - Math.exp(-dt / time));
  }

  function liftFor(level, humming, cal) {
    if (!humming) return 0;
    const strength = Math.log(level / cal.humOn) / Math.log(cal.humFull / cal.humOn);
    return BASE_LIFT + (1 - BASE_LIFT) * clamp01(strength);
  }

  /**
   * One frame of listening.
   * @param {object} ear state from createEar or a previous call
   * @param {{rms: number, peak: number}} reading
   * @param {number} dt seconds since the last reading
   * @returns {{ear: object, lift: number, clap: boolean, level: number}}
   */
  function hear(ear, reading, dt) {
    const cal = ear.cal;
    const rested = Math.max(0, ear.clapWait - dt);
    const sudden = reading.peak >= Math.max(ear.level, cal.floor) * CLAP_JUMP;
    const clap = rested <= 0 && reading.peak >= cal.clapPeak && sudden;
    const hold = clap ? CLAP_HOLD : Math.max(0, ear.hold - dt);
    const level = hold > 0 ? ear.level : follow(ear.level, reading.rms, dt);
    const humming = level > (ear.humming ? cal.humOff : cal.humOn);
    return {
      ear: { cal, level, humming, clapWait: clap ? CLAP_REST : rested, hold },
      lift: liftFor(level, humming, cal),
      clap,
      level,
    };
  }

  /** Where a level sits on the on-screen meter, from 0 (bottom) to 1 (top). */
  function meterPosition(level, calibration) {
    if (!calibration || !(level > 0)) return 0;
    const low = Math.max(calibration.floor * 0.5, 0.0001);
    return clamp01(Math.log(level / low) / Math.log(1 / low));
  }

  function createTapper() {
    return { down: false, downAt: 0, upAt: -Infinity, afterPause: true };
  }

  /** @param {number} now milliseconds */
  function tapperPress(tapper, now) {
    if (tapper.down) return tapper;
    return { down: true, downAt: now, upAt: tapper.upAt, afterPause: now - tapper.upAt >= TAP_PAUSE_MS };
  }

  /** A short, single tap after a pause counts as the clap. */
  function tapperRelease(tapper, now) {
    const clap = tapper.down && tapper.afterPause && now - tapper.downAt <= TAP_MAX_MS;
    return { tapper: { down: false, downAt: tapper.downAt, upAt: now, afterPause: false }, clap };
  }

  const tapperLift = (tapper) => (tapper.down ? SPACE_LIFT : 0);

  return Object.freeze({
    SPACE_LIFT,
    median,
    percentile,
    rmsAndPeak,
    calibrate,
    createEar,
    hear,
    meterPosition,
    createTapper,
    tapperPress,
    tapperRelease,
    tapperLift,
  });
});
