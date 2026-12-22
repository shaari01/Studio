from PIL import Image
import numpy as np
# the artist's four sheets of Sadu tiles (art/icons-v3/sadu-a..d.png) cut into public-studio/units/sadu-*-NN.png:
# the long separating lines cleared, each tile cropped to its drawing, black ink with the sheet's own alpha, 240 px
files={'a':'sadu-a','b':'sadu-b','c':'sadu-c','d':'sadu-d'}
out='public-studio/units/'
def runs(v, minlen):
    r=[];s=None
    for i,x in enumerate(list(v)+[False]):
        if x and s is None: s=i
        if not x and s is not None:
            if i-s>=minlen: r.append((s,i))
            s=None
    return r
for k,f in files.items():
    im=Image.open(f'art/icons-v3/{f}.png').convert('RGBA')
    al=np.array(im.split()[3]).astype(np.uint8)
    H,W=al.shape
    ink=al>60
    # the long separating lines: rows where one run of ink is longer than 60% of the width; cleared with a margin
    sep=np.zeros(H,bool)
    for y in range(H):
        for a,b in runs(ink[y],int(W*0.6)): sep[y]=True
    for y in np.where(sep)[0]:
        al[max(0,y-3):y+4,:]=0
    ink=al>60
    rb=runs(ink.any(axis=1),int(H*0.12)); cb=runs(ink.any(axis=0),int(W*0.12))
    mid=lambda r,N:[0]+[(r[i][1]+r[i+1][0])//2 for i in range(len(r)-1)]+[N]
    ys=mid(rb,H); xs=mid(cb,W)
    A=Image.fromarray(al)
    n=0
    for i in range(len(rb)):
        for j in range(len(cb)):
            n+=1
            box=(xs[j],ys[i],xs[j+1],ys[i+1])
            a=A.crop(box); bb=a.point(lambda v:255 if v>20 else 0).getbbox()
            a=a.crop(bb)
            t=Image.merge('LA',(Image.new('L',a.size,0),a))
            s=240/max(t.size); t=t.resize((round(t.width*s),round(t.height*s)),Image.LANCZOS)
            t.save(out+f'sadu-{k}-{n:02d}.png',optimize=True)
    print(k,len(rb),len(cb),n)
