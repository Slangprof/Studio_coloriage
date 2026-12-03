const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1500,height:2000}});
for(const t of ['print','color']){await p.goto('file:///home/claude/studio/out/l_'+t+'.svg');await p.screenshot({path:'/home/claude/studio/out/l_'+t+'.png'});}
await b.close();})();
