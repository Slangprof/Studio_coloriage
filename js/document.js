import {flattenCubic} from './curves.js';
import {lab,rgb,hex,closest,distance,validHex} from './color.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const letters=i=>i<26?String.fromCharCode(65+i):letters(Math.floor(i/26)-1)+letters(i%26);
export function assignPalette(model, collection){
  const available=collection?.filter(item=>item.enabled);
  if(collection&&!available.length) throw Error('Sélectionnez au moins un crayon disponible.');
  const candidates=available?.map(item=>item.lab);
  model.swatches=available?available.map(item=>({...item})):model.palette;
  for(const region of model.sections){
    region.attributed=available?closest(lab(rgb(region.original)),candidates):region.color;
  }
}

export function rows(model,settings){
  const counts=new Map();
  for(const region of model.sections){
    const row=counts.get(region.attributed)??{key:region.attributed,count:0,area:0};
    row.count++;
    row.area+=region.area;
    counts.set(region.attributed,row);
  }
  const custom=settings.codes.split(',').map(i=>i.trim());
  return [...counts.values()].sort((a,b)=>a.key-b.key).map((row,i)=>{
    let code='';
    if(settings.codeMode==='numbers') code=String(i+1);
    if(settings.codeMode==='custom') code=custom[i]||'';
    if(settings.codeMode==='extended'||(settings.codeMode==='letters'&&i<26)) code=letters(i);
    return {...row,...model.swatches[row.key],code};
  });
}

export function layout(model,palette,s){
  const w=s.pageWidth*25.4,h=s.pageHeight*25.4,margin=s.margin*25.4;
  const usableW=w-2*margin,usableH=h-2*margin;
  const columns=Math.max(1,Math.min(palette.length,s.columns,Math.floor((usableW+s.gap)/(s.swatchWidth+s.gap))));
  const numRows=Math.ceil(palette.length/columns);
  const legendHeight=numRows*(s.swatchHeight+s.gap);
  const scale=Math.min(usableW/model.width,(usableH-legendHeight)/model.height);
  return {w,h,margin,columns,scale,x:(w-model.width*scale)/2,y:margin,legendY:margin+model.height*scale+s.gap};
}

export function rings(path){
  const vertex='-?(?:[0-9]+(?:\\.[0-9]+)?)';
  const pair=vertex+' '+vertex;
  const pattern=new RegExp('^M'+pair+'(?:L'+pair+'|C'+pair+' '+pair+' '+pair+')+Z$');
  const split=typeof path==='string'?path.match(/M[^M]*Z/g):null;
  if(!split?.length||split.join('')!==path||split.some(part=>!pattern.test(part))) return null;
  const result=split.map(part=>{
    const points=[];
    for(const token of part.match(/[MLC][^MLCZ]+/g)){
      const coords=token.slice(1).split(' ').map(Number);
      if(token[0]!=='C') points.push(coords);
      else{
        const curve=[points.at(-1),coords.slice(0,2),coords.slice(2,4),coords.slice(4)];
        points.push(...flattenCubic(curve).slice(1));
      }
    }
    if(points.length>1&&points.at(-1).every((n,i)=>n===points[0][i])) points.pop();
    return points;
  });
  return result.every(points=>points.length>=3)?result:null;
}

function boundsFit(ringList,x,y,halfWidth,halfHeight){
  const left=x-halfWidth,right=x+halfWidth,top=y-halfHeight,bottom=y+halfHeight;
  let inside=false;
  for(const ring of ringList){
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [ax,ay]=ring[j], [bx,by]=ring[i];
      if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
      if(Math.max(ax,bx)<left||Math.min(ax,bx)>right||Math.max(ay,by)<top||Math.min(ay,by)>bottom) continue;
      let from=0,to=1;
      for(const [a,b,min,max] of [[ax,bx,left,right],[ay,by,top,bottom]]){
        if(a===b) continue;
        const low=(min-a)/(b-a),high=(max-a)/(b-a);
        from=Math.max(from,Math.min(low,high));
        to=Math.min(to,Math.max(low,high));
      }
      if(from<=to) return false;
    }
  }
  return inside;
}

