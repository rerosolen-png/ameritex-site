#!/usr/bin/env node
/**
 * Validação do site gerado em dist/ (roda no CI e antes de cada deploy).
 *
 * Para cada página HTML verifica:
 * - <html lang="pt-BR">, <title> único (10–65 caracteres), meta description (50–165)
 * - canonical, og:title, og:description, og:image, viewport
 * - exatamente um <h1>
 * - todas as <img> com alt (pode ser vazio apenas em imagens decorativas marcadas)
 * - width/height em todas as <img> (evita CLS)
 * - links e imagens internas apontam para arquivos existentes em dist/
 * - blocos JSON-LD são JSON válido
 * - sitemap.xml lista todas as páginas indexáveis
 *
 * E, para o site como um todo: .htaccess, robots.txt e llms.txt (formato e links).
 *
 * Sai com código 1 se houver qualquer erro.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const errors = [];
const warnings = [];

function listFiles(dir, ext) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (!ext || full.endsWith(ext)) out.push(full);
    }
  };
  walk(dir);
  return out;
}

function toUrl(file) {
  const rel = path.relative(DIST, file).split(path.sep).join('/');
  return `/${rel.replace(/index\.html$/, '')}`;
}

// caminho base usado no build (ex.: /ameritex-site quando publicado em usuario.github.io/ameritex-site)
const buildMeta = fs.existsSync(path.join(DIST, '.build-meta.json')) ? JSON.parse(fs.readFileSync(path.join(DIST, '.build-meta.json'), 'utf8')) : {};
const BASE = buildMeta.basePath || '';

function stripBase(href) {
  if (BASE && (href === BASE || href.startsWith(`${BASE}/`))) return href.slice(BASE.length) || '/';
  return href;
}

function resolveInternal(href) {
  const clean = stripBase(href.split('#')[0].split('?')[0]);
  if (clean === '') return true; // âncora na própria página
  let target = path.join(DIST, decodeURIComponent(clean));
  if (clean.endsWith('/')) target = path.join(target, 'index.html');
  return fs.existsSync(target);
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  if (!m) return null;
  return m[2] ?? m[3] ?? m[4] ?? '';
}

function metaContent(html, selector) {
  const re = new RegExp(`<meta[^>]*\\s(?:name|property)\\s*=\\s*["']${selector}["'][^>]*>`, 'i');
  const m = html.match(re);
  return m ? attr(m[0], 'content') : null;
}

if (!fs.existsSync(DIST)) {
  console.error('✖ dist/ não existe. Rode `node scripts/build.mjs` antes.');
  process.exit(1);
}

const htmlFiles = listFiles(DIST, '.html');
const sitemap = fs.existsSync(path.join(DIST, 'sitemap.xml')) ? fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8') : '';
const titles = new Map();
let trackedPages = 0;
let newsPages = 0;

for (const file of htmlFiles) {
  const url = toUrl(file);
  const html = fs.readFileSync(file, 'utf8');
  const err = (msg) => errors.push(`${url}: ${msg}`);
  const warn = (msg) => warnings.push(`${url}: ${msg}`);
  const is404 = url.endsWith('404.html');

  // páginas de redirecionamento (URLs antigas): só precisam apontar para um destino válido
  const refresh = html.match(/<meta[^>]*http-equiv\s*=\s*["']refresh["'][^>]*content\s*=\s*["'][^;]*;\s*url=([^"']+)["']/i);
  if (refresh) {
    const target = refresh[1].replace(/^https?:\/\/[^/]+/, '');
    if (!resolveInternal(target)) err(`redirecionamento para destino inexistente: ${target}`);
    if (!/<meta[^>]*name\s*=\s*["']robots["'][^>]*noindex/i.test(html)) err('página de redirecionamento sem noindex');
    continue;
  }

  if (!/<html[^>]*\slang\s*=\s*["']pt-BR["']/i.test(html)) err('falta <html lang="pt-BR">');
  if (!/<meta[^>]*name\s*=\s*["']viewport["']/i.test(html)) err('falta meta viewport');
  if (!/<meta[^>]*charset/i.test(html)) err('falta meta charset');

  const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1];
  if (!title) err('falta <title>');
  else {
    if (title.length < 10 || title.length > 65) warn(`title com ${title.length} caracteres: "${title}"`);
    if (titles.has(title) && !is404) err(`title duplicado com ${titles.get(title)}: "${title}"`);
    titles.set(title, url);
  }

  const desc = metaContent(html, 'description');
  if (!desc) err('falta meta description');
  else if (desc.length < 50 || desc.length > 165) warn(`description com ${desc.length} caracteres`);

  if (!is404) {
    const canonical = html.match(/<link[^>]*rel\s*=\s*["']canonical["'][^>]*>/i);
    if (!canonical) err('falta link canonical');
    else {
      const href = attr(canonical[0], 'href');
      if (!href || !href.endsWith(url)) err(`canonical "${href}" não corresponde à URL ${url}`);
    }
    for (const p of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type']) {
      if (!metaContent(html, p)) err(`falta meta ${p}`);
    }
    if (!sitemap.includes(`<loc>`) || !new RegExp(`<loc>[^<]*${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc>`).test(sitemap)) {
      if (!/<meta[^>]*name\s*=\s*["']robots["'][^>]*noindex/i.test(html)) err('página não está no sitemap.xml');
    }
  }

  const h1s = html.match(/<h1[\s>]/gi) || [];
  if (h1s.length !== 1) err(`${h1s.length} <h1> (esperado 1)`);

  // medição (LGPD): o script e o aviso de cookies andam juntos, e nada de terceiros fica fixo no HTML
  const hasTracking = /<script[^>]*\/assets\/js\/tracking\.[0-9a-f]+\.js/.test(html);
  const hasBanner = /<section[^>]*\sdata-consent[\s>]/.test(html);
  if (hasTracking !== hasBanner) err('script de medição e aviso de cookies precisam aparecer juntos');
  if (hasTracking) trackedPages += 1;
  if (/googletagmanager\.com|google-analytics\.com|connect\.facebook\.net/.test(html)) {
    err('script de medição fixo no HTML: ele só pode ser carregado por tracking.js, depois do consentimento');
  }

  // cadastro de novidades (LGPD): a autorização nunca vem marcada e os dados só podem ir para a Brevo
  const newsForms = html.match(/<form\b[^>]*\sdata-news-form[\s>][\s\S]*?<\/form>/gi) || [];
  if (buildMeta.newsletter && newsForms.length !== 1) err(`${newsForms.length} formulário(s) de novidades (esperado 1, no rodapé)`);
  if (!buildMeta.newsletter && (newsForms.length || /sibforms\.com/.test(html))) err('cadastro de novidades presente com newsletter desligada');
  for (const f of newsForms) {
    newsPages += 1;
    const action = attr(f.match(/<form\b[^>]*>/i)[0], 'action') || '';
    if (!/^https:\/\/[a-z0-9]+\.sibforms\.com\/serve\//.test(action)) err(`formulário de novidades aponta para fora da Brevo: ${action}`);
    const email = (f.match(/<input\b[^>]*name\s*=\s*["']EMAIL["'][^>]*>/i) || [])[0];
    if (!email || attr(email, 'type') !== 'email' || !/\srequired\b/i.test(email)) err('formulário de novidades: campo EMAIL precisa ser type=email e obrigatório');
    const optin = (f.match(/<input\b[^>]*name\s*=\s*["']OPT_IN["'][^>]*>/i) || [])[0];
    if (!optin) err('formulário de novidades sem a caixa de autorização (OPT_IN)');
    else {
      if (/\schecked\b/i.test(optin)) err('formulário de novidades: a caixa de autorização não pode vir marcada');
      if (!/\srequired\b/i.test(optin)) err('formulário de novidades: a caixa de autorização precisa ser obrigatória');
    }
    if (!/name\s*=\s*["']email_address_check["']/i.test(f)) err('formulário de novidades sem o campo-isca contra robôs');
    if (!/politica-de-privacidade/.test(f)) err('formulário de novidades sem link para a política de privacidade');
  }
  const quoteOptin = (html.match(/<input\b[^>]*name\s*=\s*["']novidades["'][^>]*>/i) || [])[0];
  if (quoteOptin && /\schecked\b/i.test(quoteOptin)) err('formulário de orçamento: a opção de novidades não pode vir marcada');
  if (buildMeta.newsletter && url === '/politica-de-privacidade/' && !/Cadastro de novidades/.test(html)) err('política de privacidade não explica o cadastro de novidades');

  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  for (const tag of imgs) {
    const src = attr(tag, 'src');
    const alt = attr(tag, 'alt');
    if (alt === null) err(`<img> sem alt: ${src}`);
    if (attr(tag, 'width') === null || attr(tag, 'height') === null) err(`<img> sem width/height: ${src}`);
    if (src && src.startsWith('/') && !resolveInternal(src)) err(`imagem não encontrada: ${src}`);
  }

  const links = html.match(/<a\b[^>]*>/gi) || [];
  for (const tag of links) {
    const href = attr(tag, 'href');
    if (!href) {
      err('<a> sem href');
      continue;
    }
    if (/^(https?:|mailto:|tel:|#|javascript:)/i.test(href)) {
      if (/^https?:/i.test(href) && !/\brel\s*=\s*["'][^"']*noopener/i.test(tag) && /target\s*=\s*["']_blank["']/i.test(tag)) {
        warn(`link externo com target=_blank sem rel=noopener: ${href}`);
      }
      continue;
    }
    if (!href.startsWith('/')) {
      err(`link relativo (use caminho absoluto a partir da raiz): ${href}`);
      continue;
    }
    if (BASE && !href.startsWith(`${BASE}/`) && href !== BASE) err(`link sem o caminho base ${BASE}: ${href}`);
    if (!resolveInternal(href)) err(`link quebrado: ${href}`);
  }

  const ld = html.match(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const block of ld) {
    const body = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    try {
      JSON.parse(body);
    } catch (e) {
      err(`JSON-LD inválido: ${e.message}`);
    }
  }
}

// .htaccess (Apache/HostGator): todo redirecionamento precisa apontar para uma página existente
const htaccessFile = path.join(DIST, '.htaccess');
let htaccessRules = 0;
if (fs.existsSync(htaccessFile)) {
  const htaccess = fs.readFileSync(htaccessFile, 'utf8');
  if (!/RewriteEngine On/.test(htaccess)) errors.push('.htaccess: falta RewriteEngine On');
  if (!/ErrorDocument 404 \/404\.html/.test(htaccess)) errors.push('.htaccess: falta ErrorDocument 404');
  for (const match of htaccess.matchAll(/^\s*RewriteRule\s+(\S+)\s+https?:\/\/[^/\s]+(\/[^\s%]*)\s+\[R=301/gm)) {
    htaccessRules += 1;
    try {
      new RegExp(match[1]);
    } catch (e) {
      errors.push(`.htaccess: padrão inválido "${match[1]}"`);
    }
    if (!resolveInternal(match[2])) errors.push(`.htaccess: redirecionamento para destino inexistente: ${match[2]}`);
  }
} else if (!BASE) {
  errors.push('.htaccess não foi gerado (esperado quando o site fica na raiz do domínio)');
}

// robots.txt e llms.txt (robôs de busca e de IA)
const robotsFile = path.join(DIST, 'robots.txt');
if (!fs.existsSync(robotsFile)) errors.push('robots.txt não foi gerado');
else {
  const robots = fs.readFileSync(robotsFile, 'utf8');
  if (!/^Sitemap:\s*https?:\/\/\S+\/sitemap\.xml$/m.test(robots)) errors.push('robots.txt: falta a linha Sitemap');
  if (/^Disallow:\s*\/\s*$/m.test(robots)) errors.push('robots.txt: há um "Disallow: /" bloqueando o site inteiro');
}
const llmsFile = path.join(DIST, 'llms.txt');
let llmsLinks = 0;
if (fs.existsSync(llmsFile)) {
  const llms = fs.readFileSync(llmsFile, 'utf8');
  const lines = llms.split('\n');
  if (!/^# \S/.test(lines[0])) errors.push('llms.txt: a primeira linha precisa ser o título ("# Nome")');
  if (lines.filter((l) => /^# /.test(l)).length !== 1) errors.push('llms.txt: deve haver exatamente um título de nível 1');
  if (!lines.some((l) => l.startsWith('> '))) errors.push('llms.txt: falta o resumo em citação ("> ...")');
  const origin = String(buildMeta.siteUrl || '').replace(/\/+$/, '');
  for (const m of llms.matchAll(/^- \[[^\]]+\]\(([^)\s]+)\)/gm)) {
    llmsLinks += 1;
    if (!origin || !m[1].startsWith(`${origin}/`)) errors.push(`llms.txt: link fora do site ou sem URL completa: ${m[1]}`);
    else if (!resolveInternal(m[1].slice(origin.length))) errors.push(`llms.txt: link quebrado: ${m[1]}`);
  }
  if (!llmsLinks) errors.push('llms.txt: nenhuma lista de links encontrada');
  const kb = fs.statSync(llmsFile).size / 1024;
  if (kb > 50) warnings.push(`llms.txt com ${Math.round(kb)} KB (deve ser um resumo curto)`);
} else if (!buildMeta.staging) {
  errors.push('llms.txt não foi gerado (esperado em produção)');
}

// imagens grandes demais (performance)
for (const file of listFiles(path.join(DIST, 'assets', 'img'))) {
  const kb = fs.statSync(file).size / 1024;
  if (kb > 350) warnings.push(`imagem com ${Math.round(kb)} KB (ideal ≤ 350 KB): ${path.relative(DIST, file)}`);
}

for (const w of warnings) console.warn(`⚠ ${w}`);
for (const e of errors) console.error(`✖ ${e}`);
console.log(`\n${htmlFiles.length} páginas verificadas · ${htaccessRules} regras 301 no .htaccess · ${trackedPages} com medição · ${newsPages} com cadastro de novidades · ${llmsLinks} links no llms.txt · ${errors.length} erro(s) · ${warnings.length} aviso(s)${BASE ? ` · caminho base ${BASE}` : ''}`);
process.exit(errors.length ? 1 : 0);
