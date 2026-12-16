(() => {
  const icon = window.pilhaIcon, $ = s=>document.querySelector(s);
  const decorate = (id,name,label) => {
    const button = $(id);
    if (label) {
      const count = button.querySelector('small');
      button.innerHTML = icon(name)+'<span>'+label+'</span>';
      if (count) button.append(count);
    } else button.insertAdjacentHTML('afterbegin',icon(name));
  };
  decorate('#homeViewBtn','home','Início');
  decorate('#libraryViewBtn','library','Biblioteca');
  decorate('#shelfViewBtn','shelf','Minha estante');
  decorate('#readingViewBtn','diary','Diário');
  $('#readingViewBtn').querySelector('span').insertAdjacentHTML('beforeend','<span class="nav-long"> de leitura</span>');
  $('#shelfViewBtn').querySelector('span').innerHTML='<span class="nav-long">Minha </span>estante';
  decorate('#newPersonalBtn','add','Criar lista');
  decorate('#importPersonalBtn','upload','Importar lista');
  decorate('#manageShares','link','Meus links públicos');
  decorate('#openCbz','book');
  decorate('#exportBtn','download','Salvar backup');
  decorate('#restoreBtn','upload','Restaurar');
  $('#topMenu summary').innerHTML = icon('menu');
  $('#mobileNavBtn').innerHTML = icon('menu')+' Universo';
  for (const el of document.querySelectorAll('.nav-search>span,.toolbar .search>span')) el.innerHTML=icon('search');
  const menu = $('#topMenu');
  document.addEventListener('click',e=>{ if (!menu.contains(e.target) || e.target.closest('button')) menu.open=false; });
  document.addEventListener('keydown',e=>{ if (e.key==='Escape' && menu.open) {menu.open=false;menu.querySelector('summary').focus();} });
  const sidebar = $('#sidebar');
  sidebar.addEventListener('click',event=>{
    if(event.target.closest('.workspace-link,.personal-tools button')) {
      sidebar.classList.remove('nav-open');
      $('#mobileNavBtn').setAttribute('aria-expanded','false');
    }
  });
})();
