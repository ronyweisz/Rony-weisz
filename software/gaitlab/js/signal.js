// Small helpers on time series. Times are in ms, angles in degrees.
export const median=list=>{
  if(!list.length) return NaN;
  const s=Float64Array.from(list).sort(),m=s.length>>1;
  return s.length%2?s[m]:(s[m-1]+s[m])/2;
};
export const mean=list=>{let s=0;for(const x of list)s+=x;return list.length?s/list.length:NaN};
export const sd=list=>{
  if(list.length<2) return NaN;
  const m=mean(list);let s=0;
  for(const x of list) s+=(x-m)**2;
  return Math.sqrt(s/(list.length-1));
};
export function quantile(list,q){ // linear interpolation, type 7 (same as numpy and Excel)
  const s=Float64Array.from(list).sort(),p=(s.length-1)*q,i=Math.floor(p);
  return s.length?s[i]+(s[Math.min(i+1,s.length-1)]-s[i])*(p-i):NaN;
}
export const extent=list=>{let a=Infinity,b=-Infinity;for(const x of list) if(Number.isFinite(x)){if(x<a)a=x;if(x>b)b=x}return [a,b]};

// Linear interpolation that never bridges a gap wider than maxGap or an invalid sample.
export function interpolator(t,v,maxGap){
  const T=[],V=[];
  for(let i=0;i<t.length;i++) if(Number.isFinite(v[i]) && Number.isFinite(t[i]) && !(t[i]<=T.at(-1))){T.push(t[i]);V.push(v[i])}
  return x=>{
    if(!T.length || x<T[0] || x>T.at(-1)) return NaN;
    let lo=0,hi=T.length-1;
    while(hi-lo>1){const m=(lo+hi)>>1;T[m]<=x?lo=m:hi=m}
    if(T.length===1 || x===T[lo]) return V[lo];
    if(T[hi]-T[lo]>maxGap) return NaN;
    return V[lo]+(V[hi]-V[lo])*(x-T[lo])/(T[hi]-T[lo]);
  };
}
// Centred moving average over a time window.
export function smooth(t,v,window){
  const out=new Array(v.length);
  let a=0,b=0,sum=0,n=0;
  for(let i=0;i<v.length;i++){
    while(b<v.length && t[b]<=t[i]+window/2){if(Number.isFinite(v[b])){sum+=v[b];n++}b++}
    while(t[a]<t[i]-window/2){if(Number.isFinite(v[a])){sum-=v[a];n--}a++}
    out[i]=n && Number.isFinite(v[i])?sum/n:NaN;
  }
  return out;
}
export function velocity(t,v,window=40){ // deg/s, central difference on smoothed data
  const s=smooth(t,v,window);
  return s.map((_,i)=>i && i<s.length-1 && t[i+1]-t[i-1]<100?(s[i+1]-s[i-1])*1000/(t[i+1]-t[i-1]):NaN);
}
