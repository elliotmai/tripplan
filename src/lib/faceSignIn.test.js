/* global Buffer */
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimsOf } from './faceSignIn.js';

const token = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

test('reads who a face sign-in is for', () => {
  assert.equal(claimsOf(token({ sub: 'u-1', exp: 5 })).sub, 'u-1');
});
test('url-safe characters are handled', () => {
  const name = '\u00ff\u00fe?>>'; // base64url of this has - and _
  assert.equal(claimsOf(token({ sub: 'u', name })).name, name);
});
test('junk gives null', () => assert.equal(claimsOf('nope'), null));
