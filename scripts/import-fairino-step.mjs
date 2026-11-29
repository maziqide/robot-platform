import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {BufferGeometry,Float32BufferAttribute,Mesh,Matrix4,Vector3} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {forward} from '../src/kinematics.js';
const hash=b=>createHash('sha256').update(b).digest('hex');
const definitions=JSON.parse(await fs.readFile('src/robot-models.json','utf8'));
const manifest=JSON.parse(await fs.readFile('public/models/sources.json','utf8'));
const comparison=[];
for(const n of [3,5,10,16,20,30]){
 const id=`fairino:FR${n}`,model=definitions[id],folder=`fairino-fr${n}-v6-step`;
 const cad=JSON.parse(await fs.readFile(`research/fr${n}-step.json`,'utf8'));
 const bytes=await fs.readFile(`research/fairino-step-v6/FRCobots-V6.0 STEP Models/FR${n}-V6.0 Model.STEP`);
 const assembly=cad.root.children[0];if(assembly.children.length!==(n===20?15:7))throw new Error('Unexpected assembly parts '+id);
 const registration=n===3||n===20?new Matrix4().set(-1,0,0,0,0,0,1,0,0,1,0,0,0,0,0,1):new Matrix4().makeRotationX(Math.PI/2);
 const referenceQ=[n===20?30:0,0,0,0,0,0];
 const zero=forward(referenceQ,model),links=[];
 const partMap=n===20?[[0],[1,7],[2,8,9,13],[3,10,14],[4,12],[5,11],[6]]:[[0],[1],[2],[3],[4],[5],[6]];
 await fs.mkdir(`public/models/${folder}`,{recursive:true});
 for(let i=0;i<7;i++){
  const parts=partMap[i].map(index=>assembly.children[index]),part={name:parts.map(p=>p.name).join(' + '),meshes:parts.flatMap(p=>p.meshes)},link=model.links[i];
  const local=zero.linkMatrices[link.name].clone().invert().multiply(registration);
  const geometries=part.meshes.map(index=>{const m=cad.meshes[index],g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(m.attributes.position.array,3));g.setIndex(m.index.array);g.applyMatrix4(local);g.computeVertexNormals();return g.toNonIndexed();});
  const geometry=mergeGeometries(geometries);geometry.computeBoundingBox();
  const binary=new STLExporter().parse(new Mesh(geometry),{binary:true}),data=Buffer.from(binary.buffer,binary.byteOffset,binary.byteLength),file=`link${i}.stl`;
  // Record old/new shape bounds for review; source CAD is authoritative for visuals.
  const oldBytes=await fs.readFile('public/'+link.visuals[0].url.replace('./',''));const old=new STLLoader().parse(oldBytes.buffer.slice(oldBytes.byteOffset,oldBytes.byteOffset+oldBytes.byteLength));old.computeBoundingBox();
  comparison.push({model:id,link:link.name,sourcePart:part.name,bodies:part.meshes.length,oldMin:old.boundingBox.min.toArray(),oldMax:old.boundingBox.max.toArray(),stepMin:geometry.boundingBox.min.toArray(),stepMax:geometry.boundingBox.max.toArray()});
  await fs.writeFile(`public/models/${folder}/${file}`,data);
  links.push({name:link.name,sourcePart:part.name,sourceBodies:part.meshes.length,visuals:[{xyz:[0,0,0],rpy:[0,0,0],scale:[1,1,1],color:[.83,.86,.89,1],url:`./models/${folder}/${file}`,sha256:hash(data)}]});
 }
 const sourceUrl='https://fairino-doc-zhs.readthedocs.io/latest/_downloads/49cdf31534d0899683fd176e86a223d1/FRCobots-V6.0%20STEP%20Models.zip';
 const previous=manifest.find(m=>m.id===id);
 Object.assign(model,{kind:'step',family:'fairino',revision:`${folder}-${hash(bytes).slice(0,12)}-frames1`,links,sourceUrl,sourceNote:'官网 V6 STEP 完整装配；URDF 关节轴线与官方 DH 法兰；待实机标定',cadRegistration:registration.toArray(),cadReferenceQ:referenceQ,partMap});
 manifest[manifest.findIndex(m=>m.id===id)]={id,revision:model.revision,sourceUrl,archiveFile:`FR${n}-V6.0 Model.STEP`,stepSha256:hash(bytes),kinematicSource:previous.kinematicSource||previous.sourceUrl,urdfSha256:previous.urdfSha256,registration:registration.toArray(),cadReferenceQ:referenceQ,partMap,parts:links.map(l=>({name:l.name,sourcePart:l.sourcePart,bodies:l.sourceBodies})),tessellation:{linearDeflectionMeters:.0002,angularDeflectionRadians:.2},notes:'All source bodies retained. FR3/20: CAD X→-X,Y→Z,Z→Y; others: CAD X→X,Y→Z,Z→-Y. FR20 is exported at J1=30 degrees, other joints zero. Link-local binding is inverse reference-pose URDF transform. Extra FR20 motor covers/fasteners attach to their host link; no deformation.'};
 console.log('Imported STEP',id,cad.meshes.length,'bodies');
}
await fs.writeFile('src/robot-models.json',JSON.stringify(definitions,null,2));
await fs.writeFile('public/models/sources.json',JSON.stringify(manifest,null,2));
await fs.writeFile('research/fairino-step-comparison.json',JSON.stringify(comparison,null,2));
