// Rode com: node --test testes/fatura.test.js   (dados inventados, nenhum gasto real)
"use strict";
const test=require("node:test"),ok=require("node:assert/strict"),F=require("../public/fatura.js");
const CATS=["Mercado","Moradia","Transporte","Restaurantes","Compras","Assinaturas","Impostos","Outros"];
// cada linha: [y, [x,texto], [x,texto]...]
const pg=(...ls)=>ls.flatMap(([y,...c])=>c.map(([x,s])=>({s,x,y,w:s.length*4.5,h:9})));
const S=(lanc={})=>({cartoes:{c1:{nome:"Azul"},c2:{nome:"Verde"}},pagos:{},lanc});
const L=o=>({tipo:"d",desc:"X",cat:"Outros",conta:"",valor:1000,data:"2026-12-01",forma:"c1",fixa:false,ate:"",parc:1,fatura:"2026-12",...o});
const f=(data,desc,valor,p=1,n=1)=>({data,desc,valor,p,n});
const c=(lanc,itens,M="2026-12")=>F.concilia(S(lanc),"c1",M,itens,CATS);

test("valores em vários formatos",()=>{for(const[t,v]of[["1.234,56",123456],["R$1,234.56",123456],["(-) R$76,82",-7682],["− R$ 10,00",-1000],["10,00-",-1000],["45,90 D",4590],["45,90C",-4590],["-12.5",-1250],["1.234",123400]])ok.equal(F.valor(t),v,t)});
test("parcelas em vários formatos",()=>{for(const t of["Loja 2/6","Loja - Parcela 2/6","Loja (Parcela 02 de 06)","LOJA02/06"]){const r=F.parcela(t);ok.deepEqual([r.p,r.n,r.desc.toLowerCase()],[2,6,"loja"],t)}ok.equal(F.parcela("Posto 24h").n,1)});

test("PDF em português com datas por extenso, crédito e saldo anterior",()=>{const r=F.lerPaginas([
  pg([40,[60,"Saldo total de dezembro"],[320,"Data de vencimento do pagamento"]],[60,[60,"R$210,00"],[320,"10 de dez. de 2026"]]),
  pg([20,[60,"Transações de 5 de novembro de 2026 a 4 de dezembro de 2026"]],[40,[60,"8 de nov. de 2026"],[160,"Padaria Azul"],[500,"R$90,00"]],[60,[60,"10 de nov. de 2026"],[160,"Refund Loja"],[490,"(-) R$20,00"]],
    [80,[60,"11 de set. de 2026"],[160,"Ferragem 3/6"],[500,"R$100,00"]],[100,[60,"10 de nov. de 2026"],[160,"Saldo pendente de novembro"],[500,"R$40,00"]],[120,[60,"8 de nov. de 2026"],[160,"Pagamento recebido"],[490,"(-) R$500,00"]],
    [140,[60,"Próximas faturas"]],[160,[60,"janeiro"],[500,"R$100,00"]])],{});
  ok.equal(r.mes,"2026-12");ok.equal(r.soma,17000);ok.equal(r.anterior,4000);ok.equal(r.total,21000);ok.equal(r.ignorados.length,2);
  ok.deepEqual(r.itens.map(x=>[x.data,x.desc,x.valor,x.p,x.n]),[["2026-11-08","Padaria Azul",9000,1,1],["2026-11-10","Refund Loja",-2000,1,1],["2026-09-11","Ferragem",10000,3,6]])});

test("PDF em duas colunas, sem ano, ignorando as próximas faturas",()=>{const r=F.lerPaginas([pg(
  [20,[40,"Vencimento: 10/01/2027"],[320,"Total desta fatura R$ 180,00"]],[60,[40,"Lançamentos: compras e saques"],[320,"Compras parceladas - próximas faturas"]],
  [80,[40,"28/12"],[80,"MERCADO SOL"],[250,"50,00"],[320,"15/11"],[360,"LOJA LUA 03/05"],[530,"100,00"]],
  [100,[40,"15/11"],[80,"LOJA LUA 02/05"],[250,"100,00"],[320,"02/12"],[360,"CURSO 02/02"],[530,"70,00"]],
  [120,[40,"02/01"],[80,"FARMACIA"],[250,"30,00"]])],{});
  ok.equal(r.mes,"2027-01");ok.deepEqual(r.itens.map(x=>[x.data,x.desc,x.valor,x.p,x.n]),[["2026-12-28","MERCADO SOL",5000,1,1],["2026-11-15","LOJA LUA",10000,2,5],["2027-01-02","FARMACIA",3000,1,1]]);ok.equal(r.soma,r.total)});

