export function database(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('studio-coloriages',1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('projects',{keyPath:'id'});
      request.result.createObjectStore('library');
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export function transaction(db,store,operation,write=false){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(store,write?'readwrite':'readonly');
    const request=operation(tx.objectStore(store));
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error);
    tx.onerror=()=>reject(tx.error);
  });
}
export function fileURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export function download(contents,type,name){
  const url=URL.createObjectURL(contents instanceof Blob?contents:new Blob([contents],{type}));
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download=name;
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function png300(canvas){
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob) throw Error('Le navigateur n’a pas pu produire le PNG.');
  const png=new Uint8Array(await blob.arrayBuffer());
  const chunk=new Uint8Array(21);
  const view=new DataView(chunk.buffer);
  view.setUint32(0,9);
  chunk.set([112,72,89,115],4);
  view.setUint32(8,11811);
  view.setUint32(12,11811);
  chunk[16]=1;
  let crc=-1;
  for(const byte of chunk.slice(4,17)){
    crc^=byte;
    for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  view.setUint32(17,(crc^-1)>>>0);
  const chunks=[png.slice(0,33),chunk];
  const original=new DataView(png.buffer);
  for(let i=33;i<png.length;){
    const end=i+12+original.getUint32(i);
    if(String.fromCharCode(...png.slice(i+4,i+8))!=='pHYs') chunks.push(png.slice(i,end));
    i=end;
  }
  return new Blob(chunks,{type:'image/png'});
}
