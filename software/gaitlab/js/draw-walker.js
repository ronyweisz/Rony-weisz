// The synthetic walker as a picture, for the demo camera and the demo video. Drawn, always marked, never a real person.
import {body,walking,PLAN} from './demo-model.js';
const PERIOD=1120;
const mix=(a,b,k)=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];
export function drawWalker(x,w,h,t,sway=0){
  const b=body(t,w/h),W=w/h,go=walking(t),phase=2*Math.PI*(t-PLAN[2].start_ms)/PERIOD;
  x.save();x.scale(h,h);x.lineJoin=x.lineCap='round';
  const gradient=(a,z,...stops)=>{const g=x.createLinearGradient(...a,...z);stops.forEach(([o,c])=>g.addColorStop(o,c));return g};
  // ---------- room ----------
  x.fillStyle=gradient([0,0],[0,.8],[0,'#cfd8dc'],[1,'#eceff0']);x.fillRect(0,0,W,.8);
  x.fillStyle=gradient([0,0],[W,0],[0,'#0b202c30'],[.3,'#ffffff30'],[.7,'#ffffff20'],[1,'#0b202c38']);x.fillRect(0,0,W,.8);
  x.strokeStyle='#8fa0a855';x.lineWidth=.002;for(const f of [.14,.38,.62,.86]){x.beginPath();x.moveTo(W*f,0);x.lineTo(W*f,.775);x.stroke()}
  x.fillStyle='#f7f8f8';x.fillRect(0,.772,W,.024);x.fillStyle='#7f8d94';x.fillRect(0,.794,W,.004);
  x.fillStyle=gradient([0,.798],[0,1],[0,'#a59a8c'],[1,'#7d7266']);x.fillRect(0,.798,W,.21);
  // ---------- treadmill ----------
  const m=W/2;
  x.fillStyle='#0000002e';x.beginPath();x.ellipse(m,.965,W*.29,.03,0,0,7);x.fill();
  x.strokeStyle='#5c6870';x.lineWidth=.014;x.beginPath();x.moveTo(m+W*.225,.9);x.lineTo(m+W*.25,.42);x.lineTo(m+W*.2,.42);x.stroke();
  x.fillStyle='#2f3a41';x.beginPath();x.roundRect(m+W*.232,.36,.028,.09,.008);x.fill();
  x.fillStyle=gradient([0,.9],[0,.95],[0,'#59646b'],[1,'#2c343a']);x.beginPath();x.roundRect(m-W*.27,.905,W*.54,.042,.012);x.fill();
  x.fillStyle='#1b2126';x.fillRect(m-W*.255,.9,W*.49,.011);
  x.fillStyle='#ffffff22';for(let i=0;i<9;i++){const p=((i/9-(go?t/2600:0))%1+1)%1;x.fillRect(m-W*.255+p*W*.48,.901,.014,.004)}
  x.translate(sway/h,0);
  // ---------- body ----------
  // A limb: widths to the back and to the front of the line a→b, from its start to its end.
  const limb=(a,z,back,front,colors)=>{
    const l=Math.hypot(z[0]-a[0],z[1]-a[1])||1,n=[(z[1]-a[1])/l,-(z[0]-a[0])/l],at=(k,d)=>{const p=mix(a,z,k);return [p[0]+n[0]*d,p[1]+n[1]*d]};
    const f=front.map(([k,d])=>at(k,d)),r=back.map(([k,d])=>at(k,-d)).reverse(),all=[...f,...r],q=all.length;
    x.beginPath();x.moveTo(...mix(all[q-1],all[0],.5));all.forEach((p,i)=>x.quadraticCurveTo(...p,...mix(p,all[(i+1)%q],.5)));x.closePath();
    const c=mix(a,z,.5),r_=Math.max(...front.map(v=>v[1]),...back.map(v=>v[1]));
    x.fillStyle=gradient([c[0]-n[0]*r_,c[1]-n[1]*r_],[c[0]+n[0]*r_,c[1]+n[1]*r_],[0,colors[0]],[.55,colors[1]],[1,colors[2]]);x.fill();
  };
  const SKIN=['#a87050','#dba985','#c08a68'],FAR=['#7d543d','#a87b5f','#8f664d'],SHORTS=['#22344d','#3c587c','#2b4260'],SHORTS_FAR=['#182538','#26394f','#1c2b40'],SHIRT=['#1c6470','#3aa0ad','#267986'];
  const leg=(l,skin,cloth,shoe)=>{
    limb(l.knee,l.ankle,[[-.06,.030],[.12,.037],[.3,.045],[.48,.037],[.72,.022],[.92,.0185],[1.08,.02]],[[-.06,.032],[.08,.031],[.25,.027],[.5,.024],[.75,.0195],[.92,.0185],[1.08,.02]],skin);
    limb(l.hip,l.knee,[[-.12,.05],[.1,.066],[.35,.062],[.65,.046],[.9,.034],[1.08,.03]],[[-.12,.05],[.1,.058],[.35,.059],[.65,.05],[.88,.039],[1.08,.032]],skin);
    limb(l.hip,l.knee,[[-.18,.062],[.05,.073],[.3,.07],[.52,.064],[.62,.062]],[[-.18,.05],[.05,.062],[.3,.066],[.52,.062],[.62,.06]],cloth);
    // shoe
    const [q,z]=[l.heel,l.toe],u=[z[0]-q[0],z[1]-q[1]],s=Math.hypot(...u)||1,e=[u[0]/s,u[1]/s],p=(a,d)=>[q[0]+e[0]*a+e[1]*d,q[1]+e[1]*a-e[0]*d];
    limb(l.ankle,mix(l.heel,l.toe,.25),[[-.35,.021],[.3,.023],[.9,.024]],[[-.35,.021],[.3,.024],[.9,.03]],['#c9cfd2','#f5f6f6','#dfe3e5']);
    x.beginPath();x.moveTo(...p(-.02,-.008));x.quadraticCurveTo(...p(-.026,.03),...p(-.012,.045));x.lineTo(...p(.036,.044));x.quadraticCurveTo(...p(.07,.024),...p(.108,.017));x.quadraticCurveTo(...p(.13,.01),...p(.126,-.008));x.closePath();
    x.fillStyle=gradient(p(0,.045),p(0,-.01),[0,shoe[0]],[1,shoe[1]]);x.fill();
    x.beginPath();x.moveTo(...p(-.02,-.009));x.lineTo(...p(.125,-.009));x.strokeStyle=shoe[2];x.lineWidth=.009;x.stroke();
  };
  const arm=(swing,skin,sleeve)=>{
    const a=[b.near.hip[0]+.004,b.near.hip[1]-.217],c=(8+22*swing)*Math.PI/180,e=[a[0]+.128*Math.sin(c),a[1]+.128*Math.cos(c)],f=c+(18+14*Math.max(0,swing))*Math.PI/180*(.35+.65*go),k=[e[0]+.115*Math.sin(f),e[1]+.115*Math.cos(f)];
    limb(e,k,[[-.08,.019],[.2,.021],[.6,.016],[1,.012]],[[-.08,.018],[.2,.02],[.6,.015],[1,.012]],skin);
    x.fillStyle=skin[1];x.beginPath();x.ellipse(k[0]+.012*Math.sin(f),k[1]+.012*Math.cos(f),.013,.021,-f,0,7);x.fill();
    limb(a,e,[[-.12,.022],[.2,.026],[.7,.021],[1.06,.019]],[[-.12,.022],[.2,.025],[.7,.021],[1.06,.018]],skin);
    limb(a,e,[[-.18,.024],[.1,.031],[.4,.031],[.62,.029]],[[-.18,.024],[.1,.031],[.4,.031],[.62,.029]],sleeve);
  };
  const swing=go*Math.sin(phase+1.8);
  arm(-swing,FAR,['#134650','#22707b','#195560']);
  leg(b.far,FAR,SHORTS_FAR,['#3a444b','#262d33','#8d979c']);
  const hip=b.near.hip,neck=[hip[0]+.012,hip[1]-.24];
  limb([neck[0]+.002,neck[1]-.04],[neck[0]-.004,neck[1]+.03],[[0,.021],[1,.028]],[[0,.02],[1,.025]],SKIN);
  leg(b.near,SKIN,SHORTS,['#39464f','#1d242a','#e8ecee']);
  limb(neck,[hip[0],hip[1]+.012],[[-.05,.02],[.06,.047],[.3,.06],[.6,.048],[.85,.054],[1.02,.06]],[[-.05,.018],[.08,.036],[.3,.055],[.6,.054],[.85,.055],[1.02,.054]],SHIRT);
  // head in profile
  const o=[neck[0]+.014,neck[1]-.082],q=(X,Y)=>[o[0]+X*.00086,o[1]+Y*.00086],curve=(...v)=>x.bezierCurveTo(...v.flatMap(p=>q(...p)));
  x.beginPath();x.moveTo(...q(-20,52));curve([-52,30],[-58,-14],[-44,-38]);curve([-24,-66],[26,-64],[40,-34]);curve([46,-20],[43,-12],[45,-4]);curve([50,6],[56,10],[54,14]);curve([50,18],[46,18],[47,24]);curve([49,32],[44,34],[44,38]);curve([44,50],[30,54],[12,50]);curve([4,56],[0,64],[-2,70]);x.closePath();
  x.fillStyle=gradient(q(-50,0),q(50,0),[0,SKIN[0]],[.55,SKIN[1]],[1,'#d19b78']);x.fill();
  x.beginPath();x.moveTo(...q(-30,34));curve([-62,20],[-64,-24],[-46,-46]);curve([-22,-78],[36,-74],[43,-32]);curve([24,-44],[6,-40],[-2,-22]);curve([-6,-10],[-14,-6],[-16,4]);curve([-20,18],[-26,24],[-30,34]);x.closePath();
  x.fillStyle=gradient(q(-20,-70),q(-20,30),[0,'#4a3527'],[1,'#2a1d15']);x.fill();
  x.fillStyle='#b97f5e';x.beginPath();x.ellipse(...q(-9,8),.007,.012,.2,0,7);x.fill();
  x.fillStyle='#2b1f19';x.beginPath();x.ellipse(...q(32,-9),.0035,.0045,0,0,7);x.fill();
  arm(swing,SKIN,SHIRT);
  // the sensor on its strap
  const k=b.near.knee,a=b.near.ankle,e=(f,d=0)=>{const p=mix(k,a,f),l=Math.hypot(a[0]-k[0],a[1]-k[1]);return [p[0]+(a[1]-k[1])/l*d,p[1]-(a[0]-k[0])/l*d]};
  const strip=(p,q_,width,color)=>{x.strokeStyle=color;x.lineWidth=width;x.lineCap='butt';x.beginPath();x.moveTo(...p);x.lineTo(...q_);x.stroke()};
  strip(e(.44,-.04),e(.44,.028),.022,'#15242b');strip(e(.44,-.04),e(.44,.028),.002,'#3b5560');
  x.lineCap='round';x.strokeStyle='#f2b62e';x.lineWidth=.022;x.beginPath();x.moveTo(...e(.4,.026));x.lineTo(...e(.48,.026));x.stroke();
  x.fillStyle='#2ea35c';x.beginPath();x.arc(...e(.4,.026),.003,0,7);x.fill();
  x.restore();
  x.fillStyle='#8a2f14';x.font=`700 ${Math.round(h*.034)}px sans-serif`;x.textAlign='left';x.textBaseline='alphabetic';x.direction='ltr';
  x.fillText('SYNTHETIC DEMO',w*.02,h*.06);
}