test("PDF com cidade, dólar e quadro de limites ao lado",()=>{const dir=(x,t)=>[x-t.length*4.5,t];const r=F.lerPaginas([pg(
  [5,[40,"Vencimento 10/12/2026"]],[10,[40,"Data"],[80,"Histórico de Lançamentos"],[230,"Cidade"],[290,"US$"],[380,"R$"],[420,"Total parcelados para próximas faturas"]],
  [30,[40,"10/11"],[80,"PAGTO. POR DEB EM C/C"],[360,"500,00 -"]],[40,[40,"27/11"],[80,"IOF S/ TRANS"],dir(396,"1,03"),[430,"Compras"],[500,"R$ 20.500,00"]],
  [50,[40,"07/07"],[80,"HOTEL MAR"],[180,"05/10"],[230,"HOTEL.COM"],dir(396,"57,29")],[60,[40,"11/11"],[80,"TREM"],dir(220,"5,00"),[230,"TREM.COM"],dir(310,"5,00"),[320,"5,8600"],dir(396,"29,30")],
  [70,[40,"26/11"],[80,"ANUIDADE"],dir(396,"49,00")],[79,[42,"09/12"]],[110,[40,"Total da fatura em real"],dir(396,"136,62")])],{});
  ok.deepEqual(r.itens.map(x=>[x.data,x.desc,x.valor,x.p,x.n]),[["2026-11-27","IOF S/ TRANS",103,1,1],["2026-07-07","HOTEL MAR",5729,5,10],["2026-11-11","TREM",2930,1,1],["2026-04-26","ANUIDADE",4900,9,12]]);ok.equal(r.soma,r.total);ok.equal(r.ignorados.length,1)});
test("PDF com DD MMM e final do cartão",()=>{const r=F.lerPaginas([pg([10,[40,"Data de vencimento: 05 JAN 2027"]],[20,[40,"TRANSAÇÕES DE 28 NOV A 28 DEZ"]],[40,[40,"12 DEZ"],[90,"•••• 1234"],[150,"Loja Beta - Parcela 1/3"],[500,"R$ 45,90"]],[60,[40,"13 DEZ"],[150,"Pagamento em 13 DEZ"],[500,"−R$ 500,00"]])],{});
  ok.deepEqual(r.itens,[{data:"2026-12-12",desc:"Loja Beta",valor:4590,p:1,n:3}]);ok.equal(r.ignorados.length,1)});
test("PDF sem texto avisa que é imagem",()=>ok.throws(()=>F.lerPaginas([[]],{}),{code:"imagem"}));

test("CSV e OFX: gasto sempre positivo, pagamento fora",()=>{
  const a=F.lerCSV("date,title,amount\n2026-12-03,Mercado Sol,120.50\n2026-12-04,Loja - Parcela 2/3,33.33\n2026-12-05,Pagamento recebido,-300.00",{nome:"banco-2027-01.csv"});
  ok.equal(a.mes,"2027-01");ok.equal(a.soma,15383);ok.equal(a.ignorados.length,1);
  const b=F.lerCSV("Data de Compra;Nome no Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\n03/12/2026;ANA;Mercado;SOL;Única;0;0;1.120,50\n04/12/2026;ANA;Loja;LUA;2/3;0;0;33,33",{vencDia:10});
  ok.equal(b.soma,115383);ok.equal(b.itens[1].n,3);
  const t=(d,v,m)=>`<STMTTRN><DTPOSTED>${d}000000[-3:BRT]<TRNAMT>${v}<MEMO>${m}\n</STMTTRN>`;
  const o=F.lerOFX("<OFX>"+t("20261203","-120.50","SOL")+t("20261204","-10.00","LUA")+t("20261205","130.50","Pagamento recebido")+"</OFX>",{});ok.equal(o.soma,13050);ok.equal(o.ignorados.length,1)});

