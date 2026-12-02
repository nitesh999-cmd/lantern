/*
 * Lantern: the small read-outs on top of the sky (score, flame, blasts, sound meter, hints).
 * It writes to the page only when a value has actually changed.
 */
(function (root) {
  'use strict';

  const { sound, world, copy } = root.Lantern;

  /** @param {Document} doc */
  function create(doc) {
    const at = (id) => doc.getElementById(id);
    const el = {
      score: at('score'), best: at('best'), bestScore: at('best-score'), titleBest: at('title-best'),
      flames: at('flames'), blasts: at('blasts'), hint: at('hint'), heard: at('heard'),
      meterFill: at('meter-fill'), meterPeak: at('meter-peak'), meterHum: at('meter-hum'),
      meterClap: at('meter-clap'), meterLabel: at('meter-label'),
    };
    let shown = {};

    function put(key, value, apply) {
      if (shown[key] === value) return;
      shown = { ...shown, [key]: value };
      apply(value);
    }

    function mark(container, count, className) {
      Array.from(container.children).forEach((each, i) => each.classList.toggle(className, i >= count));
    }

    /**
     * @param {{state: string, score: number, best: number, flame: number, blasts: number|null, label: string,
     *   heard: string, hint: string, meter: {bar: number, peak: number}, trackPx: number, micOn: boolean,
     *   calibration: object|null, showHum: boolean}} view
     */
    function render(view) {
      put('state', view.state, (state) => { doc.body.dataset.state = state; });
      put('score', view.score, (score) => { el.score.textContent = String(score); });
      put('best', view.best, (best) => {
        el.best.hidden = el.titleBest.hidden = best <= 0;
        el.bestScore.textContent = String(best);
        el.titleBest.textContent = `Best flight on this computer: ${copy.starWord(best)}.`;
      });
      put('flame', view.flame, (flame) => {
        mark(el.flames, flame, 'out');
        el.flames.setAttribute('aria-label', `Flame: ${flame} of ${world.FLAMES}`);
      });
      put('blasts', view.blasts, (blasts) => {
        el.blasts.hidden = blasts === null;
        if (blasts === null) return;
        mark(el.blasts, blasts, 'out');
        el.blasts.setAttribute('aria-label', `Blasts ready: ${blasts} of ${world.BLAST_MAX}`);
      });
      put('label', view.label, (label) => { el.meterLabel.textContent = label; });
      put('heard', view.heard, (heard) => {
        el.heard.hidden = !heard;
        el.heard.textContent = heard;
      });
      put('bar', Math.round(view.meter.bar * 200) / 200, (bar) => { el.meterFill.style.transform = `scaleY(${bar})`; });
      put('peak', Math.round(view.meter.peak * view.trackPx), (px) => { el.meterPeak.style.transform = `translateY(${-px}px)`; });
      put('micOn', view.micOn, (isOn) => { el.meterPeak.hidden = !isOn; });
      put('lines', view.calibration, (calibration) => {
        el.meterClap.hidden = !calibration;
        if (!calibration) return;
        el.meterHum.style.bottom = `${sound.meterPosition(calibration.humOn, calibration) * 100}%`;
        el.meterClap.style.bottom = `${sound.meterPosition(calibration.clapPeak, calibration) * 100}%`;
      });
      put('humLine', Boolean(view.calibration) && view.showHum, (isShown) => { el.meterHum.hidden = !isShown; });
      put('hint', view.hint, (hint) => {
        if (hint) el.hint.textContent = hint;
        el.hint.classList.toggle('on', Boolean(hint));
      });
    }

    return { render };
  }

  root.Lantern.hud = Object.freeze({ create });
})(self);
