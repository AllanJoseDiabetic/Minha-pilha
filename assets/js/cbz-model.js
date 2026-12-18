(function (root) {
  'use strict';
  const zip = typeof module === 'object' ? require('../vendor/zip/zip.min.js') : root.zip;
  const parts = typeof module === 'object' ? require('./cbz-parts.js') : root.PilhaCBZParts;
  const {cleanIssueLabel} = typeof module === 'object' ? require('./issue-model.js') : root.PilhaIssues;
  const types = {jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', avif:'image/avif', gif:'image/gif', bmp:'image/bmp'};
  const collator = new Intl.Collator('en', {numeric:true, sensitivity:'base'});
  const maxPage = 64 * 1024 * 1024;
  const unsupported = 'Use um arquivo CBZ válido, sem senha, com páginas em JPG, PNG, WebP, AVIF, GIF ou BMP.';
  const normalize = value => cleanIssueLabel(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^\p{L}\p{N}½]+/gu,' ').trim().replace(/\b0+(\d+)\b/g,'$1');

  // Use the ZIP directory, not the download name or modification date, to
  // recognise a renamed book. No pages need to be decompressed for the ID.
  async function fingerprint(pages) {
    const input = new TextEncoder().encode(pages.map(p => p.signature+':'+p.uncompressedSize).join(','));
    const digest = await crypto.subtle.digest('SHA-256', input);
    return 'cbz:'+Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('');
  }

  async function open(file) {
    if (!file || !/\.cbz$/i.test(file.name)) throw Error('Escolha um arquivo com a extensão .cbz.');
    if (!globalThis.crypto?.subtle) throw Error('Abra o Minha Pilha por HTTPS ou em localhost para usar o leitor.');
    const reader = new zip.ZipReader(new zip.BlobReader(file), {useWebWorkers:false});
    try {
      const pages = [];
      let count = 0;
      for await (const item of reader.getEntriesGenerator()) {
        if (++count > 12000) throw Error('Este CBZ tem entradas demais. Divida o arquivo em volumes menores.');
        const path = item.filename.replace(/\\/g,'/');
        if (item.directory || /(^|\/)(?:\.|__MACOSX\/)/i.test(path)) continue;
        const mime = types[path.match(/\.(jpg|jpeg|png|webp|avif|gif|bmp)$/i)?.[1].toLowerCase()];
        if (!mime) continue;
        if (item.encrypted) throw Error('Este CBZ tem senha. Escolha uma cópia sem proteção.');
        if (!item.uncompressedSize || item.uncompressedSize > maxPage || item.compressedSize > maxPage + 65536)
          throw Error('O CBZ tem uma página vazia ou acima do limite de 64 MB.');
        pages.push(Object.assign(item,{path,mime}));
      }
      if (!pages.length) throw Error(unsupported);
      pages.sort((a,b)=>collator.compare(a.path,b.path));
      const id = await fingerprint(pages);
      return {
        id, total:pages.length,
        async page(number, signal) {
          const item = pages[number-1];
          if (!item) throw Error('Página fora do intervalo.');
          const parts = [];
          let size = 0;
          const stream = new WritableStream({
            write(part) {
              size += part.length;
              if (size > item.uncompressedSize || size > maxPage) throw Error('Página maior que o tamanho declarado.');
              parts.push(part);
            }
          });
          await item.getData(stream, {signal, checkSignature:true, useWebWorkers:false});
          if (size !== item.uncompressedSize) throw Error('Página incompleta.');
          return new Blob(parts,{type:item.mime});
        },
        close:()=>reader.close()
      };
    } catch (error) {
      await reader.close();
      throw Error(/^(Este CBZ|O CBZ)/.test(error.message) ? error.message : unsupported);
    }
  }

  function stemFromFile(name) {
    const stem=parts.parse(name)?.stem || cleanIssueLabel(name.replace(/\.cbz$/i,'')).trim();
    return stem.replace(/(#\d+(?:\.\d+)?(?:AU|NOW)?)\s*\((?:(?:of|de)\s+)?\d{1,4}\)$/i,'$1');
  }
  function titleFromFile(name) {
    return stemFromFile(name)
      .replace(/\s*\(\d{1,3}\)\s*$/,'')
      .replace(/\s*[\[(](?:digital|scan|batcave|web)[^\])]*[\])]/ig,' ')
      .replace(/\b(?:(?:the\s+)?(?:deluxe|absolute|expanded|special)\s+edition|tpb|hc|batcave(?:\.biz)?|digital)\b/ig,' ')
      .replace(/\s+/g,' ').trim();
  }

  function catalogue(rows) {
    const choices = [];
    for (const row of rows) {
      const {key, orderTitle, title} = row;
      choices.push({key, orderTitle, title, issue:'', label:title, search:normalize(title), count:row.issues.length});
      for (const part of row.issues) {
        const search = normalize(part.title.replace(/\s*\((?:\d{4}|vol\. \d+)\)/,''));
        choices.push({key, orderTitle, title, issue:part.id, label:part.title, search, full:normalize(part.title)});
      }
    }
    return choices;
  }

  function find(choices, query, limit=30) {
    query = /\.cbz$/i.test(query) ? titleFromFile(query) : cleanIssueLabel(query);
    const full = normalize(query);
    if (!full) return [];
    const clean = normalize(query.replace(/\((?:19|20)\d{2}\)/g,' ')) || full;
    const tokens = clean.split(' ');
    const numbered = query.match(/#(\d+(?:\.\d+)?(?:AU|NOW)?|½)(?:\s+\(\d{4}\))?\s*$/i);
    const matches = [];
    for (const choice of choices) {
      const name = choice.search;
      const exact = choice.full===full;
      if (numbered && choice.issue && !choice.label.toLowerCase().endsWith('#'+numbered[1].toLowerCase())) continue;
      const score = exact ? 0 : name===clean ? 1 : name.startsWith(clean+' ') ? 2 :
        name.includes(clean) ? 3 : tokens.every(t=>(' '+name+' ').includes(' '+t+' ')) ? 4 : 0;
      if (score || exact) matches.push({choice, score});
    }
    return matches.sort((a,b)=>a.score-b.score).slice(0,limit).map(m=>m.choice);
  }

  // The part number has already been removed. Prefer an exact collection
  // unless the filename itself identifies an individual issue.
  function suggestions(choices,title) {
    const hits=find(choices,title,80);
    const full=normalize(title);
    const byVersion=hits.filter(hit=>hit.full===full);
    if (byVersion.length) return byVersion;
    const clean=normalize(title.replace(/\((?:19|20)\d{2}\)/g,' '));
    const exact=hits.filter(hit=>hit.search===clean);
    const single=exact.filter(hit=>hit.issue);
    return single.length ? single : exact;
  }
  function recommendation(choices,title,orderId) {
    const options=suggestions(choices,title);
    const year=title.match(/\(((?:19|20)\d{2})\)\s*#/);
    if (year && !options.some(option=>option.full===normalize(title))) return null;
    const preferred=options.filter(option=>option.key.startsWith(orderId+':'));
    if (preferred.length===1) return preferred[0];
    return options.length===1 ? options[0] : null;
  }
  function issueInStory(row,title) {
    if (!row || !title.includes('#')) return null;
    const hit=recommendation(catalogue([row]),title,row.orderId);
    return hit?.issue ? hit : null;
  }

  // Bookmarks share the private current (reading points) map with list markers.
  // A separate namespace keeps both types independent in old backups and clients.
  function bookmark(id, value) {
    if (!/^cbz:[a-f0-9]{64}$/.test(id) || typeof value!=='string' || value.length>1000) return null;
    try {
      const b = JSON.parse(value);
      if (!b || !Number.isInteger(b.page) || !Number.isInteger(b.total) ||
          b.page<1 || b.page>b.total || b.total>12000 || !Number.isSafeInteger(b.at) ||
          typeof b.key!=='string' || typeof b.issue!=='string' || typeof b.done!=='boolean') return null;
      if (b.part!==undefined && !parts.valid(b.part)) return null;
      return b;
    } catch { return null; }
  }

  const api = {open, stemFromFile, titleFromFile, catalogue, find, suggestions, recommendation, issueInStory, bookmark, parts};
  if (typeof module === 'object') module.exports = api;
  else root.PilhaCBZ = api;
})(typeof window === 'undefined' ? {} : window);