export function check(model,s,measure){
  const palette=rows(model,s), byKey=new Map(palette.map(row=>[row.key,row])), l=layout(model,palette,s);
  const errors=[], warnings=[], labels=new Map(), ids=new Set();
  const issue=(message,id)=>errors.push({message,id});
  if(!(l.scale>0)||s.swatchWidth>l.w-2*l.margin) issue('La marge ou les cases dépassent la surface disponible.');
  if(s.fontMin>s.font) issue('La taille minimale dépasse la taille nominale.');
  if(palette.some(row=>!row.code)||new Set(palette.map(row=>row.code)).size!==palette.length) issue('Choisissez des codes uniques pour toutes les couleurs. Au-delà de 26, sélectionnez une stratégie explicite.');
  if(model.sections.reduce((sum,r)=>sum+r.area,0)!==model.width*model.height) issue('La somme des aires ne couvre pas la grille source.');
  let vectorArea=0;
  for(const region of model.sections){
    const row=byKey.get(region.attributed), r=rings(region.path);
    if(ids.has(region.id)||!Number.isInteger(region.id)) issue('Identifiant de section invalide ou répété.',region.id);
    ids.add(region.id);
    if(!r||r.length!==region.rings) issue('Contour invalide ou ouvert.',region.id);
    else for(const ring of r) for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [x,y]=ring[i],[ax,ay]=ring[j];
      vectorArea+=(ax*y-x*ay)/2;
    }
    if(!row||!validHex(row.hex)||!validHex(region.original)){
      issue('Couleur ou référence invalide.',region.id);
      continue;
    }
    if(row.number&&Math.sqrt(distance(lab(rgb(region.original)),row.lab))>15) warnings.push({message:'Écart colorimétrique ΔE76 supérieur à 15.',id:region.id});
    if(!r||!(l.scale>0)||!row.code) continue;
    const position=region.manualLabel??region.label;
    let size=region.fontOverride??s.font;
    const min=region.fontOverride??s.fontMin;
    const physicalStroke=s.lineWidth/2;
    const curveClearance=region.path.includes('C')?.005:0;
    for(;size>=min-1e-9;size=Math.max(min,size-.25)){
      const metric=measure(row.code,size*25.4/72);
      if(boundsFit(r,position.x,position.y,(metric.width/2+physicalStroke)/l.scale+curveClearance,(metric.height/2+physicalStroke)/l.scale+curveClearance)){
        labels.set(region.id,{...position,size});
        break;
      }
      if(size<=min) break;
    }
    if(!labels.has(region.id)) issue('Caractère hors section ou trop petit. Déplacez-le, réduisez la taille minimale ou revoyez la segmentation.',region.id);
  }
  if(Math.abs(vectorArea-model.width*model.height)>.01) issue('La somme des aires vectorielles diffère de la surface de l’image.');
  return {palette,l,errors,warnings,labels,byKey};
}

const luma=hex=>{const v=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);return .2126*v[0]+.7152*v[1]+.0722*v[2];};
export function documentSVG(model,s,report,mode,{interactive=false,selected=[],mono=false,bands}={}){
  const {l,palette,labels,byKey}=report;
  if(!(l.scale>0)) return '';
  const isPrint=mode==='print';
  const tone=value=>{
    if(!mono) return value;
    const [r,g,b]=rgb(value);
    const gray=.2126*r+.7152*g+.0722*b;
    return hex([gray,gray,gray]);
  };
  const color=region=>isPrint?'#ffffff':tone(byKey.get(region.attributed)?.hex??'#ffffff');
  const paths=model.sections.map(region=>'<path '+(interactive?'data-region="'+region.id+'" ':'')+'id="'+(interactive?mode+'-':'')+'section-'+region.id+'" fill="'+color(region)+'" d="'+esc(region.path)+'"/>').join('');
  const outlines=isPrint||s.colorOutline
    ?'<path fill="none" stroke="'+tone(s.lineColor)+'" stroke-opacity="'+s.lineOpacity+'" stroke-width="'+s.lineWidth/l.scale+'" stroke-linejoin="round" d="'+esc(model.outline)+'"/>' : '';
  const highlights=interactive?model.sections.filter(r=>selected.includes(r.id)).map(r=>'<path d="'+esc(r.path)+'" fill="none" stroke="#734cb3" stroke-width="'+.45/l.scale+'"/>').join(''):'';
  const bandOverlay=interactive&&bands?model.sections.filter(r=>bands.has(r.id)).map(r=>'<path data-band="'+r.id+'" d="'+esc(r.path)+'" fill="#e97912" fill-opacity=".65"/>').join(''):'';
  const text=isPrint?model.sections.map(region=>{
    const label=labels.get(region.id);
    if(!label) return '';
    return '<text x="'+label.x+'" y="'+label.y+'" font-size="'+label.size*25.4/(72*l.scale)+'">'+esc(byKey.get(region.attributed).code)+'</text>';
  }).join(''):'';
  const swatches=palette.map((row,i)=>{
    const col=i%l.columns,y=l.legendY+Math.floor(i/l.columns)*(s.swatchHeight+s.gap);
    const n=Math.min(l.columns,palette.length-i+col);
    const x=(l.w-n*s.swatchWidth-(n-1)*s.gap)/2+col*(s.swatchWidth+s.gap);
    const label=row.number?row.number+'-'+(row.code||'?'):row.code||'?';
    const font=Math.min(s.swatchFont*25.4/72,s.swatchHeight*.75,(s.swatchWidth-1)/Math.max(1,label.length)*1.25);
    return '<g><rect x="'+x+'" y="'+y+'" width="'+s.swatchWidth+'" height="'+s.swatchHeight+'" rx="'+s.radius+'" fill="'+tone(row.hex)+'"/><text x="'+(x+s.swatchWidth/2)+'" y="'+(y+s.swatchHeight/2)+'" fill="'+(luma(tone(row.hex))>.6?'#1f1f1f':'#ffffff')+'" font-weight="400" font-size="'+font+'">'+esc(label)+'</text></g>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+s.pageWidth+'in" height="'+s.pageHeight+'in" viewBox="0 0 '+l.w+' '+l.h+'" role="img" aria-label="'+(isPrint?'Version imprimable':'Simulation coloriée')+'" font-family="Helvetica, Arial, sans-serif" font-weight="300" text-anchor="middle" dominant-baseline="central"><rect width="100%" height="100%" fill="white"/><g transform="translate('+l.x+' '+l.y+') scale('+l.scale+')" fill-rule="evenodd">'+paths+'<g pointer-events="none">'+bandOverlay+outlines+highlights+'<g fill="'+tone(s.textColor)+'" opacity="'+s.textOpacity+'">'+text+'</g></g></g>'+swatches+'</svg>';
}
