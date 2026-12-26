// Журнал разговоров консультанта — безопасно: переписка идёт через GitHub только зашифрованной.
// node ai/chats-get.mjs 24            — разговоры за 24 часа (печатает на экран)
// node ai/chats-get.mjs tg            — кто нажал Start у Telegram-бота
// REF=<ветка> — запустить задачу с другой ветки. Нужен gh с доступом к репозиторию.
// Ключ каждый раз новый, живёт только в памяти этой программы. Не сохраняйте вывод в репозиторий.
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, privateDecrypt, createDecipheriv, constants, randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
const R = 'repos/KruzhnovSergei/bestcomp/actions', arg = process.argv[2] || '24', wf = arg === 'tg' ? 'tg-chats.yml' : 'ai-chats.yml';
const gh = (...a) => execFileSync('gh', ['api', ...a], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }), wait = s => new Promise(z => setTimeout(z, s * 1000));
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), tag = randomBytes(6).toString('hex');
gh('-X', 'POST', `${R}/workflows/${wf}/dispatches`, '-f', `ref=${process.env.REF || 'main'}`, '-f', `inputs[pub]=${pub}`, '-f', `inputs[id]=${tag}`, ...(arg === 'tg' ? [] : ['-f', `inputs[hours]=${arg}`]));
let run = null;
for (let i = 0; i < 40 && !(run && run.status === 'completed'); i++) { await wait(5);
  run = JSON.parse(gh(`${R}/workflows/${wf}/runs?per_page=15`)).workflow_runs.find(r => (r.display_title || r.name || '').includes(tag)) || run; }
if (!run || run.status !== 'completed') { console.error('Задача не завершилась за 200 секунд'); process.exit(1); }
const job = JSON.parse(gh(`${R}/runs/${run.id}/jobs`)).jobs[0].id; let log = '';
for (let i = 0; i < 8 && !log; i++) { try { log = gh(`${R}/jobs/${job}/logs`); } catch (e) { await wait(5); } }
const s = [...log.matchAll(/^\S+ SEAL:([A-Za-z0-9+/=.]+)\s*$/gm)].map(m => m[1]).join('');
if (!s) { console.error(`Выгрузка не удалась (${run.conclusion}), запуск ${run.id}`); process.exit(1); }
const [k, iv, t, d] = s.split('.').map(x => Buffer.from(x, 'base64')), key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k);
const c = createDecipheriv('aes-256-gcm', key, iv); c.setAuthTag(t); process.stdout.write(gunzipSync(Buffer.concat([c.update(d), c.final()])));
