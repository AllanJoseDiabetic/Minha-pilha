(function(root) {
  'use strict';
  const cbz = typeof module==='object' ? require('./cbz-model.js') : root.PilhaCBZ;
  const collator = new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
  const byName = (a,b) => collator.compare(a.folder,b.folder) || a.folder.localeCompare(b.folder) ||
    collator.compare(a.name,b.name) ||
    a.path.localeCompare(b.path);
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const ignored = name => name.startsWith('.') || name==='__MACOSX';
  const accepts = path => /\.cbz$/i.test(path) && !path.split('/').some(ignored);

  function entry(file,path) {
    const name = file.name, title = cbz.titleFromFile(name) || name;
    return {file,name,path,title,folder:path.slice(0,Math.max(0,path.lastIndexOf('/'))),
      search:normalize(path+' '+title),modified:file.lastModified};
  }

  // A directory input includes the selected root. A directory handle lists its children.
  function fromInput(files) {
    const items = [];
    let rootName = '';
    for (const file of files) {
      const path = file.webkitRelativePath || file.name;
      const parts = path.split('/');
      if (parts.length>1) rootName = parts.shift();
      if (accepts(parts.join('/'))) items.push(entry(file,parts.join('/')));
    }
    return {rootName,items:items.sort(byName),skipped:0};
  }

  async function fromFolder(handle,signal) {
    const items = [];
    let skipped = 0;
    async function visit(directory,prefix) {
      for await (const child of directory.values()) {
        signal?.throwIfAborted();
        if (ignored(child.name)) continue;
        const path = prefix+child.name;
        try {
          if (child.kind==='directory') await visit(child,path+'/');
          else if (accepts(path)) items.push(entry(await child.getFile(),path));
        } catch (error) {
          if (signal?.aborted) throw error;
          skipped++;
        }
      }
    }
    await visit(handle,'');
    return {rootName:handle.name,items:items.sort(byName),skipped};
  }

  // Only open the ZIP index here. Never mark an issue read while browsing.
  async function index(item) {
    try {
      const book = await cbz.open(item.file);
      try { item.id = book.id; item.total = book.total; }
      finally { await book.close(); }
    } catch (error) {
      item.error = error.name==='NotReadableError' || error.name==='NotFoundError'
        ? 'Arquivo indisponível. Atualize a pasta.' : error.message;
    }
  }
  function progress(item,points) {
    const mark = item.id && cbz.bookmark(item.id,points[item.id]);
    return mark && mark.total===item.total ? mark : null;
  }
  function select(items,points,{folder='',query='',order='recent'}={}) {
    const tokens = normalize(query).split(' ');
    const matches = items.filter(item=>(!folder || item.folder===folder) &&
      tokens.every(token=>item.search.includes(token)));
    const opened = new Map();
    for (const item of matches) {
      if (opened.has(item.id)) continue;
      const point = progress(item,points);
      if (point && !point.done) opened.set(item.id,{item,at:point.at});
    }
    const current = Array.from(opened.values()).sort((a,b)=>b.at-a.at).map(row=>row.item);
    if (order==='recent') matches.sort((a,b)=>b.modified-a.modified || byName(a,b));
    else if (order==='title') matches.sort((a,b)=>collator.compare(a.title,b.title)||byName(a,b));
    else matches.sort(byName);
    return {matches,current};
  }
  // Independent of the active search or sort, continue in natural filename order.
  function following(items,item) {
    const pos = items.indexOf(item);
    if (pos<0) return null;
    for (let i=pos+1;i<items.length && items[i].folder===item.folder;i++) {
      if (!items[i].error && (!item.id || items[i].id!==item.id)) return items[i];
    }
    return null;
  }

  const api = {fromInput,fromFolder,index,progress,select,following};
  if (typeof module==='object') module.exports=api;
  else root.PilhaLocalFiles=api;
})(typeof window==='undefined'?{}:window);
