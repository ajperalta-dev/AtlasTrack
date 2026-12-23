import {distance,type Stop} from "./data";
type XY=[number,number];
type Road={points:XY[], lengths:number[]};
const roads=new Map<string,Road>();
function key(a:Stop,b:Stop){
  return [a.lon,a.lat,b.lon,b.lat,b.mode].join(",");
}
export function road(a:Stop,b:Stop){
  return roads.get(key(a,b));
}
export function along(path:Road,t:number):XY {
  const target=t*path.lengths.at(-1)!;
  let low=0, high=path.points.length-1;
  while(high-low>1){
    const mid=(low+high)>>1;
    if(path.lengths[mid]<target) low=mid;
    else high=mid;
  }
  const f=(target-path.lengths[low])/(path.lengths[high]-path.lengths[low]||1);
  const [x,y]=path.points[low], [u,v]=path.points[high];
  return [x+(u-x)*f,y+(v-y)*f];
}
export function roadLegs(stops:Stop[]){
  return stops.flatMap((b,i)=>i && ["coche","moto"].includes(b.mode) && !b.cityUnassigned && !stops[i-1].cityUnassigned ? [{a:stops[i-1],b}] : []);
}
export async function calculateRoads(stops:Stop[],notify:(text:string)=>void){
  const legs=roadLegs(stops);
  let count=0;
  for(const [i,{a,b}] of legs.entries()){
    notify("Calculando carretera "+(i+1)+" de "+legs.length);
    if(!road(a,b)){
      try{
        const url="https://router.project-osrm.org/route/v1/driving/"+a.lon+","+a.lat+";"+b.lon+","+b.lat+"?overview=simplified&geometries=geojson";
        const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
        if(response.status===429) break;
        const points:XY[]=(await response.json()).routes?.[0]?.geometry?.coordinates;
        if(points?.length>1 && points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y))){
          points.unshift([a.lon,a.lat]);
          points.push([b.lon,b.lat]);
          const lengths=[0];
          for(let j=1;j<points.length;j++){
            const [lon,lat]=points[j-1], [x,y]=points[j];
            lengths.push(lengths[j-1]+distance({...a,lon,lat},{...b,lon:x,lat:y}));
          }
          roads.set(key(a,b),{points,lengths});
        }
      }catch{ /* Keep the estimated connection if routing is unavailable. */ }
      await new Promise(resolve=>setTimeout(resolve,1100));
    }
    if(road(a,b)) count++;
  }
  window.dispatchEvent(new Event("atlas-roads"));
  notify(count+" de "+legs.length+" tramos por carretera en esta sesión. El resto se muestra con trazados aproximados.");
}
