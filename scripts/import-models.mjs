import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DOMParser } from '@xmldom/xmldom';
import { BufferGeometry, Float32BufferAttribute, Mesh, Matrix4, Euler } from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
const output='public/models',definitions={},manifest=[];
const hash=b=>createHash('sha256').update(b).digest('hex');
const vec=(value,fallback=[0,0,0])=>value?value.trim().split(/\s+/).map(Number):fallback;
const first=(node,tag)=>Array.from(node.childNodes).find(x=>x.nodeName===tag);
const origin=node=>({xyz:vec(node?.getAttribute('xyz')),rpy:vec(node?.getAttribute('rpy'))});
const write=async(file,bytes)=>{await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes);};
const fairRoot='research/fairino-upstream/frcobot_ros2-main';
const tree=JSON.parse(await fs.readFile('research/fairino-tree.json','utf8'));
const html=await fs.readFile('research/fairino-geometry.html','utf8');
const dh={};
for(const match of html.matchAll(/<strong>表格 [^<]*? (FR(?:3|5|10|16|20|30)) 协作机器人DH参数表<\/strong>[\s\S]*?<table[\s\S]*?<\/table>/g)){
 const rows=[...match[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].slice(1);
 dh[match[1]]=rows.map(r=>[...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c=>c[1].replace(/<[^>]*>/g,'').trim())).map(r=>({a:Number(r[2])/1000,d:Number(r[3])/1000,alpha:r[4]==='π/2'?Math.PI/2:r[4]==='-π/2'?-Math.PI/2:0}));
}
for(const n of [3,5,10,16,20,30]){
 const id=`fairino:FR${n}`,folder=`fairino-fr${n}-v6`,relative=`fairino_description/urdf/fairino${n}_v6.urdf`,bytes=await fs.readFile(`${fairRoot}/${relative}`);
 if(tree.tree.find(t=>t.path===relative)?.sha!==createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'))throw new Error('Upstream URDF hash mismatch');
 const robot=new DOMParser().parseFromString(bytes.toString('utf8'),'text/xml').documentElement;
 const links=[];
 for(const link of Array.from(robot.childNodes).filter(n=>n.nodeName==='link')){
  const visuals=[];
  for(const v of Array.from(link.childNodes).filter(n=>n.nodeName==='visual')){
   const mesh=v.getElementsByTagName('mesh')[0],sourcePath=mesh.getAttribute('filename').replace('package://',''),file=path.basename(sourcePath),data=await fs.readFile(`${fairRoot}/${sourcePath}`);
   const gitsha=createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
   if(tree.tree.find(t=>t.path===sourcePath)?.sha!==gitsha)throw new Error('Upstream mesh hash mismatch: '+sourcePath);
   await write(`${output}/${folder}/${file}`,data);
   visuals.push({...origin(first(v,'origin')),url:`./models/${folder}/${file}`,scale:vec(mesh.getAttribute('scale'),[1,1,1]),color:vec(v.getElementsByTagName('color')[0]?.getAttribute('rgba'),[.8,.82,.85,1]),sha256:hash(data)});
  }
  links.push({name:link.getAttribute('name'),visuals});
 }
 const joints=Array.from(robot.childNodes).filter(n=>n.nodeName==='joint').map(j=>({name:j.getAttribute('name'),type:j.getAttribute('type'),parent:first(j,'parent').getAttribute('link'),child:first(j,'child').getAttribute('link'),...origin(first(j,'origin')),axis:vec(first(j,'axis')?.getAttribute('xyz'),[0,0,1]),limits:[Number(first(j,'limit').getAttribute('lower'))*180/Math.PI,Number(first(j,'limit').getAttribute('upper'))*180/Math.PI]}));
 const sourceUrl=`https://github.com/FAIR-INNOVATION/frcobot_ros2/tree/${tree.sha}/fairino_description`;
 definitions[id]={id,revision:`${folder}-${hash(bytes).slice(0,12)}-flange1`,label:`FR${n} · V6`,kind:'urdf',home:[0,-60,90,-120,-90,0],root:'base_link',links,joints,tool:{link:joints.at(-1).child,xyz:[0,0,dh[`FR${n}`][5].d],rpy:[0,0,0]},sourceUrl,sourceNote:'官方 ROS2 URDF / STL；末端法兰偏置采用官方 DH 表',calibrated:false,dh:dh[`FR${n}`]};
 await write(`${output}/${folder}/source.urdf`,bytes);
 manifest.push({id,revision:definitions[id].revision,upstreamTree:tree.sha,sourceUrl,urdfSha256:hash(bytes),geometry:'Original vendor STL; no rescaling or substitution',flangeOffset:definitions[id].tool.xyz,notes:'URDF ends at J6 axis frame. Fixed flange translation added from official DH d6; STL wrist3 extends to this flange.'});
}
for(const n of [2,5]){
 const id=`dobot:NOVA${n}`,folder=`nova${n}-simbox`,stepBytes=await fs.readFile(`research/nova${n}-simbox.stp`),cad=JSON.parse(await fs.readFile(`research/nova${n}-step.json`,'utf8'));
 if(cad.meshes.length!==7)throw new Error('Expected seven distinct CAD links');
 const [d1,a2,a3,d4,d5,d6]=n===2?[.2234,.28,.225,.1175,.12,.088]:[.24,.4,.33,.135,.12,.088];
 const positions=[[0,0,0],[0,0,d1],[0,0,d1+a2],[0,-d4,d1+a2+a3],[0,-d4,d1+a2+a3+d5],[0,-d4-d6,d1+a2+a3+d5]];
 const axes=[[0,0,1],[0,-1,0],[0,-1,0],[0,-1,0],[0,0,1],[0,-1,0]];
 const jointLimits=[360,180,n===2?156:160,360,360,360];
 // STEP NOVA2 mounting frame: (0,-2,-5.4) mm, cable along -Y.
 // Normalize to manual user frame (cable +Y, mounting plane Z=0).
 const registration=n===2?new Matrix4().makeRotationZ(Math.PI).multiply(new Matrix4().makeTranslation(0,.002,.0054)):new Matrix4();
 const joints=positions.map((p,i)=>({name:`J${i+1}`,type:'revolute',parent:i===0?'base':`link${i}`,child:`link${i+1}`,xyz:p.map((v,k)=>v-(i?positions[i-1][k]:0)),rpy:[0,0,0],axis:axes[i],limits:[-jointLimits[i],jointLimits[i]]}));
 const links=[];
 for(let i=0;i<7;i++){
  const m=cad.meshes[i],g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(m.attributes.position.array,3));g.setIndex(m.index.array);g.applyMatrix4(registration);
  if(i)g.applyMatrix4(new Matrix4().makeTranslation(...positions[i-1].map(v=>-v)));
  g.computeVertexNormals();const binary=new STLExporter().parse(new Mesh(g),{binary:true});const data=Buffer.from(binary.buffer,binary.byteOffset,binary.byteLength),file=`${i===0?'base':`link${i}`}.stl`;
  await write(`${output}/${folder}/${file}`,data);
  links.push({name:i===0?'base':`link${i}`,sourcePart:m.name,visuals:[{xyz:[0,0,0],rpy:[0,0,0],scale:[1,1,1],url:`./models/${folder}/${file}`,color:m.color||[.88,.85,.78,1],sha256:hash(data)}]});
 }
 const sourceUrl=`https://dobot-cloud-1256299428.cos.ap-guangzhou.myqcloud.com/pro/20260627/${n===2?'NOVA2':'NOVA_5'}.stp`;
 definitions[id]={id,revision:`${folder}-${hash(stepBytes).slice(0,12)}-frames1`,label:`NOVA${n} · 新款 SimBOX`,kind:'step',home:[0,-25,-55,30,45,0],root:'base',links,joints,tool:{link:'link6',xyz:[0,0,0],rpy:[-Math.PI/2,0,Math.PI]},sourceUrl,sourceNote:'官方新款 STEP；V2.2 硬件手册尺寸、零位与限位；关节正方向待实机复核',calibrated:false,registration:registration.toArray(),nominal:{d1,a2,a3,d4,d5,d6}};
 manifest.push({id,revision:definitions[id].revision,sourceUrl,stepSha256:hash(stepBytes),registration:registration.toArray(),registrationEvidence:n===2?'CAD cylinder centers: J1 XY=(0,-2), J2 Z=218, J3 Z=498, J4 Z=723, J5 Y=115.5, J6 Z=843 mm. Manual: d1=223.4, a2=280, a3=225, d4=117.5, d5=120, d6=88 mm. Apply translation (0,+2,+5.4) mm then Rz(pi).':'CAD joint centers J2 Z=240, J3 Z=640, J4 Z=970, J5 Y=-135, J6 Z=1090 mm match manual.',manual:'DOBOT 新款 Nova 系列硬件使用手册 V2.2 (2026-07-17), printed pages 15–16, 21, 27, 52',tessellation:{linearDeflectionMeters:.0003,angularDeflectionRadians:.3},notes:'Original seven-part STEP tessellation, rigid frame registration only; no stretch. Controller joint signs / TCP orientation still require real device comparison.'});
}
await write('src/robot-models.json',JSON.stringify(definitions,null,2));
await write(`${output}/sources.json`,JSON.stringify(manifest,null,2));
console.log('Imported',Object.keys(definitions).length,'real geometry models');
