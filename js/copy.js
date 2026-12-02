/*
 * Lantern: what the game says to the player, for each way of playing.
 */
(function (root) {
  'use strict';

  const { words, world } = root.Lantern;

  // Wraps a word from another language so right-to-left scripts sit correctly inside an English sentence.
  const quote = (word) => `“⁨${word}⁩”`;
  const starWord = (count) => (count === 1 ? '1 star' : `${count} stars`);

  const ROOMS = Object.freeze({
    quiet: 'Your room is quiet, so a soft hum is enough.',
    'some-noise': 'Your room has some background noise, so hum a little louder than feels natural.',
    loud: 'Your room is loud. You will need a strong, steady hum, and some claps may be missed. A quieter spot will play better.',
  });

  const HUM = Object.freeze({
    label: 'Mic',
    how: ['Hum, sing or whistle to rise.', 'Go quiet to sink.', 'Clap once to clear the nearest storm cloud.'],
    rise: 'Hum to rise. Go quiet to sink.',
    pulse: 'Clap to clear the nearest storm cloud.',
    switchTo: 'Listen to the room again',
  });

  const HANDS = Object.freeze({
    label: 'Keys or touch, mic off',
    room: 'The microphone is off, so your voice will not move the lantern on this flight. The space bar or a finger does instead.',
    how: [
      'Hold the space bar, or press and hold anywhere on the sky, to rise.',
      'Let go to sink.',
      'One quick tap clears the nearest storm cloud.',
    ],
    rise: 'Hold the space bar, or press and hold the sky, to rise. Let go to sink.',
    pulse: 'One quick tap clears the nearest storm cloud.',
    switchTo: 'Try the microphone',
  });

  function wordPlay(language, local, canClap) {
    const say = words.examples(language.code);
    return {
      label: `Words, ${language.name}`,
      room: local
        ? `Listening for ${language.english} on this device. Nothing is sent online.`
        : `Listening for ${language.english} through your browser's online speech service, and only while a flight is on.`,
      how: [
        `Say ${quote(say.up)}, ${quote(say.down)}, ${quote(say.left)} or ${quote(say.right)} once. The lantern keeps going that way.`,
        `Say ${quote(say.stop)} to hold it where it is.`,
        ...(canClap ? ['Clap once to clear the nearest storm cloud.'] : []), // no meter, no clap

        `Every ${world.BLAST_EVERY} stars earns a blast. Say ${quote(say.blast)} to clear the whole sky.`,
      ],
      rise: `Say ${quote(say.up)} or ${quote(say.down)} once and it keeps going. Say ${quote(say.stop)} to hold still.`,
      pulse: 'Clap to clear the nearest storm cloud.',
      blast: `Blast ready. Say ${quote(say.blast)} to clear the whole sky.`,
      switchTo: 'Change language',
    };
  }

  /**
   * @param {string} mode 'mic' (humming), 'words' or 'space' (keys or touch)
   * @param {boolean} canClap in word play, whether the meter is on to hear a clap
   */
  function forMode(mode, language, local, canClap) {
    if (mode === 'words') return wordPlay(language, local, canClap);
    return mode === 'space' ? HANDS : HUM;
  }

  const WORD_PROBLEMS = Object.freeze({
    unsupported: () => ({
      title: 'This browser cannot understand words',
      lead: 'It has no speech recognition built in.',
      steps: ['Open the game in Chrome, Edge or Safari to play by words.', 'Or play by humming, which works in every browser.'],
    }),
    blocked: () => ({
      title: 'The browser would not listen for words',
      lead: 'Its speech service is blocked for this page.',
      steps: [
        'Click the padlock or microphone icon beside the address bar and allow the microphone.',
        'Some browsers switch speech recognition off altogether. Chrome, Edge and Safari have it.',
      ],
    }),
    offline: (language) => ({
      title: 'The speech service could not be reached',
      lead: `In this browser, understanding ${language.english} needs the internet.`,
      steps: ['Check the internet connection, then try again.', 'Or play by humming, which needs no internet.'],
    }),
    language: (language) => ({
      title: `This browser cannot understand ${language.english}`,
      lead: 'Its speech service does not offer that language.',
      steps: ['Choose another language, or try Chrome.', 'English words work whichever language you choose.'],
    }),
    stalled: () => ({
      title: 'Listening keeps stopping',
      lead: 'The speech service starts and then stops straight away.',
      steps: ['Close other tabs or apps that are using the microphone.', 'Then try again, or play by humming.'],
    }),
    'no-sound': () => ({
      title: 'The speech service cannot hear the microphone',
      lead: 'Something else on this device may be holding on to it.',
      steps: ['Close other apps that are using the microphone.', 'Then try again, or play by humming.'],
    }),
  });

  /** Plain-words help for a word-play failure, in the same shape as the microphone help. */
  function wordProblem(kind, language) {
    const known = WORD_PROBLEMS[kind] ? kind : 'stalled';
    return { kind: known, retry: 'Try words again', ...WORD_PROBLEMS[known](language) };
  }

  root.Lantern.copy = Object.freeze({ ROOMS, forMode, wordProblem, starWord });
})(self);
