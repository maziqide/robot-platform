const {spawn}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs');
function registerHuiling(ipcMain,getWindow,app){
 let child=null,latest={connected:false,phase:'disconnected'},last=0,seq=0,pending=new Map(),motionRisk=false;
 const authorized=e=>{if(e.sender!==getWindow()?.webContents)throw Error('无效来源');};
 const clearPending=message=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(message));}pending.clear();};
 const send=(op,args={})=>new Promise((resolve,reject)=>{
  if(!child||child.exitCode!==null)return reject(Error('SDK 未连接'));
  if(op!=='stop'&&pending.size>=4)return reject(Error('设备请求繁忙'));
  if(['initialize','jog','jog_start','movej','movel'].includes(op))motionRisk=true;
  const id=++seq,proc=child;
  const timer=setTimeout(()=>{pending.delete(id);latest={...latest,connected:false,fault:'SDK 调用超时；检查设备，必要时使用实体急停'};reject(Error(latest.fault));proc.stdin.end();},5000);
  pending.set(id,{resolve,reject,timer});proc.stdin.write(JSON.stringify({...args,id,op})+'\n');
 });
 const disconnect=async()=>{
  if(!child){latest={connected:false,phase:'disconnected',...(motionRisk?{fault:'SDK 连接已结束，设备停止状态需现场确认'}:{})};return latest;}
  if(motionRisk||latest.active||latest.moving){
   const wasInitialized=latest.initialized;
   await send('stop');
   const after=Date.now(),deadline=after+3000;
   while(Date.now()<deadline&&!(last>after&&latest.connected&&latest.moving===false&&(!wasInitialized||latest.feedbackValid)))await new Promise(r=>setTimeout(r,50));
   if(!(last>after&&latest.connected&&latest.moving===false&&(!wasInitialized||latest.feedbackValid)))throw Error('未获得新的静止反馈，保留连接；请检查设备，必要时使用实体急停');
  }
  const proc=child;child=null;proc.stdin.end();clearPending('连接已结束');latest={connected:false,phase:'disconnected'};
  const timer=setTimeout(()=>{if(proc.exitCode===null)proc.kill();},3000);timer.unref();return latest;
 };
 ipcMain.handle('huiling:connect',async(e,c)=>{
  authorized(e);if(child)throw Error('请先断开当前设备');
  if(!c||c.card!==110)throw Error('此工作区绑定控制卡 110');
  for(const key of ['sdk','python'])if(typeof c[key]!=='string'||!path.isAbsolute(c[key]))throw Error('SDK 和 Python 必须是绝对路径');
  if(!fs.existsSync(c.python)||!fs.existsSync(path.join(c.sdk,'HitbotInterface.py')))throw Error('Python 或 SDK 路径不存在');
  latest={connected:false,phase:'starting'};last=Date.now();motionRisk=false;
  const script=app.isPackaged?path.join(process.resourcesPath,'app.asar.unpacked','electron','huiling-control.py'):path.join(__dirname,'huiling-control.py');
  const proc=spawn(c.python,['-u',script,c.sdk,String(c.card)],{cwd:c.sdk,windowsHide:true,stdio:['pipe','pipe','pipe']});child=proc;let buffer='';
  const fail=message=>{if(child!==proc)return;latest={connected:false,phase:'error',fault:message};clearPending(message);};
  proc.on('error',e=>{fail(e.message);child=null;});proc.stdin.on('error',e=>fail(e.message));proc.stderr.on('data',()=>{});
  proc.stdout.on('data',data=>{if(child!==proc)return;buffer+=data.toString();if(buffer.length>65536){fail('SDK 输出异常');proc.stdin.end();return;}
   let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);let m;try{m=JSON.parse(line);}catch{continue;}
    if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error)):p.resolve(m.result);}continue;}
    if(m.state){last=Date.now();latest={...m.state,phase:m.state.connected?'online':'waiting',receivedAt:last};}
    else if(m.ready)latest={connected:false,phase:'waiting'};
    else if(m.error)fail(m.error);
   }
  });
  proc.on('exit',()=>{if(child!==proc)return;fail(latest.fault||'SDK 进程已退出');child=null;});
  return latest;
 });
 ipcMain.handle('huiling:command',(e,c)=>{authorized(e);if(!c||!['initialize','jog','jog_start','movej','movel','stop'].includes(c.op))throw Error('不支持的设备指令');if(c.op!=='stop'&&(pending.size||!latest.connected||Date.now()-last>1000))throw Error('设备请求繁忙、未连接或反馈过期');const {op,...args}=c;return send(op,args);});
 ipcMain.handle('huiling:state',e=>{authorized(e);return {...latest,connected:latest.connected&&Date.now()-last<1000,stale:Date.now()-last>=1000};});
 ipcMain.on('huiling:heartbeat',(e,holdToken)=>{authorized(e);if(holdToken!==undefined&&(typeof holdToken!=='string'||holdToken.length>80))return;if(child&&child.stdin.writable)child.stdin.write(JSON.stringify({op:'heartbeat',holdToken})+'\n');});
 ipcMain.handle('huiling:disconnect',e=>{authorized(e);return disconnect();});
 app.on('before-quit',()=>{if(child)child.stdin.end();});
}
module.exports={registerHuiling};
