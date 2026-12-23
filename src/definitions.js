function mergeLength(base,supplement){
 if(!Array.isArray(base)||!supplement||typeof supplement!=='object')throw Error('Incomplete dictionary definitions.');
 for(const [index,defs] of Object.entries(supplement)){
  const id=Number(index);
  if(!Number.isInteger(id)||id<0||id>=base.length||!Array.isArray(base[id])||base[id].length||!Array.isArray(defs)||!defs.length)throw Error('Invalid supplemental definition.');
  base[id]=defs;
 }
 return base;
}
// Full-file QA and migration helper.
export function mergeDefinitions(base,supplement){
 if(base.version!==supplement.version)throw Error('Dictionary files are updating. Please try again.');
 for(let length=3;length<=8;length++)mergeLength(base[length],supplement[length]);
 return base;
}
export function mergeDefinitionPack(base,supplement,{version,length,count}){
 if(base?.version!==version||supplement?.version!==version||base?.length!==length||supplement?.length!==length)throw Error('Dictionary files are updating. Please try again.');
 if(!Array.isArray(base.definitions)||base.definitions.length!==count)throw Error('Incomplete dictionary definitions.');
 return mergeLength(base.definitions,supplement.definitions);
}

// At most two parsed word-length packs stay in memory. Duplicate requests
// share one promise, and a failed request can be retried without restarting.
export function createDefinitionLoader(graph,baseURL,{fetcher=globalThis.fetch,limit=2}={}){
 const cache=new Map(),inflight=new Map();
 async function json(file){
  if(!file||!/^[-a-z0-9.]+\.json$/.test(file))throw Error('Missing dictionary pack.');
  const response=await fetcher(new URL('data/'+file,baseURL));
  if(!response.ok)throw Error('Definitions unavailable.');
  return response.json();
 }
 function load(length){
  if(cache.has(length)){const value=cache.get(length);cache.delete(length);cache.set(length,value);return Promise.resolve(value);}
  if(inflight.has(length))return inflight.get(length);
  const files=graph.definitionPacks?.[length],count=graph.graphs?.[length]?.words.length;
  if(!files||!Number.isInteger(count))return Promise.reject(Error('Missing dictionary pack.'));
  const job=Promise.all([json(files.base),json(files.supplement)]).then(([a,b])=>{
   const value=mergeDefinitionPack(a,b,{version:graph.version,length,count});
   cache.set(length,value);
   while(cache.size>limit)cache.delete(cache.keys().next().value);
   return value;
  }).finally(()=>inflight.delete(length));
  inflight.set(length,job);
  return job;
 }
 return {load};
}
