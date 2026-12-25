"""Generate the original Ludo Together tile icon using only the standard library."""
import struct
import zlib
from pathlib import Path

root = Path(__file__).resolve().parent.parent
def png(size, target):
    colors = [(246,198,77), (246,238,224), (246,238,224), (246,198,77)]
    def chunk(kind, data):
        return struct.pack('!I',len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data)&0xffffffff)
    rows = bytearray()
    for y in range(size):
        rows.append(0)
        for x in range(size):
            u,v=x*100/size,y*100/size
            color=(23,79,69)
            for i,(left,top) in enumerate(((19,19),(54,19),(19,54),(54,54))):
                dx,dy=u-left,v-top
                if 0<=dx<27 and 0<=dy<27:
                    cx=max(5,min(22,dx));cy=max(5,min(22,dy))
                    if (dx-cx)**2+(dy-cy)**2<=25: color=colors[i]
            rows.extend(color)
    data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',size,size,8,2,0,0,0))
    data+=chunk(b'IDAT',zlib.compress(rows,9))+chunk(b'IEND',b'')
    target.write_bytes(data)
for size in (192,512):
    png(size,root/'public'/f'icon-{size}.png')
png(1024,root/'ios/LudoTogether/Assets.xcassets/AppIcon.appiconset/icon.png')
