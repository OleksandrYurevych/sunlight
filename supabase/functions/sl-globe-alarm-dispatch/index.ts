import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.49.8';
const site='https://oleksandryurevych.github.io';
const subject=site+'/sunlight/';
const cors={'Access-Control-Allow-Origin':site,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const answer=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
export function validEndpoint(value:string):boolean{
 try {
 const u=new URL(value);
 if(value.length>2048||u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.href!==value)return false;
 if(u.hostname==='fcm.googleapis.com')return /^\/fcm\/send\/[A-Za-z0-9_~!$&()*+,;=:@.%/?-]+$/.test(u.pathname+u.search);
 if(u.hostname==='updates.push.services.mozilla.com')return /^\/wpush\/v[12]\/[A-Za-z0-9_~!$&()*+,;=:@.%/?-]+$/.test(u.pathname+u.search);
 if(u.hostname==='web.push.apple.com')return /^\/[A-Za-z0-9_~!$&()*+,;=:@.%/?-]+$/.test(u.pathname+u.search);
 return false;
 }catch{return false;}
}
type Vapid={publicKey:string;privateKey:string};
type Device={endpoint:string;user_id:string;p256dh:string;auth_key:string};
type Alarm={id:string;user_id:string;locale:string};
const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function keys():Promise<Vapid>{
 const {data,error}=await admin.rpc('sl_globe_alarm_vapid_get');
 if(error)throw new Error('key unavailable');
 if(data?.publicKey&&data?.privateKey)return data as Vapid;
 const pair=webpush.generateVAPIDKeys();
 const {data:got,error:err}=await admin.rpc('sl_globe_alarm_vapid_init',{pub:pair.publicKey,priv:pair.privateKey});
 if(err||!got?.publicKey||!got?.privateKey)throw new Error('key unavailable');
 return got as Vapid;
}
export async function sendOne(d:Device,a:Alarm,v:Vapid,send=fetch):Promise<number>{
 if(!validEndpoint(d.endpoint)||!uuid.test(a.id)||!(/^[A-Za-z0-9_-]{87}$/.test(d.p256dh))||!(/^[A-Za-z0-9_-]{22}$/.test(d.auth_key)))return 400;
 const payload=JSON.stringify({kind:'sun-globe-reminder',id:a.id,locale:a.locale});
 const details=webpush.generateRequestDetails({endpoint:d.endpoint,keys:{p256dh:d.p256dh,auth:d.auth_key}},payload,{vapidDetails:{subject,publicKey:v.publicKey,privateKey:v.privateKey},TTL:300,urgency:'high',topic:a.id.replace(/-/g,'').slice(0,32),contentEncoding:'aes128gcm'});
 if(details.endpoint!==d.endpoint||!validEndpoint(details.endpoint))return 400;
 const result=await send(details.endpoint,{method:'POST',headers:details.headers as HeadersInit,body:details.body as BodyInit,redirect:'error',signal:AbortSignal.timeout(7000)});
 try{await result.body?.cancel()}catch{}
 return result.status;
}
async function dispatch(){
 const v=await keys();
 const {data:claimed,error}=await admin.rpc('sl_globe_alarm_claim');
 if(error)throw new Error('claim unavailable');
 const alarms=(claimed||[]) as Alarm[];
 let accepted=0,failed=0;
 // Each alarm is claimed once with a locked SQL transition; no retry after an ambiguous network status.
 for(let i=0;i<alarms.length;i+=3){
  await Promise.all(alarms.slice(i,i+3).map(async a=>{
   let success=false;
   const {data,error}=await admin.from('sl_globe_push_devices').select('endpoint,user_id,p256dh,auth_key').eq('user_id',a.user_id).limit(5);
   if(!error){
    await Promise.all(((data||[]) as Device[]).map(async d=>{
     try{
      const status=await sendOne(d,a,v);
      if(status>=200&&status<300)success=true;
      else if(status===404||status===410)await admin.from('sl_globe_push_devices').delete().eq('endpoint',d.endpoint).eq('user_id',a.user_id);
     }catch{/* Do not log endpoint, keys, private text or provider response. */}
    }));
   }
   const {error:finishError}=await admin.from('sl_globe_alarms').update({status:success?'notified':'failed'}).eq('id',a.id).eq('user_id',a.user_id).eq('status','dispatching');
   if(success&&!finishError)accepted++;else failed++;
  }));
 }
 return {claimed:alarms.length,accepted,failed};
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return answer(405,{error:'method'});
 try{
  const content=await req.text();if(content.length>2048)return answer(413,{error:'request'});
  const body=JSON.parse(content);
  if(body.action==='key'){
   // Explicit user opt-in is required before the UI requests this key. Server verifies JWT, never trusts user-provided ID.
   const match=(req.headers.get('authorization')||'').match(/^Bearer (\S+)$/i);
   if(!match)return answer(401,{error:'unauthenticated'});
   const {data,error}=await admin.auth.getUser(match[1]);
   if(error||!data.user||data.user.is_anonymous)return answer(401,{error:'unauthenticated'});
   const v=await keys();return answer(200,{publicKey:v.publicKey});
  }
  if(body.action==='dispatch'){
   if(typeof body.ticket!=='string'||!/^[a-f0-9]{64}$/.test(body.ticket))return answer(403,{error:'forbidden'});
   const {data,error}=await admin.rpc('sl_globe_alarm_take_ticket',{ticket:body.ticket});
   if(error||data!==true)return answer(403,{error:'forbidden'});
   return answer(200,await dispatch()); // aggregate counts only, never account details
  }
  return answer(400,{error:'action'});
 }catch{return answer(500,{error:'unavailable'});}
});