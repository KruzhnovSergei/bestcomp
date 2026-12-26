// Репозиторий публичный, и журналы задач GitHub видят все. Переписку клиентов печатаем только зашифрованной:
// открытый ключ приходит на вход задачи, закрытый остаётся у того, кто её запустил (ai/chats-get.mjs).
// node ai/seal.mjs <файл с текстом>   (PUB — открытый ключ RSA, base64 DER)
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createPublicKey, publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';
const pub = createPublicKey({ key: Buffer.from(process.env.PUB || '', 'base64'), format: 'der', type: 'spki' });
if (pub.asymmetricKeyType !== 'rsa' || pub.asymmetricKeyDetails.modulusLength < 3072) throw new Error('нужен ключ RSA от 3072 бит');
const key = randomBytes(32), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([c.update(gzipSync(readFileSync(process.argv[2]))), c.final()]);
const k = publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
const out = [k, iv, c.getAuthTag(), data].map(x => x.toString('base64')).join('.');
console.log('SEAL-BEGIN'); for (let i = 0; i < out.length; i += 4000) console.log('SEAL:' + out.slice(i, i + 4000)); console.log('SEAL-END');
