import { models,getModel } from './catalog.js';
import { validJoints } from './kinematics.js';
export const STORAGE_KEY='robot-studio-project-v2';
export function validateProject(raw) {
  if(raw?.schemaVersion===1)throw new Error('旧项目使用通用演示几何，不能直接用于真实模型；请在新模型下重新记录点位');
  if(!raw||raw.schemaVersion!==2)throw new Error('不支持的项目版本');
  if(!models.some(m=>m.id===raw.modelId))throw new Error('未知机器人型号');
  const model=getModel(raw.modelId);
  if(raw.geometry!==model.revision)throw new Error('项目模型版本与当前模型不一致，禁止套用点位');
  if(typeof raw.name!=='string'||raw.name.trim().length<1||raw.name.length>80)throw new Error('项目名称应为 1–80 字');
  if(!Array.isArray(raw.points)||raw.points.length>500)throw new Error('点位数量不可超过 500');
  if(model.live&&raw.deviceCard!==110)throw Error('慧灵点位须绑定控制卡 110');
  const ids=new Set();
  for(const p of raw.points) {
    if(!p||typeof p.id!=='string'||!/^[\w-]{1,80}$/.test(p.id)||ids.has(p.id)||typeof p.name!=='string'||p.name.length>60||!p.name.trim()||!validJoints(p.q,model))throw new Error('点位数据无效或超出关节限位');
    if(model.live&&(!Array.isArray(p.pose)||p.pose.length!==4||!p.pose.every(Number.isFinite)))throw Error('实机点位缺少 XYZR');
    ids.add(p.id);
  }
  if(!raw.workspace||typeof raw.workspace!=='object'||Array.isArray(raw.workspace))throw new Error('缺少积木程序');
  let count=0;
  const visit=(node,depth=0)=>{
    if(depth>80||++count>30000)throw new Error('积木程序过大或嵌套过深');
    if(node&&typeof node==='object')for(const [key,value] of Object.entries(node)) {
      if(['__proto__','constructor','prototype'].includes(key))throw new Error('项目含有不允许的字段');
      visit(value,depth+1);
    }
  };
  visit(raw.workspace);
  const allowed=new Set(['robot_movej','robot_movel','robot_wait','robot_repeat','controls_if','logic_boolean','logic_operation','logic_negate','robot_setdo','robot_di']);
  let blockCount=0;
  function checkBlock(block,depth=0) {
    if(!block||typeof block!=='object'||depth>60||++blockCount>500||!allowed.has(block.type))throw new Error('积木类型不受支持，或程序超过限制');
    if(['robot_movej','robot_movel'].includes(block.type)&&block.fields?.POINT!=='none'&&!ids.has(block.fields?.POINT))throw new Error('程序引用了不存在的点位');
    for(const input of Object.values(block.inputs||{})){if(input.block)checkBlock(input.block,depth+1);if(input.shadow)checkBlock(input.shadow,depth+1);}
    if(block.next?.block)checkBlock(block.next.block,depth+1);
  }
  if(raw.workspace.blocks){if(!Array.isArray(raw.workspace.blocks.blocks))throw new Error('积木数据格式无效');raw.workspace.blocks.blocks.forEach(b=>checkBlock(b));}
  return {...(model.live?{deviceCard:raw.deviceCard}:{}),schemaVersion:2,geometry:model.revision,modelId:raw.modelId,name:raw.name.trim(),points:raw.points.map(p=>({id:p.id,name:p.name,q:[...p.q],...(model.live?{pose:[...p.pose]}:{})})),workspace:structuredClone(raw.workspace)};
}
export function parseProject(text) { if(text.length>2000000)throw new Error('项目文件超过 2 MB');return validateProject(JSON.parse(text)); }
