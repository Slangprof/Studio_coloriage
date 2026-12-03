import test from 'node:test';
import assert from 'node:assert/strict';
import {processImage,mergeSections} from '../js/engine.js';
import {rings} from '../js/document.js';
const W=120,H=160;
function image(){ // fond bleu, grand carré rouge, petit carré vert de 5 px dans le rouge, bord ondulé
  const d=new Uint8ClampedArray(W*H*4);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    let c=[40,80,200];
    if(x>20&&x<100&&y>20&&y<140) c=[200,40,40];
    if(x>=50&&x<55&&y>=70&&y<75) c=[40,200,40];
    d.set([...c,255],(y*W+x)*4);
  }
  return d;
}
const vecArea=m=>m.sections.reduce((t,s)=>t+rings(s.path).reduce((a,r)=>a+r.reduce((u,[x,y],i)=>{const [ax,ay]=r[(i+r.length-1)%r.length];return u+(ax*y-x*ay)/2;},0),0),0);
test('la fusion supprime la petite zone et garde l’aire complète',()=>{
  const m=processImage(image(),W,H,{colors:3,minArea:1,smoothing:.24,fieldSigma:0,straighten:1});
  assert.equal(m.sections.length,3);
  const small=m.sections.filter(s=>s.area<40).map(s=>s.id);
  assert.equal(small.length,1);
  const r=mergeSections(m,small);
  assert.equal(r.sections.length,2);
  assert.equal(r.sections.reduce((t,s)=>t+s.area,0),W*H);
  assert.ok(Math.abs(vecArea(r)-W*H)<1e-6);
});
test('le redressement ne déplace pas le bord de la page',()=>{
  const m=processImage(image(),W,H,{colors:3,minArea:1,smoothing:.24,fieldSigma:0,straighten:1});
  assert.ok(Math.abs(vecArea(m)-W*H)<1e-6);
});
