const bus=new EventTarget();
export const emit=(name,detail)=>bus.dispatchEvent(new CustomEvent(name,{detail}));
export const on=(name,work)=>{const f=e=>work(e.detail);bus.addEventListener(name,f);return ()=>bus.removeEventListener(name,f)};
