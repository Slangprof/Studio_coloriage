import test from 'node:test';
import assert from 'node:assert/strict';
import {processImage} from '../js/engine.js';

const hex=([r,g,b])=>'#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('');
function image(width,height,pixel){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) data.set([...pixel(x,y),255],(y*width+x)*4);
  return data;
}
const skin=[210,170,130],skin2=[196,156,118],dark=[20,20,20],blue=[120,100,170],brown=[110,80,60];
function noisy(){
  // Deux teintes proches se mélangent au hasard (graine fixe) dans une bande de transition : du grain.
  let seed=2718281;
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  return image(40,30,(x,y)=>{
    if(x===20&&y===15) return dark;                 // une « pupille » d'un pixel, très contrastée
    if(x<16) return skin;
    if(x>=24) return skin2;
    return rnd()<(x-16)/8?skin2:skin;               // transition bruitée
  });
}
const base={colors:3,minArea:1,smoothing:0};

test('le lissage des couleurs retire le grain mais garde un trait très contrasté',()=>{
  const data=noisy();
  const raw=processImage(data,40,30,base);
  const clean=processImage(data,40,30,{...base,regularize:60});
  assert(clean.sections.length<raw.sections.length/2,`avant ${raw.sections.length}, après ${clean.sections.length}`);
  assert(clean.sections.some(s=>s.area===1&&s.original===hex(dark)),'la pupille d’un pixel doit rester une section');
  assert(clean.regularizedPixels>0);
});

test('toute l’aire est conservée, le résultat est reproductible, les contours se ferment',()=>{
  const data=noisy();
  const options={...base,smoothing:.24,regularize:60,thinLines:48,thinPasses:3};
  const a=processImage(data,40,30,options),b=processImage(data,40,30,options);
  assert.equal(a.sections.reduce((n,s)=>n+s.area,0),40*30);
  assert.deepEqual(a.grid,b.grid);
  assert.equal(a.outline,b.outline);
  for(const s of a.sections){
    assert(s.path.length>0);
    for(const n of s.adjacent) assert(a.sections[n].adjacent.includes(s.id));
  }
});

test('sans les nouvelles options, rien ne change',()=>{
  const data=noisy();
  const before=processImage(data,40,30,base);
  const after=processImage(data,40,30,{...base,regularize:0,thinLines:0});
  assert.deepEqual(after.grid,before.grid);
  assert.equal(after.outline,before.outline);
});

test('une craquelure d’un pixel devient la frontière commune de ses deux facettes',()=>{
  const data=image(30,20,(x)=>x<14?skin:x===14?brown:blue);
  const kept=processImage(data,30,20,{...base,thinLines:5});
  const merged=processImage(data,30,20,{...base,thinLines:1e9});
  assert.equal(kept.sections.length,3,'trait conservé quand le seuil de contraste est bas');
  assert.equal(merged.sections.length,2);
  const [left,right]=merged.sections;
  assert(left.adjacent.includes(right.id)&&right.adjacent.includes(left.id));
  assert.equal(left.area+right.area,30*20);
});
