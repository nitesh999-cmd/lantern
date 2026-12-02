# Lantern

A small web game you play with your voice. Hum to lift a lantern through the sky, gather stars and clear storm clouds.
You can also play with spoken words in eleven languages, or with the space bar or a finger.

**Play it:** https://nitesh999-cmd.github.io/lantern/

## Three ways to play

- **Humming.** Hum, sing or whistle to rise. Go quiet to sink. Clap once to clear the nearest storm cloud.
- **Words.** Say the words for up, down, left and right in your language. Every 10 stars earns a blast; say the blast
  word to clear the whole sky. Languages: English, Telugu, Hindi, Mandarin Chinese, Spanish, French, Arabic, Bengali,
  Portuguese, Russian and Urdu. This needs a browser with speech recognition built in (Chrome, Edge or Safari).
- **Space bar or touch.** Hold to rise, let go to sink, and one quick tap clears the nearest storm cloud.
  The microphone stays off.

## Your microphone

- The game itself makes no network calls and loads nothing from other sites.
- **Humming:** the sound level is measured inside your browser.
- **Words:** your browser's own speech recognition does the listening, and only while a flight is on. If the browser has
  your language on the device, nothing is sent online. Otherwise the browser sends the sound to its maker's online
  speech service. The game says on screen which of the two is happening.

## What has and has not been tested

- 60 unit tests cover the rules, the sound handling and the word matching.
- Humming has been played with a real microphone in Chrome on a computer.
- Not yet tested: real voices in word play (it was tested with a stand-in speech service), the non-English word lists by
  people who speak those languages, and a real phone.

If a word is missed in word play, the "Heard" line on screen shows what the browser heard.

## Run it yourself

Plain files, no build step, no dependencies.

```
python serve.py
```

Then open http://localhost:8642.

Tests (Node 20 or newer):

```
node --test tests/world.test.js tests/steps.test.js tests/sound.test.js tests/words.test.js
```

## How it was made

Built with Claude Code.
