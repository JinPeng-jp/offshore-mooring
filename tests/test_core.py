import copy
import math
import unittest

from app.geometry import collision, length, segment_distance
from app.planning import advance_tether, plan_path
from app.scene import make_scene
from app.simulation import simulate, validate_config


class GeometryTests(unittest.TestCase):
    def test_crossing_and_parallel_segments(self):
        self.assertAlmostEqual(segment_distance((-1,0,0),(1,0,0),(0,-1,0),(0,1,0)),0)
        self.assertAlmostEqual(segment_distance((0,0,0),(1,0,0),(0,2,0),(1,2,0)),2)
        self.assertAlmostEqual(segment_distance((0,0,0),(0,0,0),(1,0,0),(1,0,0)),1)

    def test_swept_segment_detects_pile_between_free_endpoints(self):
        scene=make_scene('single')
        a,b=(-8,0,-12),(8,0,-12)
        self.assertIsNone(collision(scene,a,a))
        self.assertIsNone(collision(scene,b,b))
        self.assertEqual(collision(scene,a,b),'pile-01')

    def test_open_space_below_a_suspended_member(self):
        scene=make_scene('single')
        scene['obstacles']=[dict(id='beam',a=[-5,0,-10],b=[5,0,-10],radius=.3)]
        self.assertIsNone(collision(scene,(-2,-2,-15),(2,2,-15)))
        self.assertEqual(collision(scene,(0,-2,-10),(0,2,-10)),'beam')

    def test_planner_routes_around_pile(self):
        scene=make_scene('single')
        path=plan_path(scene,(-8,0,-12),(8,0,-12))
        self.assertGreater(length(path),16)
        self.assertTrue(all(collision(scene,a,b) is None for a,b in zip(path,path[1:])))

    def test_depth_and_surface_bounds(self):
        scene=make_scene('single')
        self.assertEqual(collision(scene,(10,10,-40),(10,10,-40)),'seabed')
        self.assertEqual(collision(scene,(10,10,1),(10,10,1)),'surface')


class TetherTests(unittest.TestCase):
    def test_candidate_does_not_mutate_committed_state(self):
        scene=make_scene('single');old=[(-16,-22,-1.2),(-16,-22,-8)]
        saved=copy.deepcopy(old)
        candidate,error=advance_tether(scene,old,(-16,-22,-25),10)
        self.assertIsNotNone(error)
        self.assertEqual(old,saved)
        self.assertGreater(length(candidate),10)

    def test_robot_clear_but_tether_blocked(self):
        scene=make_scene('single')
        self.assertIsNone(collision(scene,(8,0,-12),(8,0,-12)))
        _,error=advance_tether(scene,[(-8,0,-12),(-8,0,-12)],(8,0,-12),100)
        self.assertIn('碰撞',error)

    def test_same_endpoint_retains_winding_history_and_retrace_unwinds(self):
        scene=make_scene('single');anchor=(-8,0,-12);points=[anchor,anchor]
        route=[anchor]
        for i in range(1,65):
            theta=math.pi+2*math.pi*i/64
            p=(8*math.cos(theta),8*math.sin(theta),-12);route.append(p)
            points,error=advance_tether(scene,points,p,120)
            self.assertIsNone(error)
        self.assertGreater(length(points),25)
        self.assertLess(math.dist(points[0],points[-1]),1e-6)
        for p in reversed(route[:-1]):
            points,error=advance_tether(scene,points,p,120)
            self.assertIsNone(error)
        self.assertLess(length(points),1e-6)


class SimulationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result=simulate()

    def test_default_finishes_and_recovers_with_reinspection(self):
        r=self.result
        self.assertEqual(r['status'],'completed')
        self.assertTrue(r['metrics']['recovered'])
        self.assertEqual(r['metrics']['completed_tasks'],5)
        self.assertEqual(r['metrics']['reinspection_count'],1)
        self.assertEqual(r['tasks'][0]['visits'],2)
        self.assertTrue(all(t['confirmed_at'] is not None for t in r['tasks']))

    def test_recorded_cables_match_endpoints_and_constraints(self):
        r=self.result
        for f in r['frames']:
            self.assertLess(math.dist(f['tether'][0],f['anchor']),1e-6)
            self.assertLess(math.dist(f['tether'][-1],f['rov']),1e-6)
            self.assertLessEqual(f['paid_out_length'],r['config']['cable_length']+1e-6)
            self.assertLessEqual(length(f['tether']),f['cable_stretched_length']+1e-6)
            self.assertLess(f['cable_residual_m'],1e-5)
            self.assertLessEqual(f['max_tension_n'],600.)
            for a,b in zip(f['tether'],f['tether'][1:]):
                self.assertIsNone(collision(r['scene'],a,b,.02))

    def test_recorded_motion_keeps_every_accepted_segment(self):
        r=self.result
        for a,b in zip(r['frames'],r['frames'][1:]):
            distance=math.dist(a['rov'],b['rov'])
            self.assertLessEqual(distance,.600001)
            if distance>1e-8:
                self.assertGreater(b['time_s'],a['time_s'])
                self.assertIsNone(collision(r['scene'],a['rov'],b['rov']))

    def test_short_cable_is_failure_not_fake_success(self):
        r=simulate({'cable_length':20})
        self.assertEqual(r['status'],'failed')
        self.assertEqual(r['metrics']['completed_tasks'],0)
        self.assertGreater(r['metrics']['rejected_moves'],0)
        self.assertTrue(r['metrics']['recovered'])

    def test_deterministic_frames_and_environment(self):
        other=simulate()
        self.assertEqual(other['frames'],self.result['frames'])
        self.assertEqual(other['events'],self.result['events'])
        self.assertEqual(other['environment'],self.result['environment'])

    def test_two_stations_only_move_after_recovery(self):
        r=simulate({'stations':2})
        self.assertEqual(r['status'],'completed')
        self.assertEqual(r['metrics']['station_moves'],1)
        transitions=[f for f in r['frames'] if f['stage']=='母船转场']
        self.assertTrue(transitions)
        self.assertTrue(all(math.dist(f['rov'],f['anchor'])<1e-6 for f in transitions))

    def test_feedback_delayed_during_outage(self):
        self.assertFalse(any(85<=e['time_s']<115 and e['kind'] in ('diagnosis','reinspection') for e in self.result['events']))

    def test_config_rejects_nonfinite_and_unknown_values(self):
        for raw in [{'depth':float('nan')},{'seed':True},{'stations':9},{'new_field':1},{'weak_link':'yes'}]:
            with self.assertRaises(ValueError): validate_config(raw)


if __name__=='__main__':
    unittest.main()
