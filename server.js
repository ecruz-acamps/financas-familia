// Finanças da família - servidor próprio (on-premises). Só usa o Node.js, sem dependências.
"use strict";
const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const PORT=+process.env.PORT||8080;
const SENHA=process.env.SENHA_FAMILIA||"";
const DATA_DIR=process.env.DATA_DIR||path.join(__dirname,"dados");
const PUB=path.join(__dirname,"public");
if(SENHA.length<6){console.error("Defina SENHA_FAMILIA com pelo menos 6 caracteres.");process.exit(1)}
fs.mkdirSync(DATA_DIR,{recursive:true});
const ARQ=path.join(DATA_DIR,"dados.json"),SEGREDO_ARQ=path.join(DATA_DIR,".segredo");
if(!fs.existsSync(SEGREDO_ARQ))fs.writeFileSync(SEGREDO_ARQ,crypto.randomBytes(32).toString("hex"),{mode:0o600});
const SEGREDO=fs.readFileSync(SEGREDO_ARQ,"utf8").trim();
const COLECOES=["cartoes","lanc","pagos","contas","orc","metas"];
let db={versao:0,dados:{}};
try{db=JSON.parse(fs.readFileSync(ARQ,"utf8"))}catch(e){}
for(const c of COLECOES)if(!db.dados[c]||typeof db.dados[c]!=="object")db.dados[c]={};
let gravando=Promise.resolve();
function salvar(){db.versao++;const txt=JSON.stringify(db);
  gravando=gravando.then(()=>new Promise(ok=>{const tmp=ARQ+".tmp";fs.writeFile(tmp,txt,e=>{if(e){console.error(e);return ok()}fs.rename(tmp,ARQ,e2=>{if(e2)console.error(e2);ok()})})}));
  // backup diário
  const dia=new Date().toISOString().slice(0,10),bk=path.join(DATA_DIR,"backup-"+dia+".json");
  if(!fs.existsSync(bk))fs.writeFile(bk,txt,()=>{});}
const COLS=new Set(COLECOES),ID=/^[A-Za-z0-9_\-.:@+~]{1,200}$/;
const MAX_IDADE=1000*60*60*24*180;
function token(){const t=Date.now().toString(36);return t+"."+crypto.createHmac("sha256",SEGREDO).update(t).digest("hex")}
function valido(tk){if(!tk)return false;const[t,h]=tk.split(".");if(!t||!h)return false;
  const ok=crypto.createHmac("sha256",SEGREDO).update(t).digest("hex");
  if(h.length!==ok.length||!crypto.timingSafeEqual(Buffer.from(h),Buffer.from(ok)))return false;
  return Date.now()-parseInt(t,36)<MAX_IDADE}
function cookie(req){const m=/(?:^|;\s*)fin=([^;]+)/.exec(req.headers.cookie||"");return m&&m[1]}
const tentativas=new Map();
function json(res,code,obj){res.writeHead(code,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(obj===undefined?"":JSON.stringify(obj))}
function corpo(req){return new Promise((ok,no)=>{let n=0,b=[];req.on("data",c=>{n+=c.length;if(n>1e6){no(new Error("grande"));req.destroy()}else b.push(c)});req.on("end",()=>{try{ok(b.length?JSON.parse(Buffer.concat(b)):null)}catch(e){no(e)}})})}
const TIPOS={".html":"text/html; charset=utf-8",".js":"text/javascript",".mjs":"text/javascript",".webmanifest":"application/manifest+json",".png":"image/png",".json":"application/json"};
http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,"http://x");const p=decodeURIComponent(u.pathname);
  if(p.startsWith("/api/")){
    const seguro=req.headers["x-forwarded-proto"]==="https"||req.socket.encrypted;
    if(p==="/api/login"&&req.method==="POST"){
      const ip=req.headers["x-forwarded-for"]||req.socket.remoteAddress;const t=tentativas.get(ip)||{n:0,ate:0};
      if(t.ate>Date.now())return json(res,429,{erro:"aguarde"});
      const b=await corpo(req);const s=Buffer.from(String(b&&b.senha||"")),e=Buffer.from(SENHA);
      if(s.length===e.length&&crypto.timingSafeEqual(s,e)){tentativas.delete(ip);
        res.setHeader("Set-Cookie","fin="+token()+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+MAX_IDADE/1000+(seguro?"; Secure":""));return json(res,204)}
      t.n++;if(t.n>=5){t.ate=Date.now()+60000;t.n=0}tentativas.set(ip,t);return json(res,401,{erro:"senha"})}
    if(p==="/api/logout"){res.setHeader("Set-Cookie","fin=; Path=/; Max-Age=0");return json(res,204)}
    if(!valido(cookie(req)))return json(res,401,{erro:"login"});
    if(p==="/api/dados"&&req.method==="GET"){const desde=+u.searchParams.get("desde");
      return json(res,200,desde===db.versao?{mudou:false,versao:db.versao}:{mudou:true,versao:db.versao,dados:db.dados})}
    const m=/^\/api\/itens\/([a-z]+)\/(.+)$/.exec(p);
    if(m&&COLS.has(m[1])&&ID.test(m[2])){
      if(req.method==="PUT"){const b=await corpo(req);if(!b||typeof b!=="object"||Array.isArray(b))return json(res,400,{erro:"corpo"});db.dados[m[1]][m[2]]=b;salvar();return json(res,204)}
      if(req.method==="DELETE"){delete db.dados[m[1]][m[2]];salvar();return json(res,204)}}
    return json(res,404,{erro:"rota"})}
  let f=path.normalize(path.join(PUB,p==="/"?"index.html":p));
  if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(PUB,"index.html");
  res.writeHead(200,{"Content-Type":TIPOS[path.extname(f)]||"application/octet-stream","Cache-Control":path.basename(f)==="sw.js"||f.endsWith(".html")?"no-cache":"max-age=86400","X-Content-Type-Options":"nosniff"});
  fs.createReadStream(f).pipe(res);
}catch(e){json(res,400,{erro:"requisicao"})}}).listen(PORT,()=>console.log("Finanças da família rodando na porta "+PORT));
