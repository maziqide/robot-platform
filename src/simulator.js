import { getModel } from './catalog.js';
import { planMotion } from './kinematics.js';
export class Simulator {
  constructor(onEvent=()=>{}) { this.model=getModel();this.q=[...this.model.home]; this.status='idle'; this.outputs=Array(8).fill(false); this.inputs=Array(8).fill(false); this.onEvent=onEvent; this.speed=30; this.active=null; this.iterator=null; this.executed=0; }
  setModel(id){if(this.busy)throw new Error('请先停止仿真');this.model=getModel(id);this.q=[...this.model.home];this.status='idle';}
  get busy() { return this.status==='running'||this.status==='paused'; }
  start(commands) {
    if(this.busy)throw new Error('请先停止当前运动');
    this.iterator=commands[Symbol.iterator]();this.active=null;this.executed=0;this.status='running';this.onEvent('status','仿真运行中');
  }
  move(q,kind='movej') { this.start([{kind,q}]); }
  pause() { if(this.status==='running'){this.status='paused';this.onEvent('status','仿真已暂停');}else if(this.status==='paused'){this.status='running';this.onEvent('status','仿真已继续');} }
  stop() { this.iterator?.return?.();this.iterator=null;this.active=null;this.status='idle';this.onEvent('status','仿真已停止'); }
  tick(dt) {
    if(this.status!=='running')return;
    try {
      if(this.active) {
        const a=this.active;a.elapsed+=Math.min(Math.max(dt,0),.1);
        if(a.path) {
          const pos=Math.min(1,a.elapsed/a.duration)*(a.path.length-1),i=Math.floor(pos),j=Math.min(i+1,a.path.length-1);
          this.q=a.path[i].map((v,k)=>v+(a.path[j][k]-v)*(pos-i));
        }
        if(a.elapsed<a.duration)return;
        this.active=null;
      }
      for(let n=0;n<100;n++) {
        const next=this.iterator.next();
        if(next.done){this.iterator=null;this.status='idle';this.onEvent('complete','仿真执行完成');return;}
        if(++this.executed>10000)throw new Error('程序超过 10000 步，已停止');
        const command=next.value;this.onEvent('block',command.blockId);
        if(command.kind==='movej'||command.kind==='movel') {
          this.active={...planMotion(this.q,command.q,command.kind,this.speed,this.model),elapsed:0};return;
        }
        if(command.kind==='wait') { if(!Number.isFinite(command.seconds)||command.seconds<0||command.seconds>60)throw new Error('等待时间应为 0–60 秒');this.active={duration:command.seconds,elapsed:0};return; }
        if(command.kind==='setdo') { if(!Number.isInteger(command.channel)||command.channel<0||command.channel>7)throw new Error('无效的 DO 通道');this.outputs[command.channel]=!!command.value;this.onEvent('io',command); }
        else if(command.kind!=='trace')throw new Error('未知程序指令');
      }
    } catch(error) { this.iterator=null;this.active=null;this.status='error';this.onEvent('error',error.message); }
  }
}
