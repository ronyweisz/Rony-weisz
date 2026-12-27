// Sensor acquisition: Bluetooth link to LILYGO-IMU, firmware imu_bridge, unchanged.
// The app only listens to the angle characteristic (…321…). It never opens the command
// characteristic, so it cannot press TENS buttons or change the intensity.
import {meanGravity,tiltBetween,swingAxis,shankAngle,gravity} from './timing.js';
import {emit} from './bus.js';
import {L} from './i18n.js';
import {truth,PLAN} from './demo-model.js';

const uuid=n=>'980fc32'+n+'-99a6-45dd-a1ef-80531b125b50';
const clock=()=>performance.now();
export const sensor={linked:false,connecting:false,demo:false,latest:null,recent:[],calibration:null,doubts:[],received:0,lost:0,name:''};
let device,samples,demoTimer;
export const fresh=()=>sensor.linked && !!sensor.latest && clock()-sensor.latest.arrival<500;
export const rate=()=>fresh()?sensor.recent.filter(s=>s.arrival>sensor.latest.arrival-1000).length:NaN;

function take(s){
  if(Math.abs(s.pitch)>90 || Math.abs(s.yaw)>180 || Math.abs(s.roll)>180) return;
  s.shank=shankAngle(sensor.calibration,s.pitch,s.roll);
  const p=sensor.latest;
  if(p){
    if(s.ms<p.ms-1000) doubt('restart');
    const d=(s.index-p.index)&255;
    if(d>1 && d<128) sensor.lost+=d-1;
  }
  sensor.received++;
  sensor.latest=s;
  sensor.recent.push(s);
  while(sensor.recent[0].arrival<s.arrival-8000) sensor.recent.shift();
  emit('sample',s);
}
function accept(event){
  const v=event.target.value;
  if(v.byteLength!==20 || v.getUint8(0)!==1) return;
  take({arrival:clock(),ms:v.getUint32(1,true),index:v.getUint8(5),
    yaw:v.getInt16(6,true)/100,pitch:v.getInt16(8,true)/100,roll:v.getInt16(10,true)/100,
    missing:v.getUint32(12,true),errors:v.getUint32(16,true)});
}
function doubt(why){
  if(sensor.calibration && !sensor.doubts.includes(why)){sensor.doubts.push(why);emit('state')}
}
export const doubtText=why=>({
  restart:L('הבקר אותחל אחרי הכיול.','The controller restarted after the calibration.'),
  dropped:L('החיישן התנתק אחרי הכיול. ודא שלא זז על הרגל.','The sensor disconnected after the calibration. Check that it did not move on the leg.'),
  old:L('עברה יותר מחצי שעה מהכיול.','The calibration is more than half an hour old.')}[why]);
export function calibrationDoubts(){
  const c=sensor.calibration;
  return c?.axis?[...sensor.doubts,...(Date.now()-new Date(c.at)>18e5?['old']:[])]:[];
}
async function subscribe(){
  const server=await device.gatt.connect(),service=await server.getPrimaryService(uuid(0)),c=await service.getCharacteristic(uuid(1));
  c.addEventListener('characteristicvaluechanged',accept);
  await c.startNotifications();
  samples=c;
  sensor.linked=true;
  emit('state');
}
async function dropped(){
  samples?.removeEventListener('characteristicvaluechanged',accept);
  samples=null;
  sensor.linked=false;
  doubt('dropped');
  emit('state');
  const lost=device;
  emit('say',{text:L('החיישן התנתק, מנסה להתחבר שוב.','Sensor disconnected, reconnecting.'),level:'warn'});
  for(let i=0;i<20 && device===lost;i++){
    try{
      await subscribe();
      emit('say',{text:L('החיישן חזר. הפער מסומן בנתונים.','The sensor is back. The gap is marked in the data.'),level:'good'});
      return;
    }catch{await new Promise(r=>setTimeout(r,700+i*150))}
  }
  if(device===lost){device=null;emit('state');emit('say',{text:L('החיישן לא חזר. בדוק את הסוללה וחבר מחדש.','The sensor did not return. Check its battery and connect again.'),level:'bad'})}
}
export function disconnect(){
  clearInterval(demoTimer);
  const d=device;
  device=null;
  d?.removeEventListener('gattserverdisconnected',dropped);
  samples?.removeEventListener('characteristicvaluechanged',accept);
  samples=null;
  Object.assign(sensor,{linked:false,demo:false,latest:null,recent:[],received:0,lost:0});
  if(d?.gatt.connected) d.gatt.disconnect();
  emit('state');
}
export async function connect(){
  if(!navigator.bluetooth) throw Error(L('בדפדפן הזה אין Bluetooth. פתח ב־Chrome באנדרואיד, או ב־Chrome או Edge במחשב.','This browser has no Bluetooth. Use Chrome on Android, or Chrome or Edge on a computer.'));
  disconnect();
  sensor.connecting=true;
  emit('state');
  try{
    device=await navigator.bluetooth.requestDevice({filters:[{services:[uuid(0)]}]});
    sensor.name=device.name||'LILYGO-IMU';
    device.addEventListener('gattserverdisconnected',dropped);
    await subscribe();
    sensor.calibration=null;
    sensor.doubts=[];
  }catch(e){
    disconnect();
    if(e.name==='NotFoundError') return false; // chooser closed
    throw Error(L('החיבור נכשל. ודא שהבקר דולק ושאינו מחובר למכשיר אחר.','Connection failed. Check that the controller is on and not connected to another device.'));
  }finally{sensor.connecting=false;emit('state')}
  return true;
}

