# Timio Tools

Put your own songs on a [Timio](https://timio.co) kids' audio player, and make a matching disc label.

<p align="center">
  <a href="https://vbproductions.github.io/timio-tools/"><img src="https://img.shields.io/badge/%E2%96%B6%20Open%20Timio%20Tools-online-3b4cad?style=for-the-badge" alt="Open Timio Tools online" height="44"></a>
</p>

<h3 align="center">👉 <a href="https://vbproductions.github.io/timio-tools/">vbproductions.github.io/timio-tools</a></h3>

<p align="center">Nothing to install: open the link in Chrome, Edge or Firefox and start.<br>Everything runs in your browser; your files are never uploaded.</p>

> **Offline?** Download [`index.html`](index.html) and open it in your browser. Everything works except text to speech, which needs the online page.

## What it does

| Tab | |
|---|---|
| **Audio → Timio** | Turns MP3/WAV/M4A files into Timio `.a18` files with the right names (`L03/L0324S01.a18`), saved as one zip: 12 songs, the disc title (`S00`) and quiz questions (`Q01`–`Q12`). You can record the title and questions with your microphone, or type them and have a computer voice read them (text to speech). Trims silence at the start, evens out loudness and prevents crackle. |
| **Timio → WAV** | Plays back or saves `.a18` files from the SD card as WAV. Also takes a zip of the SD card or a language folder, with a filter per disc. Replace or remove files in that zip, add your converted songs, and save an edited copy. |
| **Label creator** | Designs a printable label in the Timio disc shape, A4 PDF at true size: 9 styles, 2,000+ icons or your own picture per sound, an icon above the title, an optional background picture, and *Choose an icon based on the title* to pick icons from the song titles. |
| **Manual** | Step-by-step instructions. |

## Quick start

1. Take the SD card out of the Timio and make a backup copy of it. The original audio can also be downloaded again from Timio at [mytimio.com/download](https://mytimio.com/download/) (up to 8 languages).
2. Open [Timio Tools online](https://vbproductions.github.io/timio-tools/), go to **Audio → Timio**, pick a language folder (for example `L03` Dutch) and a disc number that is not in use.
3. Add your songs and choose a disc sound (1–12) for each, then **Convert** and **Save zip**.
4. Unzip onto the SD card, inside the language folder.
5. Your songs play when the Timio reads a disc with that number: a spare disc of that number with your own label on it.

The NFC tag in a disc is protected, so making a disc with a *new* number is not possible yet. See [docs/FORMAT.md](docs/FORMAT.md).

## File format

The format is described in [docs/FORMAT.md](docs/FORMAT.md): a 48-byte GENERALPLUS header, a length and bitrate field, then A1800 audio frames (16 kHz mono).

## Command line

`scripts/enc.sh` does the same conversion with ffmpeg and the Rust [a1800_codec](https://github.com/John-K/a1800_codec):

```sh
A1800=/path/to/a1800_codec scripts/enc.sh song.mp3 L0324S01.a18
```

## Building

`index.html` is built from `src/`:

```sh
python3 tools/build_page.py                       # src/* → index.html
python3 tools/build_icons.py path/to/lucide/icons # refresh the icon set (optional)
```

## Version

Version 1.1, see [CHANGELOG.md](CHANGELOG.md).

## Related projects

- [chrisduffer/timio](https://github.com/chrisduffer/timio): the first write-up of the Timio SD card (folders, files, limiting languages).
- [FFeliziani/timio-firmware](https://github.com/FFeliziani/timio-firmware): fork with more detail on the firmware and the GeneralPlus Magic ID disc system.

Both describe an older Timio generation; current discs most likely use the NFC tag instead (see [docs/FORMAT.md](docs/FORMAT.md#nfc-disc-tags)).

## Credits and licence

- A1800 codec: JavaScript port of [John-K/a1800_codec](https://github.com/John-K/a1800_codec) (Apache-2.0). The decoder gives byte-for-byte the same output as the original; the encoder has a scaling fix since version 1.1 (see [docs/FORMAT.md](docs/FORMAT.md)).
- Icons: [Lucide](https://lucide.dev) (ISC), see `third_party/lucide`.
- Text to speech: [Piper](https://github.com/rhasspy/piper) voices through [vits-web](https://github.com/diffusionstudio/vits-web). These are loaded from the internet (jsDelivr and Hugging Face) only when you use text to speech; they are not part of this repo. Each voice has its own licence, see [piper-voices](https://huggingface.co/rhasspy/piper-voices). Text to speech works on the online page (GitHub Pages); when the page is opened as a local file the browser may block it.
- This project: Apache-2.0, see `LICENSE` and `NOTICE`.

Not affiliated with or endorsed by Timio. Use at your own risk, and keep a backup of your SD card.
