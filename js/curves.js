// The studio uses fit-curve 0.2.0 with an ES module export (MIT).
import {fitCubic,createTangent} from './vendor/fit-curve.js';

const epsilon=1e-8;
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const bounds=points=>points.reduce(([left,top,right,bottom],[x,y])=>[
  Math.min(left,x),Math.min(top,y),Math.max(right,x),Math.max(bottom,y)
],[Infinity,Infinity,-Infinity,-Infinity]);

function hull(points){
  const ordered=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1]).filter((p,i,all)=>!i||!same(p,all[i-1]));
  const half=items=>{
    const result=[];
    for(const p of items){
      while(result.length>1&&cross(result.at(-2),result.at(-1),p)<=epsilon) result.pop();
      result.push(p);
    }
    result.pop();
    return result;
  };
  return [...half(ordered),...half(ordered.reverse())];
}

// Clip a segment against a convex polygon. Only an endpoint that is
// explicitly shared by both paths may touch the replacement area.
function touches(polygon,a,b,ends){
  let from=0,to=1;
  for(let i=0;i<polygon.length;i++){
    const p=polygon[i],q=polygon[(i+1)%polygon.length];
    const start=cross(p,q,a),end=cross(p,q,b),change=end-start;
    if(Math.abs(change)<epsilon){
      if(start < -epsilon) return false;
      continue;
    }
    if(change>0) from=Math.max(from,-start/change);
    else to=Math.min(to,-start/change);
    if(from>to+epsilon) return false;
  }
  if(to-from>epsilon) return true;
  if(Math.abs(from)<epsilon&&ends.some(p=>same(p,a))) return false;
  if(Math.abs(to-1)<epsilon&&ends.some(p=>same(p,b))) return false;
  return true;
}

function crossesCenter(polygon,x,y){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [ax,ay]=polygon[j],[bx,by]=polygon[i];
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
    const dx=bx-ax,dy=by-ay,length=dx*dx+dy*dy;
    if(!length) continue;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/length));
    if((x-ax-t*dx)**2+(y-ay-t*dy)**2<.1**2) return true;
  }
  return inside;
}

const line=(a,b)=>[a,b];

function samplePolyline(points,step){
  const samples=[points[0]];
  let next=step,travel=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    while(next<travel+length-epsilon){
      const t=(next-travel)/length;
      samples.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
      next+=step;
    }
    travel+=length;
  }
  samples.push(points.at(-1));
  return samples;
}

