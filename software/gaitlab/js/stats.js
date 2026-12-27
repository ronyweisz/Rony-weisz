// Agreement statistics. Error is always IMU angle - video angle, in degrees.
import {mean,sd,median,quantile} from './signal.js';

export function agreement(pairs){ // [{imu, video}]
  const n=pairs.length;
  if(n<3) return {n};
  const x=pairs.map(p=>p.imu),y=pairs.map(p=>p.video),e=pairs.map(p=>p.imu-p.video),abs=e.map(Math.abs);
  const mx=mean(x),my=mean(y),bias=mean(e),s=sd(e);
  let xx=0,yy=0,xy=0,ss=0;
  for(let i=0;i<n;i++){xx+=(x[i]-mx)**2;yy+=(y[i]-my)**2;xy+=(x[i]-mx)*(y[i]-my);ss+=e[i]**2}
  const r=xy/Math.sqrt(xx*yy);
  return {n,bias,sd:s,rmse:Math.sqrt(ss/n),mae:mean(abs),medae:median(abs),maxae:Math.max(...chunkMax(abs)),
    r,r2:1-ss/yy,   // against the identity line, video as reference; can be negative
    loa_low:bias-1.96*s,loa_high:bias+1.96*s};
}
function chunkMax(list){const out=[];for(let i=0;i<list.length;i+=5000) out.push(Math.max(...list.slice(i,i+5000)));return out}

// Two-sided 95% t quantile.
const T95=[NaN,12.706,4.303,3.182,2.776,2.571,2.447,2.365,2.306,2.262,2.228,2.201,2.179,2.16,2.145,2.131,2.12,2.11,2.101,2.093,2.086,2.08,2.074,2.069,2.064,2.06,2.056,2.052,2.048,2.045,2.042];
export const t95=df=>df<1?NaN:T95[Math.round(df)]??1.96+2.4/df;

// Bland & Altman 2007, several measurements per subject while the true value varies:
// one-way analysis of variance of the differences, subject as the factor.
// groups: Map or object of subject -> array of differences.
export function repeatedAgreement(groups){
  const g=[...(groups instanceof Map?groups.values():Object.values(groups))].filter(d=>d.length>1),k=g.length;
  const N=g.reduce((s,d)=>s+d.length,0);
  if(k<2) return {subjects:k,n:N};
  const all=g.reduce((s,d)=>s+mean(d)*d.length,0)/N;
  let between=0,within=0,squares=0;
  for(const d of g){const m=mean(d);between+=d.length*(m-all)**2;squares+=d.length**2;for(const x of d) within+=(x-m)**2}
  const msb=between/(k-1),msw=within/(N-k),n0=(N-squares/N)/(k-1);
  const varBetween=Math.max(0,(msb-msw)/n0),total=Math.sqrt(varBetween+msw);
  const means=g.map(mean),unweighted=mean(means),half=t95(k-1)*sd(means)/Math.sqrt(k);
  return {subjects:k,n:N,bias:all,sd_within:Math.sqrt(msw),sd_between:Math.sqrt(varBetween),sd_total:total,
    loa_low:all-1.96*total,loa_high:all+1.96*total,
    subject_mean_bias:unweighted,ci_low:unweighted-half,ci_high:unweighted+half};
}
export function box(list){
  const q1=quantile(list,.25),q2=quantile(list,.5),q3=quantile(list,.75),iqr=q3-q1;
  const inside=list.filter(x=>x>=q1-1.5*iqr && x<=q3+1.5*iqr);
  return {q1,q2,q3,low:Math.min(...chunkMax(inside.map(x=>-x)).map(x=>-x)),high:Math.max(...chunkMax(inside)),n:list.length,outside:list.length-inside.length};
}
export function histogram(list,bins=30){
  if(!list.length) return [];
  const a=quantile(list,.002),b=quantile(list,.998),w=(b-a)/bins||1;
  const out=Array.from({length:bins},(_,i)=>({from:a+i*w,to:a+(i+1)*w,n:0}));
  for(const x of list) out[Math.max(0,Math.min(bins-1,Math.floor((x-a)/w)))].n++;
  return out;
}
