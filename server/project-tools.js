import * as cheerio from "./html.js";
import path from "node:path";
import { spawn } from "node:child_process";
import { safeFiles } from "./github.js";
export function dataApp(name, input) {
  const rows = JSON.parse(input);
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 5000 ||
    rows.some((r) => !r || typeof r !== "object" || Array.isArray(r))
  )
    throw new Error("Supply 1–5,000 JSON records.");
  const columns = [...new Set(rows.flatMap(Object.keys))];
  if (columns.length > 24) throw new Error("Use 24 fields or fewer.");
  const title = name.replace(/[<>&"]/g, "");
  const key = "atelier-" + crypto.randomUUID();
  const html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="style.css"></head><body><header><span>RECORDS / WORKSPACE</span><h1>${title}</h1><p>Find, edit, and organize your records.</p></header><main><section class="metrics"><div><b id="total"></b><span>Total records</span></div><div><b id="fields"></b><span>Fields per record</span></div><div><b id="matches"></b><span>Matching records</span></div></section><section class="toolbar"><input id="search" aria-label="Search records" placeholder="Search across every field…"><button id="add">+ Add record</button><button id="export">Export JSON</button></section><p id="status" role="status"></p><div class="table-wrap"><table><thead id="head"></thead><tbody id="rows"></tbody></table></div><dialog id="editor"><form id="form"><h2>Edit record</h2><div id="inputs"></div><div class="actions"><button type="button" id="cancel">Cancel</button><button>Save record</button></div></form></dialog><p class="note">Changes are saved in this browser when storage is available. Export a backup before clearing browser data. No server or account is connected.</p></main><script src="app.js"></script></body></html>`;
  const js = `const initial=${JSON.stringify(rows).replace(/</g, "\\u003c")};\nconst columns=${JSON.stringify(columns).replace(/</g, "\\u003c")};\nconst key=${JSON.stringify(key)};\nlet records=initial;try{const saved=localStorage.getItem(key);if(saved)records=JSON.parse(saved);}catch{}\nconst $=id=>document.getElementById(id);let editing=-1;\nfunction cell(tag,text){const el=document.createElement(tag);el.textContent=text;return el;}\nfunction persist(){try{localStorage.setItem(key,JSON.stringify(records));$('status').textContent='Changes saved in this browser.';}catch{$('status').textContent='Browser storage unavailable. Export JSON to keep your changes.';}}\nfunction render(){const query=$('search').value.toLowerCase();const filtered=records.map((r,i)=>({r,i})).filter(({r})=>JSON.stringify(r).toLowerCase().includes(query));$('total').textContent=records.length;$('fields').textContent=columns.length;$('matches').textContent=filtered.length;$('head').replaceChildren();const heading=document.createElement('tr');for(const c of columns)heading.append(cell('th',c));heading.append(cell('th','Actions'));$('head').append(heading);$('rows').replaceChildren();for(const {r,i}of filtered){const tr=document.createElement('tr');for(const c of columns)tr.append(cell('td',typeof r[c]==='object'?JSON.stringify(r[c]):String(r[c]??'')));const td=document.createElement('td'),button=cell('button','Edit');button.addEventListener('click',()=>edit(i));td.append(button);tr.append(td);$('rows').append(tr);}}\nfunction edit(i){editing=i;$('inputs').replaceChildren();for(const c of columns){const label=cell('label',c),input=document.createElement('input');input.name=c;input.value=i>=0?String(records[i][c]??''):'';label.append(input);$('inputs').append(label);}$('editor').showModal();}\n$('search').addEventListener('input',render);$('add').addEventListener('click',()=>edit(-1));$('cancel').addEventListener('click',()=>$('editor').close());$('form').addEventListener('submit',e=>{e.preventDefault();const record=Object.fromEntries(columns.map(c=>[c,$('form').elements.namedItem(c).value]));if(editing<0)records.push(record);else records[editing]=record;persist();render();$('editor').close();});$('export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(records,null,2)],{type:'application/json'}),a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='records.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});render();`;
  const css = `*{box-sizing:border-box}body{font-family:system-ui,sans-serif;color:#38283e;background:#f4f0e9;margin:0}header,main{max-width:1200px;margin:auto;padding:36px}header{padding-bottom:10px}header>span{font-size:10px;letter-spacing:2px;color:#ad765d}h1{font:48px Georgia,serif;letter-spacing:-2px;margin-bottom:12px}header p,.note{color:#95809e;font-size:12px;line-height:1.8}.metrics{display:grid;grid-template-columns:repeat(3,1fr);background:#fffdf8;border:1px solid #e4d9e7;border-radius:12px;margin-bottom:26px}.metrics>div{padding:24px}.metrics b{display:block;font:32px Georgia,serif}.metrics span{font-size:10px;color:#a08aa8}.toolbar{display:flex;gap:10px}input{padding:12px;border:1px solid #ddd0e3;border-radius:7px;font:inherit;background:#fffdf8;color:inherit;min-width:0}.toolbar>input{flex:1}button{background:#51345e;color:#fff7ed;border:0;border-radius:7px;padding:11px 16px;cursor:pointer;font:inherit;font-size:11px}.table-wrap{overflow:auto;background:#fffdf8;border:1px solid #e4d9e7;border-radius:10px;margin-top:20px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:15px;text-align:left;border-bottom:1px solid #eee5ef;white-space:nowrap}th{font-size:10px;letter-spacing:1px;color:#9b80a5}td button{background:#eee5f1;color:#886195;padding:7px 12px}dialog{border:1px solid #d7c6df;border-radius:13px;background:#fcf8f0;padding:28px;max-width:500px;max-height:85vh;overflow:auto;color:inherit}dialog::backdrop{background:#23192d80}label{display:block;font-size:11px;margin:15px 0;color:#92729f}label input{display:block;width:100%;margin-top:8px}.actions{display:flex;gap:10px;justify-content:end;margin-top:20px}#status{font-size:10px;color:#819169}@media(max-width:650px){header,main{padding:20px}h1{font-size:36px}.toolbar{flex-wrap:wrap}.toolbar input{flex-basis:100%}.metrics>div{padding:15px}.metrics span{font-size:8px}}`;
  return {
    "index.html": html,
    "style.css": css,
    "app.js": js,
    "records.json": JSON.stringify(rows, null, 2),
    "README.md": `# ${name}\n\nA searchable, editable data app with JSON export.\n\nRun: python3 -m http.server 8080\n\nOpen http://localhost:8080. Changes persist in this browser's localStorage when available. Export backups. Values edited in the form are stored as text. This app has no server database, account system, or multi-user synchronization. Initial records are included in app.js and records.json; review them before publishing.\n`,
  };
}
async function syntax(source) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--check", "--input-type=module"], {
      stdio: ["pipe", "ignore", "pipe"],
    });
    let err = "";
    const timer = setTimeout(() => child.kill(), 5000);
    child.stderr.on("data", (d) => (err += d));
    child.on("error", () => {
      clearTimeout(timer);
      resolve("Syntax checker unavailable.");
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code ? err.slice(0, 600) : null);
    });
    child.stdin.end(source);
  });
}
export async function projectHealth(files) {
  const findings = [];
  try {
    safeFiles(files);
  } catch (e) {
    findings.push({ severity: "error", file: "export", message: e.message });
  }
  if (!files["index.html"])
    findings.push({
      severity: "error",
      file: "index.html",
      message: "A static project needs an index.html entry point.",
    });
  for (const [file, text] of Object.entries(files)) {
    if (/\.m?js$/.test(file)) {
      const e = await syntax(text);
      if (e) findings.push({ severity: "error", file, message: e });
    }
    if (!/\.html?$/.test(file)) continue;
    const $ = cheerio.load(text);
    if (!$("title").text())
      findings.push({
        severity: "warning",
        file,
        message: "Add a descriptive page title.",
      });
    if (!$('meta[name="viewport"]').length)
      findings.push({
        severity: "warning",
        file,
        message: "Add a viewport meta tag for mobile layouts.",
      });
    $("img").each((_, e) => {
      if ($(e).attr("alt") === undefined)
        findings.push({
          severity: "warning",
          file,
          message: "An image has no alt attribute.",
        });
    });
    $("button").each((_, e) => {
      if (!$(e).text().trim() && !$(e).attr("aria-label"))
        findings.push({
          severity: "warning",
          file,
          message: "A button has no text or accessible label.",
        });
    });
    $("[src],link[href],a[href]").each((_, e) => {
      const value = $(e).attr("src") || $(e).attr("href");
      if (!value || /^(https?:|data:|#|mailto:|tel:)/i.test(value)) return;
      const target = path.posix.normalize(
        path.posix.join(path.posix.dirname(file), value.split(/[?#]/)[0]),
      );
      if (!Object.hasOwn(files, target))
        findings.push({
          severity: "warning",
          file,
          message: `Relative reference has no matching project file: ${value}`,
        });
    });
  }
  return {
    checkedFiles: Object.keys(files).length,
    findings,
    summary: findings.length
      ? `${findings.filter((f) => f.severity === "error").length} errors and ${findings.filter((f) => f.severity === "warning").length} warnings.`
      : "No issues detected by these checks. This is not a full security or accessibility audit.",
  };
}
