"""Offline UI regression test. Run with Python, Playwright and Chromium."""
from playwright.sync_api import sync_playwright
import shutil,time,base64,json,re,os,struct,zlib
def large_png():
 width=height=1900
 pixels=b''.join(b'\0'+os.urandom(width*3) for _ in range(height))
 def chunk(kind,data):
  return struct.pack('!I',len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data))
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',width,height,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(pixels))+chunk(b'IEND',b'')
large_image=large_png()
reject=[]
updates=[]
html="""<meta charset=utf-8><div id=extensions_settings2></div>
<div id=chat><div class=mes mesid=0><span class=name_text>Wyatt</span>
<div class=mes_text><p>До <strong>А🪻<em>Б</em></strong></p><p>После</p></div></div></div><div id=send_form></div>"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which("chromium"))
 page=b.new_page(viewport={"width":390,"height":740})
 page.set_default_timeout(3500)
 errors=[];sent=[];fail=[];requests=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def mock(route):
  req=route.request
  if '/themes/' in req.url:
   return route.fulfill(path='themes/'+('mini/' if '/themes/mini/' in req.url else '')+req.url.split('/')[-1],content_type='image/svg+xml')
  if '/fonts/' in req.url:
   return route.fulfill(path='fonts/'+req.url.split('/')[-1],content_type='font/otf')
  if req.url in ("http://localhost:8000/", "http://vps.test/"):
   return route.fulfill(content_type="text/html",body=html)
  if req.url.startswith('http://vps.test/image'):
   small=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=')
   return route.fulfill(body=large_image if 'imageLarge' in req.url else small,content_type='image/png')
  assert req.url.startswith('https://api.telegram.org/bot123:FAKE_TEST/')
  requests.append(req.url)
  method=req.url.split('/')[-1]
  if method in ('sendPhoto','sendMediaGroup'):
   sent.append({'method':method,'body':req.post_data_buffer.decode('utf-8',errors='replace')})
   return route.fulfill(json={'ok':True,'result':[]},headers={'Access-Control-Allow-Origin':'*'})
  address=str(req.post_data_json.get("chat_id",0))
  cid=-10004 if address=='@public' else int(address)
  if method=="getChat" and cid==-12345:
   return route.fulfill(json={"ok":False,"error_code":400,"description":"Bad Request: chat not found"},headers={"Access-Control-Allow-Origin":"*"})
  kind={-23:'group',-10004:'channel',-10005:'channel',-10006:'channel',245:'private'}.get(cid,'supergroup')
  answer={"getMe":{"id":12,"username":"ExampleBot"},"getChat":{"is_forum":cid in [-10001,-10002],"id":cid,"type":kind},
   "getChatMember":{"status":"administrator","can_post_messages":cid!=-10006},
   "getUpdates":updates+[{"message":{"from":{"id":245,"is_bot":False},"message_id":100+i,"date":int(time.time())-300,"chat":{"id":-10002},"message_thread_id":i,"text":"/register@"+name+" Тема"}} for i,name in [(5,"ExampleBot"),(6,"OtherBot"),(9,"ExampleBot")]]}
  if method=="sendMessage":sent.append(req.post_data_json)
  result={"ok":not fail and not (method=="sendMessage" and len(sent) in reject),"result":answer.get(method,True)}
  route.fulfill(json=result,headers={"Access-Control-Allow-Origin":"*"})
 page.route("**/*",mock)
 loc=page.locator
 def boot(data, url="http://localhost:8000/"):
  page.goto(url)
  page.evaluate("""data=>{window.p={tavernMemories:{telegramOwners:{12:'245'},...data}};window.SillyTavern={getContext:()=>({name1:'Liana',name2:'Wyatt',chat:[{send_date:1}],timestampToMoment:()=>({isValid:()=>true,toDate:()=>new Date(2026,11,15),format:()=>'21:54'}),extensionSettings:p,saveSettingsDebounced(){}})}}""",data)
  page.add_style_tag(path="style.css")
  page.add_script_tag(path="index.js",type="module")
  loc('#tm-settings').wait_for()
  assert not loc('.tm-connection').evaluate('e=>e.open')
  loc('.tm-connection > summary').click()
 def select(fast=False):
  page.wait_for_function("() => !document.querySelector('.tm-dialog').children.length")
  page.evaluate("""()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('.mes_text strong'));getSelection().removeAllRanges();getSelection().addRange(r)}""")
  loc('.tm-save').click(delay=1100 if fast else 0)
  if fast:return
  loc('.tm-dialog[open]').wait_for()
 def press(t):page.get_by_role('button',name=t,exact=True).click()
 def setting(scope,name):
  row=loc(scope).get_by_text(name,exact=True)
  if scope=='.tm-dialog' and not row.is_visible() and loc('.tm-dialog .tm-format:not([open])').count():
   loc('.tm-dialog .tm-format summary').click()
  row.click()
 def connect():
  loc('input[type=password]').fill('123:FAKE_TEST')
  press('Подключить / проверить')
  loc('.tm-badge').get_by_text('@ExampleBot',exact=False).wait_for()
 def send():
  press('Отправить в TG')
  loc('.tm-dialog[open]').wait_for(state='hidden',timeout=7000)
  return sent.pop()

 boot({'chat':'-23','profiles':{'-23':'Test'},'chatTypes':{'-23':'group'}},'http://vps.test/')
 connect()
 page.on('dialog',lambda dialog:dialog.accept())
 page.evaluate("window.baseCtx=SillyTavern.getContext; SillyTavern.getContext=()=>({...baseCtx(),characterId:0,characters:[{avatar:'test.png'}],chatId:'images'})")
 page.evaluate("document.querySelector('.mes_text').insertAdjacentHTML('beforeend', '<img src=/image1.png><img src=/image2.png><img src=/image3.png>')")
 select()
 loc('.tm-pictures summary').click()
 checks=loc('.tm-picture input')
 assert checks.count()==3
 checks.nth(2).check();checks.nth(0).check();checks.nth(2).uncheck();checks.nth(2).check()
 assert loc('.tm-picture-number').all_text_contents()==['1','','2']

 loc('.tm-preview summary').click()
 page.wait_for_timeout(200)
 assert loc('.tm-attachment-preview img').count()==2
 assert loc('.tm-attachment-preview img').nth(0).get_attribute('src').endswith('image1.png')
 assert loc('.tm-format .tm-muted').count()>0
 loc('.tm-editor').fill('\n\nЦитата 🪻 майки.\n\n')
 press('Отправить в TG')
 loc('.tm-dialog[open]').wait_for(state='hidden')
 assert len(sent)==1 and sent[0]['method']=='sendMediaGroup'
 assert 'caption' in sent[0]['body'] and 'caption_entities' not in sent[0]['body']
 media=json.loads(re.search(r'name="media"\r\n\r\n([^\r]+)',sent[0]['body']).group(1))
 caption=media[0]['caption']
 assert media[0]['parse_mode']=='HTML'
 assert '<blockquote><b>Цитата 🪻 майки.</b></blockquote>' in caption,caption
 assert caption.startswith('<b>Wyatt</b>'),caption
 sent.clear()
 select()
 loc('.tm-pictures summary').click();checks.nth(1).check()
 assert loc('.tm-picture-sent:not([hidden])').count()==2
 note=loc('.tm-dialog textarea[placeholder="Твоя заметка…"]')
 note.fill('Личная заметка')
 setting('.tm-dialog','Постоянный комментарий')
 loc('.tm-dialog .tm-signature').fill('#личное')
 press('Картинка')
 press('Цитата')
 assert note.input_value()=='Личная заметка'
 assert loc('.tm-dialog .tm-signature').input_value()=='#личное'
 press('Картинка')
 assert not loc('.tm-names').is_visible()
 assert not loc('.tm-image-mode').is_visible()
 assert loc('.tm-dialog textarea:visible').count()==1
 assert loc('.tm-own-caption').is_visible()
 assert loc('.tm-picture-grid').is_visible()
 loc('.tm-preview summary').click()
 page.wait_for_timeout(200)
 assert loc('.tm-attachment-preview img').count()==1 and loc('.tm-bubble').count()==0
 press('Отправить картинки в TG')
 loc('.tm-dialog[open]').wait_for(state='hidden')
 assert len(sent)==1 and sent[0]['method']=='sendPhoto' and 'caption' not in sent[0]['body']
 sent.clear()
 select()
 loc('.tm-pictures summary').click()
 press('Картинка')
 assert loc('.tm-send').get_attribute('aria-disabled')=='true'
 press('Цитата')
 assert loc('.tm-names').is_visible()
 checks.nth(0).check()
 loc('.tm-dialog [contenteditable=true]').fill('Длинная цитата '*120)
 assert loc('.tm-send').get_attribute('aria-disabled')=='true'
 page.get_by_text('Подпись Telegram вмещает',exact=False).wait_for()
 loc('.tm-image-mode').select_option('separate')
 assert loc('.tm-send').get_attribute('aria-disabled')=='false'
 send()
 assert len(sent)==1 and sent[0]['method']=='sendPhoto' and 'caption' not in sent[0]['body']
 sent.clear()
 select(True)
 page.wait_for_timeout(4500)
 assert sent and all('method' not in x for x in sent)
 page.evaluate("for(let i=4;i<=20;i++){const img=new Image();img.src='/image'+i+'.png';document.querySelector('.mes_text').append(img)}")
 for start in [0,10]:
  select()
  press('Картинка')
  assert loc('.tm-picture input:checked').count()==0
  if start==0:
   press('Выбрать первые 10 картинок')
   assert checks.nth(10).is_disabled()
   checks.nth(0).uncheck()
   checks.nth(0).check()
  else:
   for i in range(10,20): checks.nth(i).check()
  assert loc('.tm-pictures summary').inner_text()=='Картинки · 10 / 20'
  assert loc('.tm-picture input:checked').count()==10
  if start==0:
   press('Снять выделение')
   assert loc('.tm-picture input:checked').count()==0
   press('Выбрать первые 10 картинок')
   assert loc('.tm-picture input:checked').count()==10
  sent.clear()
  press('Отправить картинки в TG')
  loc('.tm-dialog[open]').wait_for(state='hidden')
  assert len(sent)==1 and sent[0]['body'].count('attach://photo')==10
 sent.clear()
 page.evaluate("document.querySelector('.mes_text').insertAdjacentHTML('beforeend', '<img src=/image21.png width=200 height=200>')")
 page.add_style_tag(content='#chat {height:300px;overflow:auto} .mes_text {min-height:1200px}')
 page.locator('.mes_text img').last.hover()
 assert page.get_by_role('button',name='Отправить картинку в TG').is_visible()
 assert page.get_by_role('button',name='Отправить картинку в TG').evaluate("e=>e.parentElement.classList.contains('tm-image-action-host') && getComputedStyle(e).position==='absolute'")
 page.evaluate('''() => {let img=document.querySelector('.mes_text img:last-of-type');let el=document.createElement('button');el.id='imaginy-overlay';el.textContent='Imaginy';el.style.cssText='position:fixed;z-index:200;left:'+img.getBoundingClientRect().left+'px;top:'+img.getBoundingClientRect().top+'px;width:50px;height:40px';document.body.append(el)}''')
 loc('#imaginy-overlay').hover()
 assert page.get_by_role('button',name='Отправить картинку в TG').is_visible()
 loc('#imaginy-overlay').evaluate('e=>e.remove()')
 page.evaluate("document.querySelector('#chat').scrollTop=99999")
 page.wait_for_timeout(100)
 assert not page.get_by_role('button',name='Отправить картинку в TG').is_visible()
 page.evaluate("document.querySelector('#chat').scrollTop=0")
 page.locator('.mes_text img').last.hover()
 page.get_by_role('button',name='Отправить картинку в TG').click()
 loc('.tm-dialog[open]').wait_for()
 assert loc('.tm-modes button[aria-pressed=true]').inner_text()=='Картинка'
 assert loc('.tm-picture input:checked').count()==1
 assert not loc('.tm-names').is_visible()
 loc('.tm-own-caption').fill('Моя подпись')
 press('Отправить картинки в TG')
 loc('.tm-dialog[open]').wait_for(state='hidden')
 assert len(sent)==1 and sent[0]['method']=='sendPhoto'
 assert 'Моя подпись' in sent[0]['body'] and 'А🪻Б' not in sent[0]['body']
 select()
 press('Картинка')
 before=loc('.tm-picture').count()
 loc('.tm-picture img').first.evaluate('e=>e.dispatchEvent(new Event("error"))')
 press('Выбрать первые 10 картинок')
 assert loc('.tm-picture-number').all_text_contents()[:10]==[str(i+1) for i in range(10)]
 assert loc('.tm-picture input:checked').count()==10
 assert loc('.tm-picture').count()==before-1
 assert loc('.tm-pictures summary').inner_text().endswith('/ '+str(before-1))
 press('Отмена')
 sent.clear()
 select()
 loc('.tm-pictures summary').click();loc('.tm-picture input').first.check()
 loc('.tm-editor').fill('\u200b\n\n"Лисом — это еще комплимент, обычно меня здесь либо раздолбаем величают, либо местным дипломатом."\n\n')
 press('Отправить в TG')
 loc('.tm-dialog[open]').wait_for(state='hidden')
 assert len(sent)==1 and sent[0]['method']=='sendPhoto'
 assert 'name="parse_mode"\r\n\r\nHTML' in sent[0]['body']
 assert '<blockquote><b>&quot;Лисом — это еще комплимент, обычно меня здесь либо раздолбаем величают, либо местным дипломатом.&quot;</b></blockquote>' in sent[0]['body'],sent[0]['body'][:1200]
 sent.clear()
 page.evaluate("document.querySelector('.mes_text').insertAdjacentHTML('beforeend', '<img src=/imageLarge.png>')")
 select()
 loc('.tm-pictures summary').click()
 loc('.tm-picture input').first.check()
 loc('.tm-picture input').last.check()
 press('Отправить в TG')
 loc('.tm-dialog[open]').wait_for(state='hidden',timeout=20000)
 assert len(sent)==1 and sent[0]['method']=='sendMediaGroup'
 assert 'уменьшены картинки №2' in loc('.tm-delivered').last.inner_text()
 sent.clear()
 assert not errors,errors
 print('PASS: caption album, pictures only, preview, text restore, caption limit, separate, fast text only')
 b.close()
