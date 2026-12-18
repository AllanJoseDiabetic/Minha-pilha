(() => {
  'use strict';
  const app = window.PilhaApp, model = window.PilhaCBZ, icon = window.pilhaIcon;
  const parts=model.parts;
  const $ = s => document.querySelector(s);
  const account = () => app.personal.account();
  const dialog = document.createElement('dialog');
  dialog.id = 'cbzDialog';
  dialog.setAttribute('aria-label','Leitor de CBZ');
  const tool = (id, name, label) => '<button type="button" id="'+id+'" title="'+label+'" aria-label="'+label+'">'+icon(name)+'</button>';
  dialog.innerHTML = `
    <section id="cbzSetup">
      <header><h2>Leitor de CBZ</h2>${tool('cbzClose','close','Fechar')}</header>
      <div id="cbzChoose">
        <p id="cbzOrigin"></p>
        <button id="cbzDrop">${icon('upload')}<strong>Escolher arquivo CBZ</strong><span>Você pode selecionar ou arrastar todas as partes de uma vez.</span></button>
        <input type="file" accept=".cbz" hidden multiple id="cbzFile">
        <button id="cbzLibrary">${icon('folder')} Abrir Meus arquivos</button>
        <div id="cbzResume" hidden><p class="cbz-caption">Continue lendo</p><button id="cbzRecent"></button></div>
      </div>
      <div id="cbzLink" hidden>
        <div class="cbz-file"><span>${icon('file')}</span><div><strong id="cbzName"></strong><small id="cbzSize"></small></div><button id="cbzChange">Trocar</button></div>
        <h3 id="cbzLinkTitle">Vincular à minha pilha</h3>
        <p id="cbzLinkHint"></p>
        <div id="cbzSelection" hidden><div id="cbzTarget"></div><button id="cbzEdit">Alterar</button></div>
        <div id="cbzSearchArea">
          <label class="search">${icon('search')}<input type="search" id="cbzQuery" maxlength="190" aria-label="Buscar história ou edição" placeholder="Buscar por título ou número da edição"></label>
          <div id="cbzResults"></div>
        </div>
        <p id="cbzPending" role="status"></p>
        <button id="cbzEarlier" hidden></button>
        <div class="cbz-actions"><button id="cbzStart" hidden></button><button id="cbzUnlinked">Ler sem vincular</button></div>
      </div>
      <p id="cbzMessage" role="status"></p><p id="cbzPrivacy"></p>
    </section>
    <section id="cbzViewer" hidden>
      <header>
        ${tool('cbzExit','close','Fechar leitor')}
        <div class="cbz-headline"><strong id="cbzHeading"></strong><span id="cbzStatus" role="status"></span></div>
        <button id="cbzCanonGuide" hidden title="Ver roteiro e trocar arquivo" aria-label="Ver roteiro e trocar arquivo">${icon('canon')} Canon</button>
        <button id="cbzRelink" title="Alterar vínculo" aria-label="Alterar vínculo">${icon('link')}</button>
        ${tool('cbzOut','minus','Diminuir zoom')}${tool('cbzFit','fit','Ajustar à largura')}${tool('cbzIn','add','Aumentar zoom')}
        ${tool('cbzFull','full','Tela cheia')}
      </header>
      <div id="cbzStage" tabindex="0" aria-label="Página da HQ. Use as setas para trocar de página.">
        <div id="cbzCanvas"></div>
        <div id="cbzError" role="status"></div>
      </div>
      <footer>
        ${tool('cbzPrev','prev','Página anterior')}
        <label><input id="cbzPage" type="number" inputmode="numeric" min="1" aria-label="Ir para a página"><span id="cbzTotal"></span></label>
        <input type="range" id="cbzRange" aria-label="Página" min="1">
        <button id="cbzNext" aria-label="Próxima página"></button>
      </footer>
    </section>
    <section id="cbzParts" hidden>
      <header><strong>${icon('book')} Leitura em partes</strong>${tool('cbzPartsClose','close','Fechar leitor de partes')}</header>
      <p id="cbzPartsTitle"></p>
      <h2 id="cbzPartsHeading"></h2>
      <p id="cbzPartsMessage" role="status"></p>
      <div id="cbzPartsOptions"></div>
      <div class="cbz-actions">
        <button id="cbzPartsFind">${icon('folder')} Localizar parte</button>
        <input type="file" accept=".cbz" multiple hidden id="cbzPartsInput">
        <button id="cbzPartsBack">Voltar à leitura</button>
      </div>
    </section>
    <section id="cbzFinished" hidden>
      <span>${icon('done')}</span><h2>Leitura concluída</h2><strong id="cbzFinishedTitle"></strong>
      <p id="cbzReport"></p>
      <button id="cbzFollowing" hidden>${icon('book')}<span>Próximo na pasta<strong></strong></span>${icon('next')}</button>
      <div class="cbz-actions"><button id="cbzViewList">Ver na lista</button><button id="cbzAnother">Abrir outro CBZ</button><button id="cbzBack">Fechar</button></div>
    </section>`;
  document.body.append(dialog);

  let book, origin, selected, choices, page = 1, generation = 0, controller, imageUrl;
  let owner, fit = 'page', zoom = 1, loading = false, recent, ready = false;
  let lastFile = null, localItem = null, canon = null;
  let sequence = [], currentPart = null, partPlan = null, picking = null;
  const stage = $('#cbzStage'), fileInput = $('#cbzFile');
  const message = text => { $('#cbzMessage').textContent = text; };
  const heading = choice => choice.issue ? choice.label : choice.title;
  const resolve = (key, issue='') => {
    const row = app.reader.row(key);
    if (!row) return null;
    const part = issue && row.issues.find(i=>i.id===issue);
    if (issue && !part) return null;
    return {key,issue,orderTitle:row.orderTitle,title:row.title,label:part?.title || row.title,count:row.issues.length};
  };
  function describe(el, choice) {
    const title = document.createElement('strong'), detail = document.createElement('small');
    title.textContent = heading(choice);
    detail.textContent = (choice.issue ? choice.title : choice.count>1 ? 'História completa · '+choice.count+' edições' : 'História completa')+' · '+choice.orderTitle;
    el.replaceChildren(title,detail);
  }
  function screen(view) {
    for (const id of ['Setup','Viewer','Parts','Finished']) $('#cbz'+id).hidden = id!==view;
    dialog.classList.toggle('viewing',view==='Viewer');
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function releaseImage() {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null;
    $('#cbzCanvas').replaceChildren();
  }
  function reset() {
    generation++;
    controller?.abort();
    controller = null;
    releaseImage();
    book?.close();
    book = origin = selected = choices = null;
    localItem = null;
    sequence = [];
    $('#cbzPending').textContent='';
    $('#cbzEarlier').hidden=true;
    $('#cbzEarlier').onclick=null;
    currentPart = partPlan = picking = null;
    loading=ready=false;
    $('#cbzPartsInput').value='';
    for (const id of ['Title','Heading','Message','Options']) $('#cbzParts'+id).replaceChildren();
    canon = null;
    $('#cbzCanonGuide').hidden = true;
    $('#cbzRelink').hidden = false;
    $('#cbzNext').removeAttribute('title');
    $('#cbzFollowing').hidden = true;
    $('#cbzFollowing').onclick = null;
    $('#cbzFollowing strong').textContent = '';
    fileInput.value = $('#cbzQuery').value = '';
    for (const id of ['cbzResults','cbzName','cbzHeading','cbzTarget','cbzOrigin','cbzRecent','cbzFinishedTitle']) $('#'+id).replaceChildren();
    if (dialog.open) dialog.close();
  }
  function refresh() {
    recent = null;
    for (const [id,value] of Object.entries(app.reader.points())) {
      const b = model.bookmark(id,value);
      if (b && !b.done && b.at>(recent?.at||0) && (!b.key || resolve(b.key,b.issue))) recent = {...b,id};
    }
    const last = $('#lastCbz');
    if (last) {
      last.hidden = !recent;
      if (recent) last.querySelector('span').textContent = (resolve(recent.key,recent.issue)?.label || 'CBZ')+(recent.part?' · '+parts.label(recent.part):'')+' · pág. '+recent.page+' de '+recent.total;
      else last.querySelector('span').textContent = '';
    }
    window.PilhaFiles?.refresh();
    window.PilhaCanon?.update();
  }
  function choose(target=null) {
    reset();
    owner = account();
    origin = target;
    refresh();
    $('#cbzLink').hidden = true;
    $('#cbzChoose').hidden = false;
    $('#cbzDrop').disabled = false;
    $('#cbzOrigin').textContent = origin ? 'Para ler agora · '+heading(origin) : '';
    $('#cbzPrivacy').textContent = 'As imagens ficam no aparelho. '+(owner ? 'A página e o vínculo são salvos na sua conta.' : 'A página fica neste navegador. Entre na conta para sincronizar.');
    $('#cbzResume').hidden = !recent || !!target;
    if (recent) {
      const previous = resolve(recent.key,recent.issue);
      $('#cbzRecent').textContent = (previous ? heading(previous) : 'Arquivo sem vínculo')+(recent.part?' · '+parts.label(recent.part):'')+' · pág. '+recent.page+' de '+recent.total+
        (canResume() ? '' : ' — selecionar o mesmo CBZ');
    }
    message('');
    screen('Setup');
    $('#cbzDrop').focus();
  }
  function search(manual=false) {
    choices ||= model.catalogue(app.reader.rows());
    const results = $('#cbzResults');
    const query = $('#cbzQuery').value;
    const exact = !manual && query===book.title ? model.suggestions(choices,query) : [];
    const hits = exact.length ? exact : model.find(choices,query,80);
    results.replaceChildren();
    if (!hits.length) results.textContent = query ? 'Não encontrei uma correspondência. Tente um título mais curto ou leia sem vincular.' : 'Digite o título da história ou a série e o número.';
    for (const choice of hits) {
      const button = document.createElement('button');
      describe(button,choice);
      button.onclick = () => link(choice);
      results.append(button);
    }
    results.scrollTop = 0;
  }
  function link(choice,reason='') {
    selected = choice;
    $('#cbzLinkTitle').textContent=reason || 'Vincular à minha pilha';
    $('#cbzLinkHint').textContent=currentPart ?
      (choice?.issue?'Todas as partes pertencem a esta edição.':
        choice?'O número da parte indica o arquivo. O vínculo vale para a história inteira.':
        'Escolha a mesma história para todas as partes. Para vincular uma edição avulsa, busque pelo número com #.')+
        ' A leitura só será marcada no fim da última parte.' :
      'Ao avançar depois da última página, a leitura selecionada será marcada como lida nas listas vinculadas.';
    $('#cbzSelection').hidden = $('#cbzStart').hidden = !choice;
    $('#cbzSearchArea').hidden = !!choice;
    $('#cbzStart').textContent = page>1 ? 'Continuar na pág. '+page : currentPart ? 'Ler parte '+currentPart.n : 'Vincular e ler';
    $('#cbzEarlier').hidden=true;
    $('#cbzEarlier').onclick=null;
    $('#cbzPending').textContent='';
    if (choice && currentPart?.n>1) {
      updatePlan();
      const {want,options=[]}=partPlan;
      if (want<currentPart.n) {
        const previous=options.length===1 && options[0];
        $('#cbzPending').textContent='Você abriu a parte '+currentPart.n+'. A parte '+want+' ainda está pendente nesta lista.';
        $('#cbzEarlier').textContent=previous?'Abrir parte '+want:'Selecionar as partes juntas';
        $('#cbzEarlier').hidden=false;
        $('#cbzEarlier').onclick=()=>{
          if (!previous) { choose(choice); fileInput.click(); return; }
          const batch=sequence;
          choose(choice);
          load(previous.file,previous,null,batch);
        };
      }
    }
    if (choice) describe($('#cbzTarget'),choice);
    else search();
    message('');
  }
  async function loadFiles(files) {
    if (!files.length || owner!==account()) return;
    if (files.length===1) return load(files[0]);
    const token=++generation;
    $('#cbzDrop').disabled=true;
    message('Conferindo as partes…');
    try {
      const batch=await window.PilhaLocalFiles.partsFromInput(files,()=>token===generation && owner===account());
      if (!batch) return;
      const points=app.reader.points();
      const accept=b=>!origin || (b.key===origin.key && b.issue===origin.issue);
      const options=parts.candidates(batch,points,accept,model.bookmark);
      if (options.length!==1) throw Error('Há versões diferentes da mesma parte. Selecione uma cópia de cada parte.');
      const first=options[0];
      return load(first.file,first,null,batch);
    } catch (e) {
      if (token!==generation) return;
      message(e.message);
      $('#cbzDrop').disabled=false;
    }
  }
  async function load(file,item=null,guide=null,batch=null,continuing=false) {
    if (!file || owner!==account()) return;
    const token = ++generation;
    $('#cbzDrop').disabled = true;
    message('Conferindo o arquivo…');
    try {
      const archive = await model.open(file);
      if (token!==generation || owner!==account()) return archive.close();
      try {
        if ((item?.id && item.id!==archive.id) || (guide && (guide.id!==archive.id || !guide.valid())))
          throw Error('A lista ou o arquivo mudou. Atualize a pasta e reabra o roteiro.');
        if (continuing) {
          updatePlan();
          if (!partPlan.options?.some(i=>i.id===item.id)) throw Error('A sequência mudou. Confira as partes novamente.');
          if (partPlan.want>currentPart.n && !store(false,true)) throw Error('Não foi possível salvar o fim desta parte.');
          origin=selected;
          releaseImage();
          book.close();
        }
      } catch(e) { archive.close(); throw e; }
      book = archive;
      picking=null;
      currentPart = parts.parse(file.name);
      if (currentPart && !batch && !item?.path) {
        const found=window.PilhaFiles?.find(book.id);
        item=found?.name===file.name ? found : {file,name:file.name,id:book.id,total:book.total,part:currentPart};
      }
      localItem = item;
      sequence = currentPart ? (batch || window.PilhaFiles.siblings(item)) : [];
      // A second manual selection in this tab can still use the previous
      // files. Never blend a folder selection with a different directory.
      if (currentPart?.n>1 && !batch && !item.path && lastFile?.owner===owner && lastFile.batch.length) {
        const manual=lastFile.batch.filter(other=>!other.folder && other.id!==item.id);
        sequence=parts.family(item,manual);
      }
      book.file = file;
      book.title = model.titleFromFile(file.name) || file.name;
      const saved = model.bookmark(book.id,app.reader.points()[book.id]);
      const resume = saved?.total===book.total && !saved.done;
      page = resume ? saved.page : 1;
      if (!continuing) { fit = 'page'; zoom = 1; }
      $('#cbzName').textContent = file.name;
      $('#cbzSize').textContent = book.total+' páginas'+(resume?' · parou na pág. '+page:'');
      if (currentPart) $('#cbzSize').textContent=parts.label(currentPart)+' · '+$('#cbzSize').textContent;
      $('#cbzChoose').hidden = true;
      $('#cbzLink').hidden = false;
      $('#cbzQuery').value = book.title;
      if (guide || continuing) {
        canon = guide;
        $('#cbzCanonGuide').hidden = !guide;
        $('#cbzRelink').hidden = !!guide;
        return start(origin);
      }
      const previous = saved && resolve(saved.key,saved.issue);
      // "Ler CBZ" on a collection may still open just one numbered issue.
      const single=origin && !origin.issue && model.issueInStory(app.reader.row(origin.key),book.title);
      if (single) {
        link(single,'Edição encontrada');
        $('#cbzStart').focus();
        return;
      }
      if (item && resume && (!saved.key || previous) &&
          (!origin || (origin.key===saved.key && origin.issue===saved.issue))) return start(previous);
      let inherited=null;
      if (!origin && !previous && currentPart) {
        const sibling=parts.siblingLink(sequence,item,app.reader.points(),model.bookmark);
        inherited=sibling && resolve(sibling.key,sibling.issue);
      }
      let suggested=null;
      if (!origin && !previous && !inherited && (currentPart || book.title.includes('#'))) {
        choices ||= model.catalogue(app.reader.rows());
        suggested=model.recommendation(choices,book.title,app.reader.order());
      }
      link(origin || previous || inherited || suggested,
        origin?'':previous?'Vínculo salvo':inherited?'Mesmo vínculo da parte anterior':
        suggested?(suggested.issue?'Edição encontrada':'História sugerida'):'');
      if (saved?.key && !origin && !selected) message('O vínculo anterior não está disponível. Escolha novamente.');
      if (selected) $('#cbzStart').focus();
    } catch (error) {
      if (token===generation) {
        if (continuing) {
          loading=false;
          partScreen('Não foi possível abrir a parte. '+error.message);
          return;
        }
        if (guide) { reset(); guide.review(error.message); return; }
        if (lastFile?.file===file) lastFile = null;
        $('#cbzDrop').disabled = false;
        message(error.message);
      }
    }
  }
  function store(finish=false,partDone=false,confirmed=false) {
    if (canon && !canon.valid()) throw Error('A lista mudou. Reabra a Leitura Canon.');
    if (selected) {
      const live = resolve(selected.key,selected.issue);
      if (!live || live.title!==selected.title || live.label!==selected.label) throw Error('A lista mudou. Revise o vínculo.');
    }
    const point={page,total:book.total,key:selected?.key||'',issue:selected?.issue||'',at:Date.now(),done:finish||partDone};
    if (partPlan) {
      if (finish && partPlan.kind!=='finish' && !(confirmed && partPlan.kind==='confirm'))
        throw Error('Ainda há partes pendentes.');
      point.part=partPlan.meta;
    }
    return app.reader.store(owner,book.id,point,finish);
  }
  function size() {
    const image = $('#cbzCanvas img');
    if (!image) return;
    const ratio = image.naturalWidth/image.naturalHeight;
    const width = fit==='width' ? stage.clientWidth : Math.min(stage.clientWidth,stage.clientHeight*ratio);
    image.style.width = Math.round(width*zoom)+'px';
    $('#cbzOut').disabled = zoom<=0.5;
    $('#cbzIn').disabled = zoom>=4;
    $('#cbzFit').setAttribute('aria-pressed',String(fit==='width'));
    $('#cbzFit').title = fit==='width'?'Mostrar página inteira':'Ajustar à largura';
    $('#cbzFit').setAttribute('aria-label',$('#cbzFit').title);
  }
  function controls() {
    const last = book.total===page;
    for (const id of ['cbzRange','cbzPage']) {
      $('#'+id).max = book.total;
      $('#'+id).value = page;
    }
    $('#cbzTotal').textContent = ' / '+book.total;
    $('#cbzPrev').disabled = page===1;
    $('#cbzNext').disabled = last && !ready;
    $('#cbzNext').classList.toggle('last',last);
    const more=!!partPlan && partPlan.kind!=='finish';
    const action=more ? (partPlan.kind==='next'?'Próxima parte':'Fim da parte') : canon?'Concluir e seguir':'Concluir';
    $('#cbzNext').innerHTML = last ? action+' '+icon(more?'next':'done') : icon('next');
    $('#cbzNext').title=last?action:'Próxima página';
    $('#cbzNext').setAttribute('aria-label',last?(action==='Concluir'?'Concluir leitura':action):'Próxima página');
  }
  async function show(number) {
    if (!book || !Number.isInteger(number) || number<1 || number>book.total) return;
    const token = ++generation;
    controller?.abort();
    controller = new AbortController();
    page = number; ready = false; loading = true;
    controls();
    $('#cbzError').textContent = 'Abrindo página…';
    let url;
    try {
      const blob = await book.page(page,controller.signal);
      if (token!==generation) return;
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.alt = 'Página '+page+' de '+book.total;
      image.src = url;
      await image.decode();
      if (token!==generation) return;
      releaseImage();
      imageUrl = url; url = null;
      $('#cbzCanvas').replaceChildren(image);
      size();
      stage.scrollTo({top:0,left:0});
      $('#cbzError').textContent = '';
      ready = true;
      try {
        const saved = store();
        lastFile = {owner,id:book.id,file:book.file,item:localItem,batch:sequence};
        $('#cbzStatus').textContent = saved ? (canon ? canon.caption : selected ? 'Vinculado · '+selected.orderTitle : 'Sem vínculo · página marcada') : 'Falha ao salvar a página neste aparelho.';
      } catch(error) { $('#cbzStatus').textContent = error.message; }
    } catch {
      if (token!==generation) return;
      releaseImage();
      $('#cbzError').textContent = 'Não foi possível abrir a página '+page+'. Confira o arquivo ou escolha outra página.';
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (token===generation) { loading = false; controls(); }
    }
  }
  function updatePlan() {
    partPlan=currentPart ? parts.plan(sequence,localItem,app.reader.points(),selected,model.bookmark) : null;
  }
  function reportError(text) {
    $($('#cbzParts').hidden?'#cbzError':'#cbzPartsMessage').textContent=text;
  }
  function continuePart(item) {
    if (loading || !ready || !book || owner!==account() || page!==book.total) return;
    loading=true;
    $('#cbzNext').disabled=true;
    $('#cbzPartsOptions').replaceChildren();
    reportError('Abrindo a parte '+parts.parse(item.name).n+'…');
    load(item.file,item,canon && {...canon,id:item.id},sequence,true);
  }
  function partScreen(error='') {
    const {kind,want,options=[]}=partPlan;
    const earlier=want<currentPart.n;
    const box=$('#cbzPartsOptions');
    box.replaceChildren();
    $('#cbzPartsTitle').textContent=$('#cbzHeading').textContent;
    $('#cbzPartsHeading').textContent=kind==='confirm'?'Esta é a última parte?':
      kind==='conflict'?'Confira a numeração':earlier?'Falta concluir a parte '+want:
      options.length?'Abrir parte '+want:'Falta a parte '+want;
    $('#cbzPartsMessage').textContent=error || (kind==='confirm'?
      'O nome do arquivo não informa o total. Se houver mais uma parte, localize o arquivo para continuar.':
      kind==='conflict'?'Há totais incompatíveis ou arquivos iguais com números diferentes. Revise a seleção e reabra a leitura.':
      earlier?'Leia as partes anteriores com o mesmo vínculo antes de concluir.':
      options.length?'Confira a cópia correta antes de continuar.':
      'A história continua em aberto. Selecione o próximo CBZ com o mesmo título e o número da parte.');
    $('#cbzPartsFind').hidden=kind==='conflict';
    $('#cbzPartsFind').disabled=false;
    if (want) $('#cbzPartsFind').lastChild.textContent=' Localizar parte '+want;
    function action(title,fn) {
      const b=document.createElement('button');
      b.textContent=title;
      b.onclick=fn;
      box.append(b);
    }
    if (kind==='confirm') {
      action(selected?(canon?'Sim, concluir e seguir':'Sim, concluir leitura'):'Sim, terminar sem vincular',()=>{
        if (loading || !ready || !book || page!==book.total) return;
        updatePlan();
        if (partPlan.kind!=='confirm') return partScreen();
        finish(true);
      });
    }
    for (const item of options) {
      const b=model.bookmark(item.id,app.reader.points()[item.id]);
      const conflict=b?.key && (b.key!==selected?.key || b.issue!==selected?.issue);
      action((conflict?'Substituir vínculo · ':'Abrir · ')+(item.path||item.name),()=>continuePart(item));
    }
    screen('Parts');
    $('#cbzPartsClose').focus({preventScroll:true});
  }
  $('#cbzPartsBack').onclick=()=>{
    if (loading) return;
    picking=null;
    screen('Viewer');
    controls(); size(); stage.focus();
    $('#cbzError').textContent='';
  };
  const partInput=$('#cbzPartsInput');
  $('#cbzPartsFind').onclick=()=>{
    if (loading) return;
    picking=generation;
    partInput.click();
  };
  partInput.onchange=async()=>{
    const token=picking, files=[...partInput.files];
    partInput.value='';
    const live=()=>token===generation && token===picking && owner===account() && !$('#cbzParts').hidden;
    if (!files.length || !live()) return;
    $('#cbzPartsFind').disabled=true;
    reportError('Conferindo as partes…');
    try {
      const batch=await window.PilhaLocalFiles.partsFromInput(files,live);
      if (!batch || !live()) return;
      if (!batch.some(i=>i.part.key===currentPart.key && i.part.n===partPlan.want))
        throw Error('Selecione a parte '+partPlan.want+' do mesmo título e volume.');
      const additions=batch.filter(i=>i.part.n!==currentPart.n);
      const combined=[...sequence,...additions];
      const plan=parts.plan(combined,localItem,app.reader.points(),selected,model.bookmark);
      if (plan.kind==='conflict') throw Error('As partes selecionadas têm numeração incompatível ou conteúdo repetido.');
      sequence=combined;
      canon?.remember(sequence);
      partPlan=plan;
      if (plan.kind==='next') continuePart(plan.options[0]);
      else partScreen();
    } catch(e) { if (live()) reportError(e.message); }
    finally { if (live()) $('#cbzPartsFind').disabled=false; }
  };
  function start(choice) {
    selected = choice;
    updatePlan();
    $('#cbzHeading').textContent = (partPlan?parts.label(partPlan.meta)+' · ':'')+(choice ? heading(choice) : book.title);
    $('#cbzStatus').textContent = '';
    $('#cbzRelink').setAttribute('aria-pressed',String(!!choice));
    choices = null;
    $('#cbzResults').replaceChildren();
    screen('Viewer');
    show(page);
    stage.focus();
  }
  function next() {
    if (loading || !book) return;
    if (page<book.total) return show(page+1);
    if (!ready) return;
    try {
      if (currentPart) {
        updatePlan();
        if (partPlan.kind==='next') return continuePart(partPlan.options[0]);
        if (partPlan.kind!=='finish') return partScreen();
      }
      finish();
    } catch(error) { $('#cbzError').textContent = error.message; }
  }
  function finish(confirmed=false) {
    try {
      const saved = store(true,false,confirmed);
      lastFile = null;
      if (canon && saved) {
        const guide = canon;
        reset();
        refresh();
        guide.advance();
        return;
      }
      $('#cbzReport').textContent = !saved ? 'Não foi possível salvar no navegador. Confira a sincronização e baixe um backup.' :
        !selected ? 'Leitura sem vínculo. Nenhuma história foi marcada.' :
        'Marcada como lida na sua pilha.'+(owner?' A conta sincroniza quando houver conexão.':' Salva neste navegador.');
      $('#cbzViewList').hidden = !selected;
      $('#cbzFinishedTitle').textContent = $('#cbzHeading').textContent;
      const following = !canon && localItem && window.PilhaFiles?.following(localItem);
      if (following) {
        $('#cbzFollowing strong').textContent = following.title;
        $('#cbzFollowing').hidden = false;
        $('#cbzFollowing').onclick = () => openLocal(following);
      }
      releaseImage();
      screen('Finished');
      $(following?'#cbzFollowing':'#cbzBack').focus();
      refresh();
    } catch(error) { reportError(error.message); }
  }

  const close = () => { reset(); refresh(); };
  dialog.oncancel = event => { event.preventDefault(); close(); };
  for (const id of ['cbzClose','cbzExit','cbzBack','cbzPartsClose']) $('#'+id).onclick = close;
  function canResume() {
    return lastFile && lastFile.owner===account() && lastFile.id===recent?.id ||
      recent && window.PilhaFiles?.find(recent.id);
  }
  function resume() {
    if (!canResume()) return fileInput.click();
    const item = window.PilhaFiles?.find(recent.id) || lastFile?.item;
    if (item) return load(item.file,item,null,item===lastFile?.item && lastFile.batch.length ? lastFile.batch : null);
    const expected = recent;
    load(lastFile.file).then(()=>{
      if (book?.id===expected.id && !$('#cbzLink').hidden && page===expected.page &&
          (selected?.key||'')===expected.key && (selected?.issue||'')===expected.issue) start(selected);
    });
  }
  function openLocal(item) {
    choose();
    load(item.file,item);
  }
  $('#cbzLibrary').onclick = () => { close(); app.showView('files'); };
  $('#cbzCanonGuide').onclick = () => {
    const guide=canon;
    if (!guide) return;
    reset();refresh();guide.review();
  };
  $('#cbzDrop').onclick = () => fileInput.click();
  $('#cbzRecent').onclick = resume;
  fileInput.onchange = () => { loadFiles([...fileInput.files]); fileInput.value = ''; };
  $('#cbzChange').onclick = () => choose(origin);
  $('#cbzAnother').onclick = () => choose();
  $('#cbzDrop').ondragover = event => { event.preventDefault(); event.currentTarget.classList.add('over'); };
  $('#cbzDrop').ondragleave = event => event.currentTarget.classList.remove('over');
  $('#cbzDrop').ondrop = event => {
    event.preventDefault(); event.currentTarget.classList.remove('over');
    loadFiles([...event.dataTransfer.files]);
  };
  $('#cbzStart').onclick = () => start(selected);
  $('#cbzUnlinked').onclick = () => start(null);
  $('#cbzEdit').onclick = () => { link(null); $('#cbzQuery').select(); };
  $('#cbzQuery').oninput = () => search(true);
  $('#cbzRelink').onclick = () => {
    generation++; controller?.abort(); releaseImage();
    screen('Setup'); link(selected && resolve(selected.key,selected.issue));
  };
  $('#cbzViewList').onclick = () => {
    const key = selected.key;
    close();
    app.openEntry(key);
  };
  $('#cbzNext').onclick = next;
  $('#cbzPrev').onclick = () => show(page-1);
  $('#cbzRange').oninput = e => { $('#cbzPage').value = e.target.value; };
  $('#cbzRange').onchange = e => show(Number(e.target.value));
  $('#cbzPage').onchange = e => {
    const n = Number(e.target.value);
    if (e.target.validity.valid && n>=1) show(n);
    else controls();
  };
  $('#cbzPage').onkeydown = e => { if (e.key==='Enter') stage.focus(); };
  $('#cbzOut').onclick = () => { zoom = Math.max(.5,zoom-.25); size(); };
  $('#cbzIn').onclick = () => { zoom = Math.min(4,zoom+.25); size(); };
  $('#cbzFit').onclick = () => { fit = fit==='width'?'page':'width'; zoom = 1; size(); };
  new ResizeObserver(size).observe(stage);
  // Modal dialogs can't themselves enter native fullscreen. The document can.
  const full = $('#cbzFull');
  full.hidden = !document.fullscreenEnabled;
  let ownsFullscreen = false;
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else { await document.documentElement.requestFullscreen(); ownsFullscreen = true; }
    } catch { $('#cbzStatus').textContent = 'Tela cheia indisponível neste navegador.'; }
  };
  document.addEventListener('fullscreenchange',()=>{
    if (!document.fullscreenElement) ownsFullscreen = false;
    full.innerHTML = icon(document.fullscreenElement?'shrink':'full');
    full.title = document.fullscreenElement?'Sair da tela cheia':'Tela cheia';
    full.setAttribute('aria-label',full.title);
  });
  dialog.addEventListener('close',()=>{
    if (!dialog.open && ownsFullscreen && document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  });
  dialog.onkeydown = event => {
    if ($('#cbzViewer').hidden || event.target.tagName==='INPUT' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key==='ArrowRight') {
      if (!event.repeat || page<book.total) next();
    }
    else if (event.key==='ArrowLeft') show(page-1);
    else if (event.key==='Home') show(1);
    else if (event.key==='End') show(book.total);
    else if (event.key.toLowerCase()==='f') full.click();
    else return;
    event.preventDefault();
  };
  let touch;
  stage.addEventListener('touchstart',e=>{
    touch = e.touches.length===1 && stage.scrollWidth<=stage.clientWidth+1 ? e.touches[0] : null;
  },{passive:true});
  stage.addEventListener('touchend',e=>{
    if (!touch || e.touches.length) return;
    const dx = e.changedTouches[0].clientX-touch.clientX, dy = e.changedTouches[0].clientY-touch.clientY;
    touch = null;
    if (Math.abs(dx)>52 && Math.abs(dx)>2*Math.abs(dy)) dx<0 ? next() : show(page-1);
  },{passive:true});
  $('#sections').addEventListener('click',event=>{
    const button = event.target.closest('.read-cbz');
    if (!button) return;
    const key = button.closest('.comic-row')?.dataset.key || button.closest('[data-issue-row]').dataset.issueRow;
    choose(resolve(key,button.dataset.part));
  });
  $('#openCbz').onclick = () => choose();
  $('#lastCbz').onclick = () => { choose(); resume(); };
  window.PilhaReader = {
    reset(){ lastFile = null; reset(); window.PilhaCanon?.reset(); },refresh,openLocal,
    openCanon(item,guide) {
      const choice=resolve(guide.key,guide.issue);
      if (!choice) return guide.review('O vínculo mudou. Reabra o roteiro.');
      choose(choice);
      return load(item.file,item,guide,guide.batch);
    },
    releaseLocal(){ if (lastFile?.item) lastFile = null; }
  };
  refresh();
})();
