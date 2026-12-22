/* Leitura da fatura do cartão (PDF, CSV, OFX) e comparação com o que já está lançado.
   Só funções puras: não mexe na tela nem salva nada. Roda no navegador (window.Fatura) e no Node (testes). */
(function(raiz){
"use strict";
const pad=n=>String(n).padStart(2,"0");
const addM=(k,n)=>{let[y,m]=k.split("-").map(Number);m=m-1+n;y+=Math.floor(m/12);m=((m%12)+12)%12;return y+"-"+pad(m+1)};
const diffM=(a,b)=>{const[ay,am]=a.split("-").map(Number),[by,bm]=b.split("-").map(Number);return(by-ay)*12+(bm-am)};
const ultDia=M=>{const[y,m]=M.split("-").map(Number);return new Date(y,m,0).getDate()};
const dias=(a,b)=>Math.round((Date.parse(b+"T12:00:00Z")-Date.parse(a+"T12:00:00Z"))/864e5);
const semAcento=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const norm=s=>semAcento(s).toLowerCase().replace(/\s+/g," ").trim();
const reais=c=>(c/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dataBr=d=>d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4);
const MESES={jan:1,fev:2,feb:2,mar:3,abr:4,apr:4,mai:5,may:5,jun:6,jul:7,ago:8,aug:8,set:9,sep:9,out:10,oct:10,nov:11,dez:12,dec:12};

/* ---------- valores e datas ---------- */
/* Aceita 1.234,56 · 1,234.56 · R$ 10,00 · -10,00 · 10,00- · 10,00 C. Devolve centavos ou NaN. */
function valor(txt){let s=String(txt??"").replace(/[−–]/g,"-").replace(/R\$|US\$|BRL|USD|\s/gi,"");let neg=false;
  if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1)}s=s.replace(/^\(([-+])\)/,"$1");
  if(/C$/i.test(s))neg=true;s=s.replace(/[CD]$/i,"");
  if(s.includes("-"))neg=true;s=s.replace(/[-+]/g,"");
  if(!/^\d[\d.,]*$/.test(s))return NaN;
  const p=Math.max(s.lastIndexOf(","),s.lastIndexOf("."));let int=s,dec="";
  if(p>=0&&s.length-p-1!==3){int=s.slice(0,p);dec=s.slice(p+1)}
  if(dec.length>2)return NaN;
  const c=parseInt(int.replace(/[.,]/g,"")||"0",10)*100+parseInt((dec+"00").slice(0,2),10);return neg?-c:c}
function dataOk(y,m,d){return y>=2000&&y<2100&&m>=1&&m<=12&&d>=1&&d<=ultDia(y+"-"+pad(m))?y+"-"+pad(m)+"-"+pad(d):null}
const D_DM="\\d{1,2}\\/\\d{1,2}(?:\\/(?:\\d{4}|\\d{2}))?(?![\\d/])",
  D_TXT="\\d{1,2}(?:\\s+de)?[\\s/-]+(?:jan|fev|feb|mar|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dec)[a-zç]*\\.?(?:(?:\\s+de)?[\\s,/-]+20\\d{2})?(?![a-z])",
  D_EN="(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+\\d{1,2},\\s*20\\d{2}",
  D_ISO="20\\d{2}-\\d{2}-\\d{2}",
  DATA="(?:"+D_ISO+"|"+D_DM+"|"+D_TXT+"|"+D_EN+")";
/* Lê a data como está escrita: {y (0 se não tem ano), m, d} */
function partesData(txt){const s=norm(txt);let m;
  if(m=/^(20\d{2})-(\d{2})-(\d{2})/.exec(s))return{y:+m[1],m:+m[2],d:+m[3]};
  if(m=/^(20\d{2})(\d{2})(\d{2})/.exec(s))return{y:+m[1],m:+m[2],d:+m[3]};
  if(m=/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{4}|\d{2}))?(?!\d)/.exec(s))return{y:m[3]?(+m[3]<100?2000+ +m[3]:+m[3]):0,m:+m[2],d:+m[1]};
  if((m=/^(\d{1,2})(?:\s+de)?[\s\/-]+([a-z]{3})[a-z]*\.?(?:(?:\s+de)?[\s,\/-]+(20\d{2}))?/.exec(s))&&MESES[m[2]])return{y:m[3]?+m[3]:0,m:MESES[m[2]],d:+m[1]};
  if((m=/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(20\d{2})/.exec(s))&&MESES[m[1]])return{y:+m[3],m:MESES[m[1]],d:+m[2]};
  return null}
/* Completa o ano que a fatura não escreve: o mais perto do mês em que a compra deve ter sido feita */
function fechaData(p,mesFat,parc){if(!p)return null;if(p.y)return dataOk(p.y,p.m,p.d);
  const alvo=addM(mesFat,-Math.max(1,parc||1));let melhor=null,dist=99;
  for(let i=-7;i<=7;i++){const M=addM(alvo,i);if(+M.slice(5)!==p.m)continue;if(Math.abs(i)<dist){dist=Math.abs(i);melhor=M}}
  /* longe demais do esperado: o banco escreveu a data da cobrança, não a da compra */
  if(melhor&&parc>1&&dist>2)for(let i=0;i<12;i++)if(+addM(mesFat,-i).slice(5)===p.m){melhor=addM(mesFat,-i);break}
  if(!melhor)return null;return dataOk(+melhor.slice(0,4),p.m,p.d)}