test("lança só o que falta e a segunda importação não muda nada",()=>{const its=[f("2026-12-01","MERCADO SOL",5000),f("2026-09-10","FERRAGEM",10000,3,6),f("2026-12-02","ESTORNO LOJA",-700)],p=c({},its);
  ok.equal(p.novos.length,3);const o=p.novos[1].novo;ok.deepEqual([o.valor,o.parc,o.fatura,o.desde],[60000,6,"2026-10","2026-12"]);
  const l={};p.novos.forEach((x,i)=>l["n"+i]=x.novo);const q=c(l,its);ok.equal(q.novos.length,0);ok.equal(q.sobra.length,0);ok.ok(q.pares.every(x=>!x.muda.length));
  const r=c(l,[f("2026-09-10","FERRAGEM",10000,4,6)],"2027-01");ok.equal(r.novos.length,0);ok.equal(r.pares[0].muda.length,0)});
test("compras iguais no mesmo dia não se misturam",()=>{const i=[f("2026-12-01","CAFE",2500),f("2026-12-01","CAFE",2500)],p=c({a:L({desc:"Café",valor:2500})},i);ok.equal(p.pares.length,1);ok.equal(p.novos.length,1)});
test("corrige valor, data, parcelas, fatura e cartão",()=>{
  let p=c({a:L({desc:"Mercado Sol",valor:5400})},[f("2026-12-01","MERCADO SOL LTDA",4500)]);ok.equal(p.pares[0].novo.valor,4500);ok.equal(p.novos.length,0);
  p=c({a:L({desc:"Posto Lua",data:"2026-11-20"})},[f("2026-12-01","POSTO LUA",1000)]);ok.equal(p.pares[0].novo.data,"2026-12-01");
  p=c({a:L({desc:"Geladeira",valor:30000})},[f("2026-12-01","GELADEIRA SHOP",10000,1,3)]);ok.deepEqual([p.pares[0].novo.parc,p.pares[0].novo.valor],[3,30000]);
  p=c({a:L({desc:"Livro",fatura:"2027-01"})},[f("2026-12-01","LIVRO",1000)]);ok.equal(p.pares[0].novo.fatura,"2026-12");
  p=c({a:L({desc:"Livro",forma:"c2"})},[f("2026-12-01","LIVRO",1000)]);ok.equal(p.pares[0].novo.forma,"c1");ok.ok(p.pares[0].duvida)});
test("centavos da parcela ficam iguais aos do banco",()=>{const l=L({desc:"Loja",valor:10002,parc:3,fatura:"2026-11"}),p=c({a:l},[f("2026-11-05","LOJA",3333,2,3)]);ok.equal(F.valParc(p.pares[0].novo,1),3333)});
test("assinatura que subiu de preço mantém o valor antigo no passado",()=>{const p=c({a:L({desc:"Netflix",valor:4490,fixa:true,data:"2026-06-10",fatura:"2026-07"})},[f("2026-12-10","NETFLIX.COM",5990)]),x=p.pares[0];ok.deepEqual([x.fim.ate,x.fim.valor,x.novo.valor,x.novo.fatura],["2026-11",4490,5990,"2026-12"])});
test("compra já confirmada em outra fatura não é puxada",()=>{const p=c({a:L({desc:"Uber",fatura:"2026-11",conf:["2026-11"]})},[f("2026-12-01","UBER",1000)]);ok.equal(p.novos.length,1)});
test("o que não está na fatura não é apagado",()=>{const p=c({a:L({desc:"Padaria",data:"2026-12-04"}),b:L({desc:"Teatro",valor:9900,data:"2026-11-10"})},[f("2026-12-01","POSTO",7000)]);ok.equal(p.sobra.length,2);ok.equal(p.sobra.find(x=>x.id==="a").recente,true);ok.equal(p.sobra.find(x=>x.id==="b").recente,false)});
test("categoria vem do histórico e depois das regras",()=>{ok.equal(F.categoria(f("2026-12-01","SOL COMERCIO",1),[L({desc:"Sol",cat:"Moradia"})],CATS),"Moradia");ok.equal(F.categoria(f("2026-12-01","IFD*LANCHES",1),[],CATS),"Restaurantes")});
