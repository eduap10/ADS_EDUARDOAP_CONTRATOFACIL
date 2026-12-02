/* A preferência é visual e local ao navegador, não faz parte da sessão nem dos documentos. */
(function(){
 "use strict";
 const key="contratofacil.tema";
 const root=document.documentElement;
 let saved=null;
 try{saved=localStorage.getItem(key);}catch(e){}
 const media=window.matchMedia("(prefers-color-scheme: dark)");
 let dark=saved==="dark"||(saved!=="light"&&media.matches);
 function render(){
  root.dataset.cfTheme=dark?"dark":"light";
  document.querySelectorAll("[data-cf-theme-toggle]").forEach(btn=>{
   btn.setAttribute("aria-pressed",String(dark));
   btn.setAttribute("title",dark?"Ativar modo claro":"Ativar modo noturno");
   const label=btn.querySelector(".cf-theme-label");if(label)label.textContent=dark?"Modo claro":"Modo noturno";
   const icon=btn.querySelector(".pi");if(icon)icon.className="pi "+(dark?"pi-sun":"pi-moon");
  });
 }
 render();
 document.addEventListener("DOMContentLoaded",render);
 document.addEventListener("click",e=>{
  if(!e.target.closest("[data-cf-theme-toggle]"))return;
  dark=!dark;saved=dark?"dark":"light";
  try{localStorage.setItem(key,saved);}catch(err){}
  render();
 });
 media.addEventListener("change",e=>{if(saved!=="light"&&saved!=="dark"){dark=e.matches;render();}});
 window.addEventListener("storage",e=>{if(e.key===key){saved=e.newValue;dark=saved==="dark"||(saved!=="light"&&media.matches);render();}});
})();

/* A mesma ajuda e as mesmas notificações são usadas nas telas públicas e internas. */
document.addEventListener("pointerdown",e=>{
 document.querySelectorAll(".cf-editor-help[open]").forEach(el=>{if(!el.contains(e.target))el.open=false;});
});
document.addEventListener("keydown",e=>{
 if(e.key==="Escape")document.querySelectorAll(".cf-editor-help[open]").forEach(el=>{el.open=false;el.querySelector("summary")?.focus();});
});
// JSF possui INFO, WARN, ERROR e FATAL; operações concluídas usam INFO.
// Diferenciamos visualmente apenas as mensagens de confirmação, sem alterar seu conteúdo.
document.addEventListener("DOMContentLoaded",()=>{
 const marcar=()=>{
  document.querySelectorAll(".ui-growl .ui-growl-item-container").forEach(el=>{
   const t=el.querySelector(".ui-growl-title")?.textContent||"";
   if((el.classList.contains("ui-growl-info")||el.querySelector(".ui-growl-image-info"))&&/sucesso|\bsalv[oa]\b|\bexcluíd[oa]\b|\bcadastrad[oa]\b/i.test(t)&&! /não|erro|falha/i.test(t)){
    el.classList.add("cf-toast-success");
    const icon=el.querySelector(".ui-growl-image");
    if(icon&&!icon.classList.contains("pi-check-circle")){icon.classList.remove("ui-growl-image-info","pi-info-circle");icon.classList.add("pi","pi-check-circle");}
   }
  });
 };
 new MutationObserver(marcar).observe(document.body,{childList:true,subtree:true});
 marcar();
});
