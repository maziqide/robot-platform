import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {Vector3,Matrix4} from 'three';
import {huilingDisplayPose,heightCalibration,validDisplayCalibration} from '../src/huiling-model.js';
const bytes=fs.readFileSync('public/models/huiling-zarm1832/assembly.json'),rig=JSON.parse(fs.readFileSync('public/models/huiling-zarm1832/rig.json'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const feedback=(a,b,z=-80,r=20)=>({angle1:a,angle2:b,z,r,x:160*(Math.cos(a*Math.PI/180)+Math.cos((a+b)*Math.PI/180)),y:160*(Math.sin(a*Math.PI/180)+Math.sin((a+b)*Math.PI/180))});
test('rig matches assembly, complete unique groups and level mounting plane',()=>{
 assert.equal(createHash('sha256').update(bytes).digest('hex'),rig.assemblySha256);
 assert.deepEqual(Object.values(rig.groups).flat().sort((a,b)=>a-b),Array.from({length:33},(_,i)=>i));
 const mesh=JSON.parse(bytes).meshes[13],m=new Matrix4().fromArray(rig.normalization),zs=[];
 for(let i=0;i<mesh.position.length;i+=3)zs.push(new Vector3().fromArray(mesh.position,i).applyMatrix4(m).z);
 close(Math.min(...zs),0);rig.lengths.forEach(l=>close(l,.16));
});
test('joint pivots remain connected for varied angles and Z',()=>{
 for(const [a,b] of [[0,0],[30,-60],[-90,120],[140,-110]]){
 const e=feedback(a,b,-100),p=huilingDisplayPose(rig,e,{},-80);assert.ok(p.valid);
 const j=new Vector3(...rig.sourcePivots.elbow),w=new Vector3(...rig.sourcePivots.wrist);
 assert.ok(j.clone().applyMatrix4(p.matrices.upper).distanceTo(j.clone().applyMatrix4(p.matrices.forearm))<1e-8);
 assert.ok(w.clone().applyMatrix4(p.matrices.forearm).distanceTo(w.clone().applyMatrix4(p.matrices.wrist))<1e-8);
 const end=w.clone().applyMatrix4(p.matrices.wrist);close(end.x,e.x/1000);close(end.y,e.y/1000);close(p.heightMm,rig.flangeBottom*1000-20);
 }
});
test('height calibration only affects display; R keeps wrist center fixed',()=>{
 const e=feedback(30,-60),original={...e},c=heightCalibration(-80,72),p=huilingDisplayPose(rig,e,c);
 close(p.heightMm,72);close(huilingDisplayPose(rig,{...e,z:-75},c).heightMm,77);assert.deepEqual(e,original);
 const q=huilingDisplayPose(rig,{...e,r:100},c),w=new Vector3(...rig.sourcePivots.wrist);
 close(w.clone().applyMatrix4(p.matrices.wrist).distanceTo(w.clone().applyMatrix4(q.matrices.wrist)),0);
 close(q.radians-p.radians,80*Math.PI/180);assert.deepEqual(validDisplayCalibration({zZeroHeightMm:NaN}),{});assert.throws(()=>heightCalibration(-80,-1));
});
test('missing, nonfinite and inconsistent feedback cannot drive model',()=>{
 for(const e of [null,{...feedback(0,0),z:NaN},{...feedback(0,0),x:200}])assert.equal(huilingDisplayPose(rig,e).valid,false);
});
