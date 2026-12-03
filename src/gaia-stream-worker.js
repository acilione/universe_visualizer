import {createDr4Stream} from './gaia-dr4-stream.js';
let stream,revision=0;
self.onmessage=async({data})=>{
  try {
    if(data.type==='init'){
      stream?.dispose();
      revision=data.revision;
      const base=new URL(import.meta.env.BASE_URL+'catalog/gaia-dr4/',self.location.origin);
      stream=createDr4Stream({base,maxSources:data.options.maxSources,
        onUpdate:update=>self.postMessage({type:'update',update,revision})});
    } else if(data.type==='budget'){
      revision=data.revision;
      await stream?.setBudget(data.options.maxSources);
    } else if(data.type==='view') await stream?.setView(data.view);
    else if(data.type==='retry') await stream?.retry();
    else if(data.type==='import') await stream?.importField(data.file);
  } catch(error){self.postMessage({type:'error',error:error.message,revision});}
};
