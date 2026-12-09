import definitions from './robot-models.json' with { type: 'json' };
definitions['huiling:ZARM1832']={id:'huiling:ZARM1832',label:'慧灵 ZARM1832',revision:'zarm1832-sdk29-v1',kind:'step',live:true,home:[0,0,0,0],joints:[],links:[],assembly:'./models/huiling-zarm1832/assembly.json',sourceNote:'用户 STEP 装配按关节分组，姿态由实机反馈驱动；Z 安装高度需单独配准，R 外形零向待核验。',sourceUrl:''};
export const brands = [
  {id:'huiling',name:'慧灵 HUILING',models:['ZARM1832']},
  { id: 'fairino', name: '法奥 FAIRINO', models: ['FR3', 'FR5', 'FR10', 'FR16', 'FR20', 'FR30'] },
  { id: 'dobot', name: '越疆 DOBOT', models: ['NOVA2', 'NOVA5'] },
  { id: 'cgxi', name: '长广溪 CGXI', models: ['G3', 'G4', 'G6', 'G9', 'G12', 'G18', 'G20', 'G30'] },
  { id: 'igus', name: 'igus', models: ['REBEL'] }
];
export const models = brands.flatMap(b => b.models.map(model => ({ id: `${b.id}:${model}`, model, brand: b.name, available:!!definitions[`${b.id}:${model}`], verified: false })));
export function getModel(id='fairino:FR5') { const model=definitions[id];if(!model)throw new Error('该型号尚未接入真实模型');return model; }
export const HOME = getModel().home;
export const LIMITS = getModel().joints.map(j=>j.limits);
