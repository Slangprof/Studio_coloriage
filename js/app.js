import {transitionBands,mergeSections} from './engine.js';
import {pencils,readPalette,csv,rgb,lab,distance} from './color.js';
import {assignPalette,check,documentSVG} from './document.js';
import {database,transaction,fileURL,download,png300} from './storage.js';

const $=id=>document.getElementById(id);
const fields=['rotation','cropLeft','cropRight','cropTop','cropBottom','brightness','contrast','saturation','denoise','sharpness','sensitivity','preset','colors','minArea','resolution','smoothing','svgFlat','cleanTransitions','paletteMode','codeMode','codes','font','fontMin','textColor','textOpacity','lineColor','lineOpacity','lineWidth','margin','pageWidth','pageHeight','colorOutline','mono','columns','swatchWidth','swatchHeight','radius','gap','swatchFont','swatchStroke','title','exportMode'];
const numeric=new Set(fields.filter(key=>['number','range'].includes($(key).type)).concat('rotation'));
function settings(){
  return Object.fromEntries(fields.map(key=>{
    const field=$(key);
    const value=numeric.has(key)?Math.max(Number(field.min||0) || (field.min?Number(field.min):0),Math.min(Number(field.max||270),Number(field.value))):field.type==='checkbox'?field.checked:field.value;
    return [key,value];
  }));
}
const initial=settings();
const segmentationFields=new Set(fields.slice(0,18));
let project={id:makeId(),original:null,model:null}, collections=[{id:'default',name:'Mes crayons',items:[]}], active='default';
let db, worker, bitmap, preparedURL, saveTimer, pencilIndex=-1, opening=0;
let view='original', selected=[], moving=false, cutting=null, report, history=[], future=[], sort='key';
const metricContext=document.createElement('canvas').getContext('2d');
const metrics=new Map();
const bandCache=new WeakMap();
function measure(code,size){
  const key=code+'\0'+size;
  if(!metrics.has(key)){
    metricContext.font='300 '+size*10+'px Helvetica, Arial, sans-serif';
    const m=metricContext.measureText(code);
    metrics.set(key,{width:Math.max(m.width,2*m.actualBoundingBoxLeft-m.width,2*m.actualBoundingBoxRight-m.width)/10+size*.15,height:Math.max(size,m.actualBoundingBoxAscent/10+m.actualBoundingBoxDescent/10)+size*.15});
  }
  return metrics.get(key);
}
function makeId(){return globalThis.crypto.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2);}
const status=message=>{$('status').textContent=message;};
function action(id,listener,event='click'){
  $(id).addEventListener(event,async e=>{
    try{await listener(e);}catch(error){status(error.message||String(error));}
  });
}
function loadImage(src){
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(Error('Le navigateur ne reconnaît pas cette illustration.'));
    image.src=src;
  });
}
function clearPreview(){
  preparedURL=null;
}
function setFields(values){
  for(const key of fields){
    const value=values?.[key]??initial[key];
    if($(key).type==='checkbox') $(key).checked=Boolean(value);
    else $(key).value=value;
  }
  $('customField').hidden=$('codeMode').value!=='custom';
}
async function importImage(file){
  if(!file) return;
  if(!/\.(svg|webp|jpe?g|png)$/i.test(file.name)) throw Error('Utilisez une image JPEG, PNG, WebP ou SVG.');
  const token=++opening;
  await persist({...project,settings:settings()});
  const original=await fileURL(file);
  const url='data:'+(/\.svg$/i.test(file.name)?'image/svg+xml':/\.png$/i.test(file.name)?'image/png':/\.webp$/i.test(file.name)?'image/webp':'image/jpeg')+original.slice(original.indexOf(';base64,'));
  const image=await loadImage(url);
  if(opening!==token) return;
  stop();
  project={id:makeId(),original:url,model:null};
  bitmap=image;
  $('title').value=file.name.replace(/\.[^.]+$/,'');
  view='original';
  selected=[];moving=false;cutting=null;
  history=[];future=[];
  clearPreview();
  status('Illustration chargée · '+image.naturalWidth+' × '+image.naturalHeight+' px à l’affichage.');
  refresh(); scheduleSave();
}
function raster(s){
  if(!bitmap) throw Error('Importez une illustration.');
  const w=bitmap.naturalWidth,h=bitmap.naturalHeight;
  const x=w*s.cropLeft/100,y=h*s.cropTop/100;
  const cw=w-x-w*s.cropRight/100,ch=h-y-h*s.cropBottom/100;
  const factor=s.resolution/Math.max(cw,ch);
  const rw=Math.max(1,Math.round(cw*factor)),rh=Math.max(1,Math.round(ch*factor));
  const swapped=s.rotation%180!==0;
  const canvas=document.createElement('canvas');
  canvas.width=swapped?rh:rw;
  canvas.height=swapped?rw:rh;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.translate(canvas.width/2,canvas.height/2);
  context.rotate(s.rotation*Math.PI/180);
  context.drawImage(bitmap,x,y,cw,ch,-rw/2,-rh/2,rw,rh);
  return context.getImageData(0,0,canvas.width,canvas.height);
}
function stop(){
  $('smoothNow').disabled=$('rawContours').disabled=false;
  worker?.terminate();
  worker=null;
  $('run').disabled=false;
  $('prepareAutomatic').disabled=!bitmap;
  $('prepare').disabled=false;
  $('cancel').disabled=true;
  $('progress').hidden=true;
}
function svgFlatColors(data,options){
  if(!options.svgFlat) return null;
  if(!data.startsWith('data:image/svg+xml;')) throw Error('Le mode aplats est réservé aux SVG. Décochez-le pour cette image.');
  if(['brightness','contrast','saturation','denoise','sharpness'].some(key=>options[key])) throw Error('Remettez les réglages de prétraitement à zéro pour préserver les aplats du SVG.');
  const bytes=Uint8Array.from(atob(data.split(',')[1]),letter=>letter.charCodeAt(0));
  const xml=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'image/svg+xml');
  if(xml.querySelector('linearGradient, radialGradient, pattern, image, filter, use, foreignObject')) throw Error('Le mode aplats ne prend en charge que les dessins vectoriels aux remplissages unis.');
  const input=[...xml.querySelectorAll('style,[fill],[stroke],[style]')].flatMap(node=>[
    node.localName==='style'?node.textContent:'',
    node.hasAttribute('fill')?'fill:'+node.getAttribute('fill')+';':'',
    node.hasAttribute('stroke')?'stroke:'+node.getAttribute('stroke')+';':'',
    node.getAttribute('style')||''
  ]).join(';');
  const found=new Set(['#ffffff']);
  const probe=document.createElement('canvas').getContext('2d');
  for(const match of input.matchAll(/(?:^|[;{])\s*(?:fill|stroke)\s*:\s*([^;}]+)/gi)){
    const value=match[1].trim();
    if(value==='none') continue;
    if(!CSS.supports('color',value)||/^(transparent|currentcolor|inherit)$/i.test(value)) throw Error('Certaines couleurs du SVG ne peuvent pas être lues comme des aplats unis.');
    probe.clearRect(0,0,1,1);
    probe.fillStyle=value;
    probe.fillRect(0,0,1,1);
    const [r,g,b,a]=probe.getImageData(0,0,1,1).data;
    if(a!==255) throw Error('Le mode aplats demande des remplissages opaques.');
    found.add('#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''));
  }
  if(found.size<2||found.size>options.colors) throw Error('Aplats détectés : '+found.size+'. Ajustez le nombre de couleurs ou désactivez le mode aplats.');
  return [...found];
}
// Lissage des frontières avant le tracé (voir MODIFICATIONS.md).
// La force du lissage est proportionnelle à la résolution : 2,5 à 2 000 px, 1,25 à 1 000 px.
// Mettre fieldSigma à 0 pour retrouver exactement l'ancien comportement.
const cleaning=resolution=>({fieldSigma:Math.max(.8,2.5*({'Débutant':1.4,'Intermédiaire':1.2}[$('preset').value]||1)*Number(resolution)/2000),straighten:Math.max(.5,Number(resolution)/2000),regularize:0,thinLines:0});
function start(preview=false,automatic=false){
  const s=settings();
  if(automatic) s.resolution=Math.min(s.resolution,1200);
  if(!preview) Object.assign(s,cleaning(s.resolution));
  const image=raster(s);
  const sample=automatic?raster({...s,resolution:Math.min(s.resolution,360)}):null;
  const palette=s.paletteMode==='pencils'?current().items:null;
  if(!preview&&!automatic) s.sourceColors=svgFlatColors(project.original??'',s);
  if(!preview&&palette&&!palette.some(item=>item.enabled)) throw Error('Ajoutez et activez au moins un crayon dans le nuancier.');
  stop();
  worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
  $('run').disabled=$('prepareAutomatic').disabled=$('prepare').disabled=$('smoothNow').disabled=$('rawContours').disabled=true;
  $('cancel').disabled=false;
  $('progress').hidden=false;
  $('progress').value=0;
  status(automatic?'Préparation automatique en cours…':preview?'Prétraitement en cours…':'Segmentation en cours…');
  worker.onerror=e=>{stop();status(e.message||'Impossible de démarrer le moteur. Ouvrez le studio depuis un serveur HTTP local.');};
  worker.onmessage=({data})=>{
    if(data.progress!==undefined){$('progress').value=data.progress;status(data.message+' · '+data.progress+' %');}
    if(data.error){stop();status(data.error);}
    if(data.preview){
      preparedURL=previewImage(data.preview,data.width,data.height);
      stop();view='prepared';refresh(false);status('Aperçu du prétraitement.');
    }
    if(data.result){
      stop();
      assignPalette(data.result,palette);
      let merged=data.result,mergedCount=0;
      if(document.getElementById('autoMerge')?.checked){
        // Une zone où aucune lettre ne tient est fusionnée avec sa voisine de couleur la plus proche.
        for(let round=0;round<4;round++){
          const r=check(merged,settings(),measure);
          const bad=merged.sections.filter(x=>!r.labels.has(x.id)).map(x=>x.id);
          if(!bad.length) break;
          mergedCount+=bad.length;
          merged=mergeSections(merged,bad);
          assignPalette(merged,palette);
        }
      }
      data.result=merged;
      project.model=data.result;
      project.segmentation=s;
      if(data.prepared){
        preparedURL=previewImage(data.prepared,data.width,data.height);
        project.automaticPreview=preparedURL;
      }else{
        delete project.automaticPreview;
      }
      selected=[];history=[];future=[];
      view=automatic?'print':'color';
      refresh();scheduleSave();
      status((automatic?'Préparation automatique · ':'')+project.model.sections.length.toLocaleString('fr-CA')+' sections · '+report.palette.length+' couleurs · grille '+data.result.width+' × '+data.result.height+' px'+(mergedCount?' · '+mergedCount.toLocaleString('fr-CA')+' zones sans place pour une lettre fusionnées':'')+(s.cleanTransitions?' · '+data.result.transitionPixels.toLocaleString('fr-CA')+' pixels de transition réattribués.':'.'));
    }
  };
  const buffer=image.data.buffer;
  const sampleData=sample&&{buffer:sample.data.buffer,width:sample.width,height:sample.height};
  const transfer=sampleData?[buffer,sampleData.buffer]:[buffer];
  worker.postMessage({buffer,width:image.width,height:image.height,options:s,preview,automatic,sample:sampleData},transfer);
}
function previewImage(buffer,width,height){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buffer),width,height),0,0);
  return canvas.toDataURL('image/png');
}
function compareSource(src,mode){
  const ns='http://www.w3.org/2000/svg';
  const svgNode=(tag,attributes)=>{
    const node=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attributes)) node.setAttribute(key,String(value));
    return node;
  };
  const {l}=report,{width,height}=project.model;
  const w=width*l.scale,h=height*l.scale;
  const paper=svgNode('svg',{viewBox:'0 0 '+l.w+' '+l.h,role:'img','aria-label':mode==='original'?'Original comparé':'Image prétraitée comparée'});
  const s=mode==='original'?project.segmentation??initial:initial;
  const rotated=s.rotation%180!==0;
  const cw=rotated?h:w,ch=rotated?w:h;
  const fullW=cw*100/(100-s.cropLeft-s.cropRight),fullH=ch*100/(100-s.cropTop-s.cropBottom);
  const group=svgNode('g',{transform:'translate('+(l.x+w/2)+' '+(l.y+h/2)+') rotate('+s.rotation+')'});
  const viewport=svgNode('svg',{x:-cw/2,y:-ch/2,width:cw,height:ch,overflow:'hidden'});
  const illustration=svgNode('image',{href:src,x:-fullW*s.cropLeft/100,y:-fullH*s.cropTop/100,width:fullW,height:fullH,preserveAspectRatio:'none'});
  illustration.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',src);
  viewport.append(illustration);group.append(viewport);paper.append(group);
  return paper;
}
function visibleBands(){
  const model=project.model;
  if(!$('showBands').checked||!model?.grid) return undefined;
  if(!bandCache.has(model)) bandCache.set(model,transitionBands(model));
  return bandCache.get(model);
}
function renderView(){
  const root=$('canvas');
  const sheet=document.createElement('div');
  sheet.className='sheet';
  sheet.style.width=$('zoom').value+'%';
  if(Number($('zoom').value)===100) sheet.style.maxWidth=view==='compare'?'1500px':'960px';
  const previews=view==='compare'?['original',...(preparedURL?['prepared']:[]),'color','print']:[view];
  const names={original:'Original',prepared:'Prétraité',color:'Simulation',print:'Imprimable'};
  for(const mode of previews){
    const figure=document.createElement('figure');
    if(view==='compare'){
      const label=document.createElement('figcaption');label.textContent=names[mode];figure.append(label);
    }
    const src=mode==='original'?project.original:mode==='prepared'?preparedURL:null;
    if(src&&view==='compare'&&project.model&&report?.l.scale>0){
      figure.append(compareSource(src,mode));
    }else if(src){
      const image=new Image();image.alt=names[mode];image.src=src;figure.append(image);
    }else if((mode==='color'||mode==='print')&&project.model&&report){
      figure.insertAdjacentHTML('beforeend',documentSVG(project.model,settings(),report,mode,{interactive:true,selected,bands:visibleBands()}));
    }else{
      const message=document.createElement('div');
      message.className='empty';
      const heading=document.createElement('b');
      heading.textContent=project.original?'Aperçu indisponible':'Importer une illustration';
      message.append(heading,mode==='prepared'?'Lancez l’aperçu du prétraitement.':project.original?'Lancez la segmentation dans la Boîte à outils.':'Vos fichiers sont traités dans ce navigateur.');
      figure.append(message);
    }
    sheet.append(figure);
  }
  const oldX=root.scrollLeft,oldY=root.scrollTop;
  root.replaceChildren(sheet);root.scrollLeft=oldX;root.scrollTop=oldY;
  for(const button of $('modes').querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.view===view));
}
function button(label,listener){
  const node=document.createElement('button');node.textContent=label;node.onclick=listener;return node;
}
function selectSection(id,add=false){
  moving=false;
  cutting=null;
  selected=add?(selected.includes(id)?selected.filter(s=>s!==id):[...selected,id]):[id];
  refresh(false);
}
function renderInspection(){
  const region=project.model?.sections.find(r=>r.id===selected.at(-1));
  $('edit').hidden=!region;
  $('selection').textContent='Sélectionnez une section dans la simulation ou la version imprimable.';
  if(region){
    const row=report.byKey.get(region.attributed);
    const delta=row?Math.sqrt(distance(lab(rgb(region.original)),lab(rgb(row.hex)))):0;
    $('selection').textContent='Section '+region.id+' · '+region.area+' px² · original '+region.original+' · attribution '+(row?.hex??'—')+' · '+(row?.number??'palette automatique')+' · '+(row?.code||'sans code')+' · ΔE76 '+delta.toFixed(1)+(selected.length>1?' · '+selected.length+' sections sélectionnées':'');
    $('assign').replaceChildren(...project.model.swatches.map((item,i)=>new Option([item.number,item.name,item.hex].filter(Boolean).join(' · '),i,false,i===region.attributed)));
    $('localFont').value=region.fontOverride??'';
  }
  $('undo').disabled=!history.length;
  $('redo').disabled=!future.length;
  if(!report){$('validation').textContent='En attente d’une segmentation.';return;}
  const tiny=project.model.sections.filter(r=>r.area<=4).length;
  const invalid=project.model.sections.length-report.labels.size;
  $('validation').textContent=report.errors.length+' erreur(s) bloquante(s) · '+report.warnings.length+' avertissement(s) · '+tiny+' sections de 4 px² ou moins · '+invalid+' sans caractère valide.';
  if(!report.errors.length&&!report.warnings.length) return;
  const issues=document.createElement('ul');issues.className='issue-list';
  for(const issue of [...report.errors,...report.warnings].slice(0,150)){
    const li=document.createElement('li');
    if(issue.id===undefined) li.textContent=issue.message;
    else li.append(button('Section '+issue.id,()=>{if(view!=='print'&&view!=='compare') view='print';selectSection(issue.id);$('canvas').querySelector('[data-region="'+issue.id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});}), ' '+issue.message);
    issues.append(li);
  }
  $('validation').append(issues);
  if(report.errors.length+report.warnings.length>150) $('validation').append(' Les compteurs incluent toutes les sections. Liste limitée aux 150 premiers résultats.');
}
function renderStats(){
  $('stats').replaceChildren();
  if(!report) return;
  const table=document.createElement('table');
  const top=table.createTHead().insertRow();
  for(const [name,key] of [['Code','key'],['Crayon','number'],['Couleur','hex'],['Sections','count'],['Surface','area'],['Part','area']]){
    const th=document.createElement('th');
    th.append(button(name,()=>{sort=key;renderStats();}));top.append(th);
  }
  const body=table.createTBody();
  const field=sort;
  const sorted=[...report.palette].sort((a,b)=>typeof a[field]==='number'?b[field]-a[field]:String(a[field]??'').localeCompare(String(b[field]??''),'fr',{numeric:true}));
  for(const row of sorted){
    const line=body.insertRow();
    for(const item of [row.code||'—',row.number??'—',row.name+' '+row.hex,row.count,row.area,(100*row.area/(project.model.width*project.model.height)).toFixed(2)+' %']) line.insertCell().textContent=item;
    const swatch=document.createElement('span');swatch.className='sample';swatch.style.backgroundColor=row.hex;line.cells[2].prepend(swatch,' ');
  }
  $('stats').append(table);
}
function refresh(recheck=true){
  if(recheck) report=project.model?check(project.model,settings(),measure):null;
  $('prepareAutomatic').disabled=!bitmap||Boolean(worker);
  renderView();renderInspection();renderStats();
  const colors=$('projectColors');
  colors.replaceChildren(...(report?.palette ?? []).map(({code,hex})=>{
    const chip=document.createElement('span');
    chip.textContent=code;
    chip.title=hex;
    chip.style.backgroundColor=hex;
    const [red,green,blue]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
      .map(channel=>channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4);
    chip.style.color=0.2126*red+0.7152*green+0.0722*blue>0.179?'#000':'#fff';
    return chip;
  }));
  colors.hidden=!colors.childElementCount;
}
function current(){return collections.find(c=>c.id===active)??collections[0];}
function renderCollections(){
  $('collections').replaceChildren(...collections.map(c=>new Option(c.name,c.id,false,c.id===active)));
  $('pencilList').replaceChildren();
  current().items.forEach((item,i)=>{
    const div=document.createElement('div');div.className='pencil';
    const checkBox=document.createElement('input');checkBox.type='checkbox';checkBox.checked=item.enabled;checkBox.setAttribute('aria-label','Disponibilité du crayon '+item.number);
    checkBox.onchange=()=>{item.enabled=checkBox.checked;saveLibrary();};
    const sample=document.createElement('span');sample.className='sample';sample.style.backgroundColor=item.hex;
    div.append(checkBox,sample,document.createTextNode(item.number+' '+item.name),button('Modifier',()=>{
      pencilIndex=i;
      for(const [key,value] of Object.entries({number:item.number,pencilName:item.name,brand:item.brand,collectionLabel:item.collection,hex:item.hex})) $(key).value=value;
    }),button('Retirer',()=>{
      current().items.splice(i,1);pencilIndex=-1;renderCollections();saveLibrary();
    }));
    $('pencilList').append(div);
  });
}
async function saveLibrary(){
  if(db) await transaction(db,'library',store=>store.put({collections,active},'collections'),true).catch(e=>status('Nuancier non sauvegardé · '+e.message));
}
function scheduleSave(){
  if(!db||!project.original) return;
  clearTimeout(saveTimer);
  const snapshot={...project,model:project.model?{...project.model}:null,settings:settings()};
  saveTimer=setTimeout(()=>persist(snapshot),300);
}
async function persist(snapshot){
  if(!db||!snapshot.original) return;
  clearTimeout(saveTimer);
  try{
    await transaction(db,'projects',store=>store.put(snapshot),true);
    await renderProjects();
  }catch(e){status('Sauvegarde locale indisponible · '+e.message);}
}
async function renderProjects(){
  const items=await transaction(db,'projects',store=>store.getAll());
  $('projects').replaceChildren(new Option('Projets locaux',''),...items.map(item=>new Option(item.settings.title,item.id,false,item.id===project.id)));
}
async function openProject(data,{copy=false}={}){
  if(!data||!/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(data.original)) throw Error('Le JSON ne contient pas une illustration de projet valide.');
  const token=++opening;
  const image=await loadImage(data.original);
  if(opening!==token) return;
  if(data.model){
    const m=data.model;
    if(!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width<1||m.height<1||m.width>2400||m.height>2400||!Array.isArray(m.sections)||!m.sections.length||!Array.isArray(m.palette)||!Array.isArray(m.swatches)||typeof m.outline!=='string'||!/^[MLCZ0-9 .-]+$/.test(m.outline)) throw Error('Structure de segmentation invalide.');
    if(m.sections.some(r=>!Number.isInteger(r.id)||!Number.isFinite(r.area)||!Number.isFinite(r.label?.x)||!Number.isFinite(r.label?.y)||!/^#[0-9a-f]{6}$/i.test(r.original)||!m.swatches[r.attributed])) throw Error('Sections de projet invalides.');
    if(m.sections.some(r=>(r.manualLabel&&(!Number.isFinite(r.manualLabel.x)||!Number.isFinite(r.manualLabel.y)))||
      (r.fontOverride!==undefined&&(!Number.isFinite(r.fontOverride)||r.fontOverride<.5||r.fontOverride>30)))) throw Error('Caractères du projet invalides.');
    if(m.grid&&(!Array.isArray(m.grid)||m.grid.length%2!==0||m.grid.length>2*m.width*m.height||!Number.isFinite(m.smoothing)||m.smoothing<0||m.smoothing>.24))
      throw Error('Grille de projet invalide.');
    if(m.swatches.some(w=>!/^#[0-9a-f]{6}$/i.test(w.hex)||(w.number&&!Array.isArray(w.lab)))) throw Error('Nuancier du projet invalide.');
  }
  stop();clearPreview();
  project={id:copy?makeId():data.id,original:data.original,model:data.model??null,segmentation:data.segmentation};
  if(typeof data.automaticPreview==='string'&&data.automaticPreview.length<12_000_000&&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.automaticPreview)){
    preparedURL=project.automaticPreview=data.automaticPreview;
  }
  bitmap=image;selected=[];moving=false;cutting=null;history=[];future=[];
  setFields(data.settings);
  view=project.model?'color':'original';
  refresh();scheduleSave();status('Projet ouvert.');
}
function edit(change){
  if(!project.model) return;
  const snapshot=project.model;
  const altered=structuredClone({sections:snapshot.sections,swatches:snapshot.swatches});
  change(altered);
  history.push(snapshot);
  if(history.length>30) history.shift();
  future=[];
  project.model={...snapshot,...altered};
  refresh();scheduleSave();
}
function restore(from,to){
  if(!from.length) return;
  to.push(project.model);
  project.model=from.pop();
  selected=[];
  refresh();scheduleSave();
}
function exportSource(mode = settings().exportMode){
  if(!project.model) throw Error('Segmentez une illustration avant l’exportation.');
  const s=settings();
  const draft=document.getElementById('draft')?.checked;
  const issues=(mode==='color'||draft)?report.errors.filter(e=>!e.message.startsWith('Caractère hors section')):report.errors;
  if(issues.length) throw Error('Exportation bloquée · '+issues.length+' erreur(s). Consultez la validation.');
  return {s,mode,source:documentSVG(project.model,s,report,mode,{mono:s.mono}),name:(s.title.trim()||'coloriage').replace(/[\\/:*?"<>|]/g,'-')+'-'+mode};
}
action('image',e=>{const file=e.target.files[0];e.target.value='';return importImage(file);},'change');
for(const event of ['dragover','dragleave','drop']) action('drop',e=>{
  e.preventDefault();
  $('drop').classList.toggle('drag',event==='dragover');
  if(event==='drop') return importImage(e.dataTransfer.files[0]);
},event);
action('prepareAutomatic',()=>start(false,true));
action('run',()=>start());
action('prepare',()=>start(true));
action('cancel',()=>{stop();status('Traitement interrompu.');});
action('aboutOpen',()=>$('about-dialog').showModal());
action('projectMenu',event=>{
  const target=event.target.closest('[data-project-action]');
  if(!target) return;
  $(target.dataset.projectAction).click();
  $('projectMenu').open=false;
});
document.addEventListener('click',event=>{
  for(const menu of document.querySelectorAll('.project-menu[open], .extra-views[open]')){
    if(!menu.contains(event.target)) menu.open=false;
  }
});
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape') return;
  const menu=document.querySelector('.project-menu[open], .extra-views[open]');
  if(menu){
    menu.open=false;
    menu.querySelector('summary').focus();
  }
});
action('modes',e=>{if(e.target.dataset.view){view=e.target.dataset.view;renderView();e.target.closest('details')?.removeAttribute('open');}},'click');
action('showBands',()=>{
  const bands=visibleBands();
  if(bands){
    if(view!=='print'&&view!=='compare') view='print';
    status(bands.size+' bandes suspectes surlignées en orange. Le projet est intact.');
  }
  renderView();
},'change');
action('zoom',renderView,'input');
action('canvas',e=>{
  const path=e.target.closest('[data-region]');
  if(!path) return;
  const id=Number(path.dataset.region);
  if((moving&&selected.includes(id))||cutting){
    const group=path.parentElement;
    const matrix=group.getScreenCTM();
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    if(cutting){
      cutting.points.push({x:point.x,y:point.y});
      if(cutting.points.length<2){status('Cliquez pour placer le deuxième point de la droite.');return;}
      const change=cutting;
      cutting=null;
      return geometryEdit(change);
    }
    moving=false;
    edit(snapshot=>{snapshot.sections.find(r=>r.id===id).manualLabel={x:point.x,y:point.y};});
    status('Position du caractère mise à jour.');
  }else selectSection(id,e.shiftKey||$('multi').checked);
});
function geometryEdit(change){
  if(!project.model?.grid) throw Error('Segmentez l’illustration pour obtenir une grille modifiable.');
  if(worker) throw Error('Un traitement est déjà en cours.');
  const snapshot=project.model;
  worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
  $('run').disabled=$('prepareAutomatic').disabled=$('prepare').disabled=$('smoothNow').disabled=$('rawContours').disabled=true;
  $('cancel').disabled=false;
  status('Reconstruction des frontières partagées…');
  worker.onmessage=({data})=>{
    stop();
    if(data.error){status(data.error);return;}
    history.push(snapshot);
    if(history.length>30) history.shift();
    future=[];
    project.model=data.result;
    selected=[];
    if(view!=='print'&&view!=='compare') view='color';
    refresh();scheduleSave();
    status(project.model.sections.length+' sections · correction géométrique appliquée.');
  };
  worker.onerror=e=>{stop();status(e.message||'La correction géométrique a échoué.');};
  worker.postMessage({model:snapshot,change});
}
action('smoothNow',()=>geometryEdit({kind:'smooth',smoothing:settings().smoothing}));
action('rawContours',()=>geometryEdit({kind:'smooth',smoothing:0}));
action('merge',()=>geometryEdit({kind:'merge',id:selected.at(-1),with:selected.slice(0,-1)}));
action('split',()=>{
  if(selected.length!==1) throw Error('Sélectionnez une seule section pour la couper.');
  moving=false;
  cutting={kind:'split',id:selected[0],points:[]};
  status('Cliquez deux points dans l’illustration pour définir la droite de coupe.');
});
action('moveLabel',()=>{cutting=null;moving=true;status('Cliquez à l’intérieur d’une section sélectionnée pour déplacer son caractère.');});
action('recolor',()=>{
  const key=Number($('assign').value), old=project.model.sections.find(r=>r.id===selected.at(-1)).attributed;
  edit(snapshot=>{
    for(const region of snapshot.sections) if($('replace').checked?region.attributed===old:selected.includes(region.id)) region.attributed=key;
  });
});
action('applyFont',()=>{
  const value=$('localFont').value;
  if(value&&!$('localFont').checkValidity()) throw Error('La taille locale doit être comprise entre 0,5 et 30 points.');
  edit(snapshot=>{
    for(const r of snapshot.sections) if(selected.includes(r.id)) {
      if(value) r.fontOverride=Number(value);
      else delete r.fontOverride;
    }
  });
});
action('undo',()=>restore(history,future));
action('redo',()=>restore(future,history));
action('collections',()=>{active=$('collections').value;pencilIndex=-1;renderCollections();saveLibrary();},'change');
action('addCollection',()=>{
  const name=$('collectionName').value.trim();
  if(!name) throw Error('Saisissez un nom de collection.');
  active=makeId();collections.push({id:active,name,items:[]});pencilIndex=-1;
  $('collectionName').value='';renderCollections();saveLibrary();
});
action('pencilForm',e=>{
  e.preventDefault();
  const item={number:$('number').value,name:$('pencilName').value,brand:$('brand').value,collection:$('collectionLabel').value,hex:$('hex').value};
  const items=[...current().items];
  if(pencilIndex>=0){item.enabled=items[pencilIndex].enabled;items[pencilIndex]=item;}
  else items.push(item);
  current().items=pencils(items);pencilIndex=-1;e.target.reset();renderCollections();saveLibrary();
},'submit');
action('paletteFile',async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file) return;
  const items=readPalette(await file.text(),/\.json$/i.test(file.name));
  active=makeId();collections.push({id:active,name:file.name.replace(/\.[^.]+$/,''),items});
  pencilIndex=-1;renderCollections();saveLibrary();status(items.length+' crayons importés.');
},'change');
action('applyPalette',()=>{
  if(!project.model) throw Error('Segmentez une illustration avant d’appliquer le nuancier.');
  edit(snapshot=>{
    const model={...snapshot,palette:project.model.palette};
    assignPalette(model,$('paletteMode').value==='pencils'?current().items:null);
    snapshot.swatches=model.swatches;
  });
});
action('paletteJSON',()=>download(JSON.stringify(current().items,null,2),'application/json','nuancier.json'));
action('paletteCSV',()=>{
  const keys=['number','name','hex','brand','collection','enabled'];
  download(csv([keys,...current().items.map(item=>keys.map(key=>item[key]))]),'text/csv;charset=utf-8','nuancier.csv');
});
action('statsCSV',()=>{
  if(!report) throw Error('Aucune statistique à exporter.');
  download(csv([['Code','Crayon','Nom','HEX','Sections','Surface px²','Pourcentage'],...report.palette.map(r=>[r.code,r.number,r.name,r.hex,r.count,r.area,(r.area*100/(project.model.width*project.model.height)).toFixed(4)])]),'text/csv;charset=utf-8','statistiques.csv');
});
action('svg',()=>{
  const {source,name}=exportSource();download(source,'image/svg+xml',name+'.svg');
});
action('png',async()=>{
  const {s,source,name}=exportSource();
  const canvas=document.createElement('canvas');canvas.width=Math.round(s.pageWidth*300);canvas.height=Math.round(s.pageHeight*300);
  if(canvas.width*canvas.height>16777216) throw Error('Ce format dépasse la limite de sécurité du canevas à 300 ppp. Utilisez le SVG ou l’impression PDF.');
  const url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}));
  try{
    const image=await loadImage(url);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    download(await png300(canvas),'image/png',name+'.png');
  }finally{URL.revokeObjectURL(url);}
});
function printProject(mode){
  const {s,source}=exportSource(mode);
  const tab=window.open('','_blank');
  if(!tab) throw Error('Autorisez les fenêtres surgissantes pour ouvrir l’aperçu d’impression.');
  tab.opener=null;
  tab.document.write('<!doctype html><html lang="fr"><title>Aperçu d’impression</title><style>@page{size:'+s.pageWidth+'in '+s.pageHeight+'in;margin:0}body{margin:0}svg{display:block;print-color-adjust:exact;-webkit-print-color-adjust:exact}</style>'+source);
  tab.document.close();tab.focus();tab.print();
  status('Dans le dialogue d’impression, vérifiez le format du papier et choisissez une échelle de 100 %.');
}
action('pdf',()=>printProject());
action('printColoring',()=>{
  $('projectMenu').open=false;
  printProject('print');
});

