#!/usr/bin/env node
/**
 * 兑换码工具（离线签名，无需服务器）
 *
 *   npm run redeem:keygen                         生成签名密钥（只需一次）
 *   npm run redeem:issue -- supporter_pack 20     为某个商品生成 20 个兑换码
 *   npm run redeem:verify -- <兑换码>              检查一个兑换码是否有效
 *   npm run redeem:products                       查看商品编号
 *
 * 私钥保存在 keys/redeem-private.jwk（已在 .gitignore 中忽略），绝对不要提交到仓库或发给别人：
 * 拿到私钥的人可以无限生成兑换码。公钥写进 .env 的 VITE_REDEEM_PUBLIC_KEY 后重新构建即可。
 * 生成的兑换码会追加记录到 keys/issued-codes.csv，方便对账和查询。
 */
import { webcrypto, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS, PRODUCT_MAP, getProductByCodeIndex } from '../src/monetization/catalog.ts';
import {
  REDEEM_CODE_VERSION,
  formatCode,
  issuedDayFromDate,
  signRedeemCode,
  verifyRedeemCode,
} from '../src/monetization/redeem-code.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY_DIR = path.join(ROOT, 'keys');
const PRIVATE_KEY_PATH = path.join(KEY_DIR, 'redeem-private.jwk');
const PUBLIC_KEY_PATH = path.join(KEY_DIR, 'redeem-public.txt');
const LEDGER_PATH = path.join(KEY_DIR, 'issued-codes.csv');
const subtle = webcrypto.subtle;

function fail(msg) {
  console.error(`✖ ${msg}`);
  process.exit(1);
}

async function exportPublicB64(publicKey) {
  const raw = new Uint8Array(await subtle.exportKey('raw', publicKey));
  return Buffer.from(raw).toString('base64');
}

async function keygen(force) {
  if (fs.existsSync(PRIVATE_KEY_PATH) && !force) {
    fail(`${path.relative(ROOT, PRIVATE_KEY_PATH)} 已存在。重新生成会让已发出的兑换码全部失效，确定要换请加 --force。`);
  }
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', pair.privateKey);
  const pub = await exportPublicB64(pair.publicKey);
  fs.mkdirSync(KEY_DIR, { recursive: true });
  fs.writeFileSync(PRIVATE_KEY_PATH, JSON.stringify(jwk, null, 2), { mode: 0o600 });
  fs.writeFileSync(PUBLIC_KEY_PATH, `${pub}\n`);
  console.log('✔ 已生成兑换码签名密钥');
  console.log(`  私钥：${path.relative(ROOT, PRIVATE_KEY_PATH)}（请离线备份，切勿提交或外传）`);
  console.log('  把下面这一行写进 .env 后重新构建游戏：');
  console.log(`\nVITE_REDEEM_PUBLIC_KEY=${pub}\n`);
}

async function loadPrivateKey() {
  if (!fs.existsSync(PRIVATE_KEY_PATH)) fail('还没有密钥，请先运行 npm run redeem:keygen');
  const jwk = JSON.parse(fs.readFileSync(PRIVATE_KEY_PATH, 'utf8'));
  return subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

function readPublicKey() {
  if (process.env.VITE_REDEEM_PUBLIC_KEY) return process.env.VITE_REDEEM_PUBLIC_KEY.trim();
  if (fs.existsSync(PUBLIC_KEY_PATH)) return fs.readFileSync(PUBLIC_KEY_PATH, 'utf8').trim();
  return '';
}

async function issue(productId, countArg) {
  const product = PRODUCT_MAP[productId];
  if (!product) fail(`未知商品：${productId}。可用：${PRODUCTS.map((p) => p.id).join(', ')}`);
  const count = Number(countArg ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > 5000) fail('数量需为 1~5000 的整数');
  const key = await loadPrivateKey();
  const issuedDay = issuedDayFromDate(new Date());
  const pub = readPublicKey();
  const rows = [];
  for (let i = 0; i < count; i++) {
    const codeId = randomBytes(6).toString('hex');
    const code = await signRedeemCode(
      { version: REDEEM_CODE_VERSION, productIndex: product.codeIndex, codeId, issuedDay },
      key,
    );
    if (pub) {
      const check = await verifyRedeemCode(code, pub);
      if (!check.ok) fail(`自检失败：${check.error}（keys/redeem-public.txt 与私钥不匹配？）`);
    }
    rows.push({ codeId, code: formatCode(code) });
  }
  fs.mkdirSync(KEY_DIR, { recursive: true });
  if (!fs.existsSync(LEDGER_PATH)) fs.writeFileSync(LEDGER_PATH, 'issued_at,product_id,code_id,code\n');
  const now = new Date().toISOString();
  fs.appendFileSync(LEDGER_PATH, rows.map((r) => `${now},${product.id},${r.codeId},${r.code}`).join('\n') + '\n');
  console.log(`✔ ${product.name} × ${count}（已追加到 ${path.relative(ROOT, LEDGER_PATH)}）\n`);
  for (const r of rows) console.log(r.code);
}

async function verify(code) {
  const pub = readPublicKey();
  if (!pub) fail('找不到公钥：请设置 VITE_REDEEM_PUBLIC_KEY 或先运行 redeem:keygen');
  const res = await verifyRedeemCode(code ?? '', pub);
  if (!res.ok) fail(res.error);
  const product = getProductByCodeIndex(res.payload.productIndex);
  console.log(`✔ 有效：${product ? product.name : `未知商品 #${res.payload.productIndex}`} · 编号 ${res.payload.codeId}`);
}

function listProducts() {
  for (const p of PRODUCTS) {
    console.log(`${p.id.padEnd(18)} #${p.codeIndex}  ¥${(p.priceFen / 100).toFixed(2).padStart(6)}  ${p.name}`);
  }
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'keygen') await keygen(args.includes('--force'));
else if (cmd === 'issue') await issue(args[0], args[1]);
else if (cmd === 'verify') await verify(args.join(''));
else if (cmd === 'products') listProducts();
else {
  console.log('用法：redeem-codes.mjs keygen [--force] | issue <商品ID> [数量] | verify <兑换码> | products');
  process.exit(cmd ? 1 : 0);
}
