"""Writes public/brand/logo.svg and mark.svg (hand-built geometric paths, no fonts).

    python3 assets/blender/brand_svg.py
"""
from pathlib import Path
BRAND = Path(__file__).resolve().parents[2] / "public" / "brand"
ICE="#DCE3EA"; COB="#1F4FD8"
# stroke-built geometric letters on a 20 x 28 cell, stroke 5, chamfered corners
L = {
 "C": (20,"M18 2.5H8.5L2.5 8.5V19.5L8.5 25.5H18"),
 "R": (20,"M2.5 28V2.5H12.5L17.5 7.5V9L12.5 14H2.5M11 14L18 28"),
 "U": (20,"M2.5 0V21.5L6.5 25.5H13.5L17.5 21.5V0"),
 "S": (20,"M18 2.5H8.5L2.5 8.5V14H17.5V19.5L11.5 25.5H2"),
 "H": (20,"M2.5 0V28M17.5 0V28M2.5 14H17.5"),
 "E": (20,"M18 2.5H2.5V25.5H18M2.5 14H14"),
 "L": (20,"M2.5 0V25.5H18"),
 "I": (5,"M2.5 0V28"),
 "F": (20,"M18 2.5H2.5V28M2.5 14H14"),
}
def word(text, x0, y0, color, sp=6):
    parts=[]; x=x0
    for ch in text:
        w,d=L[ch]
        parts.append(f'<path transform="translate({x} {y0})" d="{d}"/>')
        x+=w+sp
    return f'<g stroke="{color}">'+"".join(parts)+'</g>', x-sp
# mark: cone-crusher cross-section (cobalt mantle between two ice-grey concave liners) on a base bar
MARK = (f'<path fill="{COB}" d="M32 13L50 51H14Z"/>'
        f'<path fill="{ICE}" d="M27.2 9.6L8.4 49.2L2 46L20.8 6.4ZM36.8 9.6L55.6 49.2L62 46L43.2 6.4Z"/>'
        f'<path fill="{ICE}" d="M4 55H60V60H4Z"/>')
mark_svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Crusher Life">'
            + MARK + '</svg>\n')
g1,x1 = word("CRUSHER", 82, 18, ICE)
g2,x2 = word("LIFE", x1+14, 18, COB)
W = x2+2
logo_svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} 64" width="{W}" height="64" role="img" aria-label="Crusher Life">'
            + MARK + f'<g fill="none" stroke-width="5" stroke-linecap="butt" stroke-linejoin="miter">{g1}{g2}</g></svg>\n')
open(BRAND/'mark.svg','w').write(mark_svg)
open(BRAND/'logo.svg','w').write(logo_svg)
print('wrote', BRAND)
