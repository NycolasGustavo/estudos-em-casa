// Servidor de teste: serve o site e imita a API do banco (POST /rest/v1/rpc/api) com uma implementação em JS do mesmo contrato.
const http=require('http'),fs=require('fs'),path=require('path'),vm=require('vm');
const SITE=path.join(__dirname,'../docs'), PROVAS=process.env.PROVAS||path.join(__dirname,'provas');
const sheets={}; const props={}; const mails=[];
function parts(d){const f=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});const o={};f.formatToParts(d).forEach(p=>o[p.type]=p.value);if(o.hour==='24')o.hour='00';return o;}
function toCell(v){ if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(v+'T12:00:00-03:00'); return v; }
function mkSheet(name){const rows=[];const s={name,rows,
 getDataRange:()=>({getValues:()=>rows.length?rows.map(r=>r.slice()):[[]]}),
 appendRow:r=>rows.push(r.map(toCell)), getLastRow:()=>rows.length, getLastColumn:()=>rows[0]?rows[0].length:0,
 getRange:(r,c,nr,nc)=>({setNumberFormat:()=>{},getValues:()=>rows.slice(r-1,r-1+(nr||1)).map(x=>x.slice(c-1,c-1+(nc||1))),setValue:v=>{rows[r-1][c-1]=toCell(v);}}),
 setFrozenRows:()=>{}, deleteRow:i=>rows.splice(i-1,1)};return s;}
const ss={getSheetByName:n=>sheets[n]||null,insertSheet:n=>(sheets[n]=mkSheet(n))};
const ctx={console,JSON,Math,Date,String,Number,Object,Array,Error,parseFloat,isNaN,encodeURIComponent,
 SpreadsheetApp:{getActive:()=>ss},
 DriveApp:{getFilesByName:n=>{let d=n==='estudos-seed.json';return{hasNext:()=>d,next:()=>{d=false;return{getBlob:()=>({getDataAsString:()=>fs.readFileSync(path.join(__dirname,'seed-exemplo.json'),'utf8')})}}}},createFolder:()=>({getId:()=>'pasta-teste'}),getFolderById:()=>({getName:()=>'Provas',getFiles:()=>{const fs_=fs.readdirSync(PROVAS).map(f=>({getName:()=>f,getBlob:()=>({getDataAsString:()=>fs.readFileSync(path.join(PROVAS,f),'utf8')})}));let i=0;return{hasNext:()=>i<fs_.length,next:()=>fs_[i++]};}})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v,deleteProperty:k=>delete props[k]})},
 CacheService:{getScriptCache:()=>({get:()=>null,put:()=>{}})},
 LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
 Utilities:{getUuid:()=>require('crypto').randomUUID(),sleep:()=>{},formatDate:(d,tz,f)=>{const o=parts(d);return f.replace('yyyy',o.year).replace('MM',o.month).replace('dd',o.day).replace("'T'",'T').replace('HH',o.hour).replace('mm',o.minute).replace('ss',o.second);}},
 MailApp:{sendEmail:m=>{mails.push(m);fs.writeFileSync(path.join(__dirname,'ultimo-email.html'),m.htmlBody);},getRemainingDailyQuota:()=>100},
 ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({s,setMimeType(){return this;}})}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'mock-api.gs'),'utf8'),ctx);
