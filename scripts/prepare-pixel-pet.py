"""Prepare the original 4x4 genimg sheet. Run from anywhere with Python + Pillow.
Hard alpha and nearest-neighbor scaling keep outlines crisp; original art stays intact.
"""
import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/arcade/pixel-pet'
POSES = ['idle', 'happy', 'feed', 'sleep', 'wash', 'drag', 'blink', 'look',
         'stretch', 'doze', 'walk-1', 'walk-2', 'walk-3', 'walk-4']


def key_green(cell):
    cell = cell.convert('RGBA')
    pixels = cell.load()
    for y in range(cell.height):
        for x in range(cell.width):
            r, g, b, _ = pixels[x, y]
            if g > 110 and g > r * 1.4 + 15 and g > b * 1.4 + 15:
                pixels[x, y] = (0, 0, 0, 0)
            else:
                pixels[x, y] = (r, g, b, 255)
    bounds = cell.getchannel('A').getbbox()
    if not bounds:
        raise ValueError('Empty sprite cell')
    return cell.crop(bounds), bounds


def main():
    sheet = Image.open(OUT / 'sprite-sheet.png')
    if sheet.size != (1024, 1024):
        raise ValueError(f'Expected inspected 1024x1024 sheet, got {sheet.size}')
    sprites = []
    for i, pose in enumerate(POSES):
        x, y = (i % 4) * 256, (i // 4) * 256
        sprite, bounds = key_green(sheet.crop((x, y, x + 256, y + 256)))
        sprites.append((pose, sprite, bounds))
    # One shared scale: walking/folded ears do not inexplicably grow to idle height.
    scale = 220 / sprites[0][1].height
    metadata = {'canvas': [256, 256], 'ground': 244, 'poses': {}}
    preview = Image.new('RGB', (1024, 1024), '#19152a')
    draw = ImageDraw.Draw(preview)
    for i, (pose, sprite, bounds) in enumerate(sprites):
        size = (round(sprite.width * scale), round(sprite.height * scale))
        if max(size) > 236:
            raise ValueError(f'{pose} needs more canvas room: {size}')
        sprite = sprite.resize(size, Image.Resampling.NEAREST)
        canvas = Image.new('RGBA', (256, 256))
        canvas.alpha_composite(sprite, ((256 - size[0]) // 2, 244 - size[1]))
        canvas.save(OUT / f'{pose}.webp', 'WEBP', lossless=True, exact=True, method=6)
        metadata['poses'][pose] = {'cell': i, 'sourceBounds': list(bounds),
                                  'bounds': list(canvas.getchannel('A').getbbox()),
                                  'bytes': (OUT / f'{pose}.webp').stat().st_size}
        x, y = (i % 4) * 256, (i // 4) * 256
        preview.paste(canvas, (x, y), canvas)
        draw.text((x + 12, y + 8), pose, fill='#74e5eb')
    preview.save(OUT / 'pose-preview.png')
    (OUT / 'manifest.json').write_text(json.dumps(metadata, indent=2) + '\n')
    print(json.dumps(metadata, indent=2))


if __name__ == '__main__':
    main()
