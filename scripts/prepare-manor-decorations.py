"""Extract original storybook decor; bench views follow actual projected ground axes."""
from pathlib import Path
import runpy
from PIL import Image, ImageOps, ImageDraw
ROOT=Path(__file__).resolve().parents[1]
ART=ROOT/'assets/farm/art/estate'
remove_key=runpy.run_path(str(ROOT/'scripts/prepare-manor-animals.py'))['remove_key']

def main():
    atlas=Image.open(ART/'decorations-atlas-v1.png')
    if atlas.size!=(1536,1024):
        raise RuntimeError(f'Expected 1536x1024 atlas, got {atlas.size}')
    # The generated key varies slightly near the border. Normalize only strong
    # background chroma; pale violet flower petals have a much smaller delta.
    atlas=atlas.convert('RGBA')
    pixels=atlas.get_flattened_data() if hasattr(atlas,'get_flattened_data') else atlas.getdata()
    atlas.putdata([(255,0,255,255) if min(r,b)-g>110 else (r,g,b,a) for r,g,b,a in pixels])
    clean=remove_key(atlas)
    cells=[]
    for i in range(6):
        cell=clean.crop((i%3*512,i//3*512,(i%3+1)*512,(i//3+1)*512))
        box=cell.getchannel('A').getbbox()
        if not box or min(box[:2])<6 or max(box[2:])>506:
            raise RuntimeError(f'Cell {i} is clipped or missing: {box}')
        cells.append(cell.crop(box))
    # Same per-type scale. Bench front/back art plus mirrored projected axes give four views.
    specs=[('flowerbed-0',cells[4],360,230),('flowerbed-1',cells[0],360,230),('pot',cells[1],270,340),
           ('bench-0',ImageOps.mirror(cells[2]),380,300),('bench-1',cells[2],380,300),
           ('bench-2',ImageOps.mirror(cells[5]),380,300),('bench-3',cells[5],380,300),('lamp',cells[3],150,410)]
    scales={}
    for label,image,w,h in specs:
        kind=label.split('-')[0]
        scales[kind]=min(scales.get(kind,1e9),w/image.width,h/image.height)
    preview=Image.new('RGBA',(1024,600),'#e3ead6');draw=ImageDraw.Draw(preview)
    for i,(label,image,_,_) in enumerate(specs):
        scale=scales[label.split('-')[0]];image=image.resize((round(image.width*scale),round(image.height*scale)),Image.Resampling.LANCZOS)
        padded=Image.new('RGBA',(512,512));padded.alpha_composite(image,((512-image.width)//2,464-image.height))
        output=padded.resize((256,256),Image.Resampling.LANCZOS);output.save(ART/f'decor-{label}-v1.png',optimize=True)
        preview.alpha_composite(output,(i%4*256,i//4*300));draw.text((i%4*256+30,i//4*300+260),label,fill='#355743')
        print(f'decor-{label}-v1.png: {output.size}, foot y=232')
    (ROOT/'dist').mkdir(exist_ok=True);preview.convert('RGB').save(ROOT/'dist/manor-decorations-preview.png')
if __name__=='__main__':main()
