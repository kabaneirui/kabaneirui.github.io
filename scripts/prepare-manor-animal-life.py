"""Export independent activity/sleep poses using the v3 chroma-key and foot anchor."""
from pathlib import Path
import runpy
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'assets' / 'farm' / 'art' / 'estate'
remove_key = runpy.run_path(str(ROOT / 'scripts' / 'prepare-manor-animals.py'))['remove_key']
KINDS = ('rabbit', 'sheep', 'chicken')
ACTIONS = ('groom', 'graze', 'peck')
# Grazing and pecking are naturally lower, not oversized standing-height animals.
HEIGHTS = (400, 260, 250)


def main():
    atlas = Image.open(ART / 'animals-life-atlas-v4.png')
    if atlas.size != (1536, 1024):
        raise RuntimeError(f'Expected a 1536x1024 3x2 atlas, got {atlas.size}')
    cleaned = remove_key(atlas)
    preview = Image.new('RGBA', (1024, 840), '#e3ead6')
    draw = ImageDraw.Draw(preview)
    for col, (kind, action) in enumerate(zip(KINDS, ACTIONS)):
        cells = []
        for row in range(2):
            cell = cleaned.crop((col * 512, row * 512, (col + 1) * 512, (row + 1) * 512))
            box = cell.getchannel('A').getbbox()
            if not box or min(box[:2]) < 6 or max(box[2:]) > 506:
                raise RuntimeError(f'{kind} action touches cell boundary: {box}')
            cells.append(cell.crop(box))
        scale = min(HEIGHTS[col] / cells[0].height, 430 / max(c.width for c in cells))
        sprites = [Image.open(ART / f'{kind}-front-v3.png')]
        for label, cell in zip((action, 'sleep'), cells):
            cell = cell.resize((round(cell.width * scale), round(cell.height * scale)), Image.Resampling.LANCZOS)
            padded = Image.new('RGBA', (512, 512))
            padded.alpha_composite(cell, ((512 - cell.width) // 2, 464 - cell.height))
            output = padded.resize((256, 256), Image.Resampling.LANCZOS)
            output.save(ART / f'{kind}-{label}-v4.png', optimize=True)
            sprites.append(output)
            print(f'{kind}-{label}-v4.png: {output.size}, feet y=232, silhouette {cell.size}')
        for i, image in enumerate(sprites):
            preview.alpha_composite(image, (i * 330 + 20, col * 280))
            draw.text((i * 330 + 40, col * 280 + 250), f'{kind} / {("stand", action, "sleep")[i]}', fill='#466243')
    (ROOT / 'dist').mkdir(exist_ok=True)
    preview.convert('RGB').save(ROOT / 'dist' / 'manor-animal-life-v4-preview.png')
    preview.convert('RGB').resize((800, 656), Image.Resampling.LANCZOS).save(ROOT / 'dist' / 'manor-animal-life-v4-preview-small.png')


if __name__ == '__main__':
    main()
