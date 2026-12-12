import math
import unittest
from dataclasses import replace
from app.physics import P, Vehicle, elastic_cable, desired_payout, norm, cable_load


class CablePhysicsTests(unittest.TestCase):
    def test_symmetric_sag_and_support_balance(self):
        c=elastic_cable((0,0,0),(20,0,0),21.)
        self.assertLess(min(p[2] for p in c['points']),-2.)
        self.assertAlmostEqual(c['anchor_force'][2],c['force'][2],places=6)
        resultant=[a+b for a,b in zip(c['anchor_force'],c['force'])]
        self.assertAlmostEqual(resultant[0],0.,places=8)
        self.assertAlmostEqual(resultant[2],-P.wet_weight*21.,places=8)
        self.assertGreater(c['stretched_length'],21.)
        self.assertLess(c['residual'],1e-6)

    def test_more_payout_reduces_tension_and_increases_sag(self):
        tight=elastic_cable((0,0,0),(20,0,0),20.)
        loose=elastic_cable((0,0,0),(20,0,0),21.)
        self.assertLess(loose['tension'],tight['tension'])
        self.assertLess(min(p[2] for p in loose['points']),min(p[2] for p in tight['points']))

    def test_vertical_hooke_weight_solution(self):
        # For a straight hanging elastic cable: extension=(T_bottom+w*L/2)L/EA.
        l,bottom=10.,12.
        distance=l+(bottom+.5*P.wet_weight*l)*l/P.cable_ea
        c=elastic_cable((0,0,0),(0,0,-distance),l)
        self.assertAlmostEqual(c['tension'],bottom,places=6)
        self.assertAlmostEqual(c['max_tension'],bottom+P.wet_weight*l,places=6)
        self.assertAlmostEqual(c['stretched_length'],distance,places=7)

    def test_uniform_drag_load_balances_and_deflects_cable(self):
        anchor=(0,0,0);end=(20,0,-5);velocity=(0,1,0)
        load=cable_load(anchor,end,velocity)
        still=elastic_cable(anchor,end,22.)
        moving=elastic_cable(anchor,end,22.,load=load)
        for k in range(3):
            self.assertAlmostEqual(moving['anchor_force'][k]+moving['force'][k],load[k]*22.,places=7)
        self.assertLess(min(p[1] for p in moving['points']),-.5)
        self.assertGreater(moving['tension'],still['tension'])
        drag=[load[k]+(P.wet_weight if k==2 else 0) for k in range(3)]
        self.assertLess(sum(a*b for a,b in zip(drag,velocity)),0.)
        self.assertEqual(cable_load(anchor,end,(0,0,0)),[0.,0.,-P.wet_weight])

    def test_sampling_refinement_preserves_solution(self):
        args=((0,0,0),(30,20,-30),48.)
        coarse=elastic_cable(*args,spacing=1.)
        fine=elastic_cable(*args,spacing=.1)
        self.assertEqual(coarse['force'],fine['force'])
        self.assertLess(fine['residual'],1e-6)
        lengths=lambda c:sum(math.dist(a,b) for a,b in zip(c['points'],c['points'][1:]))
        self.assertLess(abs(lengths(fine)-fine['stretched_length']),abs(lengths(coarse)-coarse['stretched_length']))

    def test_near_vertical_and_rotated_spans(self):
        for endpoint in [(1e-6,0,-10),(.001,0,-10),(0,20,-10),(-20,0,-10),(20,0,10)]:
            c=elastic_cable((0,0,0),endpoint,desired_payout((0,0,0),endpoint))
            self.assertLess(c['residual'],1e-6)
            self.assertTrue(all(math.isfinite(x) for x in c['force']))
            self.assertEqual(c['points'][-1],list(endpoint))


class VehiclePhysicsTests(unittest.TestCase):
    def vehicle(self,p=P):
        v=Vehicle((10,0,-10),p);anchor=(0,0,0)
        v.payout=desired_payout(anchor,v.position,p)
        v.cable=elastic_cable(anchor,v.position,v.payout,p)
        return v,anchor

    def test_hover_force_balance(self):
        v,a=self.vehicle();start=list(v.position)
        for _ in range(200): v.step(a,start,1.2,90.)
        self.assertLess(math.dist(v.position,start),1e-10)
        self.assertLess(norm(v.velocity),1e-10)
        self.assertGreater(norm(v.thrust),1.)
        self.assertLess(norm(v.thrust),P.thrust_limit)

    def test_cable_force_actually_accelerates_unpowered_vehicle(self):
        v,a=self.vehicle();f=list(v.cable['force'])
        v.step(a,v.position,1.2,90.,thrust_override=[0,0,0])
        f[2]+=(P.water_density*P.volume-P.mass)*P.gravity
        for k in range(3): self.assertAlmostEqual(v.velocity[k],f[k]/(P.mass+P.added_mass)*P.dt,places=10)
        self.assertLess(v.velocity[0],0.)

    def test_thrust_saturation_and_drag_dissipation(self):
        v,a=self.vehicle();v.velocity=[10,0,0]
        old=list(v.velocity);v.step(a,(100,0,-10),2.5,90.)
        self.assertLessEqual(norm(v.thrust),P.thrust_limit+1e-9)
        self.assertLess(sum(x*y for x,y in zip(v.drag,old)),0.)
        self.assertLess(v.velocity[0],old[0])

    def test_turn_has_continuous_velocity_and_bounded_payout(self):
        v,a=self.vehicle()
        for target in [(20,0,-10),(10,-10,-10)]:
            for _ in range(180):
                previous=list(v.velocity);payout=v.payout
                v.step(a,target,1.2,90.)
                self.assertLessEqual(math.dist(previous,v.velocity),P.command_acceleration*P.dt+1e-9)
                self.assertLessEqual(abs(v.payout-payout),P.winch_speed*P.dt+1e-9)
                self.assertLessEqual(norm(v.thrust),P.thrust_limit+1e-9)

    def test_arrival_brakes_before_target_without_overshoot(self):
        for speed in (.4,1.2,2.5):
            v,a=self.vehicle();target=(30,0,-10);first_close=None;began_braking=None
            previous_speed=0.
            for _ in range(3000):
                v.step(a,target,speed,90.)
                remaining=target[0]-v.position[0]
                current=norm(v.velocity)
                self.assertGreaterEqual(remaining,-.001)
                if began_braking is None and current<previous_speed-1e-5:
                    began_braking=remaining
                if first_close is None and remaining<.05: first_close=current
                if remaining<.015 and current<.015: break
                previous_speed=current
            else: self.fail('arrival did not settle')
            self.assertIsNotNone(began_braking)
            self.assertGreater(began_braking,.5)
            self.assertLess(first_close,.03)

    def test_time_step_convergence(self):
        states=[]
        for dt in [.1,.05,.025,.0125]:
            p=replace(P,dt=dt);v,a=self.vehicle(p)
            for _ in range(round(12/dt)): v.step(a,(22,4,-15),1.2,90.)
            states.append(v.position)
        errors=[math.dist(x,states[-1]) for x in states[:-1]]
        self.assertGreater(errors[0],errors[1]);self.assertGreater(errors[1],errors[2])
        self.assertLess(errors[1],.06)


if __name__=='__main__': unittest.main()
