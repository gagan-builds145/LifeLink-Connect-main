#!/usr/bin/env python3
"""Builds the animated GIFs used at the top of LifeLink emails.

Each kind of email gets its own motion, so a donor can tell an invitation from
an appointment confirmation at a glance:

    mail-sending.gif      sign-in code (envelope + paper plane)
    mail-invitation.gif   donation invitation (envelope + heart)
    mail-appointment.gif  appointment confirmed (calendar + tick)
    mail-request.gif      nearby blood request (blood drop + waves)
    mail-camp.gif         donation camp (tent + flag + sun)

Run with any Python that has Pillow:

    python3 scripts/generate-mail-gif.py
"""
from PIL import Image, ImageDraw
import math
import os

OUT_DIR = os.path.join("public", "media")
W, H = 440, 132
S = 3  # supersample factor, downscaled at the end for smooth edges
FRAMES = 36
DURATION = 70

NAVY = (17, 29, 51)
RED = (212, 41, 63)
LIGHT = (255, 236, 238)
GREY = (150, 162, 180)
TEAL = (13, 148, 136)
AMBER = (217, 119, 6)


def down(img):
    return img.resize((W, H), Image.LANCZOS)


def save(frames, name, step=1, colors=0):
    """Writes a looping GIF. The asset host refuses files over 256 KiB, so a
    busy animation can drop every other frame and use a smaller palette."""
    kept = frames[::step]
    if colors:
        kept = [f.quantize(colors=colors, method=Image.MEDIANCUT) for f in kept]
    path = os.path.join(OUT_DIR, name)
    kept[0].save(
        path,
        save_all=True,
        append_images=kept[1:],
        duration=DURATION * step,
        loop=0,
        optimize=True,
        disposal=2,
    )
    print(path, len(kept), "frames", os.path.getsize(path), "bytes")


def envelope(d, cx, cy, scale=1.0):
    w, h = 84 * scale, 58 * scale
    x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
    d.rounded_rectangle([x0, y0, x1, y1], radius=8 * scale, fill=RED, outline=NAVY, width=int(2 * scale))
    d.line([x0 + 3 * scale, y0 + 4 * scale, cx, cy + 2 * scale, x1 - 3 * scale, y0 + 4 * scale],
           fill=LIGHT, width=int(3 * scale), joint="curve")


def plane(d, cx, cy, size, colour=RED, trail=()):
    for i, p in enumerate(trail):
        r = max(1.0, (i + 1) / (len(trail) + 1) * size * 0.12)
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=GREY)
    d.polygon([
        (cx + size, cy),
        (cx - size * 0.9, cy - size * 0.75),
        (cx - size * 0.25, cy),
        (cx - size * 0.9, cy + size * 0.75),
    ], fill=colour)


def heart(d, cx, cy, size, colour=RED):
    r = size / 2
    d.ellipse([cx - size, cy - r, cx, cy + r], fill=colour)
    d.ellipse([cx, cy - r, cx + size, cy + r], fill=colour)
    d.polygon([(cx - size, cy + r * 0.35), (cx + size, cy + r * 0.35), (cx, cy + size * 1.15)], fill=colour)


def dots(d, i, y, x0=200, step=18):
    for k in range(3):
        phase = (i / FRAMES * 3 - k * 0.18) % 1.0
        r = (2.2 + 2.6 * max(0.0, math.sin(math.pi * phase))) * S
        dx, dy = (x0 + k * step) * S, y * S
        d.ellipse([dx - r, dy - r, dx + r, dy + r], fill=GREY)


def frame_sending(i):
    img = Image.new("RGB", (W * S, H * S), "white")
    d = ImageDraw.Draw(img)
    bob = math.sin(i / FRAMES * 2 * math.pi) * 3 * S
    envelope(d, 56 * S, 58 * S + bob, scale=S)
    t = (i / FRAMES) % 1.0
    px, py = (110 + t * 300) * S, (62 - math.sin(math.pi * t) * 26) * S
    trail = [((110 + max(0.0, t - k * 0.045) * 300) * S,
              (62 - math.sin(math.pi * max(0.0, t - k * 0.045)) * 26) * S) for k in range(1, 5)]
    plane(d, px, py, 13 * S, trail=trail)
    dots(d, i, 112)
    return down(img)


def frame_invitation(i):
    """Envelope with a heart that rises out of it and floats."""
    img = Image.new("RGB", (W * S, H * S), "white")
    d = ImageDraw.Draw(img)
    t = (i / FRAMES) % 1.0
    lift = math.sin(math.pi * t) * 26 * S
    envelope(d, 130 * S, (74 * S) - lift * 0.15, scale=S)
    heart(d, 130 * S, (52 * S) - lift, 12 * S)
    # two smaller hearts drifting up after the first
    for k, delay in enumerate((0.18, 0.36)):
        tt = (t - delay) % 1.0
        size = (7 - k) * S
        if tt < 0.85:
            heart(d, (104 + k * 52) * S, (60 - math.sin(math.pi * tt) * 34) * S, size,
                  colour=(232, 116, 128))
    dots(d, i, 112, x0=250)
    return down(img)


def calendar(d, cx, cy, scale):
    w, h = 96 * scale, 74 * scale
    x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
    d.rounded_rectangle([x0, y0, x1, y1], radius=9 * scale, fill="white", outline=NAVY, width=int(2.5 * scale))
    d.rounded_rectangle([x0, y0, x1, y0 + 20 * scale], radius=9 * scale, fill=RED)
    d.rectangle([x0, y0 + 14 * scale, x1, y0 + 20 * scale], fill=RED)
    for bx in (cx - 22 * scale, cx + 22 * scale):
        d.rounded_rectangle([bx - 3 * scale, y0 - 7 * scale, bx + 3 * scale, y0 + 6 * scale],
                            radius=3 * scale, fill=NAVY)


