"""Offline checks of rendered clips against the original audio and score cue frames.
Run after scene-clips.mts. Requires ffmpeg, ffprobe, numpy and scipy.
"""
import json
import subprocess
from pathlib import Path
import numpy as np
from scipy.signal import correlate

root = Path(__file__).resolve().parents[3]
clips = root / 'data/renders/summer-qa/clips'
jobs = {}
for log in sorted(clips.glob('queue-*.json'),key=lambda p:p.stat().st_mtime):
    for j in json.loads(log.read_text('utf-8'))['results']:
        jobs[j['name']] = j
assert jobs

def decode(path, args):
    return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path), *args,'pipe:1'])

def audio(path):
    return np.frombuffer(decode(path,['-vn','-ar','24000','-ac','1','-f','f32le']),dtype=np.float32)

report = {}
bloom = {}
for song, file, cut in [('coast','kirameku_toki',4547), ('gym','slamdunk_full',3886)]:
    ref = audio(root/'data/assets'/(file+'.m4a'))
    for name,job in jobs.items():
        if not name.startswith(song): continue
        path = clips/(name+'.mp4')
        sound = audio(path)
        start = round(job['startSec']*24000)
        length = round(job['durationSec']*24000)
        snippet = ref[start:start+length]
        # Drop AAC priming/tail and look for the peak within +/- 100ms.
        template = sound[2400:length-2400]
        matches = correlate(snippet, template, mode='valid', method='fft')
        offset = int(np.argmax(matches))
        delay = 2400-offset
        confidence = float(matches[offset]/(np.linalg.norm(template)*np.linalg.norm(snippet[offset:offset+len(template)])))
        assert abs(delay)<=400 and confidence>.96,(name, delay,confidence)
        gray = np.frombuffer(decode(path,['-an','-vf','scale=192:108','-pix_fmt','gray','-f','rawvideo']),dtype=np.uint8).reshape(-1,108,192)
        assert len(gray)==job['frames'] and np.min(gray.std(axis=(1,2)))>12
        peak = int(np.argmax(abs(np.diff(gray.astype(float),axis=0)).mean(axis=(1,2))))+1
        data = {'frames':len(gray),'audioDelayMs':round(delay/24,3),'correlation':round(confidence,5)}
        if 'chorus' in name or 'preview' in name:
            fps = job.get('fps',60)
            expected = (cut*fps + 59)//60
            data.update(expectedFrame=expected, observedFrame=round(fps*job['startSec'])+peak, fps=fps)
            assert data['observedFrame']==expected,(name,data)
        if 'bloom' in name:
            bloom[name] = float(gray.mean())
            data['meanGray'] = round(bloom[name],3)
        report[name]=data
        print(name,data)
if len(bloom)==2:
    assert bloom['gym-bloom-high'] > bloom['gym-bloom-low'], bloom
(clips/'sync.json').write_text(json.dumps(report,indent=2),'utf-8')