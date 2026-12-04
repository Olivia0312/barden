// A background save must not capture an edit that will later be rolled back.
// Serialize explicit edits, snapshot only the fields they own, and let autosaves
// wait until the final committed (or restored) state is available.
export function createStateWrites({getState,save}){
  let pending=Promise.resolve(),edits=0;
  const locate=(state,path)=>{const parts=path.split('.'),key=parts.pop();return [parts.reduce((value,key)=>value[key],state),key];};
  function persist(){return edits?pending.catch(()=>{}).then(persist):save(getState());}
  function change(paths,apply,writer=save){
    edits++;
    const job=pending.catch(()=>{}).then(async()=>{
      const state=getState(),before=[];
      try{for(const path of paths){const [parent,key]=locate(state,path);before.push({path,present:Object.hasOwn(parent,key),value:structuredClone(parent[key])});}const result=await apply(state);await writer(state);return result;}
      catch(error){for(const entry of before){const [parent,key]=locate(state,entry.path);if(entry.present)parent[key]=entry.value;else delete parent[key];}throw error;}
      finally{edits--;}
    });
    pending=job;return job;
  }
  return {persist,change,get busy(){return edits>0;}};
}
