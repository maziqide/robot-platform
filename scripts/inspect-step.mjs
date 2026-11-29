import occtFactory from 'occt-import-js';
import fs from 'node:fs/promises';
const occt=await occtFactory();
for(const n of [2,5]){
 const model=occt.ReadStepFile(await fs.readFile(`research/nova${n}-simbox.stp`),{linearUnit:'meter',linearDeflectionType:'absolute_value',linearDeflection:.0003,angularDeflection:.3});
 if(!model.success)throw new Error('STEP failed');
 await fs.writeFile(`research/nova${n}-step.json`,JSON.stringify(model));
 console.log('NOVA'+n,JSON.stringify(model.root));
 console.log(model.meshes.map((m,i)=>{const p=m.attributes.position.array,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let j=0;j<p.length;j++){min[j%3]=Math.min(min[j%3],p[j]);max[j%3]=Math.max(max[j%3],p[j]);}return {i,name:m.name,vertices:p.length/3,min,max};}));
}
