import fs from 'node:fs';
import {processImage} from './js/engine.js';
import {assignPalette,check} from './js/document.js';
const {w:W,h:H}=JSON.parse(fs.readFileSync('out/crop_size.json'));
const data=new Uint8ClampedArray(fs.readFileSync(`out/crop_${W}x${H}.rgba`));
// valeurs par défaut de index.html ; mesure du texte approchée (largeur ≈ 0,6 × taille par caractère)
const s={codes:'',codeMode:'letters',pageWidth:9,pageHeight:12,margin:.35,columns:9,swatchWidth:20,swatchHeight:7,gap:2,font:5,fontMin:2.5,lineWidth:.09,lineColor:'#bcbcbc',lineOpacity:1,textColor:'#aaaaaa',textOpacity:1,radius:1,swatchFont:7,swatchStroke:.2,colorOutline:true};
const measure=(code,size)=>({width:size*.6*code.length+size*.15,height:size*1.15});
for(const [sg,min] of [[2.5,12],[2.5,40],[3,100]]){
  const m=processImage(data,W,H,{colors:13,minArea:min,smoothing:.24,fieldSigma:sg});
  assignPalette(m,null);
  const r=check(m,s,measure);
  const bad=r.errors.filter(e=>e.message.startsWith('Caractère')).length;
  const other=r.errors.filter(e=>!e.message.startsWith('Caractère'));
  console.log(`lissage ${sg}, fusion ${min} px²`.padEnd(28),'| sections',m.sections.length,'| lettre placée :',r.labels.size,`(${(100*r.labels.size/m.sections.length).toFixed(0)} %)`,'| sans caractère valide :',bad,'| autres erreurs :',other.length?other.map(e=>e.message).join(' / '):'aucune','| avertissements ΔE :',r.warnings.length);
}
