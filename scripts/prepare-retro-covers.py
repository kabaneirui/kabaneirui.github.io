"""Draw original code-native pixel covers; no remote assets or game-state changes."""
from pathlib import Path
from html import escape

OUT = Path(__file__).resolve().parents[1] / 'assets/arcade/retro-art/covers'
OUT.mkdir(parents=True, exist_ok=True)
PALETTES = {'maze': '#74e5eb', 'huarong': '#be9bff', 'breakout': '#ff86c8', 'mining': '#ffbd8c', 'linkup': '#ed9bcd', 'coop': '#88d7cb', 'bubble': '#8fc2ff', 'brawl': '#f59cab', 'rhythm': '#c4a0ff', 'minesweeper': '#74e5eb'}
NAMES = ['maze', 'huarong', 'breakout', 'mining', 'linkup', 'coop', 'bubble', 'brawl', 'rhythm', 'minesweeper']
RABBIT = ['..11....11..', '..11....11..', '..11....11..', '..11....11..', '.1111111111.', '111111111111', '111211112111', '111111111111', '.1131441311.', '..11144111..', '...155551...', '..55555555..', '.5555555555.', '..11....11..']
CARROT = ['....66..66..', '.....6666...', '....33333...', '...333333...', '..333733....', '.333333.....', '.33733......', '..333.......', '..33........', '..3.........']
MUSHROOM = ['....4444....', '..44411444..', '.4414444144.', '444444444444', '.4444444444.', '...111111...', '...121121...', '...111111...', '....1111....']
COLORS = {'1': '#f0e3f7', '2': '#4b226d', '3': '#ffa75b', '4': '#ff86c8', '5': '#8a68c4', '6': '#79c9a8', '7': '#d47746'}

