import fs from 'node:fs';
import {processImage} from './js/engine.js';
const W=1388,H=2000;
const data=new Uint8ClampedArray(fs.readFileSync('out/rt.rgba'));
// palette exacte du dessin simplifié = celle détectée dans le SVG (mode « aplats »)
const svg=fs.readFileSync('out/simp_s2.5_m40_color.svg','utf8');
const found=[...new Set([...svg.matchAll(/fill="(#[0-9a-f]{6})"/g)].map(m=>m[1]).concat('#ffffff'))];
console.log('aplats détectés dans le SVG :',found.length);
const a=processImage(data,W,H,{colors:found.length,minArea:1,smoothing:.24,sourceColors:found});
console.log('après repassage dans le moteur (mode aplats, sans lissage ni fusion) : sections',a.sections.length,'| ≤4 px² :',a.sections.filter(s=>s.area<=4).length,'| aire complète :',a.sections.reduce((n,s)=>n+s.area,0)===W*H);
