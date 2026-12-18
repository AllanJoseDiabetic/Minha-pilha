(() => {
  'use strict';
  const app=window.PilhaApp, reader=app.reader, model=window.PilhaCanonModel;
  const $=s=>document.querySelector(s), icon=window.pilhaIcon, account=()=>app.personal.account();
  const node=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if (text) n.textContent=text;
    if (cls) n.className=cls;
    return n;
  };
  const strip=node('div',null,'canon-strip');
  strip.innerHTML=`<span class="canon-symbol">${icon('canon')}</span>
    <div><b>Leitura Canon</b><span id="canonPreview"></span></div>
    <button id="canonStart"></button>`;
  $('.reading-resume').after(strip);
  const returnButton=node('button',null,'canon-return');
  returnButton.hidden=true;
  returnButton.innerHTML=`${icon('canon')}<span><b>Continuar Canon</b><small></small></span>${icon('next')}`;
  $('#filesNotice').after(returnButton);
  const homeButton=returnButton.cloneNode(true);
  $('#lastCbz').after(homeButton);
  const dialog=node('dialog');
  dialog.id='canonDialog';
  dialog.setAttribute('aria-labelledby','canonHeading');
  dialog.innerHTML=`
    <header><span>${icon('canon')} Leitura Canon</span>
      <button id="canonClose" aria-label="Fechar roteiro">${icon('close')}</button></header>
    <p id="canonList"></p>
    <h2 id="canonHeading"></h2>
    <p id="canonStory"></p>
    <div id="canonNotice" role="status"></div>
    <div id="canonPicker" hidden>
      <div id="canonResults"></div>
      <div id="canonTools">
        <button id="canonFile">${icon('file')} Localizar CBZ</button>
        <input type="file" id="canonInput" hidden multiple accept=".cbz">
        <button id="canonFolder">${icon('folder')} Meus arquivos</button>
        <button id="canonRetry">${icon('refresh')} Tentar de novo</button>
        <a id="canonSearch" target="_blank" rel="noopener noreferrer">Pesquisar no Batcave via Google ↗</a>
      </div>
      <div id="canonNext"><span>Depois</span><strong></strong></div>
    </div>
    <div id="canonEnd" hidden>${icon('done')}</div>
    <footer><button id="canonBack">Voltar à lista</button>
      <button id="canonSkip"></button><button id="canonFirst">Revisar pendências</button></footer>`;
  document.body.append(dialog);
  let session, serial=0, manualFiles, manualOwner;
  function cancel() {
    serial++;
    if (dialog.open) dialog.close();
    session=manualOwner=null;
    $('#canonInput').value='';
    for (const id of ['Results','Notice','List','Story','Heading']) $('#canon'+id).replaceChildren();
    $('#canonSearch').removeAttribute('href');
    $('#canonNext strong').textContent='';
    for (const id of ['Back','File','Folder','Retry','First','Skip']) $('#canon'+id).onclick=null;
  }
  function reset() { cancel(); manualFiles=null; }
  dialog.oncancel=e=>{e.preventDefault();cancel();};
  $('#canonClose').onclick=cancel;
  const entry=step=>({key:step.row.key,issue:step.issue});
  const current=run=>session===run && account()===run.owner && serial===run.id;
  function update() {
    const id=reader.order();
    const steps=reader.route(id), points=reader.points();
    const cursor=model.resume(steps,points,id);
    const first=model.next(steps), target=model.next(steps,cursor) || first;
    const started=!!cursor || steps.some(step=>step.done && !step.extra);
    $('#canonStart').disabled=!target;
    $('#canonStart').textContent=!target?'Concluída':started?'Continuar Canon':'Começar Canon';
    $('#canonPreview').textContent=target ? (target.extra?'Confirmar extras · ':'')+target.title : 'Roteiro concluído';
    for (const b of [returnButton,homeButton]) {
      const show=!!target && !!points['canon:'+id];
      b.hidden=!show;
      b.querySelector('small').textContent=show?target.title:'';
      b.onclick=show?()=>{ app.openOrder(id); begin(); }:null;
    }
  }
  function begin(key,issue) {
    const row=key && reader.row(key);
    const id=row?.orderId || reader.order(), steps=reader.route(id);
    const anchor=key?{key,issue}:model.resume(steps,reader.points(),id);
    let step=model.next(steps,anchor);
    if (!key && !step) step=model.next(steps);
    go(id,step);
  }
  $('#canonStart').onclick=()=>begin();
  $('#sections').addEventListener('click',event=>{
    const btn=event.target.closest('.canon-here');
    if (!btn) return;
    const key=btn.closest('.comic-row')?.dataset.key || btn.closest('[data-issue-row]')?.dataset.issueRow;
    if (key) begin(key,btn.dataset.part);
  });
  function live(run) {
    if (!current(run)) return false;
    const row=reader.row(run.step.row.key);
    return !!row && row.title===run.step.row.title && row.details===run.step.row.details &&
      (!run.step.issue || row.issues.some(i=>i.id===run.step.issue));
  }
  function proceed(run) {
    if (!current(run)) return;
    const steps=reader.route(run.orderId);
    const target=model.next(steps,entry(run.step),true);
    go(run.orderId,target);
  }
  function shell(run) {
    $('#canonPicker').hidden=$('#canonEnd').hidden=$('#canonFirst').hidden=$('#canonSkip').hidden=true;
    $('#canonResults').replaceChildren();
    $('#canonList').textContent=run.step?.row.orderTitle || 'Fim do roteiro';
    $('#canonHeading').textContent=run.step?.title || '';
    $('#canonStory').textContent=run.step?.issue?run.step.row.title:'';
    $('#canonNotice').textContent='Procurando em Meus arquivos…';
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    $('#canonClose').focus({preventScroll:true});
    $('#canonBack').onclick=()=>{
      const key=run.step?.row.key;
      cancel();
      if (key && reader.row(key)) app.openEntry(key);
    };
  }
  function finish(run) {
    const pending=model.next(reader.route(run.orderId));
    $('#canonHeading').textContent=pending?'Fim desta sequência':'Lista concluída';
    $('#canonNotice').textContent=pending?'Ainda há leituras pendentes, a partir de '+pending.title+'.':'Você concluiu todas as histórias desta lista.';
    $('#canonEnd').hidden=false;
    $('#canonFirst').hidden=!pending;
    $('#canonFirst').onclick=()=>go(run.orderId,pending);
  }
  async function go(orderId,step,review=false,error='') {
    const run={owner:account(),step,orderId,id:++serial};
    session=run;
    shell(run);
    if (!step) return finish(run);
    try {
      if (!live(run) || !reader.canonPoint(run.owner,orderId,step)) {
        $('#canonNotice').textContent='Não foi possível salvar o ponto Canon. Confira a lista e o espaço disponível.';
        return;
      }
      update();
      await window.PilhaFiles.show();
      if (!current(run)) return;
      if (!live(run)) throw Error('A lista mudou. Feche o roteiro e abra novamente.');
      const files=window.PilhaFiles.available();
      const library=files || [];
      if (manualFiles?.owner===run.owner) {
        for (const item of manualFiles.items) if (!library.some(i=>i.id===item.id)) library.push(item);
      }
      const {auto,options}=model.matches(step,library,reader.points());
      if (!review && auto && files) return open(run,auto);
      picker(run,options,error || (!files?'A pasta ainda está sendo lida. Tente de novo em instantes.':''));
    } catch (e) { if (current(run)) $('#canonNotice').textContent=e.message; }
  }
  function open(run,option) {
    if (!live(run)) {
      $('#canonNotice').textContent='A lista mudou. Feche o roteiro e abra novamente.';
      return;
    }
    if (dialog.open) dialog.close();
    const step=run.step, issue=option.whole?'':step.issue;
    const caption=issue ? 'Canon · '+step.row.title : 'Canon · História completa';
    const batch=manualFiles?.items.includes(option.item) ? manualFiles.items : null;
    window.PilhaReader.openCanon(option.item,{
      key:step.row.key,issue,id:option.item.id,caption,
      batch:batch?.length>1?batch:null,
      remember:items=>{if(current(run)) manualFiles={items,owner:run.owner};},
      valid:()=>live(run),
      review:msg=>{ if(current(run)) go(run.orderId,step,true,msg); },
      advance:()=>proceed(run)
    });
  }
  function addChoice(run,option,manual=false) {
    const {item,whole,saved,page,conflict,different}=option;
    const b=node('button',null,'canon-choice');
    const part=window.PilhaCBZ.parts.parse(item.name);
    const label=part ? window.PilhaCBZ.parts.label(part)+(whole?' · Encadernado':run.step.issue?' · Edição':' · História') :
      whole?'Ler encadernado completo':run.step.issue?'Ler esta edição':'Ler história completa';
    b.append(node('b',label+(page?' · pág. '+page:'')),node('span',item.path||item.name));
    const detail=[
      part?(whole?'Todas as edições serão marcadas só ao concluir a última parte.':'O vínculo vale para todas as partes.'):
        whole?'Ao concluir, todas as edições desta história serão marcadas.':'',
      conflict?'Este CBZ tem outro vínculo. Ao ler, você vai substituí-lo.':'',
      different?'A versão da série é diferente. Confira antes de escolher.':'',
      saved?'Vínculo salvo':manual && !whole?'Confirmar arquivo para esta leitura':''
    ].filter(Boolean).join(' ');
    if (detail) b.append(node('small',detail));
    b.onclick=()=>{
      if (manual) manualFiles={items:option.batch || [item],owner:run.owner};
      open(run,option);
    };
    $('#canonResults').append(b);
  }
  function picker(run,options,error) {
    const step=run.step, next=model.next(reader.route(run.orderId),entry(step),true);
    $('#canonPicker').hidden=false;
    $('#canonRetry').hidden=!error && options.length>0;
    $('#canonRetry').onclick=()=>go(run.orderId,step);
    $('#canonNotice').textContent=error || (step.extra?
      'As edições numeradas estão lidas. Confira o conteúdo extra antes de concluir a história.':
      !options.length?'Arquivo não encontrado. Localize o CBZ ou abra a pasta dos seus quadrinhos.':
      options.length>1?'Há mais de uma opção. Confira a edição e a pasta.':'Confirme o arquivo para esta leitura.');
    if (step.extra) {
      $('#canonStory').textContent=step.row.details || '';
      const confirm=node('button','Li também os extras · concluir história','canon-choice');
      confirm.onclick=()=>{
        if (!live(run)) return;
        const check=reader.route(run.orderId).find(s=>s.row.key===step.row.key && s.extra);
        if (check && !check.done) {
          try { app.issues.mark([step.row.key],true); }
          catch(e){ $('#canonNotice').textContent=e.message; return; }
        } else return begin(step.row.key);
        proceed(run);
      };
      $('#canonResults').append(confirm);
    }
    for(const option of options) addChoice(run,option);
    $('#canonNext').hidden=!next;
    $('#canonNext strong').textContent=next?.title || '';
    $('#canonSkip').hidden=false;
    $('#canonSkip').textContent=step.extra?'Deixar pendente':step.issue?'Pular edição':'Pular história';
    $('#canonSkip').title='Avançar sem marcar como lida';
    $('#canonSkip').onclick=()=>proceed(run);
    $('#canonSearch').href='https://www.google.com/search?q='+encodeURIComponent('site:batcave.biz '+step.title);
    $('#canonSearch').title='Pesquisar no Google apenas em batcave.biz';
    $('#canonFolder').onclick=()=>{ cancel(); app.showView('files'); };
    $('#canonFile').onclick=()=>{ manualOwner=run; $('#canonInput').click(); };
    ($('#canonResults button') || $('#canonFile')).focus({preventScroll:true});
  }
  $('#canonInput').onchange=async event=>{
    const run=manualOwner, files=[...event.target.files];
    event.target.value='';
    const active=()=>run && live(run) && dialog.open;
    if (!files.length || !active()) return;
    const step=run.step, filesModel=window.PilhaLocalFiles;
    let item, batch;
    $('#canonNotice').textContent='Conferindo a seleção…';
    try {
      if (files.length>1) {
        batch=await filesModel.partsFromInput(files,active);
        if (!batch || !active()) return;
        const cbz=window.PilhaCBZ;
        const opts=cbz.parts.candidates(batch,reader.points(),b=>b.key===step.row.key && (!b.issue || b.issue===step.issue),cbz.bookmark);
        if (opts.length!==1) throw Error('Selecione uma única cópia de cada parte.');
        item=opts[0];
      } else {
        item={file:files[0],name:files[0].name};
        await filesModel.index(item);
      }
    } catch(error) { if (active()) $('#canonNotice').textContent=error.message; return; }
    if (!active()) return;
    if (item.error) { $('#canonNotice').textContent=item.error; return; }
    const cbz=window.PilhaCBZ;
    const mark=cbz.bookmark(item.id,reader.points()[item.id]);
    const single=cbz.issueInStory(step.row,cbz.titleFromFile(item.name));
    if (single && single.issue!==step.issue) {
      const found=reader.route(run.orderId).find(s=>s.row.key===step.row.key && s.issue===single.issue);
      if (!found) return;
      $('#canonNotice').textContent='O arquivo corresponde a '+single.label+'. Você pode ir para essa edição ou escolher outro CBZ. As edições puladas ficam pendentes.';
      const jump=node('button','Ir para '+single.label,'canon-choice');
      jump.onclick=()=>{
        if (!live(run)) return;
        manualFiles={items:batch || [item],owner:run.owner};
        go(run.orderId,found,true);
      };
      $('#canonResults').replaceChildren(jump);
      jump.focus({preventScroll:true});
      return;
    }
    const canChooseWhole=!single && step.issue && (step.row.issues.length>1 || !step.row.complete);
    const match=model.matches(step,[item],reader.points()).options[0];
    const collection=canChooseWhole && match?.whole && !match.conflict;
    $('#canonNotice').textContent=collection?
      'O título corresponde ao encadernado. Confira se ele reúne a história inteira.':
      canChooseWhole?'A seleção corresponde só a esta edição ou à história completa?':'Confirme a seleção e a leitura.';
    $('#canonResults').replaceChildren();
    const conflict=mark?.key && (mark.key!==step.row.key || mark.issue!==step.issue);
    const whole={item,batch,whole:true,conflict:mark?.key && (mark.key!==step.row.key || !!mark.issue)};
    if (collection) addChoice(run,whole,true);
    addChoice(run,{item,batch,conflict,different:match?.different},true);
    if (canChooseWhole && !collection) addChoice(run,whole,true);
    $('#canonResults button').focus({preventScroll:true});
  };
  window.PilhaCanon={update,reset};
  update();
})();
