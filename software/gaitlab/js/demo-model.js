// The synthetic walker used by demo mode, the demo trials and the tests. Not measured data.
const S=1000;
export const PLAN=[
  {type:'stand',start_ms:0,end_ms:2*S},
  {type:'sync',start_ms:2*S,end_ms:7*S},
  {type:'walk',start_ms:7*S,end_ms:20*S},
  {type:'sync',start_ms:20*S,end_ms:25*S}
];
const PERIOD=1120;
const ramp=(x,a,b)=>Math.max(0,Math.min(1,(x-a)/(b-a)));
const ease=x=>x*x*(3-2*x);
// Shape close to a published shank curve: about -22 deg at heel strike and +58 deg after toe-off.
const stride=p=>{const a=2*Math.PI*p;return 13+36*Math.sin(a)+9*Math.sin(2*a-1.1)+3*Math.sin(3*a+.4)};
const kick=(ms)=>{ // three kicks, 850 ms apart, foot first back and then forward
  let v=0;
  for(let k=0;k<3;k++){const x=(ms-k*850)/800;if(x>0 && x<1) v+=(-38-k*3)*Math.sin(Math.PI*x)**2+16*Math.sin(2*Math.PI*x)*(1-x)}
  return v;
};
// Shank angle in degrees at time t (ms from the start of the demo sequence).
export function truth(t){
  const w=ease(ramp(t,7*S,7.7*S))*(1-ease(ramp(t,19.2*S,20*S)));
  return kick(t-3*S)+kick(t-21*S)+(w?w*stride((t-7*S)/PERIOD):0);
}
export const walking=t=>ease(ramp(t,7*S,7.7*S))*(1-ease(ramp(t,19.2*S,20*S)));
// Joint positions of the near leg, in units of the picture height, walking on the spot like on a treadmill.
export function body(t,aspect=16/9){
  const w=walking(t),p=2*Math.PI*(t-7*S)/PERIOD,shank=truth(t)*Math.PI/180;
  const leg=(phase,angle)=>{
    const thigh=(w*(6+24*Math.sin(phase-1.35)))*Math.PI/180; // positive = knee forward
    const hip=[aspect/2,.40+.006*w*Math.sin(2*p)],knee=[hip[0]+.235*Math.sin(thigh),hip[1]+.235*Math.cos(thigh)];
    const ankle=[knee[0]-.235*Math.sin(angle),knee[1]+.235*Math.cos(angle)],foot=angle*.75;
    const at=(x,y)=>[ankle[0]+x*Math.cos(foot)-y*Math.sin(foot),ankle[1]+x*Math.sin(foot)+y*Math.cos(foot)];
    return {hip,knee,ankle,heel:at(-.028,.03),toe:at(.085,.035)};
  };
  const other=w*stride((t-7*S)/PERIOD+.5)*Math.PI/180;
  return {near:leg(p,shank),far:leg(p+Math.PI,other)};
}
