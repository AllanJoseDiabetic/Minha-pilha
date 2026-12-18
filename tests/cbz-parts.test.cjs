const test=require('node:test'), assert=require('node:assert/strict');
const cbz=require('../assets/js/cbz-model.js'), parts=cbz.parts;
const canon=require('../assets/js/canon-model.js'), issues=require('../assets/js/issue-model.js');
const local=require('../assets/js/local-files.js'), sync=require('../assets/js/sync-model.js');
const zip=require('../assets/vendor/zip/zip.min.js');
const file=(n,of='',num=n)=>({name:'Batgirl_Year_One_Deluxe_Edition_(Part_'+n+(of?'_of_'+of:'')+').cbz',
  id:'cbz:'+num.toString(16).padStart(64,'0'),folder:'DC',total:3});
const link={key:'batman:4:16:c0',issue:''};
const plan=(list,item,points={},target=link)=>parts.plan(list,item,points,target,cbz.bookmark);
function save(list,item,points,done=true,target=link) {
  const {meta}=plan(list,item,points,target);
  points[item.id]=JSON.stringify({...target,page:done?3:2,total:3,at:1,done,part:meta});
  assert.ok(cbz.bookmark(item.id,points[item.id]));
  return points;
}
test('Batcave, Portuguese, roman numerals, abbreviated names and explicit totals',()=>{
  assert.equal(cbz.titleFromFile(file(1).name),'Batgirl Year One');
  for(const [suffix,n,total] of [['(Part_1)',1,0],['-Parte 02 de 03',2,3],['[Pt. 3 of 4]',3,4],
    ['Part IV',4,0],['PARTE_II_DE_V',2,5],['Pt09',9,0],['PART-10-OF-12',10,12],['part.02 (Digital)',2,0],
    ['Part_01_(of_03)',1,3],['(Parte 02 [de 03])',2,3]]){
    const parsed=parts.parse('Batman #311 '+suffix+'.CBZ');
    assert.deepEqual([parsed.key,parsed.n,parsed.total],['batman 311',n,total],suffix);
  }
  for(const file of ['Batman #1.cbz','Batman Vol. 2.cbz','Batman (1).cbz','Batman 001 (of 003).cbz',
    'Partisans 1.cbz','Batman (2021).cbz','Capitulo 3.cbz','Year One.cbz','Batman #1 (1 of 6).cbz'])
    assert.equal(parts.parse(file),null,file);
});
test('Issue is only a number marker and never replaces a title or a file part',()=>{
  for(const suffix of ['_Issue_#0439',' - ISSUE 439',' (Issue #00439)','_Issue_No._439','.Issue.439',
    '_Issue_#439_(1)','_Issue_#439_(of_999)']){
    const name='Detective_Comics'+suffix+'.CBZ';
    assert.equal(cbz.titleFromFile(name),'Detective Comics #439');
    assert.equal(canon.description({name}).number,'439');
  }
  assert.equal(cbz.titleFromFile('1st_Issue_Special_#9.cbz'),'1st Issue Special #9');
  assert.equal(cbz.titleFromFile('The_Last_Issue.cbz'),'The Last Issue');
  const a={...file(1),name:'Comic_Issue_#15_(Part_1).cbz'},b={...file(2),name:'Comic_#15_(Part_2).cbz'};
  const other={...file(3),name:'Comic_Issue_#16_(Part_3).cbz'};
  assert.deepEqual(parts.family(a,[a,b,other]),[a,b]);
  const {items}=local.fromInput([a,b,other,{name:'Comic_Issue_#150.cbz'}]);
  for(const query of ['Comic Issue #015','Comic #15']) assert.equal(local.select(items,{}, {query}).matches.length,2);
  assert.equal(local.select(items,{}, {query:'Comic #2'}).matches.length,0);
  assert.equal(local.select(items,{}, {query:'Part 2'}).matches[0].name,b.name);
});
test('only unambiguous earlier parts can suggest a saved link',()=>{
  const a=file(1),b=file(2),c=file(3),list=[a,b,c],points=save(list,a,{},false);
  const prior=(item,files=list)=>parts.siblingLink(files,item,points,cbz.bookmark);
  assert.equal(prior(a),null);
  assert.equal(prior(b).key,link.key);
  assert.equal(prior(c).key,link.key);
  assert.equal(prior(c,[...list,file(1,'',4)]),null);
  assert.equal(prior(c,parts.family({...c,folder:'other'},list)),null);
  save(list,b,points,false,{...link,key:'barbara:3:0'});
  assert.equal(prior(c),null);
});
test('split books stay separate by series, folder, year, volume and number',()=>{
  const a=file(1),b=file(2);
  const collection=[b,{...b,folder:'other'},...['Batgirl Year One Vol 2','Batgirl','Batgirl Year One','Batgirl Year One Deluxe Edition (2020)','Batgirl Year One Deluxe Edition #9']
    .map(name=>({...b,name:name+' (Part 2).cbz'}))];
  assert.deepEqual(parts.family(a,collection),[a,b]);
  assert.equal(parts.group([a,...collection]).sets.length,7);
});
test('orders 12 files numerically and only authorizes the final archive to finish',()=>{
  const list=Array.from({length:12},(_,i)=>file(i+1,12)), points={};
  for(const [i,item] of list.entries()){
    const p=plan([...list].reverse(),item,points);
    assert.equal(p.kind,i===11?'finish':'next');
    if(i<11) assert.equal(p.options[0],list[i+1]);
    save(list,item,points);
    assert.equal(parts.canFinish(item.id,JSON.parse(points[item.id]),points,cbz.bookmark),i===11);
  }
  assert.equal(plan(list,list[11],{},link).want,1);
  assert.equal(plan(list,list[11],points,{...link,issue:'other'}).want,1);
  assert.equal(plan(list,list[11],points,{...link,key:'another'}).want,1);
});
test('a missing part, corrupt final file, ambiguous duplicate or conflicting total never ends a book',()=>{
  const a=file(1),b=file(2),c=file(3);
  assert.equal(plan([a],a).kind,'missing');
  assert.equal(plan([a,c],a).want,2);
  assert.equal(plan([b,c],b).want,1);
  assert.equal(plan([a,b,file(2,'',9)],a).kind,'choose');
  assert.equal(plan([a,b,{...b}],a).kind,'next');
  assert.equal(plan([a,{...b,id:a.id}],a).kind,'conflict');
  assert.equal(plan([file(1,2),file(2,3)],file(1,2)).kind,'conflict');
  const points=save([a,b],a,{});
  assert.equal(plan([a,b],b,points).kind,'confirm');
  save([a,b],b,points);
  assert.equal(parts.canFinish(b.id,JSON.parse(points[b.id]),points,cbz.bookmark),true);
  assert.equal(plan([a,b,c],b,points).kind,'next');
  assert.equal(parts.canFinish(b.id,JSON.parse(points[b.id]),{},cbz.bookmark),false);
  assert.equal(plan([a,b,{...c,error:'bad'}],b,points).kind,'missing');
  const other=save([a,b],b,{},false,{key:'x',issue:''});
  assert.equal(plan([a,b],a,other).kind,'choose');
});
test('completion guard, page and known missing parts survive backup, sync and partial folder access',()=>{
  const list=[file(1),file(2),file(4)],points={};
  save(list,list[0],points);save(list,list[1],points,false);
  const payload=sync.diff({current:{}},{current:points});
  assert.ok(!JSON.stringify(payload).includes('Batgirl'));
  const restored=sync.apply({current:{}},JSON.parse(JSON.stringify(payload))).current;
  assert.equal(cbz.bookmark(list[1].id,restored[list[1].id]).page,2);
  assert.equal(plan([list[1]],list[1],restored).want,3);
  assert.equal(plan([file(1,'',14),list[1]],list[1],restored).want,1);
  assert.equal(cbz.bookmark(list[1].id,JSON.stringify({...JSON.parse(points[list[1].id]),part:{n:1,total:-1}})),null);
});
test('Canon offers one collection, resumes the current part and only advances after all nine issues',()=>{
  const entry={title:'Batgirl: Year One',details:'Reúne Batgirl: Year One #1-9.'};
  const idx=issues.build([{id:'batman',sections:[{items:[entry,{title:'Batman: Faces'}]}]}]);
  const rows=idx.byOrder.get('batman'), target={key:rows[0].key,issue:''};
  const state={read:{},issueRead:{},completedAt:{},current:{}},points=state.current;
  const a=file(1),b=file(2),list=[b,a];
  const steps=()=>canon.route(rows,k=>!!state.read[k],()=>false);
  const options=()=>canon.matches(steps()[0],list,points);
  assert.equal(options().options.length,1);
  assert.equal(options().options[0].whole,true);
  assert.equal(options().options[0].item,a);
  assert.equal(options().auto,null);
  save(list,a,points,true,target);save(list,b,points,false,target);
  assert.equal(options().auto.item,b);
  assert.equal(options().auto.page,2);
  assert.equal(issues.view(idx,state).status.get(target.key).done,0);
  assert.equal(plan(list,b,points,target).kind,'confirm');
  issues.mark(idx,state,[target.key],true,new Date().toISOString());
  assert.equal(issues.view(idx,state).status.get(target.key).done,9);
  assert.equal(canon.next(steps()).title,'Batman: Faces');
});
test('a multipart single issue can only credit its individual issue',()=>{
  const idx=issues.build([{id:'batman',sections:[{items:[{title:'Batgirl: Year One',details:'Reúne Batgirl: Year One #1-9.'}]}]}]);
  const steps=canon.route(idx.byOrder.get('batman'),()=>false,()=>false);
  const list=[1,2].map(n=>({...file(n),name:'Batgirl_Year_One_001_Part_'+n+'.cbz'}));
  const result=canon.matches(steps[0],list,{});
  assert.equal(result.auto.item,list[0]);assert.equal(result.auto.whole,false);
  assert.equal(canon.matches(steps[1],list,{}).options.length,0);
});
test('manual batch validates actual CBZ contents and abandons work after an account change',async()=>{
  async function make(n){
    const writer=new zip.ZipWriter(new zip.BlobWriter(),{useWebWorkers:false});
    await writer.add('1.png',new zip.TextReader(String(n)));
    return new File([await writer.close()],file(n).name);
  }
  const batch=await Promise.all([make(2),make(1)]);
  const items=await local.partsFromInput(batch,()=>true);
  assert.equal(parts.candidates(items,{},()=>true,cbz.bookmark)[0].part.n,1);
  assert.equal(await local.partsFromInput(batch,()=>false),null);
  await assert.rejects(local.partsFromInput([batch[0],new File(['bad'],'Another Part 1.cbz')],()=>true),/mesmo CBZ/);
  await assert.rejects(local.partsFromInput([batch[0],new File(['bad'],file(3).name)],()=>true),/válido/);
});
