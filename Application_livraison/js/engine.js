import {reassignEdgeTransitions} from './edge-transitions.js';
import {regularizeLabels} from './regularize.js';
import {absorbThinLines} from './thin-lines.js';
import {smoothLabelField} from './smooth-field.js';
import {fitSharedChains} from './curves.js';
import {straightenChains} from './straighten.js';
import {lab, hex, rgb, closest, distance} from './color.js';

export function prepare(data, width, height, options) {
  const result = new Uint8ClampedArray(data.length);
  const {brightness=0, contrast=0, saturation=0, denoise=0, sharpness=0, sensitivity=20} = options;
  for (let i=0; i<data.length; i+=4) {
    const pixel = i/4, x = pixel%width, y = Math.floor(pixel/width);
    const original = [0,1,2].map(c => 255 + (data[i+c]-255)*data[i+3]/255);
    const average = [...original];
    let count = 1;
    if (denoise || sharpness) {
      for (let dy=-1; dy<=1; dy++) for (let dx=-1; dx<=1; dx++) {
        if ((!dx && !dy) || x+dx<0 || x+dx>=width || y+dy<0 || y+dy>=height) continue;
        const offset = (pixel+dy*width+dx)*4;
        const neighbor = [0,1,2].map(c => 255+(data[offset+c]-255)*data[offset+3]/255);
        if (distance(original,neighbor) > (sensitivity*2)**2) continue;
        neighbor.forEach((value,c) => average[c] += value);
        count++;
      }
    }
    const values = original.map((v,c) => v + (average[c]/count-v)*(denoise-sharpness)/100);
    const gray = .2126*values[0]+.7152*values[1]+.0722*values[2];
    values.forEach((v,c) => {
      result[i+c] = (v+(v-gray)*saturation/100-128)*(1+contrast/100)+128+brightness*2.55;
    });
    result[i+3] = 255;
  }
  return result;
}

function quantize(data, count, progress) {
  let histogram = new Map();
  function collect(shift) {
    histogram = new Map();
    for (let i=0; i<data.length; i+=4) {
      const r=data[i], g=data[i+1], b=data[i+2];
      const key=((r>>shift)<<16)|((g>>shift)<<8)|(b>>shift);
      const entry=histogram.get(key);
      if (entry) { entry.sum[0]+=r; entry.sum[1]+=g; entry.sum[2]+=b; entry.n++; }
      else histogram.set(key,{key,sum:[r,g,b],n:1});
      if (!shift && histogram.size>20000) return false;
    }
    return true;
  }
  const shift=collect(0)?0:3;
  if (shift) collect(shift);
  const entries=Array.from(histogram.values(), entry => ({
    ...entry, lab:lab(entry.sum.map(x=>x/entry.n))
  }));
  const k=Math.min(count,entries.length);
  const most=entries.reduce((a,b)=>a.n>=b.n?a:b);
  let centers=[most.lab];
  const errors=new Float64Array(entries.length).fill(Infinity);
  while (centers.length<k) {
    let best=-1, candidate=0;
    entries.forEach((entry,i)=>{
      errors[i]=Math.min(errors[i],distance(entry.lab,centers.at(-1)));
      const score=errors[i]*Math.sqrt(entry.n);
      if(score>best){best=score;candidate=i;}
    });
    centers.push(entries[candidate].lab);
  }
  for(let pass=0;pass<10;pass++){
    const totals=centers.map(()=>[0,0,0,0]);
    entries.forEach(entry=>{
      const group=totals[closest(entry.lab,centers)];
      entry.lab.forEach((v,c)=>group[c]+=v*entry.n);
      group[3]+=entry.n;
    });
    centers=totals.map((t,i)=>t[3]?t.slice(0,3).map(v=>v/t[3]):centers[i]);
    progress(18+pass*4,'Quantification chromatique');
  }
  const totals=centers.map(()=>[0,0,0,0]);
  entries.forEach(entry=>{
    entry.group=closest(entry.lab,centers);
    histogram.get(entry.key).group=entry.group;
    const group=totals[entry.group];
    entry.sum.forEach((v,c)=>group[c]+=v);
    group[3]+=entry.n;
  });
  const palette=totals.map((group,i)=>({
    hex:hex(group[3]?group.slice(0,3).map(x=>x/group[3]):most.sum.map(x=>x/most.n)),
    name:'Couleur '+(i+1)
  }));
  const classes=new Uint16Array(data.length/4);
  for(let p=0;p<classes.length;p++){
    const i=p*4;
    classes[p]=histogram.get(((data[i]>>shift)<<16)|((data[i+1]>>shift)<<8)|(data[i+2]>>shift)).group;
  }
  return {palette,classes};
}

