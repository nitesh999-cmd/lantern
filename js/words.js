/*
 * Lantern: turning heard text into commands (up, down, left, right, blast, stop).
 * Pure functions only, so the same file runs in the browser and under `node --test`.
 */
(function (root, factory) {
  const vocab = typeof module === 'object' && module.exports ? require('./vocab.js') : root.Lantern.vocab;
  const api = factory(vocab);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Lantern.words = api;
  }
})(typeof self !== 'undefined' ? self : this, function (vocab) {
  'use strict';

  const COMMANDS = ['up', 'down', 'left', 'right', 'blast', 'stop'];
  const PREFIX_FROM = 4; // words this long also match longer forms: "down" hears "downwards"
  const NO_SPACES = /[㐀-鿿]/; // Chinese is written without spaces between words

  /** `tag` is the code the browser's speech service is asked to listen for. */
  const LANGUAGES = Object.freeze([
    { code: 'en', name: 'English', english: 'English', tag: 'en-US', dir: 'ltr' },
    { code: 'te', name: 'తెలుగు', english: 'Telugu', tag: 'te-IN', dir: 'ltr' },
    { code: 'hi', name: 'हिन्दी', english: 'Hindi', tag: 'hi-IN', dir: 'ltr' },
    { code: 'zh', name: '中文', english: 'Mandarin Chinese', tag: 'zh-CN', dir: 'ltr' },
    { code: 'es', name: 'Español', english: 'Spanish', tag: 'es-ES', dir: 'ltr' },
    { code: 'fr', name: 'Français', english: 'French', tag: 'fr-FR', dir: 'ltr' },
    { code: 'ar', name: 'العربية', english: 'Arabic', tag: 'ar-SA', dir: 'rtl' },
    { code: 'bn', name: 'বাংলা', english: 'Bengali', tag: 'bn-IN', dir: 'ltr' },
    { code: 'pt', name: 'Português', english: 'Portuguese', tag: 'pt-BR', dir: 'ltr' },
    { code: 'ru', name: 'Русский', english: 'Russian', tag: 'ru-RU', dir: 'ltr' },
    { code: 'ur', name: 'اردو', english: 'Urdu', tag: 'ur-PK', dir: 'rtl' },
  ]);

  /** Folds away differences that do not change the word: capitals, accents, vowel marks, letter variants. */
  function normalise(text) {
    return String(text)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // accents on Latin and Cyrillic letters
      .normalize('NFC')
      .toLowerCase()
      .replace(/[ً-ٰٟـ‌‍]/g, '') // Arabic vowel marks, stretching, invisible joiners
      .replace(/[آأإٱ]/g, 'ا') // forms of alef
      .replace(/[ىي]/g, 'ی') // forms of yeh
      .replace(/ك/g, 'ک') // forms of kaf
      .replace(/ँ/g, 'ं') // Devanagari nasal marks
      .replace(/़/g, ''); // Devanagari dot below
  }

  /** Every word a language understands, including the English ones, since players mix languages. */
  function buildIndex(code) {
    const lists = code === 'en' ? [vocab.en] : [vocab.en, vocab[code]];
    const pairs = lists.flatMap((list) =>
      COMMANDS.flatMap((command) => list[command].map((word) => [normalise(word), command]))
    );
    const exact = new Map(pairs);
    return { exact, longestFirst: [...exact.keys()].sort((a, b) => b.length - a.length) };
  }

  const INDEX = Object.freeze(Object.fromEntries(LANGUAGES.map(({ code }) => [code, buildIndex(code)])));

  function commandForToken(token, index) {
    if (index.exact.has(token)) return index.exact.get(token);
    const stem = index.longestFirst.find((word) => [...word].length >= PREFIX_FROM && token.startsWith(word));
    return stem ? index.exact.get(stem) : null;
  }

  function commandsInJoined(token, index) {
    const found = [];
    let at = 0;
    while (at < token.length) {
      const word = index.longestFirst.find((candidate) => token.startsWith(candidate, at));
      if (word) found.push(index.exact.get(word));
      at += word ? word.length : 1;
    }
    return found;
  }

  /**
   * @param {string} text what the speech service heard
   * @param {string} code language code such as 'te'
   * @returns {string[]} commands in the order they were spoken
   */
  function commandsIn(text, code) {
    const index = INDEX[code] || INDEX.en;
    return normalise(text)
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter(Boolean)
      .flatMap((token) => (NO_SPACES.test(token) ? commandsInJoined(token, index) : [commandForToken(token, index)]))
      .filter(Boolean);
  }

  const createTracker = () => ({ emitted: {} });

  /**
   * Speech services send the same sentence many times as it grows and gets corrected.
   * This returns only the commands that are new since the last time, so each word fires once.
   * @param {{emitted: object}} tracker from createTracker or a previous call
   * @param {{index: number, alternatives: string[], isFinal: boolean}} result
   */
  function follow(tracker, result, code) {
    const already = tracker.emitted[result.index] || 0;
    const best = commandsIn(result.alternatives[0] || '', code);
    const useOtherGuess = result.isFinal && already === 0 && best.length === 0;
    const heard = useOtherGuess
      ? result.alternatives.slice(1).map((guess) => commandsIn(guess, code)).find((list) => list.length) || []
      : best;
    return {
      tracker: { emitted: { ...tracker.emitted, [result.index]: Math.max(already, heard.length) } },
      commands: heard.slice(already),
    };
  }

  const find = (code) => LANGUAGES.find((language) => language.code === code) || LANGUAGES[0];

  /** The example word shown to the player for each command. */
  const examples = (code) => Object.fromEntries(COMMANDS.map((command) => [command, vocab[find(code).code][command][0]]));

  /** Words handed to an on-device speech service so it leans towards them. */
  const phrases = (code) => [...new Set([...COMMANDS.flatMap((command) => vocab[find(code).code][command]), ...COMMANDS, 'bright'])];

  /** Picks a starting language from the browser's own language, such as "te-IN". */
  function guess(browserLanguage) {
    const short = String(browserLanguage || '').toLowerCase().split('-')[0];
    return find(short === 'cmn' ? 'zh' : short).code;
  }

  return Object.freeze({ LANGUAGES, COMMANDS, normalise, commandsIn, createTracker, follow, find, examples, phrases, guess });
});
