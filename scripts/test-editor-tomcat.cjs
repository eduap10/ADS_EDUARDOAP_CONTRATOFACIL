/* Teste da aplicação implantada, não de HTML simulado. Só executado no CI
 * com banco descartável; nunca cria usuários em um banco do notebook. */
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const base=process.env.CF_TEST_URL;
if(!base||!/^http:\/\/127\.0\.0\.1:\d+\/contratofacil\/$/.test(base)||process.env.RUN_DB_INTEGRATION!=="true")
 throw Error("Este teste exige Tomcat local e PostgreSQL de integração descartável.");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--no-sandbox"]});
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 const erros=[];
 page.on("pageerror",e=>erros.push(e.message));
 try{
  const inicial=await page.goto(base+"primeiro-acesso.xhtml");
  assert.equal(inicial.status(),200,"Primeiro acesso: "+page.url());
  console.log("Primeiro acesso:",page.url(),await page.locator("input").evaluateAll(els=>els.map(e=>({id:e.id,name:e.name,type:e.type}))));
  const senha="CiSomenteTeste2026";
  await page.getByPlaceholder("Informe seu usuário").fill("ci_editor");
  await page.locator('input[type=password]').nth(0).fill(senha);
  await page.locator('input[type=password]').nth(1).fill(senha);
  await page.getByRole("button",{name:"Criar administrador"}).click();
  await page.waitForURL("**/login.xhtml");
  await page.getByPlaceholder("Informe seu usuário").fill("ci_editor");
  // Credencial de usuário inválida não pode ser confundida com falha JDBC.
  await page.locator('input[type=password]').fill("SenhaErradaCI2026");
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  const falha=page.locator(".ui-growl-item-container").filter({hasText:"Usuário ou senha inválidos."});
  await falha.waitFor({state:"visible"});
  for(const tema of ["light","dark"]){
   await page.evaluate(t=>document.documentElement.dataset.cfTheme=t,tema);
   const contraste=await falha.evaluate(el=>{
    const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
    const lum=c=>rgb(c).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    const a=lum(getComputedStyle(el).backgroundColor),b=lum(getComputedStyle(el.querySelector(".ui-growl-title")).color);
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   });
   assert(contraste>=4.5,"Contraste insuficiente no toast: "+tema+" "+contraste);
  }
  await page.locator('input[type=password]').fill(senha);
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  await page.waitForURL("**/index.xhtml");
  // Seleção real de ano distante, sem percorrer os meses, em ambos os campos.
  await page.goto(base+"colaboradores.xhtml");
  await page.getByRole("button",{name:"Novo colaborador"}).click();
  await page.locator(".dialog-cadastro").waitFor({state:"visible"});
  for(const campoId of ["nascimento","admissao"]){
   const campo=page.locator('[id="form:'+campoId+'_input"]');
   await campo.scrollIntoViewIfNeeded();
   // showIcon usa o botão de calendário; o clique no input pode apenas focar.
   await page.locator('[id="form:'+campoId+'"] button').click();
   const ano=page.locator("select.ui-datepicker-year:visible");
   const painel=page.locator(".ui-datepicker:visible,.ui-datepicker-panel:visible").filter({has:ano}).last();
   await ano.waitFor({state:"visible"});
   assert(await ano.locator('option[value="2001"]').count(),"Ano 2001 indisponível: "+campoId);
   await ano.selectOption("2001");
   assert.equal(await painel.locator("select.ui-datepicker-year").inputValue(),"2001");
   const dia=painel.locator("td:not(.ui-datepicker-other-month):not(.ui-state-disabled) a,td:not(.ui-datepicker-other-month):not(.ui-state-disabled) span[data-date]").first();
   await dia.click();
   assert.match(await campo.inputValue(),/\/2001$/,"A data selecionada não preservou o ano: "+campoId);
   await campo.fill("15/06/2002");await campo.press("Tab");
   assert.equal(await campo.inputValue(),"15/06/2002","Digitação de data não preservada.");
   await page.keyboard.press("Escape");
  }
  console.log("Calendários: seleção direta de ano e digitação em nascimento e admissão.");
  await page.goto(base+"editar-modelo.xhtml");
  await page.waitForFunction(()=>window.CFCanvas&&document.getElementById("cfCanvas")?.dataset.cfEditorBuild==="previa-v3");
  assert(await page.locator('script[src*="canvas-modelo-previa-v3.js"]').count(),"WAR não serviu o JS versionado.");
  assert.equal(await page.locator("#modoTags").getAttribute("aria-pressed"),"true");
  assert.equal(await page.locator("#modoExemplo").getAttribute("aria-pressed"),"false");
  await page.locator("#modoReal").click();
  assert(await page.locator("#cfPessoaPrevia").isVisible(),"Botão não revelou o seletor real.");
  assert.equal(await page.locator("#modoReal").getAttribute("aria-pressed"),"true");
  await page.locator("#modoTags").click();
  const fundo=page.locator("#cfAddBackground"),imagem=page.locator(".cf-obj-image");
  assert(await fundo.isDisabled());
  const png=await page.evaluate(()=>{
   const c=document.createElement("canvas");c.width=210;c.height=297;
   const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,210,297);
   ctx.fillStyle="#ddd";ctx.fillRect(0,0,50,50);
   return c.toDataURL().split(",")[1];
  });
  await page.locator("#cfImageFile").setInputFiles({name:"timbrado.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await imagem.waitFor();
  assert(await fundo.isEnabled(),"Botão não habilitou no XHTML renderizado pelo JSF.");
  const inspetor=page.locator("#cfInspector");
  await inspetor.locator("summary").click();
  await page.locator("#cfW").fill("500");await page.locator("#cfW").press("Tab");
  assert.equal(await imagem.evaluate(el=>el.cf.w),500);
  await page.locator("#cfH").fill("700");await page.locator("#cfH").press("Tab");
  assert.equal(await imagem.evaluate(el=>el.cf.h),700);
  await page.keyboard.press("Escape");
  await fundo.click();
  assert.equal(await imagem.evaluate(el=>el.cf.background),true);
  assert.equal(await imagem.evaluate(el=>getComputedStyle(el).pointerEvents),"none");
  await inspetor.locator("summary").click();
  await page.locator("#cfFitBackground").click();
  assert.deepEqual(await imagem.evaluate(el=>[el.cf.x,el.cf.y,el.cf.w,el.cf.h]),[0,0,642,907]);
  await page.keyboard.press("Escape");
  await page.locator('[data-cf-add="text"]').click();
  const texto=page.locator(".cf-obj-text").last();
  await texto.dblclick({position:{x:60,y:35}});
  await texto.locator(".cf-texto").fill("Contrato sobre papel timbrado");
  await page.locator("main h2").click();
  assert.equal(await page.locator(".cf-selected,.cf-editing").count(),0);
  await texto.click({position:{x:60,y:35}});
  assert(await texto.evaluate(el=>el.classList.contains("cf-selected")));
  assert.equal(await imagem.evaluate(el=>getComputedStyle(el).zIndex),"0");
  assert(await page.evaluate(()=>CFCanvas.salvar()));
  // Prévia real: usa uma ficha existente, inclusive em modelo ainda não salvo.
  const campoNome=page.locator('.botao-campo[data-tag="{{colaborador.nome}}"]');
  await campoNome.click();
  await page.locator("#modoReal").click();
  const pessoas=page.locator("#cfPessoaPrevia option");
  const pessoa=await pessoas.evaluateAll(opts=>{const o=opts.find(o=>o.textContent.includes("CI-PREV-A"));return o?{id:o.value,nome:"Pessoa CI Alfa"}:null;});
  assert(pessoa,"A integração precisa de colaborador cadastrado");
  await page.locator("#cfBuscaPessoa").fill(pessoa.nome);
  await page.locator("#cfPessoaPrevia").selectOption(pessoa.id);
  await page.waitForFunction(nome=>document.getElementById("avisoPrevia")?.textContent.includes("Dados reais:")&&document.getElementById("previaModelo")?.srcdoc.includes(nome),pessoa.nome);
  // Trocar a ficha deve remover os dados da primeira pessoa da prévia.
  await page.locator("#cfBuscaPessoa").fill("");
  const outra=await pessoas.evaluateAll(opts=>{const o=opts.find(o=>o.textContent.includes("CI-PREV-B"));return o?{id:o.value,nome:"Pessoa CI Beta"}:null;});
  assert(outra);
  await page.locator("#cfPessoaPrevia").selectOption(outra.id);
  await page.waitForFunction(nome=>document.getElementById("avisoPrevia")?.textContent.includes("Dados reais:")&&document.getElementById("previaModelo")?.srcdoc.includes(nome),outra.nome);
  assert(!(await page.locator("#previaModelo").getAttribute("srcdoc")).includes(pessoa.nome));
  assert(await page.evaluate(()=>CFCanvas.salvar()));
  const conteudo=await page.locator('[id="form:conteudo"]').inputValue();
  const textoModelo=conteudo.split("\n").filter(l=>l.startsWith("T|")).map(l=>Buffer.from(l.split("|")[5],"base64").toString("utf8")).join("");
  assert.match(textoModelo,/\{\{colaborador.nome\}\}/);
  assert(!textoModelo.includes(pessoa.nome)&&!textoModelo.includes(outra.nome),"Dados pessoais gravados no modelo.");
  await page.locator("#modoTags").click();
  await page.waitForFunction(()=>document.getElementById("previaModelo")?.srcdoc.includes("{{colaborador.nome}}"));
  assert.match(conteudo,/\|fundo\n/);
  // Salva pela barra e comprova que o mesmo modelo entra no seletor de emissão.
  const tipoOpcao=await page.locator('[id="form:tipo_input"] option').evaluateAll(opts=>{const o=opts.find(o=>o.value);return o?{value:o.value,label:o.textContent.trim()}:null;});
  assert(tipoOpcao,"Nenhum tipo cadastrado no banco de integração");
  const tipo=tipoOpcao.label;
  // O editor usa SelectOneMenu PrimeFaces. A opção renderizada pode não ter
  // texto idêntico ao select oculto; selecionamos pelo índice do valor real.
  const menu=page.locator('[id="form:tipo"]');
  await menu.locator(".ui-selectonemenu-trigger").click();
  await page.locator('[id="form:tipo_panel"] li').filter({hasText:tipo}).first().click();
  await page.waitForFunction(v=>document.getElementById("form:tipo_input")?.value===v,tipoOpcao.value);
  await page.locator('[id="form:titulo"]').fill("Modelo CI acabamento");
  await page.locator("#cfSalvarTopo").click();
  await page.waitForURL("**/modelos.xhtml");
  // Reabre o registro persistido, não apenas o valor do input antes do submit.
  const linhaSalva=page.locator("tr").filter({hasText:"Modelo CI acabamento"});
  await linhaSalva.locator('a[title="Editar modelo"]').click();
  await page.waitForFunction(()=>window.CFCanvas&&document.querySelector(".cf-texto")!==null);
  assert((await page.locator(".cf-texto").allTextContents()).join(" ").includes("Contrato sobre papel timbrado"),"Texto não persistiu após salvar e reabrir.");
  assert.equal(await page.locator(".cf-obj-image.cf-background").count(),1);
  assert(!(await page.locator(".cf-texto").allTextContents()).join(" ").includes("CFCANVAS1"));
  await page.goto(base+"modelos.xhtml");
  // Verifica confirmação de exclusão nos dois temas sem excluir o modelo.
  const linhaModelo=page.locator("tr").filter({hasText:"Modelo CI acabamento"});
  await linhaModelo.getByRole("button",{name:"Excluir modelo"}).click();
  const confirmacao=page.locator(".ui-confirm-dialog:visible");
  await confirmacao.waitFor();
  for(const tema of ["light","dark"]){
   await page.evaluate(v=>document.documentElement.dataset.cfTheme=v,tema);
   const cores=await confirmacao.evaluate(el=>Array.from(el.querySelectorAll(".ui-dialog-content,.ui-dialog-buttonpane,.ui-dialog-footer")).map(n=>getComputedStyle(n).backgroundColor));
   assert(cores.length>=2&&cores.every(c=>c===cores[0]),"Rodapé da confirmação diverge do conteúdo: "+tema+" "+cores);
  }
  await confirmacao.getByRole("button",{name:"Não",exact:true}).click();
  await page.goto(base+"editar-contrato.xhtml");
  const modeloOpcao=page.locator('[id="form:modelo"] option').filter({hasText:"Modelo CI acabamento"});
  assert.equal(await modeloOpcao.count(),1,"Modelo salvo não aparece antes de escolher tipo.");
  // Exercita o evento real change e aguarda o retorno AJAX do servidor.
  await page.locator('[id="form:modelo"]').selectOption({label:"Modelo CI acabamento"});
  await page.waitForFunction(()=>!!document.getElementById("form:tipo")?.value);
  assert.equal(await page.locator('[id="form:tipo"] option:checked').textContent(),tipo);
  // Selecionar outro tipo deve limpar o modelo e filtrar as opções.
  const outroTipo=await page.locator('[id="form:tipo"] option').evaluateAll(opts=>opts.find(o=>o.value&&!o.selected)?.value);
  assert(outroTipo);
  await page.locator('[id="form:tipo"]').selectOption(outroTipo);
  await page.waitForFunction(()=>document.getElementById("form:modelo")?.options.length===1);
  assert.equal(await page.locator('[id="form:modelo"]').inputValue(),"");
  await page.locator('[id="form:tipo"]').selectOption({label:tipo});
  await page.waitForFunction(()=>Array.from(document.getElementById("form:modelo")?.options||[]).some(o=>o.textContent==="Modelo CI acabamento"));
  await page.locator('[id="form:modelo"]').selectOption({label:"Modelo CI acabamento"});
  const assinante=page.locator('[id="form:gestor"]');
  const campo=await assinante.locator("input").first().boundingBox(),seta=await assinante.locator(".ui-autocomplete-dropdown").boundingBox();
  assert(campo&&seta&&Math.abs(campo.y-seta.y)<3,"Botão de assinatura quebrou para outra linha.");
  await page.locator(".cf-editor-help summary").click();
  assert.equal(await page.locator(".cf-editor-help").getAttribute("open"),"");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".cf-editor-help").getAttribute("open"),null);
  // Emissão efetiva, com ficha real e verificação do documento final.
  const seletorPessoa=page.locator('[id="form:colaborador"]');
  await seletorPessoa.locator(".ui-selectonemenu-trigger").click();
  await page.locator('[id="form:colaborador_panel"] li').filter({hasText:"Pessoa CI Beta"}).click();
  await page.waitForFunction(()=>document.getElementById("form:colaborador_input")?.value);
  await page.getByRole("button",{name:"Gerar e visualizar"}).click();
  await page.waitForURL("**/visualizar-contrato.xhtml?*");
  const corpo=page.locator(".corpo-contrato");
  assert((await corpo.innerText()).includes("Contrato sobre papel timbrado"));
  assert((await corpo.innerText()).includes("Pessoa CI Beta"));
  assert(!(await corpo.innerText()).includes("CFCANVAS1"));
  const linkPdf=await page.getByRole("link",{name:"Salvar PDF"}).getAttribute("href");
  const pdf=await page.request.get(new URL(linkPdf,page.url()).href);
  assert.equal(pdf.status(),200);
  assert.equal((await pdf.body()).subarray(0,5).toString(),"%PDF-");
  await page.goto(base+"tipos.xhtml");
  await page.locator('[id="form:nome"]').fill("CI toast");
  await page.getByRole("button",{name:"Salvar tipo"}).click();
  const toast=page.locator(".ui-growl-item-container").filter({hasText:"Tipo salvo com sucesso"});
  await toast.waitFor({state:"visible"});
  assert.equal(await toast.count(),1,"Notificação duplicada.");
  await toast.waitFor({state:"hidden",timeout:12000});
  console.log("Tomcat real: salvar pelo topo, modelos, assinantes, ajuda e toast.");
  assert.equal(erros.length,0,erros.join("; "));
  console.log("Tomcat/JSF real: primeiro acesso, login, upload, propriedades, fundo, escrita e desseleção aprovados.");
 }catch(e){
  console.error("Página em falha:",page.url(),(await page.locator("body").innerText()).slice(0,1500));
  console.error("Campos:",await page.locator("input").evaluateAll(els=>els.map(e=>({id:e.id,name:e.name,type:e.type}))));
  throw e;
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
