import unittest
from app.terrain import height_at
from app.scene import make_scene
from app.geometry import collision, seabed


class TerrainTests(unittest.TestCase):
    def test_triangles_match_mesh_not_bilinear_saddle(self):
        t=dict(columns=2,rows=2,x_min=0,y_max=1,step=1,heights=[0,1,2,7])
        self.assertAlmostEqual(height_at(t,.2,.7),.8)
        self.assertAlmostEqual(height_at(t,.8,.3),4.2)

    def test_all_target_positions_clear_at_depth_extremes(self):
        for depth in (24,36,50):
            scene=make_scene(depth=depth)
            for task in scene['tasks']:
                self.assertIsNone(collision(scene,task['position'],task['position']))

    def test_raised_terrain_and_rocks_are_collision_geometry(self):
        scene=make_scene();z=height_at(scene['terrain'],-30,-28)
        self.assertGreater(z,seabed(-30,-28,36)+3)
        self.assertIsNotNone(collision(scene,[-30,-28,z-.1],[-30,-28,z-.1]))
        rock=next(o for o in scene['obstacles'] if o['kind']=='rock')
        self.assertEqual(collision(scene,rock['a'],rock['a']),rock['id'])

    def test_old_records_keep_legacy_seabed(self):
        scene=make_scene();scene.pop('terrain');scene['obstacles']=[]
        p=[-30,-28,seabed(-30,-28,36)+1]
        self.assertIsNone(collision(scene,p,p))
