import {lab,rgb} from './color.js';

// Lissage des étiquettes de couleur (champ de Markov, relaxation locale).
// Chaque pixel choisit, parmi sa couleur actuelle et celles de ses 8 voisins,
// celle qui minimise :  (écart de couleur réel au carré)  +  lambda × (voisins en désaccord).
// Un grain isolé, dont la vraie couleur est à peu près à égale distance de deux teintes,
// bascule vers la teinte de son voisinage. Un trait vraiment contrasté (pupille, cil,
// reflet) est trop loin de la teinte voisine : il reste.
// Déterministe : quatre phases fixes (parités de x et de y), un nombre fixe de passes.
export function regularizeLabels(data,classes,palette,width,height,lambda,passes=4){
  const n=classes.length;
  const centers=palette.map(p=>lab(rgb(p.hex)));
  const pix=new Float32Array(n*3);
  const cache=new Map();
  for(let p=0;p<n;p++){
    const i=p*4,key=(data[i]<<16)|(data[i+1]<<8)|data[i+2];
    let v=cache.get(key);
    if(!v){v=lab([data[i],data[i+1],data[i+2]]);cache.set(key,v);}
    pix[p*3]=v[0];pix[p*3+1]=v[1];pix[p*3+2]=v[2];
  }
  const neighbours=[[-1,0,1],[1,0,1],[0,-1,1],[0,1,1],[-1,-1,.7],[1,-1,.7],[-1,1,.7],[1,1,.7]];
  let changed=0;
  for(let pass=0;pass<passes;pass++){
    let passChanges=0;
    for(let phase=0;phase<4;phase++){
      const px=phase&1,py=phase>>1;
      for(let y=py;y<height;y+=2) for(let x=px;x<width;x+=2){
        const p=y*width+x,own=classes[p];
        const candidates=[own];
        const around=[];
        for(const [dx,dy,w] of neighbours){
          const nx=x+dx,ny=y+dy;
          if(nx<0||ny<0||nx>=width||ny>=height) continue;
          const label=classes[ny*width+nx];
          around.push([label,w]);
          if(!candidates.includes(label)) candidates.push(label);
        }
        if(candidates.length===1) continue;
        let best=own,bestCost=Infinity;
        for(const c of candidates){
          const m=centers[c];
          const d=(pix[p*3]-m[0])**2+(pix[p*3+1]-m[1])**2+(pix[p*3+2]-m[2])**2;
          let disagree=0;
          for(const [label,w] of around) if(label!==c) disagree+=w;
          const cost=d+lambda*disagree;
          if(cost<bestCost-1e-9){bestCost=cost;best=c;}
        }
        if(best!==own){classes[p]=best;passChanges++;}
      }
    }
    changed+=passChanges;
    if(!passChanges) break;
  }
  return changed;
}
