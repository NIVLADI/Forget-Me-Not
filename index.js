const base='http://127.0.0.1:8765';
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
 // Use the left gutter only when it is wide enough; otherwise reserve a row above the composer.
 if(rect && rect.left>=52){
  button.style.left=Math.max(8,rect.left-48)+'px';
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
async function open(){if(!saved)return; dialog.replaceChildren(); const title=document.createElement('h3');title.textContent='🪻 Tavern Memories'; const text=document.createElement('textarea');text.value=saved.text;text.rows=8; const author=document.createElement('input');author.value=saved.author;author.placeholder='Персонаж';const topic=document.createElement('select');const note=document.createElement('textarea');note.placeholder='Комментарий (необязательно)';note.rows=2;const status=document.createElement('p');const send=document.createElement('button');send.textContent='Отправить в Telegram';send.disabled=true;const close=document.createElement('button');close.textContent='Отмена';close.onclick=()=>dialog.close();dialog.append(title,author,text,topic,note,status,send,close);dialog.showModal();button.hidden=true;try{const r=await fetch(base+'/topics');if(!r.ok)throw Error('Bridge недоступен');const data=await r.json();for(const t of data){const o=document.createElement('option');o.value=t.id;o.textContent=t.name;topic.append(o);}send.disabled=!data.length;status.textContent=data.length?'':'Сначала зарегистрируй темы в Bridge.';}catch(e){status.textContent='Запусти Bridge: '+e.message;}send.onclick=async()=>{send.disabled=true;try{const r=await fetch(base+'/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({topic:topic.value,text:text.value,author:author.value,note:note.value})});const d=await r.json();if(!r.ok)throw Error(d.error);status.textContent='Отправлено!';button.hidden=true;}catch(e){status.textContent=e.message;send.disabled=false;}};}
button.onclick=open;
const observer=new MutationObserver(()=>{for(const m of document.querySelectorAll('.mes')){if(m.querySelector('.tm-whole'))continue;const t=m.querySelector('.mes_text');if(!t)continue;const b=document.createElement('button');b.className='tm-whole';b.textContent='🪻';b.title='Сохранить сообщение';b.onclick=()=>{saved={text:t.innerText,author:m.querySelector('.name_text')?.textContent?.trim()||''};open();};m.append(b);}});observer.observe(document.body,{childList:true,subtree:true});
