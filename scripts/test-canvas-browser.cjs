/* Smoke E2E real com Chrome, reutilizando JS e CSS do aplicativo. */
const fs=require("node:fs");
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const script=fs.readFileSync("src/main/webapp/resources/js/canvas-modelo-previa-v3.js","utf8");
const css=fs.readFileSync("src/main/webapp/resources/css/estilo.css","utf8")+"\n"+fs.readFileSync("src/main/webapp/resources/css/canvas-camadas-v2.css","utf8");
const ids=["cfX","cfY","cfW","cfH","cfLineOrient","cfLineColor","cfLineWeight",
"cfTableStyle","cfTableHeader","cfSignRole","cfRemove","cfFront","cfBack",
"cfRowPlus","cfRowMinus","cfColPlus","cfColMinus","cfTextColor","cfFontSize",
"cfHighlightColor","cfParagraphStyle","cfFontGrow","cfFontShrink","cfFormatReset"];
const inputs=ids.map(id=>'<input id="'+id+'" value="11">').join("");
const html='<!doctype html><html><head><meta charset="utf-8"><style>'+css+'</style>'+
'<style>body{margin:0;padding:30px;background:#fff}.cf-stage-scroll{width:900px;height:1000px}</style></head><body>'+
'<div class="cf-toolbar-sticky"><select id="cfFontFamily"><option>Arial</option><option>Georgia</option></select>'+inputs+
'<button id="cfIndentLess"></button><button id="cfIndentMore"></button>'+
'<button data-cf-format="bold"></button><button data-cf-format="italic"></button>'+
'<button data-cf-format="underline"></button><button data-cf-format="strikeThrough"></button>'+
'<button data-cf-align="left"></button><button data-cf-align="center"></button>'+
'<button data-cf-align="right"></button><button data-cf-align="justify"></button>'+
'<button data-cf-list="ul"></button><button data-cf-list="ol"></button></div>'+
'<div class="cf-property-slot"><div id="cfProperties" class="cf-properties" hidden><strong id="cfObjectKind"></strong>'+
'<div data-cf-panel="text"></div><div data-cf-panel="line"></div>'+
'<div data-cf-panel="table"></div><div data-cf-panel="sign"></div></div><div class="cf-properties-empty">Selecione um objeto</div></div>'+
'<button data-cf-add="text">Texto</button><button data-cf-add="line">Linha</button>'+
'<button data-cf-add="table">Tabela</button><button data-cf-add="sign">Assinatura</button>'+
'<button id="cfAddImage">Imagem</button><button id="cfAddBackground">Fundo</button><input id="cfImageFile" type="file">'+
 '<select id="cfLayers"></select><input id="cfUseBackground" type="checkbox"><button id="cfFitBackground">Ajustar fundo</button>'+
'<div class="cf-stage-scroll"><div id="cfCanvas" class="cf-canvas-stage" tabindex="0"></div></div>'+
'<input id="form:conteudo" type="hidden">'+
'<div id="catalogoCampos"><div id="listaCampos"><section class="grupo-catalogo">'+
 '<button type="button" draggable="true" class="botao-campo" data-tag="{{colaborador.nome}}" data-exemplo="Ana Silva" data-grupo="Identificação" data-descricao="Nome completo"><span class="nome-campo">Nome completo</span></button>'+
 '<button type="button" draggable="true" class="botao-campo" data-tag="{{personalizada.teste}}" data-exemplo="Valor especial" data-grupo="Personalizados" data-descricao="Tag de teste"><span class="nome-campo">Minha tag de teste</span></button></section></div></div>'+