function fixedQuantization(data,width,height,colors) {
  const palette=colors.map((hex,i)=>({hex,name:'Couleur '+(i+1)}));
  const candidates=colors.map(color=>lab(rgb(color)));
  const exact=new Map(colors.map((value,i)=>[Number.parseInt(value.slice(1),16),i]));
  const classes=new Uint16Array(width*height).fill(65535);
  for(let p=0;p<classes.length;p++){
    const i=p*4,key=(data[i]<<16)|(data[i+1]<<8)|data[i+2];
    if(exact.has(key)) classes[p]=exact.get(key);
  }
  const source=classes.slice();
  const cache=new Map();
  for(let p=0;p<classes.length;p++){
    if(source[p]!==65535) continue;
    const i=p*4,x=p%width,y=Math.floor(p/width),key=(data[i]<<16)|(data[i+1]<<8)|data[i+2];
    if(!cache.has(key)) cache.set(key,lab([data[i],data[i+1],data[i+2]]));
    const color=cache.get(key);
    let score=Infinity,best=65535;
    for(let yy=Math.max(y-1,0);yy<=Math.min(y+1,height-1);yy++){
      for(let xx=Math.max(x-1,0);xx<=Math.min(x+1,width-1);xx++){
        const candidate=source[yy*width+xx];
        if(candidate===65535) continue;
        const error=distance(color,candidates[candidate]);
        if(error<score){score=error;best=candidate;}
      }
    }
    classes[p]=best===65535?closest(color,candidates):best;
  }
  return {palette,classes};
}

function components(classes,width,height) {
  const grid=new Int32Array(classes.length).fill(-1);
  const queue=new Int32Array(classes.length);
  const sections=[];
  for(let start=0;start<classes.length;start++){
    if(grid[start]>=0) continue;
    const id=sections.length, color=classes[start];
    let tail=1;
    grid[start]=id;
    queue[0]=start;
    for(let head=0;head<tail;head++){
      const p=queue[head], x=p%width;
      for(const q of [x?p-1:-1,x<width-1?p+1:-1,p-width,p+width]){
        if(q>=0&&q<classes.length&&grid[q]<0&&classes[q]===color){
          grid[q]=id;
          queue[tail++]=q;
        }
      }
    }
    sections.push({id,color,area:tail});
  }
  return {grid,sections};
}

