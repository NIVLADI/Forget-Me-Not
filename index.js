let base='http://127.0.0.1:8765';
let saved=null;
const button=document.createElement('button'); button.className='tm-save'; button.textContent='🪻'; button.type='button'; button.title='Сохранить момент'; button.setAttribute('aria-label','Сохранить выделенный момент'); button.hidden=true; document.body.append(button);
const dialog=document.createElement('dialog'); dialog.className='tm-dialog'; document.body.append(dialog);
function clearSelection(){saved=null;button.hidden=true;}
function capture(){
 if(dialog.open){button.hidden=true;return;}
 const s=window.getSelection();
 if(!s?.rangeCount||s.isCollapsed||!s.toString().trim()){clearSelection();return;}
 const r=s.getRangeAt(0);
 const element=n=>n.nodeType===Node.ELEMENT_NODE?n:n.parentElement;
 const a=element(r.startContainer)?.closest('.mes_text'),b=element(r.endContainer)?.closest('.mes_text');
 if(!a||a!==b){clearSelection();return;}
 saved={text:s.toString(),author:a.closest('.mes')?.querySelector('.name_text')?.textContent?.trim()||''};
 positionButton();
}
function positionButton(){
 const chat=document.querySelector('#chat');
 const rect=chat?.getBoundingClientRect();
 const composer=document.querySelector('#send_form')?.getBoundingClientRect();
 const bottom=Math.min(window.innerHeight-12,composer?.top ?? window.innerHeight-12);
 // Use the right gutter only when it is wide enough; otherwise reserve a row above the composer.
 if(rect && window.innerWidth-rect.right>=52){
  button.style.right=Math.max(8,window.innerWidth-rect.right-48)+'px';
  button.style.bottom=Math.max(12,window.innerHeight-bottom+8)+'px';
  button.classList.remove('tm-inline');
  if(button.parentElement!==document.body)document.body.append(button);
 }else{
  const form=document.querySelector('#send_form');
  if(!form?.parentElement){button.hidden=true;return;}
  button.classList.add('tm-inline');
  if(button.nextElementSibling!==form)form.before(button);
 }
 button.hidden=false;
}
document.addEventListener('selectionchange',capture);
window.addEventListener('resize',capture);
document.addEventListener('pointerup',e=>{if(!button.contains(e.target))capture();});
button.addEventListener('pointerdown',e=>e.preventDefault());
dialog.addEventListener('close',()=>{window.getSelection()?.removeAllRanges();clearSelection();});
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;}
function field(label,input){const wrap=el('label','tm-field');wrap.append(el('span','tm-label',label),input);return wrap;}
function action(text,cls=''){const b=el('button','menu_button tm-action '+cls,text);b.type='button';return b;}
async function topics(){const r=await fetch(base+'/topics');if(!r.ok)throw Error('Bridge недоступен ('+r.status+')');const d=await r.json();if(!Array.isArray(d))throw Error('Некорректный ответ Bridge');return d;}
function settings(){if(document.querySelector('#tm-settings'))return;const host=document.querySelector('#extensions_settings2')||document.querySelector('#extensions_settings');if(!host)return;const root=el('div','tm-settings');root.id='tm-settings';const drawer=el('div','inline-drawer');const toggle=el('div','inline-drawer-toggle inline-drawer-header');toggle.append(el('b','','🪻 Tavern Memories'),el('div','inline-drawer-icon fa-solid fa-circle-chevron-down down'));const content=el('div','inline-drawer-content');const status=el('div','tm-status','Подключение не проверено');const check=action('Проверить подключение');const list=el('div','tm-topic-list');const address=el('input','text_pole');address.value=base;address.readOnly=true;const help=el('p','tm-muted','Токен бота и ID группы хранятся в локальном Bridge, а не в браузере. Для регистрации тем запусти node bridge/server.mjs --register. Затем запусти node bridge/server.mjs.');check.onclick=async()=>{check.disabled=true;list.replaceChildren();status.textContent='Проверяем…';try{const data=await topics();status.textContent='Bridge подключён · тем: '+data.length;for(const t of data)list.append(el('div','tm-topic-item',t.name));}catch(e){status.textContent='Нет связи с Bridge. Проверь запуск и адрес Таверны.';}finally{check.disabled=false;}};content.append(field('Локальный Bridge',address),check,status,list,help);drawer.append(toggle,content);root.append(drawer);host.append(root);}
async function open(){if(!saved||dialog.open)return;const snapshot={...saved};dialog.replaceChildren();const header=el('header','tm-header');const heading=el('div','tm-heading');heading.append(el('span','tm-brand','🪻'),el('div','','Tavern Memories'));const x=action('×','tm-x');x.setAttribute('aria-label','Закрыть');x.onclick=()=>dialog.close();header.append(heading,x);const subtitle=el('p','tm-muted','Сохрани момент, который хочется перечитать.');const author=el('input','text_pole');author.value=snapshot.author;author.placeholder='Имя персонажа';const text=el('textarea','text_pole tm-excerpt');text.value=snapshot.text;text.rows=5;const topic=el('select','text_pole');topic.disabled=true;const placeholder=el('option','','Загрузка тем…');placeholder.value='';topic.append(placeholder);const note=el('textarea','text_pole');note.placeholder='Твоя заметка…';note.rows=2;const status=el('div','tm-status');status.setAttribute('role','status');const count=el('span','tm-muted tm-count');const send=action('Отправить в Telegram','tm-primary');const close=action('Отмена');close.onclick=()=>dialog.close();const footer=el('footer','tm-footer');footer.append(close,send);let ready=false;let busy=false;let sent=false;function refresh(){const length=[author.value?'✦ '+author.value:'✦ Tavern Memories',text.value,note.value?'Комментарий: '+note.value:''].filter(Boolean).join('\n\n').length;count.textContent=length+' / 4096';send.disabled=!ready||busy||sent||!topic.value||!text.value.trim()||length>4096;}for(const n of [author,text,note,topic])n.addEventListener('input',refresh);dialog.append(header,subtitle,field('Персонаж',author),field('Отрывок',text),count,field('Тема Telegram',topic),field('Комментарий · необязательно',note),status,footer);dialog.showModal();button.hidden=true;refresh();try{const data=await topics();if(!dialog.open||!dialog.contains(topic))return;topic.replaceChildren();const p=el('option','',data.length?'Выбери тему':'Нет зарегистрированных тем');p.value='';topic.append(p);for(const t of data){const o=el('option','',t.name);o.value=t.id;topic.append(o);}topic.disabled=!data.length;ready=!!data.length;status.textContent=ready?'':'Зарегистрируй темы в Bridge. Подробности в настройках расширения.';}catch(e){placeholder.textContent='Темы недоступны';status.textContent='Bridge не подключён. Открой настройки Tavern Memories в меню расширений.';}refresh();send.onclick=async()=>{busy=true;refresh();status.textContent='Отправляем…';try{const r=await fetch(base+'/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({topic:topic.value,text:text.value,author:author.value,note:note.value})});const d=await r.json();if(!r.ok)throw Error(d.error||'Ошибка отправки');sent=true;status.textContent='✓ Момент сохранён в Telegram';close.textContent='Готово';}catch(e){status.textContent=e.message;}finally{busy=false;refresh();}};}
button.onclick=open;
const observer=new MutationObserver(()=>{settings();for(const m of document.querySelectorAll('.mes')){if(m.querySelector('.tm-whole'))continue;const t=m.querySelector('.mes_text');if(!t)continue;const b=document.createElement('button');b.className='tm-whole';b.textContent='🪻';b.title='Сохранить сообщение';b.onclick=()=>{saved={text:t.innerText,author:m.querySelector('.name_text')?.textContent?.trim()||''};open();};m.append(b);}});observer.observe(document.body,{childList:true,subtree:true});

settings();
