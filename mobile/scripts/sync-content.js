'use strict';

/**
 * Build-time sync: copy the live diagnostic engine and extract legal pages
 * from the website source so the native app never invents HVAC advice.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '..');
const vendorRoot = path.join(mobileRoot, 'vendor');

const ENGINE_FILES = [
  'assets/flow.js',
  'assets/ts-lane.js',
  'assets/heating-lanes.js',
  'assets/ta-wave3.js',
  'assets/ts-data.json',
  'assets/heating-data.json',
  'content/mirrors/compiled.json',
  'content/mirrors/serve-v0.json'
];

const LOCKED_OFF = ['advancedRepairsEnabled', 'catalogEnabled', 'referralEnabled', 'aiChatEnabled'];

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function readConfig() {
  const text = fs.readFileSync(path.join(repoRoot, 'assets/config.js'), 'utf8');
  const sandbox = { window: {} };
  require('vm').runInNewContext(text, sandbox);
  const config = sandbox.window.SW_CONFIG;
  if (!config) throw new Error('Could not read assets/config.js');
  for (const flag of LOCKED_OFF) {
    if (config[flag] !== false) {
      throw new Error(flag + ' must stay false for the public mobile app.');
    }
  }
  return {
    version: config.version,
    contentVersion: config.contentVersion,
    privacyVersion: config.privacyVersion,
    termsVersion: config.termsVersion,
    domain: config.domain,
    contactEmail: config.contactEmail,
    operatorName: 'Second Wrench LLC',
    displayName: 'Second Wrench',
    bundleId: 'co.secondwrench.app',
    breakerResetOnceEnabled: config.breakerResetOnceEnabled === true,
    tsAnalogWave3Enabled: config.tsAnalogWave3Enabled === true,
    tsBlankScreenV2Enabled: config.tsBlankScreenV2Enabled === true,
    advancedRepairsEnabled: false,
    catalogEnabled: false,
    referralEnabled: false,
    aiChatEnabled: false,
    aiThermostatEnabled: false,
    mirrorsEnabled: false,
    stageLatchStepsEnabled: false
  };
}

function copyEngine() {
  const hashes = {};
  for (const rel of ENGINE_FILES) {
    const from = path.join(repoRoot, rel);
    const to = path.join(vendorRoot, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    hashes[rel] = sha256(from);
  }
  return hashes;
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&u2019;/g, '\u2019');
}

function htmlToBlocks(html) {
  const blocks = [];
  const cleaned = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<button[\s\S]*?<\/button>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n');
  const re = /<(h1|h2|h3|p|li|a)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match;
  const consumed = [];
  while ((match = re.exec(cleaned))) {
    consumed.push([match.index, match.index + match[0].length]);
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    const inner = decodeEntities(match[3].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!inner) continue;
    if (tag === 'a') {
      const href = (attrs.match(/href=["']([^"']+)["']/) || [])[1] || '';
      blocks.push({ type: 'link', text: inner, href });
    } else if (tag === 'li') {
      blocks.push({ type: 'li', text: inner });
    } else if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      blocks.push({ type: tag, text: inner });
    } else {
      const links = [];
      const linkRe = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let linkMatch;
      while ((linkMatch = linkRe.exec(match[3]))) {
        links.push({
          href: linkMatch[1],
          text: decodeEntities(linkMatch[2].replace(/<[^>]+>/g, '')).trim()
        });
      }
      blocks.push({ type: 'p', text: inner, links });
    }
  }
  if (!blocks.length) {
    const text = decodeEntities(cleaned.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (text) blocks.push({ type: 'p', text });
  }
  return blocks;
}

function extractLegalPages() {
  const { JSDOM } = require(path.join(repoRoot, 'node_modules/jsdom'));
  const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://secondwrench.co/',
    pretendToBeVisual: true,
    runScripts: 'outside-only'
  });
  const { window } = dom;
  const scripts = [
    'assets/config.js',
    'assets/ts-runtime.js',
    'assets/ts-lane.js',
    'assets/ta-wave3.js',
    'assets/heating-data.js',
    'assets/heating-lanes.js',
    'assets/flow.js',
    'assets/app.js'
  ];
  for (const rel of scripts) {
    window.eval(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
  }
  const pages = {};
  for (const route of ['/about', '/safety', '/terms', '/privacy', '/disclosures', '/sources']) {
    window.location.hash = '#' + route;
    window.dispatchEvent(new window.Event('hashchange'));
    const main = window.document.getElementById('main');
    const title = (main.querySelector('h1') && main.querySelector('h1').textContent) || route;
    pages[route.slice(1)] = {
      title: title.trim(),
      liveUrl: 'https://secondwrench.co/#' + route,
      blocks: htmlToBlocks(main.innerHTML)
    };
  }
  return pages;
}

async function writeIcons() {
  const sharp = require('sharp');
  const svg = fs.readFileSync(path.join(repoRoot, 'assets/favicon.svg'));
  const images = path.join(mobileRoot, 'assets/images');
  fs.mkdirSync(images, { recursive: true });

  const mark = await sharp(svg).resize(1024, 1024).png().toBuffer();
  await sharp({
    create: { width: 1024, height: 1024, channels: 3, background: '#b82030' }
  })
    .composite([{ input: mark, gravity: 'centre' }])
    .png()
    .toFile(path.join(images, 'icon.png'));

  const splashMark = await sharp(svg).resize(280, 280).png().toBuffer();
  await sharp({
    create: { width: 1284, height: 2778, channels: 3, background: '#17181b' }
  })
    .composite([{ input: splashMark, gravity: 'centre' }])
    .png()
    .toFile(path.join(images, 'splash.png'));

  await sharp(svg).resize(180, 180).png().toFile(path.join(images, 'splash-icon.png'));

  const fg = await sharp(svg).resize(680, 680).png().toBuffer();
  await sharp({
    create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
  })
    .composite([{ input: fg, gravity: 'centre' }])
    .png()
    .toFile(path.join(images, 'android-icon-foreground.png'));

  await sharp({
    create: { width: 1024, height: 1024, channels: 3, background: '#17181b' }
  })
    .png()
    .toFile(path.join(images, 'android-icon-background.png'));

  await sharp(svg)
    .resize(680, 680)
    .greyscale()
    .png()
    .toFile(path.join(images, 'android-icon-monochrome.png'));

  await sharp(svg).resize(48, 48).png().toFile(path.join(images, 'favicon.png'));
}

async function main() {
  fs.rmSync(vendorRoot, { recursive: true, force: true });
  fs.mkdirSync(vendorRoot, { recursive: true });
  const config = readConfig();
  const hashes = copyEngine();
  const legal = extractLegalPages();
  fs.writeFileSync(path.join(vendorRoot, 'config.json'), JSON.stringify(config, null, 2) + '\n');
  fs.writeFileSync(path.join(vendorRoot, 'legal.json'), JSON.stringify(legal, null, 2) + '\n');
  fs.writeFileSync(
    path.join(vendorRoot, 'manifest.json'),
    JSON.stringify({ syncedAt: new Date().toISOString(), hashes, contentVersion: config.contentVersion }, null, 2) + '\n'
  );
  await writeIcons();
  console.log('Synced diagnostic engine, legal pages, and icons for content ' + config.contentVersion);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
