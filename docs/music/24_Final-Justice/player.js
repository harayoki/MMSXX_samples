(async()=>{
  const E=MMSXX.sound;
  const root=document.getElementById('fj-player');
  const status=document.querySelector('[data-music-status]');
  const preview=document.getElementById('fj-src');
  const art=document.getElementById('fj-art');
  for(const type of ['contextmenu','selectstart','dragstart','copy']){
    art.addEventListener(type,event=>event.preventDefault());
  }
  try{
    await Promise.all([import(MusicAssets.shared('addons/tr909.js')),import(MusicAssets.shared('addons/harrier.js'))]);
    const {bakedOf}=await import(MusicAssets.shared('runtime/sound-0.101.0/sound/addon.js'));
    {const name=bakedOf('gamenotes::harrier::kick'); if(name!=="gamenotes::harrier::kickBaked71a54018")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::kickBaked71a54018");}
    {const name=bakedOf('gamenotes::harrier::snare'); if(name!=="gamenotes::harrier::snareBakede349ec4c")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::snareBakede349ec4c");}
    {const name=bakedOf('gamenotes::harrier::closedHihat'); if(name!=="gamenotes::harrier::closedHihatBakedb59dc89d")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::closedHihatBakedb59dc89d");}
    {const name=bakedOf('tr909::handClap', { notes: 'o4 c' }); if(name!=="tr909::handClapBaked09855807")throw Error('Baked voice mismatch: '+name+' expected '+"tr909::handClapBaked09855807");}
    {const name=bakedOf('gamenotes::harrier::hiTom'); if(name!=="gamenotes::harrier::hiTomBaked7be987d0")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::hiTomBaked7be987d0");}
    {const name=bakedOf('gamenotes::harrier::midTom'); if(name!=="gamenotes::harrier::midTomBaked1bc4e95d")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::midTomBaked1bc4e95d");}
    {const name=bakedOf('gamenotes::harrier::lowTom'); if(name!=="gamenotes::harrier::lowTomBaked39f6ac93")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::lowTomBaked39f6ac93");}
    {const name=bakedOf('gamenotes::harrier::bassLow'); if(name!=="gamenotes::harrier::bassLowBaked16bb5e85")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::bassLowBaked16bb5e85");}
    {const name=bakedOf('gamenotes::harrier::bassMid'); if(name!=="gamenotes::harrier::bassMidBaked9e6df015")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::bassMidBaked9e6df015");}
    {const name=bakedOf('gamenotes::harrier::bassHigh'); if(name!=="gamenotes::harrier::bassHighBaked51f815a0")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::bassHighBaked51f815a0");}
    {const name=bakedOf('gamenotes::harrier::punchShort', { notes: 'o6 c c+ d d+ e f f+ g g+ a a+ b o7 c c+ d d+ e f f+ g g+ a a+ b', hold: 0.2 }); if(name!=="gamenotes::harrier::punchShortBakedc1b04f30")throw Error('Baked voice mismatch: '+name+' expected '+"gamenotes::harrier::punchShortBakedc1b04f30");}
    const response=await fetch(MusicAssets.song('fj-arr.mml'));
    if(!response.ok)throw Error('MML HTTP '+response.status);
    const source=await response.text();
    E.player.mount(root,{audio:new E.ChipTuneSound(null,{spatial:'stereo'}),mml:MusicPage.splitMML(source),loops:1,copy:false,showMml:false,saveMml:false,saveWav:false,saveStems:false});
    MusicPage.mountMMLPreview(preview,source,{lines:'fill'});
    status.textContent='';
  }catch(error){status.textContent='読み込みに失敗しました。ページを再読み込みしてください。 Failed to load. Please reload the page.';console.error('[Final Justice] Initialization failed:',error);status.title=error?.message||String(error)}
})();
