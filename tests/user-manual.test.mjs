import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../public/user-manual.js',import.meta.url),'utf8');
function setup(userId,storage,locked=false){
 const content={};
 const languages=['en','ur'].map(manualLanguage=>({dataset:{manualLanguage},setAttribute(){}}));
 const choices=['seen','skipped','close'].map(manualClose=>({dataset:{manualClose}}));
 const dialog={open:false,querySelector:()=>content,querySelectorAll:selector=>selector.includes('language')?languages:choices,
  showModal(){this.open=true;},close(){this.open=false;}};
 const button={},entry={querySelector:()=>button};
 const window={};
 vm.runInNewContext(source,{window,nxAccount:{userId},localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
  document:{body:{classList:{contains:()=>locked}},getElementById:id=>id==='nx-manual-dialog'?dialog:entry}});
 return {manual:window.NexuraManual,dialog,content,languages,choices,button};
}
test('first verified login opens bilingual guide and either choice persists per account',()=>{
 const storage=new Map();
 const locked=setup('one',storage,true);
 locked.manual.signedIn();
 assert.equal(locked.dialog.open,false);
 const first=setup('one',storage);
 first.manual.signedIn();
 assert.equal(first.dialog.open,true);
 assert.match(first.dialog.innerHTML,/Welcome to Work N Adapt/);
 first.languages[1].onclick();
 assert.equal(first.content.dir,'rtl');
 first.choices[0].onclick();
 const resumed=setup('one',storage);
 resumed.manual.signedIn();
 assert.equal(resumed.dialog.open,false);
 resumed.button.onclick();
 assert.equal(resumed.dialog.open,true);
 assert.doesNotMatch(resumed.dialog.innerHTML,/Welcome to Work N Adapt/);
 const other=setup('two',storage);
 other.manual.signedIn();
 assert.equal(other.dialog.open,true);
 other.choices[1].onclick();
 const skipped=setup('two',storage);
 skipped.manual.signedIn();
 assert.equal(skipped.dialog.open,false);
});
