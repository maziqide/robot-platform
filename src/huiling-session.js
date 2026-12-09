const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export class HuilingSession {
 constructor(onEvent){this.onEvent=onEvent;this.status='idle';this.speed=10;this.inputs=[];this.outputs=[];this.state={connected:false};this.q=[NaN,NaN,NaN,NaN];this.epoch=0;this.executed=0;this.jog=null;this.lastPoll=0;this.polling=false;this.selected=false;}
 get busy(){return !!this.pending||this.status==='running'||this.status==='paused'||this.status==='stopping';}
 get validFeedback(){return this.state.connected&&!this.state.stale&&this.state.feedbackValid&&Date.now()-this.state.receivedAt<1000;}
 get ready(){return this.validFeedback&&!this.state.stopping&&!this.pending&&this.status!=='stopping';}
 get pose(){const e=this.state.encoder;return this.validFeedback&&e?[e.x,e.y,e.z,e.r]:[NaN,NaN,NaN,NaN];}
 setModel(){this.selected=true;}
 tick(){/* SDK feedback, never simulated integration. */}
 assertReady(){if(!this.ready)throw Error('请连接并初始化机器人，且确认反馈正常');}
 api(){if(!window.desktop?.huilingCommand)throw Error('实机操作请使用桌面版');return window.desktop;}
 async action(fn){if(this.busy)throw Error('请等待当前操作结束');this.pending=true;this.onEvent('feedback',this.state);try{return await fn();}finally{this.pending=false;this.onEvent('feedback',this.state);}}
 async connect(config){return this.action(async()=>{this.state=await this.api().huilingConnect(config);await this.poll();});}
 async command(op,args={}){return this.api().huilingCommand({op,...args});}
 async initialize(zTravel){return this.action(async()=>{await this.command('initialize',{generation:5,zTravel});await this.poll();});}
 heartbeat(){
  if(typeof document!=='undefined'&&(document.hidden||!document.hasFocus()))return false;
  this.api().huilingHeartbeat?.(this.jog?.token);return true;
 }
 beginRun(){this.runAbortSequence=this.state.abortSequence||0;}
 async poll(){if(this.polling)return;this.polling=true;try{this.state=await this.api().huilingState();this.lastPoll=Date.now();const e=this.state.encoder;this.q=this.validFeedback&&e?[e.angle1,e.angle2,e.z,e.r]:[NaN,NaN,NaN,NaN];if(this.status==='running'&&(!this.validFeedback||(this.state.abortSequence||0)>this.runAbortSequence)){this.onEvent('error',this.state.fault||'设备反馈异常，已中止运动');this.stop();}this.onEvent('feedback',this.state);}catch(e){this.state={connected:false,fault:e.message};this.q=[NaN,NaN,NaN,NaN];if(this.status==='running')this.stop();}finally{this.polling=false;}}
 stop(){if(this.stopPromise)return this.stopPromise;++this.epoch;this.jog=null;this.status='stopping';this.onEvent('status','已请求停止实机，等待设备反馈');
  this.stopPromise=(async()=>{try{await this.command('stop');const after=Date.now(),deadline=after+3000;while(Date.now()<deadline){await this.poll();if(this.state.receivedAt>after&&this.validFeedback&&!this.state.moving&&!this.state.active){this.status='idle';this.onEvent('status','反馈已确认静止');return;}await delay(80);}throw Error('未收到有效静止反馈');}catch(e){this.status='error';this.onEvent('error','停止状态未确认：'+e.message+'；必要时使用实体急停');}finally{this.stopPromise=null;}})();return this.stopPromise;
 }
 async disconnect(){if(this.status==='running'||this.state.active||this.state.moving)await this.stop();return this.action(async()=>{this.state=await this.api().huilingDisconnect();this.q=[NaN,NaN,NaN,NaN];this.onEvent('feedback',this.state);});}
 pause(){return this.stop();}
 async waitMotion(token,after){const deadline=Date.now()+125000;while(token===this.epoch){await this.poll();if(token!==this.epoch)return;this.assertReady();if(this.state.receivedAt>=after&&!this.state.active&&!this.state.moving)return;if(Date.now()>deadline)throw Error('等待实机到位超时');await delay(80);}}
 async perform(c,token){if(token!==this.epoch)return;this.assertReady();if(!this.heartbeat())throw Error('请在工作台前台操作机器人');this.activeSpeed=Number(this.speed);this.onEvent('feedback',this.state);await this.command(c.op,{...c,speed:this.activeSpeed});await this.waitMotion(token,Date.now()+1);}
 start(commands){if(this.busy)throw Error('请先停止');this.assertReady();this.beginRun();const token=++this.epoch;this.status='running';this.onEvent('status','正在执行实机程序');
  return (async()=>{try{this.executed=0;for(const c of commands){if(token!==this.epoch)return;if(++this.executed>10000)throw Error('程序超过 10000 步');this.onEvent('block',c.blockId);
    if(c.kind==='wait'){if(!Number.isFinite(c.seconds)||c.seconds<0||c.seconds>60)throw Error('等待时间无效');const until=Date.now()+c.seconds*1000;while(Date.now()<until&&token===this.epoch){this.assertReady();await delay(50);}}
    else if(c.kind==='trace')continue;
    else if(c.kind==='movej'||c.kind==='movel')await this.perform({op:c.kind,q:c.q,pose:c.pose},token);
    else throw Error('当前真机不支持该指令；模拟 I/O 不得发送到实机');
   }if(token===this.epoch){this.status='idle';this.onEvent('complete','实机程序执行完成');}
  }catch(e){if(token!==this.epoch)return;await this.stop();this.status='error';this.onEvent('error',e.message);}})();
 }
 move(q,kind='movej',pose){return this.start([{kind,q,pose}]);}
 jogStep(axis,distance,joint){if(this.busy)throw Error('请先停止');this.assertReady();this.beginRun();const token=++this.epoch;this.status='running';this.onEvent('status','实机点动');return this.perform({op:'jog',axis,distance,joint},token).then(()=>{if(token===this.epoch){this.status='idle';this.onEvent('complete','点动完成');}}).catch(async e=>{if(token!==this.epoch)return;await this.stop();this.status='error';this.onEvent('error',e.message);});}
 startJog(axis,direction,joint){
  if(this.busy)throw Error('请先停止');this.assertReady();this.beginRun();
  const token=++this.epoch,holdToken=String(token)+'-'+Date.now();this.jog={axis,direction,joint,token:holdToken};this.status='running';this.onEvent('status','实机连续点动，松开停止');
  return this.perform({op:'jog_start',axis,direction,joint,holdToken},token).then(()=>{
   if(token===this.epoch){this.jog=null;this.status='idle';this.onEvent('complete','本次长按已到达行程边界或单次距离上限；松开重按可继续');}
  }).catch(async e=>{if(token!==this.epoch)return;await this.stop();this.status='error';this.onEvent('error',e.message);});
 }
}
