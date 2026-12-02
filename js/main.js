/*
 * Lantern: the screens and the frame loop that tie the pieces together.
 * Three ways to play: 'mic' (humming), 'words' (spoken words) and 'space' (keys or touch).
 * All state lives in one `app` object that is replaced, never edited in place.
 */
(function (root) {
  'use strict';

  const { sound, world, mic, paint, words, speech, voice, share, controls, copy, hud } = root.Lantern;
  const doc = root.document;

  const LISTEN_SECONDS = 3;
  const ENDING_SECONDS = 1.6;
  const RESUME_GRACE = 0.9;
  const BLAST_HINT_SECONDS = 6;
  const RISE_HINT_UNTIL = world.CALM_START + 0.5;
  const PULSE_HINT_UNTIL = world.CALM_START + 7;
  const WORD_PLAY_CLAP = 0.45; // in word play a clap must be this loud, so a spoken word is never taken for one
  const HEARD_LENGTH = 26;
  const BEST_KEY = 'lantern.best';
  const LANGUAGE_KEY = 'lantern.language';
  const UNMEASURED = Object.freeze({ floor: 0.001 }); // meter scale before the room has been measured
  const SCREENS = ['title', 'language', 'listening', 'ready', 'problem', 'paused', 'over'];
  const FLIGHT_STATES = ['flying', 'ending', 'over'];
  const ADDRESS_HELPS = ['blocked', 'unsupported']; // problems solved by opening the page in another browser

  const at = (id) => doc.getElementById(id);
  const ui = {
    languages: at('languages'), listenTitle: at('listen-title'), listenText: at('listen-text'), listenBar: at('listen-bar'),
    readyRoom: at('ready-room'), readyHow: at('ready-how'), readySwitch: at('ready-switch'),
    readyLocal: at('ready-local'), readyNote: at('ready-note'),
    problemTitle: at('problem-title'), problemLead: at('problem-lead'), problemSteps: at('problem-steps'),
    problemAddress: at('problem-address'), problemRetry: at('problem-retry'), problemHum: at('problem-hum'),
    overScore: at('over-score'), overBest: at('over-best'), overSwitch: at('over-switch'),
    meterTrack: at('meter-fill').parentElement,
  };

  const painter = paint.create(at('sky'));
  const display = hud.create(doc);
  const calm = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const listItem = (line) => {
    const item = doc.createElement('li');
    item.textContent = line;
    return item;
  };

  /** Small things kept in this browser: the best score and the language last chosen. */
  function remembered(key, fallback) {
    try {
      return root.localStorage.getItem(key) || fallback;
    } catch (error) {
      return fallback; // storage is switched off; the game still plays, it just cannot remember
    }
  }

  function remember(key, value) {
    try {
      root.localStorage.setItem(key, String(value));
      return true;
    } catch (error) {
      return false; // reported to the player where it matters (the end screen)
    }
  }

  function loadBest() {
    const stored = Number.parseInt(remembered(BEST_KEY, '0'), 10);
    return Number.isFinite(stored) && stored > 0 ? stored : 0;
  }

  let app = {
    state: 'title', mode: null, wanted: 'mic', openMic: mic.open, micHandle: null, calibration: null, ear: null,
    language: words.find(remembered(LANGUAGE_KEY, words.guess(root.navigator.language))).code,
    local: false, localStatus: 'unknown', readings: [], listened: 0, grace: 0, blastHintUntil: 0, wake: null,
    game: null, idle: { ...world.createWorld({ w: 1280, seed: 1 }), nextStar: Infinity, nextCloud: Infinity },
    width: 1280, portrait: false, trackPx: 0, best: loadBest(), clock: 0, lastFrame: 0, frozen: false,
    meter: { bar: 0, peak: 0 }, said: 1000, sharing: share.createWatch(),
  };
  const set = (patch) => { app = { ...app, ...patch }; };
  const language = () => words.find(app.language);
  const says = () => copy.forMode(app.mode, language(), app.local, Boolean(app.micHandle));
  /** True on a phone or tablet, where the speech service needs the microphone to itself. Read when asked, not once. */
  const alone = () => share.startsAlone({ handheld: root.matchMedia('(pointer: coarse)').matches });

  const hands = controls.create({
    surface: at('sky'),
    isFlying: () => app.state === 'flying',
    byHand: () => app.mode === 'space',
  });
  const talk = voice.create({ onProblem: wordTrouble });

  function show(name) {
    SCREENS.forEach((id) => { at(`screen-${id}`).hidden = id !== name; });
    const first = name ? at(`screen-${name}`).querySelector('button:not([hidden])') : null;
    if (first) first.focus({ preventScroll: true });
    else if (doc.activeElement && doc.activeElement !== doc.body) doc.activeElement.blur();
  }

  /** Keeps a phone or laptop screen from dimming while someone is playing by voice. */
  async function keepAwake(isWanted) {
    try {
      if (isWanted && !app.wake && root.navigator.wakeLock) set({ wake: await root.navigator.wakeLock.request('screen') });
      if (!isWanted && app.wake) {
        const lock = app.wake;
        set({ wake: null });
        await lock.release();
      }
    } catch (error) {
      set({ wake: null }); // the browser refused; the screen may dim but play is unaffected
    }
  }

  function closeMic() {
    if (app.micHandle) app.micHandle.close();
    set({ micHandle: null });
  }

  function showProblem(help) {
    talk.end();
    keepAwake(false);
    closeMic();
    ui.problemTitle.textContent = help.title;
    ui.problemLead.textContent = help.lead;
    ui.problemSteps.replaceChildren(...help.steps.map(listItem));
    ui.problemAddress.textContent = `This game's address is ${root.location.href}`;
    ui.problemAddress.hidden = !ADDRESS_HELPS.includes(help.kind);
    ui.problemRetry.textContent = help.retry || 'Try the microphone again';
    ui.problemHum.hidden = !help.retry; // word-play problems: humming is still on offer
    set({ state: 'problem', mode: null, calibration: null, ear: null, game: null });
    show('problem');
  }

  const micProblem = (errorName) => showProblem(mic.explainProblem(errorName));

  /** A word-play failure. Some devices cannot share the microphone, so the meter gives it up first. */
  function wordTrouble(kind) {
    if (kind === 'no-sound' && app.micHandle) {
      closeMic();
      set({ calibration: null, ear: null });
      if (app.state === 'flying') talk.begin(app.language, app.local);
      return;
    }
    showProblem(copy.wordProblem(kind, language()));
  }

  function beginListening() {
    ui.listenTitle.textContent = 'Listening to the room';
    ui.listenText.textContent = 'Stay quiet for three seconds while the game sets its sensitivity.';
    app.micHandle.wake();
    set({ state: 'listening', readings: [], listened: 0, calibration: null, ear: null });
    show('listening');
  }

  /** @param {string} wanted 'mic' for humming or 'words' for spoken words */
  async function startMic(wanted) {
    if (app.state === 'asking') return;
    closeMic();
    ui.listenTitle.textContent = 'Waiting for the microphone';
    ui.listenText.textContent = 'If your browser asks whether this page may use the microphone, choose Allow.';
    set({ state: 'asking', mode: null, wanted, calibration: null, ear: null });
    show('listening');
    try {
      const handle = await app.openMic();
      if (app.state !== 'asking') { // the player chose another way to play while the browser was still asking
        handle.close();
        return;
      }
      if (wanted === 'words' && alone()) { // only the permission was needed: no meter, so words are heard from the start
        handle.close();
        set({ mode: 'words' });
        showReady();
        return;
      }
      handle.onEnded(() => { if (app.micHandle === handle) micProblem('ended'); });
      set({ micHandle: handle, mode: wanted });
      beginListening();
    } catch (error) {
      if (app.state === 'asking') micProblem(error && error.name ? error.name : 'unknown');
    }
  }

  function showReady() {
    const text = says();
    ui.readyRoom.textContent = app.mode === 'mic' ? copy.ROOMS[app.calibration.room] : text.room;
    ui.readyHow.replaceChildren(...text.how.map(listItem));
    ui.readySwitch.textContent = text.switchTo;
    ui.readyLocal.hidden = !(app.mode === 'words' && app.localStatus === 'downloadable');
    ui.readyNote.hidden = true;
    set({ state: 'ready' });
    show('ready');
  }

  function startSpace() {
    talk.end();
    closeMic();
    set({ mode: 'space', calibration: null, ear: null });
    showReady();
  }

  function showLanguages() {
    set({ wanted: 'words' });
    if (!speech.supported()) {
      showProblem(copy.wordProblem('unsupported', language()));
      return;
    }
    Array.from(ui.languages.children).forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.code === app.language));
    });
    set({ state: 'language' });
    show('language');
    const current = ui.languages.querySelector('[aria-pressed="true"]');
    if (current) current.focus({ preventScroll: true });
  }

  async function chooseLanguage(code) {
    if (app.state !== 'language') return;
    remember(LANGUAGE_KEY, code);
    set({ state: 'choosing', language: code, local: false, localStatus: 'unknown' });
    const status = await speech.localStatus(language().tag);
    if (app.state !== 'choosing') return;
    set({ localStatus: status, local: status === 'available' });
    if (app.micHandle && app.calibration && !alone()) {
      set({ mode: 'words' });
      showReady();
    } else {
      set({ state: 'language' });
      startMic('words');
    }
  }

  /** The player asked to keep their voice on the device: the browser downloads the language once. */
  async function keepLocal() {
    ui.readyLocal.hidden = true;
    ui.readyNote.hidden = false;
    ui.readyNote.textContent = 'Asking your browser to download the language. This can take a minute.';
    const isInstalled = await speech.installLocal(language().tag);
    if (app.state !== 'ready') return;
    set({ local: isInstalled, localStatus: isInstalled ? 'available' : app.localStatus });
    showReady();
    ui.readyNote.hidden = false;
    ui.readyNote.textContent = isInstalled
      ? 'Done. Your words now stay on this device.'
      : 'The download did not finish, so listening stays online for now.';
  }

  function keepListening(rms, dt) {
    const listened = app.listened + dt;
    set({ readings: [...app.readings, rms], listened });
    ui.listenBar.style.transform = `scaleX(${Math.min(1, listened / LISTEN_SECONDS)})`;
    if (listened < LISTEN_SECONDS) return;
    const measured = sound.calibrate(app.readings);
    if (measured.room === 'silent') {
      micProblem('silent');
      return;
    }
    const calibration = app.mode === 'words'
      ? { ...measured, clapPeak: Math.max(measured.clapPeak, WORD_PLAY_CLAP) }
      : measured;
    set({ calibration, ear: sound.createEar(calibration) });
    showReady();
  }

  function beginFlight() {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    hands.reset();
    set({
      state: 'flying', grace: 0, blastHintUntil: 0, sharing: share.createWatch(),
      game: world.createWorld({ w: app.width, seed, control: app.mode === 'words' ? 'steps' : 'float' }),
    });
    if (app.mode === 'words') talk.begin(app.language, app.local);
    keepAwake(true);
    show(null);
  }

  function finishFlight() {
    const score = app.game.score;
    const isBest = score > app.best;
    const kept = isBest ? remember(BEST_KEY, score) : true;
    ui.overScore.textContent = score ? `You gathered ${copy.starWord(score)}.` : 'You gathered no stars this time.';
    ui.overBest.textContent =
      (isBest ? 'That is your best flight on this computer.' : app.best ? `Your best is ${app.best}.` : '') +
      (kept ? '' : ' This browser would not save it, so it will be forgotten when the page closes.');
    ui.overSwitch.textContent = says().switchTo;
    set({ state: 'over', best: Math.max(app.best, score) });
    show('over');
  }

  function switchInput() {
    if (app.mode === 'words') showLanguages();
    else if (app.mode === 'mic' && app.micHandle) beginListening();
    else startMic('mic');
  }

  function retry() {
    if (app.wanted === 'words') showLanguages();
    else startMic('mic');
  }

  function backToTitle() {
    closeMic();
    set({ state: 'title', mode: null, calibration: null, ear: null });
    show('title');
  }

  function pause() {
    if (app.state !== 'flying') return;
    talk.end(); // the microphone is not sent anywhere while the game is paused
    hands.reset();
    keepAwake(false);
    set({ state: 'paused' });
    show('paused');
  }

  function resume() {
    if (app.state !== 'paused') return;
    if (app.micHandle) app.micHandle.wake();
    set({ state: 'flying', grace: RESUME_GRACE, sharing: share.createWatch() });
    if (app.mode === 'words') talk.begin(app.language, app.local);
    keepAwake(true);
    show(null);
  }

  /** One frame of input from whichever way of playing is in use. */
  function hearInput(dt) {
    const byHand = app.mode === 'space' ? hands.read() : { lift: 0, clap: false };
    const spoken = app.mode === 'words' ? talk.take() : { moves: [], blast: false };
    const reading = app.micHandle ? app.micHandle.read() : { rms: 0, peak: 0 };
    if (!app.micHandle || !app.ear) return { ...byHand, ...spoken, ...reading };
    const heard = sound.hear(app.ear, reading, dt);
    set({ ear: heard.ear });
    return { lift: app.mode === 'mic' ? heard.lift : byHand.lift, clap: heard.clap || byHand.clap, ...spoken, ...reading };
  }

  /** Word play on a phone that cannot share its microphone: the meter hears a voice but no words come back. */
  function watchSharing(heard, dt) {
    const voiced = Boolean(app.calibration) && heard.rms > app.calibration.humOn;
    const out = share.watchStep(app.sharing, { voiced, heard: Boolean(talk.status().heard), dt });
    set({ sharing: out.watch });
    if (out.deaf) wordTrouble('no-sound'); // closes the meter and starts listening again
  }

  function meterFrom(heard, dt) {
    if (app.mode === 'space') {
      const target = heard.lift > 0 ? 0.8 : 0;
      return { bar: app.meter.bar + (target - app.meter.bar) * (1 - Math.exp(-dt / 0.08)), peak: 0 };
    }
    if (!app.micHandle) return { bar: 0, peak: 0 };
    const scale = app.calibration || UNMEASURED;
    return {
      bar: Math.max(sound.meterPosition(heard.rms, scale), app.meter.bar * Math.exp(-dt / 0.18)),
      peak: Math.max(sound.meterPosition(heard.peak, scale), app.meter.peak * Math.exp(-dt / 0.6)),
    };
  }

  function fly(heard, dt) {
    if (app.grace > 0) {
      set({ grace: app.grace - dt });
      return;
    }
    const game = world.step(app.game, { ...heard, w: app.width }, dt);
    const types = game.events.map((event) => event.type);
    painter.react(game.events, calm);
    if (types.includes('over')) {
      talk.end();
      keepAwake(false);
    }
    set({
      game,
      state: types.includes('over') ? 'ending' : app.state,
      blastHintUntil: types.includes('earned') ? app.clock + BLAST_HINT_SECONDS : app.blastHintUntil,
    });
    if (app.state === 'ending' && game.overTime >= ENDING_SECONDS) finishFlight();
  }

  /** Behind the menus the lantern hovers on its own, steering gently towards a slow wave. */
  function driftIdle(dt) {
    const lantern = app.idle.lantern;
    const wanted = world.H * (app.portrait ? 0.2 : 0.44) + Math.sin(app.clock * 0.6) * 30;
    const lift = world.HOVER_LIFT + (lantern.y - wanted) * 0.01 + lantern.vy * 0.004;
    set({ idle: world.step({ ...app.idle, time: 0 }, { lift, clap: false, w: app.width }, dt) });
  }

  function hintNow() {
    if (app.state !== 'flying') return '';
    if (app.grace > 0) return 'Get ready';
    const text = says();
    if (text.blast && app.game.blasts > 0 && app.clock < app.blastHintUntil) return text.blast;
    if (app.game.time < RISE_HINT_UNTIL) return text.rise;
    const canClap = app.mode !== 'words' || Boolean(app.micHandle);
    return canClap && app.game.time < PULSE_HINT_UNTIL ? text.pulse : '';
  }

  /** In word play, shows what the speech service heard, so a missed word can be told from a slow one. */
  function heardNow() {
    if (app.mode !== 'words' || app.state !== 'flying') return '';
    const status = talk.status();
    if (!status.listening) return 'Not listening yet';
    if (!status.heard) return status.local ? 'Listening on this device' : 'Listening online';
    return `Heard “${status.heard.slice(-HEARD_LENGTH)}”, ${status.understood ? `did: ${status.understood}` : 'no command'}`;
  }

  function labelNow() {
    if (!app.mode) return 'Mic off';
    return says().label + (app.mode === 'words' && !app.micHandle ? ', meter off' : '');
  }

  /** Everything that happens in one frame. The test hook calls this directly with a fixed step. */
  function tick(dt) {
    set({ clock: app.clock + dt });
    const heard = hearInput(dt);
    set({ meter: meterFrom(heard, dt) });
    if (app.state === 'listening') keepListening(heard.rms, dt);
    if (app.state === 'flying' && app.mode === 'words' && app.micHandle) watchSharing(heard, dt);
    if (FLIGHT_STATES.includes(app.state)) fly(heard, dt);
    else if (app.state !== 'paused') driftIdle(dt);
    const game = app.game;
    const inFlight = Boolean(game) && (app.state === 'paused' || FLIGHT_STATES.includes(app.state));
    painter.frame(inFlight ? game : app.idle, app.clock, dt, { calm, dim: app.state === 'paused' ? 1 : 0, ring: inFlight });
    display.render({
      state: app.state, score: game ? game.score : 0, best: app.best, flame: game ? game.lantern.flame : world.FLAMES,
      blasts: inFlight && app.mode === 'words' ? game.blasts : null,
      label: labelNow(), heard: heardNow(), hint: hintNow(), meter: app.meter, trackPx: app.trackPx,
      micOn: Boolean(app.micHandle), calibration: app.calibration, showHum: app.mode === 'mic',
    });
  }

  function loop(now) {
    const dt = Math.min(Math.max((now - app.lastFrame) / 1000, 0), 0.1);
    set({ lastFrame: now });
    if (!app.frozen) tick(dt);
    root.requestAnimationFrame(loop);
  }

  function fitView() {
    const fit = painter.fit();
    set({ width: fit.w, portrait: fit.portrait, trackPx: ui.meterTrack.clientHeight });
  }

  function view() {
    const game = app.game;
    const lantern = (game || app.idle).lantern;
    return {
      state: app.state, mode: app.mode, best: app.best, width: Math.round(app.width), portrait: app.portrait,
      screen: SCREENS.find((id) => !at(`screen-${id}`).hidden) || null,
      score: game ? game.score : null, flame: game ? game.lantern.flame : null, blasts: game ? game.blasts : null,
      lanternX: Math.round(lantern.x), lanternY: Math.round(lantern.y), lanternSpeed: Number(lantern.vy.toFixed(1)),
      row: lantern.row, col: lantern.col, clouds: game ? game.clouds.length : 0, stars: game ? game.stars.length : 0,
      time: game ? Number(game.time.toFixed(2)) : 0, pulseCharge: game ? game.pulseCharge : null,
      calibration: app.calibration, meter: app.meter, micSettings: app.micHandle ? app.micHandle.settings : null,
      language: app.language, local: app.local, localStatus: app.localStatus, voice: talk.status(), awake: Boolean(app.wake),
    };
  }

  words.LANGUAGES.forEach((each) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'language';
    button.dataset.code = each.code;
    button.lang = each.code;
    button.textContent = each.name;
    button.title = each.english;
    button.addEventListener('click', () => chooseLanguage(each.code));
    ui.languages.append(button);
  });

  const buttons = {
    'start-mic': () => startMic('mic'), 'start-words': showLanguages, 'start-space': startSpace,
    'listen-space': startSpace, 'language-back': backToTitle, begin: beginFlight, 'ready-switch': switchInput,
    'ready-local': keepLocal, 'problem-space': startSpace, 'problem-retry': retry, 'problem-hum': () => startMic('mic'), resume, again: beginFlight,
    'over-switch': switchInput,
  };
  Object.entries(buttons).forEach(([id, handler]) => at(id).addEventListener('click', handler));
  root.addEventListener('blur', pause);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) pause(); });
  root.addEventListener('resize', fitView);

  // A small hook for checking the game without a real microphone, a real voice or a visible window.
  root.Lantern.testing = Object.freeze({
    view,
    freeze: (isFrozen) => set({ frozen: isFrozen !== false }),
    useMic: (opener) => set({ openMic: opener }),
    place: (patch) => set({ game: { ...app.game, ...patch } }),
    say: (text, isFinal) => {
      set({ said: app.said + 1 });
      talk.hear({ index: app.said, alternatives: [text], isFinal: isFinal !== false });
    },
    tick: (dt, times) => {
      for (let i = 0; i < (times || 1); i += 1) tick(dt);
      return view();
    },
  });

  fitView();
  root.requestAnimationFrame((now) => {
    set({ lastFrame: now });
    loop(now);
  });
})(self);
