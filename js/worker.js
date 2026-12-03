import {prepare,processImage,reviseGeometry} from './engine.js';
self.onmessage=({data:{buffer,width,height,options,preview,model,change}})=>{
  try{
    if(change){
      self.postMessage({result:reviseGeometry(model,change)});
      return;
    }
    const data=new Uint8ClampedArray(buffer);
    if(preview){
      const result=prepare(data,width,height,options);
      self.postMessage({preview:result.buffer,width,height},[result.buffer]);
      return;
    }
    const result=processImage(data,width,height,options,(progress,message)=>self.postMessage({progress,message}));
    self.postMessage({result});
  }catch(error){self.postMessage({error:error.message});}
};