/* ---------- parcela, pagamento, nome ---------- */
/* "LOJA - Parcela 2/10", "LOJA (Parcela 02 de 10)", "LOJA 02/10" → {desc,p,n} */
function parcela(desc){let s=String(desc),m;
  const ok=(p,n)=>p>=1&&n>=2&&n<=99&&p<=n;
  if((m=/[\s\-–·(]*\bparc(?:ela)?s?\.?\s*:?\s*(\d{1,2})\s*(?:\/|de|of)\s*(\d{1,2})\)?/i.exec(s))&&ok(+m[1],+m[2]))return{desc:(s.slice(0,m.index)+" "+s.slice(m.index+m[0].length)).trim(),p:+m[1],n:+m[2]};
  if((m=/[\s(]+(\d{1,2})\s?\/\s?(\d{1,2})\)?(?=\s|$)(?!.*\s\d{1,2}\/\d{1,2}(\s|$))/.exec(s))&&ok(+m[1],+m[2]))return{desc:(s.slice(0,m.index)+" "+s.slice(m.index+m[0].length)).trim(),p:+m[1],n:+m[2]};
  if((m=/(\D)(\d{2})\/(\d{2})$/.exec(s))&&ok(+m[2],+m[3]))return{desc:s.slice(0,m.index+1).trim(),p:+m[2],n:+m[3]};
  return{desc:s.trim(),p:1,n:1}}
