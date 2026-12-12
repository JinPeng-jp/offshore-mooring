"""Versioned, deterministic terrain shared verbatim with the browser."""
import math


def create_terrain(depth):
    width, height = 128, 112
    values = []
    hills = [(-23,-5,6,8),(-5,-23,5,7),(-30,-28,7,9),(-37,12,5,8),
             (17,27,6,10),(44,-27,7,12),(44,38,5,10),(-48,-44,6,9)]
    # Keep infrastructure and task service locations in their original clear area.
    pads = [(0,0,10),(6,-4.5,6),(17,2,6),(34,23,13),(-33,27,8),(-12,-10,4)]
    for row in range(height+1):
        y = 56-row
        for col in range(width+1):
            x = col-64
            broad = sum(h*math.exp(-((x-a)**2+(y-b)**2)/(s*s)) for a,b,h,s in hills)
            fine = .32*math.sin(x*.7+math.sin(y*.37))*.5+.18*math.cos(y*.83-x*.19)
            mask = min(min(1., ((x-a)**2+(y-b)**2)/(r*r)) for a,b,r in pads)
            old = .55*math.sin(x/18)*math.cos(y/16)
            values.append(round(-depth+old+(broad*(1+.14*math.sin(x*.65)*math.cos(y*.55))+fine)*mask,4))
    return dict(version='rocky-grid-v1',columns=width+1,rows=height+1,
                x_min=-64,y_max=56,step=1,heights=values)


def height_at(terrain,x,y):
    """Same diagonal and triangles as Three PlaneGeometry, no bilinear mismatch."""
    nx,ny=terrain['columns'],terrain['rows'];step=terrain['step']
    u=max(0.,min(nx-1.,(x-terrain['x_min'])/step))
    v=max(0.,min(ny-1.,(terrain['y_max']-y)/step))
    c,r=min(nx-2,int(u)),min(ny-2,int(v));u-=c;v-=r
    h=terrain['heights'];a=h[r*nx+c];b=h[(r+1)*nx+c];d=h[r*nx+c+1];cc=h[(r+1)*nx+c+1]
    return a+(d-a)*u+(b-a)*v if u+v<=1 else cc+(b-cc)*(1-u)+(d-cc)*(1-v)
