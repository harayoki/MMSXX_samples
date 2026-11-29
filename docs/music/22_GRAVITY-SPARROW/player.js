(async()=>{
  const E=MMSXX.sound;
  const root=document.getElementById('gravity-player');
  const status=document.querySelector('[data-music-status]');
  const textarea=document.getElementById('gravity-src');
  const tabs=[...document.querySelectorAll('[data-variant]')];
  const files={title:'1-title.mml',start:'2-stage-start.mml',stage:'3-puzzle-stage.mml',clear:'4-stage-clear.mml',boss:'6-boss.mml',ending:'5-ending.mml'};
  const sources={};
  const requested=new URLSearchParams(location.search).get('tab');
  const requestedKey=/^\d+$/.test(requested??'')?tabs[Number(requested)]?.dataset.variant:requested;
  let current=Object.hasOwn(files,requestedKey)?requestedKey:'title',player,editor;
  const report=e=>{status.textContent='PLAYERエラー: '+(e?.message||String(e));console.error(e)};
  function render(){
    for(const t of tabs){const selected=t.dataset.variant===current;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;}
    root.setAttribute('aria-labelledby','tab-'+current);
  }
  function select(key){
    if(!Object.hasOwn(files,key)||key===current)return;
    current=key;render();
    const url=new URL(location.href);url.searchParams.set('tab',key);history.replaceState(history.state,'',url);
    if(!player||!editor)return;
    try{player.stop();editor.setValue(sources[key]);player.setMML(MusicPage.splitMML(sources[key]));status.textContent='';}catch(e){report(e)}
  }
  for(const t of tabs){
    t.addEventListener('click',()=>select(t.dataset.variant));
    t.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();
      const i=tabs.indexOf(t);const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
      tabs[n].focus();select(tabs[n].dataset.variant);
    });
  }
  render();
  try{
    await Promise.all(Object.entries(files).map(async([k,f])=>{const r=await fetch(MusicAssets.song(f));if(!r.ok)throw Error(f+' HTTP '+r.status);sources[k]=await r.text()}));
    player=E.player.mount(root,{audio:new E.ChipTuneSound(null,{spatial:'stereo'}),mml:MusicPage.splitMML(sources[current]),loops:2});
    editor=MusicPage.mountMMLTextarea(textarea,sources[current],{
      onCommit:value=>{sources[current]=value;try{player.setMML(MusicPage.splitMML(value));status.textContent='';}catch(e){report(e)}}
    });
    status.textContent='';
  }catch(e){report(e)}
})();