action('saveProject',()=>{
  if(!project.original) throw Error('Importez une illustration avant d’exporter le projet.');
  download(JSON.stringify({version:1,...project,settings:settings()}),'application/json','coloriage-projet.json');
});
action('projectFile',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file) return;
  const data=JSON.parse(await file.text());
  await persist({...project,settings:settings()});
  return openProject(data,{copy:true});
},'change');
action('projects',async e=>{
  const id=e.target.value;
  if(!id||!db||id===project.id) return;
  await persist({...project,settings:settings()});
  const data=await transaction(db,'projects',store=>store.get(id));
  return openProject(data);
},'change');
action('new',async()=>{
  opening++;
  stop();clearPreview();await persist({...project,settings:settings()});
  project={id:makeId(),original:null,model:null};
  bitmap=null;view='original';selected=[];moving=false;cutting=null;history=[];future=[];setFields(initial);
  if(db) await renderProjects();
  refresh();status('Nouveau projet. Importez une illustration.');
});
const presets={'Débutant':[6,800,2000],'Intermédiaire':[9,250,2000],'Avancé':[13,40,2000]};
for(const key of fields) action(key,()=>{
  if(key==='preset'&&presets[$('preset').value]){
    const [colors,minArea,resolution]=presets[$('preset').value];
    $('colors').value=colors;$('minArea').value=minArea;$('resolution').value=resolution;
  }else if(segmentationFields.has(key)) $('preset').value='Personnalisé';
  $('customField').hidden=$('codeMode').value!=='custom';
  if(segmentationFields.has(key)){
    if(key!=='smoothing') clearPreview();
    if(project.model) status('Relancez la segmentation pour appliquer les réglages d’image au résultat.');
    refresh(false);
  }else refresh();
  scheduleSave();
},'change');

renderCollections();refresh();
database().then(async result=>{
  db=result;
  const saved=await transaction(db,'library',store=>store.get('collections'));
  if(saved){collections=saved.collections;active=saved.active;renderCollections();}
  await renderProjects();
}).catch(()=>status('Le stockage local est indisponible. L’export JSON reste accessible.'));
