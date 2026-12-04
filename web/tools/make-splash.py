# Rebuilds the 2012 TapA Studios splash for today's wide screens.
#   python3 tools/make-splash.py <the 2012 Default@2x.png> ../ios/JungleBox/Assets.xcassets/Splash.imageset/tapa-splash.jpg static/tapa-logo.jpg
# The 2012 picture is on the legacy-2014 branch, at Zoo/Zoo/Resources/Default@2x.png.
# The hand drawing is lifted off its lime paper as a multiply layer, then laid
# on a fresh, wider sheet with the same paper colour, grid and vignette.
# The first picture is the whole sheet, which the iPhone app shows while it starts.
# The second is the drawing alone. The game in a browser and the website lay it
# over lime paper drawn in CSS (see #boot in static/style.css).
import sys, os
import numpy as np
from PIL import Image, ImageFilter
src_path, out_path = sys.argv[1], sys.argv[2]
# Optional third file: just the drawing on white, to lay over any lime background with "multiply".
logo_path = sys.argv[3] if len(sys.argv) > 3 else None
src=Image.open(src_path).convert('RGB').rotate(90, expand=True)
I=np.asarray(src).astype(np.float64)
R,G,B=I[...,0],I[...,1],I[...,2]
ratio=R/np.maximum(G,1)
bgm=((ratio>0.74)&(ratio<0.92)&(G>55)&(B<60))
bg=np.asarray(Image.fromarray((bgm*255).astype(np.uint8)).filter(ImageFilter.MinFilter(7))).astype(np.float64)/255
def blur(a, sigma):
    p=int(sigma*3)
    ap=np.pad(a,((p,p),(p,p)),mode='reflect')
    h,w=ap.shape
    fy=np.fft.fftfreq(h)[:,None]; fx=np.fft.rfftfreq(w)[None,:]
    T=np.exp(-2*(np.pi**2)*(sigma**2)*(fx**2+fy**2))
    return np.fft.irfft2(np.fft.rfft2(ap)*T, s=ap.shape)[p:-p,p:-p]
den=np.maximum(blur(bg,60),1e-9)
layer=np.ones_like(I)
for c in range(2):
    Bc=blur(I[...,c]*bg,60)/den
    layer[...,c]=np.clip(I[...,c]/np.maximum(Bc,1),0,1)
layer[...,2]=np.minimum(layer[...,0],layer[...,1])
# Anything within a few percent of the paper is paper: drops the old grid and noise.
lo,hi=0.86,0.95
k=np.clip((layer.min(axis=2)-lo)/(hi-lo),0,1); k=k*k*(3-2*k)
layer=layer*(1-k[...,None])+k[...,None]
# Nothing is drawn near the edges of the old picture. Fade the layer out there
# so the old frame does not show as a line on the new sheet.
H,W=G.shape
yy,xx=np.mgrid[0:H,0:W]
edge=np.minimum(np.minimum(xx,W-1-xx),np.minimum(yy,H-1-yy)).astype(np.float64)
w=np.clip((edge-36)/40,0,1); w=w*w*(3-2*w)
layer=1+(layer-1)*w[...,None]
Bgreen=blur(G*bg,40)/np.maximum(blur(bg,40),1e-9)
V=np.clip(Bgreen/np.percentile(Bgreen,99.5),0.05,1.0)

S=2
W0,H0=1408,640; pad=(W0-W)//2
L=np.ones((H0,W0,3)); L[:,pad:pad+W,:]=layer
Limg=Image.fromarray((L*255).astype(np.uint8)).resize((W0*S,H0*S),Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2.4,percent=150,threshold=1))
L2=np.asarray(Limg).astype(np.float64)/255
if logo_path:
    x0,y0,x1,y1=(pad+96)*S,74*S,(pad+836)*S,556*S
    logo=Limg.crop((x0,y0,x1,y1)).resize(((x1-x0)*3//4,(y1-y0)*3//4),Image.LANCZOS)
    logo.save(logo_path,quality=86,optimize=True,progressive=True)
    print("logo", logo.size, os.path.getsize(logo_path))
paper=np.array([206.0,250.0,3.0])
Hh,Ww=H0*S,W0*S
grid=np.ones((Hh,Ww))
pitch=13*S
ox=(Ww//2)%pitch; oy=(Hh//2)%pitch
for d in (0,1):
    grid[:,ox+d::pitch]*=0.955
    grid[oy+d::pitch,:]*=0.955
Vimg=Image.fromarray((V*255).astype(np.uint8)).resize((Ww,Hh),Image.BICUBIC).filter(ImageFilter.GaussianBlur(6))
Vw=np.asarray(Vimg).astype(np.float64)/255
out=np.clip(paper[None,None,:]*grid[...,None]*L2*Vw[...,None],0,255).astype(np.uint8)
big=Image.fromarray(out).resize((2112,960),Image.LANCZOS)
big.save(out_path,quality=82,optimize=True,progressive=True)
print(big.size, os.path.getsize(out_path))
