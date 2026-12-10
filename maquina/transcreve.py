# Transcrição palavra por palavra, local (faster-whisper, sem gastar créditos). Serve para as referências e para a narração do vídeo.
# Uso: python3 maquina/transcreve.py <arquivo de áudio ou vídeo> [modelo=small]  ->  <arquivo>.words.json e <arquivo>.txt
import json, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel
f = sys.argv[1]; m = WhisperModel(sys.argv[2] if len(sys.argv) > 2 else 'small', device='cpu', compute_type='int8')
audio = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32)   # decodifica com ffmpeg (o PyAV do pacote falha)
segs, info = m.transcribe(audio, language='pt', word_timestamps=True, vad_filter=True)
words, text = [], []
for s in segs:
    text.append(s.text.strip())
    for w in s.words: words.append({'w': w.word.strip(), 'start': round(w.start, 3), 'end': round(w.end, 3)})
base = f.rsplit('.', 1)[0]
json.dump(words, open(base + '.words.json', 'w'), ensure_ascii=False, indent=0)
open(base + '.txt', 'w').write('\n'.join(text))
print(len(words), 'palavras;', ' '.join(text)[:300])
