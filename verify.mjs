import fs from 'node:fs';
import {processImage} from './js/engine.js';
import * as orig from './js/engine.orig.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
// 1. sans les nouvelles options, le moteur modifié donne exactement le même résultat que l'original
const a=orig.processImage(data,w,h,{colors:26,minArea:1,smoothing:.24});
const b=processImage(data,w,h,{colors:26,minArea:1,smoothing:.24});
const same=a.outline===b.outline&&JSON.stringify(a.grid)===JSON.stringify(b.grid)&&a.sections.length===b.sections.length&&a.sections.every((s,i)=>s.path===b.sections[i].path&&s.area===b.sections[i].area&&s.original===b.sections[i].original);
console.log('sans options → identique à l\'original :',same,'| sections',a.sections.length);
// 2. avec les options : couverture complète, contours fermés, déterminisme
const opts={colors:26,minArea:1,smoothing:.24,regularize:60,thinLines:48,thinPasses:3};
const c=processImage(data,w,h,opts), d=processImage(data,w,h,opts);
const area=c.sections.reduce((n,s)=>n+s.area,0);
console.log('aire totale',area,'attendue',w*h,'| déterministe :',JSON.stringify(c.grid)===JSON.stringify(d.grid)&&c.outline===d.outline);
console.log('sections',c.sections.length,'| anneaux fermés (aucune erreur de fermeture levée) | trous gérés:',c.sections.filter(s=>s.rings>1).length);
// adjacence symétrique
let ok=true;for(const s of c.sections) for(const nb of s.adjacent) if(!c.sections[nb].adjacent.includes(s.id)) ok=false;
console.log('adjacences symétriques :',ok);
// chaque frontière dessinée une fois : le chemin commun contient autant de 'M' que de chaînes; on vérifie que les sections n'ont pas de chemin vide
console.log('sections sans tracé :',c.sections.filter(s=>!s.path).length);
