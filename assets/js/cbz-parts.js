(function(root) {
  'use strict';
  const {cleanIssueLabel}=typeof module==='object'?require('./issue-model.js'):root.PilhaIssues;
  // Only an explicit part marker splits a CBZ. #2, Vol. 2 and a browser's
  // duplicate suffix (2) are meaningful elsewhere in the catalogue.
  const marker=/(?:^|[\s._–—\-[({])(?:part(?:e)?|pt)\.?[\s._#-]*(\d{1,5}|[ivxlcdm]+)(?:[\s._-]*(?:[\[(]\s*)?(?:of|de|\/)[\s._-]*(\d{1,5}|[ivxlcdm]+))?(?=$|[\s._\])}–—-])/iu;
  function number(s) {
    if (!s) return 0;
    if (/^\d+$/.test(s)) return Number(s);
    const roman=s.toUpperCase();
    if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(roman)) return 0;
    const values={I:1,V:5,X:10,L:50,C:100,D:500,M:1000};
    return [...roman].reduce((sum,ch,i)=>sum+(values[ch]<values[roman[i+1]]?-1:1)*values[ch],0);
  }
  function parse(name) {
    const base=cleanIssueLabel(name.replace(/\.cbz$/i,'')).trim();
    const match=marker.exec(base);
    if (!match) return null;
    const n=number(match[1]), total=number(match[2]);
    if (!n || (match[2] && !total)) return null;
    const tail=base.slice(match.index+match[0].length).replace(/^(?:\s*[\])}])+/, '').trim();
    const before=base.slice(0,match.index).replace(/[\s.\-[({–—]+$/u,'');
    // Keep the year, edition, volume and issue in the identity, even when
    // the title shown in search results omits this information.
    const stem=(before+' '+tail).trim().replace(/\s*\(\d{1,3}\)\s*$/,'').trim();
    const key=stem.normalize('NFKC').toLowerCase()
      .replace(/[\[(](?:digital|scan|web|batcave)\b[^\])]*[\])]/gi,' ')
      .replace(/[^\p{L}\p{N}½]+/gu,' ').trim();
    return key ? {n,total,stem,key} : null;
  }
  const label=p=>'Parte '+p.n+(p.total?' de '+p.total:'');
  const validId=id=>typeof id==='string' && /^cbz:[a-f0-9]{64}$/.test(id);
  function valid(p) {
    return !!p && [p.n,p.total,p.seen].every(v=>Number.isInteger(v)&&v>=0&&v<=99999) &&
      p.n>0 && p.seen>=p.n && (!p.total || p.total>=p.seen) && (p.first===''||validId(p.first));
  }
  const same=(mark,link)=>!!mark && mark.key===(link?.key||'') && mark.issue===(link?.issue||'');
  const readPart=item=>item.part || parse(item.name);
  function group(items) {
    const sets=new Map(), singles=[];
    for (const item of items) {
      const p=readPart(item);
      if (!p) { singles.push(item); continue; }
      const key=JSON.stringify([item.folder||'',p.key]);
      if (!sets.has(key)) sets.set(key,[]);
      sets.get(key).push(item);
    }
    return {singles,sets:[...sets.values()]};
  }
  function family(item,items) {
    const p=readPart(item);
    if (!p) return [];
    const list=[item];
    for (const other of items) {
      if (other===item || (other.folder||'')!==(item.folder||'')) continue;
      const q=readPart(other);
      if (q?.key===p.key) list.push(other);
    }
    return list;
  }
  // Only reuse a link from an actual sibling in this selection or folder.
  // A shared title alone cannot identify a private list or a series version.
  function siblingLink(list,item,points,bookmark) {
    const p=readPart(item);
    if (!p || p.n===1) return null;
    const {slots,conflict,seen,total}=index(family(item,list));
    if (conflict || (total && seen>total)) return null;
    let link=null;
    for (const [n,options] of slots) {
      if (n>=p.n) continue;
      if (options.length!==1) return null;
      const id=options[0].id,b=bookmark(id,points[id]);
      if (!b?.key || b.part?.n!==n) continue;
      if ((total && b.part.total && total!==b.part.total) ||
          (link && (!same(link,b) || link.part.first!==b.part.first))) return null;
      if (!link || n>link.part.n) link=b;
    }
    return link;
  }
  function index(list) {
    const slots=new Map(), ids=new Map(), totals=new Set();
    let seen=0, conflict=false;
    for (const item of list) {
      const p=readPart(item);
      if (!p) continue;
      seen=Math.max(seen,p.n);
      if (p.total) totals.add(p.total);
      if (!item.id || item.error) continue;
      if (ids.has(item.id)) {
        if (ids.get(item.id)!==p.n) conflict=true;
        continue;
      }
      ids.set(item.id,p.n);
      if (!slots.has(p.n)) slots.set(p.n,[]);
      slots.get(p.n).push(item);
    }
    return {slots,seen,total:[...totals][0]||0,conflict:conflict||totals.size>1};
  }

  // The first archive's content ID follows the reader across devices. No
  // paths or filenames go into bookmarks. A completed file is not a read arc.
  function history(first,points,link,bookmark,set) {
    let {total,seen,conflict}=set;
    const prior=new Set();
    if (first) for (const [id,value] of Object.entries(points)) {
      const b=bookmark(id,value);
      if (!same(b,link) || b.part?.first!==first) continue;
      const prev=b.part;
      if (prev.total && total && prev.total!==total) conflict=true;
      total ||= prev.total;
      seen=Math.max(seen,prev.seen);
      const slot=set.slots?.get(prev.n);
      if (b.done && b.page===b.total && (prev.n!==1 || id===first) &&
          (!slot || slot.some(it=>it.id===id))) prior.add(prev.n);
    }
    return {total,seen,conflict,prior};
  }
  // Recheck against the current account when committing the checklist. A
  // bookmark can change on another device while the last page is open.
  function canFinish(id,point,points,bookmark) {
    const p=point.part;
    if (!p) return true;
    if (!point.done || !p.first || (p.n===1)!==(p.first===id)) return false;
    const {total,seen,conflict,prior}=history(p.first,points,point,bookmark,p);
    if (conflict || seen!==p.n || (total ? total!==p.n : p.n===1)) return false;
    for (let n=1;n<p.n;n++) if (!prior.has(n)) return false;
    return true;
  }
  function plan(list,item,points,link,bookmark) {
    const p=readPart(item), set=index(list);
    const mark=it=>bookmark(it.id,points[it.id]);
    const own=mark(item);
    const firsts=set.slots.get(1)||[];
    let first=p.n===1?item.id:'';
    if (!first && same(own,link) && own.part?.n===p.n &&
        (!firsts.length || firsts.some(it=>it.id===own.part.first))) first=own.part.first;
    if (!first && firsts.length===1) first=firsts[0].id;
    if (!first) {
      const finished=firsts.filter(it=>{const b=mark(it);return b?.done && same(b,link) && b.part?.first===it.id;});
      if (finished.length===1) first=finished[0].id;
    }
    const {total,seen,conflict,prior}=history(first,points,link,bookmark,set);
    const meta={n:p.n,total,seen,first};
    const want=(n,earlier=false)=>{
      const options=set.slots.get(n)||[];
      if (!options.length) return {meta,kind:'missing',want:n,options};
      const b=mark(options[0]);
      const ask=earlier || options.length>1 || (b && !same(b,link) && !!b.key);
      return {meta,kind:ask?'choose':'next',want:n,options};
    };
    if (conflict || (total && seen>total)) return {meta:{...meta,total:0,seen:p.n},kind:'conflict'};
    for (let i=1;i<p.n;i++) if (!prior.has(i)) return want(i,true);
    if (p.n===total) return {meta,kind:'finish'};
    if (p.n===1 || p.n<seen || p.n<total) return want(p.n+1);
    return {meta,kind:'confirm',want:p.n+1};
  }

  // Use just the next unfinished slot from each family for Canon. Duplicates
  // in that slot stay visible so the reader can choose the correct copy.
  function candidates(items,points,accept,bookmark) {
    const {singles,sets}=group(items), out=singles.slice();
    for (const list of sets) {
      const {slots}=index(list);
      const numbers=[...slots.keys()].sort((a,b)=>a-b);
      for (const n of numbers) {
        const choices=slots.get(n);
        const done=choices.some(it=>{
          const b=bookmark(it.id,points[it.id]);
          return b?.done && b.part?.n===n && accept(b);
        });
        if (done && slots.has(n+1)) continue;
        out.push(...choices);
        break;
      }
    }
    return out;
  }
  const api={parse,label,valid,group,family,index,plan,canFinish,candidates,siblingLink};
  if (typeof module==='object') module.exports=api; else root.PilhaCBZParts=api;
})(typeof window==='undefined'?{}:window);