const RE_PAG=/\b(pagamentos?|pagto|pgto|payment)\b/,RE_SALDO=/^saldo\b|^(total |valor )?(da )?fatura anterior\b/;
const ehPagamento=(desc,v)=>{const d=norm(desc);return RE_SALDO.test(d)||(v<0&&RE_PAG.test(d))};
function limpaDesc(s){return String(s).replace(/[\t\s]+/g," ").replace(/^(?:[•*.xX]{2,}\s*\d{4}\s+)/,"").replace(/^(?:\d{4}\s+)?[•*]{2,}\s*\d{4}\s+/,"").replace(/(?:R\$|US\$|BRL)\s*$/,"").replace(/^[\s\-–·|:]+|[\s\-–·|:(]+$/g,"").trim()}
/* Deixa todo gasto positivo e todo crédito negativo, qualquer que seja o costume do banco */
function acertaSinal(its,gastoNegativo){const pg=its.filter(x=>RE_PAG.test(norm(x.desc))&&x.valor);
  const rest=its.filter(x=>!pg.includes(x)&&x.valor);const neg=rest.filter(x=>x.valor<0).length;let inv;
  if(rest.length>=3&&neg*2!==rest.length)inv=neg*2>rest.length;
  else if(pg.length&&pg.some(x=>x.valor<0)!==pg.some(x=>x.valor>0))inv=pg[0].valor>0&&(gastoNegativo||neg>0);
  else inv=!!gastoNegativo;
  if(inv)for(const x of its)x.valor=-x.valor;return its}

function mesDoArquivo(nome){const m=/(20\d{2})[-_.]?(0[1-9]|1[0-2])(?!\d{3})/.exec(nome||"");return m?m[1]+"-"+m[2]:""}
/* Sem vencimento no arquivo: a fatura é a do primeiro vencimento depois da última compra */
function mesProvavel(datas,vencDia){const d=datas.filter(Boolean).sort().pop();if(!d)return"";const M=d.slice(0,7);
  if(!vencDia)return addM(M,1);for(let i=0;i<3;i++){const k=addM(M,i),v=k+"-"+pad(Math.min(+vencDia,ultDia(k)));if(dias(d,v)>=4)return k}return addM(M,1)}

/* ---------- monta o resultado ---------- */
/* brutos: [{pd:{y,m,d}, desc, valor, p, n, cat}] */
function monta(brutos,o){const comAno=brutos.filter(x=>x.pd&&x.pd.y&&x.n<2).map(x=>dataOk(x.pd.y,x.pd.m,x.pd.d));
  const mes=o.venc?o.venc.slice(0,7):mesDoArquivo(o.nome)||mesProvavel(comAno,o.vencDia)||o.mesPadrao;
  const itens=[],ignorados=[];
  for(const b of acertaSinal(brutos,o.gastoNegativo)){let data=fechaData(b.pd,mes,b.p);if(!data||!b.valor)continue;
    /* alguns bancos repetem a parcela com a data do mês da cobrança: volta para o mês da compra */
    if(b.p>1){const max=addM(mes,-(b.p-1)),k=data.slice(0,7);if(diffM(max,k)>0)data=max+"-"+pad(Math.min(+data.slice(8),ultDia(max)))}
    const it={data,desc:b.desc||"Sem descrição",valor:b.valor,p:b.p||1,n:b.n||1};if(b.cat)it.cat=b.cat;
    (ehPagamento(it.desc,it.valor)?ignorados:itens).push(it)}
  const soma=itens.reduce((s,x)=>s+x.valor,0),tot=o.totais||[];
  /* o total a pagar pode incluir o que ficou sem pagar da fatura anterior: isso não é gasto novo */
  const velho=ignorados.filter(x=>RE_SALDO.test(norm(x.desc))).reduce((s,x)=>s+x.valor,0),liq=ignorados.reduce((s,x)=>s+x.valor,0);
  const anterior=[velho,liq].find(a=>a>0&&tot.includes(soma+a))||0;
  return{itens,ignorados,mes,venc:o.venc||"",soma,anterior,total:tot.length?(anterior?soma+anterior:tot.includes(soma)?soma:tot[0]):null,origem:o.origem}}

/* ---------- PDF ---------- */
/* paginas: [[{s,x,y,w,h}]] com y crescendo para baixo. Junta em linhas; espaço largo vira \t (separa colunas). */
function linhas(paginas){const out=[];paginas.forEach((its,pg)=>{const ls=[];
  for(const t of its.filter(t=>t.s.trim()).sort((a,b)=>a.y-b.y)){let l=null;for(let i=ls.length-1;i>=0&&i>=ls.length-6;i--)if(Math.abs(ls[i].y-t.y)<=Math.max(2,Math.min(ls[i].h,t.h)*.35)){l=ls[i];break}
    if(!l){l={pg,y:t.y,h:t.h||8,ts:[]};ls.push(l)}l.ts.push(t)}
  for(const l of ls){l.ts.sort((a,b)=>a.x-b.x);let s="",pos=[],fim=null;
    for(const t of l.ts){if(fim!==null){const g=t.x-fim,h=t.h||8;const sep=g>h*1.2?"\t":g>h*.12?" ":"";for(const c of sep){s+=c;pos.push(fim)}}
      const cw=(t.w||0)/Math.max(1,t.s.length);for(let i=0;i<t.s.length;i++){const c=t.s[i];s+=/\s/.test(c)?" ":c;pos.push(t.x+i*cw)}fim=t.x+(t.w||0)}
    out.push({pg,y:l.y,h:l.h,s:s.replace(/\u2212/g,"-"),pos})}});return out}
const NUM="(?:\\d{1,3}(?:[.,]\\d{3})+|\\d+)[.,]\\d{2}(?![\\d%]|[.,]\\d|\\s?%)";
const DIN="(?:(?:\\([-–+]\\)|[-–+])\\s?)?(?:(?:R\\$|US\\$|BRL|USD)\\s?)?(?:[-–+]\\s?)?"+NUM+"(?:\\s?(?:-|[DC])(?=\\s|$))?";
const RE_INI=new RegExp("(^|\\t)\\s*("+DATA+")[\\s·|-]+(?:"+DATA+"[\\t ]+(?=\\S))?(?=\\S)","gi"),RE_DIN=new RegExp("(?<![\\d.,])"+DIN,"gi");
const pareceParcela=t=>{const m=/^(\d{1,2})\/(\d{1,2})$/.exec(t);return!!m&&+m[1]>=1&&+m[1]<=+m[2]&&+m[2]>=2};
/* Compras de uma linha. "05/10" depois de uma data e antes do valor é a parcela, não outra compra. */
function comprasDaLinha(l){const ini=[];for(const m of l.s.matchAll(RE_INI)){const a=ini[ini.length-1],de=m.index+m[0].length;
    if(a&&pareceParcela(m[2])&&!l.s.slice(a.de,m.index).match(RE_DIN))continue;ini.push({data:m[2],em:m.index+m[0].search(/\S/),de})}
  return ini.map((a,k)=>{const fim=k+1<ini.length?ini[k+1].em:l.s.length,trecho=l.s.slice(a.de,fim);
    const din=[...trecho.matchAll(RE_DIN)].map(m=>{const u=m[0].search(/\d[^\d]*$/);return{t:m[0],i:m.index,f:m.index+m[0].length,x:l.pos[a.de+m.index+u]}});
    return{pg:l.pg,y:l.y,x:l.pos[a.em]||0,data:a.data,trecho,pos:l.pos.slice(a.de,fim),din}}).filter(a=>a.din.length&&a.din[0].i>0)}
/* linhas do resumo que parecem compra mas não são */
const RE_RESUMO=/^(total|sub ?total|vencimento|venc\b|limite|pagamento minimo|valor (total|minimo|da fatura|do documento)|fatura (de|atual)|melhor dia|fechamento|emissao|data (de|do)|ate |a \d|periodo|juros (de|do|rotativo) .*\ba\.?[ma]\b|cet\b|encargos? (maximo|proxim))/;
const RE_FUT=/proximas? faturas?|lancamentos? futuros?|compras parceladas\s*-\s*prox|parcelas? a vencer|parcelas futuras/;
const RE_VOLTA=/^(lancamentos?(?!.*futur)|transacoes|compras(?! parceladas - prox)|despesas|movimentac|historico|detalhamento|pagamentos?( e creditos?)?$|transactions)/;
function lerPaginas(paginas,o={}){const ls=linhas(paginas),txt=ls.map(l=>l.s).join("\n"),nt=norm2(txt);
  if(txt.replace(/\s/g,"").length<40)throw Object.assign(new Error("sem texto"),{code:"imagem"});
  /* vencimento e total declarados */
  let venc=o.venc||"";const reD=new RegExp(DATA,"gi");
  for(const m of nt.matchAll(/\b(vencimento|vence em|vence|due date|payment due|pagar ate|pague ate)\b/g)){if(venc)break;const trecho=nt.slice(m.index+m[0].length,m.index+m[0].length+220);
    for(const d of trecho.matchAll(reD)){const p=partesData(d[0]);if(p&&p.y){venc=dataOk(p.y,p.m,p.d)||"";if(venc)break}}}
  const totais=[],reT=/\b(?:total (?:a pagar|(?:d?esta |da (?:sua )?|dessa )?fatura(?! anterior))|valor (?:total )?(?:da|desta|dessa) (?:sua )?fatura(?! anterior)|total da sua fatura|saldo total de [a-z]{3,9}|valor a pagar|total amount due|total due|total de lancamentos|total dos lancamentos(?: atuais)?)\b/g;
  for(const m of nt.matchAll(reT)){const t=nt.slice(m.index+m[0].length,m.index+m[0].length+120),v=new RegExp("(?<![\\d.,/])"+NUM,"i").exec(t);if(v){const c=valor(v[0]);if(c>0&&!totais.includes(c))totais.push(c)}}
  /* a coluna em dólar vem antes ou depois da coluna em real? */
  const cab=ls.map(l=>norm(l.s)).find(s=>/\br\$/.test(s)&&/us\$|dolar/.test(s)&&!/\d,\d\d/.test(s));const realPrimeiro=!!cab&&cab.search(/\br\$/)<cab.search(/us\$|dolar/);
  const ach=[],marcas=[];let cidade=null;
  ls.forEach((l,k)=>{const sg=segs(l),cid=sg.find(z=>/^cidade\b/.test(norm(z.s)));if(cid&&/\bdata\b/.test(norm(l.s)))cidade={pg:l.pg,x:cid.x};
    for(const a of comprasDaLinha(l)){
      /* nome: até o primeiro valor, sem a coluna da cidade */
      let n=a.din[0].i;if(cidade&&cidade.pg===a.pg&&cidade.x>a.x){const c=a.pos.findIndex(x=>x>=cidade.x-4);if(c>2&&c<n)n=c}
      a.desc=a.trecho.slice(0,n).replace(/\t/g," ");
      /* parcela escrita sozinha na linha de baixo */
      for(let q=k+1;q<ls.length&&q<k+4&&ls[q].pg===l.pg&&ls[q].y-l.y<=l.h*2;q++){const z=segs(ls[q]).find(z=>pareceParcela(z.s.trim())&&z.x>=a.x-5&&z.x<a.din[0].x);if(z&&!comprasDaLinha(ls[q]).length&&parcela(a.desc).n<2){a.desc+=" "+z.s.trim();break}}
      ach.push(a)}
    for(const seg of sg){const n=norm(seg.s);if(new RegExp("^"+DATA+"\\s","i").test(n)||/^(valor )?total\b/.test(n))continue;if(RE_FUT.test(n)&&n.length<90)marcas.push({pg:l.pg,y:l.y,x:seg.x,fut:true});else if(RE_VOLTA.test(n)&&n.length<70)marcas.push({pg:l.pg,y:l.y,x:seg.x,fut:false})}});
  /* ordem de leitura: página, coluna, altura; ignora o bloco "próximas faturas" */
  const cols={};for(const a of[...ach].sort((a,b)=>a.x-b.x)){const c=cols[a.pg]=cols[a.pg]||[];if(!c.length||a.x-c[c.length-1]>110)c.push(a.x)}
  const col=e=>{const c=cols[e.pg]||[0];let i=0;while(i+1<c.length&&c[i+1]<=e.x+25)i++;return i};
  for(let i=marcas.length-1;i>=0;i--){const c=cols[marcas[i].pg];if(c&&marcas[i].x-c[col(marcas[i])]>90)marcas.splice(i,1)}
  /* vários números na linha (dólar, cotação, limites ao lado): vale o que está alinhado na coluna de valores */
  for(const a of ach){const viz=ach.filter(b=>b.pg===a.pg&&col(b)===col(a)),peso=d=>viz.filter(b=>b.din.some(z=>Math.abs(z.x-d.x)<=3)).length;
    const seg=a.din.filter((d,i)=>i===0||!a.trecho.slice(a.din[0].f,d.i).replace(RE_DIN,"").trim()),pesos=a.din.map(peso),mx=Math.max(...pesos),melhores=a.din.filter((d,i)=>pesos[i]===mx);
    const op=melhores.length===1?melhores:(melhores.filter(d=>seg.includes(d)).length?melhores.filter(d=>seg.includes(d)):melhores);
    a.v=(realPrimeiro?op[0]:op[op.length-1]).t;a.mais=/^\(?\+|\$\s?\+/.test(a.v.trim())}
  const seq=[...ach,...marcas].sort((a,b)=>a.pg-b.pg||col(a)-col(b)||a.y-b.y);let fut=false;const brutos=[];let futuros=0;
  for(const e of seq){if("fut" in e){fut=e.fut;continue}if(fut){futuros++;continue}
    const pd=partesData(e.data);if(!pd||pd.m<1||pd.m>12||pd.d<1||pd.d>31)continue;
    const pr=parcela(limpaDesc(e.desc)),d=limpaDesc(pr.desc);if(!/[a-zà-ú]{2}/i.test(d)||RE_RESUMO.test(norm(d))||d.length>110)continue;
    let val=valor(e.v);if(isNaN(val)||!val)continue;brutos.push({pd,desc:d,valor:val,p:pr.p,n:pr.n,mais:e.mais})}
  /* "+ R$" na mesma fatura em que os gastos não têm sinal significa crédito */
  if(brutos.some(b=>b.mais)&&brutos.filter(b=>b.mais).length*2<brutos.length&&!brutos.some(b=>!b.mais&&b.valor<0))for(const b of brutos)if(b.mais)b.valor=-b.valor;
  const r=monta(brutos,{...o,venc,totais,origem:"PDF"});r.futuros=futuros;return r}
function norm2(s){return semAcento(s).toLowerCase().replace(/[ \t]+/g," ")}
function segs(l){const out=[];let i=0;for(const p of l.s.split("\t")){if(p.trim())out.push({s:p,x:l.pos[i]||0});i+=p.length+1}return out}

/* ---------- CSV ---------- */
function celulas(txt,sep){const rows=[];let r=[],c="",q=false;for(let i=0;i<txt.length;i++){const ch=txt[i];
    if(q){if(ch==='"'){if(txt[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}
    else if(ch==='"'&&!c.trim()){q=true;c=""}else if(ch===sep){r.push(c);c=""}else if(ch==="\n"){r.push(c);rows.push(r);r=[];c=""}else if(ch!=="\r")c+=ch}
  if(c||r.length){r.push(c);rows.push(r)}return rows.map(r=>r.map(x=>x.trim())).filter(r=>r.some(Boolean))}
function lerCSV(txt,o={}){txt=txt.replace(/^\ufeff/,"");const cont=s=>txt.slice(0,3000).split(s).length;const sep=[";","\t",","].sort((a,b)=>cont(b)-cont(a))[0];
  const rows=celulas(txt,sep);let h=-1,ix={};
  for(let i=0;i<Math.min(rows.length,40)&&h<0;i++){const c=rows[i].map(norm),acha=(...rs)=>{for(const r of rs){const k=c.findIndex(x=>r.test(x));if(k>=0)return k}return-1};
    const data=acha(/^(data|date)$/,/^(data|date) .*(compra|transa|purchase)/,/^(data|date)\b/),val=acha(/^valor.*(r\$|brl|reais)/,/^(valor|amount|value)$/,/^(valor|amount)(?!.*us\$)/);
    if(data<0||val<0||data===val)continue;h=i;ix={data,val,desc:acha(/^(descricao|title|titulo|description)/,/estabelecimento|lancamento|historico|merchant/,/movimentacao|nome(?! no)/),parc:acha(/^parcelas?$/,/parcela/,/^tipo$/),cat:acha(/^(categoria|category)/)}}
  if(h<0||ix.desc<0)throw Object.assign(new Error("csv"),{code:"formato"});
  const brutos=[];for(const r of rows.slice(h+1)){const pd=partesData(r[ix.data]||""),v=valor(r[ix.val]);if(!pd||isNaN(v))continue;
    let pr=parcela(r[ix.desc]||"");if(pr.n<2&&ix.parc>=0){const q=parcela(" "+(r[ix.parc]||""));if(q.n>1)pr={...pr,p:q.p,n:q.n}}
    brutos.push({pd,desc:limpaDesc(pr.desc),valor:v,p:pr.p,n:pr.n,cat:ix.cat>=0?r[ix.cat]:""})}
  return monta(brutos,{...o,origem:"CSV"})}

/* ---------- OFX ---------- */
function lerOFX(txt,o={}){const brutos=[],tag=(b,t)=>{const m=new RegExp("<"+t+">([^<\\r\\n]*)","i").exec(b);return m?m[1].trim().replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">"):""};
  for(const b of txt.split(/<STMTTRN>/i).slice(1)){const pd=partesData(tag(b,"DTPOSTED")),v=valor(tag(b,"TRNAMT"));if(!pd||isNaN(v))continue;
    const pr=parcela(tag(b,"MEMO")||tag(b,"NAME"));brutos.push({pd,desc:limpaDesc(pr.desc),valor:v,p:pr.p,n:pr.n})}
  if(!brutos.length)throw Object.assign(new Error("ofx"),{code:"formato"});
  return monta(brutos,{...o,gastoNegativo:true,origem:"OFX"})}
function decodifica(buf){try{return new TextDecoder("utf-8",{fatal:true}).decode(buf)}catch(e){return new TextDecoder("windows-1252").decode(buf)}}

/* ---------- semelhança e categoria ---------- */
const VAZIAS=new Set("ltda sa me epp com br www the de da do das dos em no na para com sao paulo rio janeiro brasil loja lojas compra parcela pag pagseguro mercadopago mp ebn dl ec pg paypal sumup stone cielo app online servicos comercio".split(" "));
const palavras=s=>norm(s).replace(/\bifd\b/g,"ifood").replace(/[^a-z0-9]+/g," ").split(" ").filter(w=>w.length>=3&&!/^\d+$/.test(w)&&!VAZIAS.has(w));
function parecido(a,b){const A=palavras(a),B=palavras(b);if(!A.length||!B.length)return 0;let n=0;
  for(const w of A)if(B.some(v=>v===w||(w.length>=4&&v.length>=4&&(v.startsWith(w)||w.startsWith(v)))))n++;
  if(!n){const ja=A.join(""),jb=B.join("");if(Math.min(ja.length,jb.length)>=5&&(ja.includes(jb)||jb.includes(ja)))return.9}
  return n/Math.min(A.length,B.length)}
const simL=(f,l)=>Math.max(parecido(f.desc,l.desc),l.banco?parecido(f.desc,l.banco):0);
const REGRAS=[["Restaurantes",/ifood|\bifd|rappi|restaur|lanch|pizz|burger|mcdonald|\bmc don|bk brasil|subway|padaria|panif|cafe|cafeteria|starbucks|sorvet|acai|churrasc|sushi|\bbar\b|outback|habib/],
["Mercado",/supermerc|mercad(?!o ?livre|o ?pago)|carrefour|assai|atacad|pao de acucar|hortifruti|sacolao|acougue|\bcarnes\b|frango|extra hiper|zaffari|angeloni|bistek|giassi|condor|big box|minuto pa|oxxo|quitanda/],
["Transporte",/\buber(?! ?eats)|\b99 ?(app|pop|tax|\*|tecn)|99app|cabify|posto|combust|ipiranga|shell|petrobr|estaciona|sem parar|conectcar|veloe|pedagio|metro\b|autopass|oficina|pneu|localiza|movida/],
["Saúde",/farma|drog(a|aria)|raia|pague menos|panvel|hospital|clinic|laborat|odonto|dentista|medic|unimed|psico|otica/],
["Assinaturas",/netflix|spotify|amazon ?prime|prime video|disney|\bhbo|\bmax\b|globoplay|youtube|google (one|storage)|apple\.?com|icloud|deezer|paramount|crunchyroll|microsoft|openai|chatgpt|claude|anthropic|adobe|canva|dropbox/],
["Pets",/\bpet|petz|cobasi|veterin/],["Educação",/escola|colegio|faculdade|univers|curso|udemy|alura|hotmart|livraria|papelaria/],
["Lazer",/cinema|cinemark|ingresso|sympla|eventim|steam|playstation|hoteis|pousada|xbox|nintendo|hotel|airbnb|booking|decolar|latam|gol linhas|azul linhas|smart ?fit|academia/],
["Contas da casa",/energia|celesc|enel|cemig|copel|cpfl|light\b|sabesp|casan|saneamento|\bvivo\b|\bclaro\b|\btim\b|\boi\b|internet|telecom/],
["Moradia",/leroy|telhanorte|materia(l|is) (de )?(constr)?|mat de const|imobili|condominio|tok ?stok|madeiramadeira/],["Impostos",/\biof\b|\bipva|\biptu|receita federal|\bdarf|detran/],
["Compras",/mercado ?livre|mercadolivre|amazon|\bamzn|shopee|shein|aliexpress|magalu|magazine|americanas|casas bahia|renner|riachuelo|\bcea\b|zara|kabum|havan|centauro|netshoes|decathlon|nike|temu/]];
function categoria(f,lanc,cats){let melhor=null,nota=.59;for(const l of lanc){if(l.tipo!=="d"||!l.cat)continue;const s=simL(f,l);if(s>nota||(s===nota&&melhor&&l.data>melhor.data)){nota=s;melhor=l}}
  if(melhor)return melhor.cat;const n=norm(f.desc);for(const[c,r]of REGRAS)if(r.test(n)&&cats.includes(c))return c;
  const m=norm(f.cat||"");if(m)for(const c of cats){const k=norm(c);if(c!=="Outros"&&(k===m||m.includes(k)||k.includes(m)))return c}
  return"Outros"}

/* ---------- comparação ---------- */
function valParc(l,i){const n=l.parc||1,base=Math.floor(l.valor/n);return i===0?l.valor-base*(n-1):base}
/* total da compra para que a parcela p valha v, mexendo o mínimo nas outras (os centavos ficam na 1ª) */
function totalPara(l,p,n,v){if(n<2)return v;
  if(l&&(l.parc||1)===n){if(p>1){const t=valParc(l,0)+v*(n-1);if(Math.floor(t/n)===v)return t}else{const t=v+Math.floor(l.valor/n)*(n-1);if(valParc({valor:t,parc:n},0)===v)return t}}return v*n}
const deslocadas=(a,b)=>{const x=String(Math.abs(a)).split("").sort().join(""),y=String(Math.abs(b)).split("").sort().join("");return x===y||a===b*10||b===a*10||a===b*100||b===a*100};
/* parcela de l que cai no mês M (0 = primeira) ou -1; oculta = compra existe, mas antes de l.desde */
function ocorre(l,M){if(!l.fatura)return null;const i=diffM(l.fatura,M);if(i<0)return null;if(l.fixa)return l.ate&&diffM(M,l.ate)<0?null:{i,v:l.valor};
  if(i>=(l.parc||1))return null;return{i,v:valParc(l,i),oculta:!!(l.desde&&diffM(l.desde,M)<0)}}

/* Devolve {pares:[{f,id,l,novo,muda,duvida,fim}], novos:[{f,novo}], sobra:[{id,l,v,ultimo}]}.
   Cada mês de fatura já conferido fica em l.conf, para uma compra confirmada não ser puxada para outra fatura. */
function concilia(S,cartao,M,itens,cats){const lanc=Object.entries(S.lanc).filter(([,l])=>l.tipo==="d"),cand=[];
  for(const[id,l]of lanc){const conf=l.conf||[];
    if(l.forma===cartao){const o=ocorre(l,M);if(o&&!o.oculta){cand.push({id,l,v:o.v,i:o.i,onde:"aqui"});continue}
      if(o&&o.oculta){cand.push({id,l,v:o.v,i:o.i,onde:"oculta"});continue}
      if(conf.length||!l.fatura)continue;const d=diffM(M,l.fatura);if(d===1||(d===-1&&!l.fixa))cand.push({id,l,v:valParc(l,0),i:0,onde:"mes"})}
    else if(!conf.length&&!l.fixa){if(l.forma==="conta")cand.push({id,l,v:l.valor,i:0,onde:"conta"});
      else if(l.fatura&&Math.abs(diffM(l.fatura,M))<=1)cand.push({id,l,v:valParc(l,0),i:0,onde:"cartao"})}}
  const porDia={};for(const f of itens)porDia[f.data]=(porDia[f.data]||0)+1;
  const nota=(f,c)=>{const l=c.l,sim=simL(f,l),n=l.parc||1,ig=f.valor===c.v;
    if((f.valor<0)!==(c.v<0))return null;
    let dd=Math.abs(dias(f.data,l.data));if(l.fixa){dd=Math.abs(+f.data.slice(8)-+l.data.slice(8));dd=Math.min(dd,30-dd)}
    const quase=n>1&&Math.abs(f.valor-c.v)<n;
    if(c.onde==="conta")return ig&&dd<=1&&sim>=.5?{s:40-dd,duvida:true}:null;
    if(c.onde==="cartao")return(ig||(f.n>1&&f.n===n&&quase))&&dd<=1&&sim>=.5?{s:45-dd,duvida:true}:null;
    const pen=c.onde==="mes"?25:0;
    if(l.fixa){if(f.n>1)return null;if(ig&&(sim>=.5||dd<=3))return{s:95+sim*20-dd-pen};if(sim>=.5&&dd<=6&&f.valor<c.v*2&&f.valor>c.v/2)return{s:62+sim*5-dd-pen};return null}
    if(f.n>1){if(n===f.n&&(ig||quase)&&(sim>=.5||dd<=3||c.i===f.p-1&&c.onde!=="mes"))return{s:100+sim*20+(c.i===f.p-1&&c.onde!=="mes"?20:0)-Math.min(dd,30)/3-pen,duvida:sim<.5&&dd>3};
      const total=Math.abs(l.valor-f.valor*f.n)<f.n;if((total||l.valor===f.valor)&&(dd<=3||sim>=.5&&dd<=40))return{s:80+sim*20-dd-pen};
      if(n===f.n&&sim>=.5&&(dd<=3||c.i===f.p-1&&c.onde!=="mes"))return{s:66+sim*5-Math.min(dd,20)-pen};return null}
    if(n>1){if(ig||quase)return c.onde==="mes"?null:sim>=.5||dd<=3?{s:90+sim*20-Math.min(dd,30),semParc:true}:null;
      return l.valor===f.valor&&dd<=3?{s:75+sim*20-dd-pen}:null}
    if(ig){if(dd<=3)return{s:100+sim*20-dd*3-pen};if(sim>=.5&&dd<=45)return{s:88+sim*5-dd-pen};if(dd<=10&&!pen)return{s:48-dd,duvida:true};return null}
    if(pen)return null;const r=f.valor/c.v;
    if(sim>=.5&&dd<=3)return{s:68+sim*5-dd*2-Math.min(15,Math.abs(Math.log(r))*8),duvida:(r>3||r<1/3)&&!deslocadas(f.valor,c.v)};
    if(dd===0&&porDia[f.data]===1&&deslocadas(f.valor,c.v))return{s:35,duvida:true};
    return null};
  const ps=[];itens.forEach((f,fi)=>cand.forEach((c,ci)=>{const n=nota(f,c);if(n)ps.push({fi,ci,...n})}));ps.sort((a,b)=>b.s-a.s);
  const uf=new Set,uc=new Set,pares=[];
  for(const p of ps){if(uf.has(p.fi)||uc.has(p.ci))continue;uf.add(p.fi);uc.add(p.ci);pares.push({fi:p.fi,f:itens[p.fi],...ajuste(S,cartao,M,itens[p.fi],cand[p.ci],p.semParc),duvida:!!p.duvida})}
  pares.sort((a,b)=>a.fi-b.fi);
  const novos=itens.map((f,fi)=>({f,fi})).filter(x=>!uf.has(x.fi)).map(x=>({...x,novo:criar(x.f,cartao,M,categoria(x.f,lanc.map(z=>z[1]),cats))}));
  /* tarifas são cobradas no fechamento; só as compras dizem até que dia a fatura foi */
  const maxD=itens.filter(f=>f.p<2&&!/\b(iof|juros|tarifa|anuidade|multa|encargos?|seguro)\b/.test(norm(f.desc))).map(f=>f.data).sort().pop()||"9999";
  const sobra=cand.filter((c,i)=>c.onde==="aqui"&&!uc.has(i)).map(c=>({id:c.id,l:c.l,v:c.v,i:c.i,podeMover:c.i===0,recente:c.i===0&&!c.l.fixa&&c.l.data>=maxD,
    repetido:pares.some(p=>p.novo.valor===c.l.valor&&Math.abs(dias(p.novo.data,c.l.data))<=1&&parecido(p.novo.desc,c.l.desc)>=.5)}));
  return{pares,novos,sobra}}
function criar(f,cartao,M,cat){const o={tipo:"d",desc:f.desc,cat,conta:"",destino:"",valor:f.valor*f.n,data:f.data,forma:cartao,fixa:false,ate:"",parc:f.n,fatura:addM(M,1-f.p),conf:[M],banco:f.desc};
  if(f.p>1)o.desde=M;return o}
function ajuste(S,cartao,M,f,c,semParc){const l=c.l,muda=[],nome=id=>id==="conta"?"Conta / Pix / débito":"Cartão "+((S.cartoes[id]||{}).nome||"?");
  const novo={...l,conf:[...new Set([...(l.conf||[]),M])],banco:f.desc};let fim=null;
  if(l.forma!==cartao){muda.push(["Pago com",nome(l.forma),nome(cartao)]);novo.forma=cartao;novo.conta=""}
  if(l.fixa){if(c.onde==="mes"){muda.push(["1ª fatura",mesBr(l.fatura),mesBr(M)]);novo.fatura=M}
    if(f.valor!==l.valor){muda.push(["Valor mensal",reais(l.valor),reais(f.valor)]);novo.valor=f.valor;
      /* assinatura que mudou de preço: o valor antigo continua nas faturas passadas */
      if(diffM(novo.fatura,M)>0){fim={...l,ate:addM(M,-1)};novo.fatura=M;novo.conf=[M];novo.data=addM(M,diffM(l.fatura,l.data.slice(0,7)));novo.data+="-"+pad(Math.min(+l.data.slice(8),ultDia(novo.data)))}}
    return{id:c.id,l,novo,muda,fim}}
  if(semParc)return{id:c.id,l,novo,muda,fim};
  const n=f.n,fat1=addM(M,1-f.p),velho=l.parc||1;
  if(n!==velho){muda.push(["Parcelas",velho+"x",n+"x"]);novo.parc=n}
  novo.valor=n===velho&&f.valor===valParc(l,f.p-1)?l.valor:totalPara(l,f.p,n,f.valor);
  if(novo.valor!==l.valor)muda.push([n>1?"Valor total":"Valor",reais(l.valor),reais(novo.valor)]);
  if(f.p<2&&Math.abs(dias(f.data,l.data))>1){muda.push(["Data",dataBr(l.data),dataBr(f.data)]);novo.data=f.data}
  if(!l.fatura)novo.fatura=fat1;
  else if(l.fatura!==fat1){muda.push([n>1?"1ª parcela":"Fatura",mesBr(l.fatura),mesBr(fat1)]);novo.fatura=fat1}
  /* não mexe em faturas anteriores às que o app já mostrava */
  const via=l.fatura?(l.desde&&diffM(l.fatura,l.desde)>0?l.desde:l.fatura):M,ini=diffM(M,via)<0?via:M;
  if(c.onde==="oculta")muda.push(["Aparece desde",mesBr(l.desde),mesBr(M)]);
  if(diffM(novo.fatura,ini)>0)novo.desde=ini;else delete novo.desde;
  return{id:c.id,l,novo,muda,fim}}
const mesBr=k=>k.slice(5)+"/"+k.slice(0,4);
function mover(l){const o={...l,fatura:addM(l.fatura,1)};if(o.desde)o.desde=addM(o.desde,1);return o}

const F={lerPaginas,lerCSV,lerOFX,decodifica,concilia,criar,mover,valor,partesData,parcela,parecido,categoria,totalPara,valParc,ocorre,addM,diffM};
if(typeof module==="object"&&module.exports)module.exports=F;else raiz.Fatura=F;
})(typeof window==="object"?window:globalThis);
