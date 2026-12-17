(() => {
  const paths = {
    canon:'M5 7a2 2 0 1 0 0-4 2 2 0 1 0 0 4Zm2-2h9a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h12m-4-4 4 4-4 4',
    folder:'M2 7V5a1 1 0 0 1 1-1h6l2 3h10a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7Zm0 3h20',
    refresh:'M20 4v6h-6M4 20v-6h6M20 10a8.3 8.3 0 0 0-15-3m-1 7a8.3 8.3 0 0 0 15 3',
    book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1Z',
    library:'M3 4v16M7 4v16M11 5v15M15 4l5 16M3 8h4M3 16h4',
    shelf:'M5 4q0-1 1-1h12q1 0 1 1v17l-7-5-7 5Z',
    diary:'M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM4 17h15M8 7h7m-7 4h5',
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
    upload:'M12 15V3m-5 5 5-5 5 5M3 15v5h18v-5',
    download:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
    user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 6 0 0 1 16 0',
    star:'M12 2 15 8.6l7 .9-5.2 5 .99 7L12 18l-6 3.5 1.2-7-5.2-5 7-.9Z',
    next:'m9 5 7 7-7 7', prev:'m15 5-7 7 7 7', arrow:'M4 12h16m-7-7 7 7-7 7',
    link:'M9 15l6-6M8 9l-3 3a5 5 0 1 0 7 7l2-2m2-2 3-3a5 5 0 1 0-7-7l-2 2',
    add:'M12 4v16M4 12h16', close:'M5 5l14 14M5 19 19 5', menu:'M3 5h18M3 12h18M3 19h18',
    filters:'M4 7h5m4 0h7M4 17h10m4 0h2M9 4v6m7 4v6',
    full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
    shrink:'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
    minus:'M5 12h14', fit:'M4 4v16M20 4v16M7 12h10m-7-3-3 3 3 3m4-6 3 3-3 3',
    done:'m4 12 5 5L20 6', tag:'M3 3h9l10 10-9 9L3 12ZM8 8h.01',
    file:'M14 2H5v20h14V7Zm0 0v6h5M9 13h6M9 17h4'
  };
  window.pilhaIcon = name => '<svg class="mp-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
})();
