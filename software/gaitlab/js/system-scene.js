// The 3D picture of the system on the leg: a walking figure, the sensor on the shank, the board and the TENS on the thigh, the electrodes.
// It only draws what it is told. Lengths are millimetres; the figure looks along +z and its right leg is at -x.
import * as T from '../vendor/three/three.js';
import {held,walkPose,PERIOD,RECOMMENDED} from './system-sim.js';
export const CHANNEL={1:'#338ced',2:'#e76624'};
const RAD=Math.PI/180,V=(x,y,z)=>new T.Vector3(x,y,z),X=V(1,0,0);
const KNEECAP=45; // the upper edge of the kneecap is this far above the knee joint
let loaded;
async function load(){
  const r=await fetch(new URL('../assets/system.bin',import.meta.url));
  if(!r.ok) throw Error('system.bin '+r.status);
  const raw=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n=new DataView(raw).getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,4,n))),base=Math.ceil((4+n)/4)*4;
  const meshes={};
  for(const [k,m] of Object.entries(head.meshes)){
    const q=new Uint16Array(raw,base+m.p,m.v*3),b=new Int8Array(raw,base+m.n,m.v*3),p=new Float32Array(m.v*3);
    for(let i=0;i<p.length;i++) p[i]=m.lo[i%3]+q[i]/65535*(m.hi[i%3]-m.lo[i%3]);
    meshes[k]={...m,p,n:Float32Array.from(b,x=>x/127),x:m.v>65535?new Uint32Array(raw,base+m.x,m.i):new Uint16Array(raw,base+m.x,m.i),w:m.wn?new Uint8Array(raw,base+m.w,m.v*m.wn):null};
  }
  return {...head,meshes};
}
const shape=m=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(m.p,3));g.setAttribute('normal',new T.BufferAttribute(m.n,3));g.setIndex(new T.BufferAttribute(m.x,1));return g};

// The skin around one bone as a table: radius and bone weights for a height along the bone and an angle around it
// (0 front, 90 outside, 180 back). Everything worn on the leg is laid on this table.
function sleeve(body,from,to,low,high){
  const up=to.clone().sub(from).normalize(),front=V(0,0,1).addScaledVector(up,-up.z).normalize(),out=front.clone().cross(up);
  const DH=5,DA=2.5,rows=Math.round((high-low)/DH)+1,cols=360/DA,R=new Float32Array(rows*cols),W=new Float32Array(rows*cols*4);
  const {p,w,x,wn}=body,q=V(0,0,0),cyl=i=>{q.fromArray(p,i*3).sub(from);const f=q.dot(front),o=q.dot(out);return [q.dot(up),Math.atan2(o,f)/RAD,Math.hypot(f,o)]};
  const mine=i=>w[i*wn+4]+w[i*wn+5]+w[i*wn+6]<20 && p[i*3]<8;
  for(let t=0;t<x.length;t+=3){
    const id=[x[t],x[t+1],x[t+2]];
    if(!id.every(mine)) continue;
    const c=id.map(cyl),hs=c.map(k=>k[0]);
    if(Math.max(...hs)<low || Math.min(...hs)>high) continue;
    for(const k of [1,2]){while(c[k][1]-c[0][1]>180) c[k][1]-=360;while(c[k][1]-c[0][1]<-180) c[k][1]+=360}
    const as=c.map(k=>k[1]),[a,b,d]=c,det=(b[0]-a[0])*(d[1]-a[1])-(d[0]-a[0])*(b[1]-a[1]);
    if(Math.abs(det)<1e-6) continue;
    for(let i=Math.max(0,Math.ceil((Math.min(...hs)-low)/DH));i<=Math.min(rows-1,Math.floor((Math.max(...hs)-low)/DH));i++) for(let j=Math.ceil(Math.min(...as)/DA);j<=Math.floor(Math.max(...as)/DA);j++){
      const h=low+i*DH-a[0],g=j*DA-a[1],u=(h*(d[1]-a[1])-(d[0]-a[0])*g)/det,v=((b[0]-a[0])*g-h*(b[1]-a[1]))/det;
      if(u<-1e-6||v<-1e-6||u+v>1+1e-6) continue;
      const r=a[2]+u*(b[2]-a[2])+v*(d[2]-a[2]),o=i*cols+((j%cols)+cols)%cols;
      if(r>R[o]){R[o]=r;for(let k=0;k<4;k++) W[o*4+k]=(w[id[0]*wn+k]*(1-u-v)+w[id[1]*wn+k]*u+w[id[2]*wn+k]*v)/255}
    }
  }
  for(let o=0;o<R.length;o++) if(!R[o]){const i=o-o%cols;for(let k=1;k<cols;k++){const z=[i+(o+k)%cols,i+(o-k+cols)%cols].find(z=>R[z]);if(z!==undefined){R[o]=R[z];for(let s=0;s<4;s++) W[o*4+s]=W[z*4+s];break}}}
  const sample=(h,a,get)=>{
    const u=Math.max(0,Math.min(rows-1.001,(h-low)/DH)),v=(((a%360)+360)%360)/DA,i=Math.floor(u),j=Math.floor(v),fu=u-i,fv=v-j,j2=(j+1)%cols;
    return (get(i*cols+j%cols)*(1-fv)+get(i*cols+j2)*fv)*(1-fu)+(get((i+1)*cols+j%cols)*(1-fv)+get((i+1)*cols+j2)*fv)*fu;
  };
  const radius=(h,a)=>sample(h,a,o=>R[o]);
  const at=(h,a,lift=0)=>{const s=radius(h,a)+lift;return from.clone().addScaledVector(up,h).addScaledVector(front,s*Math.cos(a*RAD)).addScaledVector(out,s*Math.sin(a*RAD))};
  const normal=(h,a,d=14)=>{const s=d/radius(h,a)/RAD;return at(h,a-s).sub(at(h,a+s)).cross(at(h+d,a).sub(at(h-d,a))).normalize()};
  const weights=(h,a)=>{const k=[0,1,2,3].map(n=>sample(h,a,o=>W[o*4+n])),s=k.reduce((x,y)=>x+y,0)||1;return k.map(x=>x/s)};
  const inverse=v=>{const d=v.clone().sub(from),f=d.dot(front),o=d.dot(out);return [d.dot(up),Math.atan2(o,f)/RAD,Math.hypot(f,o)]};
  return {radius,at,normal,weights,inverse,up,front,out};
}
export const webgl=()=>{try{return !!document.createElement('canvas').getContext('webgl2')}catch{return false}};

