import occtFactory from 'occt-import-js';
import fs from 'node:fs/promises';
const occt=await occtFactory();
for(const n of [3,5,10,16,20,30]){
 const model=occt.ReadStepFile(await fs.readFile(`research/fairino-step-v6/FRCobots-V6.0 STEP Models/FR${n}-V6.0 Model.STEP`),{linearUnit:'meter',linearDeflectionType:'absolute_value',linearDeflection:.0002,angularDeflection:.2});
 if(!model.success)throw new Error('STEP failed');
 await fs.writeFile(`research/fr${n}-step.json`,JSON.stringify(model));
 console.log('FR'+n,JSON.stringify(model.root));
 console.log(model.meshes.map((m,i)=>{const p=m.attributes.position.array,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let j=0;j<p.length;j++){min[j%3]=Math.min(min[j%3],p[j]);max[j%3]=Math.max(max[j%3],p[j]);}return {i,name:m.name,color:m.color,vertices:p.length/3,min,max};}));
}
