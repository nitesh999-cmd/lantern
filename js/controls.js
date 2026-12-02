/*
 * Lantern: playing by hand. The space bar, a finger on the screen or a held mouse button all do the same thing:
 * hold to rise, let go to sink, one quick tap for the light pulse.
 */
(function (root) {
  'use strict';

  const { sound } = root.Lantern;

  /**
   * @param {{surface: HTMLElement, isFlying: () => boolean, byHand: () => boolean}} options
   *   isFlying: a flight is on screen; byHand: this flight is played with keys or touch
   */
  function create({ surface, isFlying, byHand }) {
    let tapper = sound.createTapper();
    let clap = false;

    function press(time) {
      tapper = sound.tapperPress(tapper, time);
    }

    function release(time) {
      const out = sound.tapperRelease(tapper, time);
      tapper = out.tapper;
      clap = clap || out.clap;
    }

    function onKey(event) {
      if (event.code !== 'Space' || !isFlying()) return;
      event.preventDefault(); // stops the page scrolling or pressing a button mid-flight
      if (!byHand()) return;
      if (event.type === 'keydown') press(event.timeStamp);
      else release(event.timeStamp);
    }

    function onPointer(event) {
      if (!isFlying() || !byHand()) return;
      if (event.type === 'pointerdown') {
        event.preventDefault();
        press(event.timeStamp);
      } else if (tapper.down) {
        release(event.timeStamp);
      }
    }

    root.addEventListener('keydown', onKey);
    root.addEventListener('keyup', onKey);
    surface.addEventListener('pointerdown', onPointer);
    root.addEventListener('pointerup', onPointer);
    root.addEventListener('pointercancel', onPointer);

    return {
      /** What the hands are doing this frame. A tap is reported once. */
      read() {
        const now = { lift: sound.tapperLift(tapper), clap };
        clap = false;
        return now;
      },
      reset() {
        tapper = sound.createTapper();
        clap = false;
      },
    };
  }

  root.Lantern.controls = Object.freeze({ create });
})(self);
