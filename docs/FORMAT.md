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
| `S00` | is the disc title |
| `S01`–`S12` | the 12 sounds on the disc, clockwise; 1 is at one o'clock, 12 at the top |
| `Q01`–`Q12` | quiz questions, on many discs: short spoken questions (about 2 s), probably one per sound |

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

32 kbps; trim leading silence (−45 dB, keep 0.1 s); linear loudness normalisation to −20 LUFS, true peak −1.5 dB; high-pass 70 Hz; low-pass 7 kHz; limiter at 0.6. After encoding, any 20 ms frame that decodes to a peak of 31000 or more is re-encoded a little softer (up to 6 passes). This removes the crackle from codec overshoot. (Since version 1.1 this rarely triggers: the encoder now scales each frame the way the decoder expects, see below.)

### Encoder scaling fix (version 1.1)

The A1800 decoder derives its own spectrum shift from the gain indices (`dsp`) and uses it to rescale the output. The encoder normalised each frame with the shift from the analysis step (`sp`) and quantised the coefficients in that scale. Whenever `sp` and `dsp` differ (about two thirds of music frames), the frame decoded 6 dB too loud (or too soft). Bringing the coefficients to the decoder's scale (`dsp − sp`) before quantising raises the round-trip signal-to-noise ratio on music from about 10 dB to about 19 dB at 32 kbps, and removes the overshoot that caused the crackle. The decoder is unchanged, so files from older versions still play.

## NFC disc tags

