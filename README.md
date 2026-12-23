# AudioPolish

![The home page of AudioPolish: a blue-grey rack unit with a dark window that shows a voice recording as a wave and as frequencies, two needle instruments and a large orange knob called Polish](.github/screenshot.jpg)

**[audiopolish.deadlymind.com](https://audiopolish.deadlymind.com)**

A rack unit for recordings that were made in a kitchen. Turn one knob: hum, hiss and clicks go down, the voice comes up to the loudness it needs, and the result is a new file. The sound never leaves your device, and there is no account.

## What it does

- **Polish.** One knob for a voice, for music, or softly. The recording is measured first, so the same position suits a quiet take and a loud one. Every module behind the knob can also be set by hand, and a loudness you chose stays when the knob is turned.
- **Noise reduction** learns from the quietest stretch of the recording, or from one you mark. _What is removed_ plays only the noise, the hum and the clicks that were taken out, so you hear at once whether some of the voice went with them.
- **Clicks, mains hum, rumble.** Clicks are cut out and filled in, 50 or 60 Hz hum is notched out with its overtones, and steep filters take away what lies below and above the sound. A gate that looks a hundredth of a second ahead quietens the gaps between words.
- **Loudness** after ITU-R BS.1770 with targets for podcasts (−16 LUFS), streaming (−14) and broadcast (−23), or any other. A file with one channel plays from both speakers and gets 3 LU less. A true-peak limiter keeps the wave under the ceiling, between the samples too. When a target is out of reach, the page says so.
- **Editing.** Trim, fade, reverse, cut a part out and put it back, keep only one part, and shorten every long pause without touching the words. All of it by hand on the wave or as exact numbers, with undo and redo.
- **Waveform and spectrogram**, from the whole recording down to single samples.
- **Compare** while it plays: the result, the original at the same place and the same loudness, or what was removed.
- **Many files.** One treatment for a whole pile, or for a folder that you drop on the page. Noise, hum and loudness are measured in each recording by itself. The original and the result of each can be heard at the same place before they are saved, one by one or as a ZIP file.
- **Files.** Opens WAV with 8 to 32 bits and whatever the browser can play, usually MP3, M4A, AAC, FLAC, Ogg and Opus. Saves WAV and FLAC with 16 or 24 bits, and Opus or M4A where the browser can encode them. Browsers cannot write MP3, so AudioPolish cannot either.

It works with mouse, touch and keyboard (press `?` for the shortcuts, Ctrl K for all commands), in light and dark, in 20 languages, and without a connection once it has been opened. The recording you were working on is still there on your next visit.

How long a recording can be depends on the memory of the device: an hour in mono or half an hour in stereo on a computer with 8 GB, about a quarter of that on a small phone.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/audiopolish/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works.

## Privacy

The app is a folder of static files. There is no server that could receive a recording, no account and no statistics. The open recording and its settings stay in the storage of your browser until you open another one or clear them on the [privacy page](https://audiopolish.deadlymind.com/privacy/). The one cookie there is remembers the design if you change it.

## How it is built

[Next.js](https://nextjs.org) as a static export, React, TypeScript and plain CSS. There is no audio library: everything between the opened and the saved file is in `src/audio`, as plain functions with unit tests.

```
src/audio/     Filters, noise, clicks, gate, loudness, limiter, edits, spectrogram, file formats
src/engine/    The worker that owns the recording, its jobs, playback and opening files
src/rack/      Knob, needles, curves, switches and number fields
src/home/      The unit on the front page: the real engine with a sample
src/tool/      The editor
src/batch/     Many files
src/app/       Pages, metadata and languages
src/kit/       Shared by all Loadout apps: palette, storage, files, sending work between apps
src/design/    The button that changes between the two designs
e2e/           Tests that use the built site in a real browser
```

Parts that may be worth a look:

- **`src/audio/grains.ts` tells the loudness of a result without rendering it.** For every 64 samples it keeps the extremes, the true peak and the weighted energy of the treated recording. That is enough to work out loudness, peak and what the limiter will do for any gain, fade and cut, which is why the meters follow the knob. Tests hold it to 0.1 LU of the finished file.
- **`src/audio/noise.ts`** learns a noise profile and decides for about a thousand bands, 86 times a second at 44.1 kHz, how much of each is noise. Every decision leans on the one before and is looked at twice, which keeps the rest from chirping.
- **`src/audio/limiter.ts`** looks 4 ms ahead and measures the wave at four times the sample rate.
- **`src/engine/worker.ts`** runs every job as a generator that gives way after 10 ms. Playback goes first, a newer setting replaces the older one, and turning the knob never waits for a long recording.
- **`src/audio/flac.ts`, `ogg.ts`, `mp4.ts`, `zip.ts`** write the files without a library. The browser tests decode them again and measure what is inside.
- **`src/audio/voice.ts`** speaks the sample. It is a small formant synthesizer, followed by a microphone with every fault that the app can take away. No recording of a real person is shipped.

## Development

Node.js 22 or newer.

```bash
npm install
npm run dev      # http://localhost:3000
npm run check    # lint, types, unit tests and the static build in out/
npm run e2e      # the built site in a real browser, after npm run build
```

GitHub checks every push to `flagship`. A push to `main` builds and tries both designs and publishes the site.

AudioPolish is part of [Loadout](https://deadlymind.com/en/loadout), a set of free tools that run in the browser.