def frame_appointment(i):
    """Calendar with a tick that draws itself in, then pulses."""
    img = Image.new("RGB", (W * S, H * S), "white")
    d = ImageDraw.Draw(img)
    t = (i / FRAMES) % 1.0
    calendar(d, 130 * S, 68 * S, S)
    # grid dots inside the page
    for row in range(2):
        for col in range(3):
            x, y = (108 + col * 22) * S, (86 + row * 12) * S
            d.ellipse([x - 3 * S, y - 3 * S, x + 3 * S, y + 3 * S], fill=GREY)
    # tick draws in during the first half of the loop
    grow = min(1.0, t / 0.45)
    ax, ay = 112 * S, 68 * S
    bx, by = 126 * S, 82 * S
    cx, cy = 150 * S, 55 * S
    d.line([ax, ay, ax + (bx - ax) * min(1.0, grow * 2), ay + (by - ay) * min(1.0, grow * 2)],
           fill=TEAL, width=int(7 * S), joint="curve")
    if grow > 0.5:
        k = min(1.0, (grow - 0.5) * 2)
        d.line([bx, by, bx + (cx - bx) * k, by + (cy - by) * k], fill=TEAL, width=int(7 * S))
    # pulse ring after the tick is complete
    if t > 0.55:
        p = (t - 0.55) / 0.45
        r = (46 + p * 26) * S
        d.ellipse([130 * S - r, 68 * S - r, 130 * S + r, 68 * S + r],
                  outline=(200, 226, 222), width=int(3 * S))
    dots(d, i, 112, x0=250)
    return down(img)


def drop(d, cx, cy, scale):
    pts = [(cx, cy - 34 * scale)]
    for a in range(-140, 141, 10):
        rad = math.radians(a)
        pts.append((cx + 26 * scale * math.sin(rad), cy + 6 * scale - 26 * scale * math.cos(rad)))
    d.polygon(pts, fill=RED)
    d.ellipse([cx - 8 * scale, cy - 2 * scale, cx + 2 * scale, cy + 8 * scale], fill=LIGHT)


def frame_request(i):
    """Blood drop with rings going out, like an alert."""
    img = Image.new("RGB", (W * S, H * S), "white")
    d = ImageDraw.Draw(img)
    t = (i / FRAMES) % 1.0
    for k in range(3):
        p = (t + k / 3) % 1.0
        r = (30 + p * 34) * S
        shade = int(255 - p * 90)
        d.ellipse([130 * S - r, 66 * S - r, 130 * S + r, 66 * S + r],
                  outline=(shade, shade - 30, shade - 34), width=int(2.5 * S))
    drop(d, 130 * S, 66 * S, S)
    # small cross on the right, like the medical mark
    d.rounded_rectangle([300 * S, 34 * S, 322 * S, 96 * S], radius=4 * S, fill=NAVY)
    d.rounded_rectangle([278 * S, 56 * S, 344 * S, 78 * S], radius=4 * S, fill=NAVY)
    dots(d, i, 112, x0=300, step=22)
    return down(img)


def frame_camp(i):
    """Tent with a waving flag under a rising sun."""
    img = Image.new("RGB", (W * S, H * S), "white")
    d = ImageDraw.Draw(img)
    t = i / FRAMES
    # sun with slow ray pulse
    pulse = 1 + 0.08 * math.sin(t * 2 * math.pi)
    d.ellipse([210 * S, 22 * S, 250 * S, 62 * S], fill=(255, 196, 87))
    for a in range(0, 360, 45):
        rad = math.radians(a)
        r0, r1 = 22 * S * pulse, 29 * S * pulse
        d.line([230 * S + r0 * math.cos(rad), 42 * S + r0 * math.sin(rad),
                230 * S + r1 * math.cos(rad), 42 * S + r1 * math.sin(rad)],
               fill=AMBER, width=int(2 * S))
    # tent
    d.polygon([(120 * S, 40 * S), (176 * S, 104 * S), (64 * S, 104 * S)], fill=RED, outline=NAVY)
    d.polygon([(120 * S, 56 * S), (146 * S, 104 * S), (94 * S, 104 * S)], fill=LIGHT)
    # flag on the tent pole, waving
    d.line([120 * S, 14 * S, 120 * S, 40 * S], fill=NAVY, width=int(3 * S))
    wave = math.sin(t * 2 * math.pi) * 5 * S
    d.polygon([(120 * S, 16 * S), (162 * S, 22 * S + wave), (120 * S, 30 * S)], fill=RED)
    # grass ticks
    for k in range(6):
        x = (66 + k * 22) * S
        d.line([x, 104 * S, x + 4 * S, 116 * S], fill=TEAL, width=int(2 * S))
    dots(d, i, 120, x0=300, step=22)
    return down(img)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    save([frame_sending(i) for i in range(FRAMES)], "mail-sending.gif")
    save([frame_invitation(i) for i in range(FRAMES)], "mail-invitation.gif")
    save([frame_appointment(i) for i in range(FRAMES)], "mail-appointment.gif")
    save([frame_request(i) for i in range(FRAMES)], "mail-request.gif", step=2, colors=48)
    save([frame_camp(i) for i in range(FRAMES)], "mail-camp.gif")


if __name__ == "__main__":
    main()
