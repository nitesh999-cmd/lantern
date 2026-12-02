/*
 * Lantern: listening for spoken words with the browser's own speech recognition.
 * It prefers recognition on the device when the browser has the language installed,
 * and otherwise uses the browser's online speech service.
 */
(function (root) {
  'use strict';

  const RESTART_MS = 250;
  const QUICK_END_MS = 1000;
  const MAX_QUICK_ENDS = 6;
  const PHRASE_BOOST = 6;
  const FATAL = Object.freeze({
    'not-allowed': 'blocked',
    'service-not-allowed': 'blocked',
    network: 'offline',
    'audio-capture': 'no-sound',
  });

  const recogniserClass = () => root.SpeechRecognition || root.webkitSpeechRecognition || null;
  const supported = () => Boolean(recogniserClass());

  /** @returns {Promise<string>} 'available', 'downloadable', 'downloading', 'unavailable' or 'unknown' */
  async function localStatus(tag) {
    const Recogniser = recogniserClass();
    if (!Recogniser || typeof Recogniser.available !== 'function') return 'unknown';
    try {
      return await Recogniser.available({ langs: [tag], processLocally: true });
    } catch (error) {
      return 'unknown'; // older browsers reject the question itself; the caller then listens online
    }
  }

  /** Asks the browser to download a language so words can be understood on the device. Needs a click. */
  async function installLocal(tag) {
    const Recogniser = recogniserClass();
    if (!Recogniser || typeof Recogniser.install !== 'function') return false;
    try {
      return Boolean(await Recogniser.install({ langs: [tag], processLocally: true }));
    } catch (error) {
      return false; // the caller tells the player the download did not finish
    }
  }

  function configure(recogniser, tag, useLocal, phrases) {
    recogniser.lang = tag;
    recogniser.continuous = true;
    recogniser.interimResults = true;
    recogniser.maxAlternatives = 3;
    if (useLocal) recogniser.processLocally = true;
    if (!phrases.length) return true;
    try {
      recogniser.phrases = phrases.map((phrase) => new root.SpeechRecognitionPhrase(phrase, PHRASE_BOOST));
      return true;
    } catch (error) {
      return false; // this browser has no phrase hints; listening carries on without them
    }
  }

  /**
   * Starts listening and keeps listening, restarting after pauses, until stop() is called.
   * @param {{tag: string, local: boolean, phrases: string[],
   *   onStart: (info: {local: boolean}) => void,
   *   onResult: (result: {index: number, alternatives: string[], isFinal: boolean}) => void,
   *   onProblem: (kind: string) => void}} options
   * @returns {{stop: () => void}}
   */
  function listen(options) {
    const Recogniser = recogniserClass();
    let wanted = true;
    let current = null;
    let useLocal = Boolean(options.local);
    let usePhrases = useLocal && Boolean(root.SpeechRecognitionPhrase);
    let quickEnds = 0;
    let startedAt = 0;
    let restartTimer = 0;

    function fail(kind) {
      wanted = false;
      options.onProblem(kind);
    }

    function onError(code) {
      if (code === 'phrases-not-supported') {
        usePhrases = false; // the restart below listens without hints
      } else if (code === 'language-not-supported' && useLocal) {
        useLocal = false; // not installed on this device after all: use the online service
        usePhrases = false;
      } else if (code === 'language-not-supported') {
        fail('language');
      } else if (FATAL[code]) {
        fail(FATAL[code]);
      }
      // 'no-speech' and 'aborted' are ordinary pauses; the end handler restarts listening.
    }

    function onEnd() {
      current = null;
      if (!wanted) return;
      quickEnds = Date.now() - startedAt < QUICK_END_MS ? quickEnds + 1 : 0;
      if (quickEnds >= MAX_QUICK_ENDS) {
        fail('stalled');
        return;
      }
      restartTimer = root.setTimeout(begin, RESTART_MS * (1 + quickEnds));
    }

    function begin() {
      if (!wanted) return;
      const recogniser = new Recogniser();
      usePhrases = configure(recogniser, options.tag, useLocal, usePhrases ? options.phrases : []) && usePhrases;
      recogniser.onstart = () => options.onStart({ local: useLocal });
      recogniser.onerror = (event) => onError(event.error);
      recogniser.onend = onEnd;
      recogniser.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          options.onResult({
            index: i,
            alternatives: Array.from(result, (guess) => guess.transcript),
            isFinal: result.isFinal,
          });
        }
      };
      current = recogniser;
      startedAt = Date.now();
      try {
        recogniser.start();
      } catch (error) {
        fail('blocked');
      }
    }

    begin();
    return {
      stop() {
        wanted = false;
        root.clearTimeout(restartTimer);
        if (!current) return;
        current.onresult = null;
        current.abort();
      },
    };
  }

  root.Lantern.speech = Object.freeze({ supported, localStatus, installLocal, listen });
})(self);
