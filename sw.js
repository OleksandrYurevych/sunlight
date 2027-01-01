const CACHE_NAME = 'sunlight-v5-compact-globe';
const HOME_URL = new URL('./', self.location.href).href;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.add(HOME_URL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key =>
            key.startsWith('sunlight-') &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (
    event.request.method !== 'GET' ||
    event.request.mode !== 'navigate'
  ) return;

  const url = new URL(event.request.url);

  if (
    (url.origin !== new URL(HOME_URL).origin ||
    ![new URL(HOME_URL).pathname,new URL('index.html',HOME_URL).pathname].includes(url.pathname) ||
    (url.search && url.searchParams.get('reminders')!=='1'))
  ) return;

  event.respondWith(
    fetch(event.request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(
          caches.open(CACHE_NAME)
            .then(cache => cache.put(HOME_URL, copy))
        );
      }
      return response;
    }).catch(() => caches.match(HOME_URL))
  );
});

/* Generic privacy-preserving reminders. No personal text, account ID or external URL in push payload. */
const ALARM_LOCALE={en:['Reminder','Open Light of the Sun and sign in to see your reminder.'],uk:['Нагадування','Відкрийте Light of the Sun та увійдіть, щоб переглянути нагадування.'],ru:['Напоминание','Откройте Light of the Sun и войдите, чтобы посмотреть напоминание.'],ka:['შეხსენება','გახსენით Light of the Sun.'],ar:['تذكير','افتح Light of the Sun.'],hy:['Հիշեցում','Բացեք Light of the Sun։'],pl:['Przypomnienie','Otwórz Light of the Sun.'],ro:['Memento','Deschide Light of the Sun.'],de:['Erinnerung','Öffne Light of the Sun.'],fr:['Rappel','Ouvrez Light of the Sun.'],es:['Recordatorio','Abre Light of the Sun.'],it:['Promemoria','Apri Light of the Sun.'],pt:['Lembrete','Abra Light of the Sun.'],nl:['Herinnering','Open Light of the Sun.'],sv:['Påminnelse','Öppna Light of the Sun.'],no:['Påminnelse','Åpne Light of the Sun.'],da:['Påmindelse','Åbn Light of the Sun.'],fi:['Muistutus','Avaa Light of the Sun.'],cs:['Připomínka','Otevřete Light of the Sun.'],sk:['Pripomienka','Otvorte Light of the Sun.'],hu:['Emlékeztető','Nyisd meg a Light of the Sun oldalt.'],bg:['Напомняне','Отворете Light of the Sun.'],el:['Υπενθύμιση','Ανοίξτε το Light of the Sun.'],tr:['Hatırlatma','Light of the Sun uygulamasını açın.'],he:['תזכורת','פתחו את Light of the Sun.'],fa:['یادآوری','Light of the Sun را باز کنید.'],az:['Xatırlatma','Light of the Sun-u açın.'],kk:['Еске салғыш','Light of the Sun-ды ашыңыз.'],zh:['提醒','打开 Light of the Sun。'],ja:['リマインダー','Light of the Sun を開いてください。'],ko:['알림','Light of the Sun을 열어 주세요.'],hi:['अनुस्मारक','Light of the Sun खोलें।'],bn:['অনুস্মারক','Light of the Sun খুলুন।'],ur:['یاد دہانی','Light of the Sun کھولیں۔'],id:['Pengingat','Buka Light of the Sun.'],vi:['Lời nhắc','Mở Light of the Sun.'],th:['การเตือน','เปิด Light of the Sun'],fil:['Paalala','Buksan ang Light of the Sun.'],sw:['Kikumbusho','Fungua Light of the Sun.'],sr:['Подсетник','Отворите Light of the Sun.']};
const REMINDER_URL=new URL('./?reminders=1',self.location.href).href;
self.addEventListener('push',event=>{
 let p;try{p=event.data?.json();}catch{return;}
 if(!p||p.kind!=='sun-globe-reminder'||typeof p.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(p.id))return;
 const words=ALARM_LOCALE[p.locale]||ALARM_LOCALE.en;
 event.waitUntil(self.registration.showNotification('☀ Light of the Sun · '+words[0],{body:words[1],icon:new URL('./planet-icon.png.webp',self.location.href).href,tag:'sun-globe-reminder-'+p.id,renotify:false,data:{kind:'sun-globe-reminder'}}));
});
self.addEventListener('notificationclick',event=>{
 if(event.notification.data?.kind!=='sun-globe-reminder')return;
 event.notification.close();
 event.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const own=clients.find(c=>{try{const u=new URL(c.url),scope=new URL(HOME_URL);return u.origin===scope.origin&&u.pathname.startsWith(scope.pathname)}catch{return false}});
  if(own){await own.navigate(REMINDER_URL);await own.focus();}else await self.clients.openWindow(REMINDER_URL);
 })());
});

self.addEventListener('message',event=>{if(event.data?.type==='SUN_GLOBE_ALARM_READY')event.ports?.[0]?.postMessage({ready:true,version:'alarm2'});});
