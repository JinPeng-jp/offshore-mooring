"""Reduced ENU physics: isotropic ROV translation and free elastic catenary.

SI units throughout. Synthetic parameters, calm water, fixed vessel, quasi-static
cable (no cable inertia/contact). Unsupported contacts stop the experiment.
"""
import math
from dataclasses import dataclass, asdict


def norm(v):
    return math.sqrt(sum(x*x for x in v))


def bounded(v, maximum):
    factor = min(1., maximum / max(norm(v), 1e-15))
    return [x * factor for x in v]


@dataclass(frozen=True)
class Parameters:
    dt: float = .05
    mass: float = 80.
    added_mass: float = 30.
    water_density: float = 1025.
    volume: float = 80.3 / 1025.
    gravity: float = 9.81
    drag_linear: float = 12.
    drag_quadratic: float = 35.
    thrust_limit: float = 250.
    command_acceleration: float = .30
    velocity_response_s: float = .5
    arrival_gain: float = .35
    braking_acceleration: float = .20
    braking_response_s: float = 1.0
    cable_diameter: float = .012
    cable_mass_per_m: float = .16
    cable_ea: float = 20000.
    cable_normal_drag: float = 1.2
    cable_tangent_drag: float = .02
    tension_limit: float = 600.
    winch_speed: float = 3.
    yaw_inertia: float = 12.
    yaw_damping: float = 8.
    yaw_torque_limit: float = 8.

    @property
    def wet_weight(self):
        return (self.cable_mass_per_m - self.water_density * math.pi * self.cable_diameter**2 / 4) * self.gravity

    def metadata(self):
        return {**asdict(self), 'cable_wet_weight_n_per_m': self.wet_weight,
                'scope': 'calm water, translation + yaw; free quasi-static elastic cable with uniform equivalent motion drag; synthetic parameters'}


P = Parameters()


def _coordinates(h, v, s, w, ea):
    """Integral of dr/ds = T/|T| + T/EA; dTz/ds = w."""
    end = v + w*s
    ta, tb = math.hypot(h, v), math.hypot(h, end)
    x = h / w * (math.asinh(end/h) - math.asinh(v/h)) + h*s/ea
    z = (end-v)*(end+v) / (w*(ta+tb)) + (v*s + .5*w*s*s)/ea
    return x, z