export function vectorize(grid,sections,width,height,smoothing=0,straighten=0) {
  const stride=width+1;
  const edges=new Map();
  const neighbors=new Map();
  const outgoing=sections.map(()=>new Map());
  const adjacent=sections.map(()=>new Set());
  function add(a,b,dir,left,right){
    const edge={a,b,dir,sections:[left,right]};
    edges.set(a*stride*(height+1)+b,edge);
    for(const [p,q] of [[a,b],[b,a]]){
      if(!neighbors.has(p)) neighbors.set(p,[]);
      neighbors.get(p).push(q);
    }
    if(left>=0&&right>=0){adjacent[left].add(right);adjacent[right].add(left);}
    for(const [id,from,to,direction] of [[left,a,b,dir],[right,b,a,(dir+2)%4]]){
      if(id<0) continue;
      const links=outgoing[id];
      if(!links.has(from)) links.set(from,[]);
      links.get(from).push({from,to,direction,seen:false});
    }
  }
  for(let y=0;y<=height;y++) for(let x=0;x<=width;x++){
    const p=y*stride+x, i=y*width+x;
    if(x<width){
      const below=y<height?grid[i]:-1, above=y?grid[i-width]:-1;
      if(below!==above) add(p,p+1,0,below,above);
    }
    if(y<height){
      const west=x?grid[i-1]:-1, east=x<width?grid[i]:-1;
      if(west!==east) add(p,p+stride,1,west,east);
    }
  }
  const points=new Map();
  const corners=new Set();
  const cut=Math.min(.5,Math.max(0,smoothing)*.5/.24);
  for(const [p,links] of neighbors){
    const x=p%stride,y=Math.floor(p/stride);
    points.set(p,[x,y]);
    // Only cut degree-two interior corners. The two half-edges are shared
    // in reverse order by the sections on either side of the boundary.
    if(cut&&links.length===2&&x&&y&&x<width&&y<height&&links[0]+links[1]!==2*p) corners.add(p);
  }
  function chainPoints(vertices,closed){
    let coordinates=[];
    function append([x,y]){
      const last=coordinates.at(-1);
      if(!last||x!==last[0]||y!==last[1]) coordinates.push([x,y]);
    }
    vertices.forEach((vertex,i)=>{
      const [x,y]=points.get(vertex);
      if(!corners.has(vertex)||(!closed&&(i===0||i===vertices.length-1))){
        append([x,y]);
        return;
      }
      for(const neighbor of [vertices[(i+vertices.length-1)%vertices.length],vertices[(i+1)%vertices.length]]){
        const [nx,ny]=points.get(neighbor);
        append([+(x+(nx-x)*cut).toFixed(3),+(y+(ny-y)*cut).toFixed(3)]);
      }
    });
    if(closed&&coordinates[0][0]===coordinates.at(-1)[0]&&coordinates[0][1]===coordinates.at(-1)[1]) coordinates.pop();
    if(cut){
      const rounded=[];
      coordinates.forEach(([x,y],i)=>{
        let previous=coordinates[(i+coordinates.length-1)%coordinates.length];
        let next=coordinates[(i+1)%coordinates.length];
        // Integer vertices are unchanged junctions and page edges. Round
        // only the fractional vertices introduced along shared half-edges.
        const bend=(x-previous[0])*(next[1]-y)-(y-previous[1])*(next[0]-x);
        if((Number.isInteger(x)&&Number.isInteger(y))||Math.abs(bend)<1e-7||(!closed&&(i===0||i===coordinates.length-1))){
          rounded.push([x,y]);
          return;
        }
        const lengthA=Math.hypot(previous[0]-x,previous[1]-y);
        const lengthB=Math.hypot(next[0]-x,next[1]-y);
        const radius=Math.min(.32*cut,lengthA*.4,lengthB*.4);
        const reversed=previous[0]>next[0]||(previous[0]===next[0]&&previous[1]>next[1]);
        const samples=[];
        if(reversed) [previous,next]=[next,previous];
        for(const t of [0,.25,.5,.75,1]){
          const a=(1-t)**2*radius/(reversed?lengthB:lengthA),b=t*t*radius/(reversed?lengthA:lengthB);
          samples.push([
            +(x+(previous[0]-x)*a+(next[0]-x)*b).toFixed(5),
            +(y+(previous[1]-y)*a+(next[1]-y)*b).toFixed(5)
          ]);
        }
        rounded.push(...(reversed?samples.reverse():samples));
      });
      coordinates=rounded;
    }
    return coordinates;
  }
  const incident=new Map();
  for(const edge of edges.values()) for(const p of [edge.a,edge.b]){
    if(!incident.has(p)) incident.set(p,[]);
    incident.get(p).push(edge);
  }
  const chains=[], references=new Map();
  function trace(start,edge){
    const vertices=[start],id=chains.length;
    let p=start;
    while(edge&&!edge.visited){
      edge.visited=true;
      const forward=edge.a===p;
      const direction=forward?edge.dir:(edge.dir+2)%4;
      const next=forward?edge.b:edge.a;
      const offset=vertices.length-1;
      references.set(p*4+direction,{id,offset,forward:true});
      references.set(next*4+(direction+2)%4,{id,offset,forward:false});
      p=next;
      vertices.push(p);
      const links=incident.get(p);
      edge=links.length===2?links.find(e=>!e.visited):null;
    }
    const closed=vertices[0]===vertices.at(-1);
    const freeLoop=closed&&incident.get(start).length===2;
    const points=chainPoints(freeLoop?vertices.slice(0,-1):vertices,freeLoop);
    if(freeLoop) points.push(points[0]);
    chains.push({points,closed,count:vertices.length-1});
  }
  for(const [point,links] of incident) if(links.length!==2) for(const edge of links) if(!edge.visited) trace(point,edge);
  for(const edge of edges.values()) if(!edge.visited) trace(edge.a,edge);
  if(straighten>0) straightenChains(chains,straighten,Math.max(12,Math.max(width,height)/70),width,height);
  const fitted=fitSharedChains(chains,cut*2,width,height);

  function joinedSegments(segments){
    const joined=[];
    for(const segment of segments){
      const last=joined.at(-1);
      if(last?.length===2&&segment.length===2){
        const [a,b]=last, end=segment[1];
        const dx=b[0]-a[0],dy=b[1]-a[1],ex=end[0]-b[0],ey=end[1]-b[1];
        if(Math.abs(dx*ey-dy*ex)<1e-8&&dx*ex+dy*ey>=0){joined[joined.length-1]=[a,end];continue;}
      }
      joined.push(segment);
    }
    return joined;
  }
  const segments=fitted.map(joinedSegments);
  const reverse=segments.map(chain=>[...chain].reverse().map(segment=>[...segment].reverse()));
  function svg(parts,closed){
    const start=parts[0][0].join(' ');
    return 'M'+start+parts.map(part=>(part.length===4?'C':'L')+part.slice(1).map(point=>point.join(' ')).join(' ')).join('')+(closed?'Z':'');
  }
  for(const section of sections){
    const links=outgoing[section.id], rings=[];
    for(const group of links.values()) for(const start of group){
      if(start.seen) continue;
      const ring=[];
      let edge=start;
      do{
        if(!edge||edge.seen) throw Error('Impossible de fermer un contour.');
        edge.seen=true;
        ring.push(references.get(edge.from*4+edge.direction));
        const candidates=links.get(edge.to);
        edge=[1,0,3,2].map(turn=>candidates?.find(next=>next.direction===(edge.direction+turn)%4)).find(Boolean);
      }while(edge!==start);
      rings.push(ring);
    }
    section.path=rings.map(ring=>{
      const first=ring.findIndex(ref=>ref.offset===(ref.forward?0:chains[ref.id].count-1));
      const parts=[];
      for(let n=0;n<ring.length;){
        const ref=ring[(first+n)%ring.length];
        parts.push(...(ref.forward?segments:reverse)[ref.id]);
        n+=chains[ref.id].count;
      }
      return svg(parts,true);
    }).join('');
    section.rings=rings.length;
    section.adjacent=[...adjacent[section.id]];
  }
  const depth=new Uint16Array(grid.length);
  const passes=[[-1,0],[-1,-1],[0,-1],[1,-1]];
  // Chebyshev clearance gives a conservative interior square for the label.
  for(const step of [1,-1]){
    for(let i=step===1?0:grid.length-1;i>=0&&i<grid.length;i+=step){
      const x=i%width,y=Math.floor(i/width);
      let value=step===1?65535:depth[i];
      for(const [dx,dy] of passes){
        const nx=x+step*dx,ny=y+step*dy,j=ny*width+nx;
        value=Math.min(value,nx>=0&&nx<width&&ny>=0&&ny<height&&grid[j]===grid[i]?depth[j]+1:1);
      }
      depth[i]=value;
      if(step===-1){
        const section=sections[grid[i]];
        if(!section.label||value>section.label.depth) section.label={x:x+.5,y:y+.5,depth:value};
      }
    }
  }
  return segments.map((parts,i)=>svg(parts,chains[i].closed)).join('');
}

