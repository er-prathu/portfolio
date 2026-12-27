"""Remove images that two scene-v2 models both carry from the site's copy of one of them.

The loader takes the picture from the other model by name (see scene-v2.js, `borrow`). Works on scene-v2/ only: the originals
in the Blender export folder are not touched. Running it again changes nothing.
  python scripts/dedupe-scene-v2.py
"""
import base64, hashlib, json, struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'scene-v2'
PAIRS = [('books', 'vhs-tapes'), ('window', 'room')]  # (drops its copy, keeps it); all four are files the room can't open without
# a 1x1 grey JPEG
DOT = base64.b64decode('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==')


def read(p):
    b = p.read_bytes(); n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:28 + n + struct.unpack('<I', b[20 + n:24 + n])[0]]


def view(j, blob, i):
    v = j['bufferViews'][i]; o = v.get('byteOffset', 0)
    return blob[o:o + v['byteLength']]


for drop, keep in PAIRS:
    p = ROOT / f'{drop}.glb'; j, blob = read(p); kj, kb = read(ROOT / f'{keep}.glb')
    have = {im['name']: hashlib.sha256(view(kj, kb, im['bufferView'])).digest() for im in kj['images']}
    gone = {im['bufferView'] for im in j['images'] if hashlib.sha256(view(j, blob, im['bufferView'])).digest() == have.get(im['name'])}
    if not gone:
        print(drop, 'nothing to do'); continue
    out = bytearray()
    for i, v in enumerate(j['bufferViews']):
        data = DOT if i in gone else view(j, blob, i)
        out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(data); out += data
    out += b'\0' * (-len(out) % 4); j['buffers'][0]['byteLength'] = len(out)
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    before = p.stat().st_size
    p.write_bytes(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out))
    print(drop, len(gone), 'images dropped,', before // 1024, '->', p.stat().st_size // 1024, 'KB')
