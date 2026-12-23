import type { Mode } from "./data";

// Orthographic projection of small solid models with a fixed overhead light.
export function vehicle(mode: Mode, heading: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  canvas.style.cssText = "width:64px;height:64px;pointer-events:none";
  const ctx = canvas.getContext("2d")!;
  ctx.translate(80, 87);
  ctx.scale(2.35, 2.35);
  const c = Math.cos(heading), s = Math.sin(heading);
  type Point = [number,number,number];
  const faces: {points:Point[], color:string, depth:number}[] = [];
  function solid(x:number,y:number,z:number,w:number,d:number,h:number,color:string,taper=1) {
    const vertices:Point[] = [];
    for(const level of [0,1]) for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      const a=x+i*w/2*(level?taper:1), b=y+j*d/2*(level?taper:1);
      const forward=a*c-b*s, side=a*s+b*c, height=z+h*level;
      vertices.push([forward,side*.74-height*.67,side*.67+height*.74]);
    }
    for(const [k,indices] of [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]].entries()){
      const points=indices.map(i=>vertices[i]);
      const shade=k===4?1:0.58+0.19*Math.cos(heading+k*Math.PI/2);
      const rgb=color.match(/../g)!.map(v=>Math.round(parseInt(v,16)*shade));
      faces.push({points,color:"rgb("+rgb.join(",")+")",depth:points.reduce((sum,p)=>sum+p[2],0)/4});
    }
  }
  const white="f4f8ff", glass="254664", red="ff5138", dark="172535";
  if(mode==="avión"){
    for(const sign of [-1,1]){
      for(let i=0;i<9;i++) solid(3-i*1.2,sign*(3+i*2.3),3,12-i,2.6,1,i===8?red:white);
      solid(3,sign*9,0,9,4,4,glass);
      solid(-17,sign*5,4,6,9,1,white);
    }
    solid(0,0,2,41,6,5,white,.88);
    solid(19,0,3,7,5,3,white,.55);
    solid(15,0,7,4,5,1,glass);
    solid(-17,0,6,8,1.6,9,red,.4);
  } else if(mode==="barco"){
    solid(0,0,0,41,14,6,"216daa",1.1);
    solid(0,0,6,40,15,2,white);
    solid(-2,0,8,26,12,5,glass,.85);
    solid(-2,0,13,24,12,2,white);
    solid(-8,0,15,5,5,5,red);
  } else if(mode==="moto"){
    for(const x of [-12,12]) solid(x,0,0,10,5,10,dark,.85);
    solid(0,0,6,22,6,5,red);
    solid(7,0,11,2,16,2,glass);
    solid(-2,0,10,10,10,10,glass,.7);
    solid(1,0,20,8,8,7,white,.7);
  } else if(mode==="caminata" || mode==="sin registrar"){
    solid(0,0,0,6,7,13,glass);
    solid(0,0,13,9,12,12,red,.8);
    solid(0,0,25,7,7,6,white);
  } else {
    const train=mode==="tren", length=train?43:32;
    for(const x of [-1,1]) for(const y of [-1,1]) solid(x*length*.31,y*7,0,7,3,7,dark,.8);
    solid(0,0,3,length,16,6,train?white:"ffad29",.96);
    solid(-1,0,9,length-9,15,6,glass,train?.96:.68);
    solid(-1,0,15,train?38:16,12,1,train?red:"ffba49");
    if(train) for(let x=-16;x<=16;x+=7) solid(x,0,9,1,16,6,white);
    for(const y of [-5,5]) solid(length/2,y,6,1,4,2,white);
  }
  faces.sort((a,b)=>a.depth-b.depth);
  for(const face of faces){
    ctx.beginPath();
    face.points.forEach(([x,y])=>ctx.lineTo(x,y));
    ctx.closePath();
    ctx.fillStyle=ctx.strokeStyle=face.color;
    ctx.lineWidth=.35;
    ctx.fill(); ctx.stroke();
  }
  return canvas;
}
