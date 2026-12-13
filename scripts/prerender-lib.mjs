// Pure helper for scripts/prerender.mjs (kept separate so it can be unit-tested without a build).
export function prerenderPage(template, markup, title) {
  // React 19 emits resource hints (<link rel="preload">) ahead of the markup; they belong in <head>.
  const hints = [];
  const body = markup.replace(/^(?:<link [^>]*\/>)+/, m => { hints.push(m); return ""; });
  let html = template.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  if (hints.length) html = html.replace("</head>", `    ${hints.join("")}\n  </head>`);
  if (title) html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  return html;
}
