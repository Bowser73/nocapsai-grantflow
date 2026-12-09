import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl, previewOrigin } from '../lib/runtime/preview';
test('preview auth uses deployment origin, not inherited production URL',()=>{
 assert.equal(previewOrigin({VERCEL_ENV:'preview',VERCEL_URL:'grantflow-test.vercel.app',AUTH_URL:'https://production.example'}),'https://grantflow-test.vercel.app');
 assert.throws(()=>previewOrigin({VERCEL_ENV:'preview',VERCEL_URL:'attacker.example/path'}));
});
test('preview cannot fall back to production or the same pooled server',()=>{
 assert.throws(()=>databaseUrl({VERCEL_ENV:'preview',DATABASE_URL:'postgresql://prod.example/db'}));
 assert.throws(()=>databaseUrl({VERCEL_ENV:'preview',DATABASE_URL:'postgresql://ep-one.neon.tech/db',PREVIEW_DATABASE_URL:'postgresql://ep-one-pooler.neon.tech/test'}));
 assert.equal(databaseUrl({VERCEL_ENV:'preview',DATABASE_URL:'postgresql://ep-one.neon.tech/db',PREVIEW_DATABASE_URL:'postgresql://ep-two.neon.tech/db'}),'postgresql://ep-two.neon.tech/db');
});
test('production and local configuration remain unchanged',()=>{
 assert.equal(previewOrigin({VERCEL_ENV:'production',AUTH_URL:'https://production.example'}),undefined);
 assert.equal(databaseUrl({VERCEL_ENV:'production',DATABASE_URL:'postgresql://prod.example/db',PREVIEW_DATABASE_URL:'postgresql://test.example/db'}),'postgresql://prod.example/db');
 assert.equal(databaseUrl({DATABASE_URL:'postgresql://localhost/test'}),'postgresql://localhost/test');
});
