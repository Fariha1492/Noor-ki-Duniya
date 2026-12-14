#!/usr/bin/env python3
"""
Turns the generated pictures (Nano Banana) into the small web files the app uses.

    python3 scripts/build-art.py "<folder with the 63 .png files>"

Writes public/art/{scenes,chars,props}/*.webp and public/art/manifest.json.
Only needed when the pictures change: the built files are already in the repository.
Needs Python 3, numpy and Pillow (pip install numpy pillow).

What it does
  * characters are on flat green and objects on flat magenta: that colour is cut out
    (soft edges, colour fringe removed) so they can stand on top of the scenes;
  * the five moods of one character are cropped with the SAME box, so the body does
    not jump when the mood changes, and are resized to the same height;
  * scenes are resized and compressed.
Two names are corrected on the way: 'suprised' -> 'surprised', scene 'house' -> 'home'.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image

KINDS = ['boy', 'girl', 'teacher', 'mother', 'father', 'noor']
MOODS = ['neutral', 'happy', 'surprised', 'thinking', 'sad']
CHAR_HEIGHT = 420     # px, height of every character file
PROP_MAX = 256        # px, longest side of every object file
SCENE_SIZE = (720, 540)


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def cut(path, key):
    """Return an RGBA array with the flat key colour (green or magenta) made transparent."""
    a = np.array(Image.open(path).convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    if key == 'green':
        k = np.clip((g - np.maximum(r, b)) / 255.0, 0, 1)
        spill = np.maximum(0, g - np.maximum(r, b))
        out = np.stack([r, np.where(k > 0.04, g - spill, g), b], -1)
    else:
        k = np.clip((np.minimum(r, b) - g) / 255.0, 0, 1)
        spill = np.maximum(0, np.minimum(r, b) - g)
        out = np.stack([np.where(k > 0.06, r - spill, r), g, np.where(k > 0.06, b - spill, b)], -1)
    alpha = 1.0 - smooth(k, 0.30, 0.75)
    return np.dstack([np.clip(out, 0, 255), alpha * 255]).astype(np.uint8)


def bbox(rgba):
    ys, xs = np.where(rgba[..., 3] > 40)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def save(img, path, **kw):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, 'WEBP', method=6, **kw)
    return os.path.getsize(path)


def find(src, name):
    for cand in (name, name.replace('surprised', 'suprised'), name.replace('scene-home', 'scene-house')):
        p = os.path.join(src, cand + '.png')
        if os.path.exists(p):
            return p
    raise SystemExit('missing picture: ' + name + '.png')


def main(src, out):
    manifest = {'ext': 'webp', 'scenes': [], 'chars': {}, 'charAspect': {}, 'props': {}}
    total = 0

    # ---- characters: one shared crop per character ----
    for kind in KINDS:
        cuts = {m: cut(find(src, f'char-{kind}-{m}'), 'green') for m in MOODS}
        boxes = {m: bbox(c) for m, c in cuts.items()}
        x0n, _, x1n, _ = boxes['neutral']
        cx = (x0n + x1n) / 2
        half = max(max(cx - b[0], b[2] - cx) for b in boxes.values()) + 8
        top = max(0, min(b[1] for b in boxes.values()) - 6)
        feet = min(cuts['neutral'].shape[0], max(b[3] for b in boxes.values()) + 3)
        left = int(round(cx - half))
        right = int(round(cx + half))
        scale = CHAR_HEIGHT / (feet - top)
        size = (int(round((right - left) * scale)), CHAR_HEIGHT)
        for m, rgba in cuts.items():
            h, w = rgba.shape[:2]
            pad = np.zeros((h, max(right, w) - min(left, 0), 4), np.uint8)   # in case the box leaves the canvas
            off = -min(left, 0)
            pad[:, off:off + w] = rgba
            crop = Image.fromarray(pad[top:feet, left + off:right + off], 'RGBA').resize(size, Image.LANCZOS)
            total += save(crop, os.path.join(out, 'chars', f'{kind}-{m}.webp'), quality=88, alpha_quality=100)
        manifest['chars'][kind] = MOODS
        manifest['charAspect'][kind] = round(size[0] / size[1], 4)

    # ---- objects ----
    for f in sorted(glob.glob(os.path.join(src, 'prop-*.png'))):
        name = os.path.basename(f)[5:-4]
        rgba = cut(f, 'magenta')
        x0, y0, x1, y1 = bbox(rgba)
        pad = 4
        crop = Image.fromarray(rgba, 'RGBA').crop((max(0, x0 - pad), max(0, y0 - pad), min(rgba.shape[1], x1 + pad), min(rgba.shape[0], y1 + pad)))
        s = PROP_MAX / max(crop.size)
        crop = crop.resize((max(1, round(crop.width * s)), max(1, round(crop.height * s))), Image.LANCZOS)
        total += save(crop, os.path.join(out, 'props', f'{name}.webp'), quality=88, alpha_quality=100)
        manifest['props'][name] = round(crop.width / crop.height, 4)

    # ---- scenes ----
    for f in sorted(glob.glob(os.path.join(src, 'scene-*.png'))):
        name = os.path.basename(f)[6:-4]
        name = 'home' if name == 'house' else name
        im = Image.open(f).convert('RGB').resize(SCENE_SIZE, Image.LANCZOS)
        total += save(im, os.path.join(out, 'scenes', f'{name}.webp'), quality=82)
        manifest['scenes'].append(name)
    manifest['scenes'].sort()

    with open(os.path.join(out, 'manifest.json'), 'w') as fh:
        json.dump(manifest, fh, indent=1)
    n = len(manifest['scenes']) + sum(len(v) for v in manifest['chars'].values()) + len(manifest['props'])
    print(f'{n} pictures written to {out} ({total // 1024} KB in total)')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'art')
    main(sys.argv[1], os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else root))
