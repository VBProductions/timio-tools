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

Each disc carries an NFC tag. By tearing one down with an Android phone (NFC Tools)
and a ChameleonUltra, the full identification scheme was recovered. Summary first,
then the evidence.

### How a disc is identified

- The tag is a **password-protected NTAG213** (144 bytes), in practice a Fudan clone
  of it. ATQA `00 44`, SAK `00`, 7-byte UID.
- **The disc number is a single byte.** Page 16 holds `83 A9 E0 NN`, where `83 A9 E0`
  is a fixed header (identical on every disc) and `NN` is the disc number in hex
  (disc 24 = `18`, disc 26 = `1A`). Nothing else in the tag is disc-specific.
- Pages 16–44 are **read-protected** (AUTH0 = `10`, PROT = 1). To read them, the reader
  must first authenticate with the tag's 4-byte password.
- **The password is derived from the UID.** It differs per disc. The derivation is not a
  simple checksum (see below) and has not been reversed, but it does not need to be: the
  player sends the password in the clear on every tap, so it can be sniffed.
- The **PACK** (`79 E8`) and the header (`83 A9 E0`) are the same on all discs.

What the Timio does on each tap (captured by sniffing):

```
REQA  ->  READ page 0  ->  PWD_AUTH <4-byte password>  ->  READ page 16
```

It reads page 16, takes the last byte as the disc number, and plays the matching
`L0xxSnn` files from the SD card. The audio itself is all on the SD card; the tag only
stores the number.

### Recovering a disc's password (ChameleonUltra)

1. Read the disc's UID (ChameleonUltra GUI, *Read Card*; set type to NTAG213).
2. Build an NTAG213 slot with that UID, AUTH0 = `10`, PROT set, and turn on
   *Password detection* for the slot.
3. Hold the ChameleonUltra on the Timio's disc area and run *Tools -> HF sniffing*
   (30 s). The capture shows the `PWD_AUTH` frame: `1B <pwd4> <crc2>`.

Measured passwords:

| Disc | UID | Password | PACK |
|---|---|---|---|
| 24 | `1D D3 F4 26 14 10 80` | `CC 9A 8A 2D` | `79 E8` |
| 26 | `1D 88 2E BF 86 00 00` | `50 AB 42 DB` | `79 E8` |

### Reading the protected pages

With the password, the ChameleonUltra CLI reads the hidden pages in one step:

```
hw mode -r
hf mfu dump -k CC9A8A2D -f disc24_full.bin
```

Full memory of disc 24 (NTAG213, 45 pages):

```
00: 1D D3 F4 B2   UID0-2, BCC0
01: 26 14 10 80   UID3-6
02: A2 C0 00 00   BCC1, internal, lock bytes
03: E1 10 12 00   capability container
04: 01 03 A0 0C   factory default TLVs
05: 34 03 00 FE   empty NDEF + terminator
06-0F: 00 ...     zero
10: 83 A9 E0 18   << header 83 A9 E0 + disc number 0x18 = 24
11-27: 00 ...     zero
28: 00 00 00 BD   dynamic lock bytes
29: 04 00 00 10   CFG0: AUTH0 = 0x10 (protect from page 16)
2A: 80 00 00 00   CFG1: PROT = 1
2B: 00 00 00 00   PWD (always reads back as zero)
2C: 79 E8 00 00   PACK
```

Disc 26 is identical except page 16 ends in `1A` (= 26).

### Raw NfcA command results (disc 24, from NFC Tools)

| Command | Result | Meaning |
|---|---|---|
| `30 00` (READ page 0) | `1D D3 F4 B2 26 14 10 80 A2 C0 00 00 E1 10 12 00` | UID, BCC, capability container (`12` = 144 bytes) |
| `30 10` | I/O error / wraps to page 0 | pages 16+ read-protected |
| `3A 00 0F` (FAST_READ) | pages 0-15 | supported |
| `60` (GET_VERSION) | I/O error on disc 24; `00 04 04 02 01 00 0F 03` (NTAG213) on discs whose UID ends `86 00 00` | two chip families; see below |
| `3C 00` (READ_SIG) | I/O error | no NXP originality signature (clone) |
| `39 00` (READ_CNT) | I/O error | no counter |
| `1A 00` (Ultralight-C auth) | I/O error | not an Ultralight-C |

### Two chip families

The discs come from two chip batches, told apart by the end of the UID. Both behave the
same to the Timio; the only difference is that one answers GET_VERSION and the other does
not.

| UID ends in | GET_VERSION | Example discs |
|---|---|---|
| `86 00 00`, `68 00 00` | `00 04 04 02 01 00 0F 03` (NTAG213) | 5(2), 13, 16, 21, 26(1) |
| `14 10 80`, `15 10 80`, `20 10 80` | I/O error | 24, 11, 25, 26(2), ... |

### Known UIDs

Disc number = the number in the circle on the label (matches the `L0xx` SD folder).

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

Two copies of the same disc have unrelated UIDs. No simple function of the UID gives the
disc number or the password: with 25 UIDs from 21 discs, sums and XORs of any byte
combination, single bytes, CRC-8 (all polynomials), CRC-16, CRC-32, MD5 and SHA-1, each
with a range of moduli and offsets, were tested, and none fits. The derivation is some
keyed/secret algorithm, not recoverable from a handful of samples.

### Making a custom disc (physical tag)

Because the disc number is one unprotected byte in page 16, you can make a disc play any
number the SD card has content for. On a **physical** tag the constraint is the login: a
real NTAG213 enforces its password, so the Timio-derived password must match the tag's
stored password. Since the derivation from the UID is not reversible (above), reuse a UID
whose password you already sniffed.

