"""Deterministic motion frames derived from our own existing rabbit artwork.
No model call, new character, recoloring, or replacement of the original sprites.
Run with Python + Pillow. All outputs are lossless, transparent 256x256 WebP.
"""
from pathlib import Path
import json
from PIL import Image, ImageDraw
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'assets/arcade/pixel-pet'
OUT=SOURCE/'gestures'
R=Image.Resampling.NEAREST

def source(name): return Image.open(SOURCE/f'{name}.webp').convert('RGBA')
def layer(im,box):
    result=Image.new('RGBA',(256,256));result.alpha_composite(im.crop(box),(box[0],box[1]));return result

def head_pose(name='idle',angle=0,dy=0):
    im=source(name);head=layer(im,(0,0,256,173));body=layer(im,(0,169,256,256))
    head=head.rotate(angle,R,center=(128,165));body.alpha_composite(head,(0,dy));return body

def yawn():
    im=source('blink');d=ImageDraw.Draw(im)
    # A tiny stepped open mouth, with a pink tongue, replaces the small idle smile.
    d.rectangle((118,144,140,162),fill='#fff1e6')
    d.polygon([(122,145),(135,145),(139,149),(139,160),(135,165),(122,165),(118,160),(118,150)],fill='#713353')
    d.rectangle((123,158,134,164),fill='#f59dbb');return im

def grimace():
    im=source('idle');blink=source('blink')
    im.paste(blink.crop((139,120,171,145)),(139,120))
    d=ImageDraw.Draw(im)
    d.rectangle((118,146,141,161),fill='#fff1e6')
    d.line([(121,155),(128,157),(136,152)],fill='#753850',width=3)
    d.rectangle((130,154,136,160),fill='#ef8cad')
    d.line([(88,155),(90,159),(98,159)],fill='#e88caa',width=2)
    d.line([(165,155),(163,159),(155,159)],fill='#e88caa',width=2)
    return im

def sitting(name='idle'):
    im=source(name);body=im.crop((67,169,189,244)).resize((132,49),R)
    result=Image.new('RGBA',(256,256));result.alpha_composite(body,(62,195))
    result.alpha_composite(layer(im,(0,0,256,173)),(0,25));return result

def scratch(dy=0):
    im=source('idle');d=ImageDraw.Draw(im)
    # Raised sleeve and small cream paw, sampled in the established hoodie palette.
    d.polygon([(165,200),(178,187),(179,165+dy),(168,160+dy),(158,166+dy),(158,184)],fill='#bb83ed',outline='#633578',width=2)
    d.rounded_rectangle((160,148+dy,180,169+dy),radius=6,fill='#fff1e6',outline='#6d4665',width=2)
    d.rectangle((166,154+dy,174,162+dy),fill='#f5abc4');return im

def tail(angle=0):
    im=source('walk-2')
    puff=layer(im,(93,175,118,215))
    ImageDraw.Draw(im).rectangle((93,175,117,214),fill=(0,0,0,0))
    puff=puff.rotate(angle,R,center=(118,192))
    im.alpha_composite(puff);return im

def shifted(name,dx=0,dy=0):
    out=Image.new('RGBA',(256,256));out.alpha_composite(source(name),(dx,dy));return out

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    frames={
      'head-left':head_pose(angle=5), 'head-right':head_pose(angle=-5),
      'head-blink':head_pose('blink',angle=3), 'yawn-open':yawn(), 'grimace':grimace(),
      'nuzzle-left':head_pose(angle=4,dy=4),'nuzzle-right':head_pose('blink',angle=-3,dy=5),
      'sit-open':sitting(),'sit-blink':sitting('blink'),
      'scratch-up':scratch(-4),'scratch-down':scratch(2),
      'tail-left':tail(-13),'tail-right':tail(13),
      'peek-left':head_pose('look',angle=4),'peek-right':head_pose('look',angle=-3),
      'doze-up':head_pose('doze',angle=-2),'doze-down':head_pose('doze',angle=4,dy=3),
      'shake-left':shifted('idle',-3),'shake-right':shifted('blink',3),
    }
    meta={'version':1,'canvas':[256,256],'source':'../ original project-owned rabbit sprites','frames':{}}
    preview=Image.new('RGB',(5*256,4*256),'#19152a');draw=ImageDraw.Draw(preview)
    for i,(name,im) in enumerate(frames.items()):
        path=OUT/f'{name}.webp';im.save(path,'WEBP',lossless=True,exact=True,method=6)
        meta['frames'][name]={'bounds':list(im.getbbox()),'bytes':path.stat().st_size}
        xy=(i%5*256,i//5*256);preview.paste(im,xy,im);draw.text((xy[0]+10,xy[1]+8),name,fill='#74e5eb')
    preview.save(OUT/'preview.png');(OUT/'manifest.json').write_text(json.dumps(meta,indent=2)+'\n')
    print(f'{len(frames)} motion frames prepared; original sprites unchanged.')
if __name__=='__main__':main()
