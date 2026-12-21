#!/usr/bin/env node
// Builds packs/manifest.json from the pack files in packs/.
// Usage: node tools/build-pack-manifest.mjs
//
// The script reads every *.json file in packs/ except manifest.json,
// computes its SHA-256 hash and size, signs the bytes with a throwaway
// test ECDSA P-256 key pair, and writes packs/manifest.json.
//
// The PRIVATE KEY in this script is a THROWAWAY TEST KEY used only for
// the pilot packs in the repo. The production signing key is generated
// by the owner and never enters the repo.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;
const packsDir = join(import.meta.dirname ?? new URL('.', import.meta.url).pathname, '..', 'packs');

// Throwaway test key pair (P-256). The public half matches
// DATA_PACK_PUBLIC_KEY_JWK in src/services/data-packs.ts.
const TEST_PRIVATE_KEY_JWK = {
  kty: 'EC',
  crv: 'P-256',
  x: 'jkVJreVXW_3zc7DnlOsTIsdoMUZ4LPrTVw0q8FPb9yY',
  y: 'OA3ugqgoHfllMFkcB7Wvztq5DN590kz7jsmF3UULPHk',
  d: 'OdK-TLezkWmCjhgxDfZ5cFl6uOiwl-BsuwgNKjoojEU',
  ext: true,
};

async function sha256Hex(bytes) {
  const digest = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes) {
  // Node buffer
  return Buffer.from(bytes).toString('base64');
}

async function signBytes(bytes, privateKeyJwk) {
  const key = await subtle.importKey(
    'jwk',
    privateKeyJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes);
  return bytesToBase64(new Uint8Array(sig));
}

async function main() {
  const files = readdirSync(packsDir)
    .filter((f) => f.endsWith('.json') && f !== 'manifest.json')
    .sort();

  const packs = [];

  for (const file of files) {
    const path = join(packsDir, file);
    const bytes = readFileSync(path);
    const text = bytes.toString('utf-8');
    const pack = JSON.parse(text);

    const hash = await sha256Hex(bytes);
    const signature = await signBytes(bytes, TEST_PRIVATE_KEY_JWK);

    packs.push({
      name: pack.country,
      countryCode: pack.countryCode,
      version: pack.version,
      size: bytes.length,
      sha256: hash,
      signature,
      publishedAt: pack.publishedAt,
      minAppVersion: pack.minAppVersion,
      withdrawn: false,
      severity: 'routine',
      files: [
        {
          part: 'facts',
          version: pack.version,
          hash,
          size: bytes.length,
        },
      ],
    });

    console.log(`${file}: ${bytes.length} bytes, sha256 ${hash.slice(0, 16)}...`);
  }

  const manifest = {
    manifestVersion: 1,
    generatedAt: new Date().toISOString(),
    packs,
  };

  const manifestPath = join(packsDir, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Wrote ${manifestPath} with ${packs.length} pack(s).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