export function processImage(data,width,height,options,progress=()=>{}){
  progress(3,'Préparation');
  const prepared=prepare(data,width,height,options);
  const {palette,classes}=options.sourceColors?.length?fixedQuantization(prepared,width,height,options.sourceColors):quantize(prepared,options.colors,progress);
  let transitionPixels=0;
  if(options.cleanTransitions){
    progress(60,'Analyse des transitions de couleur');
    transitionPixels=reassignEdgeTransitions(prepared,classes,width,height);
  }
  let fieldPixels=0;
  if(options.fieldSigma>0){
    progress(60,'Lissage des frontières');
    fieldPixels=smoothLabelField(classes,palette.length,width,height,Number(options.fieldSigma));
  }
  let regularizedPixels=0;
  if(options.regularize>0){
    progress(61,'Lissage des étiquettes de couleur');
    regularizedPixels=regularizeLabels(prepared,classes,palette,width,height,Number(options.regularize),options.regularizePasses||4);
  }
  let thinPixels=0,thinKept=0;
  if(options.thinLines>0){
    progress(62,'Bandes fines');
    const r=absorbThinLines(prepared,classes,palette,width,height,Number(options.thinLines),options.thinPasses||2);
    thinPixels=r.changed;thinKept=r.kept;
    if(options.regularize>0) regularizeLabels(prepared,classes,palette,width,height,Number(options.regularize),2);
  }
  const {grid,sections}=components(classes,width,height);
  progress(63,'Composantes connexes');
  if(options.minArea>1){
    const contact=sections.map(()=>new Map());
    for(let p=0;p<grid.length;p++){
      for(const q of [p%width<width-1?p+1:-1,p+width]){
        if(q<0||q>=grid.length||grid[p]===grid[q]) continue;
        for(const [a,b] of [[grid[p],grid[q]],[grid[q],grid[p]]]) contact[a].set(b,(contact[a].get(b)||0)+1);
      }
    }
    const roots=sections.map(s=>s.id), area=sections.map(s=>s.area);
    function root(id){
      let next=id;
      while(roots[next]!==next) next=roots[next];
      while(roots[id]!==id){const parent=roots[id];roots[id]=next;id=parent;}
      return next;
    }
    const ordered=sections.filter(s=>s.area<options.minArea).sort((a,b)=>a.area-b.area||a.id-b.id);
    for(const {id} of ordered){
      if(root(id)!==id||area[id]>=options.minArea) continue;
      const choices=[...contact[id]].sort((a,b)=>b[1]-a[1]||area[b[0]]-area[a[0]]||a[0]-b[0]);
      if(!choices.length) continue;
      const [target]=choices[0];
      roots[id]=target;
      area[target]+=area[id];
      contact[target].delete(id);
      for(const [other,length] of contact[id]){
        if(other===target) continue;
        const combined=(contact[target].get(other)||0)+length;
        contact[target].set(other,combined);
        contact[other].delete(id);
        contact[other].set(target,combined);
      }
      contact[id].clear();
    }
    for(let p=0;p<grid.length;p++) classes[p]=sections[root(grid[p])].color;
  }
  const final=options.minArea>1?components(classes,width,height):{grid,sections};
  progress(78,'Tracé des frontières partagées');
  const sums=final.sections.map(()=>[0,0,0]);
  for(let p=0;p<final.grid.length;p++){
    const sum=sums[final.grid[p]];
    for(let c=0;c<3;c++) sum[c]+=prepared[p*4+c];
  }
  final.sections.forEach(section=>{
    section.original=hex(sums[section.id].map(total=>total/section.area));
  });
  const outline=vectorize(final.grid,final.sections,width,height,options.smoothing,Number(options.straighten)||0);
  progress(100,'Segmentation terminée');
  return {width,height,sections:final.sections,palette,outline,grid:pack(final.grid),smoothing:options.smoothing,straighten:Number(options.straighten)||0,transitionPixels,regularizedPixels,thinPixels,thinKept,fieldPixels};
}

