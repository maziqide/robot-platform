import {Matrix4,Quaternion,Vector3,Euler} from 'three';
import {Matrix,SingularValueDecomposition} from 'ml-matrix';
import {transform,forward,inverse,planMotion} from './kinematics.js';
export const convention='T_parent_child; mm; deg; RzRyRx';
export function poseMatrix(p){if(!Array.isArray(p)||p.length!==6||!p.every(Number.isFinite)||p.slice(0,3).some(x=>Math.abs(x)>100000))throw new Error('位姿应为六个有限数值：X Y Z RX RY RZ，单位 mm / °');return transform(p.slice(0,3).map(v=>v/1000),p.slice(3).map(v=>v*Math.PI/180));}
export function matrixPose(m){const p=new Vector3().setFromMatrixPosition(m),e=new Euler().setFromRotationMatrix(m,'ZYX');return [...p.toArray().map(v=>v*1000),e.x*180/Math.PI,e.y*180/Math.PI,e.z*180/Math.PI];}
const pos=m=>new Vector3().setFromMatrixPosition(m);
const quat=m=>new Quaternion().setFromRotationMatrix(m).normalize();
function canonical(q){return q.w<0?[-q.w,-q.x,-q.y,-q.z]:[q.w,q.x,q.y,q.z];}
function left([w,x,y,z]){return [[w,-x,-y,-z],[x,w,-z,y],[y,z,w,-x],[z,-y,x,w]];}
function right([w,x,y,z]){return [[w,-x,-y,-z],[x,w,z,-y],[y,-z,w,x],[z,y,-x,w]];}
function rotationRows(m){const e=m.elements;return [[e[0],e[4],e[8]],[e[1],e[5],e[9]],[e[2],e[6],e[10]]];}
function rigidMean(matrices){const center=matrices.reduce((p,m)=>p.add(pos(m)),new Vector3()).multiplyScalar(1/matrices.length);const ref=quat(matrices[0]),sum=[0,0,0,0];for(const m of matrices){const q=quat(m),a=q.toArray(),sign=q.dot(ref)<0?-1:1;a.forEach((v,i)=>sum[i]+=sign*v);}return new Matrix4().compose(center,new Quaternion(...sum).normalize(),new Vector3(1,1,1));}
function error(a,b){return {mm:pos(a).distanceTo(pos(b))*1000,deg:quat(a).angleTo(quat(b))*180/Math.PI};}
export function validateSamples(samples){if(!Array.isArray(samples)||samples.length<8||samples.length>150)throw new Error('需要 8–150 组样本，建议至少 12 组并改变多个旋转轴');for(const s of samples){poseMatrix(s.robot);poseMatrix(s.target);if(!['fit','check'].includes(s.role))throw new Error('样本用途应为 fit 或 check');}if(samples.filter(s=>s.role==='fit').length<6||samples.filter(s=>s.role==='check').length<2)throw new Error('至少需要 6 组求解样本和 2 组独立验证样本');}
export function calibrate(samples,mode){
 if(!['eye-in-hand','eye-to-hand'].includes(mode))throw new Error('未知安装方式');validateSamples(samples);
 // EIH: G X C = Y; ETH: G^-1 X C = Y (X=base<-camera, Y=flange<-target).
 const observations=samples.map(s=>({role:s.role,G:mode==='eye-in-hand'?poseMatrix(s.robot):poseMatrix(s.robot).invert(),C:poseMatrix(s.target)}));
 const fit=observations.filter(s=>s.role==='fit'),pairs=[],rows=[];
 for(let i=0;i<fit.length;i++)for(let j=i+1;j<fit.length;j++){
  const A=fit[j].G.clone().invert().multiply(fit[i].G),B=fit[j].C.clone().multiply(fit[i].C.clone().invert());
  const qa=canonical(quat(A)),qb=canonical(quat(B));
  if(Math.abs(qa[0])<.01||Math.abs(qb[0])<.01)continue;
  const L=left(qa),R=right(qb);rows.push(...L.map((r,k)=>r.map((v,c)=>v-R[k][c])));pairs.push({A,B});
 }
 if(rows.length<12)throw new Error('有效姿态变化不足');
 const svd=new SingularValueDecomposition(new Matrix(rows),{autoTranspose:true}),s=svd.diagonal;
 if(s[2]<.05||s[2]/Math.max(s[0],1e-12)<.02)throw new Error('采样退化：请绕至少两个不同方向旋转，避免仅平移或单轴转动');
 const v=svd.rightSingularVectors,q=new Quaternion(v.get(1,3),v.get(2,3),v.get(3,3),v.get(0,3)).normalize(),RX=new Matrix4().makeRotationFromQuaternion(q),a=[],b=[];
 for(const {A,B} of pairs){const r=rotationRows(A),rhs=pos(B).applyMatrix4(RX).sub(pos(A));a.push(...r.map((row,i)=>row.map((value,j)=>value-(i===j?1:0))));b.push(...rhs.toArray().map(value=>[value]));}
 const transSvd=new SingularValueDecomposition(new Matrix(a),{autoTranspose:true});if(transSvd.diagonal[2]<.05)throw new Error('平移求解退化，需要更多旋转姿态');
 const t=transSvd.solve(new Matrix(b)),X=new Matrix4().compose(new Vector3(t.get(0,0),t.get(1,0),t.get(2,0)),q,new Vector3(1,1,1));
 const Y=rigidMean(fit.map(o=>o.G.clone().multiply(X).multiply(o.C)));
 const residuals=observations.map(o=>({...error(o.G.clone().multiply(X).multiply(o.C),Y),role:o.role}));
 const stats=role=>{const r=residuals.filter(x=>x.role===role);return{count:r.length,rmsMm:Math.sqrt(r.reduce((s,x)=>s+x.mm*x.mm,0)/r.length),maxMm:Math.max(...r.map(x=>x.mm)),rmsDeg:Math.sqrt(r.reduce((s,x)=>s+x.deg*x.deg,0)/r.length),maxDeg:Math.max(...r.map(x=>x.deg))};};
 return {mode,transform:matrixPose(X),reference:matrixPose(Y),fit:stats('fit'),check:stats('check'),residuals,excitation:s[2]/s[0]};
}
export function qualityPassed(result,maxMm,maxDeg){return Number.isFinite(maxMm)&&maxMm>0&&Number.isFinite(maxDeg)&&maxDeg>0&&result.fit.maxMm<=maxMm&&result.check.maxMm<=maxMm&&result.fit.maxDeg<=maxDeg&&result.check.maxDeg<=maxDeg;}
export function cameraInBase(calibration,robotPose){const X=poseMatrix(calibration.transform);return calibration.mode==='eye-in-hand'?poseMatrix(robotPose).multiply(X):X;}
export function localize3D(calibration,robotPose,cameraObject){const object=poseMatrix(cameraObject);if(cameraObject[2]<=0)throw new Error('工件必须位于相机光学坐标 +Z 前方');return matrixPose(cameraInBase(calibration,robotPose).multiply(object));}
export function localizePlane(calibration,robotPose,pixel,intrinsics,zMm,yawDeg=0){
 const {fx,fy,cx,cy,k1=0,k2=0,p1=0,p2=0,k3=0,width,height}=intrinsics;
 if(![fx,fy,cx,cy,k1,k2,p1,p2,k3,width,height,zMm,yawDeg,...pixel].every(Number.isFinite)||fx<=0||fy<=0||width<1||height<1||pixel[0]<0||pixel[0]>=width||pixel[1]<0||pixel[1]>=height)throw new Error('相机内参或像素坐标无效');
 const xd=(pixel[0]-cx)/fx,yd=(pixel[1]-cy)/fy;let x=xd,y=yd;
 for(let i=0;i<30;i++){const r2=x*x+y*y,rad=1+k1*r2+k2*r2*r2+k3*r2*r2*r2;if(!Number.isFinite(rad)||Math.abs(rad)<1e-8)throw new Error('畸变反算失败');const dx=2*p1*x*y+p2*(r2+2*x*x),dy=p1*(r2+2*y*y)+2*p2*x*y;x=(xd-dx)/rad;y=(yd-dy)/rad;}
 const r2=x*x+y*y,rad=1+k1*r2+k2*r2*r2+k3*r2*r2*r2;if(Math.hypot((x*rad+2*p1*x*y+p2*(r2+2*x*x)-xd)*fx,(y*rad+p1*(r2+2*y*y)+2*p2*x*y-yd)*fy)>.1)throw new Error('畸变反算不收敛');
 const C=cameraInBase(calibration,robotPose),origin=pos(C),direction=new Vector3(x,y,1).transformDirection(C);if(Math.abs(direction.z)<1e-7)throw new Error('视线与工作平面平行');
 const distance=(zMm/1000-origin.z)/direction.z;if(!Number.isFinite(distance)||distance<=0||distance>20)throw new Error('工作平面位于相机后方或超出有效范围');
 const p=origin.addScaledVector(direction,distance);return [...p.toArray().map(v=>v*1000),0,0,yawDeg];
}
export function planGrasp(model,seed,objectPose,objectTcp,flangeTcp,approachMm=50,speed=20){
 if(!Number.isFinite(approachMm)||approachMm<5||approachMm>300)throw new Error('接近距离应为 5–300 mm');
 const grasp=poseMatrix(objectPose).multiply(poseMatrix(objectTcp));
 const approach=grasp.clone().multiply(new Matrix4().makeTranslation(0,0,-approachMm/1000));
 const invTcp=poseMatrix(flangeTcp).invert(),targets=[approach,grasp,approach].map(m=>m.clone().multiply(invTcp));
 let q=[...seed];const nodes=[],paths=[];
 for(let i=0;i<targets.length;i++){const target=targets[i],next=inverse(pos(target),quat(target),q,300,model);if(!next)throw new Error(['接近点','抓取点','撤离点'][i]+'不可达，请调整姿态或工具参数');paths.push(planMotion(q,next,i===0?'movej':'movel',speed,model));nodes.push({name:['视觉接近','视觉抓取','视觉撤离'][i],q:next,flange:matrixPose(target)});q=next;}
 return {nodes,paths,tcpTargets:[approach,grasp,approach].map(matrixPose),duration:paths.reduce((s,p)=>s+p.duration,0)};
}
export function syntheticSamples(mode){const X=poseMatrix(mode==='eye-in-hand'?[35,-20,80,178,-12,17]:[500,100,900,170,8,-25]),Y=poseMatrix(mode==='eye-in-hand'?[450,50,100,10,4,-10]:[0,0,160,0,0,0]);return Array.from({length:14},(_,i)=>{const G=poseMatrix([250+80*Math.sin(i),-150+60*Math.cos(i*.7),450+50*Math.sin(i*.4),25*Math.sin(i*.8),35*Math.cos(i*.6),i*9-40]);const C=mode==='eye-in-hand'?X.clone().invert().multiply(G.clone().invert()).multiply(Y):X.clone().invert().multiply(G).multiply(Y);return {robot:matrixPose(G),target:matrixPose(C),role:i<10?'fit':'check'};});}
export function detectColorBlob(data,width,height,color,tolerance,minArea=80){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>16000000||data.length!==width*height*4||color.length!==3||!color.every(v=>Number.isFinite(v)&&v>=0&&v<=255)||!Number.isFinite(tolerance)||tolerance<1||tolerance>200||!Number.isInteger(minArea)||minArea<5)throw new Error('颜色识别参数或图像无效');
 const count=width*height,mask=new Uint8Array(count),queue=new Int32Array(count);for(let i=0;i<count;i++)if(data[i*4+3]>0&&Math.hypot(data[i*4]-color[0],data[i*4+1]-color[1],data[i*4+2]-color[2])<=tolerance)mask[i]=1;
 const components=[];for(let start=0;start<count;start++){if(!mask[start])continue;let head=0,tail=1,sx=0,sy=0,sxx=0,syy=0,sxy=0,border=false;queue[0]=start;mask[start]=0;while(head<tail){const p=queue[head++],x=p%width,y=Math.floor(p/width);sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;if(x===0||y===0||x===width-1||y===height-1)border=true;for(const next of [x>0?p-1:-1,x<width-1?p+1:-1,y>0?p-width:-1,y<height-1?p+width:-1])if(next>=0&&mask[next]){mask[next]=0;queue[tail++]=next;}}
 if(tail>=minArea){const x=sx/tail,y=sy/tail,xx=sxx/tail-x*x,yy=syy/tail-y*y,xy=sxy/tail-x*y,disc=Math.hypot(xx-yy,2*xy),major=(xx+yy+disc)/2,minor=(xx+yy-disc)/2;components.push({u:x,v:y,area:tail,angle:.5*Math.atan2(2*xy,xx-yy),elongation:major/Math.max(minor,1e-6),border});}}
 components.sort((a,b)=>b.area-a.area);if(!components.length)throw new Error('未检测到符合颜色及面积条件的工件');const largest=components[0];if(largest.border)throw new Error('目标接触图像边界，可能被截断或选中了背景');if(components[1]&&components[1].area>largest.area*.5)throw new Error('检测到多个相近大小的目标，请缩小视野或调整颜色条件');return {...largest,candidates:components.length};
}
