import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion} from 'three';
import {calibrate,syntheticSamples,poseMatrix,matrixPose,qualityPassed,localize3D,localizePlane,planGrasp,detectColorBlob} from '../src/vision-math.js';
import {getModel} from '../src/catalog.js';
import {forward} from '../src/kinematics.js';
function closePose(a,b,mm=.0001,rad=.000001){const A=poseMatrix(a),B=poseMatrix(b);assert.ok(new Vector3().setFromMatrixPosition(A).distanceTo(new Vector3().setFromMatrixPosition(B))*1000<mm);assert.ok(new Quaternion().setFromRotationMatrix(A).angleTo(new Quaternion().setFromRotationMatrix(B))<rad);}
test('color localization finds centroid and axis, rejects ambiguity and clipped objects',()=>{
 const data=new Uint8ClampedArray(100*100*4),rect=(x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)data.set([208,64,48,255],4*(j*100+i));};
 rect(20,30,40,10);let b=detectColorBlob(data,100,100,[208,64,48],20,50);assert.equal(b.u,39.5);assert.equal(b.v,34.5);assert.equal(b.area,400);assert.equal(b.angle,0);assert.ok(b.elongation>10);
 rect(20,60,40,10);assert.throws(()=>detectColorBlob(data,100,100,[208,64,48],20,50),/多个/);
 data.fill(0);rect(0,30,40,10);assert.throws(()=>detectColorBlob(data,100,100,[208,64,48],20,50),/边界/);
 data.fill(0);assert.throws(()=>detectColorBlob(data,100,100,[208,64,48],20,50),/未检测/);
});
for(const mode of ['eye-in-hand','eye-to-hand']){
 test(mode+' recovers known extrinsics from paired poses with independent holdout',()=>{const result=calibrate(syntheticSamples(mode),mode);closePose(result.transform,mode==='eye-in-hand'?[35,-20,80,178,-12,17]:[500,100,900,170,8,-25]);assert.equal(result.fit.count,10);assert.equal(result.check.count,4);assert.ok(qualityPassed(result,.001,.001));});
 test(mode+' rejects inconsistent validation samples without fitting them',()=>{const s=syntheticSamples(mode);s[13].target[0]+=25;const result=calibrate(s,mode);assert.ok(result.fit.maxMm<.001);assert.ok(result.check.maxMm>20);assert.equal(qualityPassed(result,2,1),false);});
}
test('single-axis and translation-only calibration samples are rejected',()=>{for(const rotate of [false,true]){const X=poseMatrix([20,30,100,5,10,0]),Y=poseMatrix([400,0,200,0,0,0]);const samples=Array.from({length:10},(_,i)=>{const g=poseMatrix([i*10,0,300,0,0,rotate?i*10:0]);return{robot:matrixPose(g),target:matrixPose(X.clone().invert().multiply(g.clone().invert()).multiply(Y)),role:i<8?'fit':'check'};});assert.throws(()=>calibrate(samples,'eye-in-hand'),/退化/);}});
test('sample count and finite pose validation',()=>{assert.throws(()=>calibrate([],'eye-in-hand'));assert.throws(()=>poseMatrix([NaN,0,0,0,0,0]));assert.throws(()=>calibrate(syntheticSamples('eye-in-hand'),'bad'));});
test('coordinate chain differs for wrist and fixed cameras',()=>{const calibration={mode:'eye-in-hand',transform:[20,0,30,0,0,0]};closePose(localize3D(calibration,[100,200,300,0,0,90],[10,0,100,0,0,0]),[100,230,430,0,0,90]);closePose(localize3D({...calibration,mode:'eye-to-hand'},[100,200,300,0,0,90],[10,0,100,0,0,0]),[30,0,130,0,0,0]);});
test('pixel ray intersects known plane with distortion correction',()=>{const cal={mode:'eye-to-hand',transform:[100,200,1000,180,0,0]},k={width:1280,height:960,fx:800,fy:800,cx:640,cy:480,k1:.08,k2:0,p1:0,p2:0,k3:0};const x=.2,y=.1,rad=1+.08*(x*x+y*y),pixel=[640+800*x*rad,480+800*y*rad];closePose(localizePlane(cal,[0,0,0,0,0,0],pixel,k,0,30),[300,100,0,0,0,30],.001);assert.throws(()=>localizePlane(cal,[0,0,0,0,0,0],pixel,k,2000),/后方/);assert.throws(()=>localizePlane(cal,[0,0,0,0,0,0],[-1,0],k,0));});
test('TCP offset is removed to produce flange target; all segments preplanned',()=>{const model=getModel(),baseFlange=forward(model.home,model).matrix,tcp=[0,0,40,0,0,0],object=matrixPose(baseFlange.clone().multiply(poseMatrix(tcp)));const result=planGrasp(model,model.home,object,[0,0,0,0,0,0],tcp,10,20);assert.equal(result.paths.length,3);closePose(result.nodes[1].flange,matrixPose(baseFlange));const actual=forward(result.nodes[1].q,model).matrix;assert.ok(new Vector3().setFromMatrixPosition(actual).distanceTo(new Vector3().setFromMatrixPosition(baseFlange))<.0002);assert.throws(()=>planGrasp(model,model.home,[10000,0,0,0,0,0],[0,0,0,0,0,0],tcp,10),/不可达/);});
