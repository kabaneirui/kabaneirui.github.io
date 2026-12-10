"""Prepare transparent, foot-aligned storybook directional sprites from the original AI atlas."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'assets' / 'farm' / 'art' / 'estate'
KINDS = ('rabbit', 'sheep', 'chicken')
VIEWS = ('front', 'back')
HEIGHTS = (400, 330, 312)


def remove_key(image):
    # Pure magenta is reserved for the background. Recover anti-aliased cream edges
    # instead of leaving a pink fringe on the grass; keep actual coral ears/comb.
    image = image.convert('RGBA')
    key = image.getpixel((0, 0))[:3]
    delta = max(1, min(key[0], key[2]) - key[1])
    result = []
    pixels = image.get_flattened_data() if hasattr(image, 'get_flattened_data') else image.getdata()
    for r, g, b, original_alpha in pixels:
        alpha = min(original_alpha, round(255 * (1 - min(1, max(0, min(r, b) - g) / delta))))
        if alpha < 20:
            result.append((0, 0, 0, 0))
        else:
            a = alpha / 255
            rgb = tuple(max(0, min(255, round((c - (1 - a) * k) / a))) for c, k in zip((r, g, b), key))
            result.append((*rgb, alpha))
    image.putdata(result)
    return image


def main():
    atlas = Image.open(ART / 'animals-atlas-v3.png')
    if atlas.size != (1536, 1024):
        raise RuntimeError(f'Expected a 1536x1024 3x2 atlas, got {atlas.size}')
    cleaned = remove_key(atlas)
    sprites = {}
    for col, kind in enumerate(KINDS):
        cells = []
        for row, view in enumerate(VIEWS):
            cell = cleaned.crop((col * 512, row * 512, (col + 1) * 512, (row + 1) * 512))
            box = cell.getchannel('A').getbbox()
            if not box or box[0] < 6 or box[1] < 6 or box[2] > 506 or box[3] > 506:
                raise RuntimeError(f'{kind}-{view} is missing or touches a cell boundary: {box}')
            cells.append(cell.crop(box))
        # One scale for both views preserves identity and avoids growing/shrinking on turns.
        scale = min(HEIGHTS[col] / max(c.height for c in cells), 430 / max(c.width for c in cells))
        for view, cell in zip(VIEWS, cells):
            cell = cell.resize((round(cell.width * scale), round(cell.height * scale)), Image.Resampling.LANCZOS)
            padded = Image.new('RGBA', (512, 512))
            padded.alpha_composite(cell, ((512 - cell.width) // 2, 464 - cell.height))
            output = padded.resize((256, 256), Image.Resampling.LANCZOS)
            output.save(ART / f'{kind}-{view}-v3.png', optimize=True)
            sprites[(kind, view)] = output
            print(f'{kind}-{view}-v3.png: {output.size}, feet aligned at y=232')
    preview = Image.new('RGBA', (1024, 840), '#e3ead6')
    draw = ImageDraw.Draw(preview)
    for row, kind in enumerate(KINDS):
        for col, heading in enumerate(('front-right', 'front-left', 'back-right', 'back-left')):
            image = sprites[(kind, heading.split('-')[0])]
            if heading.endswith('left'):
                image = ImageOps.mirror(image)
            preview.alpha_composite(image, (col * 256, row * 280))
            draw.text((col * 256 + 24, row * 280 + 253), f'{kind} / {heading}', fill='#466243')
    (ROOT / 'dist').mkdir(exist_ok=True)
    preview.convert('RGB').save(ROOT / 'dist' / 'manor-animals-v3-preview.png')


if __name__ == '__main__':
    main()