'<input id="buscaCampo"><input id="grupoCampo"><div id="contadorCampos"></div><div id="descricaoCampo"></div>'+
'<button id="modoExemplo"></button><button id="modoTags"></button>'+
'<iframe id="previaModelo"></iframe><div id="cfSaveWarning"></div>'+
'<script>'+script.replace(/<\/script/gi,"<\\/script")+'</script></body></html>';
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--no-sandbox"]});
 const page=await browser.newPage({viewport:{width:1280,height:1100}});
 const failures=[];page.on("pageerror",e=>failures.push(e.message));
 try{
  await page.setContent(html);
  await page.locator('[data-cf-add="line"]').click();
  const line=page.locator(".cf-obj-line");
  assert.equal(await line.count(),1);
  const start=await line.evaluate(el=>({...el.cf}));
  // Clique na BORDA direita, como um usuário, sem depender de alça.
  let rect=await line.boundingBox();
  await page.mouse.move(rect.x+rect.width-4,rect.y+rect.height/2);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width+60,rect.y+rect.height/2,{steps:6});
  await page.mouse.up();
  const after=await line.evaluate(el=>({...el.cf}));
  assert(after.w>start.w+35,"Borda direita não alterou largura: "+start.w+" => "+after.w);
  // Reduz pela borda esquerda.
  rect=await line.boundingBox();
  await page.mouse.move(rect.x+3,rect.y+rect.height/2);
  await page.mouse.down();
  await page.mouse.move(rect.x+25,rect.y+rect.height/2,{steps:5});
  await page.mouse.up();
  const west=await line.evaluate(el=>({...el.cf}));
  assert(west.w<after.w,"Borda esquerda não reduziu largura.");
  assert(west.x>after.x,"Borda esquerda não alterou X.");
  // Move clicando na superfície central, em vez de no ícone.
  rect=await line.boundingBox();
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width/2+30,rect.y+rect.height/2+28,{steps:6});
  await page.mouse.up();
  const moved=await line.evaluate(el=>({...el.cf}));
  assert(moved.y>=west.y+25,"Movimento pelo corpo falhou.");
  assert.equal(await line.locator(".cf-resize-handle:visible").count(),8);
  // Perda de foco para BODY não pode impedir Delete no objeto selecionado.
  await page.evaluate(()=>document.body.focus());
  await page.keyboard.press("Delete");
  assert.equal(await page.locator(".cf-obj-line").count(),0,"Delete ignorado.");
  await page.keyboard.press("Control+z");
  assert.equal(await page.locator(".cf-obj-line").count(),1,"Desfazer ignorado.");
  const restored=page.locator(".cf-obj-line");
  const beforeKeys=await restored.evaluate(el=>({...el.cf}));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  const afterKeys=await restored.evaluate(el=>({...el.cf}));
  assert.equal(afterKeys.x,beforeKeys.x+1,"Seta direita não moveu 1 unidade.");
  assert.equal(afterKeys.y,beforeKeys.y+10,"Shift+seta não moveu 10 unidades.");
  await page.keyboard.press("Control+d");
  assert.equal(await page.locator(".cf-obj-line").count(),2,"Ctrl+D não duplicou.");
  await page.keyboard.press("Backspace");
  assert.equal(await page.locator(".cf-obj-line").count(),1,"Backspace não apagou cópia.");
  // Regression: ao selecionar a segunda célula de uma tabela, a barra
  // deve editar aquela célula, e não saltar silenciosamente para a primeira.
  await page.locator('[data-cf-add="table"]').click();
  const grade=page.locator(".cf-obj-table").last();
  await grade.dblclick();
  const celulas=grade.locator(".cf-edit-table td,.cf-edit-table th");
  await celulas.nth(0).evaluate(el=>el.textContent="Primeira célula");
  await celulas.nth(1).evaluate(el=>{
    el.textContent="Segunda célula";
    el.focus();
    const range=document.createRange();range.selectNodeContents(el);
    const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
    el.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));
  });
  await page.locator("#cfTextColor").fill("#2244cc");
  await page.locator("#cfTextColor").press("Tab");
  assert.match(await celulas.nth(1).innerHTML(),/color:/i,
    "A formatação deve ser aplicada à segunda célula em foco.");
  assert.doesNotMatch(await celulas.nth(0).innerHTML(),/color:/i,
    "A formatação foi aplicada na primeira célula por engano.");
  // Texto real selecionado: clicar duas vezes deve ativar e depois desativar.
  await page.locator('[data-cf-add="text"]').click();
  const textBox=page.locator(".cf-obj-text").last();
  await textBox.dblclick();
  const editable=textBox.locator(".cf-texto");
  await editable.evaluate(el=>{
    el.innerHTML="<p>Texto de homologação</p>";
    el.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText"}));
    const node=el.querySelector("p").firstChild;
    const selection=window.getSelection(),range=document.createRange();
    range.setStart(node,0);range.setEnd(node,5);
    selection.removeAllRanges();selection.addRange(range);
  });
  for(const command of ["bold","italic","underline","strikeThrough"]){
    const button=page.locator('[data-cf-format="'+command+'"]');
    await button.click();
    const on=await editable.evaluate((el,cmd)=>{
      const text=Array.from(el.querySelectorAll("*")).find(e=>e.textContent?.startsWith("Texto")&&e.children.length===0);
      const st=text?getComputedStyle(text):null;
      const selected=window.getSelection().toString();
      return {selected,html:el.innerHTML,active:document.queryCommandState(cmd),
       weight:st?.fontWeight,style:st?.fontStyle,decoration:st?.textDecorationLine};
    },command);
    assert.equal(on.selected,"Texto","Seleção foi perdida ao clicar "+command);
    assert.equal(on.active,true,"Comando não ligou: "+command+" "+on.html);
    assert.equal(await button.getAttribute("aria-pressed"),"true","Botão não marcou estado ligado: "+command);
    await button.click();
    const off=await editable.evaluate((el,cmd)=>({
      active:document.queryCommandState(cmd),html:el.innerHTML,selected:window.getSelection().toString()
    }),command);
    assert.equal(off.active,false,"Comando não desligou: "+command+" "+off.html);
    assert.equal(off.selected,"Texto","Seleção foi perdida no segundo clique de "+command);
    assert.equal(await button.getAttribute("aria-pressed"),"false","Botão não voltou ao estado desligado: "+command);
  }
  // Uma cor e um marca-texto precisam afetar só a palavra selecionada.
  await page.locator("#cfTextColor").fill("#cc2244");
  await page.locator("#cfHighlightColor").fill("#ffee00");
  // Em inputs de texto do fixture, change só dispara quando o foco sai.
  await page.locator("#cfHighlightColor").press("Tab");
  const colorHtml=await editable.innerHTML();
  assert.match(colorHtml,/color:/i,"Cor da fonte não gerou estilo HTML.");
  assert.match(colorHtml,/background-color:/i,"Marca-texto não gerou estilo HTML.");
  assert.equal(await editable.evaluate(()=>window.getSelection().toString()),"Texto",
    "Controles de cor perderam a seleção.");
  await page.waitForTimeout(180);
  assert.match(await page.locator("#previaModelo").getAttribute("srcdoc"),/background-color:/i,
    "Marca-texto não apareceu na prévia.");

  // Reproduz o caso relatado: estilos aninhados e borracha na mesma seleção.
  await page.locator('[data-cf-format="bold"]').click();
  await page.locator('[data-cf-format="italic"]').click();
  await page.locator('[data-cf-format="underline"]').click();
  await page.locator('[data-cf-format="strikeThrough"]').click();
  await page.locator("#cfFormatReset").click();
  const reset=await editable.evaluate(el=>({
    html:el.innerHTML,selected:window.getSelection().toString(),
    bold:document.queryCommandState("bold"),
    italic:document.queryCommandState("italic"),
    underline:document.queryCommandState("underline"),
    strike:document.queryCommandState("strikeThrough"),
    text:el.textContent
  }));
  assert.equal(reset.selected,"Texto","Borracha perdeu a seleção.");
  assert.equal(reset.text,"Texto de homologação","Borracha mudou o conteúdo do texto.");
  assert.equal(reset.bold||reset.italic||reset.underline||reset.strike,false,
    "Borracha manteve um formato de caractere ativo: "+reset.html);
  assert.doesNotMatch(reset.html,/background-color:|color:|<(strong|em|u|s|strike|b|i)([\\s>])/i,
    "Borracha deixou estilos herdados no trecho selecionado: "+reset.html);
  assert.equal(await page.locator('[data-cf-format="bold"]').getAttribute("aria-pressed"),"false");
  // Reposiciona o cursor como um usuário faria antes dos comandos de parágrafo.
  async function caretAtStart(){
    await editable.evaluate(el=>{
      const line=el.querySelector("p,div,li")||el;
      const r=document.createRange();r.selectNodeContents(line);r.collapse(true);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(r);
      el.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));
    });
  }
  for(const [kind,css] of [
    ["center","center"],["right","right"],["left","left"],["justify","justify"]
  ]){
    await caretAtStart();
    const button=page.locator('[data-cf-align="'+kind+'"]');
    await button.click();
    const alignment=await editable.evaluate(el=>{
      const p=el.querySelector("p,div,li")||el;
      return getComputedStyle(p).textAlign;
    });
    assert.equal(alignment,css,"Alinhamento "+kind+" não foi aplicado ao parágrafo: "+await editable.innerHTML());
    assert.equal(await button.getAttribute("aria-pressed"),"true","Botão não mostra alinhamento selecionado: "+kind);
  }
  await page.locator('[data-cf-align="justify"]').click();
  assert.equal(await editable.evaluate(el=>getComputedStyle(el.querySelector("p,div,li")||el).textAlign),"left",
    "Segundo clique em justificar deve restaurar o alinhamento à esquerda.");
  for(const type of ["ul","ol"]){
    await caretAtStart();
    const button=page.locator('[data-cf-list="'+type+'"]');
    await button.click();
    assert.equal(await editable.locator(type+">li").count(),1,
      "Lista "+type+" não foi inserida no editor.");
    assert.equal(await button.getAttribute("aria-pressed"),"true",
      "A lista "+type+" não marcou estado ativo.");
    await button.click();
    assert.equal(await editable.locator(type).count(),0,
      "Segundo clique deve retirar a lista "+type+".");
  }
  await caretAtStart();
  const indent=page.locator("#cfIndentMore");
  await indent.click();
  assert.equal(await editable.evaluate(el=>
    parseInt((el.querySelector("p,div,li")||el).style.marginLeft,10)),24,"Recuo +24px falhou.");
  await indent.click();
  assert.equal(await editable.evaluate(el=>
    parseInt((el.querySelector("p,div,li")||el).style.marginLeft,10)),48,"Segundo recuo falhou.");
  await page.locator("#cfIndentLess").click();
  assert.equal(await editable.evaluate(el=>
    parseInt((el.querySelector("p,div,li")||el).style.marginLeft,10)),24,"Redução do recuo falhou.");
  // Não basta mudar o canvas: o HTML usado na prévia também deve conservar os atributos.
  assert.match(await editable.innerHTML(),/margin-left:\s*24px/);
  // Salvar/reabrir após alternar não deve ressuscitar estilos desligados.
  const saved=await page.evaluate(()=>{window.CFCanvas.salvar();return document.getElementById("form:conteudo").value;});
  assert(saved.startsWith("CFCANVAS1\n"));

  // Regressão do papel timbrado: conteúdo real editável sobre uma imagem
  // que cobre a folha. Testamos a camada, o clique, a reabertura e o desbloqueio.
  const png="iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGPkCtjCwMDAxMDAwMDAAAAMKAESBnDZDAAAAABJRU5ErkJggg==";
  const txt=Buffer.from("<p>Contrato sobre fundo</p>").toString("base64");
  // Imagem comum já inserida: o bloqueio deve operar no objeto existente.
  const raw="CFCANVAS1\nT|35|40|530|130|"+txt+"\nI|0|0|642|907|image/png|"+png+"\n";
  const initial=raw=>html.replace("<script>","<script>document.getElementById('form:conteudo').value="+JSON.stringify(raw)+";");
  const folha=await browser.newPage({viewport:{width:1280,height:1100}});
  folha.on("pageerror",e=>failures.push(e.message));
  await folha.setContent(initial(raw));
  const imagem=folha.locator(".cf-obj-image");
  const botaoFundo=folha.locator("#cfAddBackground");
  assert.equal(await botaoFundo.isDisabled(),true);
  await imagem.click({position:{x:600,y:400}});
  assert.equal(await botaoFundo.isDisabled(),false);
  let abriuArquivo=false;
  folha.on("filechooser",()=>{abriuArquivo=true;});
  const geometria=await imagem.evaluate(el=>[el.cf.x,el.cf.y,el.cf.w,el.cf.h]);
  await botaoFundo.click();
  assert.equal(abriuArquivo,false,"Bloqueio abriu seletor de imagem.");
  const fundo=folha.locator(".cf-background");
  assert.equal(await fundo.count(),1);
  assert.equal(await imagem.count(),1);
  assert.equal(await botaoFundo.getAttribute("aria-pressed"),"true");
  assert.deepEqual(await fundo.evaluate(el=>[el.cf.x,el.cf.y,el.cf.w,el.cf.h]),geometria);
  assert.equal(await fundo.locator(".cf-resize-handle").first().isVisible(),false);
  assert.equal(await fundo.evaluate(el=>getComputedStyle(el).pointerEvents),"none");
  const caixa=folha.locator(".cf-obj-text").first();
  assert(Number(await caixa.evaluate(el=>getComputedStyle(el).zIndex))>Number(await fundo.evaluate(el=>getComputedStyle(el).zIndex)));
  const pos=await fundo.evaluate(el=>[el.cf.x,el.cf.y,el.cf.w,el.cf.h]);
  const folhaAntes=await folha.locator("#cfCanvas").boundingBox();
  await caixa.dblclick({position:{x:45,y:30}});
  assert.equal(await caixa.locator(".cf-texto").getAttribute("contenteditable"),"true","Duplo clique não iniciou a edição.");
  assert.equal((await folha.locator("#cfCanvas").boundingBox()).y,folhaAntes.y,"A seleção deslocou a folha.");
  await caixa.locator(".cf-texto").fill("Conteúdo digitado sobre o papel timbrado");
  await folha.locator("#cfCanvas").dblclick({position:{x:620,y:500}});
  assert.equal(await folha.locator(".cf-obj-text").count(),2,"Fundo bloqueou a criação de texto na folha.");
  assert.deepEqual(await fundo.evaluate(el=>[el.cf.x,el.cf.y,el.cf.w,el.cf.h]),pos);
  const indice=await fundo.evaluate(el=>String(Array.from(el.parentNode.children).indexOf(el)));
  await folha.locator("#cfLayers").selectOption(indice);
  assert.equal(await folha.locator("#cfUseBackground").isChecked(),true);
  assert.equal(await folha.locator("#cfX").isDisabled(),true);
  await botaoFundo.click();
  assert.equal(await folha.locator(".cf-background").count(),0);
  assert.equal(await folha.locator("#cfX").isDisabled(),false);
  await botaoFundo.click();
  await folha.locator("#cfFitBackground").click();
  assert.deepEqual(await folha.locator(".cf-background").evaluate(el=>[el.cf.x,el.cf.y,el.cf.w,el.cf.h]),[0,0,642,907]);
  const salvo=await folha.evaluate(()=>{window.CFCanvas.salvar();return document.getElementById("form:conteudo").value;});
  assert.match(salvo,/\|fundo\n/);
  await folha.waitForTimeout(180);
  assert.match(await folha.locator("#previaModelo").getAttribute("srcdoc"),/cf-background/);
  const reaberto=await browser.newPage();
  reaberto.on("pageerror",e=>failures.push(e.message));
  await reaberto.setContent(initial(salvo));
  assert.equal(await reaberto.locator(".cf-background").count(),1);
  assert.match(await reaberto.locator(".cf-obj-text").first().innerText(),/Conteúdo digitado/);
  assert.equal(await reaberto.locator(".cf-background").evaluate(el=>getComputedStyle(el).pointerEvents),"none");
  await reaberto.close();await folha.close();

  // Reutiliza CSS e JS reais com marcação representativa do PrimeFaces.
  // O servidor JSF não é iniciado neste teste; a integração HTTP é separada.
  const tema=fs.readFileSync("src/main/webapp/resources/js/tema.js","utf8");
  const ui=await browser.newPage({viewport:{width:1280,height:800},colorScheme:"light"});
  ui.on("pageerror",e=>failures.push(e.message));
  const mock='<!doctype html><html><head><style>'+css+'</style><script>'+tema+'</script></head><body class="cf-auth"><main class="cf-auth-shell"><aside class="cf-auth-brand">ContratoFácil</aside><section class="cf-auth-main"><div class="cf-auth-top"><button type="button" data-cf-theme-toggle="true"><span class="cf-theme-label"></span></button></div><div class="acesso"><section class="painel cf-auth-card"><h2>Entrar</h2><button class="ui-button botao-acesso" type="submit"><span class="ui-button-text">Entrar</span></button></section></div></section></main></body></html>';
  await ui.route("http://cf-test.local/**",route=>route.fulfill({contentType:"text/html",body:mock}));
  await ui.goto("http://cf-test.local/login");
  assert.equal(await ui.locator("html").getAttribute("data-cf-theme"),"light");
  const cor=await ui.locator(".botao-acesso").evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).color]);
  assert.deepEqual(cor,["rgb(23, 111, 169)","rgb(255, 255, 255)"]);
  await ui.locator("[data-cf-theme-toggle]").click();
  assert.equal(await ui.locator("html").getAttribute("data-cf-theme"),"dark");
  assert.equal(await ui.locator("[data-cf-theme-toggle]").getAttribute("aria-pressed"),"true");
  await ui.reload();
  assert.equal(await ui.locator("html").getAttribute("data-cf-theme"),"dark","Preferência perdida ao recarregar.");
  await ui.setViewportSize({width:390,height:844});
  assert(await ui.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),"Login móvel transbordou.");
  await ui.evaluate(()=>{
    document.body.className="cf-app";
    document.body.innerHTML='<main><section class="painel"><div class="campos"><div><label>Data</label><span class="ui-datepicker"><input class="ui-inputfield"><button class="ui-datepicker-trigger ui-button">D</button></span></div></div><div class="cf-canvas-stage"></div><section class="folha-a4">Documento</section></section></main>';
  });
  const input=await ui.locator(".ui-datepicker input").boundingBox();
  const trigger=await ui.locator(".ui-datepicker-trigger").boundingBox();
  assert(Math.abs(input.y-trigger.y)<2 && trigger.x>=input.x+input.width-2,"Calendário quebrou de linha.");
  assert.equal(await ui.locator(".cf-canvas-stage").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 255, 255)");
  assert.equal(await ui.locator(".folha-a4").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 255, 255)");
  await ui.close();
  console.log("UI: contraste, persistência do tema, largura móvel, calendário e folha branca verificados.");
  // Arrastar um campo real deve preservar o identificador original, inclusive
  // na reabertura e na prévia preenchida. A etiqueta não é enviada ao Java.
  const campos=await browser.newPage({viewport:{width:1280,height:1100}});
  campos.on("pageerror",e=>failures.push(e.message));
  await campos.setContent(initial("CFCANVAS1\nT|35|40|530|130|"+Buffer.from("<p>Nome: </p>").toString("base64")+"\n"));
  // O fixture antigo ficava abaixo da folha: ao rolar para o destino,
  // o botão saía do viewport antes de começar o drag. Reproduzimos o
  // painel fixo ao lado da folha para testar o mouse de ponta a ponta.
  await campos.addStyleTag({content:"#catalogoCampos{position:fixed;top:20px;right:16px;width:200px;z-index:100;background:white} #catalogoCampos .botao-campo{display:block;margin:8px}"});
  async function arrastarCampo(origem,destino,posicao){
    await destino.scrollIntoViewIfNeeded();
    const a=await origem.boundingBox(),b=await destino.boundingBox();
    assert(a&&b,"Origem ou destino invisível");
    await campos.mouse.move(a.x+a.width/2,a.y+a.height/2);
    await campos.mouse.down();
    await campos.mouse.move(a.x+a.width/2-15,a.y+a.height/2,{steps:4});
    await campos.mouse.move(b.x+posicao.x,b.y+posicao.y,{steps:18});
    await campos.mouse.move(b.x+posicao.x+1,b.y+posicao.y);
    await campos.mouse.up();
  }
  const nome=campos.locator('.botao-campo[data-tag="{{colaborador.nome}}"]');
  const edit=campos.locator(".cf-obj-text .cf-texto").first();
  await arrastarCampo(nome,edit,{x:90,y:25});
  assert.equal(await edit.locator(".cf-tag-chip").count(),1);
  assert.equal(await edit.locator(".cf-tag-chip").getAttribute("data-label"),"Nome completo");
  assert.equal(await edit.locator(".cf-tag-chip").getAttribute("data-cf-tag"),"{{colaborador.nome}}");
  const extra=campos.locator('.botao-campo[data-tag="{{personalizada.teste}}"]');
  await arrastarCampo(extra,campos.locator("#cfCanvas"),{x:180,y:440});
  assert.equal(await campos.locator(".cf-obj-text").count(),2);
  assert.equal(await campos.locator(".cf-tag-chip[data-cf-tag='{{personalizada.teste}}']").count(),1);
  await nome.click();
  assert.equal(await campos.locator(".cf-tag-chip").count(),3,"Clique deixou de inserir tag.");
  const registro=await campos.evaluate(()=>{window.CFCanvas.salvar();return document.getElementById("form:conteudo").value;});
  const decodificado=registro.split("\n").filter(l=>l.startsWith("T|")).map(l=>Buffer.from(l.split("|")[5],"base64").toString("utf8")).join(" ");
  assert.match(decodificado,/\{\{colaborador.nome\}\}/);
  assert.match(decodificado,/\{\{personalizada.teste\}\}/);
  assert.doesNotMatch(decodificado,/cf-tag-chip|data-cf-tag|cf-tag-key/);
  await campos.waitForTimeout(200);
  const previa=await campos.locator("#previaModelo").getAttribute("srcdoc");
  assert.match(previa,/Ana Silva/);assert.match(previa,/Valor especial/);
  await campos.setContent(initial(registro));
  assert.equal(await campos.locator(".cf-tag-chip").count(),3);
  // Seleção de uma etiqueta real por clique: deve manter a chave e o estilo.
  const primeira=campos.locator(".cf-obj-text .cf-texto").first();
  await primeira.dblclick({position:{x:35,y:20}});
  const etiqueta=primeira.locator(".cf-tag-chip").first();
  await etiqueta.click();
  assert.equal(await campos.evaluate(()=>getSelection().getRangeAt(0).cloneContents().querySelector(".cf-tag-chip")?.dataset.cfTag),"{{colaborador.nome}}","Clique não selecionou o campo inteiro.");
  await campos.locator("#cfFontFamily").selectOption("Georgia");
  await campos.locator("#cfFontSize").fill("18");
  await campos.locator("#cfFontSize").press("Tab");
  await campos.locator("#cfTextColor").fill("#336699");
  await campos.locator("#cfTextColor").press("Tab");
  await campos.locator("#cfHighlightColor").fill("#ffee00");
  await campos.locator("#cfHighlightColor").press("Tab");
  for(const comando of ["bold","italic","underline","strikeThrough"]){
    await campos.locator('[data-cf-format="'+comando+'"]').click();
  }
  const visual=await etiqueta.evaluate(el=>{
    const s=getComputedStyle(el);return {font:s.fontFamily,size:s.fontSize,color:s.color,bold:s.fontWeight,italic:s.fontStyle};
  });
  assert.match(visual.font,/Georgia/);assert.equal(visual.size,"24px");
  assert.equal(visual.color,"rgb(51, 102, 153)");assert.equal(visual.bold,"700");assert.equal(visual.italic,"italic");
  const formatado=await campos.evaluate(()=>{window.CFCanvas.salvar();return document.getElementById("form:conteudo").value;});
  const primeiroHtml=Buffer.from(formatado.split("\n").find(l=>l.startsWith("T|")).split("|")[5],"base64").toString("utf8");
  assert.match(primeiroHtml,/\{\{colaborador.nome\}\}/);assert.match(primeiroHtml,/font-family:\s*Georgia/i);
  assert.match(primeiroHtml,/font-size:\s*18pt/i);assert.match(primeiroHtml,/background-color:/i);
  assert.doesNotMatch(primeiroHtml,/cf-tag-chip|data-cf-tag/);
  await campos.waitForTimeout(200);
  assert.match(await campos.locator("#previaModelo").getAttribute("srcdoc"),/Ana Silva/);
  await campos.setContent(initial(formatado));
  assert.match(await campos.locator(".cf-tag-chip").first().evaluate(el=>getComputedStyle(el).fontFamily),/Georgia/);
  // Formatar texto + campo de uma vez. O campo deve continuar inteiro e dinâmico.
  await primeira.dblclick({position:{x:35,y:20}});
  await primeira.evaluate(el=>{el.focus();const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);el.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));});
  await campos.locator("#cfFontFamily").selectOption("Arial");
  assert.match(await etiqueta.evaluate(el=>getComputedStyle(el).fontFamily),/Arial/);
  await campos.locator("#cfFormatReset").click();
  assert.equal(await etiqueta.count(),1,"Limpar formato removeu a tag.");
  assert.equal(await etiqueta.getAttribute("data-cf-tag"),"{{colaborador.nome}}");
  await campos.close();
  // Estilos pendentes no cursor: cada botão é independente, inclusive
  // antes de digitar, e desligar negrito não deve apagar itálico.
  const combinacao=await browser.newPage({viewport:{width:1280,height:1100}});
  combinacao.on("pageerror",err=>failures.push(err.message));
  await combinacao.setContent(initial("CFCANVAS1\nT|35|40|530|130|"+Buffer.from("<p>Texto</p>").toString("base64")+"\n"));
  const caixaCombo=combinacao.locator(".cf-texto").first();
  await caixaCombo.dblclick({position:{x:25,y:20}});
  await combinacao.keyboard.press("End");
  const botaoCombo=c=>combinacao.locator('[data-cf-format="'+c+'"]');
  await botaoCombo("bold").click();
  await botaoCombo("italic").click();
  await botaoCombo("underline").click();
  assert.equal(await botaoCombo("bold").getAttribute("aria-pressed"),"true");
  assert.equal(await botaoCombo("italic").getAttribute("aria-pressed"),"true");
  assert.equal(await botaoCombo("underline").getAttribute("aria-pressed"),"true");
  await combinacao.keyboard.insertText(" combinado");
  const estilos=await caixaCombo.evaluate(el=>{
    const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);while(w.nextNode()){
      if(w.currentNode.textContent.includes("combinado")){const p=w.currentNode.parentElement,c=getComputedStyle(p);return [Number(c.fontWeight)>=600,c.fontStyle==="italic",!!p.closest("u")||c.textDecorationLine.includes("underline")];}
    }return [];
  });
  assert.deepEqual(estilos,[true,true,true]);
  await botaoCombo("bold").click();
  assert.equal(await botaoCombo("bold").getAttribute("aria-pressed"),"false");
  assert.equal(await botaoCombo("italic").getAttribute("aria-pressed"),"true");
  await combinacao.close();
  // Reproduz a captura do notebook: uma chave dividida por marcação antiga,
  // seguida de texto normal. A chave deve voltar a ser uma etiqueta inteira.
  const regressao=await browser.newPage({viewport:{width:1280,height:1100}});
  regressao.on("pageerror",e=>failures.push(e.message));
  const trecho="<p><strong>{{colaborador.</strong><span>nome}}</span> yuoi</p>";
  await regressao.setContent(initial("CFCANVAS1\nT|35|40|570|220|"+Buffer.from(trecho).toString("base64")+"\n"));
  const caixaTag=regressao.locator(".cf-texto"),chip=caixaTag.locator(".cf-tag-chip");
  assert.equal(await chip.count(),1,"Não recuperou tag fragmentada.");
  assert.equal(await chip.textContent(),"Nome completo");
  assert.doesNotMatch(await caixaTag.innerText(),/\{\{|colaborador\.nome/);
  await chip.click();
  const botao=regressao.locator('[data-cf-format="bold"]');
  for(let i=0;i<6;i++){
    const antes=await chip.evaluate(el=>Number(getComputedStyle(el).fontWeight)>=600);
    await botao.click();
    assert.equal(await chip.count(),1,"Comando perdeu a etiqueta.");
    assert.equal(await chip.evaluate(el=>Number(getComputedStyle(el).fontWeight)>=600),!antes,"Negrito não alternou na tag.");
    assert.equal(await chip.getAttribute("data-cf-tag"),"{{colaborador.nome}}");
    assert.doesNotMatch(await caixaTag.innerText(),/\{\{|[\uE000-\uF8FF]/);
  }
  // A digitação de uma chave conhecida também deve virar campo visual.
  await caixaTag.evaluate(el=>{el.focus();const r=document.createRange();r.selectNodeContents(el);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);});
  await regressao.keyboard.insertText(" {{colaborador.nome}}");
  assert.equal(await chip.count(),2,"Chave digitada não foi reconhecida.");
  await regressao.keyboard.insertText(" depois");
  assert.match(await caixaTag.innerText(),/depois/);
  const salvoTags=await regressao.evaluate(()=>{window.CFCanvas.salvar();return document.getElementById("form:conteudo").value;});
  const conteudoTags=Buffer.from(salvoTags.split("\n").find(l=>l.startsWith("T|")).split("|")[5],"base64").toString("utf8");
  assert.equal((conteudoTags.match(/\{\{colaborador.nome\}\}/g)||[]).length,2);
  assert.doesNotMatch(conteudoTags,/cf-tag-chip|[\uE000-\uF8FF]/);
  await regressao.waitForTimeout(200);
  assert.match(await regressao.locator("#previaModelo").getAttribute("srcdoc"),/Ana Silva/);
  await regressao.setContent(initial(salvoTags));
  assert.equal(await regressao.locator(".cf-tag-chip").count(),2);
  await regressao.close();
  console.log("Tags: recuperação de chave fragmentada, alternância repetida e digitação verificadas.");
  // Inspetor real do XHTML, sem o espaço reservado do layout anterior.
  const editorXhtml=fs.readFileSync("src/main/webapp/editar-modelo.xhtml","utf8");
  const camadaMarkup=editorXhtml.match(/<div class="cf-layer-bar">[\s\S]*?<\/details><\/div>/)[0];
  const propIds=["cfX","cfY","cfW","cfH","cfLineOrient","cfLineColor","cfLineWeight","cfTableStyle","cfTableHeader","cfSignRole","cfRemove","cfFront","cfBack","cfRowPlus","cfRowMinus","cfColPlus","cfColMinus"];
  let inspectorHtml=initial(raw);
  for(const id of propIds)inspectorHtml=inspectorHtml.replace('<input id="'+id+'" value="11">',"");
  inspectorHtml=inspectorHtml.replace(/<div class="cf-property-slot">[\s\S]*?<div class="cf-properties-empty">Selecione um objeto<\/div><\/div>/,camadaMarkup);
  inspectorHtml=inspectorHtml.replace('<button id="cfAddBackground">Fundo</button>',"").replace('<select id="cfLayers"></select><input id="cfUseBackground" type="checkbox"><button id="cfFitBackground">Ajustar fundo</button>',"");
  inspectorHtml=inspectorHtml.replace("<body>",'<body class="cf-app"><div class="cf-workspace">').replace("</body>","</div></body>");
  const painel=await browser.newPage({viewport:{width:1440,height:1100}});
  painel.on("pageerror",e=>failures.push(e.message));
  await painel.setContent(inspectorHtml);
  await painel.locator("#cfLayers").selectOption("1");
  const paginaAntes=await painel.locator("#cfCanvas").boundingBox();
  const inspector=painel.locator("#cfInspector");
  await inspector.locator("summary").click();
  assert.equal(await inspector.getAttribute("open"),"");
  assert.deepEqual(await painel.locator("#cfCanvas").boundingBox(),paginaAntes,"Inspetor deslocou a folha.");
  assert.equal(await painel.locator("#cfObjectKind").textContent(),"Imagem");
  await painel.locator("#cfX").fill("12");await painel.locator("#cfX").press("Tab");
  // Imagem do teste já ocupa a folha inteira, portanto X é limitado a zero.
  assert.equal(await painel.locator(".cf-obj-image").evaluate(el=>el.cf.x),0);
  await painel.keyboard.press("Escape");assert.equal(await inspector.getAttribute("open"),null);
  await painel.locator("#cfAddBackground").click();
  assert.equal(await painel.locator(".cf-background").count(),1);
  await inspector.locator("summary").click();
  assert.equal(await painel.locator("#cfX").isDisabled(),true);
  await painel.mouse.click(5,5);assert.equal(await inspector.getAttribute("open"),null);
  // Reproduz o fluxo do usuário: importar arquivo novo de verdade, sem
  // depender de uma imagem preexistente ou de um estado de seleção simulado.
  await painel.setContent(inspectorHtml.replace(JSON.stringify(raw),JSON.stringify("CFCANVAS1\nT|35|40|530|130|"+txt+"\n")));
  // Gera um PNG válido no próprio Chrome e passa pelo input de upload.
  const bytes=await painel.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=210;canvas.height=297;
    const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,210,297);
    ctx.fillStyle="#ddd";ctx.fillRect(0,0,40,50);return canvas.toDataURL().split(",")[1];
  });
  const antesUpload=await painel.locator(".cf-obj-image").count();
  await painel.locator("#cfImageFile").setInputFiles({name:"papel-timbrado.png",mimeType:"image/png",buffer:Buffer.from(bytes,"base64")});
  await painel.waitForFunction(n=>document.querySelectorAll(".cf-obj-image").length===n+1,antesUpload);
  const importada=painel.locator(".cf-obj-image").last(),bloquear=painel.locator("#cfAddBackground");
  assert.equal(await painel.locator("#cfCanvas").getAttribute("data-cf-editor-build"),"previa-v3");
  assert.equal(await importada.evaluate(el=>el.classList.contains("cf-selected")),true);
  assert.equal(await bloquear.isEnabled(),true,"Imagem importada deixou o botão de bloqueio indisponível.");
  assert.equal(await bloquear.getAttribute("aria-disabled"),"false");
  await inspector.locator("summary").click();
  await painel.locator("#cfW").fill("500");await painel.locator("#cfW").press("Tab");
  assert.equal(await importada.evaluate(el=>el.cf.w),500,"Propriedade largura não alterou o objeto.");
  await painel.locator("#cfH").fill("700");await painel.locator("#cfH").press("Tab");
  assert.equal(await importada.evaluate(el=>el.cf.h),700);
  await painel.keyboard.press("Escape");
  // Criar uma caixa de texto por cima e selecionar a imagem pelas camadas:
  // a seleção jamais deve elevar a imagem ou esconder a caixa de texto.
  await painel.locator('[data-cf-add="text"]').click();
  const textoNovo=painel.locator(".cf-obj-text").last();
  await painel.locator("#cfLayers").selectOption(await importada.evaluate(el=>String(Array.from(el.parentNode.children).indexOf(el))));
  assert.equal(await bloquear.isEnabled(),true);
  assert.equal(await importada.evaluate(el=>getComputedStyle(el).zIndex),"1");
  assert.equal(await textoNovo.evaluate(el=>getComputedStyle(el).zIndex),"1");
  assert(await textoNovo.evaluate((el)=>{
    const a=el.getBoundingClientRect();
    return document.elementFromPoint(a.left+30,a.top+30)?.closest(".cf-canvas-obj")===el;
  }),"A imagem selecionada cobriu o texto criado depois dela.");
  await bloquear.click();
  assert.equal(await importada.evaluate(el=>el.cf.background),true);
  assert.equal(await importada.evaluate(el=>getComputedStyle(el).pointerEvents),"none");
  await painel.mouse.click(5,5);
  assert.equal(await painel.locator(".cf-selected").count(),0,"Clique fora não removeu a seleção.");
  assert.equal(await painel.locator("#cfLayers").inputValue(),"");
  assert.equal(await bloquear.isDisabled(),true);
  await textoNovo.dblclick({position:{x:55,y:35}});
  await textoNovo.locator(".cf-texto").fill("Texto por cima do papel timbrado");
  assert.equal(await textoNovo.evaluate(el=>el.classList.contains("cf-editing")),true);
  await painel.mouse.click(5,5);
  assert.equal(await painel.locator(".cf-editing,.cf-selected").count(),0);
  assert.equal(await textoNovo.locator(".cf-texto").getAttribute("contenteditable"),"false");
  await textoNovo.click({position:{x:55,y:35}});
  assert.equal(await textoNovo.evaluate(el=>el.classList.contains("cf-selected")),true);
  assert.equal(await importada.evaluate(el=>el.cf.background),true);
  await painel.close();
  console.log("Inspetor: propriedades sob demanda sem deslocamento da folha.");
  // Reproduz a sobreposição do cabeçalho de ajuda sobre a barra de formatação.
  // Usa o markup XHTML real, CSS e JS de produção, sem depender do Tomcat.
  const xhtml=fs.readFileSync("src/main/webapp/editar-modelo.xhtml","utf8");
  const ajudaMarkup=xhtml.match(/<details class="cf-editor-help">[\s\S]*?<\/details>/)[0];
  const ajudaPage=await browser.newPage({viewport:{width:1280,height:900}});
  ajudaPage.on("pageerror",e=>failures.push(e.message));
  await ajudaPage.setContent(html.replace('<div class="cf-toolbar-sticky">','<div class="titulo"><div class="cf-editor-actions">'+ajudaMarkup+'</div></div><div class="cf-toolbar-sticky">'));
  await ajudaPage.addStyleTag({content:".cf-editor-actions{margin-left:auto;margin-right:20px}.cf-toolbar-sticky{min-height:100px}"});
  const ajuda=ajudaPage.locator(".cf-editor-help"),popover=ajuda.locator(".cf-help-popover");
  const posicaoFolha=await ajudaPage.locator("#cfCanvas").boundingBox();
  for(const tema of ["light","dark"]){
    await ajudaPage.evaluate(t=>{document.documentElement.dataset.cfTheme=t;},tema);
    await ajuda.locator("summary").click();
    assert.equal(await ajuda.getAttribute("open"),"");
    const a=await popover.boundingBox(),b=await ajudaPage.locator(".cf-toolbar-sticky").boundingBox();
    const x1=Math.max(a.x,b.x),x2=Math.min(a.x+a.width,b.x+b.width);
    const y1=Math.max(a.y,b.y),y2=Math.min(a.y+a.height,b.y+b.height);
    assert(x2>x1&&y2>y1,"O cenário precisa reproduzir a sobreposição.");
    assert(await ajudaPage.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest(".cf-help-popover"),{x:(x1+x2)/2,y:(y1+y2)/2}),"A barra de formatação encobriu a ajuda no tema "+tema);
    assert.deepEqual(await ajudaPage.locator("#cfCanvas").boundingBox(),posicaoFolha,"Abrir ajuda deslocou a folha.");
    await ajudaPage.keyboard.press("Escape");
    assert.equal(await ajuda.getAttribute("open"),null);
  }
  await ajuda.locator("summary").click();
  await ajudaPage.mouse.click(5,5);
  assert.equal(await ajuda.getAttribute("open"),null,"Clique fora deve fechar ajuda.");
  await ajudaPage.close();
  console.log("Ajuda: sobreposição, temas, posição da folha e fechamento aprovados.");
  console.log("Campos: arrastar, clique, etiquetas, prévia e reabertura aprovados.");
  assert.equal(failures.length,0,failures.join("; "));
  console.log("Chrome: mouse, 8 alças, Delete, Backspace, setas, Shift+setas, Ctrl+D e Ctrl+Z aprovados.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