def elastic_cable(anchor, endpoint, rest_length, parameters=P, guess=None, spacing=.5, load=None):
    """Elastic catenary with free ends; tension acts on the ROV at endpoint.

    Material length is conserved by this solver, changed only by the winch.
    Return residual and endpoint forces for independent balance checks.
    """
    p = parameters
    delta = [endpoint[k]-anchor[k] for k in range(3)]
    distance = norm(delta)
    if rest_length <= 1e-8:
        if distance > 1e-7:
            raise ValueError('零放缆长度无法连接分离的端点')
        return dict(points=[list(anchor), list(endpoint)], force=[0.,0.,0.], anchor_force=[0.,0.,0.],
                    tension=0., max_tension=0., residual=0., stretched_length=0., strain=0., solution=None,load_per_m=[0.,0.,0.])
    load=list(load) if load is not None else [0.,0.,-p.wet_weight]
    length,w,ea=rest_length,norm(load),p.cable_ea
    if w <= 1e-10 or ea <= 0:
        raise ValueError('当前悬链线模型要求正的水中线重和轴向刚度')
    # Rotate the catenary plane to a uniform resultant weight + drag load.
    up=[-q/w for q in load]
    rise=sum(delta[k]*up[k] for k in range(3))
    cross=[delta[k]-rise*up[k] for k in range(3)]
    horizontal=norm(cross)
    if horizontal < 1e-7:
        # Exact vertical limit; unlike adding a fake lateral offset it has no
        # arbitrary side force. Folded vertical lines are not used by winch policy.
        lo, hi = -ea*(abs(rise)/length+2)-w*length, ea*(abs(rise)/length+2)
        for _ in range(65):
            v = (lo+hi)/2
            z = (abs(v+w*length)-abs(v))/w + (v*length+.5*w*length*length)/ea
            if z < rise: lo = v
            else: hi = v
        h, v = 0., (lo+hi)/2
        def point(s):
            z = (abs(v+w*s)-abs(v))/w+(v*s+.5*w*s*s)/ea
            return [anchor[k]+up[k]*z for k in range(3)]
        residual = math.dist(point(length),endpoint)
        unit = [0., 0., 0.]
    else:
        unit = [q/horizontal for q in cross]
        tension = max(w*length, ea*max(0., distance/length-1), .1)
        h, v = guess if guess and guess[0]>0 else (max(.01,tension*horizontal/max(distance,1e-9)), tension*rise/max(distance,1e-9)-w*length/2)
        for _ in range(60):
            x, z = _coordinates(h,v,length,w,ea)
            rx, rz = x-horizontal, z-rise
            residual = math.hypot(rx,rz)
            if residual < 1e-8: break
            v1=v+w*length; t0=math.hypot(h,v); t1=math.hypot(h,v1)
            j00=(math.asinh(v1/h)-math.asinh(v/h)-v1/t1+v/t0)/w+length/ea
            j01=(h/t1-h/t0)/w
            j11=(v1/t1-v/t0)/w+length/ea
            det=j00*j11-j01*j01
            dh=(j11*rx-j01*rz)/det; dv=(j00*rz-j01*rx)/det
            step=1.
            while step>1e-9:
                nh,nv=h-step*dh,v-step*dv
                if nh>1e-12:
                    nx,nz=_coordinates(nh,nv,length,w,ea)
                    if math.hypot(nx-horizontal,nz-rise)<residual:
                        h,v=nh,nv
                        break
                step*=.5
            else: break
        residual=math.hypot(*[a-b for a,b in zip(_coordinates(h,v,length,w,ea),(horizontal,rise))])
        if residual > 1e-6:
            # Monotone bracketed fallback for near-vertical / short line cases.
            bound=ea*(distance/length+2)+w*length
            low_h,high_h=1e-14,bound
            for _ in range(70):
                h=(low_h+high_h)/2
                low_v,high_v=-bound,bound
                for _ in range(60):
                    v=(low_v+high_v)/2
                    if _coordinates(h,v,length,w,ea)[1]<rise: low_v=v
                    else: high_v=v
                v=(low_v+high_v)/2
                if _coordinates(h,v,length,w,ea)[0]<horizontal: low_h=h
                else: high_h=h
            residual=math.hypot(*[a-b for a,b in zip(_coordinates(h,v,length,w,ea),(horizontal,rise))])
        if residual > 1e-5:
            raise ValueError(f'弹性悬链线未收敛，端点残差 {residual:.6g} m')
        def point(s):
            x,z=_coordinates(h,v,s,w,ea)
            return [anchor[k]+unit[k]*x+up[k]*z for k in range(3)]
    count=max(2,math.ceil(length/spacing))
    points=[point(length*i/count) for i in range(count+1)]
    # Solver endpoint residual is already checked; exact API attachment avoids
    # visual hairline gaps without changing any internal cable coordinates.
    points[0],points[-1]=list(anchor),list(endpoint)
    end_v=v+w*length
    force=[-h*unit[k]-end_v*up[k] for k in range(3)]
    anchor_force=[h*unit[k]+v*up[k] for k in range(3)]
    maximum=max(math.hypot(h,v),math.hypot(h,end_v))
    # Integral |dr/ds| = 1 + |T|/EA, evaluated analytically.
    def primitive(q):
        return .5*(q*math.hypot(h,q)+(h*h*math.asinh(q/h) if h>1e-12 else 0.))
    stretched=length+(primitive(end_v)-primitive(v))/(w*ea)
    return dict(points=points,force=force,anchor_force=anchor_force,tension=norm(force),
                max_tension=maximum,residual=residual,stretched_length=stretched,
                strain=maximum/ea,solution=(h,v),load_per_m=list(load))


def desired_payout(anchor, endpoint, parameters=P):
    delta=[b-a for a,b in zip(anchor,endpoint)]
    d=norm(delta)
    # Small slack for horizontal spans, 8 N nominal preload in vertical launch.
    # The spool has a separate rate limit; this is only its target.
    return max(0.,(d+.008*math.hypot(*delta[:2]))/(1+8/parameters.cable_ea))


