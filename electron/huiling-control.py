"""Serialized SDK owner. Only explicit commands can initialize/unlock/move.
Heartbeat expiry latches motion off; no reconnect/resume. Hardware emergency
stop remains necessary if the SDK call or host itself hangs.
"""
import json, sys, time, threading, queue, math, os, ctypes, importlib.util
from pathlib import Path

class Controller:
    Z_TRAVEL=180.0
    MAX_SPEED=50.0
    def __init__(self, robot, card):
        self.robot=robot;self.card=card;self.target=None;self.stopping=False
        self.heartbeat=time.monotonic();self.hold_heartbeat=0;self.hold_token=None
        self.last_state={};self.fault=None;self.abort_sequence=0
        self.cancel_epoch=0;self.stop_requested_at=None;self.stop_latency_ms=None
    def request_stop(self):
        # Receiver may invalidate work; SDK calls remain on the owner thread.
        self.cancel_epoch+=1;self.hold_token=None;self.stop_requested_at=time.monotonic()
    def check_cancelled(self,epoch):
        if epoch!=self.cancel_epoch:raise ValueError("运动已取消：收到停止请求")
    def beat(self,token=None):
        self.heartbeat=time.monotonic()
        self.hold_token=token;self.hold_heartbeat=self.heartbeat
    def stop(self):
        self.target=None;self.stopping=True
        self.robot.new_stop_move()
        if self.stop_requested_at is not None:self.stop_latency_ms=round((time.monotonic()-self.stop_requested_at)*1000)
        return {'stopRequested':True}
    def abort(self,reason):
        self.fault=reason;self.abort_sequence+=1;self.stop()
    def read(self):
        try:return self._read()
        except Exception:
            if self.target:
                try:self.abort('设备反馈读取失败；停止状态未确认')
                except Exception:pass
            raise
    def _read(self):
        r=self.robot;connected=r.is_connect()==1
        state={'connected':connected,'card':self.card,'feedbackValid':False,'encoder':None,'zTravel':self.Z_TRAVEL}
        if connected:
            r.get_scara_param();r.get_encoder_coor()
            states=[r.get_joint_state(i) for i in range(1,5)]
            vals=[r.encoder_x,r.encoder_y,r.encoder_z,r.encoder_angle1,r.encoder_angle2,r.encoder_r]
            valid=bool(r.initial_finish) and states==[1]*4 and all(math.isfinite(v) and abs(v)<100000 for v in vals)
            state.update(initialized=bool(r.initial_finish),moving=bool(r.move_flag),jointStates=states,feedbackValid=valid)
            if self.stopping and valid and not r.move_flag:self.stopping=False
            if valid:state['encoder']=dict(zip(['x','y','z','angle1','angle2','r'],vals))
        if self.target:
            t=self.target;now=time.monotonic()
            if not connected or not state['feedbackValid']:self.abort('连接或关节反馈异常，已请求停止；不会自动恢复运动')
            elif now-self.heartbeat>1:self.abort('操作窗口保活中断，已请求停止；请重新发起点动')
            elif t.get('holdToken') and (t['holdToken']!=self.hold_token or now-self.hold_heartbeat>.6):self.abort('按住点动信号中断，已请求停止')
            elif now>t['deadline']:self.abort('运动到位超时，已请求停止')
            else:
                values=[r.encoder_angle1,r.encoder_angle2,r.encoder_z,r.encoder_r] if t['kind']=='joint' else [r.encoder_x,r.encoder_y,r.encoder_z,r.encoder_r]
                if not r.move_flag and all(abs(a-b)<.2 for a,b in zip(values,t['values'])):self.target=None
        state.update(active=bool(self.target),fault=self.fault,stopping=self.stopping,abortSequence=self.abort_sequence,stopDispatchMs=self.stop_latency_ms,heartbeatAgeMs=round((time.monotonic()-self.heartbeat)*1000))
        self.last_state=state;return state
    def ready(self):
        s=self.read()
        if not s['connected']:raise ValueError('机器人不在线，请检查连接')
        if not s.get('initialized'):raise ValueError('请先初始化机器人（Z 行程 180 mm）')
        if s.get('jointStates')!=[1]*4:raise ValueError('关节状态异常，轴 1–4 状态码：'+str(s.get('jointStates')))
        if not s['feedbackValid']:raise ValueError('编码器反馈无效')
        if s.get('moving') or self.target or self.stopping:raise ValueError('设备正在运动或停止尚未确认')
        if time.monotonic()-self.heartbeat>1:raise ValueError('操作窗口保活已过期，请返回工作台重新点动')
        return s
    def in_range(self,p):
        return self.robot.judge_in_range_xyzr(*p)==1
    def cartesian_distance(self,p,axis,d,hold):
        target=p.copy();target[axis]+=d
        if self.in_range(target):return d
        if not hold:raise ValueError('目标超出 SDK 可达范围；Z 行程配置为 180 mm，请检查方向和当前高度')
        # Find a reachable endpoint without sending any exploratory motion.
        low=0.;high=abs(d);sign=1 if d>0 else -1
        for _ in range(14):
            mid=(low+high)/2;target=p.copy();target[axis]+=sign*mid
            if self.in_range(target):low=mid
            else:high=mid
        if low<.5:raise ValueError('已接近该方向的可达边界，请反向点动')
        return sign*max(.1,low-.2)
    def command(self,c):
        op=c['op'];r=self.robot
        if op=='stop':return self.stop()
        epoch=c.get('_epoch',self.cancel_epoch);self.check_cancelled(epoch)
        if op=='initialize':
            s=self.read()
            if not s['connected'] or s.get('moving') or self.target or self.stopping:raise ValueError('设备须在线且静止')
            if s.get('initialized'):raise ValueError('设备已初始化，可直接点动')
            if c.get('generation')!=5 or type(c.get('zTravel')) not in (int,float) or c['zTravel']!=self.Z_TRAVEL:raise ValueError('ZARM1832 使用 generation=5、Z 行程 180 mm')
            self.check_cancelled(epoch)
            result=self.accept(r.initial(5,self.Z_TRAVEL),'初始化')
            self.accept(r.unlock_position(),'解锁');self.fault=None
            return result
        if op not in ['jog','jog_start','movej','movel']:raise ValueError('不支持的设备指令')
        s=self.ready();speed=c.get('speed')
        if type(speed) not in (int,float) or not math.isfinite(speed) or not .5<=speed<=self.MAX_SPEED:raise ValueError('指令速度范围为 0.5–50 mm/s 或 °/s')
        e=s['encoder'];q=[e['angle1'],e['angle2'],e['z'],e['r']];p=[e['x'],e['y'],e['z'],e['r']]
        hold=op=='jog_start';token=None
        if op in ['jog','jog_start']:
            axis=c.get('axis');joint=c.get('joint')
            if type(axis)!=int or not 0<=axis<4 or type(joint)!=bool:raise ValueError('点动轴号无效')
            if hold:
                direction=c.get('direction');token=c.get('holdToken')
                if type(direction) not in (int,float) or direction not in [-1,1] or not isinstance(token,str) or not 1<=len(token)<=80:raise ValueError('长按点动参数无效')
                if token!=self.hold_token or time.monotonic()-self.hold_heartbeat>.6:raise ValueError('未收到有效的按住点动信号')
                d=direction*min(60.,speed*8.)
            else:
                d=c.get('distance')
                if type(d) not in (int,float) or not math.isfinite(d) or not 0<abs(d)<=10:raise ValueError('短按步长范围为 0–10 mm 或 °')
            if axis==2 or (not joint and axis<3):d=self.cartesian_distance(p,axis,d,hold)
            if axis==2:
                q[2]+=d;target=q;kind='joint';method='new_movej_angle';args=(*q,speed,0)
            elif joint or axis==3:
                q[axis]+=d;target=q;kind='joint';method='single_joint_move';args=(axis+1,d,speed)
            else:
                p[axis]+=d;target=p;kind='cartesian';method='xyz_move';args=(axis+1,d,speed)
        else:
            target=c.get('q' if op=='movej' else 'pose');kind='joint' if op=='movej' else 'cartesian'
            if not isinstance(target,list) or len(target)!=4 or not all(type(v) in (float,int) and math.isfinite(v) and abs(v)<100000 for v in target):raise ValueError('点位无效')
            if op=='movel' and not self.in_range(target):raise ValueError('目标超出 SDK 可达范围')
            method='new_movej_angle' if op=='movej' else 'movel_xyz';args=(*target,speed,0) if op=='movej' else (*target,speed)
        # Unlock is internal to an explicit user motion request, never a polling action.
        self.check_cancelled(epoch)
        if hold and (token!=self.hold_token or time.monotonic()-self.hold_heartbeat>.6):raise ValueError('按住信号已取消或过期')
        self.accept(r.unlock_position(),'解锁')
        self.check_cancelled(epoch)
        rc=getattr(r,method)(*args);self.accept(rc,method);self.fault=None
        self.target={'kind':kind,'values':target,'deadline':time.monotonic()+(10 if hold else 120),'holdToken':token}
        return {'accepted':True,'method':method,'target':target,'speed':speed}
    @staticmethod
    def accept(rc,name):
        if rc!=1:
            common={0:'正在执行其他指令，本次指令无效',2:'速度必须大于零',3:'未初始化',4:'目标或过程点不可达',5:'轴号或方向参数错误',6:'伺服未开启',7:'当前姿态无法完成此直线运动',11:'手机端正在控制',99:'设备处于急停状态',101:'参数不是有效数字',102:'检测到碰撞',103:'轴已复位，需要重新初始化'}
            reasons={'初始化':{0:'机械臂不在线',2:'generation 参数错误',3:'当前位置不在限定范围；请按厂家流程检查，未自动回零',12:'Z 有效行程参数错误',101:'参数不是有效数字',105:'存在关节失效'},'解锁':{0:'机械臂不在线，请检查连接'}}
            reason=reasons.get(name,common).get(rc,'请核对厂家手册和设备状态')
            raise RuntimeError(name+'未成功（SDK 返回码 '+str(rc)+'）：'+reason)
        return rc

