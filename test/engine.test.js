import {reassignEdgeTransitions} from "../js/edge-transitions.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {processImage,reviseGeometry,prepare,transitionBands} from '../js/engine.js';
import {assignPalette,check,documentSVG,rings} from '../js/document.js';
import {pencils,readPalette,csv} from '../js/color.js';

const colors={A:[32,65,101],B:[204,127,47],C:[131,210,67]};
function fixture(rows,options={}){
  const width=rows[0].length,height=rows.length;
  const data=Uint8ClampedArray.from(rows.flatMap(row=>[...row].flatMap(c=>[...colors[c],255])));
  const model=processImage(data,width,height,{colors:3,minArea:1,smoothing:.24,...options});
  assignPalette(model,null);
  return model;
}
const settings={codes:'',codeMode:'letters',pageWidth:9,pageHeight:12,margin:.35,columns:9,swatchWidth:20,swatchHeight:7,gap:2,font:5,fontMin:2.5,lineWidth:.09,lineColor:'#bcbcbc',lineOpacity:1,textColor:'#aaaaaa',textOpacity:1,radius:1,swatchFont:7,swatchStroke:.2,colorOutline:true};
const measure=()=>({width:1,height:1});

test('quantification déterministe, couleur exacte et composantes disjointes',()=>{
  const model=fixture(['ABBA','ABBA','ABBA']);
  assert.deepEqual(model,fixture(['ABBA','ABBA','ABBA']));
  assert.equal(model.sections.length,3);
  assert.equal(model.sections[0].color,model.sections[2].color);
  assert.equal(model.sections[0].original,'#204165');
  assert.equal(model.sections[1].original,'#cc7f2f');
  assert.deepEqual(model.sections.map(s=>s.area),[3,6,3]);
});

test('trou, îlot, contour partagé et géométrie identique dans les deux documents',()=>{
  const model=fixture(['AAAAAAA','ABBBBBA','ABBBBBA','ABBCBBA','ABBBBBA','ABBBBBA','AAAAAAA']);
  assert.deepEqual(model.sections.map(s=>s.rings),[2,2,1]);
  assert.deepEqual(model.sections.map(s=>s.adjacent.sort()),[[1],[0,2],[1]]);
  assert.equal((model.outline.match(/Z/g)||[]).length,3);
  const report=check(model,settings,measure);
  assert.deepEqual(report.errors,[]);
  const printable=documentSVG(model,settings,report,'print');
  const colored=documentSVG(model,settings,report,'color');
  const geometry=svg=>[...svg.matchAll(/id="section-\d+" fill="[^"]+" d="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(geometry(printable),geometry(colored));
  assert.match(printable,/width="9in" height="12in"/);
  assert.equal((printable.match(/id="section-\d+" fill="#ffffff"/g)||[]).length,3);
  assert.equal((colored.match(/<text /g)||[]).length,3);
});

test('position intérieure concave, rejet d’un déplacement hors section et du texte trop large',()=>{
  const model=fixture(['BAAAA','BAAAA','BAAAA','BBBBA','AAAAA']);
  const r=check(model,settings,measure);
  assert.equal(r.labels.size,2);
  const shape=model.sections[0];shape.manualLabel={x:2.5,y:2.5};
  assert.equal(check(model,settings,measure).labels.has(shape.id),false);
  assert.equal(check(model,settings,()=>({width:1000,height:1000})).labels.size,0);
});

test('élément d’un pixel conservé par défaut et fusion facultative',()=>{
  const image=['AAAA','ABAA','AAAA','AAAA'];
  assert.equal(fixture(image).sections.length,2);
  assert.equal(fixture(image,{minArea:2}).sections.length,1);
});

test('fusions, coupe et lissage recalculent les contours et gardent la couverture',()=>{
  const model=fixture(['AAAB','AAAB','AAAB','AAAB']);
  const merged=reviseGeometry(model,{kind:'merge',id:0,with:[1]});
  assert.equal(merged.sections.length,1);
  assert.equal(merged.sections[0].area,16);
  const split=reviseGeometry(merged,{kind:'split',id:0,points:[{x:1.8,y:.5},{x:1.8,y:3.5}]});
  assert.deepEqual(split.sections.map(s=>s.area),[8,8]);
  assert.deepEqual(check(split,settings,measure).errors,[]);
  const crisp=reviseGeometry(model,{kind:'smooth',smoothing:0});
  assert.deepEqual(crisp.grid,model.grid);
  assert.throws(()=>reviseGeometry(model,{kind:'merge',id:0,with:[]}),/frontière/);
});

test('contacts diagonaux et partitions variées sans erreur de fermeture ni perte d’aire',()=>{
  let seed=314159;
  for(let i=0;i<120;i++){
    const grid=Array.from({length:13},()=>Array.from({length:15},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return 'ABC'[seed%3];
    }).join(''));
    const model=fixture(grid);
    assert.equal(model.sections.reduce((n,s)=>n+s.area,0),195);
    for(const s of model.sections){
      assert.equal(rings(s.path)?.length,s.rings);
      for(const neighbor of s.adjacent) assert(model.sections[neighbor].adjacent.includes(s.id));
    }
    assert.deepEqual(check(model,settings,measure).errors,[]);
    assert.deepEqual(model.grid,reviseGeometry(model,{kind:'smooth',smoothing:0}).grid);
  }
});

