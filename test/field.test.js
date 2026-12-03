import test from 'node:test';
import assert from 'node:assert/strict';
import {smoothLabelField} from '../js/smooth-field.js';
import {processImage} from '../js/engine.js';

const make=(width,height,label)=>{const a=new Uint16Array(width*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++)a[y*width+x]=label(x,y);return a;};
const rows=(a,width,height)=>Array.from({length:height},(_,y)=>Array.from(a.slice(y*width,(y+1)*width)).join(''));
// Nombre de changements de direction le long de la frontière entre 0 et 1, ligne par ligne.
const edgeColumns=(a,width,height)=>Array.from({length:height},(_,y)=>{let x=0;while(x<width&&a[y*width+x]===0)x++;return x;});

test('un escalier irrégulier devient la droite parfaite que permet la grille',()=>{
  const W=60,H=60;
  // Frontière idéale : une droite de pente 0,6, mais dessinée avec du bruit d’un pixel (escalier irrégulier).
  const jitter=[0,1,0,0,1,0,1,1,0,1];
  const a=make(W,H,(x,y)=>x<Math.round(10+y*0.6)+jitter[y%10]?0:1);
  const roughness=c=>c.slice(8,52).reduce((n,v,i,all)=>i?n+Math.abs(v-all[i-1]-0.6):n,0);
  // Plancher : la rugosité d’une droite parfaite, qui ne peut avancer que par pas entiers sur la grille.
  const floor=roughness(Array.from({length:H},(_,y)=>Math.round(10+y*0.6)));
  const before=roughness(edgeColumns(a,W,H));
  smoothLabelField(a,2,W,H,2);
  const after=roughness(edgeColumns(a,W,H));
  assert(before>floor*1.4,`le bruit de départ doit être net (${before.toFixed(1)} contre ${floor.toFixed(1)})`);
  assert(after<=floor+1,`rugosité ${before.toFixed(1)} → ${after.toFixed(1)} (plancher ${floor.toFixed(1)})`);
});

test('une bande d’un pixel disparaît, un bloc de 8 × 8 reste',()=>{
  const W=40,H=30;
  const a=make(W,H,(x,y)=>x===20?2:(x>=3&&x<11&&y>=3&&y<11)?1:0);
  smoothLabelField(a,3,W,H,1.5);
  assert(!a.includes(2),'la bande d’un pixel doit être absorbée');
  assert.equal(a[7*W+7],1,'le bloc doit rester');
  assert.equal(a.filter(v=>v===1).length>=50,true);
});

test('chaque pixel garde une seule couleur valide et le résultat est reproductible',()=>{
  const W=50,H=40;let s=12345;
  const base=make(W,H,()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s%4;});
  const a=base.slice(),b=base.slice();
  smoothLabelField(a,4,W,H,1.5);smoothLabelField(b,4,W,H,1.5);
  assert.deepEqual(a,b);
  assert(a.every(v=>v>=0&&v<4));
});

test('une image entière : aire complète, contours fermés, sections reliées symétriquement, moins de sections',()=>{
  const W=60,H=50;let s=777;
  const data=new Uint8ClampedArray(W*H*4);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    s=(Math.imul(s,1664525)+1013904223)>>>0;
    const noise=(s%9)-4,base=x<30?[200,160,120]:[90,70,140];
    data.set([base[0]+noise,base[1]+noise,base[2]+noise,255],(y*W+x)*4);
  }
  const options={colors:3,minArea:1,smoothing:.24};
  const raw=processImage(data,W,H,options);
  const smooth=processImage(data,W,H,{...options,fieldSigma:2});
  assert.equal(smooth.sections.reduce((n,r)=>n+r.area,0),W*H);
  assert(smooth.sections.length<=raw.sections.length);
  for(const r of smooth.sections){
    assert(r.path.length>0);
    for(const n of r.adjacent) assert(smooth.sections[n].adjacent.includes(r.id));
  }
  assert.equal(processImage(data,W,H,{...options,fieldSigma:2}).outline,smooth.outline);
  // Sans l’option, rien ne change.
  assert.equal(processImage(data,W,H,{...options,fieldSigma:0}).outline,raw.outline);
});
