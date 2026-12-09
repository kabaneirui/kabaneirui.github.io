"""Cut the generated 3x2 sprite sheet into transparent, aligned WebP poses.
The image service rendered its transparency preview as RGB; remove only the
edge-connected, neutral checkerboard, preserving the rabbit's warm ivory fur.
"""
from collections import deque
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1] / 'assets/arcade/pet-art'
image = Image.open(root / 'tuantuan-sheet.png').convert('RGBA')
w, h = image.size
pixels = image.load()
seen = bytearray(w * h)
queue = deque()

def background(x, y):
    r, g, b, _ = pixels[x, y]
    chroma = max(r, g, b) - min(r, g, b)
    # Lighter checkerboard cells are almost neutral; warm ivory fur is not.
    return chroma < 27 and (r < 228 or chroma < 12) and g >= r - 11 and b >= r - 11

def visit(x, y):
    index = y * w + x
    if not seen[index] and background(x, y):
        seen[index] = 1
        queue.append((x, y))

for x in range(w):
    visit(x, 0); visit(x, h - 1)
for y in range(h):
    visit(0, y); visit(w - 1, y)
while queue:
    x, y = queue.popleft()
    pixels[x, y] = (0, 0, 0, 0)
    for nx, ny in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
        if 0 <= nx < w and 0 <= ny < h:
            visit(nx, ny)

poses = ['idle', 'happy', 'feed', 'sleep', 'wash', 'drag']
# Identical canvas and scale prevent the sprite jumping when its pose changes.
for i, pose in enumerate(poses):
    left = (i % 3) * (w // 3)
    top = (i // 3) * (h // 2)
    # The generated lower-right pose starts a little above its grid cell.
    if pose == 'feed':
        frame = image.crop((left, 0, left + w // 3, 480))
    elif pose == 'drag':
        frame = image.crop((left, 480, left + w // 3, h))
    else:
        frame = image.crop((left, top, left + w // 3, top + h // 2))
    bbox = frame.getbbox()
    print(pose, 'bounds', bbox)
    cropped = frame.crop(bbox)
    # Preserve relative sizes, but put the feet on the same ground line.
    cropped.thumbnail((450, 450), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (512, 512))
    canvas.alpha_composite(cropped, ((512-cropped.width)//2, 480-cropped.height))
    canvas.resize((384, 384), Image.Resampling.LANCZOS).save(root / f'{pose}.webp', 'WEBP', quality=90, method=6)

image.save(root / 'tuantuan-transparent.png')
print('Removed background pixels:', sum(seen), '/', w * h)

# A cream-background contact sheet is convenient for reviewing all six poses.
preview = Image.new('RGB', (1152, 768), (248, 247, 239))
for i, pose in enumerate(poses):
    frame = Image.open(root / f'{pose}.webp').convert('RGBA')
    preview.paste(frame, ((i % 3) * 384, (i // 3) * 384), frame)
preview.save(root / 'tuantuan-preview.jpg', quality=92)