test('références fabricant préservées et crayons inactifs exclus',()=>{
  const rows=[['number','name','hex','brand','collection','enabled'],['001','Bleu, « nuit »','#204165','Marque','X','true'],['24','Ocre','#cc7f2f','Marque','X','false']];
  const collection=readPalette(csv(rows),false);
  assert.equal(collection[0].number,'001');
  assert.equal(collection[0].name,'Bleu, « nuit »');
  const model=fixture(['AB','AB']);
  assignPalette(model,collection);
  const report=check(model,settings,measure);
  assert.equal(report.palette.length,1);
  assert.equal(report.palette[0].number,'001');
  assert.match(documentSVG(model,settings,report,'print'),/>001-A<\/text>/);
  assert.throws(()=>pencils([collection[0],collection[0]]),/doublons/);
});

test('aucune double lettre sans stratégie choisie, codes personnalisés uniques',()=>{
  const swatches=Array.from({length:27},()=>({hex:'#204165',name:'Test'}));
  const model={width:27,height:1,swatches,sections:swatches.map((_,i)=>({id:i,area:1,original:'#204165',attributed:i,path:'M'+i+' 0L'+(i+1)+' 0L'+(i+1)+' 1L'+i+' 1Z',rings:1,label:{x:i+.5,y:.5}}))};
  assert.equal(check(model,settings,measure).palette.at(-1).code,'');
  assert.equal(check(model,{...settings,codeMode:'extended'},measure).palette.at(-1).code,'AA');
  assert(check(model,{...settings,codeMode:'custom',codes:'X,X'},measure).errors.some(e=>e.message.includes('codes uniques')));
});

test('prétraitement réversible et composé sur blanc',()=>{
  const pixels=Uint8ClampedArray.from([31,42,53,0,16,32,64,255]);
  assert.deepEqual([...prepare(pixels,2,1,{})],[255,255,255,255,16,32,64,255]);
  assert.deepEqual([...pixels],[31,42,53,0,16,32,64,255]);
});

test('un escalier régulier devient une diagonale commune avec le lissage maximal',()=>{
  const image=Array.from({length:12},(_,y)=>'A'.repeat(y+1)+'B'.repeat(12-y));
  const raw=fixture(image,{smoothing:0});
  const smooth=reviseGeometry(raw,{kind:'smooth',smoothing:.24});
  assert.deepEqual(smooth.grid,raw.grid);
  const a=rings(smooth.sections[0].path)[0];
  const b=rings(smooth.sections[1].path)[0];
  const diagonal=(points)=>points.some(([x,y],i)=>{
    const [nextX,nextY]=points[(i+1)%points.length];
    return Math.abs(nextX-x)>8&&Math.abs(nextX-x)===Math.abs(nextY-y);
  });
  assert(!diagonal(rings(raw.sections[0].path)[0]));
  assert(diagonal(a)&&diagonal(b));
  assert.deepEqual(check(smooth,settings,measure).errors,[]);
});

