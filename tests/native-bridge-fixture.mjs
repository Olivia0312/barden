// Simulated native bridge: verifies UI/packaging without using any real account.
export function installNativeFixture({epub}){
  window.CapacitorCustomPlatform={name:'ios'};
  const photo='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=';
  const state=window.nativeFixture={calls:[],bookConnected:false,musicConnected:false,shared:0,delayDownload:false,cancelled:[],expireBook:false};
  const originalAudio=window.Audio;window.testMedia=[];window.Audio=function(...args){const el=new originalAudio(...args);window.testMedia.push(el);return el;};
  const error=(code,message)=>Object.assign(Error(message),{code});
  const user={id:'1',name:'手机测试读者'};
  window.Capacitor={isNativePlatform:()=>true,
    PluginHeaders:[{name:'BardenSources',methods:['request','cancel','shareLoginQR','accountRequest','shareBackup'].map(name=>({name,rtype:'promise'}))}],
    async nativePromise(plugin,method,options){
      if(plugin!=='BardenSources')throw Error('Unexpected plugin');
      if(method==='cancel'){state.cancelled.push(options.requestId);return {};}
      if(method==='accountRequest')return {enabled:false,user:null,server:''};
      if(method==='shareBackup')return {completed:true};
      if(method==='shareLoginQR'){state.shared++;return {};}
      const {provider,action,data,requestId}=options;
      state.calls.push({provider,action,requestId});
      if(provider==='books'){
        if(action==='status')return {connected:state.bookConnected,host:'z-lib.gd',canConnect:true};
        if(action==='connect'){state.bookConnected=true;return {connected:true};}
        if(action==='disconnect'){state.bookConnected=false;return {connected:false};}
        if(state.expireBook)throw error('source_auth','书源登录已失效，请重新连接。');
        if(action==='search')return {books:[
          {key:'123:abc',sourceId:'zlibrary:123:abc',title:'手机在线图文样本',author:'测试作者',extension:'epub',cover:'/api/books/cover?key=123%3Aabc'},
          {key:'456:def',sourceId:'zlibrary:456:def',title:'取消下载样本',author:'测试作者',extension:'txt',cover:''}],page:1,hasMore:false};
        if(action==='cover')return {base64:photo,mime:'image/png'};
        if(action==='download'){
          if(state.delayDownload)await new Promise(resolve=>setTimeout(resolve,700));
          if(data.key==='123:abc')return {base64:epub,extension:'epub',mime:'application/epub+zip'};
          return {base64:btoa('chapter 1\nThis download must be cancelled.'),extension:'txt',mime:'text/plain'};
        }
      }else{
        if(action==='status'||action==='verify')return {connected:state.musicConnected,user:state.musicConnected?user:null};
        if(action==='qr')return {image:'data:image/png;base64,'+photo,status:'waiting'};
        if(action==='check'){state.musicConnected=true;return {connected:true,user};}
        if(action==='playlists')return {items:[{id:'1',name:'手机午后歌单',count:1,cover:''}],more:false};
        if(action==='tracks')return {items:[{id:'2',name:'手机测试曲',artist:'测试作者',cover:''}],more:false};
        if(action==='play')return {url:'https://m7.music.126.net/native-fixture.wav'};
        if(action==='disconnect'){state.musicConnected=false;return {connected:false};}
      }
      throw Error('Unexpected native action '+provider+'/'+action);
    }};
}