> **Update (19 Dec 2026): the disc tags are most likely read-protected NTAG213 chips, and the disc number is probably stored in the protected part.**
>
> GET_VERSION (`60`) splits the discs into two kinds, recognisable by the end of the UID:
>
> | UID ends in | Discs tested | `60` answer |
> |---|---|---|
> | `86 00 00` | 21, 26 (copy 1), `1D 2A F2 B8 86 00 00` | `00 04 04 02 01 00 0F 03` = NTAG213 (144 bytes) |
> | `14 10 80` / `20 10 80` | 24, 11, 25, 26 (copy 2) | I/O error (every attempt) |
>
> Both kinds play in the Timio (disc 26 has one of each). On every disc the capability container on page 3 is `E1 10 12 00`, where `12` means 144 bytes: the size of an NTAG213, not of a plain Ultralight (48 bytes). So the `14 10 80` / `20 10 80` chips are most likely NTAG213 copies that do not implement GET_VERSION.
>
> On an NTAG213, reading pages `10h` and up fails, and a read wraps to page 0 at page `10h`, exactly when **read protection is on from page `10h`** (AUTH0 = `10h`, PROT = 1). That matches every result below. Pages 16–44 (user memory and the config pages) are therefore hidden behind a 4-byte password, and the disc number is most likely stored there. That would also explain why two copies of the same disc have unrelated UIDs. The earlier conclusion further down ("no hidden memory, recognised by UID only") is probably wrong, and copying only the UID will probably not work.
>
> **Next step:** capture the password the player sends (PWD_AUTH, `1B`) when it reads a disc, for example with a Flipper Zero ("Unlock with reader") or a Proxmark, then read the protected pages.
>
> **Warning:** do not guess passwords with `1B`. NTAG chips can be set to stop working permanently after a number of wrong attempts.
>
> **Update (20 Dec 2026): no Magic ID pattern on current discs.**
> Older write-ups ([chrisduffer/timio](https://github.com/chrisduffer/timio) and its fork [FFeliziani/timio-firmware](https://github.com/FFeliziani/timio-firmware)) describe a Timio that identifies discs with GeneralPlus **Magic ID**: a printed conductive pattern that connects a centre pad to a disc-specific set of surrounding pads (see the Magic ID design guide AN0198 in that fork). Those write-ups cover an older Timio: 20 discs, 6 languages, and a firmware file `L00/data.bin` on the SD card.
> Backlit photos of current discs 3, 16 (two copies) and 24 show no such pattern. Every disc has the same three dark circles (two large ones at the top, a small one in the middle), which therefore cannot carry the disc number; they are probably for detecting that a disc is in place. The only disc-specific part is the NFC tag (antenna coil and chip). The current SD card (8 languages, 26+ discs) also has no `L00/data.bin`.
> So current discs are most likely identified through the NFC tag, and Magic ID is probably the method of the older generation. Next step is still capturing the NTAG password (see above), e.g. with a ChameleonUltra (`hf mfu econfig --enable-log`, then `hf mfu edetect`) or a Flipper Zero.

Measured on disc 24 (Kinderliedjes) with NFC Tools on Android, using raw NfcA commands.

**Chip:** first identified as a Fudan copy of a MIFARE Ultralight (ATQA `0x4400`, SAK `00`), 7-byte UID; see the update above.

| Command | Result | Meaning |
|---|---|---|
| `30 00` (READ page 0) | `1D D3 F4 B2 26 14 10 80 A2 C0 00 00 E1 10 12 00` | UID + check bytes (BCC0 `B2`, BCC1 `A2`), page 3 = capability container |
| `30 08` | all zeros | empty |
| `30 0E` | pages 14–15 = zero, then pages 0–1 | read wraps around: the chip ends at page 15 |
| `30 10` | I/O error | there is no page 16 |
| `3A 00 0F` (FAST_READ) | all 64 bytes | supported |
| `60` (GET_VERSION) | I/O error on disc 24; NTAG213 on discs with UIDs ending `86 00 00` | see the update above |
| `3C 00` (READ_SIG) | I/O error | no NXP originality signature |
| `39 00` (READ_CNT) | I/O error | no counter |
| `1A 00` (Ultralight C auth) | I/O error | not an Ultralight C |

Full memory of disc 24 (16 pages, 64 bytes):

```
00: 1D D3 F4 B2   UID0-2, BCC0
01: 26 14 10 80   UID3-6
02: A2 C0 00 00   BCC1, internal, lock bytes
03: E1 10 12 00   capability container (factory NTAG213 default)
04: 01 03 A0 0C   factory default TLVs
05: 34 03 00 FE   empty NDEF + terminator
06-0F: 00 ...     zero
```

**Earlier conclusion (probably wrong, see the update above):** the chip has only 64 bytes and no hidden or password-protected memory. Nothing in it is disc-specific except the **UID**, so the Timio must recognise a disc by its UID.

Known UIDs (disc number = the number in the circle on the label):

| Disc | Copy 1 | Copy 2 |
|---|---|---|
| 3 | `1D 6E B3 1E 14 10 80` |  |
| 4 | `1D 87 3F A1 15 10 80` |  |
| 5 | `1D E7 0F A1 15 10 80` | `1D CB 98 BF 86 00 00` |
| 7 | `1D 1F CD 26 14 10 80` |  |
| 8 | `1D A9 49 21 14 10 80` |  |
| 9 | `1D 5C 1A 1E 14 10 80` |  |
| 10 | `1D 23 B8 1D 14 10 80` |  |
| 11 | `1D 0F 6C 45 20 10 80` |  |
| 12 | `1D 31 24 21 14 10 80` |  |
| 13 | `1D D5 4C AF 86 00 00` | `1D 1E CD A1 15 10 80` |
| 14 | `1D 55 15 45 20 10 80` |  |
| 15 | `1D 4D FD 39 14 10 80` |  |
| 16 | `1D 0D 72 EB 68 00 00` | `1D DB 17 39 14 10 80` |
| 17 | `1D 9E FA 44 20 10 80` |  |
| 18 | `1D B2 85 26 14 10 80` |  |
| 19 | `1D BF 6F 27 14 10 80` |  |
| 20 | `1D FD AC 44 20 10 80` |  |
| 21 | `1D AF 65 CA 86 00 00` |  |
| 24 | `1D D3 F4 26 14 10 80` |  |
| 25 | `1D 01 CC 26 14 10 80` |  |
| 26 | `1D 88 2E BF 86 00 00` | `1D E2 DE 21 14 10 80` |

Two copies of the same disc have completely different UIDs, often from different chip batches (endings `14 10 80`, `15 10 80`, `86 00 00`, `68 00 00`). No simple function of the UID gives the disc number: with 25 UIDs from 21 discs, sums and XORs of any byte combination, single bytes, CRC-8 (all polynomials), CRC-16, CRC-32, MD5 and SHA-1, each with a range of moduli and offsets, were tested, and none gives the same value for both copies of a disc. The UID bytes do not appear anywhere on the SD card either. This fits the update above: the disc number is probably not derived from the UID at all, but stored in the password-protected pages.

What this means:

- **New disc numbers** can't be made with a tag alone: the UID would have to be in the firmware's list.
- **Copying a disc** should work: a tag with the same UID should play the same disc number. Still to be tested:
  write disc 24's pages 0–5 to a UID-changeable 7-byte Ultralight/NTAG tag (Gen2 / "direct write") and check that it plays Kinderliedjes.

`L00/Disc.a18` on the SD card is 6 bytes, `00 00 08 00 1E 00`; possibly 8 languages and 30 discs.
