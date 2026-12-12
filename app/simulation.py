"""Deterministic reduced-physics mission executor, shared by HTTP and batch runs."""
import copy
import math
import random
import time
from .geometry import collision, length, lerp
from .planning import plan_path
from .physics import P, Vehicle, norm, elastic_cable, desired_payout
from .scene import make_scene


DEFAULTS = dict(scene='windfarm', depth=36., cable_length=90., speed=1.2,
                seed=2026, policy='tether_guard', order='priority',
                reinspection=True, weak_link=True, stations=1)


def validate_config(raw):
    if not isinstance(raw, dict):
        raise ValueError('配置必须为 JSON 对象')
    unknown = set(raw) - set(DEFAULTS)
    if unknown:
        raise ValueError('未知配置字段：' + ', '.join(sorted(unknown)))
    cfg = {**DEFAULTS, **raw}
    for key, low, high in [('depth', 24, 50), ('cable_length', 20, 160), ('speed', .4, 2.5)]:
        v = cfg[key]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not low <= v <= high:
            raise ValueError(f'{key} 必须在 {low}–{high} 范围内')
    if type(cfg['seed']) is not int or not 0 <= cfg['seed'] <= 2**31 - 1:
        raise ValueError('seed 必须是 0–2147483647 的整数')
    if cfg['scene'] not in ('single', 'windfarm') or cfg['policy'] not in ('tether_guard', 'geometry') or cfg['order'] not in ('priority', 'nearest'):
        raise ValueError('未知场景或策略')
    if type(cfg['stations']) is not int or cfg['stations'] not in (1, 2):
        raise ValueError('stations 必须为 1 或 2')
    for key in ('reinspection', 'weak_link'):
        if type(cfg[key]) is not bool:
            raise ValueError(f'{key} 必须为布尔值')
    return cfg


