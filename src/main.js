import './style.css';
import {HuilingSession} from './huiling-session.js';
import {heightCalibration} from './huiling-model.js';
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
<aside class="sidebar"><div class="section-label">工作空间 <span>01</span></div><div class="workspace-selected">${icons.robot} <span>机器人工作台</span><span class="tiny-dot"></span></div><div class="section-label robots-label">机器人资源 <span>18</span></div><div id="catalog"></div><div class="connection-card"><span class="status-dot"></span><strong>离线仿真环境</strong><p>本地运行，无需连接控制器</p><div class="connection-row"><span>真机接口</span><span class="muted">尚未接入</span></div></div><button id="about" class="sidebar-info">ⓘ 模型与支持范围</button></aside>
<section class="center"><div class="workspace-heading"><div><span class="eyebrow">ROBOT WORKSPACE</span><h1 id="model-title">FR5 <span>/ 数字工作台</span></h1></div><span class="mode-tag">● OFFLINE</span></div>
<section class="viewer-panel"><div class="panel-title"><span>三维视图 <span class="subtle" id="geometry-label">/ 厂家几何模型</span></span><div class="view-actions"><button id="model-calibration" hidden>模型高度配准</button><button id="cad-pose">STEP 装配姿态</button><button id="clear-trace" title="清除轨迹">清除轨迹</button><button id="top-view">俯视</button><button id="reset-view">重置视角</button></div></div><div id="scene"><div class="scene-caption"><span class="live-dot"></span><span id="geometry-caption">正在载入真实模型…</span></div><div class="scene-help">左键旋转 · 右键平移 · 滚轮缩放</div><div class="axis-legend"><span class="red">X</span><span class="green">Y</span><span class="blue">Z</span> 基坐标系</div></div><div class="pose-strip" id="pose-strip"></div></section>
<section class="program-panel"><div class="panel-title program-title"><div><span class="accent">▤</span> 积木程序 <span class="subtle">/ 拖拽指令，连接流程</span></div><div class="program-actions"><button id="load-demo">载入示例</button><button id="run" class="primary">▶ 运行仿真</button><button id="pause" disabled>Ⅱ 暂停</button><button id="stop" class="danger">■ 停止</button></div></div><div id="blockly"></div><div class="program-footer"><span><span class="status-dot" id="run-dot"></span><span id="run-state">就绪</span></span><span id="block-count">0 条积木</span><span id="save-state">自动保存已开启</span></div></section></section>
<aside class="inspector"><div class="panel-title"><span>手动控制</span><span class="tag">仿真</span></div><div class="control-body"><div class="speed-label"><span>运动速度倍率</span><strong id="speed-value">30%</strong></div><input id="speed" type="range" min="5" max="100" step="5" value="30" aria-label="运动速度倍率"><p class="coord-note" id="speed-note"></p><div class="tabs"><button class="active" id="joint-tab">关节点动</button><button id="cart-tab">笛卡尔点动</button></div><div class="step-row"><span>短按步长</span><select id="step" aria-label="单次步长"><option value="1">1°</option><option value="5" selected>5°</option><option value="10">10°</option></select></div><div id="jog-axes"></div><p class="catalog-note" id="jog-help">短按一步 · 长按连续点动 · 松开停止</p><div class="coord-note" id="coord-note">J1–J6 · 当前型号关节限位</div><div class="home-actions"><button class="wide" id="home">⌂ 初始姿态</button><button class="wide" id="zero">零位姿态</button></div></div>
<div class="point-section"><div class="panel-title"><span>点位库 <span id="point-count" class="count">0</span></span><button id="save-point" class="text-accent">＋ 记录当前点</button></div><div class="point-input"><input id="point-name" maxlength="60" placeholder="点位名称（可选）" aria-label="点位名称"></div><div id="points"></div></div>
<div class="io-section"><div class="panel-title"><span>模拟 I/O</span><span class="subtle">点击 DI 切换</span></div><div id="io"></div></div></aside>
</main><footer class="statusbar"><span class="status-dot"></span><span id="status-message">离线工作台已就绪</span><button id="show-log">运行日志 ↑</button><span class="footer-right">厂家几何 · 离线关节坐标 · 待实机标定 · 无碰撞检测</span></footer><div id="toast" role="status"></div><dialog id="info-dialog"><div id="dialog-content"></div><button id="close-dialog" class="primary">知道了</button></dialog><dialog id="live-confirm-dialog" aria-labelledby="live-confirm-title"><h2 id="live-confirm-title">确认实机操作</h2><p id="live-confirm-message"></p><p>等待确认期间保持状态读取。取消不会发送本次操作指令。</p><button id="live-confirm-cancel" autofocus>取消</button> <button id="live-confirm-ok" class="primary">确认执行</button></dialog><input type="file" id="file-input" accept=".json,application/json" hidden>
`;
let modelId='fairino:FR5',points=[],jointMode=true,loading=false,modelLoading=false,modelReady=false,modelRequest=0,fitAfterMotion=false,editor,scene,saveTimer,dirty=false;
const logs=[];
function log(message,type='info'){const time=new Date().toLocaleTimeString('zh-CN',{hour12:false});logs.unshift({time,message,type});logs.length=Math.min(logs.length,100);$('#status-message').textContent=message;}
function toast(message,error=false){$('#toast').textContent=message;$('#toast').className='visible'+(error?' error':'');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').className='',4000);log(message,error?'error':'info');}
const isLive=()=>currentModel().live===true;
function onRobotEvent(event,value){
  if(event==='block'){editor?.highlightBlock(value);return;}
  if(event==='error')toast(value,true);
  else if(event==='complete'){editor?.highlightBlock(null);log(value);if(fitAfterMotion){scene?.update(sim.q,false);scene?.resetCamera();fitAfterMotion=false;}}
  else if(event==='status')log(value);
  updateControls();renderIO();updateReadouts();
}
const offline=new Simulator(onRobotEvent), live=new HuilingSession(onRobotEvent);let sim=offline;
function guard(action){return (...args)=>{try{const p=action(...args);if(p?.catch)p.catch(e=>toast(e.message,true));}catch(e){toast(e.message,true);}};}
function requireIdle(){if(sim.busy||modelLoading||isLive()&&(live.state.moving||live.state.active))throw new Error('请等待模型加载或当前仿真完成');}
function requireMotion(){requireIdle();if(!modelReady)throw new Error('模型尚未加载成功，不能运动');if(isLive())live.assertReady();}
function project(){return validateProject({schemaVersion:2,...(isLive()?{deviceCard:110}:{}),geometry:currentModel().revision,modelId,name:$('#project-name').value,points,workspace:saveWorkspace(editor)});}
function persist(){if(loading||!editor)return;dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(project()));$('#save-state').textContent='已自动保存到本机';dirty=false;}catch(e){$('#save-state').textContent='自动保存失败';log(e.message,'error');}},350);}
function renderCatalog(){
  $('#catalog').innerHTML='<label class="catalog-field">机器人品牌<select id="robot-brand">'+brands.map(b=>`<option value="${b.id}">${escape(b.name)}</option>`).join('')+'</select></label><label class="catalog-field">机器人型号<select id="robot-model"></select></label><p class="catalog-note">未接入真实几何的型号暂不可选。</p>';
  const brandSelect=$('#robot-brand'),modelSelect=$('#robot-model');
  brandSelect.value=modelId.split(':')[0];
  function fillModels(){
    const brand=brands.find(b=>b.id===brandSelect.value);
    modelSelect.innerHTML='<option value="">请选择型号</option>'+brand.models.map(m=>{const id=brand.id+':'+m,available=models.find(x=>x.id===id).available;return `<option data-model="${id}" value="${id}" ${available?'':'disabled'}>${escape(m)}${available?'':' · 待接入'}</option>`;}).join('');
    modelSelect.value=modelId.startsWith(brand.id+':')?modelId:'';
  }
  fillModels();brandSelect.onchange=fillModels;
  modelSelect.onchange=guard(()=>{
    const id=modelSelect.value;if(!id||id===modelId)return;
    try{requireIdle();if(live.state.phase&&live.state.phase!=='disconnected')throw Error('切换设备前请先断开实机');if((points.length||editor.getAllBlocks(false).length)&&!confirm('不同型号的几何和点位不能混用。切换将新建工作区，请先保存当前项目。继续吗？')){renderCatalog();return;}applyProject({schemaVersion:2,...(getModel(id).live?{deviceCard:110}:{}),geometry:getModel(id).revision,modelId:id,name:getModel(id).label+(getModel(id).live?' · 实机项目':' · 离线项目'),points:[],workspace:{}});}catch(e){renderCatalog();throw e;}
  });
  const model=getModel(modelId);renderConnection();$('#model-calibration').hidden=!model.live;$('.axis-legend').innerHTML='<span class="red">X</span><span class="green">Y</span><span class="blue">Z</span> '+(model.live?'模型安装坐标系':'基坐标系');$('#model-title').innerHTML=escape(model.label)+' <span>/ 数字工作台</span>';$('#geometry-label').textContent='/ '+(model.live?'STEP 关节反馈联动':model.kind==='step'?'官方 STEP 实体':'官方 URDF / STL');$('#geometry-caption').textContent=model.label+' · '+(model.live?'关节反馈联动 · Z 高度待配准':model.id.startsWith('dobot:')?'关节方向待实机复核':'未实机标定');$('.footer-right').textContent=model.live?'编码器实机反馈 · 模型高度独立配准 · 无碰撞检测':'厂家几何 · 离线关节坐标 · 待实机标定 · 无碰撞检测';
}
let heldJog=null;
function endHeldJog(){
  if(!heldJog)return;
  const h=heldJog;heldJog=null;clearTimeout(h.timer);
  if(h.started&&(isLive()||sim.jog))sim.stop();
  updateControls();
}
function bindHeldJog(button){
  let suppressClick=false;
  button.addEventListener('pointerdown',guard(e=>{
    if(e.button!==0||heldJog)return;
    requireMotion();suppressClick=false;
    const h={button,started:false,timer:null};heldJog=h;
    const begin=()=>{
      if(heldJog!==h)return;
      try{requireMotion();h.started=true;suppressClick=true;sim.startJog(Number(button.dataset.jog),Number(button.dataset.direction),jointMode);updateControls();}
      catch(error){endHeldJog();toast(error.message,true);}
    };
    if(isLive()){suppressClick=true;begin();}else h.timer=setTimeout(begin,300);
  }));
  button.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation();suppressClick=false;}},true);
  button.addEventListener('pointerleave',()=>{if(heldJog?.button===button){suppressClick=true;endHeldJog();}});
  button.addEventListener('pointercancel',()=>{suppressClick=true;endHeldJog();});
  button.addEventListener('lostpointercapture',endHeldJog);
}
window.addEventListener('pointerup',endHeldJog);
window.addEventListener('blur',endHeldJog);
window.addEventListener('keydown',e=>{if(e.key==='Escape')endHeldJog();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)endHeldJog();});
function renderAxes(){$('#jog-help').textContent=isLive()?'按住运动 · 松开请求停止':'短按一步 · 长按连续点动 · 松开停止';$('.step-row').hidden=isLive();const labels=isLive()?(jointMode?['J1','J2','Z','R']:['X','Y','Z','R']):jointMode?['J1','J2','J3','J4','J5','J6']:['X','Y','Z','RX','RY','RZ'];$('#jog-axes').innerHTML=labels.map((label,i)=>`<div class="axis-row"><span class="axis-name">${label}</span><button data-jog="${i}" data-direction="-1" aria-label="${label} 减少">−</button><span class="axis-value" id="axis-${i}">0.00</span><span class="axis-unit">${isLive()?(jointMode&&i!==2||i===3?'°':'mm'):(jointMode||i>2?'°':'mm')}</span><button data-jog="${i}" data-direction="1" aria-label="${label} 增加">＋</button></div>`).join('');$('#jog-axes').querySelectorAll('button').forEach(b=>b.onclick=guard(()=>{
  requireMotion();const i=Number(b.dataset.jog),delta=Number($('#step').value)*Number(b.dataset.direction);let target;
  if(isLive())return; // Physical jog is press-to-run/release-to-stop only.
  if(jointMode){target=[...sim.q];target[i]+=delta;if(!validJoints(target))throw new Error(`J${i+1} 超出型号限位 ${currentModel().joints[i].limits.map(v=>v.toFixed(1)).join(' ~ ')}°`);}
  else{target=jogCartesian(sim.q,i,delta);if(!target)throw new Error('目标不可达或接近奇异位形，请减小步长或调整关节');}
  sim.move(target,jointMode?'movej':'movel');updateControls();
}));$('#jog-axes').querySelectorAll('button').forEach(bindHeldJog);updateReadouts();}
function setMode(isJoint){jointMode=isJoint;$('#joint-tab').classList.toggle('active',isJoint);$('#cart-tab').classList.toggle('active',!isJoint);$('#step').innerHTML=[1,5,10].map(v=>`<option value="${v}" ${v===5?'selected':''}>${v}${isLive()?' mm / °':isJoint?'°':' mm / °'}</option>`).join('');$('#coord-note').textContent=isLive()?'J1/J2/R 为度；Z 为控制器坐标，非底座至法兰高度':isJoint?'J1–J6 · 当前型号关节限位':'基坐标系增量 · 姿态显示 Rz·Ry·Rx 欧拉角';renderAxes();updateControls();}
$('#pose-strip').innerHTML=['X','Y','Z','RX','RY','RZ'].map((n,i)=>`<div><span>${n}</span><strong id="pose-${i}">0.0</strong><small>${i<3?'mm':'°'}</small></div>`).join('');
function updateReadouts(){if(isLive()){const p=live.pose;['X','Y','Z（控制器）','R','法兰高度','—'].forEach((n,i)=>{const el=$('#pose-'+i);el.previousElementSibling.textContent=n;el.textContent=Number.isFinite(p[i])?p[i].toFixed(2):'—';el.nextElementSibling.textContent=i<3?'mm':i===3?'°':'';});const height=$('#pose-4'),ds=$('#scene').dataset;height.textContent=ds.feedbackState==='calibrated'?Number(ds.flangeHeightMm).toFixed(2):'待配准';height.nextElementSibling.textContent='mm';const v=jointMode?(live.validFeedback?live.q:[NaN,NaN,NaN,NaN]):p;v.forEach((x,i)=>{const el=$('#axis-'+i);if(el)el.textContent=Number.isFinite(x)?x.toFixed(2):'—';});return;}['X','Y','Z','RX','RY','RZ'].forEach((n,i)=>{$('#pose-'+i).previousElementSibling.textContent=n;$('#pose-'+i).nextElementSibling.textContent=i<3?'mm':'°';});const p=pose(sim.q);p.forEach((v,i)=>$('#pose-'+i).textContent=v.toFixed(1));const values=jointMode?sim.q:p;values.forEach((v,i)=>{const e=$('#axis-'+i);if(e)e.textContent=v.toFixed(2);});}
function updateControls(){const busy=sim.busy||modelLoading||!!(isLive()&&(live.state.moving||live.state.active));$('#run').disabled=busy||!modelReady;$('#pause').disabled=!busy||!!sim.jog;$('#pause').textContent=sim.status==='paused'?'▶ 继续':'Ⅱ 暂停';$('#run-state').textContent=({idle:'就绪',running:'正在仿真',paused:'已暂停',error:'执行中止'})[sim.status];$('#run-dot').classList.toggle('working',busy);for(const selector of ['#robot-brand','#robot-model','#speed','#cad-pose','#home','#zero','#save-point','#load-demo','#new-project','#open-project','#joint-tab','#cart-tab','#project-name'])$(selector).disabled=busy;document.querySelectorAll('[data-jog],.point-action').forEach(b=>b.disabled=(busy&&b!==heldJog?.button)||!modelReady);document.querySelectorAll('[data-model]').forEach(b=>b.disabled=busy||!models.find(m=>m.id===b.dataset.model).available);$('#home').disabled=busy||!modelReady;$('#zero').disabled=busy||!modelReady;$('#save-point').disabled=busy||!modelReady;$('#blockly').classList.toggle('locked',busy);$('#blockly').inert=busy;if(isLive()){const unavailable=!live.ready;$('#run').textContent='▶ 运行真机';$('#run').disabled=busy||unavailable;$('#pause').disabled=true;$('#home').disabled=true;$('#zero').disabled=true;$('#cad-pose').disabled=true;$('#load-demo').disabled=true;$('#save-point').disabled=busy||!live.validFeedback;document.querySelectorAll('[data-jog]').forEach(b=>b.disabled=(busy&&b!==heldJog?.button)||unavailable);document.querySelectorAll('[data-action=move]').forEach(b=>b.disabled=busy||unavailable);$('.mode-tag').textContent=live.state.connected?'● LIVE':'● DISCONNECTED';$('.inspector .tag').textContent='实机';$('#speed').disabled=!!live.pending;renderSpeed();updateLiveConnectionControls(busy);}else{$('#run').textContent='▶ 运行仿真';$('.mode-tag').textContent='● OFFLINE';$('.inspector .tag').textContent='仿真';}}
function updateLiveConnectionControls(busy){
 const s=live.state,fresh=s.connected&&!s.stale&&Date.now()-s.receivedAt<1000;
 const initReason=!fresh?'请先连接机器人并等待最新状态':s.initialized?'机器人已初始化，可直接点动；Z 行程 180 mm':busy?'请等待当前操作完成并确认设备静止':'Z 有效行程已设为 180 mm，请初始化';
 $('#run-state').textContent=live.busy?'实机操作处理中':!fresh?'未连接或等待新反馈':!s.initialized?'已连接 · 未初始化':live.ready?'实机就绪':'已初始化 · 等待有效反馈或静止';
 if($('#live-state'))$('#live-state').textContent=$('#run-state').textContent;
 if($('#live-error')){$('#live-error').hidden=!s.fault;$('#live-error').textContent=s.fault?'上次操作提示：'+s.fault:'';}
 if(!$('#live-disconnect'))return;
 $('#live-disconnect').disabled=!!live.pending||live.status==='stopping'||!s.phase||s.phase==='disconnected';
 $('#live-connect').disabled=busy||!!(s.phase&&s.phase!=='disconnected');
 $('#live-init').disabled=busy||!fresh||!!s.initialized;
 $('#live-init').textContent=fresh&&s.initialized?'已初始化':'初始化';$('#live-init').title=initReason;
 $('#live-init-note').textContent=initReason;
}
function renderPoints(){
  $('#point-count').textContent=points.length;
  $('#points').innerHTML=points.length?points.map((p,i)=>`<div class="point-card"><div class="point-icon">${String(i+1).padStart(2,'0')}</div><div class="point-detail"><strong title="${escape(p.name)}">${escape(p.name)}</strong><small>${(isLive()?p.pose:pose(p.q)).slice(0,3).map(v=>v.toFixed(0)).join(' / ')} mm</small></div><div class="point-buttons"><button class="point-action" data-point="${p.id}" data-action="move" title="运动至此点" aria-label="运动至 ${escape(p.name)}">▶</button><button class="point-action" data-point="${p.id}" data-action="add" title="加入程序" aria-label="添加 ${escape(p.name)} 到程序">＋</button><button class="point-action" data-point="${p.id}" data-action="delete" title="删除点位" aria-label="删除 ${escape(p.name)}">×</button></div></div>`).join(''):'<div class="empty-points">移动机械臂，然后记录第一个点位</div>';
  $('#points').querySelectorAll('button').forEach(b=>b.onclick=guard(async()=>{requireIdle();const p=points.find(p=>p.id===b.dataset.point);if(b.dataset.action==='move'){requireMotion();if(!isLive()||await confirmLive('确认周围安全，执行此点位的实机运动？')){requireMotion();sim.move(p.q,'movej',p.pose);}}if(b.dataset.action==='add'){addMove(editor,p.id);persist();}if(b.dataset.action==='delete'){const referenced=editor.getAllBlocks(false).some(block=>block.getFieldValue('POINT')===p.id);if(referenced)throw new Error('点位正在被程序引用，请先移除对应运动积木');points=points.filter(x=>x.id!==p.id);renderPoints();persist();}updateControls();}));
  scene?.setPoints(points,currentModel());updateControls();
}
function renderIO(){if(isLive()){$('#io').textContent='实机 I/O 尚未映射；相关积木在执行前拒绝。';return;} $('#io').innerHTML=['DI','DO'].map(type=>`<div class="io-row"><span>${type}</span>${Array.from({length:8},(_,i)=>`<button class="io-cell ${(type==='DI'?sim.inputs:sim.outputs)[i]?'on':''}" data-type="${type}" data-channel="${i}" ${type==='DO'?'disabled':''} title="${type}${i}" aria-label="${type}${i}">${i}</button>`).join('')}</div>`).join('');$('#io').querySelectorAll('[data-type="DI"]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.channel);sim.inputs[i]=!sim.inputs[i];renderIO();});}
function applyProject(p){
  requireIdle();if(p.modelId!==modelId&&(live.state.phase&&live.state.phase!=='disconnected'))throw Error('请先断开实机再切换项目型号');const previous=editor?{modelId,points,name:$('#project-name').value,workspace:saveWorkspace(editor)}:null;
  loading=true;
  try{points=p.points;modelId=p.modelId;useModel(modelId);sim=isLive()?live:offline;$('#project-name').value=p.name;loadWorkspace(editor,p.workspace);if(editor.getAllBlocks(false).length>500)throw new Error('积木数量超过 500');}
  catch(e){if(previous){points=previous.points;modelId=previous.modelId;useModel(modelId);sim=isLive()?live:offline;$('#project-name').value=previous.name;loadWorkspace(editor,previous.workspace);}throw new Error('无法载入积木程序：'+e.message);}
  finally{loading=false;renderCatalog();setMode(jointMode);renderPoints();}
  sim.setModel(modelId);configureSpeed();sim.outputs.fill(false);sim.inputs.fill(false);sim.status='idle';renderIO();scene?.clearTrace();persist();updateControls();updateReadouts();loadGeometry();
}
async function loadGeometry(){const request=++modelRequest;modelLoading=true;modelReady=false;updateControls();try{if(!scene)throw new Error('三维渲染不可用');const loaded=await scene.setModel(currentModel(),sim.q);if(request!==modelRequest)return;modelReady=loaded;log(currentModel().label+' 真实几何已载入');}catch(e){if(request===modelRequest)toast(e.message,true);}finally{if(request===modelRequest){modelLoading=false;updateControls();}}}
function loadDemo(){requireIdle();if(isLive())throw Error('实机不载入离线示例点位');if(points.length&&!confirm('载入示例会替换当前点位和积木程序。建议先保存项目。继续吗？'))return;applyProject({schemaVersion:2,geometry:currentModel().revision,modelId,name:'演示项目 · 双点往返',points:[{id:'demo-a',name:'P01 · 准备位',q:[...currentModel().home]},{id:'demo-b',name:'P02 · 作业位',q:currentModel().home.map((v,i)=>v+(i===0?25:0))}],workspace:demoWorkspace()});toast('示例已载入：重复两次往返，并设置 DO0');}
function dialog(html){$('#dialog-content').innerHTML=html;$('#info-dialog').showModal();}
function confirmLive(message){
 const modal=$('#live-confirm-dialog');if(modal.open)throw Error('请先完成当前确认');
 $('#live-confirm-message').textContent=message;modal.returnValue='';
 return new Promise(resolve=>{modal.addEventListener('close',()=>resolve(modal.returnValue==='confirm'),{once:true});modal.showModal();});
}
$('#live-confirm-ok').onclick=()=>$('#live-confirm-dialog').close('confirm');
$('#live-confirm-cancel').onclick=()=>$('#live-confirm-dialog').close('cancel');
window.addEventListener('blur',()=>{const modal=$('#live-confirm-dialog');if(modal.open)modal.close('cancel');});

$('#joint-tab').onclick=()=>setMode(true);$('#cart-tab').onclick=()=>setMode(false);
function configureSpeed(){const e=$('#speed');e.min=isLive()?'.5':'5';e.max=isLive()?'50':'100';e.step=isLive()?'.5':'5';e.value=String(sim.speed);e.setAttribute('aria-label',isLive()?'实机指令速度':'运动速度倍率');renderSpeed();}
function renderSpeed(){
 $('.speed-label span').textContent=isLive()?'实机指令速度':'运动速度倍率';$('#speed-value').textContent=isLive()?sim.speed.toFixed(1)+' mm/s · °/s':sim.speed+'%';
 $('#speed-note').textContent=!isLive()?'':live.busy&&live.activeSpeed?'本次 '+live.activeSpeed+'；调整值在下一次点动 / 下一条指令生效':'直线与 Z 轴：mm/s；单轴旋转：°/s。范围 0.5–50。';
}

$('#speed').oninput=()=>{sim.speed=Number($('#speed').value);renderSpeed();};
$('#home').onclick=guard(()=>{requireMotion();sim.move(currentModel().home);});
$('#cad-pose').onclick=guard(()=>{requireMotion();fitAfterMotion=true;sim.move(currentModel().cadReferenceQ||[0,0,0,0,0,0]);});
$('#zero').onclick=guard(()=>{requireMotion();sim.move([0,0,0,0,0,0]);});
$('#save-point').onclick=guard(()=>{requireIdle();if(isLive()&&!live.validFeedback)throw Error('请先获得有效实机反馈');if(!isLive())requireMotion();if(points.length>=500)throw new Error('点位数量已达 500 上限');points.push({id:crypto.randomUUID(),name:$('#point-name').value.trim()||`P${String(points.length+1).padStart(2,'0')}`,q:[...sim.q],...(isLive()?{pose:[...live.pose]}:{})});$('#point-name').value='';renderPoints();persist();toast('当前关节姿态已记录');});
$('#run').onclick=guard(async()=>{requireMotion();if(isLive()){if(editor.getAllBlocks(false).some(b=>['robot_setdo','robot_di'].includes(b.type)))throw Error('实机 I/O 尚未映射，请移除相关积木');if(!await confirmLive('该程序将驱动卡号 110 的真实机械臂。确认点位、周围空间及急停可用后执行？'))return;requireMotion();}const commands=compile(editor,points,sim);scene?.clearTrace();sim.start(commands);$('#blockly').querySelectorAll('input').forEach(e=>e.blur());document.activeElement?.blur();updateControls();});
$('#pause').onclick=()=>sim.pause();$('#stop').onclick=()=>{endHeldJog();sim.stop();editor.highlightBlock(null);updateControls();};
$('#load-demo').onclick=guard(loadDemo);
$('#project-name').oninput=persist;
$('#new-project').onclick=guard(()=>{requireIdle();if(!confirm('新建将清空当前工作区。已导出的项目不受影响，继续吗？'))return;applyProject({schemaVersion:2,...(isLive()?{deviceCard:110}:{}),geometry:currentModel().revision,modelId,name:'未命名机器人程序',points:[],workspace:{}});toast(isLive()?'已新建实机项目':'已新建离线项目');});
$('#save-project').onclick=guard(async()=>{const text=JSON.stringify(project(),null,2);if(window.desktop){if(!await window.desktop.saveProject(text))return;}else{const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='robot-project.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}toast('项目已保存为 JSON 文件');});
$('#open-project').onclick=guard(async()=>{requireIdle();if(!confirm('打开项目会替换当前工作区，继续吗？'))return;if(window.desktop){const text=await window.desktop.openProject();if(text!==null){applyProject(parseProject(text));toast('项目已打开');}}else $('#file-input').click();});
$('#file-input').onchange=guard(async e=>{const file=e.target.files[0];e.target.value='';if(file){if(file.size>2000000)throw new Error('项目文件超过 2 MB');applyProject(parseProject(await file.text()));toast('项目已打开');}});
$('#about').onclick=()=>{if(isLive()){dialog('<h2>慧灵 ZARM1832 · 机械臂信息</h2><pre style="white-space:pre-wrap">'+escape(JSON.stringify({model:'ZARM1832',ip:'192.168.0.110',card:110,sdk:'2.0.0.29',firmware:'尚未接入版本查询',...live.state},null,2))+'</pre><p>三维关节由反馈驱动；Z 绝对高度需配准。绿箭头表示控制器 R 角度，实体法兰零向仍需现场核验。停止请求不能替代实体急停。</p>');return;}const m=currentModel();dialog('<span class="eyebrow">REAL GEOMETRY / 02</span><h2>'+escape(m.label)+'</h2><p>'+escape(m.sourceNote)+'</p><p>已接入 FR3/5/10/16/20/30 V6 和新款 SimBOX NOVA2/5，共 8 个真实几何模型。其他型号尚未接入，不能使用通用模型替代。</p><p>法奥与新款 NOVA 均直接使用官网 STEP 装配文件，保留全部实体并按连杆绑定。法奥关节链参考 URDF 与 DH；FR20 的源文件是 J1=30° 的装配姿态。“STEP 装配姿态”可恢复源文件姿态进行对照。</p><p>坐标显示为本地模型法兰坐标，无工具偏置；基坐标右手系，姿态为 Rz·Ry·Rx。NOVA 关节正方向和法兰姿态约定仍需与实机对照。</p><p><b>尚未连接真实设备，未进行出厂补偿标定或碰撞检测。</b>厂家模型不等于已验证的真机数字孪生。</p><p class="source-text">来源：'+escape(m.sourceUrl)+'</p><p class="source-text">模型版本：'+escape(m.revision)+'</p>');};
$('#show-log').onclick=()=>dialog('<h2>运行日志</h2><div class="logs">'+logs.map(l=>`<p class="${l.type}"><time>${l.time}</time> ${escape(l.message)}</p>`).join('')+'</div>');
$('#close-dialog').onclick=()=>$('#info-dialog').close();
$('#model-calibration').onclick=guard(()=>{
 requireIdle();if(!live.validFeedback)throw Error('请先连接机器人，获得有效且静止的实机反馈');
 const z=live.pose[2],saved=scene.getDisplayCalibration();
 dialog('<h2>模型高度配准</h2><p>只调整三维显示，不修改机器人坐标、点位或运动指令。</p><p>当前采样 Z：<strong>'+z.toFixed(3)+' mm</strong>。请测量底座安装平面到末端法兰底面的垂直高度。</p><label>实测高度（mm）<input id="measured-height" type="number" min="0" max="1500" step="0.1"></label><p>未配准时仅显示相对升降。当前状态：'+(Number.isFinite(saved.zZeroHeightMm)?'已配准':'未配准')+'</p><button id="apply-height" class="primary">应用显示配准</button> <button id="clear-height">清除配准</button>');
 $('#apply-height').onclick=guard(()=>{requireIdle();if(!live.validFeedback||Math.abs(live.pose[2]-z)>.2)throw Error('机器人位置已变化，请关闭后重新采样');const input=$('#measured-height');if(input.value==='')throw Error('请填写实测高度');scene.setDisplayCalibration(heightCalibration(z,Number(input.value)));$('#info-dialog').close();toast('模型高度已配准；控制器坐标和点位未修改');});
 $('#clear-height').onclick=()=>{scene.setDisplayCalibration({});$('#info-dialog').close();toast('已切回相对高度显示');};
});

window.addEventListener('keydown',e=>{if(e.key==='Escape'&&sim.busy){sim.stop();editor.highlightBlock(null);}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&sim.status==='running'){isLive()?live.stop():sim.pause();log('窗口不可见，已停止实机或暂停仿真');}});
renderCatalog();renderAxes();renderIO();
try{scene=createScene($('#scene'));}catch(e){$('#scene').insertAdjacentHTML('beforeend','<div class="webgl-error">无法创建三维视图，请启用显卡加速或更新显卡驱动。</div>');log('三维渲染不可用：'+e.message,'error');}
editor=createEditor($('#blockly'),()=>points);
editor.addChangeListener(event=>{if(event.isUiEvent)return;$('#block-count').textContent=editor.getAllBlocks(false).length+' 条积木';persist();});
new ResizeObserver(()=>resizeEditor(editor)).observe($('#blockly'));
try{const saved=localStorage.getItem(STORAGE_KEY);if(saved){applyProject(parseProject(saved));log('已恢复上次项目');}else loadDemo();}catch(e){toast('本机项目恢复失败：'+e.message,true);renderPoints();sim.setModel(modelId);loadGeometry();}
$('#reset-view').onclick=()=>scene?.resetCamera();$('#top-view').onclick=()=>scene?.top();$('#clear-trace').onclick=()=>scene?.clearTrace();
let previous=performance.now(),readoutTime=0;
function frame(time){const dt=(time-previous)/1000;previous=time;sim.tick(dt);scene?.update(sim.q,sim.status==='running',isLive()&&live.validFeedback?live.state.encoder:null);scene?.render();if(time-readoutTime>80){updateReadouts();readoutTime=time;}requestAnimationFrame(frame);}requestAnimationFrame(frame);
window.addEventListener('beforeunload',()=>{try{if(editor&&(dirty||saveTimer))localStorage.setItem(STORAGE_KEY,JSON.stringify(project()));}catch{}});
installVision({
  getState:()=>({model:currentModel(),q:[...sim.q],pose:isLive()?live.pose:pose(sim.q),speed:sim.speed}),
  requireIdle:()=>{if(isLive())throw Error('实机视觉抓取尚未验收');requireMotion();},
  preview:nodes=>scene?.setPoints(nodes,currentModel()),
  run:commands=>{requireMotion();sim.start(commands);updateControls();},
  addPoints:nodes=>{requireMotion();if(points.length+nodes.length>500)throw new Error('点位库超过 500 上限');nodes.forEach(n=>points.push({id:crypto.randomUUID(),name:n.name,q:[...n.q]}));renderPoints();persist();},
  refresh:()=>{resizeEditor(editor);scene?.resetCamera();}
});



window.addEventListener('blur',()=>{if(isLive()&&live.busy)live.stop();});
setInterval(()=>{if(!isLive()||!window.desktop)return;live.heartbeat();live.poll();},200);
function renderConnection(){
 const box=$('.connection-card');
 if(!isLive()){box.innerHTML='<strong>离线仿真环境</strong><p>无需连接控制器</p>';return;}
 box.innerHTML=`<strong>慧灵实机 · 卡号 110</strong><p>Ethernet · 192.168.0.110</p><p id="live-state">未连接</p><p id="live-error" hidden></p><div style="display:grid;gap:7px"><button id="live-connect">连接机器人</button><button id="live-disconnect">断开连接</button><button id="live-init">初始化</button><p id="live-init-note" style="margin:0;line-height:1.6"></p><button id="live-info">机械臂信息</button><details><summary>连接与初始化参数</summary><label>SDK 文件夹<input id="live-sdk" style="width:100%"></label><label>Python<input id="live-python" style="width:100%"></label><label>Z 有效行程 mm<input id="live-z" type="number" value="180" readonly style="width:100%"></label><p>generation=5；Z 行程 180 mm。初始化后可直接点动。长按单次最多 60 mm / ° 或约 8 秒，松开立即请求停止。</p></details></div>`;
 $('#live-sdk').value='E:\\DeskTop\\GPT\\慧灵sdk\\PYSDK\\Win_x64\\Win_Python_x64_2.0.0.29';$('#live-python').value='C:\\Program Files\\Python313\\python.exe';
 $('#live-connect').onclick=guard(()=>live.connect({card:110,sdk:$('#live-sdk').value,python:$('#live-python').value}));
 $('#live-disconnect').onclick=guard(()=>live.disconnect());
 $('#live-init').onclick=guard(async()=>{if(await confirmLive('将按 Z 行程 180 mm 初始化，完成后可直接点动。确认设备静止且周围安全？'))await live.initialize(Number($('#live-z').value));});
 $('#live-info').onclick=()=>$('#about').click();
}
