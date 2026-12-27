"""Render every radio line with the local Kokoro model.

uv run --offline --no-project --python 3.12 --with kokoro-onnx --with soundfile python scripts/strike/voices.py [id ...]

Without ids, only missing or changed lines are rendered. Stock voices only.
"""
import hashlib, json, os, subprocess, sys, tempfile, time

import kokoro_onnx
import soundfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "src/strike/assets/voice")
TTS = os.path.expanduser("~/.cache/hyperframes/tts")
LIMIT = float(os.environ.get("SECONDS_LIMIT", "50"))
# speaker -> stock voice, speed, language
VOICES = {
    "Overwatch": ("bf_emma", 1.08, "en-gb"),
    "Analyst": ("af_heart", 1.08, "en-us"),
    "Lead": ("bm_george", 1.05, "en-gb"),
    "Wing": ("am_michael", 1.1, "en-us"),
    "Warning": ("af_kore", 1.0, "en-us"),
}
SAY = {"Warden 3": "Warden three", "Tern 21": "Tern two one", "Tern 22": "Tern two two", "smoke, 21": "smoke, two one", "Veskaran": "Veskaaran"}
# Trim silence, narrow to a radio band, compress, add slight drive, level, keep peaks safe.
RADIO = (
    "silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB,areverse,"
    "silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB,areverse,"
    "afade=t=in:d=0.005,highpass=f=320:p=2,lowpass=f=3500:p=2,equalizer=f=1900:t=q:w=1:g=3,"
    "acompressor=threshold=-22dB:ratio=4:attack=4:release=90:makeup=3,"
    "asoftclip=type=tanh:param=1.2,loudnorm=I=-17:TP=-2:LRA=6,"
    "apad=pad_dur=0.06,aresample=24000"
)

source = "import('./src/strike/script.ts').then(m=>console.log(JSON.stringify(Object.values(m.lines))))"
lines = json.loads(subprocess.check_output(["node", "--no-warnings", "-e", source], cwd=ROOT))
os.makedirs(OUT, exist_ok=True)
marks_path = os.path.join(OUT, "voices.json")
marks = json.load(open(marks_path)) if os.path.exists(marks_path) else {}
wanted = set(sys.argv[1:])
key = lambda l: hashlib.sha1(json.dumps([l["text"], VOICES[l["who"]], SAY, RADIO]).encode()).hexdigest()[:12]
path = lambda l: os.path.join(OUT, l["id"] + ".m4a")
# Never replace a studio performance with a scratch read.
takes = json.load(open(os.path.join(ROOT, "src/strike/raids/dialogue.json")))
todo = [l for l in lines if l["id"] not in takes and
        (l["id"] in wanted or (not wanted and (marks.get(l["id"]) != key(l) or not os.path.exists(path(l)))))]
began = time.time()
if todo:
    model = kokoro_onnx.Kokoro(f"{TTS}/models/kokoro-v1.0.onnx", f"{TTS}/voices/voices-v1.0.bin")
for n, line in enumerate(todo):
    if time.time() - began > LIMIT:
        print(f"{len(todo) - n} left; run again")
        break
    voice, speed, lang = VOICES[line["who"]]
    text = line["text"]
    for a, b in SAY.items():
        text = text.replace(a, b)
    samples, rate = model.create(text, voice=voice, speed=speed, lang=lang)
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "line.wav")
        soundfile.write(wav, samples, rate)
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", wav, "-af", RADIO, "-ac", "1", "-c:a", "aac_at", "-b:a", "32k",
             "-map_metadata", "-1", "-movflags", "+faststart", path(line)], check=True)
    marks[line["id"]] = key(line)
    with open(marks_path, "w") as out:
        json.dump(marks, out, indent=2, sort_keys=True)
        out.write("\n")
else:
    print("all", len(lines), "lines are up to date")
print(sum(os.path.getsize(path(l)) for l in lines if os.path.exists(path(l))), "bytes", round(time.time() - began), "s")
