import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const DIST_DIR = '/home/billow/enjoy-build/enjoy/dist-web';
const SHOTS_DIR = '/home/billow/homepage-abcde/shots';
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({
  executablePath: '/home/billow/.cache/ms-playwright/chromium-1161/chrome-linux/chrome',
  args: ['--no-sandbox'],
});

const pageErrors = [];
const results = {};

async function inspectPage(page) {
  return page.evaluate(() => {
    const bodyText = document.body.innerText || '';
    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;

    const heroCta = document.querySelector('[data-testid="hero-primary-cta"]');
    const dailyCta = document.querySelector('[data-testid="daily-sentence-cta"]');
    const fableCta = document.querySelector('[data-testid="daily-fable-cta"]');
    const sidebarPron = document.querySelector('[data-testid="sidebar-pronunciation-entry"]');
    const mobilePron = document.querySelector('[data-testid="mobile-pronunciation-entry"]');

    // Count all visible elements styled as solid amber CTA buttons (rgb(242, 169, 59))
    const clickables = Array.from(document.querySelectorAll('button, a'));
    const amberSolidButtons = [];
    for (const el of clickables) {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || style.display === 'none' || style.visibility === 'hidden') continue;
      if (style.backgroundColor === 'rgb(242, 169, 59)') {
        amberSolidButtons.push({
          tag: el.tagName,
          testId: el.getAttribute('data-testid'),
          text: (el.textContent || '').trim().slice(0, 40),
          top: Math.round(rect.top),
        });
      }
    }

    const trialNodes = clickables.filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && (el.textContent || '').includes('预约外教试听');
    });

    const phonicsCard = document.querySelector('[data-testid="continue-card-phonics"]');
    const dialogueCard = document.querySelector('[data-testid="continue-card-dialogues"]');
    const phonicsBeforeDialogue =
      phonicsCard && dialogueCard
        ? phonicsCard.compareDocumentPosition(dialogueCard) & Node.DOCUMENT_POSITION_FOLLOWING
        : false;

    const heroEl = document.querySelector('.sb-greet') || heroCta?.closest('.rounded-\\[14px\\]');
    const heroRect = heroEl ? heroEl.getBoundingClientRect() : null;

    return {
      scrollWidth,
      innerWidth,
      overflowX: scrollWidth > innerWidth,
      heroText: heroCta ? heroCta.textContent.trim() : null,
      heroHeight: heroRect ? Math.round(heroRect.height) : null,
      dailySentenceCtaText: dailyCta ? dailyCta.textContent.trim() : null,
      fableCtaBg: fableCta ? getComputedStyle(fableCta).backgroundColor : null,
      hasSidebarPron: Boolean(sidebarPron && sidebarPron.getBoundingClientRect().height > 0),
      hasMobilePron: Boolean(mobilePron && mobilePron.getBoundingClientRect().height > 0),
      trialVisibleCount: trialNodes.length,
      trialBgColors: trialNodes.map((n) => getComputedStyle(n).backgroundColor),
      amberSolidCount: amberSolidButtons.length,
      amberSolidButtons,
      hasJieZheShangCi: bodyText.includes('接着上次'),
      hasZeroPct: bodyText.includes('0%'),
      hasFakeDayOne: bodyText.includes('已坚持 1 天'),
      hasInProgressCardHeader: bodyText.includes('进行中的课程'),
      hasFirstStepTitle: bodyText.includes('从第一步开始'),
      hasThreeMin: bodyText.includes('约 3 分钟'),
      hasFirstPhonemeSymbol: bodyText.includes('/iː/'),
      phonicsBeforeDialogue: Boolean(phonicsBeforeDialogue),
    };
  });
}

try {
  // 1. Desktop Guest (0 progress)
  const ctxDesktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pageD = await ctxDesktop.newPage();
  pageD.on('pageerror', (e) => pageErrors.push('desktop-guest: ' + String(e)));

  await pageD.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });
  await pageD.waitForTimeout(1000);
  const guestBtn = pageD.getByRole('button', { name: '游客模式体验（仅本机保存）' });
  await guestBtn.click();
  await pageD.waitForTimeout(2000);

  results.desktopGuest = await inspectPage(pageD);
  await pageD.screenshot({ path: path.join(SHOTS_DIR, 'home-desktop-guest.png'), fullPage: false });
  await pageD.screenshot({ path: path.join(SHOTS_DIR, 'home-desktop-guest-full.png'), fullPage: true });

  // 2. Desktop Formal Student (0 progress)
  await pageD.evaluate(() => {
    localStorage.setItem(
      'sunnybridge_user',
      JSON.stringify({ id: 'stu_1001', name: '小明', isGuest: false, accessToken: 'test_token' })
    );
  });
  await pageD.goto(baseUrl + '#/', { waitUntil: 'networkidle', timeout: 60000 });
  await pageD.reload({ waitUntil: 'networkidle', timeout: 60000 });
  await pageD.waitForTimeout(2000);

  results.desktopStudentZero = await inspectPage(pageD);
  await pageD.screenshot({ path: path.join(SHOTS_DIR, 'home-desktop-student.png'), fullPage: false });

  // 3. Desktop Formal Student WITH real progress
  await pageD.evaluate(() => {
    localStorage.setItem('sunnybridge_phonemes_mastery_v1:stu_1001', JSON.stringify({ i_long: true }));
    localStorage.setItem(
      'sunnybridge_dialogue_progress_v1:stu_1001',
      JSON.stringify({ 'dlg-D004-M01-003': { stars: 0, bestScores: { 0: 85 } } })
    );
  });
  await pageD.reload({ waitUntil: 'networkidle', timeout: 60000 });
  await pageD.waitForTimeout(1500);
  results.desktopStudentActive = await inspectPage(pageD);
  await ctxDesktop.close();

  // 4. Mobile Guest (390x844, 0 progress)
  const ctxMobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageM = await ctxMobile.newPage();
  pageM.on('pageerror', (e) => pageErrors.push('mobile-guest: ' + String(e)));

  await pageM.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });
  await pageM.waitForTimeout(1000);
  await pageM.getByRole('button', { name: '游客模式体验（仅本机保存）' }).click();
  await pageM.waitForTimeout(2000);

  results.mobileGuest = await inspectPage(pageM);
  await pageM.screenshot({ path: path.join(SHOTS_DIR, 'home-mobile-guest.png'), fullPage: false });
  await pageM.screenshot({ path: path.join(SHOTS_DIR, 'home-mobile-guest-full.png'), fullPage: true });

  // 5. Mobile Formal Student (390x844)
  await pageM.evaluate(() => {
    localStorage.setItem(
      'sunnybridge_user',
      JSON.stringify({ id: 'stu_1001', name: '小明', isGuest: false, accessToken: 'test_token' })
    );
  });
  await pageM.reload({ waitUntil: 'networkidle', timeout: 60000 });
  await pageM.waitForTimeout(2000);

  results.mobileStudentZero = await inspectPage(pageM);
  await pageM.screenshot({ path: path.join(SHOTS_DIR, 'home-mobile-student.png'), fullPage: false });

  // Test mobile pronunciation entry navigation
  await pageM.click('[data-testid="mobile-pronunciation-entry"]');
  await pageM.waitForTimeout(1200);
  results.mobilePronRouteHash = await pageM.evaluate(() => location.hash);

  await ctxMobile.close();
} finally {
  await browser.close();
  server.close();
}

console.log(JSON.stringify({ pageErrors, results }, null, 2));
if (pageErrors.length > 0) process.exit(1);
