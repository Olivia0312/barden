// A temporary DOM book bridges the shelf and the full-screen reader. No canvas,
// screenshots of book contents, or persistent resources are needed for this motion.
export function createBookOpening({book,source,container,host=document.querySelector('#app'),color='#38594b',ink='#f5ebd7',paper='#f7f2e8'}){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const animated=!!container&&!document.hidden&&!reduced.matches&&typeof Element.prototype.animate==='function';
  let stage,hero,cover,leaf,veil,sourceNode,originalVisibility,entered=false,cancelled=false,fast=false,openedRoot,openReader;
  let releaseReady=()=>{},finished=false;
  const animations=new Set(),abort=new AbortController(),previousInert=host?.inert;
  const make=(className,parent)=>{const node=document.createElement('div');node.className=className;parent?.append(node);return node;};
  const motion=(node,frames,options)=>{
    if(cancelled||fast)return Promise.resolve();
    const animation=node.animate(frames,{fill:'forwards',...options});animations.add(animation);
    return animation.finished.catch(()=>{});
  };
  const enter=()=>{
    if(entered||cancelled)return;
    entered=true;openedRoot=openReader();
    if(stage&&openedRoot){
      const bg=getComputedStyle(openedRoot).getPropertyValue('--reading-bg').trim();
      stage.style.setProperty('--opening-paper',bg||'#f7f2e8');
    }
  };
  const ready=()=>new Promise(resolve=>{
    if(!openedRoot||openedRoot.dataset.ready==='true'||fast||cancelled){resolve();return;}
    let timer;
    const done=()=>{clearTimeout(timer);observer.disconnect();releaseReady=()=>{};resolve();};
    const observer=new MutationObserver(()=>{if(openedRoot.dataset.ready==='true')done();});
    observer.observe(openedRoot,{attributes:true,attributeFilter:['data-ready']});
    // A slow EPUB image must never trap the reader behind a decorative transition.
    timer=setTimeout(done,650);releaseReady=done;
  });
  const skip=()=>{fast=true;for(const animation of animations)animation.cancel();releaseReady();};
  const cleanup=()=>{
    if(finished)return;finished=true;abort.abort();releaseReady();
    for(const animation of animations)animation.cancel();animations.clear();
    stage?.remove();
    if(sourceNode)sourceNode.style.visibility=originalVisibility;
    if(host)host.inert=previousInert;
  };
  return {
    animated,
    cancel(){if(finished)return;cancelled=true;skip();cleanup();},
    async run(onOpen){
      openReader=onOpen;
      try{
        if(!animated){enter();return openedRoot;}
        const bounds=container.getBoundingClientRect(),borderRadius=getComputedStyle(container).borderRadius;
        sourceNode=source?.matches?.('.spine')?source:source?.querySelector?.('.shelf-cover,.library-cover,.book-result-cover,img');
        const origin=sourceNode?.getBoundingClientRect();
        const sourceImage=sourceNode?.matches?.('img')?sourceNode:sourceNode?.querySelector('img');
        const aspect=sourceImage?.naturalWidth?Math.min(1.8,Math.max(1.15,sourceImage.naturalHeight/sourceImage.naturalWidth)):1.47;
        const width=Math.min(238,bounds.width*.58,bounds.height*.48/aspect),height=width*aspect;
        const x=(bounds.width-width)/2,y=(bounds.height-height)/2;
        stage=make('book-opening');stage.setAttribute('aria-hidden','true');stage.dataset.phase='lift';
        Object.assign(stage.style,{left:bounds.left+'px',top:bounds.top+'px',width:bounds.width+'px',height:bounds.height+'px',borderRadius});
        stage.style.setProperty('--opening-paper',paper);stage.style.setProperty('--opening-cover',color);stage.style.setProperty('--opening-ink',ink);
        veil=make('book-opening-veil',stage);hero=make('book-opening-book',stage);
        Object.assign(hero.style,{width:bounds.width+'px',height:bounds.height+'px'});
        leaf=make('book-opening-leaf',hero);
        cover=make('book-opening-cover',hero);
        const front=make('book-opening-front',cover);make('book-opening-back',cover);
        if(book.cover){
          const img=document.createElement('img');img.src=book.cover;img.alt='';img.draggable=false;
          img.addEventListener('error',()=>{img.remove();front.classList.add('is-fallback');},{once:true,signal:abort.signal});
          front.append(img);
        }else front.classList.add('is-fallback');
        const title=make('book-opening-title',front);title.textContent=book.title;
        const author=make('book-opening-author',front);author.textContent=book.author||'';
        // The container is always reader-sized. Transform-only scaling avoids layout
        // work on every frame, including during the cover's hinged turn.
        const pose=(px,py,w,h)=>`translate3d(${px}px,${py}px,0) scale(${w/bounds.width},${h/bounds.height})`;
        const visible=origin&&origin.width>0&&origin.height>0&&origin.bottom>bounds.top&&origin.top<bounds.bottom;
        const start=visible?pose(origin.left-bounds.left,origin.top-bounds.top,origin.width,origin.height):pose(x+width*.12,y+height*.12,width*.76,height*.76);
        const lifted=pose(x,y,width,height),full=pose(0,0,bounds.width,bounds.height);
        hero.style.transform=start;
        document.body.append(stage);
        if(sourceNode){originalVisibility=sourceNode.style.visibility;sourceNode.style.visibility='hidden';}
        if(host)host.inert=true;
        // A second tap skips the flourish; it cannot accidentally turn a page.
        stage.addEventListener('pointerdown',event=>{event.preventDefault();skip();},{signal:abort.signal});
        document.addEventListener('keydown',event=>{
          if(['Escape','Enter',' ','Tab'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();skip();}
        },{capture:true,signal:abort.signal});
        document.addEventListener('visibilitychange',()=>{if(document.hidden)skip();},{signal:abort.signal});
        window.addEventListener('resize',skip,{signal:abort.signal});
        window.visualViewport?.addEventListener('resize',skip,{signal:abort.signal});
        reduced.addEventListener('change',skip,{signal:abort.signal});
        await Promise.all([
          motion(hero,[{transform:start,opacity:visible?1:0},{transform:lifted,opacity:1}],{duration:340,easing:'cubic-bezier(.2,.75,.2,1)'}),
          motion(veil,[{opacity:0},{opacity:1}],{duration:340,easing:'ease-out'})
        ]);
        if(cancelled)return;
        enter();await ready();if(cancelled||fast)return openedRoot;
        stage.dataset.phase='open';
        await Promise.all([
          motion(hero,[{transform:lifted},{transform:full}],{duration:580,easing:'cubic-bezier(.22,.68,.18,1)'}),
          motion(cover,[{transform:'rotateY(0deg)',opacity:1},{transform:'rotateY(-110deg)',opacity:1,offset:.72},{transform:'rotateY(-155deg)',opacity:0}],{duration:540,delay:25,easing:'cubic-bezier(.25,.55,.2,1)'}),
          motion(leaf,[{transform:'rotateY(0deg)',opacity:1},{transform:'rotateY(-85deg)',opacity:.9,offset:.65},{transform:'rotateY(-145deg)',opacity:0}],{duration:510,delay:80,easing:'cubic-bezier(.25,.55,.2,1)'}),
          motion(veil,[{opacity:1},{opacity:0}],{duration:210,delay:80,easing:'ease-out'})
        ]);
        return openedRoot;
      }finally{cleanup();}
    }
  };
}
