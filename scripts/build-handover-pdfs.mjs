// Export the handover documents to PDF (docs/pdf/). Uses Playwright Chromium; Markdown and Mermaid are
// rendered in the page from jsDelivr. Usage: node scripts/build-handover-pdfs.mjs
import { chromium } from "playwright";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DOCS = resolve("docs");
const OUT = join(DOCS, "pdf");
mkdirSync(OUT, { recursive: true });
const FILES = ["HANDOVER", "ADMIN_GUIDE", "USER_GUIDE_BUYER", "USER_GUIDE_SELLER", "ARCHITECTURE", "OPERATIONS", "REALTIME", "PAYMONGO", "COSTS_AND_LIMITS", "OWNERSHIP_TRANSFER", "CREDENTIALS_SHEET", "KNOWN_LIMITATIONS", "FEATURE_MATRIX", "MANUSCRIPT_CHANGES"];
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const CSS = `@page{size:A4;margin:16mm 14mm 18mm}body{font-family:"Segoe UI",Arial,sans-serif;font-size:10.5pt;line-height:1.45;color:#1d2b22}
h1{color:#1f4f36;font-size:20pt;border-bottom:2px solid #1f4f36;padding-bottom:4px}h2{color:#244e36;font-size:14pt;margin-top:18px}h3{color:#2f5a40}
table{border-collapse:collapse;width:100%;margin:8px 0;font-size:9pt}th,td{border:1px solid #c9d6c6;padding:4px 6px;vertical-align:top;text-align:left}th{background:#eef4ea}
code{background:#f2f5ef;padding:1px 3px;border-radius:3px;font-size:9pt}pre{background:#f2f5ef;padding:8px;white-space:pre-wrap;font-size:8.5pt}
img{max-width:100%;max-height:420px;border:1px solid #dde4d9;margin:6px 0;page-break-inside:avoid}a{color:#1f5a3c}tr,img,pre{page-break-inside:avoid}`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const name of FILES) {
  const md = readFileSync(join(DOCS, `${name}.md`), "utf8");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title><style>${CSS}</style>
<script src="https://cdn.jsdelivr.net/npm/marked@12/marked.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script></head>
<body><article id="c"></article><script type="text/plain" id="src">${esc(md)}</script><script>
const r=new marked.Renderer();const code=r.code.bind(r);r.code=(c,l)=>(l||"").trim()==="mermaid"?'<div class="mermaid">'+c+'</div>':code(c,l);
marked.setOptions({renderer:r,gfm:true});document.getElementById("c").innerHTML=marked.parse(document.getElementById("src").textContent);
mermaid.initialize({startOnLoad:false,theme:"neutral"});mermaid.run({nodes:document.querySelectorAll(".mermaid")}).finally(()=>{document.body.dataset.ready="1"});
</script></body></html>`;
  const tmp = join(DOCS, `_pdf_${name}.html`);
  writeFileSync(tmp, html);
  await page.goto(pathToFileURL(tmp).href);
  await page.waitForSelector("body[data-ready='1']", { timeout: 60_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.pdf({ path: join(OUT, `${name}.pdf`), format: "A4", printBackground: true, displayHeaderFooter: true,
    headerTemplate: "<span></span>", footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#667">AgriCoop · ${name.replace(/_/g, " ")} · <span class="pageNumber"></span>/<span class="totalPages"></span></div>` });
  unlinkSync(tmp);
  console.log(`docs/pdf/${name}.pdf`);
}
await browser.close();