def simulate(raw=None):
    cfg = validate_config(raw or {})
    scene = make_scene(cfg['scene'], cfg['depth'])
    tasks = copy.deepcopy(scene['tasks'])
    for task in tasks:
        task.update(state='pending', visits=0, confirmed_at=None)
    rng = random.Random(cfg['seed'])
    # Exogenous schedule sampled before any planning, independent of policy.
    request_at = round(65 + rng.uniform(-8, 8), 2)
    outage = [85., 115.] if cfg['weak_link'] else None
    now, stage, pos = 0., '驻位准备', tuple(scene['anchor'])
    anchor, vessel = tuple(scene['anchor']), list(scene['vessel'])
    tether = [anchor, pos]
    vehicle = Vehicle(pos)
    docked = True
    max_tension = max_speed = max_acceleration = 0.
    frames, events, plans = [], [], []
    traveled, max_cable, rejected, replans = 0., 0., 0, 0
    task_id, requests, review_queue = None, [], []
    request_sent = False
    route_history = [pos]
    stopped, recovered, station_index = False, False, 0
    planning_ms, station_moves = 0., 0

    def link():
        return not (outage and outage[0] <= now < outage[1])

    def event(kind, message, **data):
        events.append(dict(time_s=round(now, 3), kind=kind, message=message, **data))

    def state():
        return dict(time_s=round(now, 3), stage=stage, rov=list(pos), vessel=list(vessel),
                    **vehicle.record(), docked=docked, cable_model='elastic-catenary-v1',
                    support_force_n=[(P.mass+P.added_mass)*vehicle.acceleration[k]-vehicle.drag[k]-((P.water_density*P.volume-P.mass)*P.gravity if k==2 else 0.) for k in range(3)] if docked else [0.,0.,0.],
                    anchor=list(anchor), tether=[list(p) for p in tether],
                    cable_used=round(length(tether), 3), task_id=task_id,
                    link_available=link(), station=station_index + 1,
                    tasks=[dict(id=t['id'], state=t['state'], visits=t['visits']) for t in tasks],
                    traveled_m=round(traveled, 3), rejected=rejected)

    def tick(seconds, force=False):
        nonlocal now, request_sent
        previous_link = link()
        now += seconds
        if link() != previous_link:
            event('communication', '船岸链路恢复' if link() else '船岸弱覆盖：诊断反馈暂存')
        # Mark each completed inspection confirmed only after its review arrives.
        if link():
            for review in list(review_queue):
                if now >= review['ready']:
                    t = next(t for t in tasks if t['id'] == review['id'])
                    if t['state'] == 'review':
                        t['state'], t['confirmed_at'] = 'complete', round(now, 3)
                    review_queue.remove(review)
                    event('diagnosis', f"{t['id']} 诊断结果已返回")
        if cfg['reinspection'] and not request_sent and now >= request_at and link():
            first = tasks[0]
            if first['visits'] >= 1 and first['state'] == 'complete' and stage not in ('回收', '母船转场', '已回收'):
                request_sent = True
                first['state'] = 'reinspect'
                requests.append(dict(task=first['id'], requested_at=round(now, 3), completed_at=None))
                event('reinspection', '岸基专家要求复检 T1，插入后续任务队列', task='T1')
        if force or not frames or now - frames[-1]['time_s'] >= .99:
            frames.append(state())
        if now > 2400:
            raise ValueError('仿真超出 2400 秒预算')

    def route(goal):
        nonlocal planning_ms
        start = time.perf_counter()
        path = plan_path(scene, pos, goal)
        planning_ms += (time.perf_counter() - start) * 1000
        plans.append(dict(time_s=round(now, 3), task=task_id, points=[list(p) for p in path]))
        return path

    def cable_contact(points):
        # Broad phase once per whole curve; detailed capsule checks remain shared
        # with the ROV geometry. Cable is sampled at <=0.5 m material intervals.
        lo=[min(p[k] for p in points)-.02 for k in range(3)]
        hi=[max(p[k] for p in points)+.02 for k in range(3)]
        candidates=[o for o in scene['obstacles'] if all(
            max(o['a'][k],o['b'][k])+o['radius']>=lo[k] and
            min(o['a'][k],o['b'][k])-o['radius']<=hi[k] for k in range(3))]
        local={**scene,'obstacles':candidates}
        for a,b in zip(points,points[1:]):
            hit=collision(local,a,b,.02)
            if hit: return f'悬链线接触 {hit}：当前自由悬垂模型不支持接触／绕缠'
        return None

    def trial(path):
        for a,b in zip(path,path[1:]):
            steps=max(1,math.ceil(math.dist(a,b)/.6))
            for i in range(1,steps+1):
                endpoint=lerp(a,b,i/steps)
                payout=desired_payout(anchor,endpoint)
                if payout>cfg['cable_length']: return '所需放缆长度超过可用缆长'
                cable=elastic_cable(anchor,endpoint,payout)
                problem=cable_contact(cable['points'])
                if problem: return problem
        return None

    def advance(target, record=True):
        nonlocal pos,tether,traveled,max_cable,rejected,max_tension,max_speed,max_acceleration,docked
        docked=False
        previous=vehicle.__dict__.copy()
        old=pos
        try:
            cable=vehicle.step(anchor,target,cfg['speed'],cfg['cable_length'])
        except ValueError as error:
            vehicle.__dict__.update(previous)
            rejected+=1
            event('constraint',str(error))
            tick(0,True)
            return False
        hit=collision(scene,old,vehicle.position)
        reason=(f'机体碰撞：{hit}' if hit else None)
        if cable['max_tension']>P.tension_limit: reason='系缆张力超过允许值，终止当前步'
        if reason is None: reason=cable_contact(cable['points'])
        if reason:
            # A failed proposed step is not a physical collision response. Keep
            # last accepted state/velocity and halt/replan, never claim contact
            # or silently reset velocity to zero.
            vehicle.__dict__.update(previous)
            rejected+=1
            event('constraint',reason)
            tick(0,True)
            return False
        pos=tuple(vehicle.position);tether=cable['points']
        traveled+=math.dist(old,pos)
        max_cable=max(max_cable,vehicle.payout)
        max_tension=max(max_tension,cable['max_tension'])
        max_speed=max(max_speed,norm(vehicle.velocity))
        max_acceleration=max(max_acceleration,norm(vehicle.acceleration))
        tick(P.dt,record)
        return True

    def hold(seconds):
        if docked:
            tick(seconds,True)
            return True
        target=pos
        for i in range(round(seconds/P.dt)):
            if not advance(target,i%4==3): return False
        tick(0,True)
        return True

    def move(path, track=True):
        # Settle at each geometric corner. Translation is always integrated from
        # bounded thrust and force balance, not interpolated between waypoints.
        for target in path[1:]:
            budget=max(600,int((math.dist(pos,target)/cfg['speed']*4+30)/P.dt))
            for i in range(budget):
                if math.dist(pos,target)<.015 and norm(vehicle.velocity)<.015: break
                if not advance(target,i%4==3): return False
            else:
                event('constraint','受力／控制约束下未能收敛到航点')
                return False
            tick(0,True)
            if track: route_history.append(pos)
        return True

    def recover():
        nonlocal stage, task_id, recovered, route_history, pos, tether, docked
        stage, task_id = '回收', None
        event('stage', '沿已执行路径回收 ROV')
        tick(0, True)
        # Reverse valid swept ROV segments; do not infer a direct ascent is safe.
        path = [pos, *reversed(route_history)]
        if not move(path, track=False):
            event('failure', '回收受约束，保留现场状态供分析')
            return False
        if math.dist(pos,anchor)>.03 or norm(vehicle.velocity)>.02:
            event('failure','未进入低速捕获范围，不计为已回收')
            return False
        # Ideal inelastic docking capture inside a 3 cm envelope. Its impulse
        # and dissipated kinetic energy are explicit, not free-water braking.
        event('capture','水下回收座捕获 ROV（理想约束，非上甲板）',
              impulse_ns=[-(P.mass+P.added_mass)*v for v in vehicle.velocity],
              dissipated_energy_j=.5*(P.mass+P.added_mass)*norm(vehicle.velocity)**2)
        vehicle.position=list(anchor);vehicle.velocity=[0.,0.,0.]
        vehicle.yaw_rate=0.;vehicle.yaw_torque=0.;vehicle.applied_cable_force=[0.,0.,0.]
        vehicle.acceleration=[0.,0.,0.];vehicle.thrust=[0.,0.,0.];vehicle.drag=[0.,0.,0.]
        vehicle.payout=0.;vehicle.cable=elastic_cable(anchor,anchor,0.)
        pos=anchor;tether=vehicle.cable['points'];docked=True
        tick(P.dt,True)
        recovered = True
        route_history = [pos]
        stage = '已回收'
        event('stage', 'ROV 已返回母船出缆点；完成模型内回收')
        tick(0, True)
        return True

    event('start', '开始合成静水实验；ROV 受力积分与准静态弹性系缆')
    frames.append(state())
    tick(3, True)
    stage = '布放'
    event('stage', 'ROV 下潜至初始作业深度')
    if not move(route((anchor[0], anchor[1], -8))):
        stopped = True
    batch_ids = [[t['id'] for t in tasks]] if cfg['stations'] == 1 else [[t['id'] for t in tasks[:3]], [t['id'] for t in tasks[3:]]]
    for group_index, ids in enumerate(batch_ids):
        if stopped:
            break
        if group_index:
            if not recover():
                stopped = True
                break
            stage, station_moves = '母船转场', station_moves + 1
            target = scene['stations'][1]['position']
            initial = list(vessel)
            # Prescribed, smooth support motion while captured. The ROV is
            # constrained to the recovery cradle, not swimming at zero velocity.
            distance=math.dist(initial,target)
            duration=max(1.,1.875*distance/2.,math.sqrt(5.774*distance/.25))
            steps=math.ceil(duration/.2);dt=duration/steps
            event('stage', 'ROV 已捕获于水下回收座，母船按规定平滑轨迹转场至 S2')
            for i in range(1, steps + 1):
                u=i/steps;q=10*u**3-15*u**4+6*u**5
                dq=(30*u**2-60*u**3+30*u**4)/duration
                ddq=(60*u-180*u**2+120*u**3)/duration**2
                vessel=list(lerp(initial,target,q))
                anchor=(vessel[0],vessel[1],-1.2)
                pos,tether=anchor,[anchor,anchor]
                vehicle.position=list(pos)
                vehicle.velocity=[(target[k]-initial[k])*dq for k in range(3)]
                vehicle.acceleration=[(target[k]-initial[k])*ddq for k in range(3)]
                vehicle.drag=[-(P.drag_linear+P.drag_quadratic*norm(vehicle.velocity))*v for v in vehicle.velocity]
                vehicle.cable=elastic_cable(anchor,pos,0.)
                tick(dt,True)
            station_index = 1
            route_history, recovered = [pos], False
            stage = '布放'
            if not move(route((anchor[0], anchor[1], -8))):
                stopped=True
                break
        while True:
            pending = [t for t in tasks if (t['id'] in ids and t['state'] == 'pending') or t['state'] == 'reinspect']
            if not pending:
                # Finish feedback before deciding this station is complete.
                if review_queue:
                    stage, task_id = '等待诊断', None
                    if not hold(1):
                        stopped=True
                        break
                    continue
                break
            pending.sort(key=lambda t: (0 if t['state'] == 'reinspect' else 1,
                                       -t['priority'] if cfg['order'] == 'priority' else math.dist(pos, t['position']), t['id']))
            task = pending[0]
            revisit = task['state'] == 'reinspect'
            task_id, stage = task['id'], '前往复检点' if revisit else '前往巡检点'
            task['state'] = 'active'
            event('task', f"前往 {task_id} · {task['name']}" + ('（复检）' if revisit else ''))
            try:
                path = route(task['position'])
                if cfg['policy'] == 'tether_guard':
                    reason = trial(path)
                    if reason:
                        rejected += 1
                        event('constraint', f'执行前拒绝候选路径：{reason}')
                        # Conservative alternative: retrace then plan from launch point.
                        replans += 1
                        retreat = [pos, *reversed(route_history)]
                        if not move(retreat, track=False):
                            raise ValueError('退回路径受限')
                        route_history = [pos]
                        path = route(task['position'])
                        reason = trial(path)
                        if reason:
                            raise ValueError(reason)
                if not move(path):
                    raise ValueError('执行时触发约束，任务中止')
            except ValueError as error:
                task['state'] = 'failed'
                event('failure', f"{task_id} 失败：{error}")
                stopped = True
                break
            stage = '复检作业' if revisit else '巡检作业'
            tick(0, True)
            if not hold(task['service_s']):
                task['state']='failed'
                stopped=True
                break
            task['visits'] += 1
            task['state'] = 'review'
            review_queue.append(dict(id=task_id, ready=now + 4))
            if revisit:
                requests[-1]['completed_at'] = round(now, 3)
            event('task', f'{task_id} 采集结束，等待岸基诊断')
            tick(0, True)
        if stopped:
            break
    recover_ok = recover()
    # A completed inspection may still await a late acknowledgement after abort.
    while review_queue and now < 2390:
        tick(1)
    complete = sum(t['state'] == 'complete' for t in tasks)
    status = 'completed' if complete == len(tasks) and recover_ok and not stopped else 'failed'
    stage = '任务完成' if status == 'completed' else '实验结束 · 存在未完成任务'
    event('finish', f'实验结束：{complete}/{len(tasks)} 个任务完成')
    tick(0, True)
    responses = [r['completed_at'] - r['requested_at'] for r in requests if r['completed_at'] is not None]
    return dict(schema_version=1, model_version='rov-catenary-v3', physics_parameters=P.metadata(), config=cfg, scene=scene,
                status=status, frames=frames, events=events, plans=plans, tasks=tasks,
                environment=dict(outage=outage, requested_reinspection_after=request_at),
                requests=requests, metrics=dict(duration_s=round(now, 2), distance_m=round(traveled, 2),
                    max_cable_m=round(max_cable, 2), max_tension_n=round(max_tension,3),
                    max_speed_mps=round(max_speed,4), max_acceleration_mps2=round(max_acceleration,4), rejected_moves=rejected, replans=replans,
                    completed_tasks=complete, total_tasks=len(tasks), completion_rate=complete / len(tasks),
                    recovered=recovered, station_moves=station_moves, planning_ms=round(planning_ms, 2),
                    reinspection_count=len(requests), mean_reinspection_response_s=round(sum(responses)/len(responses), 2) if responses else None),
                assumptions=['合成地形与设施，非实测海域', 'ROV 三自由度平移受力积分与偏航惯性；横滚／俯仰约束为零，参数未实物标定',
                             '系缆为准静态弹性悬链线；考虑自重浮力、等效运动水阻、伸长及限速收放，不含缆惯性、海流、接触摩擦和打结',
                             '静水与驻位船假设；接触或张力越限中止，不虚构碰撞响应',
                             '水下回收座为理想捕获约束；转场船运动为规定输入，非船体动力学',
                             '船岸链路为预设可用窗口，诊断延迟 4 秒；未模拟真实视频／声呐',
                             '点任务与服务时间，不代表完整传感器表面覆盖',
                             '基础 A* 和回退规则为演示基线，非论文创新算法'])
