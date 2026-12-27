"""Split timed original WAV performances and prepare the game's mono speech.
Run on the recording workstation. No network, credentials, or synthesis.
Each take folder contains a WAV and a lines.json with aligned cue IDs,
words, and transcript start/end in seconds. Keep masters outside the bundle.
"""
import sys, re, json, wave, subprocess, hashlib
from pathlib import Path
import numpy as np

root=Path(__file__).resolve().parents[2]
out=root/'src/strike/assets/voice'
speech=root/'src/strike/raids/dialogue.json'
cast={'watch':'Watch','mace':'Mace','rook':'Rook','guards':'Guard','captives':'Witness'}
air={'wing':'Wing','analyst':'Analyst','overwatch':'Overwatch','lead':'Lead','warning':'Warning'}
marks=json.loads((out/'voices.json').read_text())
script={}
if speech.exists():
    source=speech.read_text()
    script=json.loads(source)

def read(path):
    with wave.open(str(path),'rb') as f:
        assert f.getsampwidth()==2
        data=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2')
        return data.reshape(-1,f.getnchannels()).mean(axis=1)/32768, f.getframerate()

def cut(samples,rate,beg,end,key):
    a=max(0,round((beg-.40)*rate))
    b=min(len(samples),round((end+.39)*rate))
    data=samples[a:b]
    grain=rate//100
    buf=data[:len(data)//grain*grain].reshape(-1,grain)
    rms=np.sqrt((buf**2).mean(axis=1))
    threshold=max(.0009,rms.max()*.010)
    loud=np.nonzero(rms>threshold)[0]
    if len(loud)<12: raise ValueError('No speech '+key)
    # Find the silence on each side. Retain soft consonants and initial breath.
    start=max(0,loud[0]-7)
    finish=min(len(rms),loud[-1]+12)
    if key=='rook-reload':
        start=max(start,79)
    # Pull in extended pauses in short calls, joining inside silence.
    edited=[]
    cursor=start
    for x,y in zip(loud,loud[1:]):
        limit=29 if key.startswith(('rook-','mace-')) else 39
        if y-x>limit and x>=start:
            edited.append(data[cursor*grain:(x+13)*grain])
            cursor=y-(limit-13)
    edited.append(data[cursor*grain:finish*grain])
    clip=np.concatenate(edited)
    fade=np.linspace(0,1,rate//150)
    clip[:len(fade)]*=fade
    clip[-len(fade):]*=fade[::-1]
    if len(clip)/rate<.34 or rms[0]>threshold*3 or rms[-1]>threshold*3:
        print('inspect',key,len(clip)/rate,'edges',rms[0],rms[-1],flush=True)
    return clip

def mix(clip,rate,radio,key):
    pre='highpass=f=250:p=2,lowpass=f=5050:p=2,equalizer=f=2150:t=q:w=1.6:g=2.2' if radio else 'highpass=f=83:p=2,lowpass=f=11700:p=2'
    filters=pre+',acompressor=threshold=-24dB:ratio=3:attack=5:release=140:makeup=2,alimiter=limit=0.82:level=false:latency=1,loudnorm=I=-18:TP=-3.5:LRA=7,apad=pad_dur=0.025,aresample=32000'
    buf=np.float32(clip).tobytes()
    target=out/(key+'.m4a')
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','f32le','-ar',str(rate),'-ac','1','-i','-','-af',filters,'-c:a','aac','-b:a','55k','-map_metadata','-1','-movflags','+faststart',str(target)],check=True,input=buf)
    marks[key]='studio-'+hashlib.sha256(target.read_bytes()).hexdigest()[:12]

for folder in map(Path,sys.argv[1:]):
    role=folder.name.split('_')[0]
    info=json.loads((folder/'lines.json').read_text())
    samples,rate=read(next(folder.glob('*.wav')))
    assert len(info['lines'])==len(info['transcript'])
    for row,(tag,words,_) in zip(info['transcript'],info['lines']):
        words=re.sub(r'\[.*?\]\s*','',words).strip()
        if role in cast:
            key=role+'-'+tag
            who=cast[role]
            if key in ['guards-pilot','guards-nurse','guards-keeper','guards-clerk','guards-walk','guards-dispatch','guards-panic','guards-leave']:who='Witness'
            if tag=='vale' and role=='guards':who='Vale'
            if tag=='orin' and role=='guards':who='Orin'
        else:
            key=tag;who=air[role]
        clip=cut(samples,rate,row['start'],row['end'],key)
        mix(clip,rate,role not in cast or role=='watch',key)
        script[key]=[who,words]
    print('Mixed',role,len(info['lines']),flush=True)
    speech.write_text(json.dumps(script,indent=2,sort_keys=True,ensure_ascii=False)+'\n')
    (out/'voices.json').write_text(json.dumps(marks,indent=2,sort_keys=True)+'\n')

