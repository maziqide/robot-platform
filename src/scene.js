import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { forward,transform } from './kinematics.js';
import {huilingDisplayPose,validDisplayCalibration,DISPLAY_CALIBRATION_KEY} from './huiling-model.js';
export function createScene(container) {
  const scene=new T.Scene();scene.background=new T.Color('#111a25');
  const camera=new T.PerspectiveCamera(38,1,.01,50);camera.up.set(0,0,1);
  const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;container.appendChild(renderer.domElement);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.2;controls.maxDistance=12;
  const light=new T.DirectionalLight('#ffffff',3);light.position.set(2,-3,5);light.castShadow=true;light.shadow.mapSize.set(2048,2048);Object.assign(light.shadow.camera,{left:-3,right:3,top:3,bottom:-3});light.shadow.normalBias=.003;scene.add(light);scene.add(new T.HemisphereLight('#d9eaff','#273442',2));
  const floor=new T.Mesh(new T.PlaneGeometry(20,20),new T.MeshStandardMaterial({color:'#111b28',roughness:.9}));floor.position.z=-.006;floor.receiveShadow=true;scene.add(floor);
  const grid=new T.GridHelper(6,60,'#37536d','#24364a');grid.rotation.x=Math.PI/2;grid.position.z=-.005;scene.add(grid);scene.add(new T.AxesHelper(.2));
  const robotGroup=new T.Group(),targetGroup=new T.Group();scene.add(robotGroup,targetGroup);
  const tcp=new T.AxesHelper(.12);scene.add(tcp);
  const heading=new T.ArrowHelper(new T.Vector3(1,0,0),new T.Vector3(),.065,0x51dfba,.014,.008);heading.visible=false;scene.add(heading);
  let rig=null,anchorZ=null,displayCalibration={};try{displayCalibration=validDisplayCalibration(JSON.parse(localStorage.getItem(DISPLAY_CALIBRATION_KEY)));}catch{}
  const traceGeometry=new T.BufferGeometry(),trace=new T.Line(traceGeometry,new T.LineBasicMaterial({color:'#51dfba',transparent:true,opacity:.7}));scene.add(trace);
  let model=null,meshes=[],request=0,tracePoints=[],last=null,center=new T.Vector3(0,0,.4),radius=.8;
  function dispose(group){group.traverse(c=>{c.geometry?.dispose();if(c.material)for(const m of Array.isArray(c.material)?c.material:[c.material])m.dispose();});group.clear();}
  function clearTrace(){tracePoints=[];last=null;traceGeometry.setFromPoints([]);}
  function resetCamera(){if(model){robotGroup.updateMatrixWorld(true);const box=new T.Box3().setFromObject(robotGroup);box.getCenter(center);radius=Math.max(.25,box.getSize(new T.Vector3()).length()*.5);}camera.position.copy(center).add(new T.Vector3(1,-1.5,.9).normalize().multiplyScalar(radius/Math.sin(camera.fov*Math.PI/360)*1.08));controls.target.copy(center);controls.update();}
  async function setModel(definition,q){
    const token=++request;model=null;dispose(robotGroup);meshes=[];clearTrace();tcp.visible=false;
    container.dataset.modelState='loading';container.dataset.modelId=definition.id;rig=null;anchorZ=null;heading.visible=false;
    if(definition.live){
      const [response,rigResponse]=await Promise.all([fetch(definition.assembly),fetch('./models/huiling-zarm1832/rig.json')]);if(!response.ok||!rigResponse.ok)throw Error('装配模型或配准数据缺失');
      const [data,registration]=await Promise.all([response.json(),rigResponse.json()]);if(token!==request)return false;rig=registration;
      const normalization=new T.Matrix4().fromArray(rig.normalization);const groups=new Map(Object.entries(rig.groups).flatMap(([group,ids])=>ids.map(id=>[id,group])));
      if(groups.size!==data.meshes.length)throw Error('模型零件分组不完整');
      data.meshes.forEach((item,i)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(item.position,3));g.setIndex(item.index);g.applyMatrix4(normalization);g.computeVertexNormals();const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:0xc2c9d1,roughness:.5}));mesh.matrixAutoUpdate=false;mesh.castShadow=true;mesh.receiveShadow=true;robotGroup.add(mesh);meshes.push({mesh,group:groups.get(i)});});
      model=definition;update(q,false);resetCamera();container.dataset.modelState='ready';container.dataset.meshCount=String(data.meshes.length);return true;
    }
    const items=definition.links.flatMap(link=>link.visuals.map(v=>({link:link.name,...v}))),loader=new STLLoader();
    const results=await Promise.allSettled(items.map(async v=>{const raw=await loader.loadAsync(v.url);if(!raw.attributes.position?.count)throw new Error('空网格');raw.deleteAttribute('normal');const geometry=mergeVertices(raw,.000001);raw.dispose();geometry.computeVertexNormals();const color=new T.Color('#c2c9d1'),material=new T.MeshStandardMaterial({color,metalness:.18,roughness:.47});const mesh=new T.Mesh(geometry,material);mesh.castShadow=true;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;return{mesh,link:v.link,local:transform(v.xyz,v.rpy).multiply(new T.Matrix4().makeScale(...v.scale))};}));
    if(token!==request||results.some(r=>r.status==='rejected')){
      results.forEach(r=>{if(r.status==='fulfilled'){r.value.mesh.geometry.dispose();r.value.mesh.material.dispose();}});
      if(token!==request)return false;
      container.dataset.modelState='error';throw new Error('模型加载失败，请检查本地模型文件完整性');
    }
    model=definition;meshes=results.map(r=>r.value);meshes.forEach(x=>robotGroup.add(x.mesh));tcp.visible=true;update(q,false);
    robotGroup.updateMatrixWorld(true);const box=new T.Box3().setFromObject(robotGroup);box.getCenter(center);radius=Math.max(.4,box.getSize(new T.Vector3()).length()*.5);resetCamera();
    container.dataset.modelState='ready';container.dataset.meshCount=String(meshes.length);return true;
  }
  function update(q,record,feedback=null){
    if(!model)return;
    if(model.live){
      if(feedback&&anchorZ===null)anchorZ=feedback.z;
      const p=huilingDisplayPose(rig,feedback,displayCalibration,anchorZ);
      container.dataset.feedbackState=p.valid?(p.calibrated?'calibrated':'relative-height'):'unavailable';
      container.dataset.feedbackErrorMm=Number.isFinite(p.errorMm)?p.errorMm.toFixed(3):'';
      for(const {mesh,group} of meshes){mesh.matrix.copy(p.valid?p.matrices[group]:new T.Matrix4());mesh.matrixWorldNeedsUpdate=true;mesh.material.transparent=!p.valid&&group!=='base';mesh.material.opacity=mesh.material.transparent ? .25 : 1;}
      tcp.visible=false;heading.visible=p.valid;
      if(p.valid){heading.position.copy(p.tcp);heading.setDirection(new T.Vector3(Math.cos(p.radians),Math.sin(p.radians),0));container.dataset.flangeHeightMm=p.heightMm.toFixed(3);container.dataset.jointAngles=[feedback.angle1,feedback.angle2,feedback.r].join(',');}else{delete container.dataset.flangeHeightMm;delete container.dataset.jointAngles;}
      const caption=document.querySelector('#geometry-caption');if(caption)caption.textContent=p.valid?'慧灵 ZARM1832 · 关节反馈联动 · '+(p.calibrated?'Z 高度已配准':'Z 仅显示相对升降，绝对高度待配准')+' · 绿箭头为 R 方向':'慧灵 ZARM1832 · '+p.reason+' · 淡色为参考装配';
      return;
    }
    const f=forward(q,model);
    meshes.forEach(x=>{x.mesh.matrix.copy(f.linkMatrices[x.link]).multiply(x.local);x.mesh.matrixWorldNeedsUpdate=true;});
    tcp.position.copy(f.position);tcp.quaternion.copy(f.quaternion);
    if(record&&(!last||last.distanceTo(f.position)>.003)){tracePoints.push(f.position.clone());if(tracePoints.length>2500)tracePoints.shift();traceGeometry.setFromPoints(tracePoints);last=f.position.clone();}
  }
  function setPoints(points,definition){dispose(targetGroup);if(definition.live)return;points.forEach(p=>{const m=new T.Mesh(new T.SphereGeometry(.009,12,12),new T.MeshBasicMaterial({color:'#e5b65f'}));m.position.copy(forward(p.q,definition).position);targetGroup.add(m);});}
  function resize(){const {width,height}=container.getBoundingClientRect();if(!width||!height)return;renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();}
  new ResizeObserver(resize).observe(container);resize();resetCamera();
  return {setDisplayCalibration(value){displayCalibration=validDisplayCalibration(value);localStorage.setItem(DISPLAY_CALIBRATION_KEY,JSON.stringify(displayCalibration));anchorZ=null;},getDisplayCalibration(){return {...displayCalibration};},setModel,update,setPoints,resetCamera,clearTrace,render(){controls.update();renderer.render(scene,camera);},top(){camera.position.copy(center).add(new T.Vector3(0,0,radius*3));controls.target.copy(center);controls.update();}};
}
