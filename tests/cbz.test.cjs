const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const zip = require('../assets/vendor/zip/zip.min.js');
const cbz = require('../assets/js/cbz-model.js');
const issues = require('../assets/js/issue-model.js');
const name = 'Batman_Year_One_The_Deluxe_Edition_TPB.cbz';
async function file(entries,options={}) {
  const writer = new zip.ZipWriter(new zip.BlobWriter(),{useWebWorkers:false,...options});
  for (const [key,value] of Object.entries(entries)) await writer.add(key,new zip.TextReader(value));
  return new File([await writer.close()],name);
}
test('read stored and deflated pages in numeric order, ignore metadata and recognise renamed files',async()=>{
  const pages={'ComicInfo.xml':'abc','__MACOSX/1.jpg':'ignore','folder/._10.PNG':'ignore','folder/10.PNG':'third','folder/2.jpg':'second','folder/1.webp':'first'};
  for (const level of [0,6]) {
    const input = await file(pages,{level});
    const book = await cbz.open(input);
    const other = await cbz.open(new File([input],'copia.CBZ'));
    assert.equal(book.total,3);
    assert.equal(book.id,other.id);
    assert.equal((await book.page(2)).type,'image/jpeg');
    assert.deepEqual(await Promise.all([1,2,3].map(async n=>(await book.page(n)).text())),['first','second','third']);
    await assert.rejects(book.page(4));
    await book.close(); await other.close();
  }
});
test('same filename with different content does not inherit a bookmark',async()=>{
  const one = await cbz.open(await file({'1.jpg':'ab'}));
  const two = await cbz.open(await file({'1.jpg':'ac'}));
  assert.notEqual(one.id,two.id);
  assert.equal(cbz.bookmark(one.id,'{"page":12,"total":2}'),null);
  await one.close(); await two.close();
});
test('corrupt files, non-images and password-protected archives fail clearly',async()=>{
  await assert.rejects(cbz.open(new File(['invalid'],name)),/válido/);
  await assert.rejects(cbz.open(await file({'picture.svg':'svg','book.html':'abc'})),/válido/);
  await assert.rejects(cbz.open(await file({'1.jpg':'abc'},{password:'test'})),/senha/);
});
test('Batcave filename matches the full story. A single numbered issue stays distinct from the collection',()=>{
  const ctx={window:{}}, root=path.resolve(__dirname,'..');
  for (const [,src] of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/src="(assets\/data\/[^?]+)\?/g))
    vm.runInNewContext(fs.readFileSync(path.join(root,src),'utf8'),ctx);
  const orders = [...ctx.window.COMIC_ORDERS,...ctx.window.EXPANDED_ORDERS].map(o=>({publisher:'DC',...o}));
  const idx=issues.build(orders), choices=cbz.catalogue(idx.rows.values());
  const hits=cbz.find(choices,cbz.titleFromFile(name));
  assert.equal(hits[0].title,'Batman: Year One');
  assert.match(hits[0].orderTitle,/Batman Reading Order/);
  assert.match(hits[1].orderTitle,/Catwoman/);
  assert.equal(hits[0].count,4);
  const part=cbz.find(choices,cbz.titleFromFile('Batman_0404_(1987)_(Digital).cbz'))[0];
  assert.equal(part.issue,'issue:dc:batman:y1940:404');
  const state={read:{},issueRead:{},completedAt:{}};
  const result=issues.mark(idx,state,[part.issue],true,new Date().toISOString());
  for (const hit of hits.slice(0,2)) {
    assert.equal(result.view.status.get(hit.key).done,1);
    assert.ok(!state.read[hit.key]);
  }
  issues.mark(idx,state,[hits[0].key],true,new Date().toISOString());
  assert.ok(state.read[hits[1].key]);
  assert.equal(state.read[hits[0].key+':c0'],undefined);
});
