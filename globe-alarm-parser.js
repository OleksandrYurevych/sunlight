(function(g){'use strict';
const words={en:{trigger:/\b(?:alarm|remind(?:er)?|remind me)\b/i,tomorrow:/\btomorrow\b/i,today:/\btoday\b/i,am:/\b(?:am|a\.m\.|morning)\b/i,pm:/\b(?:pm|p\.m\.|evening|afternoon|night)\b/i,hours:'one two three four five six seven eight nine ten eleven twelve',title:'Alarm'},
uk:{trigger:/будильник|нагад(?:ай|ування|ати)|нагадай/i,tomorrow:/завтра/i,today:/сьогодні/i,am:/ранку|вранці|ранок/i,pm:/вечора|увечері|вечір|дня|вдень|ночі/i,hours:'один|два|три|чотири|п[’ʼ\x27]ять|шість|сім|вісім|дев[’ʼ\x27]ять|десять|одинадцять|дванадцять',title:'Будильник'},
ru:{trigger:/будильник|напомни|напоминани/i,tomorrow:/завтра/i,today:/сегодня/i,am:/утра|утром/i,pm:/вечера|вечером|дня|днём|ноч[ьи]/i,hours:'один|два|три|четыре|пять|шесть|семь|восемь|девять|десять|одиннадцать|двенадцать',title:'Будильник'}};
const other={"ka":"შეხსენება|გამახსენე|მაღვიძარა","ar":"ذكرني|ذكّرني|تذكير|منبه|منبّه","hy":"հիշեցրու|հիշեցում|զարթուցիչ","pl":"przypomnij|przypomnienie|budzik","ro":"amintește-mi|aminteşte-mi|memento|alarmă","de":"wecker|erinnere mich|erinnerung","fr":"rappelle-moi|rappel|réveil","es":"recuérdame|recordatorio|alarma","it":"ricordami|promemoria|sveglia","pt":"lembra-me|lembrete|alarme|lembre-me","nl":"herinner me|herinnering|wekker","sv":"påminn mig|påminnelse|väckarklocka","no":"minn meg|påminnelse|vekkerklokke","da":"mind mig|påmindelse|vækkeur","fi":"muistuta|muistutus|herätyskello","cs":"připomeň|připomínka|budík","sk":"pripomeň|pripomienka|budík","hu":"emlékeztess|emlékeztető|ébresztő","bg":"напомни|напомняне|будилник","el":"θύμισέ μου|υπενθύμιση|ξυπνητήρι","tr":"hatırlat|hatırlatıcı|alarm kur","he":"תזכיר לי|תזכורת|שעון מעורר","fa":"یادم بینداز|یادآوری|زنگ بیدارباش","az":"xatırlat|xatırlatma|zəngli saat","kk":"еске сал|еске салғыш|оятқыш","zh":"提醒我|提醒|闹钟","ja":"リマインダー|思い出させて|アラーム|目覚まし","ko":"알려줘|알림|알람","hi":"याद दिलाओ|रिमाइंडर|अलार्म","bn":"মনে করিয়ে|অনুস্মারক|অ্যালার্ম","ur":"یاد دلاؤ|یاد دہانی|الارم","id":"ingatkan|pengingat|alarm","vi":"nhắc tôi|lời nhắc|báo thức","th":"เตือนฉัน|การเตือน|นาฬิกาปลุก","fil":"paalalahanan|paalala|alarma","sw":"nikumbushe|kikumbusho|kengele","sr":"подсети|подсетник|будилник"};
function lang(l){return words[l]||words.en}
function isCommand(text,l){return typeof text==='string'&&(Object.values(words).some(w=>w.trigger.test(text))||!!other[l]&&other[l].split('|').some(x=>text.toLowerCase().includes(x)))}
function parse(text,l='en',now=new Date()){
 if(!isCommand(text,l))return null;
 if(other[l]&&other[l].split('|').some(x=>text.toLowerCase().includes(x)))return {title:'',when:null,command:text.trim()};
 const w=words[l]?.trigger.test(text)?words[l]:Object.values(words).find(w=>w.trigger.test(text))||lang(l);
 const command=String(text).normalize('NFC').trim();const low=command.toLowerCase();let h=null,m=0,explicit=false;let title=w.title; const event=command.match(/(?:remind me to\s+)(.+?)(?:\s+(?:tomorrow|today|at)\b|$)/i)||command.match(/(?:нагадай(?:\s+мені)?|напомни(?:\s+мне)?)\s+(.+?)(?:\s+(?:завтра|сьогодні|сегодня|о|в|на)\s+|$)/i);if(event&&event[1]&&!w.tomorrow.test(event[1])&&!w.today.test(event[1])&&!/^\d/.test(event[1]))title=event[1].trim().slice(0,240);
 const numeric=low.match(/(?:^|[^\d])([01]?\d|2[0-3])(?::([0-5]\d))?(?![\d:])/);
 if(numeric){h=Number(numeric[1]);m=Number(numeric[2]||0);explicit=!!numeric[2]||h===0||h>12;}
 else{
  const hs=w.hours.includes('|')?w.hours.split('|'):w.hours.split(' ');
  for(let i=hs.length-1;i>=0;i--)if(new RegExp('(?:^|[^\\p{L}])(?:'+hs[i]+')(?!\\p{L})','u').test(low)){h=i+1;break;}
 }
 const morning=w.am.test(low),evening=w.pm.test(low);
 if(morning&&evening)h=null;
 else if(h!==null&&(morning||evening)){if(h<1||h>12)h=null;else{h=(h%12)+(evening?12:0);explicit=true}}
 const tomorrow=w.tomorrow.test(low),today=w.today.test(low);
 // Do not silently infer AM/PM, date contradictions, or unrequested event time.
 if(h===null||!explicit||tomorrow&&today)return {title,when:null,command:low};
 let when=new Date(now.getFullYear(),now.getMonth(),now.getDate()+(tomorrow?1:0),h,m,0,0);
 if(when.getHours()!==h||when.getMinutes()!==m)return {title,when:null,command:low};
 if(!tomorrow&&!today&&when<=now){when=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,h,m,0,0);if(when.getHours()!==h||when.getMinutes()!==m)return {title,when:null,command:low}}
 if(when<=now)return {title,when:null,command:low};
 return {title,when,command:low};
}
function toLocalValue(d){const pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}
function validateDate(s,now=new Date()){if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s||''))return null;const d=new Date(s);if(!Number.isFinite(d.getTime())||toLocalValue(d)!==s||d.getTime()<now.getTime()+20000||d.getTime()>now.getTime()+365*86400000)return null;return d}
g.SLGlobeAlarmParser=Object.freeze({isCommand,parse,toLocalValue,validateDate});
})(window);