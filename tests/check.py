"""Offline UI regression test. Run with Python, Playwright and Chromium."""
from playwright.sync_api import sync_playwright
import shutil
html="""<meta charset=utf-8><div id=extensions_settings2></div>
<div id=chat><div class=mes mesid=0><span class=name_text>Wyatt</span>
<div class=mes_text><p>До <strong>А🪻<em>Б</em></strong></p><p>После</p></div></div></div><div id=send_form></div>"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which("chromium"))
 page=b.new_page(viewport={"width":390,"height":740})
 page.set_default_timeout(3500)
 errors=[];sent=[];fail=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def mock(route):
  req=route.request
  if req.url=="http://localhost:8000/":
   return route.fulfill(content_type="text/html",body=html)
  assert req.url.startswith('https://api.telegram.org/bot123:FAKE_TEST/')
  method=req.url.split('/')[-1]
  answer={"getMe":{"id":12,"username":"ExampleBot"},"getChat":{"is_forum":True,"id":int(req.post_data_json.get("chat_id",0))},
   "getUpdates":[{"message":{"chat":{"id":-10002},"message_thread_id":i,"text":"/register@"+name+" Тема"}} for i,name in [(5,"ExampleBot"),(6,"OtherBot"),(9,"ExampleBot")]]}
  if method=="sendMessage":sent.append(req.post_data_json)
  result={"ok":not fail,"result":answer.get(method,True)}
  route.fulfill(json=result,headers={"Access-Control-Allow-Origin":"*"})
 page.route("**/*",mock)
 loc=page.locator
 def boot(data):
  page.goto("http://localhost:8000/")
  page.evaluate("""data=>{window.p={tavernMemories:data};window.SillyTavern={getContext:()=>({name1:'Liana',name2:'Wyatt',chat:[{send_date:1}],timestampToMoment:()=>({isValid:()=>true,toDate:()=>new Date(2026,11,15),format:()=>'21:54'}),extensionSettings:p,saveSettingsDebounced(){}})}}""",data)
  page.add_style_tag(path="style.css")
  page.add_script_tag(path="index.js",type="module")
  loc('#tm-settings').wait_for()
 def select():
  page.wait_for_function("() => !document.querySelector('dialog').children.length")
  page.evaluate("""()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('strong'));getSelection().removeAllRanges();getSelection().addRange(r)}""")
  loc('.tm-save').click()
  loc('dialog[open]').wait_for()
 def press(t):page.get_by_role('button',name=t,exact=True).click()
 def setting(scope,name):loc(scope).get_by_text(name,exact=True).click()
 def connect():
  loc('input[type=password]').fill('123:FAKE_TEST')
  press('Подключить / проверить')
  loc('.tm-badge').get_by_text('@ExampleBot',exact=False).wait_for()
 def send():
  press('Отправить в Telegram')
  press('Готово')
  return sent.pop()
 boot({'chat':'-10001','groups':{'12@-10001':[{'id':'5','name':'Old'}]},'last':{'key':'12@-10001','id':'5'},'remember':True,'persona':True,'date':True})
 connect()
 select()
 topic=loc('dialog select').last
 profile=loc('dialog .tm-profile')
 assert topic.input_value()=='5'
 y=loc('.tm-header').bounding_box()['y']
 setting('dialog','Добавлять номер сообщения')
 loc('dialog textarea').fill('Тест :з')
 loc('.tm-scroll').evaluate('e=>e.scrollTop=e.scrollHeight')
 assert loc('.tm-scroll').evaluate('e=>e.scrollTop')>0 and loc('.tm-header').bounding_box()['y']==y
 d=send()
 assert d['text']=='✦ Wyatt & Liana\n15 декабря 2026 г. • 21:54 • #0\n\nА🪻Б\n\n💌 Заметка\nТест :з',d
 def spans(d):
  raw=d['text'].encode('utf-16-le')
  return [(e['type'],raw[e['offset']*2:(e['offset']+e['length'])*2].decode('utf-16-le')) for e in d['entities']]
 assert spans(d)[2:]==[('blockquote','А🪻Б'),('bold','А🪻'),('bold','Б'),('italic','Б'),('bold','Заметка'),('italic','Тест :з')],spans(d)
 assert d['chat_id']=='-10001'
 press('＋ Создать')
 loc('input[placeholder="Мои истории"]').fill('Second')
 loc('input[placeholder="-100…"]').fill('-10002')
 press('Сохранить профиль')
 press('Получить темы')
 loc('#tm-settings select').last.select_option('9')
 assert loc('#tm-settings select').last.locator('option').count()==3
 press('Отправить тест в Telegram')
 page.get_by_text('Тест отправлен').wait_for()
 assert sent.pop()['message_thread_id']==9
 select()
 assert topic.input_value()=='' and profile.input_value()=='-10002'
 setting('dialog','Сохранить пост целиком')
 setting('dialog','Сохранять форматирование')
 topic.select_option('9')
 d=send()
 assert d['chat_id']=='-10002' and d['message_thread_id']==9
 assert d['text'].endswith('До А🪻Б\n\nПосле') and spans(d)[-1]==('blockquote','До А🪻Б\n\nПосле')
 assert '#0' in d['text'] and len(d['entities'])==3
 select()
 assert topic.input_value()=='9'
 profile.select_option('-10001')
 assert topic.input_value()=='5' and 'Old' in topic.inner_text()
 assert loc('.tm-editor').text_content()=='А🪻Б'
 d=send()
 assert d['chat_id']=='-10001' and d['message_thread_id']==5
 select()
 loc('.tm-editor').fill('x'*4097)
 assert loc('.tm-primary').is_disabled()
 press('Отмена')
 select()
 profile.select_option('-10002')
 topic.select_option('5')
 setting('dialog','Добавлять номер сообщения')
 fail.append(True)
 press('Отправить в Telegram')
 loc('dialog .tm-status').get_by_text('Нет подтверждения',exact=False).wait_for()
 press('Отмена')
 fail.clear()
 data=page.evaluate('p.tavernMemories')
 assert data['recent']['number'] and data['lastTopics']['12@-10002']=='9' and data['chat']=='-10001'
 assert 'FAKE_TEST' not in page.evaluate('JSON.stringify([p,localStorage,sessionStorage])')
 page.set_viewport_size({'width':1280,'height':820})
 boot(data)
 connect()
 select()
 assert topic.input_value()=='5'
 profile.select_option('-10002')
 assert topic.input_value()=='9'
 press('Отмена')
 press('Изменить')
 loc('input[placeholder="Мои истории"]').fill('Renamed')
 press('Сохранить профиль')
 page.get_by_text('✓ Подключено',exact=False).wait_for()
 assert 'Renamed' in loc('#tm-settings .tm-profile').inner_text()
 page.once('dialog',lambda dialog:dialog.accept())
 press('Удалить')
 assert loc('#tm-settings .tm-profile').input_value()=='-10002'
 press('Отключить')
 assert loc('input[type=password]').input_value()==''
 boot({})
 loc('input[placeholder="-100…"]').fill('-10002')
 connect()
 assert not errors,errors
 print('Chromium OK')
 b.close()
