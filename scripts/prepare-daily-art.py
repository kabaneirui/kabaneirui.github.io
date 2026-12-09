"""Chroma-key the generated daily sprite sheet; Pillow is an offline art dependency."""
from pathlib import Path
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1] / 'assets/arcade/pet-art'
source = Image.open(root / 'daily-sheet.png').convert('RGBA')
width, height = source.size
pixels = source.load()
for y in range(height):
    for x in range(width):
        r, g, b, a = pixels[x, y]
        # Saturated magenta is only the generated backdrop, never ivory fur/pink ears.
        if r > 140 and b > 110 and g < 110 and r - g > 100 and b - g > 70:
            pixels[x, y] = (0, 0, 0, 0)
# Remove the subpixel magenta spill at the edge, then keep a soft genuine alpha.
source.putalpha(source.getchannel('A').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.25)))
poses = ['walk-1', 'walk-2', 'walk-3', 'walk-4', 'blink', 'look', 'stretch', 'doze']
preview = Image.new('RGB', (1536, 768), (248, 247, 239))
for i, pose in enumerate(poses):
    left, top = (i % 4) * width // 4, (i // 4) * height // 2
    frame = source.crop((left, top, (i % 4 + 1) * width // 4, (i // 4 + 1) * height // 2))
    bbox = frame.getbbox()
    if bbox is None:
        raise ValueError(f'Empty generated pose: {pose}')
    frame = frame.crop(bbox)
    scale = min(450 / frame.width, 450 / frame.height)
    frame = frame.resize((round(frame.width * scale), round(frame.height * scale)), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (512, 512))
    canvas.alpha_composite(frame, ((512 - frame.width) // 2, 480 - frame.height))
    canvas = canvas.resize((384, 384), Image.Resampling.LANCZOS)
    canvas.save(root / f'{pose}.webp', 'WEBP', quality=90, method=6)
    preview.paste(canvas, ((i % 4) * 384, (i // 4) * 384), canvas)
    print(pose, bbox, f'{(root / (pose + ".webp")).stat().st_size} bytes')
source.save(root / 'daily-transparent.png')
preview.save(root / 'daily-preview.jpg', quality=92)
print('Source dimensions:', width, height)
