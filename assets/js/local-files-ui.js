(() => {
  'use strict';
  const app = window.PilhaApp, model = window.PilhaLocalFiles, icon = window.pilhaIcon;
  const account = () => app.personal.account();
  const $ = s => document.querySelector(s);
  const el = (tag,cls,text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text!=null) node.textContent = text;
    return node;
  };
  const button = el('button','workspace-link');
  button.id = 'filesViewBtn';
  button.innerHTML = icon('folder')+'<span><span class="nav-long">Meus </span>arquivos</span><small hidden></small>';
  button.setAttribute('aria-label','Meus arquivos');
  button.setAttribute('aria-pressed','false');
  button.onclick = () => app.showView('files');
  $('#readingViewBtn').before(button);
  const panel = el('section');
  panel.id = 'filesPanel';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby','filesTitle');
  panel.innerHTML = `
    <div class="files-header">
      <div><p class="files-kicker">Biblioteca local</p><h1 id="filesTitle">Meus arquivos</h1></div>
      <div id="filesActions">
        <button id="filesRefresh" hidden>${icon('refresh')}Atualizar</button>
        <button id="filesPick" class="files-primary">${icon('folder')}<span>Escolher pasta</span></button>
        <button id="filesMulti">${icon('file')}<span>Selecionar CBZ</span></button>
        <input type="file" hidden webkitdirectory multiple id="filesDirectory">
        <input type="file" hidden accept=".cbz" multiple id="filesInput">
      </div>
    </div>
    <div id="filesSource" hidden>
      ${icon('folder')}<strong></strong><span></span>
      <button id="filesDisconnect" title="Desconectar sem excluir arquivos">Desconectar</button>
    </div>
    <div id="filesNotice" role="status"></div>
    <button id="filesTemporary" hidden>${icon('folder')}Selecionar pasta uma vez</button>
    <button id="filesReconnect" class="files-primary" hidden>${icon('link')}Reconectar pasta</button>
    <div id="filesIntro">
      <div class="files-art" aria-hidden="true"><i></i><i></i><i></i><b>CBZ</b></div>
      <div class="files-copy"><h2>Suas HQs, capa a capa</h2>
        <p>Escolha a pasta dos seus quadrinhos. Os CBZ das subpastas também aparecem aqui, com capa e página salva.</p>
        <button id="filesBegin" class="files-primary">${icon('folder')}Escolher pasta</button>
        <button id="filesInstead">Selecionar vários CBZ</button>
      </div>
    </div>
    <div id="filesBrowser" hidden>
      <div class="files-tools">
        <label>${icon('search')}<input type="search" id="filesSearch" placeholder="Buscar HQ ou pasta" aria-label="Buscar HQ ou pasta" maxlength="160"></label>
        <select id="filesSort" aria-label="Ordenar arquivos">
          <option value="recent">Mais recentes</option><option value="title">Título A–Z</option><option value="folder">Por pasta</option>
        </select>
      </div>
      <div id="filesFolders" role="group" aria-label="Filtrar por pasta"></div>
      <section id="filesResume" hidden>
        <div class="files-heading"><h2>Continue lendo</h2><div>
          <button id="filesLeft" aria-label="Leituras anteriores">${icon('prev')}</button>
          <button id="filesRight" aria-label="Próximas leituras">${icon('next')}</button>
        </div></div>
        <div id="filesRail"></div>
      </section>
      <div class="files-heading"><h2 id="filesGridTitle"></h2><span id="filesTotal"></span></div>
      <div id="filesGrid"></div>
      <button id="filesMore" hidden>Mostrar mais</button>
      <div id="filesEmpty" hidden>Nenhum CBZ encontrado com esses filtros. <button>Limpar filtros</button></div>
      <details id="filesErrors" hidden><summary></summary><ul></ul></details>
    </div>
    <p class="files-privacy">${icon('book')}<span>Os CBZ e as capas ficam neste aparelho. Entre na sua conta para sincronizar a página de leitura.</span></p>
  `;
  $('#libraryPanel').before(panel);

  const dirInput = $('#filesDirectory'), multiInput = $('#filesInput');
  const hasHandle = typeof window.showDirectoryPicker==='function';
  const hasDirectory = hasHandle || 'webkitdirectory' in dirInput;
  if (!hasDirectory) {
    $('#filesPick').hidden = $('#filesBegin').hidden = true;
    $('.files-copy p').textContent = 'Selecione vários arquivos CBZ de uma vez para ver as capas e retomar suas leituras.';
    $('#filesInstead').className = 'files-primary';
  }
  const notice = text => { $('#filesNotice').textContent = text; };
  const count = n => n===1?'1 arquivo':n+' arquivos';
  let items = [], source = null, handle = null, checked = false, busy = false;
  let limit = 36, folder = '', job, revision = 0, queued, pickerOwner;

  // Store only a read-only directory handle, isolated by account and by site.
  // Directory inputs and individual files stay in memory until the tab is closed.
  function remember(action,value) {
    const key = location.pathname.replace(/index\.html$/,'')+'|'+(account()?'uid:'+account():'guest');
    return new Promise((resolve,reject)=>{
      const open = indexedDB.open('minha-pilha-files',1);
      open.onupgradeneeded = () => open.result.createObjectStore('folders');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('folders',action==='get'?'readonly':'readwrite');
          const store = tx.objectStore('folders');
          const request = action==='put'?store.put(value,key):store[action](key);
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        } catch (error) { reject(error); }
        finally { db.close(); }
      };
    });
  }

  // Keep only small previews in memory. Decode one cover at a time near the viewport.
  const pending = new Map();
  let drawing = false;
  const covers = new Map();
  const observer = new IntersectionObserver(entries=>{
    for (const entry of entries) {
      const target = entry.target;
      if (entry.isIntersecting && target.isConnected && target.book) pending.set(target,target.book);
      else pending.delete(target);
    }
    draw();
  },{rootMargin:'250px'});
  async function thumbnail(item,signal) {
    const book = await window.PilhaCBZ.open(item.file);
    try {
      const blob = await book.page(1,signal);
      const image = new Image(), url = URL.createObjectURL(blob);
      try {
        image.src = url;
        await image.decode();
        const canvas = el('canvas');
        canvas.width = 350;
        canvas.height = 510;
        const scale = Math.max(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight);
        const width = image.naturalWidth*scale, height = image.naturalHeight*scale;
        canvas.getContext('2d').drawImage(image,(canvas.width-width)/2,0,width,height);
        return canvas.toDataURL('image/jpeg',.8);
      } finally { URL.revokeObjectURL(url); }
    } finally { await book.close(); }
  }
  function paint(target,src) {
    const img = el('img');
    img.alt = '';
    img.src = src;
    target.replaceChildren(img);
    observer.unobserve(target);
    delete target.book;
  }
  async function draw() {
    if (drawing) return;
    drawing = true;
    try {
      while (pending.size) {
        const [target,item] = pending.entries().next().value;
        pending.delete(target);
        const signal = job.signal;
        if (signal.aborted || !target.isConnected) continue;
        try {
          let src = covers.get(item.id);
          if (!src) {
            src = await thumbnail(item,signal);
            if (signal.aborted) continue;
            if (covers.size>=72) covers.delete(covers.keys().next().value);
            covers.set(item.id,src);
          }
          if (target.isConnected) paint(target,src);
        } catch {
          observer.unobserve(target);
          target.title = 'Capa indisponível';
        }
      }
    } finally { drawing = false; }
  }
  function card(item,point,wide=false) {
    const node = el('button',wide?'files-card files-wide':'files-card');
    node.title = item.path;
    const cover = el('span','files-cover');
    cover.innerHTML = icon('book');
    const src = covers.get(item.id);
    if (src) paint(cover,src);
    else { cover.book = item; observer.observe(cover); }
    const text = el('span','files-info');
    const badge = point?.done ? (item.part?'Parte lida':'Concluído') : point ? 'Pág. '+point.page+' de '+point.total :
      item.total===1?'1 página':item.total+' páginas';
    text.append(el('strong','',item.title),el('small','',item.folder || source.rootName || 'Avulsos'));
    const status = el('span','files-status',badge);
    if (point?.done) status.insertAdjacentHTML('afterbegin',icon('done'));
    text.append(status);
    if (point) {
      const bar = el('span','files-progress');
      const fill = el('span');
      fill.style.width = (point.page/item.total*100)+'%';
      bar.append(fill);
      text.append(bar);
      node.classList.add(point.done?'files-read':'files-active');
    }
    node.append(cover,text);
    if (wide) node.insertAdjacentHTML('beforeend',icon('next'));
    node.onclick = () => window.PilhaReader.openLocal(item);
    return node;
  }
  function arrows() {
    const rail = $('#filesRail');
    $('#filesLeft').parentNode.hidden = rail.scrollWidth<=rail.clientWidth+1;
    $('#filesLeft').disabled = rail.scrollLeft<=1;
    $('#filesRight').disabled = rail.scrollLeft+rail.clientWidth>=rail.scrollWidth-1;
  }
  function render() {
    observer.disconnect();
    pending.clear();
    const points = app.reader.points();
    const order = $('#filesSort').value;
    const {current,matches} = model.select(items,points,{folder,query:$('#filesSearch').value,order});
    const rail = $('#filesRail'), grid = $('#filesGrid');
    const left = rail.scrollLeft;
    rail.replaceChildren(...current.map(item=>card(item,model.progress(item,points),true)));
    $('#filesResume').hidden = !current.length;
    rail.scrollLeft = left;
    arrows();
    $('#filesGridTitle').textContent = $('#filesSearch').value ? 'Resultados' :
      order==='recent' ? 'Arquivos recentes' : order==='folder' ? 'Por pasta' : 'Todos os títulos';
    $('#filesTotal').textContent = count(matches.length);
    const fragment = document.createDocumentFragment();
    let group;
    for (const item of matches.slice(0,limit)) {
      if (order==='folder' && item.folder!==group) {
        group = item.folder;
        fragment.append(el('h3','',group || source.rootName || 'Avulsos'));
      }
      fragment.append(card(item,model.progress(item,points)));
    }
    grid.replaceChildren(fragment);
    $('#filesEmpty').hidden = !!matches.length || !items.length;
    $('#filesMore').hidden = matches.length<=limit;
    $('#filesMore').textContent = 'Mostrar mais ('+Math.max(0,matches.length-limit)+')';
  }
  function refresh() {
    if (account()!==owner || panel.hidden || !items.length || $('#cbzDialog').open) return;
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(()=>{
      if (!panel.hidden && !$('#cbzDialog').open) render();
    });
  }
  function folders() {
    const bar = $('#filesFolders');
    bar.replaceChildren();
    const names = new Set(items.map(item=>item.folder).filter(Boolean));
    bar.hidden = !names.size;
    if (!names.has(folder)) folder = '';
    for (const name of ['',...names]) {
      const b = el('button','',name || 'Todas as pastas');
      b.setAttribute('aria-pressed',String(folder===name));
      if (name) b.insertAdjacentHTML('afterbegin',icon('folder'));
      b.onclick = () => {
        folder = name;
        for (const other of bar.children) other.setAttribute('aria-pressed',String(b===other));
        limit = 36;
        render();
      };
      bar.append(b);
    }
  }
  function clearFilters() {
    folder = '';
    $('#filesSearch').value = '';
    limit = 36;
    $('#filesRail').scrollLeft = 0;
  }
  function controls() {
    const loaded = !!source || !!handle;
    $('#filesIntro').hidden = loaded || busy;
    $('#filesActions').hidden = !loaded && !busy;
    $('#filesSource').hidden = !loaded;
    $('#filesSource strong').textContent = source?.rootName || handle?.name || 'Arquivos avulsos';
    $('#filesSource span').textContent = source ? count(items.length) : '';
    $('#filesRefresh').hidden = !source;
    $('#filesRefresh').disabled = busy;
    $('#filesPick span').textContent = loaded?'Trocar pasta':'Escolher pasta';
    $('#filesPick').disabled = $('#filesMulti').disabled = busy;
    $('#filesBrowser').hidden = !source || (busy && !items.length);
    $('#filesReconnect').hidden = !handle || !!source || busy;
    const total = button.querySelector('small');
    total.hidden = !items.length;
    total.textContent = items.length;
  }
  function release() {
    cancelAnimationFrame(queued);
    observer.disconnect();
    pending.clear();
    covers.clear();
    window.PilhaReader.releaseLocal();
    items = [];
    source = null;
    for (const selector of ['#filesRail','#filesGrid','#filesFolders','#filesErrors ul']) $(selector).replaceChildren();
    $('#filesErrors').hidden = true;
    $('#filesErrors').open = false;
    $('#filesErrors summary').textContent = '';
  }
  let owner = account();
  function reset() {
    revision++;
    job?.abort();
    checked = busy = false;
    handle = null;
    $('#filesTemporary').hidden = true;
    owner = account();
    release();
    clearFilters();
    pickerOwner = undefined;
    dirInput.value = multiInput.value = '';
    notice('');
    controls();
  }
  async function disconnect() {
    reset();
    checked = true;
    const token = revision;
    try { await remember('delete'); }
    catch { if (revision===token) notice('Pasta desconectada desta aba. Não foi possível conferir a permissão salva no navegador.'); }
    if (revision===token) $(hasDirectory?'#filesBegin':'#filesInstead').focus();
  }
  async function scan(directory,files,refreshing=false) {
    job?.abort();
    job = new AbortController();
    const signal = job.signal;
    const token = ++revision;
    checked = busy = true;
    $('#filesTemporary').hidden = true;
    controls();
    notice('Procurando arquivos CBZ…');
    try {
      const found = directory ? await model.fromFolder(directory,signal) : model.fromInput(files);
      if (token!==revision) return;
      if (!found.items.length && !refreshing) {
        notice('Nenhum CBZ encontrado. Escolha outra pasta ou selecione arquivos com a extensão .cbz.');
        return;
      }
      let warning = '';
      try {
        if (directory) await remember('put',directory);
        else if (hasHandle) await remember('delete');
      } catch { warning = 'Não foi possível atualizar a pasta salva neste navegador. '; }
      if (token!==revision) return;
      if (!refreshing || source?.rootName!==found.rootName) clearFilters();
      release();
      source = found;
      handle = directory;
      controls();
      const bad = [];
      let done = 0, lastPaint = 0;
      const publish = () => {
        items = found.items.filter(item=>item.id);
        folders();
        controls();
        render();
        lastPaint = performance.now();
      };
      for (const item of found.items) {
        await model.index(item);
        if (token!==revision) return;
        if (item.error) bad.push(item);
        done++;
        if (done<found.items.length && (done===1 || performance.now()-lastPaint>700)) {
          notice('Conferindo '+done+' de '+found.items.length+' CBZ…');
          publish();
          await new Promise(resolve=>setTimeout(resolve,0));
          if (token!==revision) return;
        }
      }
      publish();
      const errors = $('#filesErrors');
      errors.hidden = !bad.length;
      errors.querySelector('summary').textContent = 'Não foi possível abrir '+count(bad.length);
      for (const item of bad) errors.querySelector('ul').append(el('li','',item.path+' — '+item.error));
      if (found.skipped) warning += 'Alguns arquivos ou pastas estão inacessíveis. ';
      if (!items.length) warning += 'Nenhum CBZ disponível nesta seleção. ';
      else if (!directory) warning += 'Seleção temporária. Para atualizar ou voltar depois, selecione novamente.';
      notice(warning);
    } catch (error) {
      if (token!==revision) return;
      if (error.name!=='AbortError') notice('Não consegui acessar a pasta. Selecione-a de novo ou escolha os CBZ.');
    } finally {
      if (token===revision) { busy=false; controls(); }
    }
  }
  function selectInput(input) {
    pickerOwner = owner;
    input.click();
  }
  async function pick() {
    if (!hasHandle) return selectInput(dirInput);
    const token = ++revision;
    try {
      const directory = await window.showDirectoryPicker({mode:'read',id:'minha-pilha'});
      if (token===revision) scan(directory);
    } catch (error) {
      if (token!==revision || error.name==='AbortError') return;
      $('#filesTemporary').hidden = !('webkitdirectory' in dirInput);
      notice('O navegador não conseguiu manter o acesso à pasta. Tente uma seleção temporária.');
    }
  }
  async function access(prompt) {
    const token = revision;
    const directory = handle;
    try {
      const result = prompt ? await directory.requestPermission({mode:'read'}) :
        await directory.queryPermission({mode:'read'});
      if (token!==revision) return;
      if (result==='granted') return scan(directory,null,true);
      notice('Autorize a leitura desta pasta ou escolha outra.');
    } catch {
      if (token===revision) notice('A pasta ficou indisponível. Escolha a pasta novamente.');
    }
    controls();
  }
  let restoring;
  async function restore() {
    if (checked || busy) { refresh(); return; }
    checked = true;
    if (!hasHandle) return;
    const token = revision;
    try {
      const saved = await remember('get');
      if (!saved || token!==revision) return;
      handle = saved;
      controls();
      await access(false);
    } catch { /* Manual selection still works when IndexedDB is unavailable. */ }
  }

  function show() {
    if (!restoring) restoring=restore().finally(()=>{ restoring=null; });
    return restoring;
  }
  $('#filesTemporary').onclick = () => selectInput(dirInput);
  $('#filesBegin').onclick = $('#filesPick').onclick = pick;
  $('#filesMulti').onclick = $('#filesInstead').onclick = () => selectInput(multiInput);
  for (const input of [dirInput,multiInput]) {
    input.onchange = () => {
      const files = Array.from(input.files);
      input.value = '';
      if (files.length && pickerOwner===owner && owner===account()) scan(null,files);
      pickerOwner = undefined;
    };
  }
  $('#filesRefresh').onclick = () => handle ? access(true) :
    selectInput(source.rootName ? dirInput : multiInput);
  $('#filesDisconnect').onclick = disconnect;
  $('#filesReconnect').onclick = () => access(true);
  $('#filesSearch').oninput = $('#filesSort').onchange = () => { limit=36; render(); };
  $('#filesEmpty button').onclick = () => { clearFilters(); folders(); render(); };
  $('#filesMore').onclick = () => { limit+=36; render(); };
  const rail = $('#filesRail');
  rail.onscroll = arrows;
  new ResizeObserver(arrows).observe(rail);
  for (const [id,direction] of [['Left',-1],['Right',1]]) {
    $('#files'+id).onclick = () => rail.scrollBy({left:direction*(rail.firstElementChild.offsetWidth+14),behavior:'smooth'});
  }
  window.PilhaFiles = {show,refresh,following:item=>model.following(items,item),
    // Keep unreadable siblings in the sequence so a damaged final part cannot be mistaken for the end.
    siblings:item=>window.PilhaCBZ.parts.family(item,source?.items?.includes(item)?source.items:[]),
    available:()=>busy?null:items.slice(),
    find:id=>items.find(item=>item.id===id),
    changeAccount(){ reset(); restoring=null; if (!panel.hidden) show(); }};
  controls();
})();
