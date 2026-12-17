const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),vm=require('vm'),path=require('path');
const model=require('../assets/js/canon-model.js'),issues=require('../assets/js/issue-model.js');
const personal=require('../assets/js/personal-library.js');
const root=path.resolve(__dirname,'..'),ctx={window:{}};
for (const [,src] of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/src="(assets\/data\/[^?]+)\?/g))
  vm.runInNewContext(fs.readFileSync(path.join(root,src),'utf8'),ctx);
const orders=[...ctx.window.COMIC_ORDERS,...ctx.window.EXPANDED_ORDERS].map(o=>({publisher:'DC',...o}));
const index=issues.build(orders),rows=index.byOrder.get('batman-reading-order-the-modern-age-post-crisis');
const steve=rows.find(row=>row.title==='Tales of the Batman: Steve Englehart');
const route=(rows,read=()=>false,marked=()=>false)=>model.route(rows,read,marked);
const entries=route([steve]);
const anchor=s=>({key:s.row.key,issue:s.issue});
const file=(name,n=1)=>({id:'cbz:'+String(n).repeat(64),name,folder:'test'});
const saved=(step,at=1)=>JSON.stringify({...anchor(step),at,page:2,total:3,done:false});
test('all 109 orders preserve all rows, companions, issue order and fallback stories',()=>{
  assert.equal(index.byOrder.size,109);
  let count=0;
  for(const [id,rows] of index.byOrder){
    const steps=route(rows);
    assert.ok(steps.every(s=>index.rows.get(s.row.key)===s.row));
    assert.equal(model.next(steps).row.orderId,id);
    const order=[...new Set(steps.map(s=>s.row.key))];
    assert.deepEqual(order,rows.map(r=>r.key));
    assert.deepEqual(steps.filter(s=>s.issue).map(s=>s.issue),rows.flatMap(r=>r.issues.map(i=>i.id)));
    assert.ok(!model.next(route(rows,()=>true)));
    count+=order.length;
  }
  assert.equal(count,5696);
});
test('Englehart follows #439 -> #469 -> #470, skips completed issues and retains skipped ones',()=>{
  assert.equal(steve.issues.length,21);
  assert.deepEqual(entries.slice(0,3).map(s=>s.title),['Detective Comics #439','Detective Comics #469','Detective Comics #470']);
  assert.equal(entries[9].title,'Batman (1940) #311');
  assert.equal(model.next(entries,anchor(entries[0]),true).title,entries[1].title);
  const skip=route([steve],()=>false,id=>id===entries[1].issue);
  assert.equal(model.next(skip,anchor(entries[0]),true).issue,entries[2].issue);
  assert.equal(model.next(skip).issue,entries[0].issue);
  assert.equal(model.next(skip,anchor(entries.at(-2)),true),null);
  const done=route([steve],()=>false,()=>true);
  assert.ok(model.next(done).extra);
  assert.equal(model.next(done,anchor(entries.at(-2)),true).extra,true);
  assert.equal(model.next(route([steve],()=>true)),null);
});
test('same exact issue in three download formats, never an annual, wrong number, range or another series',()=>{
  for(const name of ['Detective_Comics_0439.cbz','Detective Comics (1937) #439.cbz','Detective Comics 439 (1974) (Digital).cbz']){
    const item=file(name);
    assert.equal(model.matches(entries[0],[item],{}).auto.item,item);
  }
  for (const name of ['Detective Comics Annual #439.cbz','Detective Comics 1439.cbz','Detective Comics 438-439.cbz','Batman 439.cbz','Detective Comics 440.cbz']){
    assert.equal(model.matches(entries[0],[file(name)],{}).options.length,0,name);
  }
  const different=file('Batman (2016) #311.cbz');
  assert.equal(model.matches(entries[9],[different],{}).auto,null);
});
test('ambiguous downloads require a choice and a saved association survives renaming',()=>{
  const first=file('Detective Comics #439.cbz'),second=file('Detective Comics 439 (1974).cbz',2);
  assert.equal(model.matches(entries[0],[first,second],{}).auto,null);
  second.name='renamed.cbz';
  const points={[second.id]:saved(entries[0])};
  const result=model.matches(entries[0],[first,second],points).auto;
  assert.equal(result.item,second);assert.equal(result.page,2);
  points[first.id]=saved(entries[0],2);
  assert.equal(model.matches(entries[0],[first,second],points).auto.item,first);
  points[second.id]=saved(entries[0],2);
  assert.equal(model.matches(entries[0],[first,second],points).auto,null);
  assert.equal(model.matches(entries[0],[first],{[first.id]:saved(entries[1])}).auto,null);
  assert.equal(model.matches(entries[0],[],points).auto,null);
});
test('collected editions require explicit approval and are not credited for a single issue',()=>{
  const item=file('Tales_of_the_Batman_Steve_Englehart_TPB.cbz');
  const result=model.matches(entries[0],[item],{});
  assert.equal(result.auto,null);assert.equal(result.options[0].whole,true);
  const mark={...JSON.parse(saved(entries[0])),issue:''};
  assert.equal(model.matches(entries[0],[item],{[item.id]:JSON.stringify(mark)}).auto.whole,true);
  assert.equal(model.matches(entries[0],[item],{[item.id]:JSON.stringify({...mark,done:true})}).auto,null);
  const state={read:{},completedAt:{},issueRead:{}};
  const partial=issues.mark(index,state,[entries[0].issue],true,new Date().toISOString());
  assert.equal(partial.view.status.get(steve.key).done,1);
  assert.equal(partial.view.status.get(steve.key).read,false);
  const full=issues.mark(index,state,[steve.key],true,new Date().toISOString());
  assert.equal(full.view.status.get(steve.key).read,true);
  assert.equal(full.view.status.get(steve.key).done,21);
});
test('independent Canon bookmark takes precedence; manual points and linked books are safe fallbacks',()=>{
  const id=steve.orderId,points={[id]:steve.key,['canon:'+id]:JSON.stringify(anchor(entries[7]))};
  const steps=route(rows);
  assert.equal(model.next(steps,model.resume(steps,points,id)).title,entries[7].title);
  points['canon:'+id]='not-json';
  assert.equal(model.next(steps,model.resume(steps,points,id)).title,entries[0].title);
  delete points[id];
  points[file('a').id]=saved(entries[2]);
  assert.equal(model.next(steps,model.resume(steps,points,id)).title,entries[2].title);
});
test('personal manga volumes and chapters use their own order and titles',()=>{
  const p=personal.toOrder({id:'personal-'+crypto.randomUUID(),kind:'manga',title:'Minha lista',description:'',
    items:['Berserk Vol. 5','Berserk Vol. 2','Berserk #7-9'].map(title=>({id:'item-'+crypto.randomUUID(),title,details:''}))});
  const custom=issues.build([p]), list=route(custom.byOrder.get(p.id));
  assert.ok(list.every(s=>custom.rows.get(s.row.key)===s.row));
  assert.equal(list.length,5);
  assert.equal(model.matches(list[0],[file('Berserk_Vol_05.cbz')],{}).auto.item.name,'Berserk_Vol_05.cbz');
  assert.equal(model.next(list,anchor(list[0]),true).title,'Berserk Vol. 2');
  assert.equal(model.matches(list[2],[file('Berserk_007.cbz')],{}).auto.item.name,'Berserk_007.cbz');
});
