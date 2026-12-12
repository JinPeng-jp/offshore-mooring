import math
import unittest
from app.scene import make_scene
from app.infrastructure import ground


class InfrastructureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scene = make_scene()
        cls.network = cls.scene['infrastructure']

    def test_all_turbines_have_a_route_through_station_to_land(self):
        network=self.network
        nodes={n['id'] for n in network['nodes']}
        edges={e['source']:e['target'] for e in network['edges']}
        self.assertEqual(len(nodes),28)
        self.assertEqual(len(edges),27)
        for pile in (o for o in self.scene['obstacles'] if o['kind']=='pile'):
            current=pile['id'];visited=[]
            while current in edges:
                self.assertNotIn(current,visited)
                visited.append(current);current=edges[current]
                self.assertIn(current,nodes)
            self.assertEqual(current,'onshore-substation')
            self.assertIn('offshore-substation',visited)
            self.assertIn('landfall',visited)

    def test_risers_join_cables_and_export_has_no_free_end_at_landfall(self):
        for sleeve in self.network['sleeves']:
            self.assertTrue(any(all(p in edge['points'] for p in sleeve['points']) for edge in self.network['edges']))
        export=[e for e in self.network['edges'] if e['kind']=='export']
        self.assertEqual(export[0]['points'][-1],export[1]['points'][0])
        # No cable disappears at the former arbitrary 42 m cut-off.
        center=next(e for e in self.network['edges'] if e['source']=='pile-01')
        self.assertGreater(max(p[0] for p in center['points']),550)
        for e in self.network['edges']:
            self.assertTrue(all(math.dist(a,b)>1e-7 for a,b in zip(e['points'],e['points'][1:])))

    def test_inter_array_spans_stay_buried_not_on_water(self):
        facilities=[n['position'] for n in self.network['nodes']]
        for edge in self.network['edges']:
            for p in edge['points']:
                if min(math.dist(p[:2],n[:2]) for n in facilities)<34:continue
                bed=ground(self.scene['terrain'],p[0],p[1],self.scene['depth'])
                self.assertLessEqual(p[2],bed-1.19)
                if p[0]<2700:self.assertLess(p[2],-30)