function pack(grid) {
  const runs=[];
  for(let i=0;i<grid.length;){
    const id=grid[i],start=i++;
    while(i<grid.length&&grid[i]===id) i++;
    runs.push(id,i-start);
  }
  return runs;
}

function unpack(model) {
  const grid=new Uint32Array(model.width*model.height);
  let pos=0;
  for(let i=0;i<model.grid.length;i+=2){
    const id=model.grid[i],count=model.grid[i+1];
    if(!Number.isInteger(id)||!model.sections[id]||!Number.isInteger(count)||count<1||pos+count>grid.length) throw Error('Grille de projet invalide.');
    grid.fill(id,pos,pos+count);
    pos+=count;
  }
  if(pos!==grid.length) throw Error('Grille de projet incomplète.');
  return grid;
}

export function reviseGeometry(model,change) {
  const grid=unpack(model), {width,height}=model;
  let smoothing=model.smoothing, sections=model.sections;
  if(change.kind==='smooth'){
    smoothing=change.smoothing;
    sections=sections.map(section=>({...section,label:null}));
  }else{
    const seed=change.id;
    if(!sections[seed]) throw Error('Sélection invalide.');
    const classes=grid.slice();
    if(change.kind==='merge'){
      const group=new Set([seed,...change.with]);
      const reachable=new Set([seed]);
      for(const id of reachable) for(const neighbor of sections[id].adjacent) if(group.has(neighbor)) reachable.add(neighbor);
      if(reachable.size!==group.size||group.size<2) throw Error('Sélectionnez au moins deux sections reliées par une frontière.');
      for(let i=0;i<classes.length;i++) if(group.has(classes[i])) classes[i]=seed;
    }else{
      const [a,b]=change.points;
      if(Math.hypot(a.x-b.x,a.y-b.y)<1) throw Error('Les deux points de la coupe sont trop proches.');
      for(let i=0;i<classes.length;i++){
        const x=i%width+.5,y=Math.floor(i/width)+.5;
        if(classes[i]===seed&&(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x)>0) classes[i]=sections.length;
      }
      if(!classes.some(id=>id===sections.length)||!classes.some(id=>id===seed)) throw Error('La droite doit traverser la section choisie.');
    }
    const result=components(classes,width,height);
    const contributions=result.sections.map(()=>[0,0,0]);
    const sourceColors=sections.map(section=>[1,3,5].map(i=>parseInt(section.original.slice(i,i+2),16)));
    for(let i=0;i<classes.length;i++){
      const sum=contributions[result.grid[i]], color=sourceColors[grid[i]];
      for(let c=0;c<3;c++) sum[c]+=color[c];
    }
    const oldSections=sections;
    sections=result.sections.map((region,i)=>{
      const source=oldSections[region.color]??oldSections[seed];
      const kept=source.area===region.area&&region.color!==oldSections.length;
      return {...region, color:source.color,attributed:source.attributed,original:kept?source.original:hex(contributions[i].map(v=>v/region.area)),manualLabel:kept?source.manualLabel:undefined,fontOverride:kept?source.fontOverride:undefined};
    });
    grid.set(result.grid);
  }
  const outline=vectorize(grid,sections,width,height,smoothing,model.straighten||0);
  return {...model,sections,outline,smoothing,grid:pack(grid)};
}

