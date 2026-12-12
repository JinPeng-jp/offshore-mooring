"""Synthetic radial collection grid, metres ENU, not an as-built cable design."""
import math
from .terrain import height_at


def coast_height(x, y, depth):
    shore = 3000 + 45*math.sin(y/280) + 20*math.sin(y/95)
    d = x-shore
    if d < -220:
        return -depth-1.5
    if d < -35:
        return (-depth-1.5) + (d+220)/185*(depth-1.5)
    if d < 0:
        return -3+(d+35)/35*3.4
    if d < 45:
        return .4+d/45*3.6
    return 4+max(0, d-400)*.035*(1+.3*math.sin(y/320))


def ground(terrain, x, y, depth):
    cx, cy = max(-64, min(64, x)), max(-56, min(56, y))
    a = min(1, max(abs(x-cx), abs(y-cy))/32)
    blend = a*a*(3-2*a)
    return max(height_at(terrain, cx, cy)*(1-blend)+(-depth-1.5)*blend,
               coast_height(x, y, depth))


def make_network(piles, terrain, depth):
    edges, sleeves = [], []
    nodes = [dict(id=p['id'], position=p['b']) for p in piles]
    nodes += [dict(id='offshore-substation', position=[1650, 0, 18]),
              dict(id='landfall', position=[3080, 800, 4]),
              dict(id='onshore-substation', position=[3200, 1050, 5])]

    def port(pile, incoming=False):
        x, y = pile['a'][:2]
        y += 2 if incoming else 0
        tube = [[x+(1.8 if incoming else 2.8), y, 8], [x+3.8, y, 7.3], [x+3.8, y, -depth+7],
                [x+5, y, -depth+3], [x+9, y, -depth+1.5]]
        sleeves.append(dict(id=pile['id']+('-in' if incoming else '-out'), points=tube))
        # The protection sleeve reaches the seabed, then the cable gradually
        # enters a trench. Its buried tail joins the full inter-array route.
        return tube + [[x+17, y+5, ground(terrain,x+17,y+5,depth)+.18],
                       [x+25, y+10, ground(terrain,x+25,y+10,depth)-1.2],
                       [x+30, y+12, ground(terrain,x+30,y+12,depth)-1.2]]

    def buried_route(waypoints):
        points = []
        for a,b in zip(waypoints,waypoints[1:]):
            count = max(1, math.ceil(math.dist(a,b)/2))
            for i in range(count):
                x,y = (a[j]+(b[j]-a[j])*i/count for j in (0,1))
                points.append([x,y,ground(terrain,x,y,depth)-1.2])
        x,y=waypoints[-1]
        points.append([x,y,ground(terrain,x,y,depth)-1.2])
        # Preserve the dense local terrain profile; straight flat far-field
        # sections need only their endpoints (also keeps replay files compact).
        out=[]
        for p in points:
            while len(out)>1:
                a,b=out[-2:];u=[b[j]-a[j] for j in range(3)];v=[p[j]-b[j] for j in range(3)]
                cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
                if max(map(abs,cross))>1e-7: break
                out.pop()
            out.append(p)
        return out

    rows={}
    for pile in piles:
        rows.setdefault(round(pile['a'][1]),[]).append(pile)
    for row_number, row in enumerate(sorted(rows.values(),key=lambda r:r[0]['a'][1])):
        row.sort(key=lambda p:p['a'][0])
        for i,pile in enumerate(row):
            start=port(pile)
            if i+1<len(row):
                dest=row[i+1];finish=port(dest,True)
                route=buried_route([start[-1][:2],[start[-1][0]+15,finish[-1][1]],finish[-1][:2]])
                points=start+route[1:-1]+list(reversed(finish))
                target=dest['id']
            else:
                port_y=(row_number-2)*2
                route=buried_route([start[-1][:2],[1450+row_number*12,start[-1][1]],[1590,port_y],[1650,port_y]])
                points=start+route[1:]+[[1650,port_y,18]]
                sleeves.append(dict(id=f'station-riser-{row_number}',points=[route[-1],[1650,port_y,18]]))
                target='offshore-substation'
            edges.append(dict(id='array-'+pile['id'],source=pile['id'],target=target,
                              kind='array',radius=.12,points=points))
    for source,target,waypoints in [
        ('offshore-substation','landfall',[[1658,0],[2250,0],[2770,800],[3080,800]]),
        ('landfall','onshore-substation',[[3080,800],[3200,800],[3200,1050]])]:
        points=buried_route(waypoints)
        if source=='offshore-substation':
            sleeves.append(dict(id='export-riser',points=[[1658,0,18],points[0]]))
            points.insert(0,[1658,0,18])
        edges.append(dict(id='export-'+target,source=source,target=target,kind='export',radius=.18,points=points))
    return dict(nodes=nodes,edges=edges,sleeves=sleeves,burial_m=1.2,
                topology='radial strings → offshore substation → landfall → onshore substation',
                synthetic=True)
