import importlib.util, pathlib, unittest, time
spec=importlib.util.spec_from_file_location('bridge',pathlib.Path(__file__).parents[1]/'electron/huiling-control.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class Fake:
    def __init__(self):
        self.initial_finish=False;self.move_flag=False;self.online=True;self.states=[1]*4;self.calls=[];self.rc=1;self.fail=False
        self.encoder_x=200.;self.encoder_y=10.;self.encoder_z=-80.;self.encoder_angle1=5.;self.encoder_angle2=10.;self.encoder_r=-90.
    def judge_in_range_xyzr(self,x,y,z,r):return -180<=z<=0 and abs(x)<=320 and abs(y)<=320
    def is_connect(self):return self.online
    def get_scara_param(self):
        if self.fail:raise RuntimeError('feedback failed')
    def get_encoder_coor(self):pass
    def get_joint_state(self,i):return self.states[i-1]
    def initial(self,*args):self.calls.append(('initial',args));self.initial_finish=True;return self.rc
    def unlock_position(self):self.calls.append(('arm',()));return self.rc
    def new_stop_move(self):self.calls.append(('stop',()));return None
    def single_joint_move(self,*args):self.calls.append(('joint',args));return self.rc
    def xyz_move(self,*args):self.calls.append(('xyz',args));return self.rc
    def new_movej_angle(self,*args):self.calls.append(('movej',args));return self.rc
    def movel_xyz(self,*args):self.calls.append(('movel',args));return self.rc
class Tests(unittest.TestCase):
    def setUp(self):self.r=Fake();self.r.initial_finish=True;self.c=module.Controller(self.r,110)
    def jog(self,**kw):return self.c.command(dict(op='jog',axis=0,joint=True,distance=5,speed=10,**kw))
    def test_queued_motion_cancelled_after_stop(self):
        epoch=self.c.cancel_epoch;self.c.request_stop();self.c.command({'op':'stop'})
        with self.assertRaisesRegex(ValueError,'取消'):
            self.c.command({'op':'jog','axis':0,'joint':True,'distance':5,'speed':10,'_epoch':epoch})
        self.assertEqual([x[0] for x in self.r.calls],['stop'])
    def test_release_during_unlock_does_not_start_motion(self):
        def unlock():self.c.request_stop();return 1
        self.r.unlock_position=unlock
        with self.assertRaisesRegex(ValueError,'取消'):self.jog()
        self.assertEqual(self.r.calls,[])
    def test_release_during_feedback_does_not_unlock(self):
        self.r.get_encoder_coor=lambda:self.c.request_stop()
        with self.assertRaisesRegex(ValueError,'取消'):self.jog()
        self.assertEqual(self.r.calls,[])
    def test_read_never_unlocks_or_moves(self):
        self.c.read();self.assertEqual(self.r.calls,[])
    def test_initialize_180_unlocks_without_movement(self):
        self.r.initial_finish=False
        with self.assertRaises(ValueError):self.c.command({'op':'initialize','generation':5,'zTravel':123})
        self.c.command({'op':'initialize','generation':5,'zTravel':180});self.assertEqual(self.r.calls,[('initial',(5,180.0)),('arm',())])
    def test_initialized_robot_jogs_directly_and_can_jog_again_after_stop(self):
        self.jog();self.assertEqual(self.r.calls[-1],('joint',(1,5,10)))
        self.c.stop();self.c.read();self.jog();self.assertEqual(self.r.calls[-1],('joint',(1,5,10)))
    def test_z_uses_absolute_mm_in_both_modes(self):
        for joint in [True,False]:
            self.c.command({'op':'jog','axis':2,'joint':joint,'distance':5,'speed':12.5})
            self.assertEqual(self.r.calls[-1],('movej',(5.,10.,-75.,-90.,12.5,0)))
            self.c.stop();self.c.read()
    def test_z_boundary_rejects_short_step_before_unlock(self):
        self.r.encoder_z=-179
        with self.assertRaisesRegex(ValueError,'可达范围'):self.c.command({'op':'jog','axis':2,'joint':True,'distance':-5,'speed':10})
        self.assertEqual(self.r.calls,[])
    def test_long_hold_one_command_and_separate_hold_lease(self):
        self.c.beat('held');self.c.command({'op':'jog_start','axis':0,'joint':True,'direction':1,'speed':10,'holdToken':'held'})
        for _ in range(5):self.c.beat('held');self.c.read()
        self.assertEqual([c for c in self.r.calls if c[0]=='joint'],[('joint',(1,60.,10))])
        self.c.beat();self.assertFalse(self.c.read()['active']);self.assertEqual(self.r.calls[-1][0],'stop');self.assertEqual(self.c.abort_sequence,1)
    def test_z_hold_clamps_using_sdk_range(self):
        self.r.encoder_z=-170;self.c.beat('held');self.c.command({'op':'jog_start','axis':2,'joint':True,'direction':-1,'speed':10,'holdToken':'held'})
        z=self.r.calls[-1][1][2];self.assertGreater(z,-180);self.assertLess(z,-179)
    def test_speed_is_direct_and_validated(self):
        self.c.command({'op':'jog','axis':0,'joint':True,'distance':1,'speed':25});self.assertEqual(self.r.calls[-1][1][-1],25)
        self.c.stop();self.c.read()
        for speed in [0,51,float('nan'),True]:
            with self.assertRaises(ValueError):self.c.command({'op':'jog','axis':0,'joint':True,'distance':1,'speed':speed})
    def test_invalid_feedback_cannot_unlock(self):
        self.r.states=[1,4,1,1]
        with self.assertRaisesRegex(ValueError,'关节状态异常'):self.jog()
        self.assertEqual(self.r.calls,[])
    def test_heartbeat_loss_stops_once_and_does_not_resume(self):
        self.jog();self.c.heartbeat=time.monotonic()-2;self.c.read();self.c.beat();self.c.read();self.c.read()
        self.assertIsNone(self.c.target);self.assertEqual([c[0] for c in self.r.calls].count('stop'),1)
    def test_hold_expiry_stops_even_if_general_heartbeat_is_recent(self):
        self.c.beat('held');self.c.command({'op':'jog_start','axis':0,'joint':True,'direction':1,'speed':10,'holdToken':'held'});self.c.hold_heartbeat-=1
        self.assertFalse(self.c.read()['active']);self.assertIn('按住',self.c.fault)
    def test_stop_waits_for_stationary_feedback(self):
        self.jog();self.r.move_flag=True;self.c.stop();self.assertTrue(self.c.read()['stopping'])
        with self.assertRaises(ValueError):self.jog()
        self.r.move_flag=False;self.assertFalse(self.c.read()['stopping']);self.jog()
    def test_read_exception_stops_active_motion(self):
        self.jog();self.r.fail=True
        with self.assertRaises(RuntimeError):self.c.read()
        self.assertIsNone(self.c.target);self.assertEqual(self.r.calls[-1][0],'stop')
    def test_sdk_return_7_is_explained(self):
        with self.assertRaisesRegex(RuntimeError,'返回码 7.*直线运动'):self.c.accept(7,'xyz_move')
    def test_timeout_stops(self):
        self.jog();self.c.target['deadline']=0;self.c.read();self.assertIsNone(self.c.target);self.assertIn('超时',self.c.fault)
if __name__=='__main__':unittest.main()
