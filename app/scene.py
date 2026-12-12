"""Synthetic engineering scene; dimensions are configurable demonstration assumptions."""
import math
import random
from .terrain import create_terrain, height_at


def make_scene(kind='windfarm', depth=36):
    objects = []

    def member(id, a, b, radius, kind='structure'):
        objects.append(dict(id=id, a=a, b=b, radius=radius, kind=kind))

    member('pile-01', [0, 0, -depth], [0, 0, 9], 3, 'pile')
    if kind == 'windfarm':
        for row in range(-2,3):
            for col in range(-2,3):
                if row==0 and col==0: continue
                x=560*col+560*row*math.sin(math.radians(7))
                y=560*row*math.cos(math.radians(7))
                member(f'pile-{row+3}{col+3}',[x,y,-depth-5],[x,y,9],3,'pile')
    tasks = [
        dict(id='T1', name='桩基表面检查', position=[-5.5, -3.8, -12], service_s=6, priority=3),
        dict(id='T2', name='桩基泥面检查', position=[-5.5, -4, -depth + 4], service_s=6, priority=2),
        dict(id='T3', name='J 形管检查', position=[6, -4.5, -depth + 6], service_s=8, priority=3),
        dict(id='T4', name='海缆出入泥段', position=[17, 2, -depth + 3], service_s=7, priority=2),
    ]
    if kind == 'windfarm':
        tasks.append(dict(id='T5', name='单桩背侧检查', position=[-5.5, 4, -18], service_s=8, priority=2))
    terrain=create_terrain(depth)
    from .infrastructure import make_network
    network=make_network([o for o in objects if o['kind']=='pile'],terrain,depth)
    # Only locally exposed infrastructure belongs to the operational collision
    # domain. Far-field electrical geometry is persisted in the same scene.
    for path in network['sleeves']+network['edges']:
        sleeve='radius' not in path
        for i,(a,b) in enumerate(zip(path['points'],path['points'][1:])):
            if max(abs(a[0]),abs(b[0]))<75 and max(abs(a[1]),abs(b[1]))<65:
                member(path['id']+f'-{i}',a,b,.38 if sleeve else path['radius'],
                       'j_tube' if sleeve else 'sea_cable')
    rng=random.Random(9127)
    from .geometry import segment_distance
    for i in range(100):
        x,y=rng.uniform(-52,52),rng.uniform(-46,46)
        radius=rng.uniform(.35,1.3)
        center=[x,y,height_at(terrain,x,y)+radius*.16]
        if any(math.dist(center[:2],t['position'][:2])<5+radius for t in tasks): continue
        if math.dist(center[:2],[-12,-10])<4+radius: continue
        if any(segment_distance(center,center,o['a'],o['b'])<radius+o['radius']+1 for o in objects): continue
        member(f'rock-{i}',center,center,radius,'rock')
    for i in range(75):
        x,y=rng.uniform(-22,-3),rng.uniform(-19,0)
        radius=rng.uniform(.12,.38)
        center=[x,y,height_at(terrain,x,y)+radius*.05]
        if math.dist(center[:2],[-12,-10])<1.8: continue
        if any(math.dist(center[:2],t['position'][:2])<2+radius for t in tasks): continue
        if any(segment_distance(center,center,o['a'],o['b'])<radius+o['radius']+.1 for o in objects): continue
        member(f'rock-{100+i}',center,center,radius,'rock')
    return dict(id=kind, name='海上风电场 · 综合巡检' if kind == 'windfarm' else '单桩基 · 基础验证',
                schema_version=4, infrastructure=network, coast=dict(synthetic=True, expert_center=[3150,800,4]),
                vessel_dimensions=dict(length_m=45,beam_m=14,design="generic workboat"), terrain=terrain, depth=depth, bounds=[128, 112],
                coordinate_system='ENU metres; mean sea surface z=0',
                synthetic=True, obstacles=objects, tasks=tasks,
                stations=[dict(id='S1', position=[-16, -22, 0]), dict(id='S2', position=[-16, 15, 0])],
                vessel=[-16, -22, 0], anchor=[-16, -22, -1.2])