// Fusionne en une seule passe les sections de `ids` (celles où aucune lettre ne tient)
// avec leur voisine de couleur d'origine la plus proche. Plus petites d'abord ; déterministe.
export function mergeSections(model,ids) {
  const grid=unpack(model), {width,height}=model, sections=model.sections;
  const drop=new Set(ids), roots=sections.map(s=>s.id);
  const rgb=sections.map(s=>[1,3,5].map(i=>parseInt(s.original.slice(i,i+2),16)));
  const root=id=>{while(roots[id]!==id) id=roots[id];return id;};
  const order=[...drop].sort((a,b)=>sections[a].area-sections[b].area||a-b);
  let merged=0;
  for(const id of order){
    if(root(id)!==id) continue;
    const near=[...new Set(sections[id].adjacent.map(root))].filter(n=>n!==id);
    if(!near.length) continue;
    const keep=near.filter(n=>!drop.has(n)), pool=keep.length?keep:near;
    const dist=n=>rgb[id].reduce((t,v,c)=>t+(v-rgb[n][c])**2,0);
    pool.sort((a,b)=>dist(a)-dist(b)||sections[b].area-sections[a].area||a-b);
    roots[id]=pool[0];merged++;
  }
  if(!merged) return model;
  const classes=grid.slice();
  for(let i=0;i<classes.length;i++) classes[i]=root(grid[i]);
  const result=components(classes,width,height);
  const sums=result.sections.map(()=>[0,0,0]);
  for(let i=0;i<classes.length;i++){
    const sum=sums[result.grid[i]],c=rgb[grid[i]];
    for(let k=0;k<3;k++) sum[k]+=c[k];
  }
  const merged_sections=result.sections.map((region,i)=>{
    const source=sections[region.color];
    return {...region,color:source.color,attributed:source.attributed,original:hex(sums[i].map(v=>v/region.area))};
  });
  const outline=vectorize(result.grid,merged_sections,width,height,model.smoothing,model.straighten||0);
  return {...model,sections:merged_sections,outline,grid:pack(result.grid)};
}

