// Makes /privacy-policy and /terms from the texts in play-store-assets: node pages/make.cjs
const fs = require('fs'), path = require('path');
const { marked } = require('marked');
const pub = path.join(__dirname, '../public');
for (const [src, out, title] of [['privacy-policy-content.md', 'privacy-policy.html', 'Privacy Policy'], ['terms-of-use-content.md', 'terms.html', 'Terms of Use']]) {
  const md = fs.readFileSync(path.join(__dirname, '../../play-store-assets', src), 'utf8').replace(/^# .*\n/, '');
  fs.writeFileSync(path.join(pub, out), page(title, `<h2>Found &amp; Lost ${title}</h2>\n${marked.parse(md)}`));
}
function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#028536">
  <title>${title} – Found &amp; Lost</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/site.css">
</head>
<body>
  <header id="bar">
    <a class="ib" href="/" aria-label="Back to Found &amp; Lost"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg></a>
    <h1>${title}</h1>
  </header>
  <main class="doc">
${body}
  <p class="legal"><a href="/privacy-policy">Privacy Policy</a> · <a href="/terms">Terms of Use</a> · <a href="/delete-account">Delete account</a></p>
  <p class="legal">Support: <a href="mailto:Baaghchal0@gmail.com">Baaghchal0@gmail.com</a></p>
  </main>
</body>
</html>
`;
}
