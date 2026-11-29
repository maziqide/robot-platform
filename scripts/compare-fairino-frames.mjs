import fs from 'node:fs/promises';
import {Box3,Vector3,Matrix4} from 'three';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {forward} from '../src/kinematics.js';
const definitions=JSON.parse(await fs.readFile('src/robot-models.json','utf8'));
const permutations=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
for(const n of [3,5,10,16,20,30]){
 const cad=JSON.parse(await fs.readFile(`research/fr${n}-step.json`,'utf8')),m=definitions[`fairino:FR${n}`],zero=forward([0,0,0,0,0,0],m),old=[];
 for(const l of m.links){const v=l.visuals[0],b=await fs.readFile('public/'+v.url.replace('./','')),g=new STLLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));g.applyMatrix4(zero.linkMatrices[l.name]);g.computeBoundingBox();old.push(g.boundingBox);}
 const candidates=[];
 for(const perm of permutations)for(const sx of [-1,1])for(const sy of [-1,1])for(const sz of [-1,1]){
  const a=new Matrix4();a.elements.fill(0);a.elements[15]=1;[sx,sy,sz].forEach((s,i)=>a.elements[perm[i]*4+i]=s);if(a.determinant()<0)continue;
  const boxes=cad.root.children[0].children.slice(0,7).map(p=>{const box=new Box3(),v=new Vector3();for(const index of p.meshes){const arr=cad.meshes[index].attributes.position.array;for(let i=0;i<arr.length;i+=3)box.expandByPoint(v.fromArray(arr,i).applyMatrix4(a));}return box;});
  const offset=old[0].getCenter(new Vector3()).sub(boxes[0].getCenter(new Vector3()));let error=0;boxes.forEach((b,i)=>{b.translate(offset);error+=b.min.distanceTo(old[i].min)+b.max.distanceTo(old[i].max);});a.setPosition(offset);candidates.push({error,matrix:a.toArray(),boxes:boxes.map(b=>({min:b.min.toArray(),max:b.max.toArray()}))});
 }
 candidates.sort((a,b)=>a.error-b.error);console.log('FR'+n,JSON.stringify(candidates.slice(0,2)));await fs.writeFile(`research/fr${n}-registration.json`,JSON.stringify(candidates[0],null,2));
}
