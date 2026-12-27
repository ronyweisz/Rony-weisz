// Settings live in localStorage. Every trial's metadata carries a copy of the ones used to process it.
export const APP_VERSION='2.4.0';
const KEY='gaitlab-settings';
// Engineering defaults, to be replaced by the limits the study defines. They are not clinical limits.
export const QUALITY_DEFAULTS={
  fps_ratio:{warn:95,fail:75,side:'min',unit:'%'},
  imu_hz:{warn:95,fail:80,side:'min',unit:'Hz'},
  imu_jitter:{warn:5,fail:20,side:'max',unit:'ms'},
  missing:{warn:1,fail:5,side:'max',unit:'%'},
  outage:{warn:100,fail:1000,side:'max',unit:'ms'},
  stand_error:{warn:5,fail:10,side:'max',unit:'°'},
  plane_tilt:{warn:20,fail:35,side:'max',unit:'°'},
  pose_valid:{warn:90,fail:70,side:'min',unit:'%'},
  sync_offset:{warn:150,fail:400,side:'max',unit:'ms'},
  sync_drift:{warn:20,fail:60,side:'max',unit:'ms'},
  pairs:{warn:300,fail:100,side:'min',unit:''}
};
export const DEFAULTS={
  language:'he',theme:'light',device:'',quality:'720',fps:'60',limit:'120',sounds:true,plumb:false,
  pose_stride:1,pose_delegate:'auto',min_confidence:.5,direction:'recorded',video_zero:'stand',min_sync_r:.9,
  map_auto:true,map_style:'real',map_nerve:'',map_strength:.95,map_fps:30,map_cords:'key',map_numbers:false,map_arc:false,map_zoom:false,
  upload_on_approve:true,retention_days:0,delete_without_cloud:false,
  limits:QUALITY_DEFAULTS
};
let current;
export function settings(){
  if(!current){
    let saved={};
    try{saved=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
    if(!saved.quality){ // first run after the recorder app: keep its choices
      try{const o=JSON.parse(localStorage.getItem('gait-fields')||'{}');for(const k of ['quality','fps','limit']) if(o[k]) saved[k]=o[k]}catch{}
    }
    if(saved.map_style==='photo') delete saved.map_style; // replaced by the whole leg in 2.3
    current={...DEFAULTS,...saved,limits:{...QUALITY_DEFAULTS,...saved.limits}};
  }
  return current;
}
export function change(patch){
  current={...settings(),...patch};
  localStorage.setItem(KEY,JSON.stringify(current));
  return current;
}
export const processing=s=>({min_confidence:s.min_confidence,direction:s.direction,video_zero:s.video_zero,min_sync_r:s.min_sync_r,limits:s.limits});
