const test = require('node:test');
const assert = require('node:assert/strict');
const files = require('../assets/js/local-files.js');
const zip = require('../assets/vendor/zip/zip.min.js');
const input = (path,modified=1) => ({name:path.split('/').at(-1),webkitRelativePath:path,lastModified:modified});
const dir = (name,entries) => ({kind:'directory',name,async *values(){yield* entries;}});
const file = name => ({kind:'file',name,async getFile(){return {name,lastModified:1};}});

test('folder input, mobile selection and directory handles use the same relative paths', async()=>{
  const sample = ['Batman/Vol_10.CBZ','Batman/Vol_2.cbz','Batman/backup/img.png','.cache/old.cbz',
    '__MACOSX/file.cbz','Batman/._book.cbz','Batman/Cópia/Vol_1.cbz','root.cbz'];
  const flat = files.fromInput(sample.map(p=>input('Quadrinhos/'+p)));
  const folder = dir('Quadrinhos',[dir('Batman',[file('Vol_10.CBZ'),file('Vol_2.cbz'),dir('backup',[file('img.png')]),
    file('._book.cbz'),dir('Cópia',[file('Vol_1.cbz')])]),dir('.cache',[file('old.cbz')]),dir('__MACOSX',[file('file.cbz')]),file('root.cbz')]);
  assert.deepEqual(flat,await files.fromFolder(folder).then(found=>({
    ...found, items:found.items.map(i=>({...i,file:input('Quadrinhos/'+i.path)}))
  })));
  assert.deepEqual(flat.items.map(i=>i.path),['root.cbz','Batman/Vol_2.cbz','Batman/Vol_10.CBZ','Batman/Cópia/Vol_1.cbz']);
  assert.equal(files.fromInput([{name:'a.cbz'},{name:'b.cbz.exe'}]).items.length,1);
  assert.equal(files.fromInput([input('folder/image.png')]).items.length,0);
});
test('refresh detects changes, skips unreadable children and stops after account changes',async()=>{
  const content = [file('1.cbz'),{...file('bad.cbz'),getFile(){throw Error('denied');}}];
  const handle = dir('A',content);
  const initial = await files.fromFolder(handle);
  assert.equal(initial.skipped,1);
  assert.equal(initial.items.length,1);
  content.push(file('2.cbz'));
  assert.equal((await files.fromFolder(handle)).items.length,2);
  const ctrl = new AbortController();
  ctrl.abort();
  await assert.rejects(files.fromFolder(handle,ctrl.signal),{name:'AbortError'});
});
test('search ignores accents and punctuation, filter folders, newest and natural next do not conflict',()=>{
  const {items} = files.fromInput(['HQ/Mangás/Berserk_10.cbz','HQ/Mangás/Berserk_02.cbz','HQ/DC/Vol_1.cbz',
    'HQ/DC/Vol_1b.cbz','HQ/DC/Vol_2.cbz'].map((p,i)=>input(p,100-i)));
  assert.equal(files.select(items,{},{}).matches[0].title,'Berserk 10');
  assert.equal(files.select(items,{},{folder:'Mangás',query:'mangas berserk 02'}).matches.length,1);
  assert.equal(files.select(items,{},{folder:'DC',query:'berserk'}).matches.length,0);
  assert.equal(files.select(items,{},{order:'title'}).matches[0].title,'Berserk 02');
  assert.equal(files.following(items,items[3]).title,'Berserk 10');
  assert.equal(files.following(items,items[2]),null);
  items[0].id=items[1].id='same';
  assert.equal(files.following(items,items[0]),items[2]);
  items[2].error='corrupt';
  assert.equal(files.following(items,items[0]),null);
});
test('a corrupt CBZ does not affect its neighbors; a renamed archive retains the same progress',async()=>{
  const writer=new zip.ZipWriter(new zip.BlobWriter(),{useWebWorkers:false});
  for(const name of ['1.jpg','2.jpg']) await writer.add(name,new zip.TextReader(name));
  const contents=await writer.close();
  const {items}=files.fromInput([new File([contents],'1.cbz'),new File(['bad'],'2.cbz'),new File([contents],'3.cbz')]);
  for (const item of items) await files.index(item);
  assert.equal(items[0].total,2);
  assert.equal(items[0].id,items[2].id);
  assert.ok(items[1].error);
  const point={page:1,total:2,at:1,key:'',issue:'',done:false};
  const points={[items[0].id]:JSON.stringify(point)};
  assert.deepEqual(files.progress(items[2],points),point);
  assert.deepEqual(files.select(items,points).current,[items[0]]);
  const next={...items[0],id:'cbz:'+'a'.repeat(64)};
  points[next.id]=JSON.stringify({...point,at:2});
  assert.equal(files.select([items[0],next],points).current[0],next);
  points[next.id]=JSON.stringify({...point,done:true,page:2});
  assert.deepEqual(files.select([items[0],next],points).current,[items[0]]);
  assert.equal(files.progress(items[0],{}),null);
  assert.equal(files.progress({...items[0],total:3},points),null);
});
