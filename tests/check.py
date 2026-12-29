"""Offline UI regression test. Run with Python, Playwright and Chromium."""
from playwright.sync_api import sync_playwright
import shutil,time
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
   return route.fulfill(path='themes/'+req.url.split('/themes/')[-1].split('?')[0],content_type='image/svg+xml')
  if '/fonts/' in req.url:
   return route.fulfill(path='fonts/'+req.url.split('/')[-1],content_type='font/otf')
  if req.url in ("http://localhost:8000/", "http://vps.test/"):
   return route.fulfill(content_type="text/html",body=html)
  assert req.url.startswith('https://api.telegram.org/bot123:FAKE_TEST/')
  requests.append(req.url)
  method=req.url.split('/')[-1]
  address=str(req.post_data_json.get("chat_id",0))
  cid=-10004 if address=='@public' else int(address)
  if method=="getChat" and cid==-12345:
   return route.fulfill(json={"ok":False,"error_code":400,"description":"Bad Request: chat not found"},headers={"Access-Control-Allow-Origin":"*"})
  kind={-23:'group',-10004:'channel',-10005:'channel',-10006:'channel',245:'private'}.get(cid,'supergroup')
  answer={"getMe":{"id":12,"username":"ExampleBot"},"getChat":{"is_forum":cid in [-10001,-10002,-100123,-100124],"id":cid,"type":kind},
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
  loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
 def press(t):page.get_by_role('button',name=t,exact=True).click()
 def setting(scope,name):
  row=loc(scope).get_by_text(name,exact=True)
  if scope=='#tm-settings' and not row.is_visible() and loc('#tm-settings .tm-behavior:not([open])').count():
   loc('#tm-settings .tm-behavior summary').click()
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
 boot({'chat':'-12345','profiles':{'-12345':'Недоступный чат'}})
 page.evaluate("Object.defineProperty(navigator, 'clipboard', {value: undefined, configurable: true})")
 loc('input[type=password]').fill('123:FAKE_TEST')
 press('Подключить / проверить')
 loc('.tm-diagnostics textarea').wait_for()
 page.evaluate("document.execCommand = command => command === 'copy' && (window.copiedReport = document.activeElement.value, true)")
 press('Скопировать')
 page.get_by_text('Диагностика скопирована', exact=True).wait_for()
 assert page.evaluate('copiedReport')==loc('.tm-diagnostics textarea').input_value()
 page.evaluate("document.execCommand = () => false")
 press('Скопировать')
 page.get_by_text('Браузер заблокировал копирование', exact=False).wait_for()
 assert loc('.tm-diagnostics textarea').evaluate('e=>e.selectionStart===0 && e.selectionEnd===e.value.length')
 report=loc('.tm-diagnostics textarea').input_value()
 assert all(x in report for x in ('getChat','400','chat not found','ID с минусом'))
 assert all(x not in report for x in ('FAKE_TEST','-12345','https://'))
 boot({'chat':'-10001','groups':{'12@-10001':[{'id':'5','name':'Old'}]},'last':{'key':'12@-10001','id':'5'},'remember':True,'persona':True,'date':True})
 before=len(requests)
 press('Изменить')
 assert loc('input[type=password]').count()==0
 title=loc('input[placeholder="Мои истории"]')
 title.fill('   ')
 press('Сохранить профиль')
 page.get_by_text('Введите название профиля').wait_for()
 title.fill('БЕЗДНА')
 press('Сохранить профиль')
 page.get_by_text('✓ Профиль сохранён').wait_for()
 assert 'БЕЗДНА' in loc('#tm-settings .tm-profile').inner_text()
 press('Изменить')
 title.fill('Отмена правки')
 press('Отмена')
 assert len(requests)==before
 data=page.evaluate('p.tavernMemories')
 assert data['profiles']['-10001']=='БЕЗДНА'
 boot(data)
 assert 'БЕЗДНА' in loc('#tm-settings .tm-profile').inner_text()
 connect()
 select()
 topic=loc('.tm-dialog select').last
 profile=loc('.tm-dialog .tm-profile')
 assert topic.input_value()=='5'
 y=loc('.tm-header').bounding_box()['y']
 setting('.tm-dialog','Добавлять номер сообщения')
 loc('.tm-dialog textarea[placeholder="Твоя заметка…"]').fill('Тест :з')
 loc('.tm-scroll').evaluate('e=>e.scrollTop=e.scrollHeight')
 assert loc('.tm-scroll').evaluate('e=>e.scrollTop')>0 and loc('.tm-header').bounding_box()['y']==y
 d=send()
 assert d['text']=='Wyatt & Liana\n15 декабря 2026 г. • 21:54 • №0\n\nА🪻Б\n\n♡ Тест :з',d
 def spans(d):
  raw=d['text'].encode('utf-16-le')
  return [(e['type'],raw[e['offset']*2:(e['offset']+e['length'])*2].decode('utf-16-le')) for e in d['entities']]
 assert spans(d)[2:]==[('blockquote','А🪻Б'),('bold','А🪻'),('bold','Б'),('italic','Б')],spans(d)
 assert d['chat_id']=='-10001'
 select()
 loc('.tm-editor').fill('\n\nЦитата 🪻 майки.\n\n')
 d=send()
 assert ('blockquote','Цитата 🪻 майки.') in spans(d),spans(d)
 assert '\n\n\nЦитата' not in d['text'] and 'майки.\n\n\n' not in d['text'],d
 press('＋ Создать')
 loc('input[placeholder="Мои истории"]').fill('Second')
 loc('input[placeholder^="-100…"]').fill('-10002')
 press('Сохранить профиль')
 press('Подключить / проверить')
 press('Получить темы в TG')
 loc('#tm-settings .tm-connection select').last.select_option('9')
 assert loc('#tm-settings .tm-connection select').last.locator('option').count()==3
 press('Отправить тест в Telegram')
 page.get_by_text('Тест отправлен').wait_for()
 assert sent.pop()['message_thread_id']==9
 select()
 assert topic.input_value()=='' and profile.input_value()=='-10002'
 setting('.tm-dialog','Сохранить пост целиком')
 setting('.tm-dialog','Сохранять форматирование')
 loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
 topic.select_option('9')
 d=send()
 assert d['chat_id']=='-10002' and d['message_thread_id']==9
 assert d['text'].endswith('До А🪻Б\n\nПосле') and spans(d)[-1]==('blockquote','До А🪻Б\n\nПосле')
 assert '№0' in d['text'] and len(d['entities'])==3
 select()
 assert topic.input_value()=='9'
 profile.select_option('-10001')
 assert topic.input_value()=='5' and 'Old' in topic.inner_text()
 assert loc('.tm-editor').text_content()=='А🪻Б'
 d=send()
 assert d['chat_id']=='-10001' and d['message_thread_id']==5
 select()
 loc('.tm-editor').fill('x'*4097)
 loc('.tm-preview summary').click()
 loc('.tm-bubble').nth(1).wait_for()
 assert loc('.tm-bubble').count()==2
 assert loc('.tm-primary').is_enabled()
 before=len(sent)
 page.once('dialog',lambda d:d.dismiss())
 press('Разделить и отправить')
 assert len(sent)==before
 loc('.tm-editor').fill('x')
 prefix=len(loc('.tm-bubble').text_content())-1
 loc('.tm-editor').fill('🪻'*(4096-prefix))
 assert loc('.tm-count').text_content()=='4096 / 4096'
 assert loc('.tm-bubble').count()==1
 loc('.tm-editor').evaluate("""e=>{e.innerHTML='<em>'+ 'я'.repeat(4095)+'👩‍🌾'+'б'.repeat(125)+'</em>';e.dispatchEvent(new Event('input',{bubbles:true}))}""")
 setting('.tm-dialog','Сохранять форматирование')
 loc('.tm-dialog textarea[placeholder="Твоя заметка…"]').fill('<img src=x> Моя заметка')
 assert not loc('.tm-bubble img').count()
 expected=loc('.tm-bubble').all_text_contents()
 assert len(expected)==2 and max(map(len,expected))<=4096
 assert '👩‍🌾' in expected[1] and expected[1].endswith('Моя заметка')
 reject.append(before+2)
 page.once('dialog',lambda d:d.accept())
 press('Разделить и отправить')
 page.get_by_text('Подтверждено 1 из 2',exact=False).wait_for(timeout=7000)
 assert loc('.tm-dialog textarea[placeholder="Твоя заметка…"]').is_disabled()
 page.once('dialog',lambda d:d.accept())
 press('Продолжить с части 2')
 loc('.tm-dialog[open]').wait_for(state='hidden',timeout=7000)
 assert [x['text'] for x in sent[before:]]==[expected[0],expected[1],expected[1]]
 for item in sent[before:]:
  assert any(t=='italic' and len(v)>100 for t,v in spans(item))
  assert item['message_thread_id']==5
 select()
 profile.select_option('-10002')
 topic.select_option('5')
 setting('.tm-dialog','Добавлять номер сообщения')
 fail.append(True)
 press('Отправить в TG')
 loc('.tm-dialog .tm-status').get_by_text('Нет подтверждения',exact=False).wait_for()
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
 before=len(requests)
 title.press('Enter')
 page.get_by_text('✓ Профиль сохранён').wait_for()
 assert len(requests)==before
 assert 'Renamed' in loc('#tm-settings .tm-profile').inner_text()
 page.once('dialog',lambda dialog:dialog.accept())
 press('Удалить')
 assert loc('#tm-settings .tm-profile').input_value()=='-10002'
 press('Отключить')
 assert loc('input[type=password]').input_value()==''
 boot({})
 before=len(requests)
 title.fill('Первый')
 address=loc('input[placeholder^="-100…"]')
 address.fill('-10002')
 press('Сохранить профиль')
 press('＋ Создать')
 title.fill('ГЕИ')
 address.fill('-10003')
 press('Сохранить профиль')
 assert len(requests)==before
 data=page.evaluate('p.tavernMemories')
 assert data['profiles']=={'-10002':'Первый','-10003':'ГЕИ'}
 boot(data)
 assert loc('#tm-settings .tm-profile').input_value()=='-10003'
 press('Изменить')
 title.fill('ГЕИ 2')
 press('Сохранить профиль')
 assert len(requests)==before
 loc('#tm-settings .tm-profile').select_option('-10002')
 connect()
 select()
 assert loc('.tm-setup-only').is_visible() and not loc('.tm-dialog .tm-send').count()
 loc('.tm-setup-only .tm-x').click()
 loc('#tm-settings .tm-profile').select_option('-10003')
 page.once('dialog',lambda dialog:dialog.accept())
 press('Удалить')
 press('Получить темы в TG')
 loc('#tm-settings .tm-connection select').last.select_option('5')
 before=sum(u.endswith('/getUpdates') for u in requests)
 def create(address):
  press('＋ Создать')
  loc('input[placeholder^="-100…"]').fill(address)
  count=len(requests)
  press('Сохранить профиль')
  assert len(requests)==count
  press('Подключить / проверить')
 for address,cid in [('-23','-23'),('-10003','-10003'),('@public','-10004'),('-10005','-10005'),('245','245')]:
  create(address)
  page.get_by_text('✓ Подключено',exact=False).wait_for()
  assert loc('#tm-settings .tm-profile').input_value()==cid
  assert not loc('#tm-settings .tm-command').count()
  press('Отправить тест в Telegram')
  if cid in ('-10004','-10005'): press('Опубликовать')
  page.get_by_text('Тест отправлен').wait_for()
  d=sent.pop()
  assert d['chat_id']==cid and 'message_thread_id' not in d
  select()
  assert not topic.is_visible()
  profile.select_option('-10002')
  assert topic.is_visible() and loc('.tm-dialog .tm-primary').is_disabled()
  loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
  topic.select_option('9')
  profile.select_option(cid)
  assert not topic.is_visible()
  if cid in ('-10004','-10005'):
   press('Отправить в TG')
   press('Опубликовать')
   loc('.tm-dialog[open]').wait_for(state='hidden')
   d=sent.pop()
  else: d=send()
  assert d['chat_id']==cid and 'message_thread_id' not in d
 assert sum(u.endswith('/getUpdates') for u in requests)==before
 create('-10006')
 page.get_by_text('Дайте боту права',exact=False).wait_for()
 assert page.evaluate('p.tavernMemories.chatTypes["-10006"]')=='pending'
 loc('#tm-settings .tm-profile').select_option('245')
 boot(page.evaluate('p.tavernMemories'))
 connect()
 select()
 assert not topic.is_visible()
 profile.select_option('-23')
 assert send()['chat_id']=='-23'
 # Opt in only after a successful connection. An ordinary session leaves no token.
 assert 'botToken' not in page.evaluate('p.tavernMemories')
 assert loc('#tm-settings .tm-behavior input').count()==6
 assert loc('#tm-settings .tm-format input').count()==5
 press('Отключить')
 setting('#tm-settings','Запомнить токен в SillyTavern')
 fail.append(True)
 loc('input[type=password]').fill('123:FAKE_TEST')
 press('Подключить / проверить')
 page.get_by_text('Не удалось проверить бота',exact=False).wait_for()
 assert 'botToken' not in page.evaluate('p.tavernMemories')
 fail.clear()
 connect()
 saved=page.evaluate('p.tavernMemories')
 assert saved['autoConnect'] and saved['botToken']=='123:FAKE_TEST'
 assert 'FAKE_TEST' not in page.evaluate('JSON.stringify([localStorage,sessionStorage,p.tavernMemories.profiles])')
 count=len(requests)
 boot(saved)
 loc('.tm-badge').get_by_text('@ExampleBot',exact=False).wait_for()
 assert len(requests)==count+1 and requests[-1].endswith('/getMe')
 press('Отключить')
 data=page.evaluate('p.tavernMemories')
 assert data['botToken']==saved['botToken'] and not data['autoConnect']
 boot(data)
 assert loc('input[type=password]').input_value()==''
 press('Подключить / проверить')
 loc('.tm-badge').get_by_text('@ExampleBot',exact=False).wait_for()
 press('Удалить токен')
 data=page.evaluate('p.tavernMemories')
 assert data['profiles']==saved['profiles'] and 'botToken' not in data
 count=len(requests)
 boot(data)
 assert loc('input[type=password]').input_value()=='' and len(requests)==count
 # Restoring from the in-memory bin, replay suppression, and a fresh command.
 page.set_viewport_size({'width':390,'height':750})
 boot({'chat':'-10002','profiles':{'-10002':'A','-10001':'B'},'groups':{'12@-10001':[{'id':'9','name':'Other'}]},'remember':True})
 connect()
 def pull():
  press('Получить темы в TG')
  page.get_by_text('Тем в профиле ·',exact=False).wait_for()
 def active():
  return page.evaluate("p.tavernMemories.groups['12@-10002']")
 def remove(name):
  page.once('dialog',lambda dialog:dialog.accept())
  press('Удалить · '+name)
 def open_manager():
  loc('.tm-manager > summary').click()
 pull()
 open_manager()
 page.get_by_role('button',name='Переименовать · Тема',exact=True).nth(1).click()
 loc('.tm-edit input').fill('Локальное имя')
 press('Сохранить')
 press('Выше · Локальное имя')
 assert active()[0]=={'name':'Локальное имя','id':'9'}
 pull()
 assert active()[0]['name']=='Локальное имя'
 select()
 loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
 topic.select_option('9')
 send()
 press('Отключить')
 before=len(requests)
 open_manager()
 remove('Локальное имя')
 assert 'Локальное имя' not in page.evaluate('JSON.stringify(p)')
 assert '12@-10002' not in page.evaluate('p.tavernMemories.lastTopics')
 picker=loc('#tm-settings .tm-profile')
 picker.select_option('-10001')
 assert not loc('.tm-trash').count()
 picker.select_option('-10002')
 open_manager()
 loc('.tm-trash summary').click()
 press('Восстановить · Локальное имя')
 assert active()[0]['name']=='Локальное имя'
 remove('Локальное имя')
 assert len(requests)==before
 data=page.evaluate('p.tavernMemories')
 assert data['groups']['12@-10001'][0]['name']=='Other'
 boot(data)
 assert not loc('.tm-trash').count()
 connect()
 pull()
 assert [t['id'] for t in active()]==['5']
 updates.append({'message':{'chat':{'id':-10002},'message_thread_id':9,'from':{'id':245,'is_bot':False},'message_id':200,'date':int(time.time()),'text':'/register@ExampleBot Заново'}})
 pull()
 assert active()[-1]=={'name':'Заново','id':'9'}
 open_manager()
 remove('Заново')
 updates.append({'message':{'chat':{'id':-10002},'message_thread_id':9,'from':{'id':245,'is_bot':False},'message_id':201,'date':int(time.time()),'text':'/register@ExampleBot Другая'}})
 pull()
 assert active()[-1]['name']=='Другая' and not loc('.tm-trash').count()
 # Legacy settings without message IDs.
 boot({'chat':'-10002','profiles':{'-10002':'A'},'groups':{'12@-10002':[{'id':'9','name':'Old'}]}})
 open_manager()
 remove('Old')
 updates.clear()
 connect()
 pull()
 assert not active()
 updates.clear()
 boot({'telegramOwners':{},'chat':'-10002','profiles':{'-10002':'Group','246':'Other'},'chatTypes':{'246':'private'}})
 connect()
 assert not loc('.tm-command').count()
 select()
 assert loc('.tm-primary').is_disabled()
 press('Отмена')
 press('Привязать Telegram')
 command=loc('.tm-owner code').inner_text()
 assert command not in page.evaluate('JSON.stringify(p)')
 def start(uid):
  return {'message':{'chat':{'id':uid,'type':'private'},'from':{'id':uid,'is_bot':False},'text':command}}
 updates.append(start(245))
 updates[0]['message']['chat']['type']='group'
 press('Проверить привязку')
 page.get_by_text('Подтверждения пока нет',exact=False).wait_for()
 assert not page.evaluate('p.tavernMemories.telegramOwners')
 updates.append(start(245))
 page.once('dialog',lambda dialog:dialog.accept())
 press('Проверить привязку')
 loc('.tm-owner').get_by_text('ID 245',exact=False).wait_for()
 for i,extra in enumerate([{'from':{'id':246,'is_bot':False}}, {}, {'from':{'id':245,'is_bot':True}}, {'from':{'id':245,'is_bot':False},'sender_chat':{'id':-10002}}, {'from':{'id':245,'is_bot':False},'forward_origin':{'type':'user'}}]):
  updates.append({'message':{'chat':{'id':-10002},'message_thread_id':33,'message_id':300+i,'text':'/register@ExampleBot Чужая',**extra}})
 pull()
 assert [t['id'] for t in active()]==['5','9']
 select()
 profile.select_option('246')
 assert loc('.tm-primary').is_disabled()
 press('Отмена')
 page.once('dialog',lambda dialog:dialog.accept())
 press('Снять привязку')
 assert not page.evaluate('p.tavernMemories.telegramOwners')
 press('Привязать Telegram')
 assert command!=loc('.tm-owner code').inner_text()
 press('Проверить привязку')
 page.get_by_text('Подтверждения пока нет',exact=False).wait_for()
 assert not errors,errors
 assert not loc('.tm-http-warning').count()
 http='http://vps.test/'
 boot({'chat':'-23','profiles':{'-23':'Test'}},http)
 assert not page.evaluate('window.isSecureContext')
 loc('.tm-http-warning').wait_for()
 auto=page.get_by_label('Подключаться автоматически',exact=True)
 assert not auto.is_visible()
 setting('#tm-settings','Запомнить токен в SillyTavern')
 assert auto.is_visible() and auto.is_checked()
 connect()
 saved=page.evaluate('p.tavernMemories')
 assert saved['botToken']=='123:FAKE_TEST' and saved['autoConnect']
 count=len(requests)
 boot(saved,http)
 loc('.tm-badge').get_by_text('@ExampleBot',exact=False).wait_for()
 assert len(requests)==count+1 and requests[-1].endswith('/getMe')
 assert loc('.tm-http-warning').is_visible()
 press('Отключить')
 legacy=page.evaluate('p.tavernMemories')
 assert not legacy['autoConnect'] and legacy['botToken']==saved['botToken']
 count=len(requests)
 boot(legacy,http)
 assert len(requests)==count and not auto.is_checked()
 assert not loc('input[type=password]').input_value()
 auto.check()
 boot(page.evaluate('p.tavernMemories'),http)
 loc('.tm-badge').get_by_text('@ExampleBot',exact=False).wait_for()
 assert loc('.tm-http-warning').is_visible() and auto.is_checked()
 press('Удалить токен')
 assert 'botToken' not in page.evaluate('p.tavernMemories')
 assert not errors,errors
 boot({'chat':'-23','profiles':{'-23':'Test'}})
 connect()
 page.evaluate("""()=>{window.rings=0;window.AudioContext=class{state='running';createBuffer(){return {getChannelData:()=>new Float32Array(64000)}} createBufferSource(){return {connect(){},start(){rings++}}}}}""")
 page.evaluate("p.tavernMemories.theme='moon'")
 select()
 assert loc('.tm-dialog').get_attribute('data-theme')=='lilac'
 loc('.tm-x').click()
 for old,new in [('diary','poppy'),('standard','poppy'),('peony','sakura')]:
  page.evaluate('t=>p.tavernMemories.theme=t',old)
  select()
  assert loc('.tm-dialog').get_attribute('data-theme')==new
  loc('.tm-x').click()
 for w,name in [(320,'lilac'),(390,'iris'),(390,'poppy'),(320,'sakura'),(390,'lycoris'),(390,'dandelion'),(430,'lily'),(390,'forgetmenot'),(700,'sakura')]:
  page.set_viewport_size({'width':w,'height':650})
  if not loc('.tm-appearance').evaluate('e=>e.open'): loc('.tm-appearance summary').click()
  loc('.tm-theme').select_option(name)
  assert loc('.tm-wordmark').get_attribute('data-theme')==name
  assert 'header/'+name+'.svg' in loc('.tm-bouquet').evaluate("e=>getComputedStyle(e).backgroundImage")
  assert 'selection/'+name+'.svg' in loc('.tm-save').evaluate("e=>getComputedStyle(e,'::before').backgroundImage")
  select()
  page.wait_for_function("()=>document.querySelector('.tm-dialog').dataset.theme===p.tavernMemories.theme")
  assert loc('.tm-heading').evaluate("e=>Math.abs(e.getBoundingClientRect().left+e.offsetWidth/2-innerWidth/2)<2")
  assert loc(".tm-emblem").count()==0
  assert loc('.tm-header').bounding_box()['height']<=170
  assert loc('.tm-header').evaluate("""e=>{let l=getComputedStyle(e,'::before'),r=getComputedStyle(e,'::after');return l.top==='0px'&&l.top===r.top&&l.width===r.width&&e.scrollWidth<=e.clientWidth}""")
  assert loc('.tm-modes button[aria-pressed=true]').evaluate("e=>getComputedStyle(e).borderTopWidth==='2px' && getComputedStyle(e).borderTopStyle==='solid'")
  assert loc('.tm-send').evaluate("e=>getComputedStyle(e).borderTopStyle==='solid'")
  color=loc('.tm-send').evaluate("e=>getComputedStyle(e).backgroundColor")
  assert loc('.tm-modes button[aria-pressed=true]').evaluate("e=>{let a=getComputedStyle(e),b=getComputedStyle(document.querySelector('.tm-send'));return a.backgroundColor===b.backgroundColor && a.borderTopColor===b.borderTopColor && a.boxShadow===b.boxShadow && a.opacity===b.opacity && a.filter===b.filter && a.textShadow===b.textShadow && a.backdropFilter===b.backdropFilter && a.fontSize===b.fontSize && a.borderRadius===b.borderRadius}")
  loc('.tm-modes button').nth(1).click()
  assert loc('.tm-modes button[aria-pressed=true]').evaluate("(e,color)=>getComputedStyle(e).backgroundColor===color",color)
  loc('.tm-modes button').nth(0).click()
  loc('.tm-editor').fill('')
  assert loc('.tm-send').is_disabled() and '🚫' in loc('.tm-send').inner_text()
  assert loc('.tm-send').evaluate("e=>getComputedStyle(e).borderTopStyle==='dashed'")
  assert color!=loc('.tm-send').evaluate("e=>getComputedStyle(e).backgroundColor")
  loc('.tm-scroll').evaluate('e=>e.scrollTop=e.scrollHeight')
  loc('.tm-x').click()
 page.set_viewport_size({'width':390,'height':740})
 select()
 send()
 assert page.evaluate('rings')==1
 if not loc('.tm-behavior').evaluate('e=>e.open'): loc('.tm-behavior summary').click()
 loc('.tm-volume input').fill('0')
 press('Прослушать')
 assert page.evaluate('rings')==1
 loc('.tm-volume input').fill('45')
 press('Прослушать')
 assert page.evaluate('rings')==2
 setting('#tm-settings','Звук успешной отправки')
 assert not loc('#tm-settings').get_by_text('Анимация',exact=True).count()
 select()
 assert not loc('.tm-animated').count()
 send()
 assert page.evaluate('rings')==2
 assert not errors,errors
 boot({'chat':'-10002','profiles':{'-10002':'Forest'},'groups':{'12@-10002':[{'id':'5','name':'A'},{'id':'9','name':'B'}]},'theme':'forest'})
 page.set_viewport_size({'width':320,'height':650})
 connect()
 select()
 loc('.tm-editor').fill('Новая цитата')
 loc('.tm-dialog textarea[placeholder="Твоя заметка…"]').fill('Моя заметка')
 loc('.tm-preview summary').click()
 press('Настройки 🪻 Forget Me Not 🪻')
 settings='.tm-settings-page'
 assert loc(settings+' .tm-shared').count()==1
 assert loc(settings).evaluate('s=>s.scrollWidth<=s.clientWidth')
 assert not loc(settings+' .tm-account').is_visible()
 assert not loc(settings+' .tm-connection').is_visible()
 assert loc('#tm-settings .tm-connection').count()==0
 assert loc(settings+' .tm-format').evaluate("e=>getComputedStyle(e).borderTopStyle==='solid' && getComputedStyle(e).borderTopWidth==='1px'")
 loc(settings+' .tm-appearance summary').click()
 loc(settings+' .tm-theme').select_option('iris')
 loc(settings+' .tm-format summary').click()
 setting(settings,'Добавлять имя персоны')
 press('← К цитате')
 assert loc('.tm-dialog').get_attribute('data-theme')=='iris'
 assert 'Liana' in loc('.tm-bubble').inner_text()
 loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
 topic.select_option('9')
 press('Настройки 🪻 Forget Me Not 🪻')
 page.keyboard.press('Escape')
 assert topic.input_value()=='9' and 'Forest' in profile.inner_text()
 assert loc('.tm-editor').inner_text()=='Новая цитата' and loc('.tm-dialog textarea[placeholder="Твоя заметка…"]').input_value()=='Моя заметка'
 press('Настройки 🪻 Forget Me Not 🪻')
 loc('.tm-x').click()
 assert topic.input_value()=='9'
 result=send()
 assert result['message_thread_id']==9 and result['text'].endswith('Моя заметка')
 assert loc('#tm-settings .tm-theme').input_value()=='iris'
 assert loc('#tm-settings .tm-connection').is_visible()
 assert not errors,errors
 # Switching the settings connection must not overwrite the last quote destination.
 boot({'chat':'-23','profiles':{'-23':'One','-10002':'Two'},'chatTypes':{'-23':'group','-10002':'forum'},'groups':{'12@-10002':[{'id':'9','name':'B'}]},'theme':'moon'})
 page.add_style_tag(content='.menu_button {background:#132836 !important;color:#132836 !important;opacity:.3 !important;filter:brightness(.7) !important;text-shadow:0 0 7px white !important;backdrop-filter:blur(8px) !important}')
 connect()
 select()
 assert loc('.tm-modes button[aria-pressed=true]').evaluate("e=>{let s=getComputedStyle(e);return s.opacity==='1'&&s.filter==='none'&&s.textShadow==='none'&&s.backdropFilter==='none'}")
 profile.select_option('-10002')
 assert loc('.tm-send').is_disabled()
 page.get_by_text('Выбери тему Telegram для отправки.').wait_for()
 loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
 topic.select_option('9')
 assert loc('.tm-send').evaluate("e=>getComputedStyle(e).backgroundColor!=='rgb(19, 40, 54)' && getComputedStyle(e).opacity==='1'")
 assert send()['chat_id']=='-10002'
 select()
 assert profile.input_value()=='-10002' and topic.input_value()=='9'
 press('Отмена')
 data=page.evaluate('p.tavernMemories')
 data['chat']='-23'
 boot(data)
 connect()
 select()
 assert profile.input_value()=='-10002' and topic.input_value()=='9'
 press('Отмена')
 setting('#tm-settings','Запоминать последнюю выбранную тему в TG')
 select()
 assert profile.input_value()=='-10002' and topic.input_value()==''
 press('Отмена')
 assert not errors,errors
 boot({'chat':'-23','profiles':{'-23':'Test'},'persona':True,'date':True,'number':True})
 page.set_viewport_size({'width':350,'height':750})
 connect()
 loc('.tm-templates summary').click()
 assert loc('.tm-shared').evaluate('e=>e.nextElementSibling.classList.contains("tm-templates") && e.parentElement.lastElementChild.classList.contains("tm-settings-actions") && e.children[0].classList.contains("tm-account") && e.children[1].classList.contains("tm-connection") && e.children[2].classList.contains("tm-appearance") && e.children[3].classList.contains("tm-behavior") && e.children[4].classList.contains("tm-options")')
 assert loc('.tm-templates .tm-trow').count()==4
 assert not loc('.tm-templates').get_by_text('Копия',exact=True).count()
 for view in loc('.tm-view').all():
  view.click()
  assert loc('.tm-example:visible').count()==1 and all(name in loc('.tm-example:visible').inner_text() for name in ('Theo','Liana'))
  assert loc('.tm-templates select').input_value()=='classic'
 press('＋ Создать шаблон')
 loc('.tm-templates select').select_option('classic')
 loc('.tm-templates input').fill('Секрет')
 design=loc('.tm-design')
 def chip(name):design.get_by_text(name,exact=True).click()
 def fmt(label):loc('.tm-tbar').get_by_role('button',name=label,exact=True).click()
 chip('Отрывок')
 fmt('Сворачиваемая цитата')
 assert design.locator('.tm-f-expandable_blockquote').count()==1
 design.locator('[data-slot=note]').click()
 fmt('Спойлер')
 fmt('Отменить действие')
 assert not design.locator('.tm-f-spoiler').count()
 fmt('Повторить действие')
 assert design.locator('.tm-f-spoiler').count()
 chip('Бот')
 fmt('Подчёркнутый')
 fmt('Зачёркнутый')
 page.once('dialog',lambda d:d.accept('https://example.com/'))
 fmt('Ссылка')
 assert design.locator('.tm-f-text_link.tm-f-underline.tm-f-strikethrough').count()
 assert loc('.tm-templates').evaluate('e=>e.scrollWidth<=e.clientWidth')
 press('Сохранить шаблон')
 picker=loc('.tm-templates select')
 assert picker.locator('option').count()==5
 picker.select_option(label='Секрет')
 custom=picker.input_value()
 data=page.evaluate('p.tavernMemories')
 boot(data)
 connect()
 select()
 menu=loc('.tm-dialog .tm-template')
 assert menu.input_value()==custom
 loc('.tm-dialog textarea[placeholder="Твоя заметка…"]').fill('Тайна')
 loc('.tm-preview summary').click()
 loc('.tm-bubble .tm-f-spoiler').first.wait_for()
 for ident in ['book','moon','romance','classic',custom]:
  loc('.tm-dialog .tm-format:not([open]) summary').click() if loc('.tm-dialog .tm-format:not([open])').count() else None
  menu.select_option(ident)
  assert 'Тайна' in loc('.tm-bubble').inner_text() and 'А🪻Б' in loc('.tm-bubble').inner_text()
 press('Настройки 🪻 Forget Me Not 🪻')
 assert not loc('.tm-dialog .tm-templates').count()
 press('← К цитате')
 assert menu.input_value()==custom
 result=send()
 assert {e['type'] for e in result['entities']} >= {'spoiler','italic','expandable_blockquote','text_link','underline','strikethrough','bold'}
 assert next(e for e in result['entities'] if e['type']=='text_link')['url']=='https://example.com/'
 loc('.tm-templates summary').click()
 loc('.tm-templates').get_by_text('Изменить',exact=True).click()
 loc('.tm-templates input').fill('Новое имя')
 press('Сохранить шаблон')
 page.once('dialog',lambda d:d.accept())
 loc('.tm-templates').get_by_text('Удалить',exact=True).click()
 assert picker.input_value()=='classic'
 press('＋ Создать шаблон')
 loc('.tm-templates input').fill('С нуля')
 chip('Отрывок')
 fmt('Блок кода')
 assert design.locator('.tm-f-pre').count()==1
 fmt('Очистить форматирование')
 assert not design.locator('.tm-f-pre').count()
 fmt('Моноширинный')
 design.press('Control+End')
 design.press('Enter')
 page.keyboard.insert_text('Запись ')
 fmt('Вставить · Номер')
 assert 'Запись' in loc('.tm-sample').inner_text() and '179' in loc('.tm-sample').inner_text()
 press('Сохранить шаблон')
 assert picker.locator('option').count()==5
 assert not errors,errors
 loc('.tm-templates .tm-trow').last.get_by_text('Изменить').click()
 chip('Отрывок')
 page.once('dialog',lambda d:d.accept('https://example.org/a'))
 fmt('Ссылка')
 press('Сохранить шаблон')
 select()
 loc('.tm-dialog .tm-format:not([open]) summary').click() if loc('.tm-dialog .tm-format:not([open])').count() else None
 menu.select_option(label='С нуля')
 loc('.tm-editor').fill('л'*4800)
 loc('.tm-dialog textarea[placeholder="Твоя заметка…"]').fill('Не входит')
 assert loc('.tm-dialog').get_by_text('Комментарий не отправится',exact=False).is_visible()
 before=len(sent)
 page.once('dialog',lambda d:d.accept())
 press('Разделить и отправить')
 loc('.tm-dialog[open]').wait_for(state='hidden',timeout=7000)
 assert len(sent)==before+2
 for d in sent[before:]:
  assert len(d['text'])<=4096 and any(e.get('url')=='https://example.org/a' for e in d['entities'])
 press('＋ Создать шаблон')
 design.press('Control+Home')
 page.keyboard.insert_text('Текст')
 def highlight(a,b):
  design.evaluate("""(e,[a,b])=>{let node=e.firstChild;while(node.nodeType!==3)node=node.firstChild;const r=new Range();r.setStart(node,a);r.setEnd(node,b);const s=getSelection();s.removeAllRanges();s.addRange(r)}""",[a,b])
 highlight(0,5)
 fmt('Жирный')
 highlight(1,4)
 fmt('Курсив')
 assert design.locator('.tm-f-italic.tm-f-bold').inner_text()=='екс'
 assert not errors,errors
 loc('.tm-templates').get_by_text('Отмена',exact=True).click()
 picker.select_option(label='С нуля')
 original=page.evaluate('p.tavernMemories')
 page.once('dialog',lambda d:d.dismiss())
 press('Сбросить все шаблоны')
 assert page.evaluate('p.tavernMemories')==original
 page.once('dialog',lambda d:d.accept())
 press('Сбросить все шаблоны')
 assert picker.input_value()=='classic' and picker.locator('option').count()==4
 assert page.evaluate('p.tavernMemories')==dict(original,templates=[],defaultTemplate='classic')
 assert not errors,errors
 def story(chat,persona='Liana',group=None):
  page.evaluate("""([id,name,group])=>{window.baseCtx??=SillyTavern.getContext; SillyTavern.getContext=()=>({...baseCtx(), characterId:0,characters:[{avatar:'wyatt.png'}],chatId:id,groupId:group,name1:name})}""",[chat,persona,group])
 boot({'chat':'-10002','profiles':{'-10002':'Forest','-23':'Other'},'chatTypes':{'-10002':'forum','-23':'group'},'groups':{'12@-10002':[{'id':'5','name':'A'},{'id':'9','name':'B'}]},'theme':'forest'})
 page.set_viewport_size({'width':350,'height':750})
 connect()
 story('plot1')
 select()
 assert not profile.input_value()
 profile.select_option('-10002')
 loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
 topic.select_option('9')
 loc('.tm-dialog .tm-format:not([open]) summary').click() if loc('.tm-dialog .tm-format:not([open])').count() else None
 menu.select_option('moon')
 setting('.tm-dialog','Добавлять имя персоны')
 note=loc('.tm-dialog textarea[placeholder="Твоя заметка…"]')
 sig=loc('.tm-dialog .tm-signature')
 assert not sig.is_visible()
 note.fill('Один раз')
 setting('.tm-dialog','Постоянный комментарий')
 sig.fill('#сюжет1 🌿')
 loc('.tm-dialog .tm-preview summary').click()
 loc('.tm-dialog .tm-bubble').wait_for()
 expected=loc('.tm-dialog .tm-bubble').text_content()
 assert expected.endswith('\n\n#сюжет1 🌿') and 'Один раз' in expected
 assert loc('.tm-dialog .tm-count').text_content()==str(len(expected))+' / 4096'
 press('Настройки 🪻 Forget Me Not 🪻')
 press('← К цитате')
 assert topic.input_value()=='9'
 assert send()['text']==expected
 story('plot2')
 select()
 assert not profile.input_value() and not sig.is_visible() and not sig.input_value()
 assert menu.input_value()=='classic'
 profile.select_option('-23')
 loc('.tm-dialog .tm-format:not([open]) summary').click() if loc('.tm-dialog .tm-format:not([open])').count() else None
 menu.select_option('book')
 setting('.tm-dialog','Постоянный комментарий')
 sig.fill('#сюжет2')
 assert send()['text'].endswith('\n\n#сюжет2')
 saved=page.evaluate('p.tavernMemories')
 assert 'Один раз' not in str(saved)
 boot(saved)
 connect()
 story('plot1','Alice')
 select()
 assert profile.input_value()=='-10002' and topic.input_value()=='9' and menu.input_value()=='moon'
 assert not note.input_value() and sig.input_value()=='#сюжет1 🌿'
 assert loc('.tm-dialog [data-option=persona] input').is_checked()
 setting('.tm-dialog','Постоянный комментарий')
 warnings=[]
 def cancel_repeat(d):
  warnings.append(d.message)
  d.dismiss()
 before=len(sent)
 page.once('dialog',cancel_repeat)
 press('Отправить в TG')
 assert len(sent)==before and 'уже отправлялся' in warnings[0]
 page.once('dialog',lambda d:d.accept())
 assert '#сюжет1' not in send()['text']
 select()
 assert not sig.is_visible()
 setting('.tm-dialog','Постоянный комментарий')
 assert sig.input_value()=='#сюжет1 🌿'
 sig.fill('#изменено')
 press('Отмена')
 select()
 assert sig.input_value()=='#изменено'
 press('Отмена')
 story('plot1',group='group1')
 select()
 assert not sig.input_value()
 press('Отмена')
 story('plot2')
 select()
 assert profile.input_value()=='-23' and menu.input_value()=='book' and sig.input_value()=='#сюжет2'
 press('Отмена')
 assert not errors,errors
 story('plot1')
 select()
 topic.select_option('5')
 assert str(send()['message_thread_id'])=='5'
 assert len(page.evaluate('p.tavernMemories.sentQuotes'))==3
 saved=page.evaluate('p.tavernMemories')
 saved['sentQuotes']=[str(i) for i in range(100)]
 boot(saved)
 assert page.evaluate('p.tavernMemories.sentQuotes')==[str(i) for i in range(90,100)]
 connect()
 story('new')
 before=len(sent)
 select(True)
 loc('.tm-dialog[open] .tm-send').wait_for()
 assert len(sent)==before
 press('Отмена')
 story('plot1')
 page.evaluate('()=>{const shell=document.createElement("section");document.body.prepend(shell);shell.append(document.querySelector("#chat"),document.querySelector("#send_form"));shell.id="sheld"}')
 page.add_style_tag(content="#sheld {display:flex;flex-direction:column;height:90vh} #chat {flex:1;overflow:auto} #chat:after {content:'';display:block;height:1400px} #send_form{height:80px}")
 chat_box=loc('#chat').bounding_box()
 select(True)
 loc('.tm-abort').wait_for()
 assert not loc('.tm-dialog').evaluate('d=>d.matches(":modal")')
 assert loc('.tm-dialog').bounding_box()['height']<110
 assert len(sent)==before and 'Forest' in loc('.tm-dialog .tm-status').inner_text()
 assert loc('#chat').bounding_box()['height']>200
 assert loc('#chat').bounding_box()==chat_box
 assert loc('#chat').evaluate('e=>Math.abs(e.getBoundingClientRect().bottom-document.querySelector(".tm-fast").getBoundingClientRect().bottom)<10')
 page.mouse.move(70,100)
 page.mouse.wheel(0,200)
 page.wait_for_function("document.querySelector('#chat').scrollTop > 0",timeout=1700)
 press('Отменить')
 page.wait_for_timeout(3150)
 assert len(sent)==before
 select(True)
 loc('.tm-delivered').wait_for(timeout=6000)
 assert len(sent)==before+1
 assert str(sent[-1]['message_thread_id'])=='5' and sent[-1]['text'].endswith('#изменено')
 assert len(page.evaluate('p.tavernMemories.sentQuotes'))==10
 setting('#tm-settings','Давать 3 секунды на отмену быстрой отправки')
 assert page.evaluate('p.tavernMemories.quickDelay')==False
 page.once('dialog',cancel_repeat)
 select(True)
 loc('.tm-dialog[open] .tm-send').wait_for()
 assert len(sent)==before+1 and len(warnings)==2
 press('Отмена')
 assert not errors,errors
 # Reproduce a phone layout with a chat panel stacked above ordinary fixed controls.
 boot({})
 page.set_viewport_size({'width':390,'height':800})
 page.add_style_tag(content="""#chat{position:fixed;inset:0 0 140px;background:#223;z-index:3000}
 #send_form{position:fixed;inset:auto 0 0;height:140px}""")
 page.evaluate("""()=>{const p=document.querySelector('.mes_text p'), r=document.createRange();
 r.setStart(p.firstChild,1);r.setEnd(p.querySelector('em').firstChild,1);
 getSelection().removeAllRanges();getSelection().addRange(r)}""")
 loc('.tm-save').wait_for()
 assert loc('.tm-save').evaluate("""e=>{const r=e.getBoundingClientRect();
 return r.left>=0 && r.right<=innerWidth && r.top>0 && r.bottom<=660 &&
 document.elementFromPoint(r.left+22,r.top+22)===e}"""),'flower obscured'
 loc('.tm-save').click()
 loc('.tm-dialog[open]').wait_for()
 press('Отмена')
 assert not errors,errors
 boot({'chat':'-10002','profiles':{'-10002':'БЕЗДНА'},'chatTypes':{'-10002':'forum'},'groups':{'12@-10002':[{'id':'9','name':'Сад'}]},'theme':'lilac','quickDelay':False,'persona':True})
 page.set_viewport_size({'width':350,'height':750})
 connect()
 assert loc('.tm-owner').evaluate('e=>e.closest(".tm-shared").firstElementChild.contains(e)')
 story('custom')
 select()
 assert not loc('.tm-dialog .tm-format').evaluate('e=>e.open')
 assert profile.inner_text().strip()=='БЕЗДНА' and topic.locator('option').last.inner_text()=='Сад'
 names=loc('.tm-dialog .tm-names input')
 assert names.first.bounding_box()['y']==names.last.bounding_box()['y']
 before=len(sent)
 loc('.tm-send').click(force=True)
 assert topic.get_attribute('aria-invalid')=='true' and len(sent)==before
 loc('.tm-dialog .tm-telegram:not([open]) summary').click() if loc('.tm-dialog .tm-telegram:not([open])').count() else None
 topic.select_option('9')
 assert topic.get_attribute('aria-invalid') is None
 names.first.fill('Уайатт')
 names.last.fill('Лиана')
 assert 'Уайатт & Лиана' in send()['text']
 boot(page.evaluate('p.tavernMemories'))
 connect()
 story('custom')
 select()
 assert names.first.input_value()=='Уайатт' and names.last.input_value()=='Лиана'
 press('Отмена')
 story('other')
 select()
 assert names.first.input_value()=='Wyatt' and names.last.input_value()=='Liana'
 press('Отмена')
 story('custom')
 page.once('dialog',lambda d:d.accept())
 select(True)
 loc('.tm-delivered').wait_for()
 assert 'Уайатт & Лиана' in sent[-1]['text']
 story('custom')
 select()
 note=loc('.tm-dialog textarea[placeholder="Твоя заметка…"]')
 note.fill('Сохранить заметку')
 press('Сброс настроек чата')
 press('Вернуть исходные имена')
 assert names.first.input_value()=='Wyatt' and names.last.input_value()=='Liana'
 assert topic.input_value()=='9'
 names.first.fill('Новое имя')
 before=page.evaluate('p.tavernMemories.stories')
 press('Сброс настроек чата')
 page.once('dialog',lambda d:d.accept())
 press('Сбросить настройки этого чата')
 assert names.first.input_value()=='Wyatt' and topic.input_value()==''
 assert note.input_value()=='Сохранить заметку'
 assert page.evaluate('p.tavernMemories.stories')=={k:v for k,v in before.items() if not k.endswith('"custom"]')}
 press('Отмена')
 assert not errors,errors
 boot({'chat':'-23','profiles':{'-23':'Test'},'persona':True,'date':True,'number':True})
 assert not loc('#tm-settings .tm-format').evaluate('e=>e.open')
 assert loc('.tm-volume input').input_value()=='100'
 loc('.tm-behavior summary').click()
 loc('.tm-volume input').fill('37')
 assert page.evaluate('p.tavernMemories.volume')==37
 boot(page.evaluate('p.tavernMemories'))
 assert loc('.tm-volume input').input_value()=='37'
 connect()
 select()
 edit=loc('.tm-editor')
 note=loc('.tm-dialog textarea[placeholder="Твоя заметка…"]')
 height=lambda n:n.bounding_box()['height']
 h=height(edit)
 nh=height(note)
 assert h<65 and nh<65,(h,nh)
 note.fill('строка\nвторая\nтретья')
 assert height(note)>nh*1.5
 note.fill('Память')
 edit.fill('Один\nДва\nТри\nЧетыре\nПять\nШесть\nСемь')
 assert height(edit)<h*4 and edit.evaluate('e=>e.scrollHeight>e.clientHeight')
 box=edit.bounding_box()
 page.mouse.move(box['x']+box['width']-4,box['y']+box['height']-4)
 page.mouse.down()
 page.mouse.move(box['x']+box['width']-4,box['y']+box['height']+72,steps=6)
 page.mouse.up()
 assert height(edit)>box['height']+35,(height(edit),box)
 edit.fill('Сцена')
 loc('.tm-dialog .tm-format:not([open]) summary').click() if loc('.tm-dialog .tm-format:not([open])').count() else None
 loc('.tm-dialog .tm-template').select_option('moon')
 result=send()
 assert result['text']=='☽  Wyatt  ⟡  Liana  ☾\n\nСцена\n15 декабря 2026 г. ꙳ 21:54 ꙳ №0\n⊹ ࣪ ˖ ────────── ⊹ ࣪ ˖\n\n✧₊⁺ Память',result
 boot({'chat':'-23','profiles':{'-23':'Test'},'character':False,'persona':False})
 connect()
 select()
 loc('.tm-preview summary').click()
 for ident in ['book','moon','romance','classic']:
  loc('.tm-dialog .tm-format:not([open]) summary').click() if loc('.tm-dialog .tm-format:not([open])').count() else None
  loc('.tm-dialog .tm-template').select_option(ident)
  t=loc('.tm-bubble').text_content()
  assert 'А🪻Б' in t and not any(k in t for k in ['⟡','P.S.','Заметка','№','Личная запись','На полях','✧₊⁺','Кому:','От:','REC']), (ident,t)
 press('Отмена')
 assert not errors,errors

 before=len(sent)
 boot({'telegramOwners':{}})
 w=loc('.tm-wizard')
 def hit(label):w.get_by_role('button',name=label,exact=True).click()
 press('Начать настройку')
 w.locator('input[type=password]').fill('123:FAKE_TEST')
 hit('Подключить бота')
 code=w.locator('code').inner_text()
 updates.append({'message':{'from':{'id':245,'is_bot':False},'chat':{'type':'private','id':245},'text':code}})
 page.once('dialog',lambda d:d.accept())
 hit('Проверить привязку')
 hit('Далее')
 assert not w.get_by_text('Завершить подключение').count()
 hit('🗂 Группа с темами')
 w.locator('input').nth(1).fill('https://t.me/c/123/5/42')
 w.locator('input').last.fill('Rose')
 hit('Проверить подключение')
 hit('Отправить тест')
 w.get_by_text('✓ Тест отправлен').wait_for()
 test=sent.pop()
 assert test['text']=='🪻 Forget Me Not 🪻\nСоединение установлено!\n\nSome moments deserve forever'
 assert test['entities']==[dict(type='italic',offset=len(test['text'].split('Some')[0].encode('utf-16-le'))//2,length=28)]
 hit('Назад')
 assert 'Группа с темами  ✓' in w.text_content()
 hit('Завершить подключение')
 assert 'ШАГ 5 ИЗ 5' in w.text_content()
 hit('Завершить настройку')
 assert page.evaluate('p.tavernMemories.groups["12@-100123"][0].id')=='5'
 press('＋ Добавить тему по ссылке')
 w.locator('input').first.fill('https://t.me/c/124/5/42')
 w.locator('input').last.fill('Other')
 hit('Добавить тему')
 w.get_by_text('Ссылка относится к другой группе.').wait_for()
 w.locator('input').first.fill('https://t.me/c/123/42?thread=5')
 hit('Добавить тему')
 w.get_by_text('Эта тема уже добавлена.').wait_for()
 w.locator('input').first.fill('https://t.me/c/123/42')
 hit('Добавить тему')
 w.get_by_text('В ссылке нет номера темы',exact=False).last.wait_for()
 hit('Закрыть')
 press('＋ Добавить профиль')
 hit('📢 Канал')
 w.locator('input').last.fill('@public')
 hit('Проверить подключение')
 hit('Далее')
 hit('Завершить настройку')
 assert len(sent)==before and not errors and len(page.evaluate('p.tavernMemories.profiles'))==2
 data=page.evaluate('p.tavernMemories')
 boot(data)
 assert not w.is_visible()
 assert page.evaluate('p.tavernMemories.groups')==data['groups']
 assert page.evaluate('p.tavernMemories.profiles')==data['profiles']
 connect()
 press('＋ Добавить профиль')
 assert w.locator('button').filter(has_text='✓').count()==2
 hit('💬 Обычная группа')
 w.locator('summary').last.click()
 code=w.locator('a').get_attribute('href').split('startgroup=')[1]
 updates.append({'message':{'from':{'id':245,'is_bot':False},'chat':{'type':'group','id':-23},'text':'/start@ExampleBot '+code}})
 hit('Найти группу')
 hit('Далее')
 hit('Завершить настройку')
 assert page.evaluate('p.tavernMemories.chat')=='-23'
 press('＋ Добавить профиль')
 hit('👤 Личный диалог с ботом')
 hit('Проверить подключение')
 hit('Далее')
 hit('Завершить настройку')
 assert page.evaluate('p.tavernMemories.chat')=='245'
 assert len(sent)==before and not errors
 print('Beta OK')

 print('Chromium OK')
 b.close()