// A diagnostic only. A deliberate highlight can resemble a blended edge.
export function transitionBands(model){
  const grid=unpack(model), {width,sections}=model;
  const contacts=new Map();
  for(const section of sections){
    if(section.area>=3&&section.label.depth===1&&section.adjacent.length>=2) contacts.set(section.id,new Map());
  }
  for(let p=0;p<grid.length;p++){
    const id=grid[p], neighbors=contacts.get(id);
    if(!neighbors) continue;
    const x=p%width;
    for(const q of [x?p-1:-1,x<width-1?p+1:-1,p-width,p+width]){
      if(q<0||q>=grid.length||grid[q]===id) continue;
      const other=grid[q];
      neighbors.set(other,(neighbors.get(other)||0)+1);
    }
  }
  const colors=sections.map(section=>lab(rgb(section.original)));
  const candidates=new Set();
  for(const [id,neighbors] of contacts){
    const entries=[...neighbors].sort((a,b)=>b[1]-a[1]);
    if(entries.length<2) continue;
    const [[a,n],[b,m]]=entries;
    const perimeter=entries.reduce((count,[,edges])=>count+edges,0);
    if((n+m)/perimeter<.8||m/perimeter<.24||sections[a].area<sections[id].area*3||sections[b].area<sections[id].area*3) continue;
    const between=colors[b].map((value,i)=>value-colors[a][i]);
    const contrast=distance(colors[a],colors[b]);
    if(contrast<144) continue;
    const t=between.reduce((dot,value,i)=>dot+value*(colors[id][i]-colors[a][i]),0)/contrast;
    if(t<.15||t>.85) continue;
    const mixture=colors[a].map((value,i)=>value+t*between[i]);
    if(distance(mixture,colors[id])<=Math.min(36,contrast*.05)) candidates.add(id);
  }
  return candidates;
}
