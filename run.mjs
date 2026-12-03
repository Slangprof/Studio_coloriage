import fs from 'node:fs';
import {processImage} from './js/engine.js';
const {w,h}=JSON.parse(fs.readFileSync('out/size.json'));
const data=new Uint8ClampedArray(fs.readFileSync('out/turban_668x1000.rgba'));
const opts=JSON.parse(process.argv[2]||'{}');
const t=Date.now();
const model=processImage(data,w,h,{colors:26,minArea:1,smoothing:.24,...opts});
const tiny=model.sections.filter(s=>s.area<=4).length;
console.log(JSON.stringify(opts),'sections',model.sections.length,'<=4px²',tiny,'ms',Date.now()-t);
