import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Matrix4,Vector3} from 'three';
const bytes=await fs.readFile('public/models/huiling-zarm1832/assembly.json');const data=JSON.parse(bytes);
const vertex=(mesh,i)=>new Vector3().fromArray(mesh.position,i*3);
let largest=0,normal;
const base=data.meshes[13];
for(let i=0;i<base.index.length;i+=3){const a=vertex(base,base.index[i]),b=vertex(base,base.index[i+1]),c=vertex(base,base.index[i+2]);const n=b.sub(a).cross(c.sub(a));if(n.lengthSq()>largest){largest=n.lengthSq();normal=n.normalize();}}
if(normal.z<0)normal.negate();const tilt=Math.atan2(normal.y,normal.z),upright=new Matrix4().makeRotationX(tilt);
const points=i=>Array.from({length:data.meshes[i].position.length/3},(_,k)=>vertex(data.meshes[i],k).applyMatrix4(upright));
function center(i){
 const vs=points(i),low=new Vector3(Infinity,Infinity,Infinity),high=new Vector3(-Infinity,-Infinity,-Infinity);vs.forEach(p=>{low.min(p);high.max(p);});const origin=low.clone().add(high).multiplyScalar(.5);
 const radius=Math.max(...vs.map(p=>Math.hypot(p.x-origin.x,p.y-origin.y)));const outer=vs.filter(p=>Math.hypot(p.x-origin.x,p.y-origin.y)>radius-.00015);
 const a=Array.from({length:3},()=>[0,0,0,0]);
 for(const p of outer){const x=p.x-origin.x,y=p.y-origin.y,row=[2*x,2*y,1],b=x*x+y*y;for(let j=0;j<3;j++){for(let k=0;k<3;k++)a[j][k]+=row[j]*row[k];a[j][3]+=row[j]*b;}}
 for(let j=0;j<3;j++){let pivot=j;for(let k=j+1;k<3;k++)if(Math.abs(a[k][j])>Math.abs(a[pivot][j]))pivot=k;[a[j],a[pivot]]=[a[pivot],a[j]];const d=a[j][j];if(Math.abs(d)<1e-12)throw Error('Circle fit singular');for(let k=j;k<4;k++)a[j][k]/=d;for(let r=0;r<3;r++)if(r!==j){const f=a[r][j];for(let k=j;k<4;k++)a[r][k]-=f*a[j][k];}}
 return origin.add(new Vector3(a[0][3],a[1][3],0));
}
const shoulder=center(30),elbow=center(25),wrist=center(22),ground=Math.min(...points(13).map(p=>p.z));
const norm=new Matrix4().makeRotationZ(Math.PI).multiply(new Matrix4().makeTranslation(-shoulder.x,-shoulder.y,-ground)).multiply(upright);
const toNormalized=p=>new Vector3(-(p.x-shoulder.x),-(p.y-shoulder.y),p.z-ground);
const s=toNormalized(shoulder),e=toNormalized(elbow),w=toNormalized(wrist);
const l1=Math.hypot(e.x-s.x,e.y-s.y),l2=Math.hypot(w.x-e.x,w.y-e.y);
if(Math.abs(l1-.16)>.0001||Math.abs(l2-.16)>.0001)throw Error('Unexpected link lengths');
const rig={version:1,assemblySha256:createHash('sha256').update(bytes).digest('hex'),normalization:norm.toArray(),sourceTiltDeg:tilt*180/Math.PI,sourcePivots:{shoulder:s.toArray(),elbow:e.toArray(),wrist:w.toArray()},flangeBottom:Math.min(...points(22).map(p=>p.z))-ground,lengths:[l1,l2],sourceAngles:[Math.atan2(e.y-s.y,e.x-s.x),Math.atan2(w.y-e.y,w.x-e.x)],groups:{base:Array.from({length:13},(_,i)=>i+5),carriage:[0,1,2,3,4],upper:[26,27,28,29,30,31,32],forearm:[18,19,20,21,24,25],wrist:[22,23]},notes:'Groups recovered from original STEP assembly tree. Vertical axes and 160 mm links registered from CAD geometry. Z absolute height needs a measured flange-height reference. R mesh zero direction is nominal; the feedback axes marker is authoritative.'};
await fs.writeFile('public/models/huiling-zarm1832/rig.json',JSON.stringify(rig,null,2));console.log(JSON.stringify({lengths:rig.lengths,tilt:rig.sourceTiltDeg,pivots:rig.sourcePivots,flangeBottom:rig.flangeBottom}));
