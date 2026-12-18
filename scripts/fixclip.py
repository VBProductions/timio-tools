# usage: fixclip.py in.wav out.a18  -- encode with A1800, then re-encode 20 ms frames that overshoot a bit softer
import sys, wave, array, subprocess, os, tempfile
B = os.environ['A1800']; BR = os.environ.get('BR', '32000')
T = tempfile.mkdtemp()
w = wave.open(sys.argv[1]); a = array.array('h', w.readframes(w.getnframes())); w.close()
gain = [1.0] * ((len(a) + 319) // 320)
for it in range(6):
    b = array.array('h', (int(max(-32767, min(32767, x * gain[i // 320]))) for i, x in enumerate(a)))
    o = wave.open(T + '/in.wav', 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(16000); o.writeframes(b.tobytes()); o.close()
    subprocess.run([B, 'encode', T + '/in.wav', sys.argv[2], '--bitrate', BR], check=True, capture_output=True)
    subprocess.run([B, 'decode', sys.argv[2], T + '/out.wav'], check=True, capture_output=True)
    d = wave.open(T + '/out.wav'); c = array.array('h', d.readframes(d.getnframes())); d.close()
    bad = {i // 320 for i, x in enumerate(c) if abs(x) >= 31000}
    if not bad: break
    for f in bad:
        for g in (f - 1, f, f + 1):
            if 0 <= g < len(gain): gain[g] *= 0.75 if g == f else 0.9
