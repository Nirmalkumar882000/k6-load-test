'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const KEY_PATH = path.join(ROOT_DIR, '.db-master.key');

function getMasterKey() {
  if (process.env.DB_SECRET_KEY) {
    return crypto.createHash('sha256').update(process.env.DB_SECRET_KEY).digest();
  }
  if (fs.existsSync(KEY_PATH)) {
    const hex = fs.readFileSync(KEY_PATH, 'utf8').trim();
    return Buffer.from(hex, 'hex');
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_PATH, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  return key;
}

function encryptSecret(plaintext) {
  if (!plaintext) return '';
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(ciphertext) {
  if (!ciphertext || typeof ciphertext !== 'string' || !ciphertext.includes(':')) return '';
  const [ivHex, tagHex, dataHex] = ciphertext.split(':');
  const key = getMasterKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

function maskConnection(conn) {
  if (!conn) return null;
  const copy = Object.assign({}, conn);
  if (copy.password !== undefined) copy.password = copy.password ? '********' : '';
  if (copy.passwordEnc !== undefined) {
    copy.hasPassword = Boolean(copy.passwordEnc);
    delete copy.passwordEnc;
  }
  if (copy.uri) {
    copy.uri = copy.uri.replace(/(:\/\/[^:]+:)[^@]+(@)/, '$1********$2');
  }
  if (copy.uriEnc) {
    copy.hasUri = Boolean(copy.uriEnc);
    delete copy.uriEnc;
  }
  return copy;
}

module.exports = {
  encryptSecret,
  decryptSecret,
  maskConnection,
};
