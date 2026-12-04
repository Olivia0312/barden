// A view belongs to the reader, independently of the furniture layout.
export const CAMERA_VERSION=2;
export const MIN_ROOM_ZOOM=.65,MAX_ROOM_ZOOM=3.8;
export const closeupCamera=()=>({position:[3.85,7.9,13.4],target:[-1,.8,-.4],zoom:1,framing:'portrait'});
export const overviewCamera=()=>({position:[9,8.4,12],target:[0,1.1,0],zoom:1,framing:'overview'});
const vector=value=>Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&Math.abs(n)<=100);
export function cameraPose(value,fallback=closeupCamera()){
  if(!value||!vector(value.position)||!vector(value.target))return structuredClone(fallback);
  const distance=Math.hypot(...value.position.map((n,i)=>n-value.target[i]));
  if(distance<.1||distance>90)return structuredClone(fallback);
  return {position:[...value.position],target:[...value.target],zoom:Math.max(MIN_ROOM_ZOOM,Math.min(MAX_ROOM_ZOOM,Number.isFinite(value.zoom)?value.zoom:1)),framing:value.framing==='portrait'?'portrait':'overview'};
}
export function normalizeCamera(value,{editing=false}={}){
  // Earlier versions persisted an automatic dollhouse camera, not a chosen
  // home composition. Keep the room/data and introduce the new close-up once.
  const current=value?.version===CAMERA_VERSION;
  const pose=cameraPose(current?value:null,editing?overviewCamera():closeupCamera());
  return {...pose,version:CAMERA_VERSION,locked:!editing&&current&&value.locked===true,
    bookmark:current&&value.bookmark?cameraPose(value.bookmark):null};
}
export function cameraFrustum(width,height,framing){
  const aspect=Math.max(1,width)/Math.max(1,height);
  const vertical=framing==='portrait'?Math.max(6.2,2.65/aspect):11.4/aspect;
  return {left:-vertical*aspect/2,right:vertical*aspect/2,top:vertical/2,bottom:-vertical/2};
}