def make(name, number):
    acc = PALETTES[name]
    items = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160" shape-rendering="crispEdges">', f'<title>{escape(name)} pixel arcade cover</title>']
    def rect(x, y, w, h, fill, opacity=1):
        items.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" opacity="{opacity}"/>')
    def line(points, color, width=2):
        items.append(f'<polyline points="{points}" fill="none" stroke="{color}" stroke-width="{width}"/>')
    def sprite(data, x, y, scale=3, colors=None):
        for row, pixels in enumerate(data):
            for col, pixel in enumerate(pixels):
                if pixel != '.': rect(x + col * scale, y + row * scale, scale, scale, (colors or COLORS)[pixel])
    def orb(x, y, color, s=14):
        rect(x+2,y,s-4,s,color);rect(x,y+2,s,s-4,color);rect(x+3,y+3,3,3,'#fff2ff',.7);rect(x+3,y+s-3,s-6,2,'#19112e',.35)
    rect(0,0,280,160,'#171026')
    for x in range(0,280,20): rect(x,0,1,160,'#b38adc',.04)
    for y in range(0,160,20): rect(0,y,280,1,'#b38adc',.04)
    for x,y in [(19,38),(39,77),(224,29),(252,72),(198,43),(67,27)]:
        rect(x,y,2,2,acc,.5)
    rect(0,143,280,17,'#100b1c');rect(0,142,280,1,acc,.25)
    # The cartridge edge replaces large in-image titles; actual titles remain accessible HTML.
    for x in range(112,164,8): rect(x,153,4,7,'#5b426d')
    if name == 'maze':
        layout=['111111111','100000001','111011101','100010001','101110111','100000001','111111111']
        for row,pixels in enumerate(layout):
            for col,pixel in enumerate(pixels):
                if pixel=='1':rect(65+col*17,20+row*17,15,15,'#446675')
        line('91,41 91,58 123,58 123,90 176,90 176,108',acc,3)
        sprite(RABBIT,78,27,2);sprite(CARROT,169,98,2)
    elif name == 'huarong':
        rect(72,16,136,124,'#362242');rect(78,22,124,112,'#130d23')
        for x,y,w,h,c in [(80,24,27,47,'#6f538d'),(110,24,58,47,'#c074a4'),(171,24,27,47,'#6f538d'),(80,74,27,45,'#7661a5'),(110,74,58,21,'#4c8798'),(171,74,27,45,'#7661a5'),(110,98,27,21,'#a287b9'),(141,98,27,21,'#a287b9')]:
            rect(x,y,w,h,c);rect(x+3,y+3,w-6,2,'#e1c9ed',.5)
        rect(117,127,42,5,acc);sprite(RABBIT,126,29,2)
    elif name == 'breakout':
        for row,c in enumerate(['#cc79ac','#9970c3','#4c92a6']):
            for col in range(7):rect(39+col*29,26+row*14,25,10,c);rect(42+col*29,28+row*14,19,1,'#ead8ff',.5)
        line('160,67 194,92 169,121',acc,2);orb(166,115,'#eadaf5',9)
        rect(112,132,58,6,'#ba8be6');rect(117,133,48,2,'#d8baff')
    elif name == 'mining':
        rect(0,94,280,48,'#2f203d');rect(0,94,280,4,'#694969')
        sprite(RABBIT,122,22,3);line('140,64 140,80 196,112','#dbc0d7',2)
        line('192,108 191,119 201,122 209,117','#e8cfed',3)
        sprite(CARROT,45,103,3);sprite(CARROT,190,101,2);orb(108,115,acc,13);orb(237,114,'#b1a5e3',15)
    elif name == 'linkup':
        for row in range(3):
            for col in range(5):
                x,y=42+col*40,18+row*40;rect(x,y,33,33,'#422441');rect(x+1,y+1,31,1,'#8b587f')
                if (row+col)%3==0:sprite(CARROT,x+5,y+7,2)
                elif (row+col)%3==1:sprite(RABBIT[:10],x+5,y+4,2)
                else:orb(x+8,y+8,acc,16)
        line('59,70 59,146 217,146 217,70','#74e5eb',2)
    elif name == 'coop':
        rect(0,124,280,18,'#29353c');rect(24,114,75,10,'#678587');rect(183,114,73,10,'#678587');rect(99,128,84,14,'#573350')
        for x in [115,137,159]:rect(x,120,15,6,'#956491')
        sprite(RABBIT,44,63,3,{**COLORS,'5':'#609fae'});sprite(RABBIT,200,63,3,{**COLORS,'5':'#c688a3'})
        for x in [99,135,171]:orb(x,43,'#a7e3ed',9)
        line('111,27 111,37 121,37 121,27 111,27','#74e5eb')
    elif name == 'bubble':
        cs=['#a184d2','#eb87b3','#63a5bc']
        for row in range(4):
            for col in range(9-row//2):orb(42+col*22+(row%2)*11,row*20+17,cs[(row*2+col)%3],18)
        line('143,121 169,104 194,115',acc,2);orb(138,119,'#eb87b3',15)
        rect(128,138,33,4,'#9b77b9')
    elif name == 'brawl':
        rect(0,124,280,18,'#32203e');rect(32,112,219,3,'#624362')
        sprite(RABBIT,71,56,4);sprite(MUSHROOM,173,72,4)
        orb(116,91,'#ff86c8',16)
        for x,y in [(143,89),(148,76),(142,103)]:rect(x,y,8,3,'#e8a1d1')
        rect(59,26,73,5,'#ae71c7');rect(167,26,53,5,'#e18cb3')
    elif name == 'minesweeper':
        rect(38,16,166,122,'#75618e');rect(40,18,162,118,'#241d39')
        rect(42,20,158,13,'#483360');rect(48,24,52,4,acc,.6)
        for row in range(4):
            for col in range(6):
                x,y=44+col*25,38+row*24
                opened=(row,col) in [(0,0),(0,1),(1,0),(1,1),(2,0),(2,1),(2,2),(3,0),(3,1)]
                rect(x,y,23,22,'#21172f' if opened else '#48345e')
                if not opened:rect(x,y,23,2,'#9074ac');rect(x,y,2,22,'#9074ac')
                elif (row,col) in [(0,1),(1,1),(2,2)]:rect(x+10,y+6,3,11,acc)
                elif (row,col)==(3,1):line(f'{x+7},{y+7} {x+15},{y+7} {x+15},{y+11} {x+7},{y+11} {x+7},{y+16} {x+15},{y+16}','#88e2b8',2)
        sprite(CARROT,122,61,2);sprite(CARROT,173,108,2)
        sprite(RABBIT,215,64,3);rect(219,111,28,3,acc,.3)
    elif name == 'rhythm':
        line('24,89 83,89 92,79 106,105 121,47 140,114 152,89 256,89',acc,3)
        for n in range(7):orb(54+n*25,124,'#f397c4' if n==6 else '#5a456f',12)
        sprite(RABBIT,173,27,3)
    rect(10,149,5,3,acc);rect(18,149,3,3,acc,.5)
    items.append('</svg>')
    return ''.join(items)

for number, name in enumerate(NAMES,1):
    (OUT/f'{name}.svg').write_text(make(name,number),encoding='utf-8')