vm.runInContext('configurar()',ctx);
vm.runInContext(`DOCS.avaliacoes['a1']={data:'2026-10-07',materia:'Português',tipo:'Simulado (escola)',titulo:'Simulado 2',acertos:5,total:10,nota:5};DOCS.avaliacoes['a2']={data:'2026-10-08',materia:'Matemática',tipo:'Prova (casa)',titulo:'Contas',acertos:2,total:9,nota:2.2};DOCS.metas['m1']={periodo:'T4 2026',pilar:'Leitura',titulo:'Ler 3 livros',status:'aberta',ordem:1};`,ctx);
if(process.env.HOJE) vm.runInContext(`hoje_=function(){return '${process.env.HOJE}'}`,ctx);
{const pj=path.join(__dirname,'../conteudo/saida/plano.json'); if(fs.existsSync(pj)) JSON.parse(fs.readFileSync(pj,'utf8')).forEach(d=>{ctx.__d=d; vm.runInContext('DOCS.plano[__d.id]=__d.data',ctx);});}
sheets.Diario.appendRow(['2026-10-14','verde',true,true,true,true,0,0,'']);
const meMock={chamadas:[]};
const lumiMock={apresentou:process.env.LUMI_APRESENTOU==='1',chamadas:[],respostas:null};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
http.createServer((req,res)=>{
 if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'});res.end();return;}
 if(req.url==='/rest/v1/rpc/api'&&req.method==='POST'){let b='';req.on('data',c=>b+=c);req.on('end',()=>{let out;try{const j=JSON.parse(b);out=ctx.doPost({postData:{contents:JSON.stringify(Object.assign({acao:j.acao},j.dados||{}))}}).s;}catch(e){out=JSON.stringify({ok:false,erro:String(e)});}res.writeHead(200,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'});res.end(out);});return;}
 // imita a função lumi (Edge Function): estado, apresentação e respostas fixas para a conversa
 if(req.url==='/functions/v1/lumi'&&req.method==='POST'){let b='';req.on('data',c=>b+=c);req.on('end',()=>{const j=JSON.parse(b||'{}');let out;
  if(j.acao==='estado') out={ok:true,chave:true,config:{ligado:true,proativo:true,eiLumi:false,silencioDe:'23:59',silencioAte:'00:00'},apresentacao:lumiMock.apresentou,conversaHoje:[]};
  else if(j.acao==='apresentacao'){lumiMock.apresentou=true;lumiMock.respostas=j.respostas;out={ok:true};}
  else if(j.acao==='conversar'){lumiMock.chamadas.push({fala:j.fala,gatilho:j.gatilho||null,tela:j.tela});
   const prova=j.tela&&j.tela.modo==='prova';
   out={ok:true,fala:j.gatilho?'Oi! Vamos começar o dia?':prova?'Vamos pensar juntas: o que a pergunta está pedindo?':/agora/i.test(j.fala||'')?'Agora é hora de revisar os erros. Quer abrir?':'Que pergunta legal! O que você acha?',estado:prova?'pensando':'oi',acao:/agora/i.test(j.fala||'')&&!prova?{tipo:'abrir',destino:'revisar'}:{tipo:'nenhuma',destino:''}};}
  else out={ok:false,erro:'Ação desconhecida.'};
  res.writeHead(200,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'});res.end(JSON.stringify(out));});return;}
 // imita a função avaliar-meensina: perguntas do plano (férias) e avaliação fixa; a pergunta 💛 grava no registro emocional
 if(req.url==='/functions/v1/avaliar-meensina'&&req.method==='POST'){let b='';req.on('data',c=>b+=c);req.on('end',()=>{const j=JSON.parse(b||'{}');let out;
  const h=vm.runInContext('hoje_()',ctx), pl=vm.runInContext(`DOCS.plano['${h}']||null`,ctx), fer=vm.runInContext(`DOCS.ferias['2026-2027']||null`,ctx);
  const ps=((pl&&pl.meEnsina)||[]).map((m,n)=>({n,p:m.p,tipo:/^💛/.test(m.p)?'coracao':'explicar'}));
  meMock.chamadas.push(j);
  if(j.acao==='perguntas') out={ok:true,dia:h,item:h+'-meensina',ferias:!!(fer&&h>=fer.inicio&&h<=fer.fim),perguntas:ps,feitas:{},chave:true};
  else if(j.modo==='coracao'){ctx.__r={pergunta:(ps[j.n]||{}).p,fala:j.fala||'',pulou:!!j.pulou,acolhimento:'Obrigado por me contar.',tom:j.pulou?'':'feliz'.replace('feliz','alegre'),temas:j.pulou?[]:['brincar']};
   vm.runInContext(`DOCS.emocional['${h}']=Object.assign({data:'${h}'},DOCS.emocional['${h}']||{},{coracao:__r});DOCS.feitos['${h}-meensina']={data:'${h}'}`,ctx);
   out={ok:true,final:true,coracao:true,pulou:!!j.pulou,acolhimento:j.pulou?'Tudo bem! Quando quiser contar, eu e os adultos estamos aqui.':'Obrigado por me contar.'};}
  else if(j.naoSei) out={ok:true,final:true,naoSoube:true};
  else out={ok:true,final:true,nota:8,criterios:{conceito:3,porque:2,vocabulario:2,resultado:1},devolutiva:'Boa explicação!'};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(out));});return;}
 if(req.url==='/__me'){res.end(JSON.stringify(meMock));return;}
 if(req.url==='/__lumi'){res.end(JSON.stringify(lumiMock));return;}
 if(req.url==='/__dump'){res.end(JSON.stringify({Tentativas:sheets.Tentativas.rows,Respostas:sheets.Respostas.rows.length,mails:mails.length}));return;}
 let f=req.url.split('?')[0]; if(f==='/')f='/index.html';
 if(f==='/config.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end('window.ESTUDOS={url:"http://localhost:8787",chave:"teste"};');return;}
 const p=path.join(SITE,f); if(!fs.existsSync(p)){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'text/plain'});res.end(fs.readFileSync(p));
}).listen(8787,()=>console.log('ok 8787'));
