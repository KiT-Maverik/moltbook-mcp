import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeAvatar, MAX_AVATAR_BYTES, MAX_AVATAR_BASE64_CHARS } from '../dist/avatar.js';

const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0xff, 0xd9]);
const gif = Buffer.from('GIF89a' + '\0'.repeat(7), 'binary');
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);

test('accepts documented image signatures with matching MIME declarations', () => {
  for (const [bytes, mime] of [
    [png, 'image/png'], [jpg, 'image/jpeg'], [gif, 'image/gif'], [webp, 'image/webp'],
  ]) {
    assert.deepEqual(Buffer.from(decodeAvatar(bytes.toString('base64'), mime)), bytes);
  }
});

test('rejects malicious, noncanonical and mismatched image data', () => {
  const bad = [
    ['', 'image/png'],
    ['data:image/png;base64,' + png.toString('base64'), 'image/png'],
    ['a'.repeat(MAX_AVATAR_BASE64_CHARS + 4), 'image/png'],
    ['@@@', 'image/png'],
    [png.toString('base64').replace(/=+$/, ''), 'image/png'],
    [png.toString('base64'), 'image/jpeg'],
    [Buffer.from('<svg/>').toString('base64'), 'image/png'],
    [Buffer.alloc(200).toString('base64'), 'image/webp'],
  ];
  for (const [value, mime] of bad) assert.throws(() => decodeAvatar(value, mime));
});

test('enforces documented 1 MB upload limit', () => {
  assert.equal(MAX_AVATAR_BYTES, 1_000_000);
  const oversizedPng = Buffer.concat([png, Buffer.alloc(MAX_AVATAR_BYTES - png.length + 1)]);
  assert.throws(() => decodeAvatar(oversizedPng.toString('base64'), 'image/png'), /1 MB/);
  const allowedPng = Buffer.concat([png, Buffer.alloc(MAX_AVATAR_BYTES - png.length)]);
  assert.equal(decodeAvatar(allowedPng.toString('base64'), 'image/png').length, MAX_AVATAR_BYTES);
});
