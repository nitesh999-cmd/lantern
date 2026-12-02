/*
 * Lantern: word play. Joins the speech listener to the word matcher and queues up commands for the game.
 * Listening runs only between begin() and end(), which the game calls at the start and end of a flight.
 */
(function (root) {
  'use strict';

  const { speech, words } = root.Lantern;
  const SILENT = Object.freeze({ listening: false, local: false, heard: '', understood: '' });

  /** @param {{onProblem: (kind: string) => void}} hooks */
  function create(hooks) {
    let session = null;
    let language = 'en';
    let tracker = words.createTracker();
    let queue = [];
    let status = SILENT;

    /** Takes one result from the speech service (or from a test) and queues any new commands. */
    function hear(result) {
      const out = words.follow(tracker, result, language);
      tracker = out.tracker;
      queue = [...queue, ...out.commands];
      status = {
        ...status,
        heard: result.alternatives[0] || '',
        understood: words.commandsIn(result.alternatives[0] || '', language).join(', '),
      };
    }

    function end() {
      if (session) session.stop();
      session = null;
      queue = [];
      status = { ...status, listening: false };
    }

    function begin(code, local) {
      end();
      language = code;
      tracker = words.createTracker();
      status = { ...SILENT, local: Boolean(local) };
      session = speech.listen({
        tag: words.find(code).tag,
        local: Boolean(local),
        phrases: words.phrases(code),
        onStart: (info) => {
          tracker = words.createTracker(); // result numbers start again each time listening restarts
          status = { ...status, listening: true, local: info.local };
        },
        onResult: hear,
        onProblem: (kind) => {
          session = null;
          status = { ...status, listening: false };
          hooks.onProblem(kind);
        },
      });
    }

    /** Hands the game everything said since the last frame. */
    function take() {
      const said = queue;
      queue = [];
      return { moves: said.filter((command) => command !== 'blast'), blast: said.includes('blast') };
    }

    return { begin, end, take, hear, status: () => status };
  }

  root.Lantern.voice = Object.freeze({ create });
})(self);
