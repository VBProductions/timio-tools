# Timio SD card format

Findings from looking at a Timio SD card. Some of this is a best guess; corrections are welcome.

## Folders and file names

```
L00/          system sounds (language choice, beeps)
L01 … L08/    one folder per language
```

On the card examined: `L01` Arabic, `L02` Chinese, `L03` Dutch, `L04` French, `L05` German, `L06` Italian, `L07` Swedish, `L08` English (alphabetical by English name). The set of folders depends on the languages picked when downloading from the Timio site.

File names are `LxxDDSnn.a18`:

| Part | Meaning |
|---|---|
| `Lxx` | language folder |
| `DD` | disc number (`00` = system sounds) |
| `S00` | seems to be the disc title |
| `S01`–`S12` | the 12 locations on the disc, clockwise; 1 is at one o'clock, 12 at the top |
| `Q01`–`Q12` | quiz questions, on many discs: short spoken questions (about 2 s), probably one per location |

On the Dutch card, discs 07–20, 24 and 25 have `Q01`–`Q12`, and the other discs have none. Every disc has `S00`–`S12`. The original files are 16 kbps; titles are about 5 s and songs on the disc examined are short fragments of 6–11 s.

## .a18 file

| Offset | Size | Content |
|---|---|---|
| 0 | 48 | GENERALPLUS header (fixed, see below) |
| 48 | 4 | u32 little-endian: length of the audio data + 2 |
| 52 | 2 | u16 little-endian: bitrate in bit/s (for example 32000) |
| 54 | … | A1800 frames |

Header bytes (hex):

```
00ff00ff47454e4552414c504c55532053500000fe0260001000803e0000803e00000000000000000001000000000000
```

A1800 audio: 16 kHz mono, one frame per 20 ms, frame size = bitrate / 400 bytes (80 bytes at 32 kbps). Without the 48-byte header the file is a plain A18 file that [a1800_codec](https://github.com/John-K/a1800_codec) reads.

## Sound settings used by the converter

32 kbps; trim leading silence (−45 dB, keep 0.1 s); linear loudness normalisation to −20 LUFS, true peak −1.5 dB; high-pass 70 Hz; low-pass 7 kHz; limiter at 0.35. After encoding, any 20 ms frame that decodes to a peak of 31000 or more is re-encoded a little softer (up to 6 passes). This removes the crackle from codec overshoot.

## NFC disc tags

The tag is an NTAG213-like chip (Fudan). Pages 0–15 can be read but hold nothing disc-specific. Reading stops at page 16, which suggests a password-protected area. Two copies of the same disc have different UIDs, so the disc number is probably stored in that protected area. Because of this, making a tag for a new disc number is not possible yet.
