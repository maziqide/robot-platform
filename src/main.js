import './style.css';
import {installVision} from './vision.js';
import { brands, models, getModel } from './catalog.js';
import { pose, jogCartesian, validJoints, useModel, currentModel } from './kinematics.js';
import { Simulator } from './simulator.js';
import { createScene } from './scene.js';
import { createEditor, saveWorkspace, loadWorkspace, resizeEditor, compile, demoWorkspace, addMove } from './blocks.js';
import { STORAGE_KEY, parseProject, validateProject } from './project.js';
const $=s=>document.querySelector(s);
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={robot:'◈',points:'⌖',code:'▤',play:'▶'};
document.querySelector('#app').innerHTML=`
<header class="topbar"><div class="logo"><span class="logo-mark">R<span>·</span></span><div>ROBOT<span class="logo-light"> STUDIO</span><small>多品牌机器人工作台</small></div></div><div class="project-title"><span class="project-dot"></span><input id="project-name" value="我的第一个机器人程序" maxlength="80" aria-label="项目名称"><span class="version">v0.3.0 / STEP 模型</span></div><div class="top-actions"><button id="new-project">新建</button><button id="open-project">打开项目</button><button id="save-project" class="outline">↥ 保存项目</button></div></header>
<main class="layout">
<aside class="sidebar"><div class="section-label">工作空间 <span>01</span></div><div class="workspace-selected">${icons.robot} <span>机器人工作台</span><span class="tiny-dot"></span></div><div class="section-label robots-label">机器人资源 <span>17</span></div><div id="catalog"></div><div class="connection-card"><span class="status-dot"></span><strong>离线仿真环境</strong><p>本地运行，无需连接控制器</p><div class="connection-row"><span>真机接口</span><span class="muted">尚未接入</span></div></div><button id="about" class="sidebar-info">ⓘ 模型与支持范围</button></aside>
<section class="center"><div class="workspace-heading"><div><span class="eyebrow">ROBOT WORKSPACE</span><h1 id="model-title">FR5 <span>/ 数字工作台</span></h1></div><span class="mode-tag">● OFFLINE</span></div>
<section class="viewer-panel"><div class="panel-title"><span>三维视图 <span class="subtle" id="geometry-label">/ 厂家几何模型</span></span><div class="view-actions"><button id="cad-pose">STEP 装配姿态</button><button id="clear-trace" title="清除轨迹">清除轨迹</button><button id="top-view">俯视</button><button id="reset-view">重置视角</button></div></div><div id="scene"><div class="scene-caption"><span class="live-dot"></span><span id="geometry-caption">正在载入真实模型…</span></div><div class="scene-help">左键旋转 · 右键平移 · 滚轮缩放</div><div class="axis-legend"><span class="red">X</span><span class="green">Y</span><span class="blue">Z</span> 基坐标系</div></div><div class="pose-strip" id="pose-strip"></div></section>
<section class="program-panel"><div class="panel-title program-title"><div><span class="accent">▤</span> 积木程序 <span class="subtle">/ 拖拽指令，连接流程</span></div><div class="program-actions"><button id="load-demo">载入示例</button><button id="run" class="primary">▶ 运行仿真</button><button id="pause" disabled>Ⅱ 暂停</button><button id="stop" class="danger">■ 停止</button></div></div><div id="blockly"></div><div class="program-footer"><span><span class="status-dot" id="run-dot"></span><span id="run-state">就绪</span></span><span id="block-count">0 条积木</span><span id="save-state">自动保存已开启</span></div></section></section>
<aside class="inspector"><div class="panel-title"><span>手动控制</span><span class="tag">仿真</span></div><div class="control-body"><div class="speed-label"><span>运动速度倍率</span><strong id="speed-value">30%</strong></div><input id="speed" type="range" min="5" max="100" step="5" value="30" aria-label="运动速度倍率"><div class="tabs"><button class="active" id="joint-tab">关节点动</button><button id="cart-tab">笛卡尔点动</button></div><div class="step-row"><span>单次步长</span><select id="step" aria-label="单次步长"><option value="1">1°</option><option value="5" selected>5°</option><option value="10">10°</option></select></div><div id="jog-axes"></div><div class="coord-note" id="coord-note">J1–J6 · 当前型号关节限位</div><div class="home-actions"><button class="wide" id="home">⌂ 初始姿态</button><button class="wide" id="zero">零位姿态</button></div></div>
<div class="point-section"><div class="panel-title"><span>点位库 <span id="point-count" class="count">0</span></span><button id="save-point" class="text-accent">＋ 记录当前点</button></div><div class="point-input"><input id="point-name" maxlength="60" placeholder="点位名称（可选）" aria-label="点位名称"></div><div id="points"></div></div>
<div class="io-section"><div class="panel-title"><span>模拟 I/O</span><span class="subtle">点击 DI 切换</span></div><div id="io"></div></div></aside>
</main><footer class="statusbar"><span class="status-dot"></span><span id="status-message">离线工作台已就绪</span><button id="show-log">运行日志 ↑</button><span class="footer-right">厂家几何 · 离线关节坐标 · 待实机标定 · 无碰撞检测</span></footer><div id="toast" role="status"></div><dialog id="info-dialog"><div id="dialog-content"></div><button id="close-dialog" class="primary">知道了</button></dialog><input type="file" id="file-input" accept=".json,application/json" hidden>
`;
let modelId='fairino:FR5',points=[],jointMode=true,loading=false,modelLoading=false,modelReady=false,modelRequest=0,fitAfterMotion=false,editor,scene,saveTimer,dirty=false;
const logs=[];
function log(message,type='info'){const time=new Date().toLocaleTimeString('zh-CN',{hour12:false});logs.unshift({time,message,type});logs.length=Math.min(logs.length,100);$('#status-message').textContent=message;}
function toast(message,error=false){$('#toast').textContent=message;$('#toast').className='visible'+(error?' error':'');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').className='',4000);log(message,error?'error':'info');}
const sim=new Simulator((event,value)=>{
  if(event==='block'){editor?.highlightBlock(value);return;}
  if(event==='error')toast(value,true);
  else if(event==='complete'){editor?.highlightBlock(null);log(value);if(fitAfterMotion){scene?.update(sim.q,false);scene?.resetCamera();fitAfterMotion=false;}}
  else if(event==='status')log(value);
  updateControls();renderIO();updateReadouts();
});
function guard(action){return (...args)=>{try{const p=action(...args);if(p?.catch)p.catch(e=>toast(e.message,true));}catch(e){toast(e.message,true);}};}
function requireIdle(){if(sim.busy||modelLoading)throw new Error('请等待模型加载或当前仿真完成');}
function requireMotion(){requireIdle();if(!modelReady)throw new Error('模型尚未加载成功，不能运动');}
function project(){return validateProject({schemaVersion:2,geometry:currentModel().revision,modelId,name:$('#project-name').value,points,workspace:saveWorkspace(editor)});}
function persist(){if(loading||!editor)return;dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(project()));$('#save-state').textContent='已自动保存到本机';dirty=false;}catch(e){$('#save-state').textContent='自动保存失败';log(e.message,'error');}},350);}
function renderCatalog(){
  $('#catalog').innerHTML=brands.map(b=>`<div class="brand-group"><div class="brand-title">${escape(b.name)} <span>${b.models.length}</span></div><div class="model-grid">${b.models.map(m=>`<button data-model="${b.id}:${m}" title="${models.find(x=>x.id===b.id+':'+m).available?'厂家几何已接入':'真实模型待接入'}" ${models.find(x=>x.id===b.id+':'+m).available?'':'disabled'} class="model-chip ${modelId===b.id+':'+m?'selected':''}">${m==='REBEL'?'ReBeL':m}</button>`).join('')}</div></div>`).join('');
  $('#catalog').querySelectorAll('[data-model]').forEach(button=>button.onclick=guard(()=>{requireIdle();const id=button.dataset.model;if(id===modelId)return;if((points.length||editor.getAllBlocks(false).length)&&!confirm('不同型号的几何和点位不能混用。切换将新建工作区，请先保存当前项目。继续吗？'))return;applyProject({schemaVersion:2,geometry:getModel(id).revision,modelId:id,name:getModel(id).label+' · 离线项目',points:[],workspace:{}});}));
  const model=getModel(modelId);$('#model-title').innerHTML=escape(model.label)+' <span>/ 数字工作台</span>';$('#geometry-label').textContent='/ '+(model.kind==='step'?'官方 STEP 实体':'官方 URDF / STL');$('#geometry-caption').textContent=model.label+' · '+(model.id.startsWith('dobot:')?'关节方向待实机复核':'未实机标定');
}
function renderAxes(){const labels=jointMode?['J1','J2','J3','J4','J5','J6']:['X','Y','Z','RX','RY','RZ'];$('#jog-axes').innerHTML=labels.map((label,i)=>`<div class="axis-row"><span class="axis-name">${label}</span><button data-jog="${i}" data-direction="-1" aria-label="${label} 减少">−</button><span class="axis-value" id="axis-${i}">0.00</span><span class="axis-unit">${jointMode||i>2?'°':'mm'}</span><button data-jog="${i}" data-direction="1" aria-label="${label} 增加">＋</button></div>`).join('');$('#jog-axes').querySelectorAll('button').forEach(b=>b.onclick=guard(()=>{
  requireMotion();const i=Number(b.dataset.jog),delta=Number($('#step').value)*Number(b.dataset.direction);let target;
  if(jointMode){target=[...sim.q];target[i]+=delta;if(!validJoints(target))throw new Error(`J${i+1} 超出型号限位 ${currentModel().joints[i].limits.map(v=>v.toFixed(1)).join(' ~ ')}°`);}
  else{target=jogCartesian(sim.q,i,delta);if(!target)throw new Error('目标不可达或接近奇异位形，请减小步长或调整关节');}
  sim.move(target,jointMode?'movej':'movel');updateControls();
}));updateReadouts();}
function setMode(isJoint){jointMode=isJoint;$('#joint-tab').classList.toggle('active',isJoint);$('#cart-tab').classList.toggle('active',!isJoint);$('#step').innerHTML=[1,5,10].map(v=>`<option value="${v}" ${v===5?'selected':''}>${v}${isJoint?'°':' mm / °'}</option>`).join('');$('#coord-note').textContent=isJoint?'J1–J6 · 当前型号关节限位':'基坐标系增量 · 姿态显示 Rz·Ry·Rx 欧拉角';renderAxes();updateControls();}
$('#pose-strip').innerHTML=['X','Y','Z','RX','RY','RZ'].map((n,i)=>`<div><span>${n}</span><strong id="pose-${i}">0.0</strong><small>${i<3?'mm':'°'}</small></div>`).join('');
function updateReadouts(){const p=pose(sim.q);p.forEach((v,i)=>$('#pose-'+i).textContent=v.toFixed(1));const values=jointMode?sim.q:p;values.forEach((v,i)=>{const e=$('#axis-'+i);if(e)e.textContent=v.toFixed(2);});}
function updateControls(){const busy=sim.busy||modelLoading;$('#run').disabled=busy||!modelReady;$('#pause').disabled=!busy;$('#pause').textContent=sim.status==='paused'?'▶ 继续':'Ⅱ 暂停';$('#run-state').textContent=({idle:'就绪',running:'正在仿真',paused:'已暂停',error:'执行中止'})[sim.status];$('#run-dot').classList.toggle('working',busy);for(const selector of ['#speed','#cad-pose','#home','#zero','#save-point','#load-demo','#new-project','#open-project','#joint-tab','#cart-tab','#project-name'])$(selector).disabled=busy;document.querySelectorAll('[data-jog],.point-action').forEach(b=>b.disabled=busy||!modelReady);document.querySelectorAll('[data-model]').forEach(b=>b.disabled=busy||!models.find(m=>m.id===b.dataset.model).available);$('#home').disabled=busy||!modelReady;$('#zero').disabled=busy||!modelReady;$('#save-point').disabled=busy||!modelReady;$('#blockly').classList.toggle('locked',busy);$('#blockly').inert=busy;}
function renderPoints(){
  $('#point-count').textContent=points.length;
  $('#points').innerHTML=points.length?points.map((p,i)=>`<div class="point-card"><div class="point-icon">${String(i+1).padStart(2,'0')}</div><div class="point-detail"><strong title="${escape(p.name)}">${escape(p.name)}</strong><small>${pose(p.q).slice(0,3).map(v=>v.toFixed(0)).join(' / ')} mm</small></div><div class="point-buttons"><button class="point-action" data-point="${p.id}" data-action="move" title="运动至此点" aria-label="运动至 ${escape(p.name)}">▶</button><button class="point-action" data-point="${p.id}" data-action="add" title="加入程序" aria-label="添加 ${escape(p.name)} 到程序">＋</button><button class="point-action" data-point="${p.id}" data-action="delete" title="删除点位" aria-label="删除 ${escape(p.name)}">×</button></div></div>`).join(''):'<div class="empty-points">移动机械臂，然后记录第一个点位</div>';
  $('#points').querySelectorAll('button').forEach(b=>b.onclick=guard(()=>{requireMotion();const p=points.find(p=>p.id===b.dataset.point);if(b.dataset.action==='move')sim.move(p.q);if(b.dataset.action==='add'){addMove(editor,p.id);persist();}if(b.dataset.action==='delete'){const referenced=editor.getAllBlocks(false).some(block=>block.getFieldValue('POINT')===p.id);if(referenced)throw new Error('点位正在被程序引用，请先移除对应运动积木');points=points.filter(x=>x.id!==p.id);renderPoints();persist();}updateControls();}));
  scene?.setPoints(points,currentModel());updateControls();
}
function renderIO(){ $('#io').innerHTML=['DI','DO'].map(type=>`<div class="io-row"><span>${type}</span>${Array.from({length:8},(_,i)=>`<button class="io-cell ${(type==='DI'?sim.inputs:sim.outputs)[i]?'on':''}" data-type="${type}" data-channel="${i}" ${type==='DO'?'disabled':''} title="${type}${i}" aria-label="${type}${i}">${i}</button>`).join('')}</div>`).join('');$('#io').querySelectorAll('[data-type="DI"]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.channel);sim.inputs[i]=!sim.inputs[i];renderIO();});}
function applyProject(p){
  requireIdle();const previous=editor?{modelId,points,name:$('#project-name').value,workspace:saveWorkspace(editor)}:null;
  loading=true;
  try{points=p.points;modelId=p.modelId;useModel(modelId);$('#project-name').value=p.name;loadWorkspace(editor,p.workspace);if(editor.getAllBlocks(false).length>500)throw new Error('积木数量超过 500');}
  catch(e){if(previous){points=previous.points;modelId=previous.modelId;useModel(modelId);$('#project-name').value=previous.name;loadWorkspace(editor,previous.workspace);}throw new Error('无法载入积木程序：'+e.message);}
  finally{loading=false;renderCatalog();renderPoints();}
  sim.setModel(modelId);sim.outputs.fill(false);sim.inputs.fill(false);sim.status='idle';renderIO();scene?.clearTrace();persist();updateControls();updateReadouts();loadGeometry();
}
async function loadGeometry(){const request=++modelRequest;modelLoading=true;modelReady=false;updateControls();try{if(!scene)throw new Error('三维渲染不可用');const loaded=await scene.setModel(currentModel(),sim.q);if(request!==modelRequest)return;modelReady=loaded;log(currentModel().label+' 真实几何已载入');}catch(e){if(request===modelRequest)toast(e.message,true);}finally{if(request===modelRequest){modelLoading=false;updateControls();}}}
function loadDemo(){requireIdle();if(points.length&&!confirm('载入示例会替换当前点位和积木程序。建议先保存项目。继续吗？'))return;applyProject({schemaVersion:2,geometry:currentModel().revision,modelId,name:'演示项目 · 双点往返',points:[{id:'demo-a',name:'P01 · 准备位',q:[...currentModel().home]},{id:'demo-b',name:'P02 · 作业位',q:currentModel().home.map((v,i)=>v+(i===0?25:0))}],workspace:demoWorkspace()});toast('示例已载入：重复两次往返，并设置 DO0');}
function dialog(html){$('#dialog-content').innerHTML=html;$('#info-dialog').showModal();}
$('#joint-tab').onclick=()=>setMode(true);$('#cart-tab').onclick=()=>setMode(false);
$('#speed').oninput=()=>{sim.speed=Number($('#speed').value);$('#speed-value').textContent=sim.speed+'%';};
$('#home').onclick=guard(()=>{requireMotion();sim.move(currentModel().home);});
$('#cad-pose').onclick=guard(()=>{requireMotion();fitAfterMotion=true;sim.move(currentModel().cadReferenceQ||[0,0,0,0,0,0]);});
$('#zero').onclick=guard(()=>{requireMotion();sim.move([0,0,0,0,0,0]);});
$('#save-point').onclick=guard(()=>{requireMotion();if(points.length>=500)throw new Error('点位数量已达 500 上限');points.push({id:crypto.randomUUID(),name:$('#point-name').value.trim()||`P${String(points.length+1).padStart(2,'0')}`,q:[...sim.q]});$('#point-name').value='';renderPoints();persist();toast('当前关节姿态已记录');});
$('#run').onclick=guard(()=>{requireMotion();const commands=compile(editor,points,sim);scene?.clearTrace();sim.start(commands);$('#blockly').querySelectorAll('input').forEach(e=>e.blur());document.activeElement?.blur();updateControls();});
$('#pause').onclick=()=>sim.pause();$('#stop').onclick=()=>{sim.stop();editor.highlightBlock(null);updateControls();};
$('#load-demo').onclick=guard(loadDemo);
$('#project-name').oninput=persist;
$('#new-project').onclick=guard(()=>{requireIdle();if(!confirm('新建将清空当前工作区。已导出的项目不受影响，继续吗？'))return;applyProject({schemaVersion:2,geometry:currentModel().revision,modelId,name:'未命名机器人程序',points:[],workspace:{}});toast('已新建离线项目');});
$('#save-project').onclick=guard(async()=>{const text=JSON.stringify(project(),null,2);if(window.desktop){if(!await window.desktop.saveProject(text))return;}else{const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='robot-project.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}toast('项目已保存为 JSON 文件');});
$('#open-project').onclick=guard(async()=>{requireIdle();if(!confirm('打开项目会替换当前工作区，继续吗？'))return;if(window.desktop){const text=await window.desktop.openProject();if(text!==null){applyProject(parseProject(text));toast('项目已打开');}}else $('#file-input').click();});
$('#file-input').onchange=guard(async e=>{const file=e.target.files[0];e.target.value='';if(file){if(file.size>2000000)throw new Error('项目文件超过 2 MB');applyProject(parseProject(await file.text()));toast('项目已打开');}});
$('#about').onclick=()=>{const m=currentModel();dialog('<span class="eyebrow">REAL GEOMETRY / 02</span><h2>'+escape(m.label)+'</h2><p>'+escape(m.sourceNote)+'</p><p>已接入 FR3/5/10/16/20/30 V6 和新款 SimBOX NOVA2/5，共 8 个真实几何模型。其他型号尚未接入，不能使用通用模型替代。</p><p>法奥与新款 NOVA 均直接使用官网 STEP 装配文件，保留全部实体并按连杆绑定。法奥关节链参考 URDF 与 DH；FR20 的源文件是 J1=30° 的装配姿态。“STEP 装配姿态”可恢复源文件姿态进行对照。</p><p>坐标显示为本地模型法兰坐标，无工具偏置；基坐标右手系，姿态为 Rz·Ry·Rx。NOVA 关节正方向和法兰姿态约定仍需与实机对照。</p><p><b>尚未连接真实设备，未进行出厂补偿标定或碰撞检测。</b>厂家模型不等于已验证的真机数字孪生。</p><p class="source-text">来源：'+escape(m.sourceUrl)+'</p><p class="source-text">模型版本：'+escape(m.revision)+'</p>');};
$('#show-log').onclick=()=>dialog('<h2>运行日志</h2><div class="logs">'+logs.map(l=>`<p class="${l.type}"><time>${l.time}</time> ${escape(l.message)}</p>`).join('')+'</div>');
$('#close-dialog').onclick=()=>$('#info-dialog').close();
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&sim.busy){sim.stop();editor.highlightBlock(null);}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&sim.status==='running'){sim.pause();log('窗口不可见，仿真自动暂停');}});
renderCatalog();renderAxes();renderIO();
try{scene=createScene($('#scene'));}catch(e){$('#scene').insertAdjacentHTML('beforeend','<div class="webgl-error">无法创建三维视图，请启用显卡加速或更新显卡驱动。</div>');log('三维渲染不可用：'+e.message,'error');}
editor=createEditor($('#blockly'),()=>points);
editor.addChangeListener(event=>{if(event.isUiEvent)return;$('#block-count').textContent=editor.getAllBlocks(false).length+' 条积木';persist();});
new ResizeObserver(()=>resizeEditor(editor)).observe($('#blockly'));
try{const saved=localStorage.getItem(STORAGE_KEY);if(saved){applyProject(parseProject(saved));log('已恢复上次离线项目');}else loadDemo();}catch(e){toast('本机项目恢复失败：'+e.message,true);renderPoints();sim.setModel(modelId);loadGeometry();}
$('#reset-view').onclick=()=>scene?.resetCamera();$('#top-view').onclick=()=>scene?.top();$('#clear-trace').onclick=()=>scene?.clearTrace();
let previous=performance.now(),readoutTime=0;
function frame(time){const dt=(time-previous)/1000;previous=time;sim.tick(dt);scene?.update(sim.q,sim.status==='running');scene?.render();if(time-readoutTime>80){updateReadouts();readoutTime=time;}requestAnimationFrame(frame);}requestAnimationFrame(frame);
window.addEventListener('beforeunload',()=>{try{if(editor&&(dirty||saveTimer))localStorage.setItem(STORAGE_KEY,JSON.stringify(project()));}catch{}});
installVision({
  getState:()=>({model:currentModel(),q:[...sim.q],pose:pose(sim.q),speed:sim.speed}),
  requireIdle:requireMotion,
  preview:nodes=>scene?.setPoints(nodes,currentModel()),
  run:commands=>{requireMotion();sim.start(commands);updateControls();},
  addPoints:nodes=>{requireMotion();if(points.length+nodes.length>500)throw new Error('点位库超过 500 上限');nodes.forEach(n=>points.push({id:crypto.randomUUID(),name:n.name,q:[...n.q]}));renderPoints();persist();},
  refresh:()=>{resizeEditor(editor);scene?.resetCamera();}
});
