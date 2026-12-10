"""Original tiny farm icons, drawn on a 32px grid. No third-party art."""
from pathlib import Path
OUT = Path(__file__).resolve().parents[1] / 'assets/farm/art'
OUT.mkdir(exist_ok=True)
P = {'o':'#382947','w':'#fff4dc','pink':'#ff91b9','green':'#93da97','darkgreen':'#43866e','orange':'#ffb166','yellow':'#ffe192','red':'#f78299','purple':'#bd9fec'}

def r(x,y,w,h,color):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{P.get(color,color)}"/>'

def face(x=11,y=17):
    return r(x,y,2,3,'o')+r(x+8,y,2,3,'o')+r(x-2,y+4,3,2,'pink')+r(x+9,y+4,3,2,'pink')+r(x+4,y+4,2,1,'o')

def svg(name,content):
    shadow=r(7,29,18,2,'#251c3544')
    (OUT/f'{name}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">{shadow}{content}</svg>\n')

svg('carrot',r(8,9,16,9,'o')+r(10,18,12,5,'o')+r(13,23,6,5,'o')+r(10,11,12,7,'orange')+r(12,18,8,5,'orange')+r(15,23,2,3,'orange')+r(14,2,4,8,'darkgreen')+r(6,4,8,4,'green')+r(18,3,8,4,'green')+r(10,12,4,2,'yellow')+face(11,13))
svg('radish',r(8,10,16,12,'o')+r(11,22,10,4,'o')+r(15,26,3,3,'o')+r(10,11,12,11,'w')+r(13,22,6,3,'w')+r(14,3,4,8,'darkgreen')+r(8,4,6,4,'green')+r(18,2,7,5,'green')+face(11,15))
svg('tomato',r(7,10,18,3,'o')+r(4,13,24,11,'o')+r(8,24,16,3,'o')+r(7,13,18,11,'red')+r(9,24,14,1,'red')+r(9,13,4,3,'pink')+r(14,5,4,9,'darkgreen')+r(9,8,14,3,'green')+face(11,17))
svg('pumpkin',r(6,10,20,3,'o')+r(3,13,26,11,'o')+r(6,24,20,3,'o')+r(5,13,22,11,'orange')+r(7,11,18,2,'orange')+r(7,24,18,1,'orange')+r(10,12,2,13,'#d17b57')+r(20,12,2,13,'#d17b57')+r(14,5,4,6,'darkgreen')+r(17,4,6,3,'green')+face(12,16))
for kind,fruit in [('apple','red'),('peach','pink')]:
    canopy=r(7,2,18,3,'o')+r(3,5,26,13,'o')+r(7,18,18,3,'o')+r(5,6,22,12,'darkgreen')+r(8,4,16,3,'green')+r(13,20,6,9,'o')+r(15,20,2,9,'orange')
    for x,y in [(8,8),(21,9),(14,14)]: canopy+=r(x-1,y-1,6,6,'o')+r(x,y,4,4,fruit)+r(x,y,1,1,'w')
    svg(kind,canopy)
svg('rabbit',r(8,2,5,10,'o')+r(19,2,5,10,'o')+r(9,3,3,9,'w')+r(20,3,3,9,'w')+r(10,5,1,6,'pink')+r(21,5,1,6,'pink')+r(5,11,22,13,'o')+r(8,24,16,5,'o')+r(7,12,18,12,'w')+r(10,24,12,3,'w')+r(6,26,7,3,'w')+r(20,26,7,3,'w')+face(10,15)+r(13,23,6,5,'green')+r(14,24,4,2,'darkgreen'))
svg('chicken',r(13,4,8,4,'o')+r(14,3,3,5,'red')+r(18,4,3,4,'red')+r(7,8,18,3,'o')+r(4,11,24,12,'o')+r(7,23,18,4,'o')+r(6,11,20,12,'yellow')+r(9,9,14,2,'yellow')+r(9,23,14,2,'yellow')+r(9,26,3,3,'orange')+r(20,26,3,3,'orange')+r(9,13,2,3,'o')+r(21,13,2,3,'o')+r(14,17,5,3,'orange')+r(7,18,3,2,'pink')+r(23,18,3,2,'pink')+r(5,20,4,3,'w'))
svg('sheep',r(7,5,18,3,'o')+r(4,8,24,15,'o')+r(7,23,18,4,'o')+r(6,8,20,15,'w')+r(9,6,14,3,'w')+r(9,23,14,2,'w')+r(3,12,5,4,'purple')+r(24,12,5,4,'purple')+r(9,12,14,11,'purple')+r(9,26,4,3,'o')+r(20,26,4,3,'o')+face(10,14)+r(7,7,3,3,'yellow')+r(22,7,3,3,'yellow'))
