import {Matrix4,Vector3} from 'three';
export const DISPLAY_CALIBRATION_KEY='robot-studio-huiling-display-v1';
export function validDisplayCalibration(raw){return raw&&Number.isFinite(raw.zZeroHeightMm)&&raw.zZeroHeightMm>=-1000&&raw.zZeroHeightMm<=2000?{zZeroHeightMm:raw.zZeroHeightMm}:{};}
export function heightCalibration(zMm,heightMm){if(!Number.isFinite(zMm)||!Number.isFinite(heightMm)||heightMm<0||heightMm>1500)throw Error('请输入 0–1500 mm 的实测法兰底面高度');const result=validDisplayCalibration({zZeroHeightMm:heightMm-zMm});if(!Number.isFinite(result.zZeroHeightMm))throw Error('配准数值超出范围');return result;}
const move=(source,destination,angle)=>new Matrix4().makeTranslation(...destination).multiply(new Matrix4().makeRotationZ(angle)).multiply(new Matrix4().makeTranslation(-source[0],-source[1],-source[2]));
export function huilingDisplayPose(rig,e,calibration={},anchorZ){
 if(!e||!['angle1','angle2','z','r','x','y'].every(k=>Number.isFinite(e[k])))return {valid:false,reason:'等待有效实机反馈'};
 const a=e.angle1*Math.PI/180,b=(e.angle1+e.angle2)*Math.PI/180,r=e.r*Math.PI/180,[l1,l2]=rig.lengths;
 const ex=l1*Math.cos(a),ey=l1*Math.sin(a),wx=ex+l2*Math.cos(b),wy=ey+l2*Math.sin(b);
 const errorMm=Math.hypot(wx-e.x/1000,wy-e.y/1000)*1000;
 if(errorMm>2)return {valid:false,reason:'反馈 XY 与关节角度不一致，暂停模型联动',errorMm};
 const calibrated=Number.isFinite(calibration.zZeroHeightMm);
 const h=calibrated?(e.z+calibration.zZeroHeightMm)/1000:rig.flangeBottom+(e.z-(Number.isFinite(anchorZ)?anchorZ:e.z))/1000;
 const dz=h-rig.flangeBottom,{shoulder:s,elbow:j,wrist:w}=rig.sourcePivots;
 return {valid:true,calibrated,errorMm,heightMm:h*1000,matrices:{base:new Matrix4(),carriage:new Matrix4().makeTranslation(0,0,dz),upper:move(s,[s[0],s[1],s[2]+dz],a-rig.sourceAngles[0]),forearm:move(j,[ex,ey,j[2]+dz],b-rig.sourceAngles[1]),wrist:move(w,[wx,wy,w[2]+dz],r-rig.sourceAngles[1])},tcp:new Vector3(e.x/1000,e.y/1000,h),radians:r};
}
