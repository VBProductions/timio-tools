#!/bin/bash
# Convert any audio file to a Timio .a18 file (the same steps as the web page, using ffmpeg).
# usage: A1800=/path/to/a1800_codec scripts/enc.sh input.mp3 L0324S01.a18
# needs: ffmpeg, python3, and the a1800_codec binary from https://github.com/John-K/a1800_codec
# BR sets the bitrate (default 32000).
set -e
in="$1"; out="$2"; : "${A1800:?set A1800 to the a1800_codec binary}"; export A1800
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
TRIM="silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.1"
ffmpeg -v error -y -i "$in" -map 0:a:0 -ac 1 -ar 16000 -af "$TRIM" -c:a pcm_s16le "$T/trim.wav"
m=$(ffmpeg -hide_banner -i "$T/trim.wav" -af loudnorm=I=-20:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
g(){ echo "$m" | python3 -I -c "import sys,json;print(json.load(sys.stdin)['$1'])"; }
ffmpeg -v error -y -i "$T/trim.wav" -af "loudnorm=I=-20:TP=-1.5:LRA=11:linear=true:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset),highpass=f=70,lowpass=f=7000,alimiter=limit=0.35:attack=2:release=60:level=false,aresample=16000" -ar 16000 -c:a pcm_s16le "$T/clean.wav"
python3 -I "$(dirname "$0")/fixclip.py" "$T/clean.wav" "$T/raw.a18"
python3 -I - "$T/raw.a18" "$out" <<'PY'
import sys, struct, os
hdr = bytes.fromhex('00ff00ff47454e4552414c504c55532053500000fe0260001000803e0000803e00000000000000000001000000000000')
fr = open(sys.argv[1], 'rb').read()[6:]
open(sys.argv[2], 'wb').write(hdr + struct.pack('<IH', len(fr) + 2, int(os.environ.get('BR', '32000'))) + fr)
PY
echo "wrote $out"
