// Icon and TV banner, drawn from the lynx head in the LynxsTv stream overlay.
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const font = fs.readFileSync('art/RussoOne-Regular.ttf').toString('base64');
const lynx = `<defs><linearGradient id="fur" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFC94A"/><stop offset="1" stop-color="#FF7A1E"/></linearGradient></defs>
<path d="M14 4l2 8M50 4l-2 8" stroke="#ffc94a" stroke-width="3" stroke-linecap="round"/><path fill="url(#fur)" d="M12 10l12 12h16l12-12 2 20-4 14-10 12-8 3-8-3L14 44 10 30z"/>
<path fill="#1a1426" d="M15 15l7 8-6 3zM49 15l-7 8 6 3z" opacity=".55"/><path fill="#fff" d="M24 46l8 4 8-4-3 8-5 3-5-3z" opacity=".9"/><path fill="#1a1426" d="M20 33l9 2-2 4-6-2zM44 33l-9 2 2 4 6-2z"/>
<path fill="#25F4EE" d="M23 35l4 .8-.8 1.8-3-1zM41 35l-4 .8.8 1.8 3-1z"/><path fill="#1a1426" d="M29 43h6l-3 3z"/><path d="M10 40l-6 6M10 44l-5 8M54 40l6 6M54 44l5 8" stroke="#FFC94A" stroke-width="2.4" stroke-linecap="round"/>`;
const bar = (x, y, w, h) => ['#9146ff', '#53fc18', '#ff0033', '#25f4ee'].map((c, i) => `<rect x="${x + i * w / 4}" y="${y}" width="${w / 4 + .5}" height="${h}" fill="${c}"/>`).join('');
const banner = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="640" height="360"><rect width="320" height="180" fill="#120d20"/>
<svg x="18" y="36" width="104" height="104" viewBox="0 0 64 64">${lynx}</svg><text x="134" y="84" font-family="R" font-size="41" fill="#fff">Stream</text><text x="134" y="126" font-family="R" font-size="41" fill="#fff">Chat</text>${bar(0, 168, 320, 12)}</svg>`;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="192" height="192"><clipPath id="c"><rect width="96" height="96" rx="20"/></clipPath><g clip-path="url(#c)"><rect width="96" height="96" fill="#120d20"/>
<svg x="14" y="10" width="68" height="68" viewBox="0 0 64 64">${lynx}</svg>${bar(0, 86, 96, 10)}</g></svg>`;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function shot(svg, w, h, outs) {
  for (const [file, ow] of outs) {
    const p = await b.newPage({ viewport: { width: ow, height: Math.round(ow * h / w) } });
    await p.setContent(`<style>@font-face{font-family:R;src:url(data:font/ttf;base64,${font})}*{margin:0}svg{display:block}body>svg{width:100vw;height:100vh}</style>${svg}`);
    await p.evaluate(() => document.fonts.ready);
    fs.mkdirSync(file.replace(/\/[^/]+$/, ''), { recursive: true });
    await p.screenshot({ path: file, omitBackground: true }); await p.close();
  }
}
await shot(banner, 640, 360, [['res/drawable-xhdpi/banner.png', 320], ['res/drawable-xxhdpi/banner.png', 480], ['res/drawable-xxxhdpi/banner.png', 640]]);
await shot(icon, 192, 192, [['res/mipmap-mdpi/ic_launcher.png', 48], ['res/mipmap-hdpi/ic_launcher.png', 72], ['res/mipmap-xhdpi/ic_launcher.png', 96], ['res/mipmap-xxhdpi/ic_launcher.png', 144], ['res/mipmap-xxxhdpi/ic_launcher.png', 192]]);
await b.close();
