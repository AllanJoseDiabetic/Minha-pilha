(() => {
  const app=window.PilhaApp,$=selector=>document.querySelector(selector);
  const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  let query='',filter='all',limit=18,scope='lists',tag='',owner=app.personal.account();
  const homeButton=document.createElement('button');homeButton.id='homeViewBtn';homeButton.className='workspace-link';homeButton.innerHTML='<span>⌂</span> Início';homeButton.onclick=()=>app.showView('home');$('.workspace-nav').prepend(homeButton);
  const panel=document.createElement('section');panel.id='homePanel';panel.className='home-panel';panel.setAttribute('aria-labelledby','homeTitle');
  const icon = window.pilhaIcon;
  panel.innerHTML=`<header class="home-welcome">
      <div id="heroPanels" aria-hidden="true"></div>
      <div class="hero-content">
        <p id="homeGreeting"></p>
        <h1 id="homeTitle"></h1>
        <p class="home-description" id="homeDescription"></p>
        <div class="home-hero-actions">
          <button id="homeContinueBtn"></button>
          <button id="homeCreateBtn">${icon('add')} Criar lista</button>
        </div>
      </div>
      <div class="hero-paging"><div id="heroDots"></div>
        <button id="heroPrev" aria-label="Destaque anterior">${icon('prev')}</button>
        <button id="heroNext" aria-label="Próximo destaque">${icon('next')}</button>
      </div>
    </header>
    <button id="lastCbz" hidden>${icon('book')}<b>Retomar CBZ</b><span></span>${icon('next')}</button>
    <div class="home-section-heading">
      <h2>Explorar biblioteca</h2>
      <p id="homeCount"></p>
      <div class="home-search-row"><label class="search">${icon('search')}<input id="homeSearch" type="search" placeholder="Buscar na biblioteca" aria-label="Buscar na página inicial"><kbd>/</kbd></label></div>
      <button id="filtersBtn" aria-expanded="false" aria-controls="homeOptions">${icon('filters')} Filtros</button>
    </div>
    <div class="home-filters" role="group" aria-label="Filtrar biblioteca"><button data-home-filter="all" class="active" aria-pressed="true">Tudo</button><button data-home-filter="DC" aria-pressed="false">DC</button><button data-home-filter="Marvel" aria-pressed="false">Marvel</button><button data-home-filter="Dark Horse" aria-pressed="false">Dark Horse</button><button data-home-filter="personal" aria-pressed="false">Minhas listas</button><button id="homeImportBtn">${icon('upload')} Importar lista</button></div>
    <div id="homeOptions" hidden class="reading-filters"><label for="homeScope">Buscar em<select id="homeScope"><option value="lists">Listas</option><option value="editions">Edições de todas as listas</option></select></label><label for="homeTag">Tag pessoal<select id="homeTag"><option value="">Todas as tags</option></select></label></div><div id="editionResults" hidden></div><div id="homeCards" class="home-grid"></div><div id="homeEmpty" class="home-empty" hidden><h3>A próxima lista pode ser sua.</h3><p>Crie uma lista ou tente outra busca.</p><button class="dialog-primary" id="homeEmptyCreate">Criar lista</button></div><button class="dialog-secondary home-more" id="homeMoreBtn">Mostrar mais histórias</button>
    <p class="home-credits">Imagens do catálogo: créditos e fontes nos cartões. Personagens e artes pertencem aos respectivos criadores e editoras.</p>`;
  $('#libraryPanel').before(panel);
  function art(order) {
    if(order.personal)return {url:order.cover||window.PilhaMedia.cover(order.title,window.MINHA_PILHA_THEME_FOR?.(order)?.accent||'#d4b76c','orbit',order.family==='Mangás'?'manga':'comic')};
    return window.PILHA_CATALOGUE_COVERS?.[order.id]||{url:window.PilhaMedia.cover(order.title)};
  }
  const fallbackImages=new Map();
  function artwork(order) { if(order.personal&&!order.cover){if(!fallbackImages.has(order.title))fallbackImages.set(order.title,art(order));return fallbackImages.get(order.title);}return art(order); }
  const highlights = ['batman-reading-order-the-modern-age-post-crisis','spider-man-reading-order-the-spectacular-peter-parker-guide','wonder-woman-reading-order','superman-modern-age-reading-order','daredevil-reading-order'];
  let slides=[],slide=0,heroId;
  function name(order) {
    if (order.personal) return order.title;
    return order.title.split(' Reading Order')[0].split(' — ')[0];
  }
  function subtitle(order) {
    if (order.personal) return order.family;
    if (order.id===highlights[0]) return 'Era Moderna · Pós-Crise';
    if (order.id===highlights[1]) return 'The Spectacular Peter Parker Guide';
    return order.title.split(' — ')[1] || order.title.split(' Reading Order')[1]?.replace(/^[, (]+|\)$/g,'') || order.family;
  }
  function drawHero() {
    const feature=slides[slide], progress=feature.progress;
    const started=(progress.read || progress.partial || feature.bookmarked) && progress.read<progress.total;
    const focused=artwork(feature);
    if (heroId!==feature.id || feature.personal) {
      heroId=feature.id;
      $('#heroPanels').innerHTML='<img src="'+escape(focused.url)+'" alt="" fetchpriority="high">';
    }
    $('#homeGreeting').textContent = started ? 'Continue lendo' : 'Em destaque';
    $('#homeTitle').textContent = name(feature);
    $('#homeDescription').textContent = subtitle(feature)+'  ·  '+(started?progress.read+' de ':'')+progress.total+' histórias';
    $('#homeContinueBtn').innerHTML=icon('book')+(started?'Continuar leitura':'Abrir lista');
    $('#homeContinueBtn').onclick=()=>app.openOrder(feature.id);
    $('#heroDots').innerHTML=slides.map((o,i)=>'<button aria-label="Mostrar '+escape(name(o))+'" aria-pressed="'+(i===slide)+'"></button>').join('');
    [...$('#heroDots').children].forEach((button,i)=>button.onclick=()=>{slide=i;drawHero();$('#heroDots').children[i].focus({preventScroll:true});});
  }
  $('#heroNext').onclick=()=>{slide=(slide+1)%slides.length;drawHero();};
  $('#heroPrev').onclick=()=>{slide=(slide+slides.length-1)%slides.length;drawHero();};
  $('#filtersBtn').onclick=()=>{
    const options=$('#homeOptions');
    options.hidden=!options.hidden;
    $('#filtersBtn').setAttribute('aria-expanded',String(!options.hidden));
  };
  function refresh() {
    if(owner!==app.personal.account()){owner=app.personal.account();tag='';query='';$('#homeSearch').value='';limit=18;slide=0;heroId=null;filter='all';scope='lists';$('#homeScope').value=scope;}
    const progress=app.getProgress(),tagsFor=id=>progress.tags[id]?window.PilhaReadingModel.parseTags(progress.tags[id]):[];
    const allTags=[...new Set(Object.values(progress.tags).flatMap(value=>window.PilhaReadingModel.parseTags(value)))].sort((a,b)=>a.localeCompare(b));
    if(!allTags.includes(tag))tag='';
    $('#homeTag').innerHTML='<option value="">Todas as tags</option>'+allTags.map(t=>`<option value="${escape(t)}">${escape(t)}</option>`).join('');$('#homeTag').value=tag;
    const catalogue=app.catalogue();
    const bookmarked=id=>!!(progress.current[id] || progress.current['canon:'+id]);
    const started=catalogue.filter(o=>(o.progress.read||o.progress.partial||bookmarked(o.id))&&o.progress.read<o.progress.total);
    const active=started.find(o=>o.id===progress.lastSelectedOrder)||started[0];
    if(active)active.bookmarked=bookmarked(active.id);
    slides=[active,...highlights.map(id=>catalogue.find(o=>o.id===id))].filter((o,i,a)=>o&&a.indexOf(o)===i).slice(0,5);
    if(slide>=slides.length)slide=0;
    drawHero();
    $('#homeSearch').placeholder=scope==='editions'?'Título ou número da edição':'Buscar na biblioteca';
    $('#filtersBtn').classList.toggle('applied',!!tag||scope==='editions');
    const filtered=catalogue.filter(order=>(filter==='all'||filter==='personal'&&order.personal||order.publisher===filter)&&(!tag||tagsFor(order.id).includes(tag))&&(scope==='editions'||normalize([order.title,order.family,order.publisher].join(' ')).includes(query)));
    const allowed=new Set(filtered.map(o=>o.id));
    const results=scope==='editions'?window.PilhaReadingModel.search(app.reading.entries().filter(e=>allowed.has(e.orderId)),query):[];
    $('#editionResults').hidden=scope!=='editions';$('#homeCards').hidden=scope==='editions';
    $('#editionResults').innerHTML=results.slice(0,limit).map(e=>`<article class="history-row"><div><small>${escape(e.orderTitle)}</small><h3>${escape(e.title)}</h3><p>${escape(e.details||'')}</p></div><button class="dialog-secondary" data-result="${escape(e.key)}">Ver na lista</button></article>`).join('')||'<p class="reading-empty">'+(query?'Nenhuma edição encontrada. Tente outro título ou número.':'Digite um título ou número de edição para pesquisar na biblioteca inteira.')+'</p>';
    const curated=[highlights[0],highlights[1],highlights[2],'wolverine-reading-order',highlights[3],'x-men-complete-reading-order','flash-reading-order',highlights[4]];
    const rank=o=>o.personal?-1:curated.includes(o.id)?curated.indexOf(o.id):curated.length;
    const sorted=filtered.sort((a,b)=>rank(a)-rank(b));
    $('#homeCount').textContent=`${filtered.length} ${filtered.length===1?'lista':'listas'}`;
    $('#homeCards').innerHTML=sorted.slice(0,limit).map(order=>{
      const image=artwork(order),stats=order.progress;
      const favorite=!!progress.favoriteOrders[order.id];
      return `<article class="home-card">
        <button class="home-card-open" data-open="${escape(order.id)}" aria-label="Abrir ${escape(order.title)}">
          <span class="home-card-art"><img class="${image.fit==='contain'?'cover-contain':''}" src="${escape(image.url)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="home-card-tag" data-publisher="${escape(order.publisher)}">${escape(order.personal?order.family:order.publisher)}</span></span>
          <span class="home-card-copy"><strong>${escape(name(order))}</strong>
            <span class="home-card-family">${escape(subtitle(order))}</span>
            <span class="home-card-progress">${stats.read} de ${stats.total} itens <b>${stats.pct}%</b></span>
            <span class="bar"><span style="width:${stats.pct}%"></span></span>
          </span>
        </button>
        <button class="card-star" data-star="${escape(order.id)}" aria-label="Favoritar ${escape(name(order))}" aria-pressed="${favorite}">${icon('star')}</button>
        <div class="home-card-tools"><button data-tags="${escape(order.id)}">${icon('tag')}${escape(tagsFor(order.id).join(', ')||'Tags')}</button>
        ${order.personal?`<button data-edit="${escape(order.id)}">Editar</button><button data-share="${escape(order.id)}">Compartilhar</button>`:image.source?`<a class="home-card-credit" href="${escape(image.source)}" target="_blank" rel="noopener noreferrer">${escape(image.credit)} ↗</a>`:''}</div>
      </article>`;
    }).join('');
    $('#homeEmpty').hidden=scope==='editions'||filtered.length>0;$('#homeMoreBtn').hidden=(scope==='editions'?results.length:filtered.length)<=limit;if(scope==='editions')$('#homeCount').textContent=`${results.length} resultados em ${new Set(results.map(e=>e.orderId)).size} listas`;$('#homeMoreBtn').textContent=scope==='editions'?'Mostrar mais edições':'Mostrar mais histórias';
    document.querySelectorAll('[data-home-filter]').forEach(button=>{const active=button.dataset.homeFilter===filter;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
    panel.querySelectorAll('img').forEach(image=>{image.onerror=()=>{image.hidden=true;image.parentElement.classList.add('art-unavailable');};});
  }
  $('#homeCards').onclick=event=>{const button=event.target.closest('button');if(!button)return;if(button.dataset.star){app.toggleFavorite(button.dataset.star);panel.querySelector('[data-star="'+CSS.escape(button.dataset.star)+'"]')?.focus({preventScroll:true});}if(button.dataset.tags)window.PilhaExtras.tags(button.dataset.tags);if(button.dataset.open)app.openOrder(button.dataset.open);if(button.dataset.edit)window.PilhaPersonalUI.edit(button.dataset.edit);if(button.dataset.share)window.PilhaPersonalUI.share(button.dataset.share);};
  for(const id of ['#homeCreateBtn','#homeEmptyCreate'])$(id).onclick=()=>$('#newPersonalBtn').click();
  $('#homeImportBtn').onclick=()=>$('#importPersonalBtn').click();
  $('#homeScope').onchange=e=>{scope=e.target.value;limit=18;refresh();};
  $('#homeTag').onchange=e=>{tag=e.target.value;limit=18;refresh();};
  $('#editionResults').onclick=e=>{const target=e.target.closest('[data-result]');if(target)app.openEntry(target.dataset.result);};
  $('#homeSearch').oninput=event=>{query=normalize(event.target.value.trim());limit=18;refresh();};
  document.querySelectorAll('[data-home-filter]').forEach(button=>button.onclick=()=>{filter=button.dataset.homeFilter;limit=18;refresh();});
  $('#homeMoreBtn').onclick=()=>{limit+=18;refresh();};
  window.PilhaHome={refresh};refresh();app.showView('home',false);
})();
