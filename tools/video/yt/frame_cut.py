from PIL import Image, ImageFilter; import numpy as np
from scipy import ndimage as nd
src=Image.open('/root/.claude/uploads/a042c637-cc4d-5898-aad6-12638daefb6b/d25dad10-image.png').convert('RGB')
a=np.array(src).astype(float); L=a.mean(2)
core=L<75
lab,n=nd.label(core); sizes=nd.sum(core,lab,range(1,n+1))
keep=np.zeros_like(core)
for i,s in enumerate(sizes):
    if s>300: keep|=lab==i+1
# fill small holes (highlights) within the ring but not the screen
filled=nd.binary_closing(np.pad(keep,10),iterations=9)[10:-10,10:-10]
# background estimate: blur of image with frame region replaced
bgmask=~nd.binary_dilation(filled,iterations=6)
bg=L.copy(); 
from scipy.ndimage import distance_transform_edt
idx=distance_transform_edt(~bgmask,return_distances=False,return_indices=True)
bg=L[idx[0],idx[1]]; bg=nd.uniform_filter(bg,15)
fr=32.0
alpha=np.clip((bg-L)/(bg-fr),0,1)
zone=nd.binary_dilation(filled,iterations=3)
alpha=np.where(filled&nd.binary_erosion(filled,iterations=2),1,alpha)*zone
# unpremultiply colour: c = (I - (1-a)*bg)/a
rgb=a.copy()
for c in range(3):
    bgc=a[...,c][idx[0],idx[1]]; bgc=nd.uniform_filter(bgc,15)
    rgb[...,c]=np.where(alpha>0.05,(a[...,c]-(1-alpha)*bgc)/np.maximum(alpha,0.05),fr)
rgb=np.clip(rgb,0,255)
out=np.dstack([rgb,alpha*255]).astype(np.uint8)
Image.fromarray(out,'RGBA').crop((70,70,686,1275)).save('frame_cut.png')
# preview on white and on black
im=Image.fromarray(out,'RGBA').crop((70,70,686,1275))
for col,nm in [((255,255,255),'w'),((200,60,60),'r')]:
    b=Image.new('RGBA',im.size,col+(255,)); b.alpha_composite(im); b.convert('RGB').save(f'cut_{nm}.png')
