import occtFactory from 'occt-import-js';
import fs from 'node:fs/promises';
const o=await occtFactory();const m=o.ReadStepFile(await fs.readFile('research/huiling/zarm1832.stp'),{linearUnit:'meter',linearDeflectionType:'absolute_value',linearDeflection:.0003,angularDeflection:.3});if(!m.success)throw Error('STEP failed');await fs.mkdir('public/models/huiling-zarm1832',{recursive:true});await fs.writeFile('public/models/huiling-zarm1832/assembly.json',JSON.stringify({meshes:m.meshes.map(x=>({name:x.name,position:x.attributes.position.array,index:x.index.array,color:x.color}))}));console.log('Imported solids:',m.meshes.length);

await fs.writeFile('research/huiling/import-tree.json',JSON.stringify(m.root,null,2));
