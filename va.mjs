import fs from 'node:fs';
import {processImage,mergeSections} from './js/engine.js';
import {assignPalette,check} from './js/document.js';
const W=1500,H=2000;const data=new Uint8ClampedArray(fs.readFileSync('out/eiffel.rgba'));
const s={codes:'',codeMode:'letters',pageWidth:9,pageHeight:12,margin:.35,columns:9,swatchWidth:20,swatchHeight:7,gap:2,font:5,fontMin:2.5,lineWidth:.09,lineColor:'#bcbcbc',lineOpacity:1,textColor:'#aaaaaa',textOpacity:1,radius:1,swatchFont:7,swatchStroke:.2,colorOutline:true};
const measure=(c,z)=>({width:z*.6*c.length+z*.15,height:z*1.15});
for(const st of [0,1]){
 const m=processImage(data,W,H,{colors:13,minArea:40,smoothing:.24,fieldSigma:2.5,straighten:st,regularize:0,thinLines:0});
 assignPalette(m,null);
 console.log('straighten',st,check(m,s,measure).errors.filter(e=>!e.message.startsWith('Caractère')).map(e=>e.message));
}