// ---------- calibration, same definition as before: 0 when standing, positive with the ankle behind the knee ----------
export function steadiness(ms=500){ // largest tilt away from the mean, in degrees
  const part=sensor.recent.filter(s=>s.arrival>clock()-ms);
  if(!fresh() || part.length<ms/25) return {ok:false,spread:NaN};
  const g=meanGravity(part),spread=Math.max(...part.map(s=>tiltBetween(g,gravity(s.pitch,s.roll))));
  return {ok:spread<2,spread,g};
}
export const bendNow=()=>sensor.calibration && fresh()?tiltBetween(sensor.calibration.still,gravity(sensor.latest.pitch,sensor.latest.roll)):NaN;
const refresh=()=>{for(const s of sensor.recent) s.shank=shankAngle(sensor.calibration,s.pitch,s.roll)};
export function setStill(){
  const s=steadiness();
  if(!s.ok) return false;
  sensor.calibration={still:s.g,at:new Date().toISOString(),still_spread_deg:+s.spread.toFixed(2)};
  sensor.doubts=[];
  refresh();emit('state');
  return true;
}
export function setBent(){
  const s=steadiness();
  if(!s.ok) return {ok:false,reason:'moving'};
  const tilt=tiltBetween(sensor.calibration.still,s.g);
  if(tilt<20 || tilt>150) return {ok:false,reason:'small',tilt};
  sensor.calibration={...sensor.calibration,axis:swingAxis(sensor.calibration.still,s.g),bend_deg:+tilt.toFixed(1),bend_spread_deg:+s.spread.toFixed(2),at:new Date().toISOString()};
  refresh();emit('state');
  return {ok:true,tilt};
}

// ---------- demo sensor: synthetic samples through the same path ----------
const D=Math.PI/180,U=[.98,.1,.1719].map((x,_,a)=>x/Math.hypot(...a));
const V=(()=>{const v=[.1,.3,-.9],k=v[0]*U[0]+v[1]*U[1]+v[2]*U[2],w=v.map((x,i)=>x-k*U[i]),n=Math.hypot(...w);return w.map(x=>x/n)})();
export const mounted=a=>{const g=U.map((x,i)=>x*Math.cos(a*D)+V[i]*Math.sin(a*D));return {pitch:-Math.asin(g[0])/D,roll:Math.atan2(g[1],g[2])/D}};
export const demoCalibration=()=>({still:U,axis:swingAxis(U,U.map((x,i)=>x*Math.cos(60*D)+V[i]*Math.sin(60*D))),at:new Date().toISOString(),bend_deg:60,still_spread_deg:.1,bend_spread_deg:.1});
export const demoPose={mode:'still',start:0};
export const demoAngle=t=>demoPose.mode==='bent'?65:demoPose.mode==='run'?truth(Math.min(t-demoPose.start,PLAN.at(-1).end_ms)):0;
export function connectDemo(){
  disconnect();
  Object.assign(sensor,{linked:true,demo:true,name:'DEMO',calibration:null,doubts:[]});
  let next=clock(),k=0;
  demoTimer=setInterval(()=>{
    const now=clock();
    if(now-next>300) next=now-10;
    for(;next<=now;next+=10,k++){
      const {pitch,roll}=mounted(demoAngle(next)+(Math.random()-.5)*.4);
      take({arrival:now,ms:Math.round(next+5000),index:k&255,yaw:0,pitch:Math.round(pitch*100)/100,roll:Math.round(roll*100)/100,missing:0,errors:0});
    }
  },15);
  emit('state');
}
