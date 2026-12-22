from PIL import Image,ImageDraw,ImageFilter
import numpy as np,json
w,h=4096,2048
mask=Image.new('L',(w,h)); borders=Image.new('L',(w,h))
d,b=ImageDraw.Draw(mask),ImageDraw.Draw(borders)
for f in json.load(open('public/world.json',encoding='utf8'))['features']:
    g=f['geometry']; polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
    for rings in polys:
        for j,r in enumerate(rings):
            pts=[((lon+180)/360*w,(90-lat)/180*h) for lon,lat in r]
            d.polygon(pts,fill=255 if j==0 else 0); b.line(pts,fill=200,width=2)
rel=np.asarray(Image.open('public/relieve.png').convert('L').resize((w,h),Image.Resampling.BICUBIC)).astype(float)
dy,dx=np.gradient(rel)
shade=np.clip(rel*.32+dx*6-dy*5, -19,52)
land=np.asarray(mask)/255; bd=np.asarray(borders)/255
coast=np.asarray(mask.filter(ImageFilter.GaussianBlur(15)))/255
rng=np.random.default_rng(4); n=rng.normal(0,1.3,(h,w))
rgb=np.stack([np.where(land,c+shade*m+n,sea+coast*5)+bd*12 for c,m,sea in [(32,.55,9),(47,.74,17),(59,.86,26)]],axis=-1)
Image.fromarray(np.uint8(np.clip(rgb,0,255))).save('public/atlas.webp',quality=90)
