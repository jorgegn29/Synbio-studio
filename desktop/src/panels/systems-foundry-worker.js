importScripts('cellforge-core.js','simulation-studio-core.js','systems-foundry-core.js');
self.onmessage=event=>{try{self.postMessage({output:SystemsFoundryCore.evaluate(event.data.node,event.data.inputs)});}catch(error){self.postMessage({error:error.message});}};
