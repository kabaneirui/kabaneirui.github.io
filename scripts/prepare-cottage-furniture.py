"""Extract the original cottage furniture atlas without touching existing manor art."""
from pathlib import Path
import runpy
from PIL import Image, ImageDraw
ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'assets/farm/art/estate'
remove_key = runpy.run_path(str(ROOT / 'scripts/prepare-manor-animals.py'))['remove_key']

def main():
    atlas = Image.open(ART / 'cottage-furniture-atlas-v1.png').convert('RGBA')
    if atlas.size != (1536, 1024):
        raise RuntimeError(f'Unexpected furniture atlas size: {atlas.size}')
    atlas.putdata([(255, 0, 255, 255) if min(r, b)-g > 110 else (r, g, b, a) for r, g, b, a in atlas.get_flattened_data()])
    clean = remove_key(atlas)
    preview = Image.new('RGBA', (1024, 600), '#e8e9d7')
    draw = ImageDraw.Draw(preview)
    for i, kind in enumerate(['bed', 'desk', 'fireplace', 'bookshelf', 'window', 'rug']):
        cell = clean.crop((i%3*512, i//3*512, (i%3+1)*512, (i//3+1)*512))
        box = cell.getchannel('A').getbbox()
        if not box or min(box[:2]) <= 0 or max(box[2:]) >= 512:
            raise RuntimeError(f'Furniture cell clipped or missing: {kind}: {box}')
        sprite = cell.crop(box)
        sprite.thumbnail((400, 400), Image.Resampling.LANCZOS)
        padded = Image.new('RGBA', (512, 512))
        padded.alpha_composite(sprite, ((512-sprite.width)//2, 464-sprite.height))
        output = padded.resize((256, 256), Image.Resampling.LANCZOS)
        output.save(ART / f'cottage-{kind}-v1.png', optimize=True)
        preview.alpha_composite(output, (i%4*256, i//4*300))
        draw.text((i%4*256+24, i//4*300+262), kind, fill='#466243')
        print(kind, output.size, output.getchannel('A').getbbox())
    (ROOT / 'dist').mkdir(exist_ok=True)
    preview.convert('RGB').save(ROOT / 'dist/cottage-furniture-preview.png')

if __name__ == '__main__':
    main()