test('les raccords d’une pente irrégulière ont les mêmes points arrondis des deux côtés',()=>{
  const model=fixture(Array.from({length:12},(_,y)=>{
    const split=2+Math.floor(y/2);
    return 'A'.repeat(split)+'B'.repeat(10-split);
  }));
  const points=section=>rings(section.path)[0]
    .filter(([x,y])=>x>0&&x<model.width&&y>0&&y<model.height)
    .map(point=>point.join(' ')).sort();
  const a=points(model.sections[0]),b=points(model.sections[1]);
  assert(a.some(point=>point.split(' ').some(value=>Number(value)*2%1!==0)));
  assert.deepEqual(a,b);
  assert.deepEqual(check(model,settings,measure).errors,[]);
});

test('un contour circulaire produit des Bézier partagées et conserve son îlot',()=>{
  const rows=Array.from({length:60},(_,y)=>Array.from({length:60},(_,x)=>
    Math.hypot(x-30,y-30)<22?'B':x===1&&y===1?'C':'A').join(''));
  const raw=fixture(rows,{smoothing:0});
  const smooth=reviseGeometry(raw,{kind:'smooth',smoothing:.24});
  assert.deepEqual(smooth.grid,raw.grid);
  assert.deepEqual(smooth.sections.map(s=>[s.id,s.area,s.attributed,s.rings,s.adjacent]),
    raw.sections.map(s=>[s.id,s.area,s.attributed,s.rings,s.adjacent]));
  const count=path=>path.split('C').length-1;
  const [outside,,inside]=smooth.sections;
  assert(count(smooth.outline)>0);
  assert.equal(count(outside.path),count(inside.path));
  assert.equal(count(inside.path),count(smooth.outline));
  const report=check(smooth,settings,measure);
  assert.deepEqual(report.errors,[]);
  for(const mode of ['print','color']){
    const output=documentSVG(smooth,settings,report,mode);
    assert(output.includes('d="'+inside.path+'"'));
  }
});

test('le diagnostic signale une bande intermédiaire sans changer le projet',()=>{
  const create=stripe=>{
    const data=Uint8ClampedArray.from(Array.from({length:11*9},(_,p)=>{
      const x=p%11;
      return [...(x===5?stripe:x<5?[0,0,0]:[255,255,255]),255];
    }).flat());
    return processImage(data,11,9,{colors:3,minArea:1,smoothing:0});
  };
  const model=create([128,128,128]);
  const before=structuredClone(model);
  assert.deepEqual([...transitionBands(model)],[1]);
  assert.deepEqual(model,before);
  assert.equal(transitionBands(create([250,0,0])).size,0);
});

test('la reconstruction des transitions conserve un trait de couleur distincte',()=>{
  const build=stripe=>{
    const width=11,height=9;
    const data=new Uint8ClampedArray(width*height*4);
    const classes=new Uint16Array(width*height);
    for(let i=0;i<classes.length;i++){
      const x=i%width;
      classes[i]=x<5?0:x===5?1:2;
      data.set([...(x<5?[0,0,0]:x===5?stripe:[255,255,255]),255],i*4);
    }
    return {data,classes,width,height};
  };
  const mixed=build([128,128,128]);
  assert.equal(reassignEdgeTransitions(mixed.data,mixed.classes,mixed.width,mixed.height),5);
  const distinct=build([250,10,30]);
  assert.equal(reassignEdgeTransitions(distinct.data,distinct.classes,distinct.width,distinct.height),0);
});
