# Lantern

A small web game you play with your voice. Hum to lift a lantern through the sky, gather stars and clear storm clouds.
You can also play with spoken words in eleven languages, or with the space bar or a finger.

**Play it:** https://nitesh999-cmd.github.io/lantern/

## Three ways to play

- **Humming.** Hum, sing or whistle to rise. Go quiet to sink. Clap once to clear the nearest storm cloud.
- **Words.** Say the word for up, down, left or right once and the lantern keeps going that way, a step at a time.
  Say the word for stop to hold it where it is. Every 10 stars earns a blast; say the blast word to clear the whole sky.
  On a computer a clap also clears the nearest storm cloud; on a phone or tablet it does not.
  Languages: English, Telugu, Hindi, Mandarin Chinese, Spanish, French, Arabic, Bengali, Portuguese, Russian and Urdu.
  This needs a browser with speech recognition built in (Chrome, Edge or Safari).
- **Space bar or touch.** Hold to rise, let go to sink, and one quick tap clears the nearest storm cloud.
  The microphone stays off.

## Your microphone

- The game itself makes no network calls and loads nothing from other sites.
- **Humming:** the sound level is measured inside your browser.
- **Words:** your browser's own speech recognition does the listening, and only while a flight is on. If the browser has
  your language on the device, nothing is sent online. Otherwise the browser sends the sound to its maker's online
  speech service. The game says on screen which of the two is happening.

## What has and has not been tested

- 77 unit tests cover the rules, the sound handling, the word matching and microphone sharing.
- Humming and space-bar or touch play have been played in Chrome on a computer and on an Android phone.
- Word play has been played with a real voice in English in Chrome on a computer and on an Android phone. It responds,
  with a delay that comes from the browser's speech service.
- A phone will not share its microphone between the game's sound meter and the speech service. On an Android phone that
  first made word play dead, and after a first fix it was still dead for the opening 10 to 15 seconds of a flight. On a
  phone or tablet, word play now runs without the meter from the start, so there is no meter bar and no clap there.
  This has been confirmed on an Android phone. On other devices the meter still lets go of the microphone if it hears
  a voice but no words come back.
- Word play used to move one step per word. Speech services drop repeated words and answer late, so that was slow and
  frustrating. One word now keeps the lantern moving until "stop". This has been played with a real voice in English
  and is much better; "stop" may still land a step or two late.
- Not yet tested: the non-English word lists, including the new stop words, by people who speak those languages.

If a word is missed in word play, the "Heard" line on screen shows what the browser heard.

## Run it yourself

Plain files, no build step, no dependencies.

```
python serve.py
```

Then open http://localhost:8642.

Tests (Node 20 or newer):

```
node --test tests/world.test.js tests/steps.test.js tests/sound.test.js tests/words.test.js tests/share.test.js
```

## How it was made

Built with Claude Code.

## Licence

MIT. See the [LICENSE](LICENSE) file.
