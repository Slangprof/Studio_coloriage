import fs from 'node:fs';
import {processImage} from './js/engine.js';
const W=1336,H=2000,mm=210.8/W;
const data=new Uint8ClampedArray(fs.readFileSync(`out/turban_${W}x${H}.rgba`));
const need=pt=>Math.ceil((0.72*pt*0.3528*0.5+0.4)/mm)+1;
// Profils de l'application (couleurs, seuil de fusion en px² à 1 000 px, converti à 2 000 px ×4)
const levels=[['Débutant',10,35],['Intermédiaire',15,20],['Avancé',20,6],['Adulte avancé',26,1],['Adulte avancé + fusion 4 px²',26,4],['Adulte avancé + fusion 12 px²',26,12]];
for(const [name,colors,min1000] of levels){
  const t=Date.now();
  const m=processImage(data,W,H,{colors,minArea:Math.max(1,min1000*4),smoothing:.24,fieldSigma:2});
  const d=m.sections.map(s=>s.label?.depth??0),n=m.sections.length;
  const ok=pt=>d.filter(v=>v>=need(pt)).length;
  console.log(name.padEnd(30),'couleurs',String(colors).padStart(2),'| sections',String(n).padStart(5),'| lettre 5 pt :',String(ok(5)).padStart(4),`(${(100*ok(5)/n).toFixed(0)} %)`,'| 2,5 pt :',String(ok(2.5)).padStart(4),`(${(100*ok(2.5)/n).toFixed(0)} %)`,'| sans place :',String(n-ok(2.5)).padStart(5),'|',((Date.now()-t)/1000).toFixed(0)+'s');
}
