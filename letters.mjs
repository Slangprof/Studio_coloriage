import fs from 'node:fs';
import {processImage} from './js/engine.js';
import * as orig from './js/engine.orig.js';
// Place libre = section.label.depth (distance au bord, en pixels, du meilleur point intérieur).
// Largeur utile de la feuille : 9 po − 2 × 0,35 po de marge = 8,3 po = 210,8 mm.
const usable=210.8;
function load(W,H){return new Uint8ClampedArray(fs.readFileSync(`out/turban_${W}x${H}.rgba`));}
function report(tag,m,W){
  const mm=usable/W;                       // mm par pixel de grille
  // lettre à 5 pt (par défaut) : hauteur des majuscules ≈ 0,72 × 5 pt = 1,27 mm, largeur ≈ 0,9 mm → demi-diagonale ≈ 0,78 mm
  const need=pt=>Math.ceil((0.72*pt*0.3528*0.5+0.4)/mm)+1;
  const d=m.sections.map(s=>s.label?.depth??0);
  const ok=pt=>d.filter(v=>v>=need(pt)).length;
  const n=m.sections.length;
  console.log(tag.padEnd(30),'sections',String(n).padStart(6),'| mm/px',mm.toFixed(3),'| lettre 5 pt tient :',String(ok(5)).padStart(5),`(${(100*ok(5)/n).toFixed(0)} %)`,'| 3,5 pt :',String(ok(3.5)).padStart(5),`(${(100*ok(3.5)/n).toFixed(0)} %)`,'| 2,5 pt :',String(ok(2.5)).padStart(5),`(${(100*ok(2.5)/n).toFixed(0)} %)`,'| ne tiennent pas (2,5 pt) :',n-ok(2.5));
}
const d1=load(668,1000),d2=load(1336,2000);
report('départ 1000 px',orig.processImage(d1,668,1000,{colors:26,minArea:1,smoothing:.24}),668);
report('1000 px + 1er nettoyage',processImage(d1,668,1000,{colors:26,minArea:1,smoothing:.24,regularize:60,thinLines:48,thinPasses:3}),668);
for(const sg of [1.5,2,2.5,3]) report('2000 px champ σ='+sg,processImage(d2,1336,2000,{colors:26,minArea:1,smoothing:.24,fieldSigma:sg}),1336);
