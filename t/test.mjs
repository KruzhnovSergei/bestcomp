import fs from 'fs';import vm from 'vm';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,increment,deleteDoc} from 'firebase/firestore';
const env=await initializeTestEnvironment({projectId:'sklad-rbit',firestore:{host:'127.0.0.1',port:8099,rules:fs.readFileSync('firestore.rules','utf8')}});
const src=fs.readFileSync('config.js','utf8')+'\n'+fs.readFileSync('stats.js','utf8');
let st=[];
async function visit(store,{ref='',ua='Mozilla/5.0 (Windows NT 10.0)',search='',host='bestcomp.kg',at=Date.parse('2026-12-23T16:00:00Z'),touch=0}={}){
  let p=null;const ls={getItem:k=>k in store?store[k]:null,setItem:(k,v)=>store[k]=String(v),removeItem:k=>delete store[k]};
  class D extends Date{constructor(...a){a.length?super(...a):super(at)}static now(){return at}}
  const w={navigator:{userAgent:ua,maxTouchPoints:touch},location:{hostname:host,search},document:{referrer:ref,getElementById:()=>null},localStorage:ls,URL,Date:D,JSON,
    fetch:(u,o)=>p=fetch(u.replace('https://firestore.googleapis.com','http://127.0.0.1:8099'),o).then(async r=>{const t=await r.clone().text();st.push(r.status+(r.ok?'':' '+t.slice(0,300)));return r})};
  w.window=w;vm.runInNewContext(src,w);if(p)await p;await new Promise(r=>setTimeout(r,30));if(p)store.bc_seen='1';return !!p}
const own=env.authenticatedContext('o',{email:'owner@example.com',email_verified:true}).firestore(),anon=env.unauthenticatedContext().firestore();
const g=async id=>{const d=await getDoc(doc(own,'sitedays/'+id));return d.exists()?JSON.stringify(d.data(),Object.keys(d.data()).sort()):null};
const A={},B={},C={};
await visit(A,{ref:'https://l.instagram.com/',ua:'Mozilla iPhone Mobile Instagram 300'});await visit(A);await visit(B,{ref:'https://www.google.com/'});
await visit(A,{at:Date.parse('2026-12-23T18:30:00Z')});
await visit(B,{at:Date.parse('2026-12-28T05:00:00Z')});
console.log('bot',await visit(C,{ua:'Googlebot'}),'owner',await visit({bc_owner:'1'}),'otherhost',await visit(C,{host:'x.github.io'}));
console.log(st.join(' | '));for(const i of ['D2026-12-23','D2026-12-24','D2026-12-28','W2026-12-21','W2026-12-28','M2026-12'])console.log(i,await g(i));
const f=async(n,p)=>{try{await assertFails(p);console.log('ok deny:',n)}catch(e){console.log('!!! ALLOWED',n);process.exitCode=1}};
await f('anon read',getDoc(doc(anon,'sitedays/D2026-12-23')));await f('+5',updateDoc(doc(anon,'sitedays/D2026-12-23'),{v:increment(5)}));
await f('-1',updateDoc(doc(anon,'sitedays/D2026-12-23'),{v:increment(-1)}));await f('extra field',updateDoc(doc(anon,'sitedays/D2026-12-23'),{x:1}));
await f('overwrite',setDoc(doc(anon,'sitedays/D2026-12-23'),{v:1}));await f('delete',deleteDoc(doc(anon,'sitedays/D2026-12-23')));await f('bad id',setDoc(doc(anon,'sitedays/abc'),{v:1}));
await f('create 100',setDoc(doc(anon,'sitedays/D2026-12-30'),{v:100}));await assertSucceeds(updateDoc(doc(anon,'sitedays/D2026-12-23'),{pv:increment(1)}));
await env.cleanup();process.exit(process.exitCode||0);
