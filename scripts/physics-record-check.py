"""Audit saved production physics frames independently of controller logic."""
import json,math
from pathlib import Path
runs=(json.loads(p.read_text()) for p in sorted(Path('artifacts/runs').glob('*.json'),reverse=True))
r=next(r for r in runs if r.get('model_version')=='rov-catenary-v3' and r['status']=='completed')
p=r['physics_parameters'];mass=p['mass']+p['added_mass'];buoyancy=(p['water_density']*p['volume']-p['mass'])*p['gravity']
force_error=accel=winch=0.
for f in r['frames']:
 if not f['docked']:
  for k in range(3):
   total=f['thrust_n'][k]+f['drag_n'][k]+f['applied_cable_force_n'][k]+(buoyancy if k==2 else 0)
   force_error=max(force_error,abs(total-mass*f['acceleration'][k]))
  assert math.dist(f['thrust_n'],[0,0,0])<=p['thrust_limit']+1e-8
 assert f['paid_out_length']<=r['config']['cable_length']+1e-8
 assert f['max_tension_n']<=p['tension_limit']+1e-8
for a,b in zip(r['frames'],r['frames'][1:]):
 dt=b['time_s']-a['time_s']
 if dt>1e-8 and not a['docked'] and not b['docked']:
  accel=max(accel,math.dist(a['velocity'],b['velocity'])/dt)
  winch=max(winch,abs(b['paid_out_length']-a['paid_out_length'])/dt)
assert force_error<1e-8
assert accel<=p['command_acceleration']+1e-7
assert winch<=p['winch_speed']+1e-7
report=dict(run_id=r['id'],frames=len(r['frames']),max_force_balance_error_n=force_error,
            max_recorded_velocity_change_rate_mps2=accel,max_payout_rate_mps=winch,metrics=r['metrics'])
Path('artifacts/physics-record-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False,indent=2))
