'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const words = require('../js/words.js');
const vocab = require('../js/vocab.js');

const COMMANDS = ['up', 'down', 'left', 'right', 'blast', 'stop'];
const CODES = ['en', 'te', 'hi', 'zh', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur'];
const heard = (text, code = 'en') => words.commandsIn(text, code);

test('there are eleven languages, each with a name, a listening code and words for every command', () => {
  assert.deepEqual(words.LANGUAGES.map((language) => language.code), CODES);
  for (const language of words.LANGUAGES) {
    assert.ok(language.name.length > 1 && language.english.length > 1);
    assert.match(language.tag, /^[a-z]{2,3}(-[A-Za-z]+)+$/);
    for (const command of COMMANDS) {
      assert.ok(vocab[language.code][command].length >= 3, `${language.code} needs more words for ${command}`);
    }
  }
});

test('no word means two different things in the same language', () => {
  for (const code of CODES) {
    const owner = new Map();
    for (const command of COMMANDS) {
      for (const word of [...vocab[code][command], ...(code === 'en' ? [] : vocab.en[command])]) {
        const key = words.normalise(word);
        assert.ok(!owner.has(key) || owner.get(key) === command, `${code}: "${word}" is both ${owner.get(key)} and ${command}`);
        owner.set(key, command);
      }
    }
  }
});

test('the first word listed for each command is understood in its own language', () => {
  for (const code of CODES) {
    for (const command of COMMANDS) {
      assert.deepEqual(heard(vocab[code][command][0], code), [command], `${code} ${command}`);
    }
  }
});

test('every listed word is understood, in every language', () => {
  for (const code of CODES) {
    for (const command of COMMANDS) {
      for (const word of vocab[code][command]) {
        assert.deepEqual(heard(word, code), [command], `${code}: "${word}" should mean ${command}`);
      }
    }
  }
});

test('English phrases, capitals, punctuation and longer forms all work', () => {
  assert.deepEqual(heard('go up'), ['up']);
  assert.deepEqual(heard('Move DOWN, please!'), ['down']);
  assert.deepEqual(heard('up up left'), ['up', 'up', 'left']);
  assert.deepEqual(heard('downwards'), ['down']);
  assert.deepEqual(heard('go right now and then blast'), ['right', 'blast']);
  assert.deepEqual(heard('bright'), ['blast']);
  assert.deepEqual(heard('hello lantern how are you'), []);
  assert.deepEqual(heard(''), []);
});

test('"stop" is a command of its own, in English and in the chosen language', () => {
  assert.deepEqual(heard('stop'), ['stop']);
  assert.deepEqual(heard('up stop'), ['up', 'stop']);
  assert.deepEqual(heard('Stopped.'), ['stop']);
  assert.deepEqual(heard('ఆగు', 'te'), ['stop']);
  assert.deepEqual(heard('रुको', 'hi'), ['stop']);
  assert.deepEqual(heard('stop', 'te'), ['stop']);
  assert.deepEqual(heard('停下', 'zh'), ['stop']);
});

test('short words are matched whole, so "upset" is not "up"', () => {
  assert.deepEqual(heard('upset'), []);
  assert.deepEqual(heard('topic'), []);
});

test('English words are understood whatever language is chosen', () => {
  for (const code of CODES) {
    assert.deepEqual(heard('up', code), ['up']);
    assert.deepEqual(heard('blast', code), ['blast']);
  }
});

test('Telugu, Hindi, Arabic and Chinese phrases', () => {
  assert.deepEqual(heard('పైకి వెళ్ళు', 'te'), ['up']);
  assert.deepEqual(heard('కుడి వైపు', 'te'), ['right']);
  assert.deepEqual(heard('కిందికి ఎడమ', 'te'), ['down', 'left']);
  assert.deepEqual(heard('ऊपर जाओ', 'hi'), ['up']);
  assert.deepEqual(heard('बाएँ', 'hi'), heard('बाएं', 'hi'));
  assert.deepEqual(heard('فَوْق', 'ar'), ['up']);
  assert.deepEqual(heard('向上向上左', 'zh'), ['up', 'up', 'left']);
  assert.deepEqual(heard('爆炸', 'zh'), ['blast']);
  assert.deepEqual(heard('往下 up', 'zh'), ['down', 'up']);
  assert.deepEqual(heard('вперёд', 'ru'), heard('вперед', 'ru'));
  assert.deepEqual(heard('atras', 'es'), heard('atrás', 'es'));
});

test('a growing sentence fires each word once, however often the browser revises it', () => {
  let tracker = words.createTracker();
  const hear = (index, alternatives, isFinal) => {
    const out = words.follow(tracker, { index, alternatives, isFinal }, 'en');
    tracker = out.tracker;
    return out.commands;
  };
  assert.deepEqual(hear(0, ['up'], false), ['up']);
  assert.deepEqual(hear(0, ['up'], false), []);
  assert.deepEqual(hear(0, ['up down'], false), ['down']);
  assert.deepEqual(hear(0, ['up down'], true), []);
  assert.deepEqual(hear(1, ['left'], false), ['left']);
  assert.deepEqual(hear(1, ['left left'], true), ['left']);
});

test('a word the browser first mishears still fires once it is corrected', () => {
  let tracker = words.createTracker();
  const first = words.follow(tracker, { index: 0, alternatives: ['app'], isFinal: false }, 'en');
  assert.deepEqual(first.commands, []);
  const second = words.follow(first.tracker, { index: 0, alternatives: ['up'], isFinal: false }, 'en');
  assert.deepEqual(second.commands, ['up']);
  assert.deepEqual(words.follow(second.tracker, { index: 0, alternatives: ['up'], isFinal: true }, 'en').commands, []);
});

test('when the best guess has no command, a final result may use the next guess', () => {
  const tracker = words.createTracker();
  const final = words.follow(tracker, { index: 0, alternatives: ['hop', 'up'], isFinal: true }, 'en');
  assert.deepEqual(final.commands, ['up']);
  const interim = words.follow(tracker, { index: 0, alternatives: ['hop', 'up'], isFinal: false }, 'en');
  assert.deepEqual(interim.commands, []);
});

test('follow does not change the tracker it was given', () => {
  const tracker = Object.freeze({ ...words.createTracker(), emitted: Object.freeze({}) });
  const out = words.follow(tracker, { index: 0, alternatives: ['up'], isFinal: false }, 'en');
  assert.notEqual(out.tracker, tracker);
  assert.deepEqual(tracker.emitted, {});
});

test('helpers: example words, phrase list, and guessing the language from the browser', () => {
  assert.equal(words.examples('te').up, vocab.te.up[0]);
  assert.equal(Object.keys(words.examples('fr')).length, COMMANDS.length);
  assert.ok(words.phrases('hi').includes(vocab.hi.down[0]));
  assert.ok(words.phrases('hi').includes('up'));
  assert.equal(words.guess('te-IN'), 'te');
  assert.equal(words.guess('pt-PT'), 'pt');
  assert.equal(words.guess('zh-TW'), 'zh');
  assert.equal(words.guess('sv-SE'), 'en');
  assert.equal(words.find('ur').dir, 'rtl');
  assert.equal(words.find('nope'), words.find('en'));
});