def cable_load(anchor,endpoint,velocity,parameters=P):
    """Uniform equivalent Morison-type drag in still water.

    Chord direction approximates the tangent. Assume material velocity increases
    linearly from fixed vessel to ROV: mean quadratic speed is v_end^2 / 3.
    This captures mean drag, not the local velocity/drag of a dynamic cable.
    """
    chord=[b-a for a,b in zip(anchor,endpoint)];distance=norm(chord)
    tangent=[q/max(distance,1e-12) for q in chord]
    along=sum(a*b for a,b in zip(velocity,tangent))
    axial=[along*q for q in tangent]
    normal=[velocity[k]-axial[k] for k in range(3)]
    p=parameters;scale=p.water_density*p.cable_diameter/6.
    load=[-scale*(p.cable_normal_drag*norm(normal)*normal[k]+p.cable_tangent_drag*norm(axial)*axial[k]) for k in range(3)]
    load[2]-=p.wet_weight
    return load


class Vehicle:
    def __init__(self, position, parameters=P):
        self.p=parameters
        self.position=list(position)
        self.velocity=[0.,0.,0.]
        self.acceleration=[0.,0.,0.]
        self.thrust=[0.,0.,0.]
        self.drag=[0.,0.,0.]
        self.applied_cable_force=[0.,0.,0.]
        self.yaw=0.
        self.yaw_rate=0.
        self.yaw_torque=0.
        self.payout=0.
        self.cable=elastic_cable(position,position,0.,parameters)

    def step(self, anchor, target, speed, available, dt=None, thrust_override=None):
        p=self.p; dt=dt or p.dt
        delta=[b-a for a,b in zip(self.position,target)]; distance=norm(delta)
        # Reserve braking distance AND velocity-loop response travel. Near the
        # goal use an overdamped position response (gain*tau <= 1/4).
        brake=min(p.command_acceleration,p.braking_acceleration);lag=p.braking_response_s
        braking_speed=math.sqrt((brake*lag)**2+2*brake*distance)-brake*lag
        desired_speed=min(speed,p.arrival_gain*distance,braking_speed)
        desired=[x*desired_speed/max(distance,1e-12) for x in delta]
        command=bounded([(desired[k]-self.velocity[k])/p.velocity_response_s for k in range(3)],p.command_acceleration)
        self.drag=[-(p.drag_linear+p.drag_quadratic*norm(self.velocity))*v for v in self.velocity]
        self.applied_cable_force=list(self.cable['force'])
        external=[self.drag[k]+self.applied_cable_force[k] for k in range(3)]
        external[2]+=(p.water_density*p.volume-p.mass)*p.gravity
        self.thrust=bounded(thrust_override if thrust_override is not None else
                            [(p.mass+p.added_mass)*command[k]-external[k] for k in range(3)],p.thrust_limit)
        self.acceleration=[(self.thrust[k]+external[k])/(p.mass+p.added_mass) for k in range(3)]
        # Symplectic Euler: forces and velocity are explicit state, never set to
        # waypoint direction or reset on a turn/stop.
        self.velocity=[self.velocity[k]+self.acceleration[k]*dt for k in range(3)]
        self.position=[self.position[k]+self.velocity[k]*dt for k in range(3)]
        goal=desired_payout(anchor,self.position,p)
        self.payout=max(0.,min(available,self.payout+max(-p.winch_speed*dt,min(p.winch_speed*dt,goal-self.payout))))
        self.cable=elastic_cable(anchor,self.position,self.payout,p,self.cable['solution'],
                                 load=cable_load(anchor,self.position,self.velocity,p))
        if math.hypot(*delta[:2])>.05:
            heading=math.atan2(delta[1],delta[0])
            error=math.atan2(math.sin(heading-self.yaw),math.cos(heading-self.yaw))
            torque=12*error-14*self.yaw_rate
        else: torque=-14*self.yaw_rate
        self.yaw_torque=max(-p.yaw_torque_limit,min(p.yaw_torque_limit,torque))
        self.yaw_rate+=(self.yaw_torque-p.yaw_damping*self.yaw_rate)/p.yaw_inertia*dt
        self.yaw+=self.yaw_rate*dt
        return self.cable

    def record(self):
        return dict(velocity=list(self.velocity),acceleration=list(self.acceleration),
                    thrust_n=list(self.thrust),drag_n=list(self.drag),applied_cable_force_n=list(self.applied_cable_force),cable_force_n=list(self.cable['force']),
                    speed_mps=norm(self.velocity),yaw_rad=self.yaw,yaw_rate_rps=self.yaw_rate,
                    paid_out_length=self.payout,tension_n=self.cable['tension'],
                    max_tension_n=self.cable['max_tension'],cable_strain=self.cable['strain'],
                    cable_residual_m=self.cable['residual'],cable_load_n_per_m=list(self.cable['load_per_m']),cable_stretched_length=self.cable['stretched_length'])
