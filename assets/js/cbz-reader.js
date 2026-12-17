(() => {
  'use strict';
  const app = window.PilhaApp, model = window.PilhaCBZ, icon = window.pilhaIcon;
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
        <button id="cbzDrop">${icon('upload')}<strong>Escolher arquivo CBZ</strong><span>ou arraste o arquivo para cá</span></button>
        <input type="file" accept=".cbz" hidden id="cbzFile">
        <button id="cbzLibrary">${icon('folder')} Abrir Meus arquivos</button>
        <div id="cbzResume" hidden><p class="cbz-caption">Continue lendo</p><button id="cbzRecent"></button></div>
      </div>
      <div id="cbzLink" hidden>
        <div class="cbz-file"><span>${icon('file')}</span><div><strong id="cbzName"></strong><small id="cbzSize"></small></div><button id="cbzChange">Trocar</button></div>
        <h3>Vincular à minha pilha</h3>
        <p>Ao avançar depois da última página, a leitura selecionada será marcada como lida nas listas vinculadas.</p>
        <div id="cbzSelection" hidden><div id="cbzTarget"></div><button id="cbzEdit">Alterar</button></div>
        <div id="cbzSearchArea">
          <label class="search">${icon('search')}<input type="search" id="cbzQuery" maxlength="190" aria-label="Buscar história ou edição" placeholder="Buscar por título ou número da edição"></label>
          <div id="cbzResults"></div>
        </div>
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
    for (const id of ['Setup','Viewer','Finished']) $('#cbz'+id).hidden = id!==view;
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
      if (recent) last.querySelector('span').textContent = (resolve(recent.key,recent.issue)?.label || 'CBZ')+' · pág. '+recent.page+' de '+recent.total;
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
      $('#cbzRecent').textContent = (previous ? heading(previous) : 'Arquivo sem vínculo')+' · pág. '+recent.page+' de '+recent.total+
        (canResume() ? '' : ' — selecionar o mesmo CBZ');
    }
    message('');
    screen('Setup');
    $('#cbzDrop').focus();
  }
  function search() {
    choices ||= model.catalogue(app.reader.rows());
    const results = $('#cbzResults');
    const query = $('#cbzQuery').value;
    const hits = model.find(choices,query,80);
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
  function link(choice) {
    selected = choice;
    $('#cbzSelection').hidden = $('#cbzStart').hidden = !choice;
    $('#cbzSearchArea').hidden = !!choice;
    $('#cbzStart').textContent = page>1 ? 'Continuar na pág. '+page : 'Vincular e ler';
    if (choice) describe($('#cbzTarget'),choice);
    else search();
    message('');
  }
  async function load(file,item=null,guide=null) {
    if (!file || owner!==account()) return;
    const token = ++generation;
    $('#cbzDrop').disabled = true;
    message('Conferindo o arquivo…');
    try {
      const archive = await model.open(file);
      if (token!==generation || owner!==account()) return archive.close();
      book = archive;
      if (guide && (guide.id!==book.id || !guide.valid())) {
        book.close(); book=null;
        throw Error('A lista ou o arquivo mudou. Atualize a pasta e reabra o roteiro.');
      }
      localItem = item;
      book.file = file;
      book.title = model.titleFromFile(file.name) || file.name;
      const saved = model.bookmark(book.id,app.reader.points()[book.id]);
      const resume = saved?.total===book.total && !saved.done;
      page = resume ? saved.page : 1;
      fit = 'page'; zoom = 1;
      $('#cbzName').textContent = file.name;
      $('#cbzSize').textContent = book.total+' páginas'+(resume?' · parou na pág. '+page:'');
      $('#cbzChoose').hidden = true;
      $('#cbzLink').hidden = false;
      $('#cbzQuery').value = book.title;
      if (guide) {
        canon = guide;
        $('#cbzCanonGuide').hidden = false;
        $('#cbzRelink').hidden = true;
        return start(origin);
      }
      const previous = saved && resolve(saved.key,saved.issue);
      if (item && resume && (!saved.key || previous)) return start(previous);
      link(origin || previous);
      if (saved?.key && !origin && !selected) message('O vínculo anterior não está disponível. Escolha novamente.');
      if (selected) $('#cbzStart').focus();
    } catch (error) {
      if (token===generation) {
        if (guide) { reset(); guide.review(error.message); return; }
        if (lastFile?.file===file) lastFile = null;
        $('#cbzDrop').disabled = false;
        message(error.message);
      }
    }
  }
  function store(finish=false) {
    if (canon && !canon.valid()) throw Error('A lista mudou. Reabra a Leitura Canon.');
    if (selected) {
      const live = resolve(selected.key,selected.issue);
      if (!live || live.title!==selected.title || live.label!==selected.label) throw Error('A lista mudou. Revise o vínculo.');
    }
    return app.reader.store(owner,book.id,{page,total:book.total,key:selected?.key||'',issue:selected?.issue||'',at:Date.now(),done:finish},finish);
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
    $('#cbzNext').innerHTML = last ? (canon?'Concluir e seguir ':'Concluir ')+icon('done') : icon('next');
    if (canon) $('#cbzNext').title = last?'Concluir e seguir o roteiro':'Próxima página';
    $('#cbzNext').setAttribute('aria-label',last?(canon?'Concluir e seguir':'Concluir leitura'):'Próxima página');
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
        lastFile = {owner,id:book.id,file:book.file,item:localItem};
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
  function start(choice) {
    selected = choice;
    $('#cbzHeading').textContent = choice ? heading(choice) : book.title;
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
      const saved = store(true);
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
    } catch(error) { $('#cbzError').textContent = error.message; }
  }

  const close = () => { reset(); refresh(); };
  dialog.oncancel = event => { event.preventDefault(); close(); };
  for (const id of ['cbzClose','cbzExit','cbzBack']) $('#'+id).onclick = close;
  function canResume() {
    return lastFile && lastFile.owner===account() && lastFile.id===recent?.id ||
      recent && window.PilhaFiles?.find(recent.id);
  }
  function resume() {
    if (!canResume()) return fileInput.click();
    const item = window.PilhaFiles?.find(recent.id) || lastFile?.item;
    if (item) return load(item.file,item);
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
  fileInput.onchange = () => { load(fileInput.files[0]); fileInput.value = ''; };
  $('#cbzChange').onclick = () => choose(origin);
  $('#cbzAnother').onclick = () => choose();
  $('#cbzDrop').ondragover = event => { event.preventDefault(); event.currentTarget.classList.add('over'); };
  $('#cbzDrop').ondragleave = event => event.currentTarget.classList.remove('over');
  $('#cbzDrop').ondrop = event => {
    event.preventDefault(); event.currentTarget.classList.remove('over');
    load(event.dataTransfer.files[0]);
  };
  $('#cbzStart').onclick = () => start(selected);
  $('#cbzUnlinked').onclick = () => start(null);
  $('#cbzEdit').onclick = () => { link(null); $('#cbzQuery').select(); };
  $('#cbzQuery').oninput = search;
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
      return load(item.file,item,guide);
    },
    releaseLocal(){ if (lastFile?.item) lastFile = null; }
  };
  refresh();
})();