export async function systemScene(host){
  const D=await (loaded??=load().catch(e=>{loaded=null;throw e}));
  const gl=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  gl.setPixelRatio(Math.min(devicePixelRatio||1,2));
  gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.05;
  gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap;
  const canvas=gl.domElement;host.prepend(canvas);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,30,9000),trash=[];
  const keep=x=>{trash.push(x);return x};
  const pm=new T.PMREMGenerator(gl),env=pm.fromScene(new T.RoomEnvironment(),.04);scene.environment=env.texture;scene.environmentIntensity=.5;pm.dispose();
  const sun=new T.DirectionalLight(0xfff1e2,2.1);sun.position.set(-1100,2300,900);sun.target.position.set(0,450,0);sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-900,right:900,top:900,bottom:-700,near:500,far:4200});sun.shadow.bias=-.0006;sun.shadow.normalBias=2;
  const rim=new T.DirectionalLight(0x9fd0ff,1.1);rim.position.set(900,900,-1200);scene.add(sun,sun.target,rim);
  const mat=(color,o={})=>keep(new T.MeshStandardMaterial({color,roughness:.6,metalness:0,...o}));
  const mesh=(g,m,parent,shadow=true)=>{const o=new T.Mesh(keep(g),m);o.castShadow=shadow;o.receiveShadow=true;parent?.add(o);return o};

  // ---------- figure ----------
  const J=Object.fromEntries(Object.entries(D.joints).map(([k,p])=>[k,V(...p)])),body=D.meshes.body;
  const bone=(at,parent,from)=>{const b=new T.Bone();b.position.copy(from?at.clone().sub(from):at);parent?.add(b);return b};
  const centre=V(0,J.hipR.y,0),root=bone(centre),B={root};
  for(const s of ['R','L']){B['thigh'+s]=bone(J['hip'+s],root,centre);B['shank'+s]=bone(J['knee'+s],B['thigh'+s],J['hip'+s]);B['foot'+s]=bone(J['ankle'+s],B['shank'+s],J['knee'+s])}
  const order=['root','thighR','shankR','footR','thighL','shankL','footL'].map(k=>B[k]);
  scene.add(root);root.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(order);trash.push(skeleton);
  const spaceOf=(b,at)=>{const g=new T.Group();g.position.copy(at).multiplyScalar(-1);b.add(g);return g}; // children keep the coordinates of the standing figure
  const thighSpace=spaceOf(B.thighR,J.hipR),shankSpace=spaceOf(B.shankR,J.kneeR);
  const HEM=836,ghost={value:0};
  const skin=mat('#d3ab93',{roughness:.62,transparent:true});
  skin.onBeforeCompile=s=>{
    s.uniforms.uGhost=ghost;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>',`#include <begin_vertex>\nvRest=position;transformed+=normal*4.*smoothstep(${HEM-3}.,${HEM}.,position.y);`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vRest;uniform float uGhost;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        float cloth=smoothstep(${HEM-1}.,${HEM+1}.,vRest.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.085,.135)*(1.-.35*smoothstep(${HEM+9}.,${HEM+7}.,vRest.y)),cloth);
        diffuseColor.a=1.-smoothstep(960.,1130.,vRest.y);`)
      .replace('#include <opaque_fragment>',`float edge=1.-abs(dot(normalize(vViewPosition),normal));
        diffuseColor.a*=mix(1.,mix(.2+.6*edge*edge,.55,cloth),uGhost);\n#include <opaque_fragment>`);
  };
  const figure=shape(body),si=new Uint16Array(body.v*4),sw=new Float32Array(body.v*4);
  for(let i=0;i<body.v;i++){
    const l=[...body.w.subarray(i*7,i*7+7)].map((w,k)=>[w,k]).sort((a,b)=>b[0]-a[0]).slice(0,4),s=l.reduce((a,b)=>a+b[0],0)||1;
    l.forEach(([w,k],n)=>{si[i*4+n]=k;sw[i*4+n]=w/s});
  }
  figure.setAttribute('skinIndex',new T.BufferAttribute(si,4));figure.setAttribute('skinWeight',new T.BufferAttribute(sw,4));
  const worn=(g,m)=>{const o=new T.SkinnedMesh(keep(g),m);o.bind(skeleton,new T.Matrix4());o.frustumCulled=false;o.castShadow=o.receiveShadow=true;scene.add(o);return o};
  worn(figure,skin);
  const thigh=sleeve(body,J.kneeR,J.hipR,-10,400),shank=sleeve(body,J.kneeR.clone(),J.kneeR.clone().multiplyScalar(2).sub(J.ankleR),-330,20);
  const legOf=h=>h; // heights on the thigh are above the kneecap, on the shank below the joint (negative)
  const onThigh=(h,a,lift=0)=>thigh.at(legOf(h)+KNEECAP,a,lift);
  // A piece of cloth or a patch on the skin: a grid of (height, angle, lift) that bends with the leg.
  function lay(sl,offset,grid,rows,cols,m,colors){
    const g=new T.BufferGeometry(),p=[],s=[],w=[],x=[];
    for(const [h,a,lift] of grid){p.push(...sl.at(h+offset,a,lift).toArray());s.push(0,1,2,3);w.push(...sl.weights(h+offset,a))}
    for(let i=0;i<rows-1;i++) for(let j=0;j<cols-1;j++){const k=i*cols+j;x.push(k,k+cols,k+1,k+1,k+cols,k+cols+1)}
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('skinIndex',new T.BufferAttribute(new Uint16Array(s),4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(w,4));
    if(colors) g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(x);g.computeVertexNormals();
    return worn(g,m);
  }
  const cloth=mat('#1b2733',{roughness:.9,side:T.DoubleSide});
  const strap=(sl,offset,h,wide)=>{
    const grid=[],n=97;
    for(const [d,lift] of [[-.5,0],[-.48,2.6],[.48,2.6],[.5,0]]) for(let j=0;j<n;j++){const a=j/(n-1)*360;grid.push([h+d*wide,a,lift])}
    return lay(sl,offset,grid,4,n,cloth);
  };
  // Sole points, to keep the lower foot on the belt.
  const soles=[3,6].map(k=>{const out=[],b=k===3?J.ankleR:J.ankleL;for(let i=0;i<body.v;i++) if(body.w[i*7+k]>200 && body.p[i*3+1]<26) out.push(V(...body.p.subarray(i*3,i*3+3)).sub(b));return out});

  // ---------- floor ----------
  const ground=mesh(new T.CircleGeometry(1500,64),keep(new T.ShadowMaterial({opacity:.32})),scene,false);ground.rotation.x=-Math.PI/2;ground.position.y=-64;
  const lines=document.createElement('canvas');lines.width=8;lines.height=128;
  const lc=lines.getContext('2d');lc.fillStyle='#20303f';lc.fillRect(0,0,8,128);lc.fillStyle='#2f475b';lc.fillRect(0,0,8,5);
  const belt=keep(new T.CanvasTexture(lines));belt.wrapS=belt.wrapT=T.RepeatWrapping;belt.repeat.set(1,14);belt.colorSpace=T.SRGBColorSpace;belt.anisotropy=8;
  const slab=(w,l,r)=>{const s=new T.Shape(),a=w/2,b=l/2;s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);return s};
  const deck=mesh(new T.ExtrudeGeometry(slab(720,1800,50),{depth:50,bevelSize:6,bevelThickness:6,bevelSegments:3}),mat('#31475a',{roughness:.45,metalness:.3}),scene);deck.rotation.x=-Math.PI/2;deck.position.y=-64;
  const top=mesh(new T.PlaneGeometry(560,1790),keep(new T.MeshStandardMaterial({map:belt,roughness:.85})),scene,false);top.rotation.x=-Math.PI/2;top.position.y=-1;

  // ---------- devices: one carrier plate on the outside of the thigh ----------
  const basis=(sl,h,a,lift,d=60)=>{const out=sl.normal(h,a,d),up=sl.up.clone().addScaledVector(out,-sl.up.dot(out)).normalize(),m=new T.Matrix4().makeBasis(up.clone().cross(out),up,out);m.setPosition(sl.at(h,a,lift));return m};
  const place=(m,parent)=>{const g=new T.Group();g.applyMatrix4(m);parent.add(g);return g}; // inside: x to the front, y up, z away from the leg
  const MID=161,carrier=place(basis(thigh,MID+KNEECAP,90,5,75),thighSpace),plastic=mat('#26333f',{roughness:.55});
  const pad=mesh(new T.ExtrudeGeometry(slab(66,214,12),{depth:8,bevelSize:2,bevelThickness:2,bevelSegments:2}),plastic,carrier);pad.position.z=-6;
  strap(thigh,KNEECAP,146,28);strap(thigh,KNEECAP,238,30);
  // board
  const board=new T.Group();carrier.add(board);board.position.set(0,95-MID,9.5);board.rotation.setFromRotationMatrix(new T.Matrix4().makeBasis(V(0,1,0),V(0,0,1),V(1,0,0)));
  const leds={},special={core:['#16321f',.7,0],mask:['#0d5a34',.42,0],silk:['#e9efe9',.7,0]};
  for(const [k,m] of Object.entries(D.meshes)){
    if(!k.startsWith('board_')) continue;
    let paint;
    if(Array.isArray(m.mat)){const c=new T.Color(...m.mat);paint=leds[k.slice(10)]=mat(c.clone().lerp(new T.Color(1,1,1),.35),{emissive:c,emissiveIntensity:0,roughness:.3})}
    else if(special[m.mat]) paint=mat(special[m.mat][0],{roughness:special[m.mat][1],side:T.DoubleSide});
    else{const [,r,g,b,metal,rough]=D.mats[m.mat];paint=mat(new T.Color(r,g,b),{metalness:metal,roughness:rough})}
    mesh(shape(m),paint,board,!k.includes('Top'));
  }
  const paper=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const t=keep(new T.CanvasTexture(c));t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return [c.getContext('2d'),t]};
  const [sx,screenMap]=paper(135,240),glass=mesh(new T.PlaneGeometry(16.6,29.5),keep(new T.MeshBasicMaterial({map:screenMap})),board,false);
  glass.rotation.set(-Math.PI/2,0,0);glass.position.set(-22.8,15.35,3.5);
  // TENS, drawn after the GM320TE: size, display, keys, two dials and two outputs. No maker's mark.
  const tens=new T.Group();carrier.add(tens);tens.position.set(0,210-MID,8);
  mesh(new T.ExtrudeGeometry(slab(56,102.5,8),{depth:19.5,bevelSize:2.7,bevelThickness:2.7,bevelSegments:4}),mat('#c3c9ce',{roughness:.5}),tens).position.z=2.7;
  const [tx,faceMap]=paper(560,1024),face=mesh(new T.PlaneGeometry(55,100.6),keep(new T.MeshStandardMaterial({map:faceMap,transparent:true,roughness:.5})),tens,false);face.position.z=25.1;
  const dial=mat('#39444e',{roughness:.5}),metal=mat('#b9bec2',{roughness:.3,metalness:1});
  for(const x of [-15,15]){const k=mesh(new T.CylinderGeometry(8.5,8.5,7,28),dial,tens);k.position.set(x,56.5,10);const m=mesh(new T.BoxGeometry(1.4,7.4,6),metal,tens,false);m.position.set(x,56.6,15)}
  const key=mat('#12b981',{transparent:true,opacity:0,emissive:'#12b981',emissiveIntensity:.7}),keys={up:null,down:null};
  for(const [k,y] of [['up',-22.2],['down',-36.6]]){keys[k]=mesh(new T.PlaneGeometry(15,9.4),key.clone(),tens,false);trash.push(keys[k].material);keys[k].position.set(15.2,y,25.5)}
  // battery and sensor
  const cell=place(basis(thigh,146+KNEECAP,141,10,24),thighSpace);
  mesh(new T.BoxGeometry(26.5,48.5,17.5),mat('#202428',{roughness:.45}),cell);mesh(new T.BoxGeometry(26.8,14,17.8),mat('#c58a2d',{roughness:.35,metalness:.6}),cell).position.y=17.4;
  const IMU=-125,imu=place(basis(shank,IMU,72,5.6,20),shankSpace),shell=mat('#e8edf0',{roughness:.55}),grey=mat('#5b7387',{roughness:.6});
  const base=mesh(shape(D.meshes.imu_base_leg),grey,imu),lid=mesh(shape(D.meshes.imu_lid),shell,imu);
  base.position.set(-12.7,-15.2,0);lid.rotation.x=Math.PI;lid.position.set(-12.7,-15.2,D.meshes.imu_base_leg.hi[2]+2);
  strap(shank,0,IMU,24);

  // ---------- cables ----------
  // Moving bands: "phase" runs them, "every" is their spacing in mm, "on" their brightness.
  function cable(colour,glow,r){
    const u={phase:{value:0},on:{value:0},count:{value:1},glow:{value:new T.Color(glow)}},m=mat(colour,{roughness:.55});
    m.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{uPhase:u.phase,uOn:u.on,uCount:u.count,uGlow:u.glow});
      s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying float vAlong;').replace('#include <begin_vertex>','#include <begin_vertex>\nvAlong=uv.x;');
      s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vAlong;uniform float uPhase,uOn,uCount;uniform vec3 uGlow;').replace('#include <emissivemap_fragment>','float band=fract(vAlong*uCount-uPhase);totalEmissiveRadiance+=uGlow*uOn*(.12+2.6*smoothstep(.62,.8,band)*smoothstep(1.,.86,band));');
    };
    const o=mesh(new T.BufferGeometry(),m,null);
    o.frustumCulled=false;
    return Object.assign(o,{u,run(points,segments=70){const c=new T.CatmullRomCurve3(points,false,'centripetal'),old=o.geometry;o.length=c.getLength();o.geometry=new T.TubeGeometry(c,segments,r,7);old.dispose()},band(phase,on,every){u.phase.value=phase;u.on.value=on;u.count.value=(o.length||1)/every}});
  }
  carrier.updateMatrix();board.updateMatrix();tens.updateMatrix();imu.updateMatrix();cell.updateMatrix();
  const fromBoard=(x,y,z)=>V(x,y,z).applyMatrix4(board.matrix).applyMatrix4(carrier.matrix),fromTens=(x,y,z)=>V(x,y,z).applyMatrix4(tens.matrix).applyMatrix4(carrier.matrix);
  const plug=ref=>{const [x,z]=D.at[ref];return [fromBoard(x,10,z),fromBoard(x,19,z)]};
  const C={data:cable('#39434c','#35d6b4',2.3),power:cable('#a33a32','#ffd257',2.1),press:cable('#4a5660','#36d6a0',1.9),level:cable('#4a5660','#b69cff',2),feed:cable('#a33a32','#ffd257',1.9)};
  thighSpace.add(C.power,C.press,C.level,C.feed);scene.add(C.data);
  C.feed.run([V(0,24,2),V(0,33,6)].map(p=>p.applyMatrix4(cell.matrix)).concat([onThigh(120,133,26),fromBoard(-14,24,-42),fromBoard(-9,27,-34),...plug('J1').reverse()]));
  C.power.run([...plug('J2'),fromBoard(50,20,-20),fromTens(-16,-58,12),fromTens(-16,-50,12)]);
  C.press.run([...plug('J4'),fromBoard(50,21,-3),fromTens(-2,-58,13),fromTens(-2,-50,13)]);
  C.level.run([...plug('J5'),fromBoard(24,24,34),fromBoard(38,20,34),fromTens(16,-60,13),fromTens(16,-50,13)]);
  const wire=[V(4,22,7),V(4,30,9)].map(p=>p.applyMatrix4(imu.matrix));
  const knee={fixed:[...plug('J3'),fromBoard(-7,25,34),onThigh(60,62,7),onThigh(28,72,5),onThigh(-4,82,6)],moving:[shank.at(-52,84,8),shank.at(-78,80,5),wire[1],wire[0]]};
  const leads={},padMesh={},snaps={},arcs={1:new T.Group(),2:new T.Group()};
  const padPaint={1:mat('#ffffff',{vertexColors:true,emissive:CHANNEL[1],emissiveIntensity:0,roughness:.75}),2:mat('#ffffff',{vertexColors:true,emissive:CHANNEL[2],emissiveIntensity:0,roughness:.75})};
  for(const id of ['1a','1b','2a','2b']){leads[id]=cable(id[0]==='1'?'#2a68a8':'#b0521f',id[0]==='1'?'#8cc8ff':'#ffb27d',1.5);thighSpace.add(leads[id]);snaps[id]=mesh(new T.CylinderGeometry(4.4,5,3,20),metal,thighSpace)}

  // ---------- inside: bones, skin nerves, current between the pads. A sketch, not anatomy to scale ----------
  const inside=new T.Group(),insideShank=new T.Group(),marrow=mat('#efe5c8',{roughness:.7}),nerve=mat('#f2c230',{roughness:.6,emissive:'#7a5a00',emissiveIntensity:.5});
  thighSpace.add(inside);shankSpace.add(insideShank);inside.visible=insideShank.visible=false;
  const turned=(profile,from,to,parent)=>{const l=to.clone().sub(from),line=new T.CatmullRomCurve3(profile.map(([t,r])=>V(r,t*l.length(),0)),false,'centripetal'),o=mesh(new T.LatheGeometry(line.getPoints(70).map(p=>new T.Vector2(Math.max(0,p.x),p.y)),28),marrow,parent,false);o.position.copy(from);o.quaternion.setFromUnitVectors(V(0,1,0),l.normalize())};
  turned([[0,0],[0,22],[.05,31],[.1,25],[.2,14.5],[.5,13],[.85,14],[.93,21],[1,19],[1.03,0]],J.kneeR.clone().add(V(0,6,-6)),J.hipR.clone().add(V(-14,0,0)),inside);
  mesh(new T.SphereGeometry(22,24,16),marrow,inside,false).position.copy(J.hipR).add(V(22,14,0));turned([[0,0],[0,15],[.5,12],[1,16],[1,0]],J.hipR.clone().add(V(-16,-22,0)),J.hipR.clone().add(V(18,10,0)),inside);
  const cap=mesh(new T.SphereGeometry(17,24,16),marrow,inside,false);cap.position.copy(thigh.at(26,2,-12));cap.scale.set(1,1.15,.5);
  turned([[0,0],[0,20],[.05,18],[.2,11.5],[.6,13],[.88,20],[.97,33],[1,28],[1,0]],J.ankleR.clone().add(V(6,0,0)),J.kneeR.clone().add(V(4,-8,-4)),insideShank);
  turned([[0,0],[0,11],[.06,10],[.12,5.5],[.9,5.5],[.96,9],[1,0]],J.ankleR.clone().add(V(-26,-12,-8)),J.kneeR.clone().add(V(-34,-28,-18)),insideShank);
  const thread=(path,r)=>mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(([h,a,d])=>onThigh(h,a,-d))),60,r,6),nerve,inside,false);
  thread([[330,8,16],[270,4,7],[190,3,5],[110,6,5],[30,10,5]],1.5);thread([[285,5,8],[230,-10,6],[150,-16,5],[60,-14,5]],1.2);thread([[250,3,6],[190,16,5],[120,22,5],[40,20,5]],1.2);
  thread([[330,172,18],[270,178,8],[180,181,6],[90,180,6],[0,180,7]],1.7);thread([[240,179,7],[190,166,5],[130,160,5]],1.1);thread([[210,180,6],[150,194,5],[90,199,5]],1.1);
  const flow={1:[],2:[]};
  for(const c of [1,2]){inside.add(arcs[c]);for(let k=0;k<5;k++){const o=cable(CHANNEL[c],c===1?'#a8d6ff':'#ffd0ac',.9);arcs[c].add(o);flow[c].push(o)}}

  // ---------- electrodes ----------
  let pads=[];
  const angleOf=p=>{const base=p.face==='front'?0:180,s=p.side*10/thigh.radius(p.up*10+KNEECAP,base)/RAD;return p.face==='front'?s:180-s}; // side is positive to the outside of the leg
  const outline=(t,half=20,r=8)=>{const c=Math.cos(t),s=Math.sin(t),q=half-r;let d=half/Math.max(Math.abs(c),Math.abs(s));const x=c*d,y=s*d;if(Math.abs(x)>q && Math.abs(y)>q){const a=q*(Math.abs(c)+Math.abs(s)),b=Math.sqrt(Math.max(0,a*a-(2*q*q-r*r)));d=a+b}return d};
  const RINGS=[[0,1.8],[.35,1.8],[.72,1.8],[.74,1.8],[.95,1.7],[1,0]],SEG=48;
  function setPads(list){
    pads=list.map(p=>({...p}));
    for(const p of pads){
      const a=angleOf(p),h=p.up*10,grid=[],colors=[],tint=new T.Color(CHANNEL[p.channel]),plain=new T.Color('#e9ecee'),k=1/thigh.radius(h+KNEECAP,a)/RAD;
      RINGS.forEach(([f,lift],i)=>{for(let j=0;j<=SEG;j++){const t=j/SEG*2*Math.PI,d=outline(t)*f;grid.push([h+Math.sin(t)*d,a-Math.cos(t)*d*k,lift]);colors.push(...(i<3?plain:tint).toArray())}});
      const old=padMesh[p.id];if(old){scene.remove(old);old.geometry.dispose()}
      padMesh[p.id]=lay(thigh,KNEECAP,grid,RINGS.length,SEG+1,padPaint[p.channel],colors);
      const n=thigh.normal(h+KNEECAP,a);snaps[p.id].position.copy(onThigh(h,a,3));snaps[p.id].quaternion.setFromUnitVectors(V(0,1,0),n);
      p.point=onThigh(h,a,3);p.normal=n;p.angle=a;
      const first=p.id[1]==='a',jack=p.channel===1?15:-15,turn=p.channel===1?1:-1,lane=a+turn*(first?27:35),start=p.channel===1?76:104,high=Math.max(268,h+30);
      leads[p.id].run([fromTens(jack+(first?-3:3),50,14),fromTens(jack+(first?-3:3),66,14),onThigh(290,start-turn*8,first?9:13),onThigh(high+8,(start+lane)/2,first?6:9),onThigh(Math.max(h+34,high-30),lane,4),onThigh(h+(first?16:10),lane,4),onThigh(h+2,a+turn*17,5),onThigh(h,a,6)],90);
    }
    for(const c of [1,2]){
      const [p,q]=pads.filter(x=>x.channel===c);
      flow[c].forEach((o,k)=>{
        const w=(k-2)*.5,depth=20-Math.abs(k-2)*4,pts=[];
        for(let i=0;i<=16;i++){const s=i/16,b=Math.sin(Math.PI*s);pts.push(onThigh((p.up+(q.up-p.up)*s)*10,p.angle+(q.angle-p.angle)*s+w*14*b+w*8*(1-b),-1-depth*Math.sqrt(b)))}
        o.run(pts,40);
      });
    }
  }
  const BOX=[{h:[52,270],a:[58,122]},{h:[118,174],a:[129,153]}]; // carrier and battery
  const touches=p=>{const a=angleOf(p),h=p.up*10,k=20/thigh.radius(h+KNEECAP,a)/RAD;return BOX.some(b=>h+20>b.h[0] && h-20<b.h[1] && a+k>b.a[0] && a-k<b.a[1])};
  function distance(p,q){ // along the skin, in cm
    let d=0,last=null;const a=angleOf(p),b=angleOf(q);
    for(let i=0;i<=24;i++){const s=i/24,v=onThigh((p.up+(q.up-p.up)*s)*10,a+(b-a)*s);if(last) d+=v.distanceTo(last);last=v}
    return d/10;
  }

  // ---------- pose ----------
  const q=V(0,0,0),wv=(o,v=V(0,0,0))=>o.getWorldPosition(v);
  const ADDUCT=.075;
  function setLegs(pose){
    for(const [s,p,sign] of [['R',pose.right,1],['L',pose.left,-1]]){
      B['thigh'+s].rotation.set(-p.thigh*RAD,0,sign*ADDUCT);B['shank'+s].rotation.set((p.thigh+p.shank)*RAD,0,0);B['foot'+s].rotation.set((p.foot-p.shank)*RAD,0,-sign*ADDUCT);
    }
    root.position.y=centre.y;root.updateMatrixWorld(true);
    let low=1e9,z=0,which=0;
    ['footR','footL'].forEach((f,k)=>{for(const v of soles[k]){q.copy(v).applyMatrix4(B[f].matrixWorld);if(q.y<low){low=q.y;z=q.z;which=k}}});
    root.position.y-=low;root.updateMatrixWorld(true);
    return {z,which};
  }
  const speed=(()=>{let d=0,last=null;for(let k=0;k<=112;k++){const s=setLegs(walkPose(k*PERIOD/112));if(last && last.which===s.which) d+=Math.max(0,last.z-s.z);last=s}return d/PERIOD})(); // mm of belt per ms
  let current=held(0);
  function setPose(p){
    current=p;setLegs(p);
    const M=thighSpace.matrixWorld,N=shankSpace.matrixWorld,a=knee.fixed.map(v=>v.clone().applyMatrix4(M)),b=knee.moving.map(v=>v.clone().applyMatrix4(N));
    const mid=a.at(-1).clone().lerp(b[0],.5).add(V(-9,-2,-6)); // slack over the knee
    C.data.run([...a,mid,...b],84);
  }
  const roll=ms=>{belt.offset.y=(belt.offset.y+ms*speed/(1790/14))%1};

  // ---------- what is happening ----------
  let last={};
  function tensFace(s){
    const line=`${s.hz}|${s.on}|${s.zeroing}`;
    if(last.face===line) return;last.face=line;
    tx.clearRect(0,0,560,1024);tx.textAlign='center';
    const box=(x,y,w,h,r,c)=>{tx.fillStyle=c;tx.beginPath();tx.roundRect(x,y,w,h,r);tx.fill()};
    box(40,90,480,360,26,'#59646d');box(62,112,436,316,14,s.on?'#b9cdb4':'#87958a');
    if(s.on){tx.fillStyle='#17241c';tx.font='700 190px Arial';tx.fillText(String(s.hz),250,300);tx.font='700 56px Arial';tx.fillText('Hz',432,300);tx.font='600 44px Arial';tx.fillText('RATE',150,392);tx.fillText('CONT',400,392)}
    const label=(t,x,y,c='#34404a',size=34)=>{tx.fillStyle=c;tx.font=`700 ${size}px Arial`;tx.fillText(t,x,y)};
    label('WIDTH',125,655);label('RATE',435,655);
    for(const [x,y,t] of [[50,505,'MODE'],[360,505,'TIME']]){box(x,y,150,84,20,'#f4f6f7');label(t,x+75,y+54)}
    for(const x of [50,360]) for(const [y,t] of [[690,'▲'],[837,'▼']]){box(x,y,150,95,20,'#f4f6f7');label(t,x+75,y+65,'#34404a',50)}
    faceMap.needsUpdate=true;
  }
  function boardScreen(s){
    const line=s.zeroing?'zero':Math.round(s.angle);
    if(last.screen===line) return;last.screen=line;
    sx.fillStyle='#04090e';sx.fillRect(0,0,135,240);sx.textAlign='center';sx.fillStyle='#7fe3d0';sx.font='600 21px Arial';sx.fillText('ANGLE',67,70);
    sx.fillStyle='#fff';sx.font='700 58px Arial';sx.fillText(s.zeroing?'0°':(line||0)+'°',69,142);screenMap.needsUpdate=true;
  }
  // s: {angle, hz, press, levels:[0..128,0..128], on, zeroing, sending, t: running clock in ms}
  function setState(s){
    tensFace(s);boardScreen(s);
    const led=(k,on)=>{if(leds[k]) leds[k].emissiveIntensity=on?4.5:0};
    for(const k of ['D2','D3','D5','D6']) led(k,s.on);
    led('D7',s.press>0);led('D9',s.press<0);
    keys.up.material.opacity=s.press>0?.75:0;keys.down.material.opacity=s.press<0?.75:0;
    C.data.band(s.t*.0022,s.on?.9:0,46);C.feed.band(s.t*.0006,s.on?.35:0,60);C.power.band(s.t*.0006,s.on?.35:0,60);
    C.press.band(s.t*.004,s.press?1.4:0,40);C.level.band(s.t*.0006,s.on && Math.max(...s.levels)?.5:0,60);
    const every=46*80/s.hz,beat=s.pulse;
    for(const id in leads){const k=s.on?s.levels[+id[0]-1]/128:0;leads[id].band(beat,k?.35+1.1*k:0,every)}
    for(const c of [1,2]){
      const k=s.on?s.levels[c-1]/128:0,wave=.5+.5*Math.cos(2*Math.PI*beat);
      padPaint[c].emissiveIntensity=k*(.18+.75*wave);
      flow[c].forEach((o,i)=>{o.band(beat*(i%2?1:-1),k?.5+1.5*k:0,Math.max(16,every*.6));o.visible=k>0});
    }
  }

  // ---------- camera ----------
  const VIEWS={
    whole:{at:V(-70,520,20),from:V(-2350,560,620),free:true},
    devices:{at:()=>onThigh(150,90,20),from:V(-760,70,190)},
    board:{at:()=>fromBoard(4,10,0),from:V(-420,40,60)},
    tens:{at:()=>fromTens(0,0,20),from:V(-420,60,90)},
    imu:{at:()=>shank.at(IMU,72,10),from:V(-500,60,250),shank:true},
    front:{at:()=>onThigh(150,20,0),from:V(-430,60,760)},
    back:{at:()=>onThigh(150,160,0),from:V(-520,40,-700)},
    knee:{at:()=>onThigh(20,90,0),from:V(-1150,40,260)}};
  const controls=new T.OrbitControls(camera,canvas);
  Object.assign(controls,{enableDamping:true,dampingFactor:.12,enablePan:false,enableZoom:false,minDistance:170,maxDistance:3800,maxPolarAngle:Math.PI*.56});
  canvas.style.touchAction='pan-y';
  let view='whole',move=null,anchor=null;
  let raised=0; // part of the picture covered by the caption
  const room=()=>Math.max(1,1.05/camera.aspect)*(1+raised); // step back on a narrow screen
  const goal=name=>{const v=VIEWS[name],at=v.free?v.at.clone():v.at().applyMatrix4((v.shank?shankSpace:thighSpace).matrixWorld);return {at,from:at.clone().add(v.free?v.from.clone().sub(v.at):v.from).sub(at).multiplyScalar(room()).add(at)}};
  function look(name,now=false){
    view=name;anchor=null;
    if(now){const g=goal(name);controls.target.copy(g.at);camera.position.copy(g.from);move=null}
    else move={at:controls.target.clone(),from:camera.position.clone(),k:0};
  }
  controls.addEventListener('start',()=>{if(move){move=null;anchor=null}});
  function follow(ms){
    const g=goal(view);
    if(move){
      move.k=Math.min(1,move.k+ms/900);const e=move.k*move.k*(3-2*move.k);
      controls.target.lerpVectors(move.at,g.at,e);
      const a=move.from.clone().sub(move.at),b=g.from.clone().sub(g.at),r=a.length()+(b.length()-a.length())*e; // around the leg, not through it
      camera.position.copy(a.normalize().lerp(b.normalize(),e).normalize().multiplyScalar(r).add(controls.target));
      if(move.k===1) move=null;
      anchor=g.at;
    }else if(!VIEWS[view].free){ // keeps up with the moving leg, more gently than the leg itself
      if(anchor){const d=g.at.clone().sub(anchor).multiplyScalar(1-Math.exp(-ms/70));anchor.add(d);controls.target.add(d);camera.position.add(d)}else anchor=g.at;
    }
    controls.update();
  }
  const zoom=f=>{const d=camera.position.clone().sub(controls.target),l=Math.max(controls.minDistance,Math.min(controls.maxDistance,d.length()*f));move=null;camera.position.copy(controls.target).add(d.setLength(l))};
  const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h) return;gl.setSize(w,h,false);camera.aspect=w/h;if(raised) camera.setViewOffset(w,h,0,h*raised*.5,w,h);else camera.clearViewOffset();camera.updateProjectionMatrix();look(view,true)};
  const POINTS={imu:()=>[V(0,0,16).applyMatrix4(imu.matrix),shankSpace,imu],board:()=>[fromBoard(-6,14,-10),thighSpace,carrier],tens:()=>[fromTens(0,20,26),thighSpace,carrier],cell:()=>[V(0,0,9).applyMatrix4(cell.matrix),thighSpace,cell]};
  // Where a named thing is on the picture, in CSS pixels, and whether it faces the viewer.
  function spot(name){
    let p,space,n;
    if(POINTS[name]){const [v,s,o]=POINTS[name]();p=v;space=s;n=V(0,0,1).transformDirection(o.matrixWorld)}
    else if(name==='nerveFront'||name==='nerveBack'){const f=name==='nerveFront';p=onThigh(f?60:40,f?-14:180,0);space=thighSpace;n=thigh.normal(100,f?0:180).transformDirection(thighSpace.matrixWorld)}
    else{const e=pads.find(x=>x.id===name);if(!e) return null;p=e.point.clone();space=thighSpace;n=e.normal.clone().transformDirection(thighSpace.matrixWorld)}
    p.applyMatrix4(space.matrixWorld);
    const facing=n.dot(camera.position.clone().sub(p).normalize());
    p.project(camera);
    return {x:(p.x+1)/2*host.clientWidth,y:(1-p.y)/2*host.clientHeight,facing,shown:p.z<1 && Math.abs(p.x)<1 && Math.abs(p.y)<1};
  }
  // The place on the thigh under a point of the picture, as {up, face, side}, or null.
  const ray=new T.Raycaster();
  function under(x,y){
    ray.setFromCamera(new T.Vector2(x/host.clientWidth*2-1,1-y/host.clientHeight*2),camera);
    const M=thighSpace.matrixWorld.clone().invert(),o=ray.ray.origin.clone().applyMatrix4(M),d=ray.ray.direction.clone().transformDirection(M),mid=o.distanceTo(onThigh(150,0,-60));
    for(let s=mid-350;s<mid+350;s+=2){
      const [h,a,r]=thigh.inverse(o.clone().addScaledVector(d,s));
      if(h<20 || h>370 || r>thigh.radius(h,a)+2) continue;
      const face=Math.abs(a)<=90?'front':'back',b=face==='front'?0:180,round=((a-b+540)%360)-180,side=round*RAD*thigh.radius(h,b)/10*(face==='front'?1:-1);
      return {up:(h-KNEECAP)/10,face,side};
    }
    return null;
  }
  setPads(RECOMMENDED);
  setPose(current);
  const size=new ResizeObserver(resize);size.observe(host);
  resize();
  return {canvas,controls,setPads,setPose,setState,roll,look,zoom,spot,under,distance,touches,
    inside(on){ghost.value=on?1:0;inside.visible=insideShank.visible=on},
    raise(part){raised=part;resize()},
    render(ms){follow(ms);gl.render(scene,camera)},
    stop(){size.disconnect();controls.dispose();for(const id in padMesh) padMesh[id].geometry.dispose();scene.traverse(o=>o.geometry?.dispose());for(const x of trash) x.dispose?.();env.dispose();gl.dispose();gl.forceContextLoss();canvas.remove()}};
}