def main():
    sdk=Path(sys.argv[1]).resolve();card=int(sys.argv[2]);os.chdir(sdk)
    directory=os.add_dll_directory(str(sdk));dll=ctypes.CDLL(str(sdk/'small_scara_interface.dll'))
    for name in ['net_port_initial','robot_new_stop_move','robot_single_joint_move','robot_new_movej_angle','robot_movel_xyz','robot_judge_in_range_xyzr']:
        if not hasattr(dll,name): raise RuntimeError('SDK 版本不匹配：缺少 '+name)
    spec=importlib.util.spec_from_file_location('vendor',sdk/'HitbotInterface.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    robot=m.HitbotInterface(card)
    if robot.net_port_initial()!=1:raise RuntimeError('网络服务启动失败，请检查端口 40000')
    controller=Controller(robot,card);commands=queue.PriorityQueue();alive=threading.Event();alive.set()
    def receive():
        sequence=0
        try:
            for line in sys.stdin:
                c=json.loads(line)
                if c.get('op')=='heartbeat':controller.beat(c.get('holdToken'))
                else:
                    sequence+=1
                    if c.get('op')=='stop':controller.request_stop()
                    c['_epoch']=controller.cancel_epoch
                    commands.put_nowait((0 if c.get('op')=='stop' else 1,sequence,c))
        finally:alive.clear()
    threading.Thread(target=receive,daemon=True).start()
    def emit(x):print(json.dumps(x,ensure_ascii=True,allow_nan=False),flush=True)
    emit({'ready':True})
    try:
        while alive.is_set():
            try:_,_,c=commands.get(timeout=.02)
            except queue.Empty:c=None
            if c:
                try:emit({'id':c['id'],'result':controller.command(c)})
                except Exception as e:
                    controller.fault=str(e)
                    if controller.target or c.get('op') in ['jog','jog_start','movej','movel']:
                        try:controller.stop()
                        except Exception as stop_error:controller.fault+='; '+str(stop_error)
                    emit({'id':c['id'],'error':controller.fault})
            if not commands.empty():continue
            try:emit({'state':controller.read()})
            except Exception as e:emit({'state':{'connected':False,'feedbackValid':False,'fault':str(e)}})
    finally:
        if controller.target or controller.stopping:
            try:controller.stop()
            except Exception as e:emit({'error':str(e)})

if __name__=='__main__':
    try:main()
    except Exception as e:print(json.dumps({'error':str(e)},ensure_ascii=True),flush=True);sys.exit(1)
