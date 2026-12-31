# Đổi Inter OTF (CFF) sang TrueType để PDF nhúng phông thật, không thành Type 3.
import sys, os
from fontTools.ttLib import TTFont, newTable
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
src='/usr/share/fonts/opentype/inter'; here=os.path.dirname(os.path.abspath(__file__))
for n in ['Regular','Italic','Medium','MediumItalic','SemiBold','SemiBoldItalic','Bold','BoldItalic','ExtraBold','ExtraBoldItalic']:
    f=TTFont(f'{src}/Inter-{n}.otf'); gs=f.getGlyphSet(); g={}
    for k in f.getGlyphOrder():
        p=TTGlyphPen(gs); gs[k].draw(Cu2QuPen(p,1.0*f['head'].unitsPerEm/2000,reverse_direction=True)); g[k]=p.glyph()
    order=f.getGlyphOrder()
    f['loca']=newTable('loca'); gl=f['glyf']=newTable('glyf'); gl.glyphOrder=order; gl.glyphs=g
    if 'VORG' in f: del f['VORG']
    del f['CFF ']; gl.compile(f)
    m=f['maxp']; m.tableVersion=0x00010000
    for a in 'maxZones=1 maxTwilightPoints=0 maxStorage=0 maxFunctionDefs=0 maxInstructionDefs=0 maxStackElements=0 maxSizeOfInstructions=0'.split():
        k,v=a.split('='); setattr(m,k,int(v))
    m.maxComponentElements=0; m.maxComponentDepth=0
    f['post'].formatType=2.0; f['post'].extraNames=[]; f['post'].mapping={}; f['post'].glyphOrder=order
    f['hmtx'].metrics={k:(w,getattr(g[k],'xMin',0) if g[k].numberOfContours else 0) for k,(w,_) in f['hmtx'].metrics.items()}
    f.sfntVersion='\x00\x01\x00\x00'
    f.save(f'{here}/Inter-{n}.ttf'); print(n)
