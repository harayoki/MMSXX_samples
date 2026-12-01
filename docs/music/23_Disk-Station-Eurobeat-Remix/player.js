(async()=>{
  const E=MMSXX.sound;
  const root=document.getElementById('disk-player');
  const status=document.querySelector('[data-music-status]');
  const preview=document.getElementById('disk-src');
  const art=document.getElementById('disk-art');
  for(const type of ['contextmenu','selectstart','dragstart','copy']){
    art.addEventListener(type,event=>event.preventDefault());
  }
  try{
    await Promise.all(['tr909','tr808','ufo'].map(name=>import(MusicAssets.shared('addons/'+name+'.js'))));
    const response=await fetch(MusicAssets.song('disc-station-mix.mml'));
    if(!response.ok)throw Error('MML HTTP '+response.status);
    const source=await response.text();
    E.player.mount(root,{audio:new E.ChipTuneSound(null,{spatial:'stereo'}),mml:MusicPage.splitMML(source),loops:2,copy:false,showMml:false,saveMml:false,saveWav:false,saveStems:false});
    MusicPage.mountMMLPreview(preview,source,{lines:'fill'});
    status.textContent='';
  }catch(error){status.textContent='PLAYERエラー: '+(error?.message||String(error));console.error(error)}
})();