Recipe for a **UID-changeable ("magic" / Gen2 / direct-write) NTAG213** tag:

- UID = a disc whose password you know (e.g. disc 24, `1D D3 F4 26 14 10 80`)
- Page 16 = `83 A9 E0 NN` (NN = the disc number you want)
- Page 43 (PWD) = that disc's password (e.g. `CC 9A 8A 2D`)
- Page 44 (PACK) = `79 E8 00 00`
- Page 41 (CFG0) = `04 00 00 10`, Page 42 (CFG1) = `80 00 00 00` (protect from page 16)

The Timio reads the UID, derives the matching password, authenticates, reads your page 16,
and plays that number.

### Emulating a disc with a ChameleonUltra (works, with a one-line firmware patch)

A **stock** ChameleonUltra does not drive this Timio: the Timio skips the ISO 14443-3
cascade/SELECT and issues a data command (`READ`) straight after `REQA`, like the
non-compliant Fudan clone discs it was built around. Stock firmware rejects a data command
in the READY state ("incorrect cascade level") and resets, so the Timio loops on the first
read. (An earlier version of this page wrongly concluded emulation was impossible — it is
not; it only needs the firmware to tolerate that shortcut.)

One change to `firmware/application/src/rfid/nfctag/hf/nfc_14a.c` fixes it. In the
READY-state handler, the `default:` case (an unexpected, non-cascade command) is made to
treat the command as an implicit activation and hand it to the tag handler instead of
rejecting it:

```c
default: {
    // Some readers (GeneralPlus toy players such as the Timio) skip the
    // anticollision/SELECT handshake and issue a data command (READ, PWD_AUTH)
    // directly in READY, like the Fudan clones they emulate. Treat it as an
    // implicit activation. The preceding REQA already reset the session, and
    // compliant readers never send data commands here, so standard readers are
    // unaffected.
    if (m_tag_handler.cb_state != NULL) {
        m_tag_state_14a = NFC_TAG_STATE_14A_ACTIVE;
        m_tag_handler.cb_state(p_data, szDataBits);
        return;
    }
    // ... original "incorrect cascade level" reject ...
}
```

With this patched firmware, a ChameleonUltra emulating an NTAG213 that holds disc 24's (or
26's) data drives the Timio and plays the disc — no magic sticker needed.

**Emulation does not need the password.** The ChameleonUltra's NTAG213 emulation returns
its configured PACK for any `PWD_AUTH`, so whatever password the Timio sends is accepted.
For emulation, only the **UID**, the **disc-number byte** and **PACK = `79 E8`** matter.

This also gives a **chosen-input password oracle**: emulate any UID you like, let the Timio
read it, and it sends `PWD_AUTH` with the password *it* computes for that UID — so you can
read off `f(UID)` for arbitrary UIDs, instead of only the UIDs you physically own.

#### Seeing the exchange (`hf14a_sniff`)

Current ChameleonUltra firmware has an HF-14A sniff command (data command `2020`,
`ChameleonCMD.hf14a_sniff`). Unlike the password-detection feature, it logs **every** frame
while the device emulates, so it captures the whole Timio↔tag exchange — this is how the
flow below was recorded. Put the device in tag mode on the disc slot, start the sniff, and
tap it on the Timio.

Note: the sniff hook fires **before** the firmware strips ISO 14443-A parity, so reader→tag
frames in the raw buffer carry parity bits (a `PWD_AUTH` reads as 63 bits, not 56). Run them
back through the firmware's `nfc_tag_14a_unwrap_frame` (a bit-mirror de-parity) to recover
the real bytes. Captured and de-paritied exchange (emulated disc 24):

```
TIMIO ->  26                 REQA
TAG   ->  44 00              ATQA
TIMIO ->  30 00 ...          READ page 0   (no SELECT first)
TAG   ->  1D D3 F4 B2 26 14 10 80 A2 C0 00 00 E1 10 12 00   UID + CC
TIMIO ->  1B CC 9A 8A 2D ... PWD_AUTH  (password CC 9A 8A 2D — matches the real disc)
TAG   ->  79 E8              PACK
TIMIO ->  30 10 ...          READ page 16  (disc-number word)
TAG   ->  83 A9 E0 18 ...    header + disc number 0x18 = 24
```

The `REQA -> READ` with no SELECT is exactly the quirk the firmware patch handles.

#### Any disc number across the 8 slots

Since the number is one byte and the password is irrelevant to the emulation, clone a
working disc slot into another slot and change the `NN` in `83 A9 E0 NN`. One captured disc
(its UID reused unchanged) becomes all eight ChameleonUltra slots, each a different number
whose SD-card audio you have.

Confirmed: a slot cloned from disc 24 (UID `1D D3 F4 26 14 10 80` left unchanged) with the
number byte changed from `18` to `1A` is played by the Timio as **disc 26** — the Timio
selects the disc purely from that one byte, regardless of UID or password.

### Older Timio generation (Magic ID)

Earlier write-ups ([chrisduffer/timio](https://github.com/chrisduffer/timio) and its fork
[FFeliziani/timio-firmware](https://github.com/FFeliziani/timio-firmware)) describe a
Timio that identifies discs with GeneralPlus **Magic ID**, a printed conductive pattern,
with a `L00/data.bin` firmware on the SD card and 20 discs / 6 languages. Current discs
(8 languages, 26+ discs, no `data.bin`) use the NFC scheme above instead; Magic ID was
the older generation.

`L00/Disc.a18` on the SD card is 6 bytes, `00 00 08 00 1E 00`; possibly 8 languages and 30 discs.
