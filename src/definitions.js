export function mergeDefinitions(base,supplement){
 if(base.version!==supplement.version)throw Error('Dictionary files are updating. Please try again.');
 for(let length=3;length<=8;length++){
  if(!Array.isArray(base[length])||!supplement[length])throw Error('Incomplete dictionary definitions.');
  for(const [index,defs] of Object.entries(supplement[length])){
   const id=Number(index);
   if(!Number.isInteger(id)||id<0||id>=base[length].length||base[length][id].length||!Array.isArray(defs)||!defs.length)throw Error('Invalid supplemental definition.');
   base[length][id]=defs;
  }
 }
 return base;
}
