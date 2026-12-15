"""Run from the root of the unpacked extension. All network traffic is mocked."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,shutil
html="""<meta charset=utf-8><div id=extensions_settings2></div>
<div id=chat><div class=mes mesid=0><span class=name_text>Wyatt</span>
<div class=mes_text><p>До <strong>А🪻<em>Б</em></strong></p><p>После</p></div></div></div><div id=send_form></div>"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which("chromium"))
 page=b.new_page(viewport={"width":390,"height":800})
 page.set_default_timeout(3500)
 errors=[];sent=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def mock(route):
  req=route.request
  if req.url=="http://localhost:8000/":
   return route.fulfill(content_type="text/html",body=html)
  method=req.url.split('/')[-1]
  answer={"getMe":{"id":12,"username":"ExampleBot"},"getChat":{"is_forum":True,"id":-10001},
   "getUpdates":[{"message":{"chat":{"id":-10001},"message_thread_id":i,"text":"/register@"+name+" Тема"}} for i,name in [(5,"ExampleBot"),(6,"OtherBot")]]}
  if method in ("send","sendMessage"):sent.append(req.post_data_json)
  result={"scope":"abc","topics":[{"name":"Тема","id":"5"}]} if method=="topics" else {"ok":True,"result":answer.get(method,True)}
  route.fulfill(json=result,headers={"Access-Control-Allow-Origin":"*"})
 page.route("**/*",mock)
 page.goto("http://localhost:8000/")
 page.evaluate("""()=>{window.p={};window.SillyTavern={getContext:()=>({name1:'Юля',name2:'Wyatt',chat:[{send_date:1}],timestampToMoment:()=>({isValid:()=>true,format:()=>'01.01.2020, 15:00'}),extensionSettings:p,saveSettingsDebounced(){}})}}""")
 page.add_style_tag(path="style.css")
 page.add_script_tag(path="index.js",type="module")
 loc=page.locator
 def select():
  page.evaluate("""()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('strong'));getSelection().removeAllRanges();getSelection().addRange(r)}""")
  loc('.tm-save').click()
  loc('dialog option[value="5"]').wait_for(state="attached")
 def press(t):page.get_by_role('button',name=t,exact=True).click()
 def setting(scope,name):loc(scope).get_by_text(name,exact=True).click()
 setting('#tm-settings','Добавлять дату и время')
 setting('#tm-settings','Запоминать последнюю выбранную тему')
 select()
 setting('dialog','Добавлять номер сообщения')
 setting('dialog','Сохранить пост целиком')
 assert 'После' in loc('.tm-editor').text_content()
 setting('dialog','Сохранить пост целиком')
 loc('dialog select').select_option('5')
 press('Отправить в Telegram')
 press('Готово')
 d=sent.pop()
 assert d['text']=='✦ Wyatt\n\n01.01.2020, 15:00\nСообщение #0\n\nА🪻Б',d
 assert [e['length'] for e in d['entities']]==[3,1,1]
 assert not page.evaluate('p.tavernMemories.number || false')
 select()
 assert loc('dialog select').input_value()=='5'
 loc('.tm-editor').fill('x'*4097)
 assert loc('.tm-primary').is_disabled()
 press('Отмена')
 loc('#tm-settings select').first.select_option('direct')
 loc('#tm-settings input[placeholder]').fill('-10001')
 loc('input[type=password]').fill('123:FAKE_TEST')
 press('Подключить / проверить')
 press('Получить темы')
 loc('#tm-settings select').last.select_option('5')
 assert loc('#tm-settings select').last.locator('option').count()==2
 assert not loc('input[type=password]').input_value()
 assert 'FAKE_TEST' not in page.evaluate('JSON.stringify([p,localStorage,sessionStorage])')
 press('Отправить тест в Telegram')
 page.get_by_text('Тест отправлен').wait_for()
 assert sent.pop()['message_thread_id']==5
 select()
 setting('dialog','Сохранить пост целиком')
 setting('dialog','Сохранять форматирование')
 loc('dialog select').select_option('5')
 press('Отправить в Telegram')
 press('Готово')
 d=sent.pop()
 assert d['text'].endswith('До А🪻Б\n\nПосле') and not d['entities'],d
 assert not errors,errors
 print('Chromium OK')
 b.close()
