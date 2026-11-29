import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {Matrix4,Vector3} from 'three';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {getModel} from '../src/catalog.js';
import {forward} from '../src/kinematics.js';
const report=[];
for(const n of [3,5,10,16,20,30]){
 const model=getModel(`fairino:FR${n}`),cad=JSON.parse(await fs.readFile(`research/fr${n}-step.json`,'utf8'));
 const registration=new Matrix4().fromArray(model.cadRegistration),f=forward(model.cadReferenceQ,model);
 let maxError=0,vertices=0;const used=[];
 for(let i=0;i<7;i++){
  const link=model.links[i],b=await fs.readFile('public/'+link.visuals[0].url.replace('./','')),g=new STLLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
  const actual=g.attributes.position,point=new Vector3(),expected=new Vector3();let index=0;
  for(const p of model.partMap[i])for(const meshIndex of cad.root.children[0].children[p].meshes){
   used.push(meshIndex);const mesh=cad.meshes[meshIndex];
   for(const v of mesh.index.array){expected.fromArray(mesh.attributes.position.array,v*3).applyMatrix4(registration);point.fromBufferAttribute(actual,index++).applyMatrix4(f.linkMatrices[link.name]);maxError=Math.max(maxError,expected.distanceTo(point));vertices++;}
  }
  assert.equal(index,actual.count,model.id+'/'+link.name+' missing triangles');g.dispose();
 }
 assert.equal(used.length,cad.meshes.length);assert.equal(new Set(used).size,cad.meshes.length);
 assert.ok(maxError<.000001,model.id+' reconstruction mismatch');
 report.push({id:model.id,bodies:used.length,vertices,maxErrorMeters:maxError,sourcePose:model.cadReferenceQ});
}
await fs.writeFile('docs/step-reconstruction-report.json',JSON.stringify(report,null,2));console.log(report);
