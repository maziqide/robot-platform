import fs from 'node:fs/promises';
import { DOMParser } from '@xmldom/xmldom';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
const pdf=await getDocument({data:new Uint8Array(await fs.readFile('research/nova-simbox-manual.pdf')),useSystemFonts:true}).promise;
let text='';for(let i=1;i<=pdf.numPages;i++){const p=await pdf.getPage(i);text+=`\nPAGE ${i}\n`+(await p.getTextContent()).items.map(x=>x.str).join(' ');}
await fs.writeFile('research/nova-simbox-manual.txt',text);
for(const n of [3,5,10,16,20,30]) {
 const xml=new DOMParser().parseFromString(await fs.readFile(`research/fairino-upstream/frcobot_ros2-main/fairino_description/urdf/fairino${n}_v6.urdf`,'utf8'),'text/xml');
 console.log('FR'+n,Array.from(xml.getElementsByTagName('joint')).map(j=>({name:j.getAttribute('name'),xyz:j.getElementsByTagName('origin')[0]?.getAttribute('xyz')})));
}
for(const name of ['base_link','shoulder_link','upperarm_link','forearm_link','wrist1_link','wrist2_link','wrist3_link']){
const b=await fs.readFile(`research/fairino-upstream/frcobot_ros2-main/fairino_description/meshes/fairino5_v6/${name}.STL`);const g=new STLLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));g.computeBoundingBox();console.log(name,g.boundingBox.min.toArray(),g.boundingBox.max.toArray());}
