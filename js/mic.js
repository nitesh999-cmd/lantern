/*
 * Lantern: the microphone. Opens it, reads its loudness, and explains failures in plain words.
 * Nothing here is ever played back through the speakers.
 */
(function (root, factory) {
  const sound = typeof module === 'object' && module.exports ? require('./sound.js') : root.Lantern.sound;
  const api = factory(root, sound);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Lantern.mic = api;
  }
})(typeof self !== 'undefined' ? self : this, function (root, sound) {
  'use strict';

  const WINDOW_SAMPLES = 2048; // about a twenty-fifth of a second per reading, so a clap cannot fall between frames

  const HELP = Object.freeze({
    blocked: {
      title: 'The microphone is blocked',
      lead: 'This page is not allowed to use the microphone. Try these in order:',
      steps: [
        'Click the padlock or microphone icon beside the address bar and set Microphone to Allow.',
        'If this window has no address bar, open the address below in Chrome or Edge instead.',
        'If it is still blocked, open Windows Settings, then Privacy and security, then Microphone, and switch on access for your browser.',
      ],
    },
    missing: {
      title: 'No microphone was found',
      lead: 'The computer did not offer a microphone.',
      steps: [
        'Plug in a microphone or headset.',
        'If your laptop has one built in, open Windows Settings, then System, then Sound, and check that it appears under Input and is switched on.',
      ],
    },
    busy: {
      title: 'The microphone would not start',
      lead: 'Another app may be holding on to it.',
      steps: ['Close any video call or voice recorder that is open.', 'Then try the microphone again.'],
    },
    unsupported: {
      title: 'This window cannot use a microphone',
      lead: 'The game needs a browser that can listen.',
      steps: ['Open the address below in Chrome or Edge, and the microphone will be offered there.'],
    },
    silent: {
      title: 'No sound is coming through',
      lead: 'The microphone is switched on, but it is sending silence.',
      steps: [
        'Check that it is not muted. Many laptops have a mute key, and headsets often have a switch on the cable.',
        'Then try the microphone again.',
      ],
    },
    ended: {
      title: 'The microphone stopped',
      lead: 'It may have been unplugged or switched off.',
      steps: ['Plug it back in, then try the microphone again.'],
    },
    unknown: {
      title: 'The microphone did not start',
      lead: 'Something went wrong while opening it.',
      steps: ['Check that it is plugged in and switched on, then try the microphone again.'],
    },
  });

  const KIND_BY_ERROR = Object.freeze({
    NotAllowedError: 'blocked',
    PermissionDeniedError: 'blocked',
    SecurityError: 'blocked',
    NotFoundError: 'missing',
    DevicesNotFoundError: 'missing',
    OverconstrainedError: 'missing',
    NotReadableError: 'busy',
    TrackStartError: 'busy',
    AbortError: 'busy',
    Unsupported: 'unsupported',
    silent: 'silent',
    ended: 'ended',
  });

  /**
   * @param {string} errorName the name of a getUserMedia error, or 'silent' / 'ended'
   * @returns {{kind: string, title: string, lead: string, steps: string[]}}
   */
  function explainProblem(errorName) {
    const kind = KIND_BY_ERROR[errorName] || 'unknown';
    return { kind, ...HELP[kind] };
  }

  function unsupported() {
    const error = new Error('Microphone access is not available in this window');
    error.name = 'Unsupported';
    return error;
  }

  /**
   * Asks for the microphone. Must be called from a click.
   * @returns {Promise<{read: () => {rms: number, peak: number}, close: () => void,
   *   wake: () => void, onEnded: (handler: () => void) => void, settings: object}>}
   */
  async function open() {
    const devices = root.navigator && root.navigator.mediaDevices;
    const AudioContextClass = root.AudioContext || root.webkitAudioContext;
    if (!root.isSecureContext || !devices || !devices.getUserMedia || !AudioContextClass) throw unsupported();

    // Processing is switched off on purpose: noise suppression swallows a steady hum,
    // and automatic gain would lift the room noise that was just measured.
    const stream = await devices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
    const context = new AudioContextClass();
    if (context.state === 'suspended') await context.resume();

    const analyser = context.createAnalyser();
    analyser.fftSize = WINDOW_SAMPLES;
    analyser.smoothingTimeConstant = 0;
    context.createMediaStreamSource(stream).connect(analyser);

    const samples = new Float32Array(analyser.fftSize);
    const track = stream.getAudioTracks()[0];
    return {
      read() {
        analyser.getFloatTimeDomainData(samples);
        return sound.rmsAndPeak(samples);
      },
      wake() {
        // Best effort: if the browser refuses, the meter simply stays flat and the player can listen again.
        if (context.state === 'suspended') context.resume().catch(() => undefined);
      },
      close() {
        stream.getTracks().forEach((each) => each.stop());
        context.close().catch(() => undefined); // already closed is fine
      },
      onEnded(handler) {
        if (track) track.addEventListener('ended', handler, { once: true });
      },
      settings: track && track.getSettings ? track.getSettings() : {},
    };
  }

  return Object.freeze({ explainProblem, open });
});
