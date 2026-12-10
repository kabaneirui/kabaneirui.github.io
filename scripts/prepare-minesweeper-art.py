"""Original pixel icons using the surrounding arcade cover palette; no remote assets."""
from pathlib import Path
from html import escape
OUT = Path(__file__).resolve().parents[1] / 'assets/arcade/retro-art/minesweeper'
OUT.mkdir(parents=True, exist_ok=True)
PALETTE = {'1': '#f0e3f7', '2': '#4b226d', '3': '#ffa75b', '4': '#ff86c8', '5': '#8a68c4', '6': '#79c9a8', '7': '#d47746', '8': '#74e5eb', '9': '#171026'}
RABBIT = ['..11....11..', '..11....11..', '..11....11..', '..11....11..', '.1111111111.', '111111111111', '111211112111', '111111111111', '.1131441311.', '..11144111..', '...155551...', '..55555555..', '.5555555555.', '..11....11..']
CARROT = ['....66..66..', '.....6666...', '....33333...', '...333333...', '..333733....', '.333333.....', '.33733......', '..333.......', '..33........', '..3.........', '............', '............']
HOLE = ['............', '....5555....', '..55555555..', '.5588888855.', '.5889999885.', '558999999855', '559999999955', '.5999999995.', '..55999955..', '...555555...', '............', '............']
REVEAL = ['............', '......88....', '.....8888...', '....888888..', '...8888888..', '..7888888...', '.7778888....', '.777788.....', '..777.......', '.777........', '777.........', '............']
def draw(name, data):
    width, height = len(data[0]), len(data)
    items = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" shape-rendering="crispEdges"><title>{escape(name)} pixel icon</title>']
    for y, row in enumerate(data):
        for x, pixel in enumerate(row):
            if pixel != '.': items.append(f'<rect x="{x}" y="{y}" width="1" height="1" fill="{PALETTE[pixel]}"/>')
    items.append('</svg>')
    (OUT / f'{name}.svg').write_text(''.join(items) + '\n')
for name, data in [('rabbit', RABBIT), ('carrot', CARROT), ('hole', HOLE), ('reveal', REVEAL)]: draw(name, data)
won = RABBIT[:]
won[5] = '111211112111';won[6] = '112121121211';won[8] = '.1131441311.'
draw('rabbit-win', won)
lost = RABBIT[:]
lost[5] = '112121121211';lost[6] = '111211112111';lost[7] = '112121121211';lost[9] = '..11411411..'
draw('rabbit-lost', lost)
