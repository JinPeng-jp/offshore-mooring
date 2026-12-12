"""Evidence for model limits, not a physical validation certificate."""
import json,math
from pathlib import Path
from app.scene import make_scene
from app.terrain import height_at
from app.simulation import simulate
reports=[]
for depth in (24,36,50):
 s=make_scene(depth=depth);gaps=[]
 for o in s['obstacles']:
  if o['kind'] in ('pile','jacket') and o['a'][2]==-depth:
   gaps.append({'id':o['id'],'endpoint_above_bed_m':round(o['a'][2]-height_at(s['terrain'],*o['a'][:2]),4)})
 cable=[]
 for o in s['obstacles']:
  if o['kind']=='sea_cable':
   for a in (o['a'],o['b']):cable.append(a[2]-o['radius']-height_at(s['terrain'],*a[:2]))
 reports.append({'depth':depth,'foundation_endpoints':gaps,'sea_cable_bottom_clearance_m':[round(min(cable),3),round(max(cable),3)]})
r=simulate();segments=[]
for a,b in zip(r['frames'],r['frames'][1:]):
 dt=b['time_s']-a['time_s'];d=[b['rov'][j]-a['rov'][j] for j in range(3)]
 if dt>1e-6:segments.append((a['time_s'],b['time_s'],[x/dt for x in d]))
turns=[]
for a,b in zip(segments,segments[1:]):
 na=math.sqrt(sum(x*x for x in a[2]));nb=math.sqrt(sum(x*x for x in b[2]));
 if na>.1 and nb>.1:
  angle=math.degrees(math.acos(max(-1,min(1,sum(x*y for x,y in zip(a[2],b[2]))/(na*nb)))))
  if angle>5:turns.append({'time':b[0],'turn_deg':round(angle,1),'before_mps':round(na,3),'after_mps':round(nb,3)})
report={'scene_cases':reports,'run_model':r['model_version'],'turns_at_nonzero_speed':turns,'maximum_required_geometric_cable_m':r['metrics']['max_cable_m'],'configured_available_cable_m':r['config']['cable_length'],'missing_states':[k for k in ['mass','velocity','acceleration','orientation','thrust','tension','paid_out_length','current'] if k not in r['frames'][0]]}
Path('artifacts/physical-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False,indent=2))
