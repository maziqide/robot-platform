import fs from 'node:fs/promises';
import {Box3,Vector3,Matrix4} from 'three';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {forward} from '../src/kinematics.js';
import {getModel} from '../src/catalog.js';
const cad=JSON.parse(await fs.readFile('research/fr20-step.json','utf8')),model=getModel('fairino:FR20');
const maps=[[0],[1,7],[2,8,9,13],[3,10,14],[4,12],[5,11],[6]];
const registration=new Matrix4().set(-1,0,0,0,0,0,1,0,0,1,0,0,0,0,0,1);
const actual=maps.map(indices=>{const box=new Box3(),v=new Vector3();for(const index of indices)for(const meshIndex of cad.root.children[0].children[index].meshes){const arr=cad.meshes[meshIndex].attributes.position.array;for(let i=0;i<arr.length;i+=3)box.expandByPoint(v.fromArray(arr,i).applyMatrix4(registration));}return box;});
const geometries=[];for(const l of model.links){const b=await fs.readFile('public/'+l.visuals[0].url.replace('./',''));geometries.push(new STLLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)));}
const scores=[];for(let angle=-180;angle<=180;angle+=5){const f=forward([angle,0,0,0,0,0],model);let error=0;for(let i=0;i<7;i++){const g=geometries[i].clone().applyMatrix4(f.linkMatrices[model.links[i].name]);g.computeBoundingBox();error+=g.boundingBox.min.distanceTo(actual[i].min)+g.boundingBox.max.distanceTo(actual[i].max);g.dispose();}scores.push({angle,error});}scores.sort((a,b)=>a.error-b.error);console.log(scores.slice(0,5));console.log(actual.map(b=>({min:b.min.toArray(),max:b.max.toArray()})));
const f=forward([30,0,0,0,0,0],model);const boxes=geometries.map((g,i)=>{const copy=g.clone().applyMatrix4(f.linkMatrices[model.links[i].name]);copy.computeBoundingBox();return copy.boundingBox;});
for(let i=7;i<15;i++){const part=cad.root.children[0].children[i];const p=new Vector3(),scores=boxes.map(()=>0);let count=0;for(const index of part.meshes){const a=cad.meshes[index].attributes.position.array;for(let j=0;j<a.length;j+=30){p.fromArray(a,j).applyMatrix4(registration);boxes.forEach((b,k)=>scores[k]+=b.distanceToPoint(p));count++;}}console.log('extra',i,part.name,scores.map(s=>+(s/count).toFixed(6)));}
