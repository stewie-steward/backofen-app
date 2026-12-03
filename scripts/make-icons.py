#!/usr/bin/env python3
"""Erzeugt die PNG-Icons (Pillow) im Ordner icons/."""
from PIL import Image, ImageDraw
import os
out = os.path.join(os.path.dirname(__file__), '..', 'icons')

def draw(size, pad=0.0):
    img = Image.new('RGB', (size, size), '#1c1410')
    d = ImageDraw.Draw(img)
    u = size * (1 - 2 * pad) / 100
    o = size * pad
    P = lambda x, y: (o + x * u, o + y * u)
    d.rounded_rectangle([*P(10, 14), *P(90, 90)], radius=10 * u, fill='#8d8f94')
    d.rounded_rectangle([*P(16, 30), *P(84, 84)], radius=6 * u, fill='#26282b')
    d.rounded_rectangle([*P(20, 35), *P(80, 80)], radius=4 * u, fill='#6b3a16')
    for y in (47, 59, 71):
        d.line([*P(20, y), *P(80, y)], fill='#d0d3d8', width=max(2, int(2 * u)))
    for x in (30, 50, 70):
        d.ellipse([*P(x - 4, 21), *P(x + 4, 29)], fill='#ff9f43')
    # Kekse
    for (x, y) in ((32, 44), (52, 44), (40, 56), (62, 56), (30, 68), (54, 68)):
        d.ellipse([*P(x - 5, y - 3.2), *P(x + 5, y + 3.2)], fill='#e6a85c')
    return img

draw(512).save(os.path.join(out, 'icon-512.png'))
draw(192).save(os.path.join(out, 'icon-192.png'))
draw(180).save(os.path.join(out, 'apple-touch-icon.png'))
draw(512, pad=0.1).save(os.path.join(out, 'icon-maskable-512.png'))
