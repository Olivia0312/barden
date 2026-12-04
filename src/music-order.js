export const MUSIC_MODES={sequence:'顺序播放',shuffle:'随机播放',repeat:'单曲循环'};
export class MusicOrder{
  constructor(mode='sequence',random=Math.random){this.mode=Object.hasOwn(MUSIC_MODES,mode)?mode:'sequence';this.random=random;this.items=[];this.index=-1;this.history=[];this.cursor=-1;this.bag=[];}
  reset(items,id){this.items=items.filter((v,i,a)=>a.findIndex(s=>s.id===v.id)===i);this.index=this.items.findIndex(s=>s.id===id);this.history=this.index<0?[]:[id];this.cursor=this.history.length-1;this.bag=[];}
  setMode(mode){if(!Object.hasOwn(MUSIC_MODES,mode))return;this.mode=mode;this.history=this.index<0?[]:[this.items[this.index].id];this.cursor=this.history.length-1;this.bag=[];}
  extend(items){const additions=items.filter(v=>!this.items.some(s=>s.id===v.id));this.items.push(...additions);if(this.bag.length)this.bag.push(...additions.map(s=>s.id));}
  get canPrevious(){return this.mode==='shuffle'?this.cursor>0:this.index>0;}
  get canNext(){return this.mode==='shuffle'?this.items.length>1:this.index>=0&&this.index<this.items.length-1;}
  move(delta,{ended=false}={}){
    if(this.index<0)return null;
    if(ended&&this.mode==='repeat')return this.items[this.index];
    if(this.mode!=='shuffle'){const index=this.index+delta;if(index<0||index>=this.items.length)return null;this.index=index;return this.items[index];}
    if(delta<0){if(this.cursor<=0)return null;this.cursor--;}
    else if(this.cursor<this.history.length-1)this.cursor++;
    else{
      if(this.items.length<2)return null;
      if(!this.bag.length)this.bag=this.items.filter(s=>s.id!==this.items[this.index].id).map(s=>s.id);
      const position=Math.min(this.bag.length-1,Math.floor(this.random()*this.bag.length)),[id]=this.bag.splice(position,1);
      this.history.push(id);this.cursor++;
    }
    this.index=this.items.findIndex(s=>s.id===this.history[this.cursor]);return this.items[this.index];
  }
}
