import fs from 'fs';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';import {doc,getDoc} from 'firebase/firestore';
const env=await initializeTestEnvironment({projectId:'sklad-rbit',firestore:{host:'127.0.0.1',port:8099,rules:fs.readFileSync('firestore.rules','utf8')}});
const b=JSON.parse(fs.readFileSync('post.json','utf8'));const U='http://127.0.0.1:8099/v1/projects/sklad-rbit/databases/(default)/documents:commit';
const send=async(x)=>{const r=await fetch(U,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(x)});return r.status+' '+(await r.text()).slice(0,200).replace(/\s+/g,' ')};
console.log('ORDER',await send(b));console.log('SAME ID AGAIN',await send(b));
const c=JSON.parse(JSON.stringify(b).replace(/siteorders\/\w+/,'siteorders/aaaaaaaaaaaaaaaaaaaa'));c.writes[0].update.fields.extra={stringValue:'x'};console.log('EXTRA FIELD',await send(c));
const own=env.authenticatedContext('o',{email:'owner@example.com',email_verified:true}).firestore();
const id=b.writes[0].update.name.split('/').pop();const d=await getDoc(doc(own,'siteorders/'+id));console.log('READ',JSON.stringify(d.data()));process.exit(0);
