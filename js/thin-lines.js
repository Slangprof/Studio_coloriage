import {lab,rgb} from './color.js';

// Bandes fines : un pixel est « fin » s'il n'appartient à aucun carré de 2 × 2 pixels
// de la même couleur. Une bande d'un pixel de large (0,3 mm à 1 000 px sur 12 po)
// ne peut pas être coloriée au crayon : sa vraie couleur est comparée à celle des
// zones voisines et le pixel rejoint la plus proche. Une craquelure entre deux
// facettes devient ainsi leur frontière commune (les deux côtés se touchent).
// Les traits réellement contrastés (cils, sourcils, pupilles) sont conservés :
// si la vraie couleur du pixel est éloignée de toutes les teintes voisines
// (écart > keepContrast en CIELAB), il reste tel quel.
// Déterministe : lecture sur un instantané, ordre de balayage fixe.
export function absorbThinLines(data,classes,palette,width,height,keepContrast=24,passes=2){
  const n=classes.length;
  const centers=palette.map(p=>lab(rgb(p.hex)));
  const cache=new Map();
  const pixLab=p=>{
    const i=p*4,key=(data[i]<<16)|(data[i+1]<<8)|data[i+2];
    let v=cache.get(key);
    if(!v){v=lab([data[i],data[i+1],data[i+2]]);cache.set(key,v);}
    return v;
  };
  let total=0,kept=0;
  for(let pass=0;pass<passes;pass++){
    const snapshot=classes.slice();
    const thin=new Uint8Array(n).fill(1);
    for(let y=0;y<height-1;y++) for(let x=0;x<width-1;x++){
      const p=y*width+x,c=snapshot[p];
      if(snapshot[p+1]===c&&snapshot[p+width]===c&&snapshot[p+width+1]===c){
        thin[p]=thin[p+1]=thin[p+width]=thin[p+width+1]=0;
      }
    }
    let changes=0;
    for(let y=0;y<height;y++) for(let x=0;x<width;x++){
      const p=y*width+x;
      if(!thin[p]) continue;
      const own=snapshot[p],v=pixLab(p);
      let best=-1,bestD=Infinity,weight=null;
      const seen=new Set();
      // Seulement les quatre voisins directs : le pixel absorbé reste relié à sa nouvelle zone.
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
        const nx=x+dx,ny=y+dy;
        if(nx<0||ny<0||nx>=width||ny>=height) continue;
        const q=ny*width+nx,c=snapshot[q];
        if(c===own||seen.has(c)) continue;
        seen.add(c);
        const m=centers[c],d=Math.sqrt((v[0]-m[0])**2+(v[1]-m[1])**2+(v[2]-m[2])**2);
        if(d<bestD||(d===bestD&&c<best)){bestD=d;best=c;}
      }
      if(best<0) continue;
      if(bestD>keepContrast){kept++;continue;}
      classes[p]=best;changes++;
    }
    total+=changes;
    if(!changes) break;
  }
  return {changed:total,kept};
}