export function fitSharedChains(chains,strength,width,height){
  if(!strength) return chains.map(({points})=>points.slice(1).map((b,i)=>line(points[i],b)));
  const cells=new Map();
  function visit(box,callback){
    const [left,top,right,bottom]=box;
    for(let x=Math.floor(left);x<=right;x++){
      for(let y=Math.floor(top);y<=bottom;y++){
        if(callback(x*8192+y)) return true;
      }
    }
    return false;
  }
  function index(item){
    visit(bounds(item.points),key=>{
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(item);
    });
  }
  chains.forEach(({points},id)=>{
    for(let i=1;i<points.length;i++) index({points:[points[i-1],points[i]],id,edge:i-1});
  });
  return chains.map(({points},id)=>{
    const result=[];
    function fit(from,to){
      const a=points[from],b=points[to],ends=[a,b];
      const base=points.slice(from,to+1);
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(length>=3&&to-from>=4){
        const axis=Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])?0:1;
        const sign=Math.sign(b[axis]-a[axis]);
        if(base.every((p,i)=>!i||sign*(p[axis]-base[i-1][axis])>=-epsilon)){
          const samples=samplePolyline(base,.65);
          if(samples.length>=5){
            const maxError=(.18+.42*strength)**2;
            const lookahead=Math.min(3,Math.floor((samples.length-1)/2));
            const startTangent=createTangent(samples[lookahead],samples[0]);
            const endTangent=createTangent(samples.at(-1-lookahead),samples.at(-1));
            const curves=fitCubic(samples,startTangent,endTangent,maxError).map(curve=>curve.map(point=>point.map(v=>+v.toFixed(5))));
            if(curves.length&&curves.length*3<samples.length&&curves.every(curve=>sign*(curve[3][axis]-curve[0][axis])>epsilon&&curve.every((p,i)=>
              p.every(Number.isFinite)&&(!i||sign*(p[axis]-curve[i-1][axis])>=0)))){
              const polygon=hull([...base,...curves.flat()]);
              const sweep=[...base,...curves.flatMap(curve=>flattenCubic(curve)).reverse()];
              const box=bounds(polygon),seen=new Set();
              const contains=(shape,point)=>shape.every((p,i)=>cross(p,shape[(i+1)%shape.length],point)>=-epsilon);
              const overlaps=polygon.length<3||visit(box,key=>{
                // Preserve each region's pixel centers, including one-pixel details.
                const x=Math.floor(key/8192),y=key-x*8192;
                if(contains(polygon,[x+.5,y+.5])&&crossesCenter(sweep,x+.5,y+.5)) return true;
                return (cells.get(key)??[]).some(item=>{
                  if(seen.has(item)||(item.id===id&&item.edge>=from&&item.edge<to)) return false;
                  seen.add(item);
                  return item.points.some((p,i)=>{
                    if(item.points.length===2&&i===1) return false;
                    return touches(polygon,p,item.points[(i+1)%item.points.length],ends);
                  })||item.points.length>2&&polygon.every(p=>contains(item.points,p));
                });
              });
              if(!overlaps){
                index({points:polygon});
                result.push(...curves);
                return;
              }
            }
          }
        }
      }
      if(to-from>=12){
        const middle=Math.floor((from+to)/2);
        fit(from,middle);
        fit(middle,to);
      }else for(let i=from;i<to;i++) result.push(line(points[i],points[i+1]));
    }
    const fixed=new Uint8Array(points.length-1);
    const straightRuns=[];
    for(let start=0;start<points.length-1;){
      let end=start+1;
      const a=points[start],b=points[end];
      while(end<points.length-1&&Math.abs(cross(a,b,points[end+1]))<epsilon) end++;
      const pageEdge=a[0]===b[0]&&(a[0]===0||a[0]===width)||a[1]===b[1]&&(a[1]===0||a[1]===height);
      const length=Math.hypot(points[end][0]-a[0],points[end][1]-a[1]);
      straightRuns.push({start,end,length});
      // Isolated step treads must remain eligible for fitting. A long
      // straight run is kept exactly, including the page perimeter.
      if(pageEdge||length>=8) fixed.fill(1,start,end);
      start=end;
    }
    for(let i=1;i<straightRuns.length;i++){
      const incoming=straightRuns[i-1],outgoing=straightRuns[i];
      if(incoming.length<3||outgoing.length<3) continue;
      const [a,b,c]=[points[incoming.start],points[incoming.end],points[outgoing.end]];
      const angle=(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]);
      if(Math.abs(angle)<=.15*incoming.length*outgoing.length){
        fixed.fill(1,incoming.start,incoming.end);
        fixed.fill(1,outgoing.start,outgoing.end);
      }
    }
    for(let start=0;start<points.length-1;){
      let end=start+1,travel=0;
      if(fixed[start]) result.push(line(points[start],points[end]));
      else{
        while(end<points.length-1&&!fixed[end]){
          travel+=Math.hypot(points[end][0]-points[end-1][0],points[end][1]-points[end-1][1]);
          if(travel>=22) break;
          end++;
        }
        fit(start,end);
      }
      start=end;
    }
    return result;
  });
}

// Canonical sampling keeps the validation polygons identical in reverse.
export function flattenCubic(curve,epsilon=.005){
  const reversed=curve[0][0]>curve[3][0]||(curve[0][0]===curve[3][0]&&curve[0][1]>curve[3][1]);
  if(reversed) curve=[...curve].reverse();
  const points=[curve[0]];
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  function split(a,b,c,d,depth){
    // Compare the control polygon to the straight chord at the same parameter.
    const error=Math.max(
      Math.hypot(b[0]-(a[0]*2+d[0])/3,b[1]-(a[1]*2+d[1])/3),
      Math.hypot(c[0]-(a[0]+d[0]*2)/3,c[1]-(a[1]+d[1]*2)/3)
    );
    if(error<=epsilon||depth===16){points.push(d);return;}
    const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d);
    const abc=mid(ab,bc),bcd=mid(bc,cd),center=mid(abc,bcd);
    split(a,ab,abc,center,depth+1);
    split(center,bcd,cd,d,depth+1);
  }
  split(...curve,0);
  return reversed?points.reverse():points;
}
