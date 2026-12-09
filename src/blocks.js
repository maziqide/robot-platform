import * as Blockly from 'blockly/core';
import 'blockly/blocks';
import * as Zh from 'blockly/msg/zh-hans';
Blockly.setLocale(Zh);
let pointsProvider=()=>[];
const options=()=>pointsProvider().map(p=>[p.name,p.id]).concat([['请选择点位','none']]);
Blockly.Blocks.robot_movej={init(){this.appendDummyInput().appendField('关节运动 MoveJ →').appendField(new Blockly.FieldDropdown(options),'POINT');this.setPreviousStatement(true);this.setNextStatement(true);this.setColour('#448bdf');this.setTooltip('按关节插值移动到保存点位');}};
Blockly.Blocks.robot_movel={init(){this.appendDummyInput().appendField('直线运动 MoveL →').appendField(new Blockly.FieldDropdown(options),'POINT');this.setPreviousStatement(true);this.setNextStatement(true);this.setColour('#448bdf');this.setTooltip('TCP 位置沿直线插值，姿态采用四元数插值');}};
Blockly.defineBlocksWithJsonArray([
  {type:'robot_wait',message0:'等待 %1 秒',args0:[{type:'field_number',name:'SECONDS',value:1,min:0,max:60,precision:.1}],previousStatement:null,nextStatement:null,colour:'#ad8cdb'},
  {type:'robot_repeat',message0:'重复 %1 次',args0:[{type:'field_number',name:'COUNT',value:2,min:1,max:1000,precision:1}],message1:'执行 %1',args1:[{type:'input_statement',name:'DO'}],previousStatement:null,nextStatement:null,colour:'#ad8cdb'},
  {type:'robot_setdo',message0:'设置 DO %1 为 %2',args0:[{type:'field_dropdown',name:'CHANNEL',options:Array.from({length:8},(_,i)=>[String(i),String(i)])},{type:'field_dropdown',name:'VALUE',options:[['ON','1'],['OFF','0']]}],previousStatement:null,nextStatement:null,colour:'#d5a452'},
  {type:'robot_di',message0:'DI %1 为 ON',args0:[{type:'field_dropdown',name:'CHANNEL',options:Array.from({length:8},(_,i)=>[String(i),String(i)])}],output:'Boolean',colour:'#d5a452'}
]);
const toolbox={kind:'categoryToolbox',contents:[
  {kind:'category',name:'运动',colour:'#448bdf',contents:[{kind:'block',type:'robot_movej'},{kind:'block',type:'robot_movel'}]},
  {kind:'category',name:'逻辑',colour:'#ad8cdb',contents:[{kind:'block',type:'robot_wait'},{kind:'block',type:'robot_repeat'},{kind:'block',type:'controls_if'},{kind:'block',type:'logic_boolean'},{kind:'block',type:'logic_operation'},{kind:'block',type:'logic_negate'}]},
  {kind:'category',name:'模拟 I/O',colour:'#d5a452',contents:[{kind:'block',type:'robot_setdo'},{kind:'block',type:'robot_di'}]}
]};
const allowed=new Set(['robot_movej','robot_movel','robot_wait','robot_repeat','controls_if','logic_boolean','logic_operation','logic_negate','robot_setdo','robot_di']);
export function createEditor(container,getPoints) {
  pointsProvider=getPoints;
  const theme=Blockly.Theme.defineTheme('studio',{base:Blockly.Themes.Classic,componentStyles:{workspaceBackgroundColour:'#111923',toolboxBackgroundColour:'#151f2b',toolboxForegroundColour:'#b9c6d6',flyoutBackgroundColour:'#1c2939',flyoutForegroundColour:'#d4e0f0',flyoutOpacity:1,scrollbarColour:'#53677e',insertionMarkerColour:'#54d9b0',insertionMarkerOpacity:.4},fontStyle:{family:'Segoe UI, Microsoft YaHei, sans-serif',size:11}});
  return Blockly.inject(container,{toolbox,theme,media:'./blockly-media/',renderer:'zelos',sounds:false,trashcan:true,grid:{spacing:24,length:2,colour:'#263446',snap:true},zoom:{controls:true,wheel:true,startScale:.85,maxScale:1.3,minScale:.5},move:{scrollbars:true,drag:true,wheel:true}});
}
export function saveWorkspace(w){return Blockly.serialization.workspaces.save(w);}
export function loadWorkspace(w,state){Blockly.serialization.workspaces.load(state,w);}
export function resizeEditor(w){Blockly.svgResize(w);}
export function validateBlocks(w,points) {
  const blocks=w.getAllBlocks(false);
  if(blocks.length>500)throw new Error('积木数量不可超过 500');
  const ids=new Set(points.map(p=>p.id));
  for(const b of blocks) {
    if(!allowed.has(b.type))throw new Error('不支持的积木：'+b.type);
    if(b.disabled||!b.isEnabled())throw new Error('请删除或启用禁用的积木');
    if(b.type==='robot_movej'||b.type==='robot_movel')if(!ids.has(b.getFieldValue('POINT')))throw new Error('运动积木引用的点位不存在，请重新选择');
    if(b.type==='robot_wait'){const v=Number(b.getFieldValue('SECONDS'));if(!Number.isFinite(v)||v<0||v>60)throw new Error('等待时间无效');}
    if(b.type==='robot_repeat'){const v=Number(b.getFieldValue('COUNT'));if(!Number.isInteger(v)||v<1||v>1000)throw new Error('循环次数无效');}
    if(b.type==='controls_if')for(let i=0;i<=b.elseifCount_;i++)if(!b.getInputTargetBlock('IF'+i))throw new Error('请补全条件判断');
    if(b.type==='logic_negate'&&!b.getInputTargetBlock('BOOL'))throw new Error('请补全逻辑非条件');
    if(b.type==='logic_operation'&&(!b.getInputTargetBlock('A')||!b.getInputTargetBlock('B')))throw new Error('请补全逻辑运算条件');
  }
  const tops=w.getTopBlocks(true);
  if(tops.length!==1||!tops[0].previousConnection)throw new Error('请将指令连接为一条完整程序');
  return tops[0];
}
export function compile(w,points,sim) {
  const first=validateBlocks(w,points), pointMap=new Map(points.map(p=>[p.id,[...p.q]])), poseMap=new Map(points.map(p=>[p.id,p.pose]));
  function bool(b){
    if(!b)throw new Error('缺少逻辑条件');
    if(b.type==='logic_boolean')return b.getFieldValue('BOOL')==='TRUE';
    if(b.type==='robot_di')return sim.inputs[Number(b.getFieldValue('CHANNEL'))];
    if(b.type==='logic_negate')return !bool(b.getInputTargetBlock('BOOL'));
    if(b.type==='logic_operation')return b.getFieldValue('OP')==='AND'?(bool(b.getInputTargetBlock('A'))&&bool(b.getInputTargetBlock('B'))):(bool(b.getInputTargetBlock('A'))||bool(b.getInputTargetBlock('B')));
    throw new Error('无效逻辑表达式');
  }
  function* chain(firstBlock) {
    for(let b=firstBlock;b;b=b.getNextBlock()) {
      const blockId=b.id;
      if(b.type==='robot_movej'||b.type==='robot_movel')yield{kind:b.type==='robot_movej'?'movej':'movel',q:pointMap.get(b.getFieldValue('POINT')),pose:poseMap.get(b.getFieldValue('POINT')),blockId};
      else if(b.type==='robot_wait')yield{kind:'wait',seconds:Number(b.getFieldValue('SECONDS')),blockId};
      else if(b.type==='robot_setdo')yield{kind:'setdo',channel:Number(b.getFieldValue('CHANNEL')),value:b.getFieldValue('VALUE')==='1',blockId};
      else if(b.type==='robot_repeat')for(let i=0;i<Number(b.getFieldValue('COUNT'));i++){yield{kind:'trace',blockId};yield*chain(b.getInputTargetBlock('DO'));}
      else if(b.type==='controls_if') {
        yield{kind:'trace',blockId};let matched=false;
        for(let i=0;i<=b.elseifCount_;i++)if(bool(b.getInputTargetBlock('IF'+i))){yield*chain(b.getInputTargetBlock('DO'+i));matched=true;break;}
        if(!matched)yield*chain(b.getInputTargetBlock('ELSE'));
      } else throw new Error('不能执行此积木');
    }
  }
  return chain(first);
}
export function demoWorkspace() {
  const output={type:'robot_setdo',fields:{CHANNEL:'0',VALUE:'1'}};
  const moveB={type:'robot_movej',fields:{POINT:'demo-b'},next:{block:output}};
  const wait={type:'robot_wait',fields:{SECONDS:.5},next:{block:moveB}};
  const moveA={type:'robot_movej',fields:{POINT:'demo-a'},next:{block:wait}};
  return {blocks:{languageVersion:0,blocks:[{type:'robot_repeat',x:40,y:40,fields:{COUNT:2},inputs:{DO:{block:moveA}}}]}};
}
export function addMove(w,id,kind='robot_movej') {
  const b=w.newBlock(kind);b.setFieldValue(id,'POINT');b.initSvg();b.render();
  const top=w.getTopBlocks(true).find(t=>t!==b&&t.previousConnection);
  if(top){let tail=top;while(tail.getNextBlock())tail=tail.getNextBlock();if(tail.nextConnection)tail.nextConnection.connect(b.previousConnection);}
  else b.moveBy(40,40);
}
