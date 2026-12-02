/*
 * Lantern: sharing one microphone between the sound meter and the browser's speech service.
 * Some phones give the microphone to only one listener at a time. The meter keeps hearing the player
 * while the speech service hears silence, so no words ever come back. This spots that, and the game
 * then closes the meter so the speech service can listen.
 * Pure functions only, so the same file runs in the browser and under `node --test`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Lantern = root.Lantern || {};
    root.Lantern.share = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VOICE_SECONDS = 1.2; // this much voice on the meter with no words back means the service cannot hear

  const createWatch = () => ({ voiced: 0, proven: false });

  /**
   * @param {{voiced: number, proven: boolean}} watch from createWatch or a previous call
   * @param {{voiced: boolean, heard: boolean, dt: number}} frame `voiced`: the meter hears a voice now;
   *   `heard`: the speech service has returned some text since it started listening
   * @returns {{watch: {voiced: number, proven: boolean}, deaf: boolean}}
   */
  function watchStep(watch, frame) {
    if (watch.proven || frame.heard) return { watch: { voiced: 0, proven: true }, deaf: false };
    const voiced = watch.voiced + (frame.voiced ? frame.dt : 0);
    return { watch: { voiced, proven: false }, deaf: voiced >= VOICE_SECONDS };
  }

  /**
   * Whether word play should run without the meter from the first moment of a flight.
   * A handheld's speech service will not share the microphone, and waiting for the watch above to notice
   * costs the player the opening seconds: short words add up to VOICE_SECONDS slowly.
   * @param {{handheld?: boolean}} [device]
   */
  const startsAlone = (device) => Boolean(device && device.handheld);

  return Object.freeze({ VOICE_SECONDS, createWatch, watchStep, startsAlone });
});
