(function(root) {
  'use strict';
  const cbz = typeof module==='object' ? require('./cbz-model.js') : root.PilhaCBZ;
  const clean = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/&/g,' and ').replace(/[^\p{L}\p{N}½]+/gu,' ').trim().replace(/\b0+(\d+)/g,'$1');

  // Flatten just this order. An incomplete contents list needs an extra, explicit
  // confirmation. Skipping an issue must never complete that issue via this step.
  function route(rows,read,marked) {
    const steps=[];
    for (const row of rows) {
      const complete = read(row.key);
      let remaining = 0;
      for (const part of row.issues) {
        const done = complete || marked(part.id);
        if (!done) remaining++;
        steps.push({row,issue:part.id,title:part.title,part,done});
      }
      if (!row.issues.length || !row.complete) {
        steps.push({row,issue:'',title:row.title,extra:!!row.issues.length,done:complete || remaining>0});
      }
    }
    return steps;
  }
  const same = (step,point) => step.row.key===point?.key && step.issue===point.issue;
  function locate(steps,point) {
    if (!point) return -1;
    return steps.findIndex(step=>same(step,point) || (step.row.key===point.key && point.issue==null));
  }
  function next(steps,point,after=false) {
    const i=locate(steps,point);
    if (after && i<0) return null;
    const start=i<0?0:i+Number(after);
    return steps.slice(start).find(step=>!step.done) || null;
  }
  function cursor(steps,points,orderId) {
    const value=points['canon:'+orderId];
    if (!value) return null;
    try {
      const point=JSON.parse(value);
      if (typeof point?.issue==='string' && locate(steps,point)>=0) return {key:point.key,issue:point.issue};
    } catch {}
    return null;
  }
  function resume(steps,points,orderId) {
    const saved=cursor(steps,points,orderId);
    if (saved) return saved;
    if (points[orderId] && steps.some(step=>step.row.key===points[orderId])) return {key:points[orderId]};
    let best;
    const keys = new Set(steps.filter(step=>!step.done).map(step=>step.row.key));
    for(const [id,value] of Object.entries(points)) {
      const mark=cbz.bookmark(id,value);
      if(mark && !mark.done && keys.has(mark.key) && mark.at>(best?.at||0)) best=mark;
    }
    if (best) return best.issue ? best : {key:best.key};
    return null;
  }

  function description(item) {
    const base=(cbz.parts.parse(item.name)?.stem || item.name.replace(/\.cbz$/i,'')).replace(/_/g,' ').trim();
    // A trailing year usually identifies the publication, not the series.
    const title = base.replace(/\s*[\[(](?:digital|scan|web|batcave|empire|zone|of\s+\d+|[^\])]*-(?:empire|team-dcp|mephisto))[^\])]*[\])]/gi,' ')
      .replace(/\s+\((?:19|20)\d{2}(?:-\d{2})?\)\s*$/,'').trim();
    const match=title.match(/^(.*?)(?:\s*#\s*|\s+|\s*[-–]\s*)(\d+(?:\.\d+)?(?:AU|NOW)?|½)(?:\s*\(of\s+\d+\))?\s*$/i);
    const year=match?.[1].match(/\(((?:19|20)\d\d)(?:\s*[-–]\s*\d{0,4})?\)/);
    const volume=match?.[1].match(/\bvol(?:ume)?\.?\s*(\d+)\b/i);
    const series=match?.[1].replace(/\((?:19|20)\d{2}(?:\s*[-–]\s*\d{0,4})?\)/g,'')
      .replace(/\bvol(?:ume)?\.?\s*\d+\b/gi,'');
    return {
      title:clean(cbz.titleFromFile(base+'.cbz')), raw:clean(title),
      series:series && clean(series), number:match?.[2].replace(/^0+(?=\d)/,'').toUpperCase(),
      version:year?'y'+year[1]:volume?'v'+Number(volume[1]):null
    };
  }

  function matches(step,items,points) {
    const row=step.row, expected=clean(row.title);
    const group=step.part && row.groups.find(g=>g.issues.some(i=>i.id===step.issue));
    const series=group && clean(group.name);
    const options=[], seen=new Set();
    const linked=b=>b.key===row.key && (b.issue===step.issue || !b.issue);
    for (const item of cbz.parts.candidates(items,points,linked,cbz.bookmark)) {
      if (!item.id || seen.has(item.id)) continue;
      const mark=cbz.bookmark(item.id,points[item.id]);
      const part=cbz.parts.parse(item.name);
      const saved=mark && linked(mark) && (mark.issue===step.issue || !mark.done);
      const d=description(item);
      const single=group && d.series===series && d.number===step.part.number;
      const titleMatch=expected && (d.title===expected || d.raw===expected);
      const whole=!!step.issue && (saved ? !mark.issue : titleMatch && !single);
      if (!saved && !single && !titleMatch) continue;
      seen.add(item.id);
      // An existing link to a different story, or a different series version,
      // requires a choice even if the issue number is a perfect match.
      const conflict=!!mark?.key && !saved;
      const different=single && d.version && group.version && d.version!==group.version;
      const certain=!!saved || (!conflict && !different && !whole && !step.extra && !(part?.n>1) &&
        (single || (!group && titleMatch)));
      options.push({item,part,whole,saved:!!saved,conflict,different:!!different,certain,
        page:saved && !mark.done ? mark.page : null,at:saved ? mark.at : 0});
    }
    options.sort((a,b)=>Number(b.saved)-Number(a.saved) || b.at-a.at ||
      Number(b.certain)-Number(a.certain) || Number(a.whole)-Number(b.whole));
    const first=options[0], remembered=first?.saved && (!options[1]?.saved || first.at>options[1].at);
    const auto=first && !step.extra && (remembered || (first.certain && options.length===1)) ? first : null;
    return {options,auto};
  }
  const api={route,next,resume,cursor,locate,matches,description};
  if (typeof module==='object') module.exports=api; else root.PilhaCanonModel=api;
})(typeof window==='undefined'?{}:window);
