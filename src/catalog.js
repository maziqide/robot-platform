import definitions from './robot-models.json' with { type: 'json' };
export const brands = [
  { id: 'fairino', name: '法奥 FAIRINO', models: ['FR3', 'FR5', 'FR10', 'FR16', 'FR20', 'FR30'] },
  { id: 'dobot', name: '越疆 DOBOT', models: ['NOVA2', 'NOVA5'] },
  { id: 'cgxi', name: '长广溪 CGXI', models: ['G3', 'G4', 'G6', 'G9', 'G12', 'G18', 'G20', 'G30'] },
  { id: 'igus', name: 'igus', models: ['REBEL'] }
];
export const models = brands.flatMap(b => b.models.map(model => ({ id: `${b.id}:${model}`, model, brand: b.name, available:!!definitions[`${b.id}:${model}`], verified: false })));
export function getModel(id='fairino:FR5') { const model=definitions[id];if(!model)throw new Error('该型号尚未接入真实模型');return model; }
export const HOME = getModel().home;
export const LIMITS = getModel().joints.map(j=>j.limits);
