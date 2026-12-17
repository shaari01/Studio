import sys, glob
from PIL import Image, ImageDraw
a,b,step,out=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
fs=[f for f in sorted(glob.glob('fframes/*.jpg')) if a<=int(f[-9:-4])<=b][::step]
per=40
for s in range(0,len(fs),per):
    im=Image.new('RGB',(10*180,4*320),'white');d=ImageDraw.Draw(im)
    for i,f in enumerate(fs[s:s+per]):
        x,y=(i%10)*180,(i//10)*320
        im.paste(Image.open(f).convert('RGB').resize((180,320)),(x,y)); d.text((x+3,y+3),f[-9:-4],fill='red')
    im.save(f'{out}{s//per}.jpg',quality=70)
print(len(fs))
