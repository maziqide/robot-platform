import { Matrix4, Vector3, Quaternion, Euler } from 'three';
import { getModel } from './catalog.js';
export const RAD = Math.PI / 180;
let activeModel=getModel();
export function useModel(id){activeModel=getModel(id);return activeModel;}
export function currentModel(){return activeModel;}
export function transform(xyz=[0,0,0],rpy=[0,0,0]) {return new Matrix4().makeTranslation(...xyz).multiply(new Matrix4().makeRotationFromEuler(new Euler(...rpy,'ZYX')));}
export function forward(q,model=activeModel) {
  if(model.live)throw new Error('该设备使用实机反馈，不支持六轴离线运动学');
  const joints=[],vertices=[new Vector3()],linkMatrices={[model.root]:new Matrix4()};let i=0;
  for(const j of model.joints){
    const m=linkMatrices[j.parent].clone().multiply(transform(j.xyz,j.rpy));
    if(j.type!=='fixed'){
      const origin=new Vector3().setFromMatrixPosition(m),axis=new Vector3(...j.axis).transformDirection(m);
      m.multiply(new Matrix4().makeRotationAxis(new Vector3(...j.axis).normalize(),q[i++]*RAD));
      joints.push({origin,axis,matrix:m.clone()});vertices.push(origin);
    }
    linkMatrices[j.child]=m;
  }
  const m=linkMatrices[model.tool.link].clone().multiply(transform(model.tool.xyz,model.tool.rpy));
  const position = new Vector3().setFromMatrixPosition(m);
  const quaternion = new Quaternion().setFromRotationMatrix(m);
  vertices.push(position);
  return { position, quaternion, joints, vertices, matrix: m,linkMatrices };
}
export function pose(q,model=activeModel) {
  const f=forward(q,model), e=new Euler().setFromQuaternion(f.quaternion,'ZYX');
  return [...f.position.toArray().map(v=>v*1000),e.x/RAD,e.y/RAD,e.z/RAD];
}
function angularError(target, current) {
  const d=target.clone().multiply(current.clone().invert()).normalize();
  if(d.w<0) { d.x*=-1; d.y*=-1; d.z*=-1; d.w*=-1; }
  const sin=Math.hypot(d.x,d.y,d.z), angle=2*Math.atan2(sin,d.w);
  return sin<1e-10 ? new Vector3() : new Vector3(d.x,d.y,d.z).multiplyScalar(angle/sin);
}
function solve(a,b) {
  const m=a.map((row,i)=>[...row,b[i]]), n=b.length;
  for(let k=0;k<n;k++) {
    let p=k; for(let i=k+1;i<n;i++) if(Math.abs(m[i][k])>Math.abs(m[p][k]))p=i;
    if(Math.abs(m[p][k])<1e-12)return null;
    [m[p],m[k]]=[m[k],m[p]];
    const d=m[k][k]; for(let j=k;j<=n;j++)m[k][j]/=d;
    for(let i=0;i<n;i++)if(i!==k){const f=m[i][k];for(let j=k;j<=n;j++)m[i][j]-=f*m[k][j];}
  }
  return m.map(row=>row[n]);
}
export function inverse(position, quaternion, seed, iterations=160,model=activeModel) {
  let q=[...seed];
  for(let step=0;step<iterations;step++) {
    const f=forward(q,model), dp=position.clone().sub(f.position), dr=angularError(quaternion,f.quaternion);
    if(dp.length()<0.00015 && dr.length()<0.001) return q;
    const columns=f.joints.map(j=>[...j.axis.clone().cross(f.position.clone().sub(j.origin)).toArray(),...j.axis.toArray()]);
    const error=[...dp.toArray(),...dr.toArray()];
    const a=columns.map((ci,i)=>columns.map((cj,j)=>ci.reduce((s,v,k)=>s+v*cj[k],0)+(i===j?0.0003:0)));
    const b=columns.map(c=>c.reduce((s,v,k)=>s+v*error[k],0));
    const delta=solve(a,b); if(!delta)return null;
    q=q.map((v,i)=>Math.max(model.joints[i].limits[0],Math.min(model.joints[i].limits[1],v+Math.max(-.15,Math.min(.15,delta[i]))/RAD)));
  }
  return null;
}
export function jogCartesian(q, axis, amount,model=activeModel) {
  const f=forward(q,model);
  if(axis<3)f.position.setComponent(axis,f.position.getComponent(axis)+amount/1000);
  else f.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(...[[1,0,0],[0,1,0],[0,0,1]][axis-3]),amount*RAD));
  return inverse(f.position,f.quaternion,q,160,model);
}
export function validJoints(q,model=activeModel) { if(model.live)return Array.isArray(q)&&q.length===4&&q.every(Number.isFinite); return Array.isArray(q)&&q.length===6&&q.every((v,i)=>Number.isFinite(v)&&v>=model.joints[i].limits[0]&&v<=model.joints[i].limits[1]); }
export function planMotion(start,end,kind='movej',speed=30,model=activeModel) {
  const preflight=preflightMotion(start,end,kind,speed,model);
  if(!preflight.ok)throw new Error(preflight.errors[0].message);
  const a=forward(start,model), b=forward(end,model);
  const duration=Math.max(.25,Math.max(...end.map((v,i)=>Math.abs(v-start[i])))/(60*speed/100),kind==='movel'?a.position.distanceTo(b.position)/(.25*speed/100):0);
  const frames=Math.ceil(duration*60), path=[]; let seed=[...start];
  for(let i=0;i<=frames;i++) {
    const t=i/frames, s=t*t*(3-2*t);
    if(kind==='movej')seed=start.map((v,j)=>v+(end[j]-v)*s);
    else {
      seed=inverse(a.position.clone().lerp(b.position,s),a.quaternion.clone().slerp(b.quaternion,s),seed,160,model);
      if(!seed)throw new Error('直线路径不可达或接近奇异位形；运动未开始');
    }
    path.push([...seed]);
  }
  return { path, duration };
}

export function preflightMotion(start,end,kind='movej',speed=30,model=activeModel) {
  const errors=[];
  if(!validJoints(start,model))errors.push({code:'INVALID_START',message:'起始关节位置无效或超出当前型号限位'});
  if(!validJoints(end,model))errors.push({code:'INVALID_TARGET',message:'目标关节位置无效或超出当前型号限位'});
  if(!Number.isFinite(speed)||speed<=0||speed>100)errors.push({code:'INVALID_SPEED',message:'速度倍率必须在 0–100% 之间'});
  if(!['movej','movel'].includes(kind))errors.push({code:'INVALID_MOTION',message:'不支持的运动类型'});
  if(errors.length)return {ok:false,errors};
  if(kind==='movel') {
    const a=forward(start,model),b=forward(end,model);
    if(a.position.distanceTo(b.position)>20)errors.push({code:'PATH_TOO_LONG',message:'直线路径超过 20 米，请拆分运动段'});
  }
  return {ok:errors.length===0,errors};
}
