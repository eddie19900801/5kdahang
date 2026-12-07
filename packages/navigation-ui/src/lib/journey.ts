// Isolated opt-in chain analytics. No fingerprinting and no dependency of navigation actions.
declare global { interface Window { __NAV_JOURNEY_CONFIG__?: { enabled:boolean; consent:boolean; endpoint?:string }; } }
type Item={event_id:string;stream_id:string;seq:number;type:string;elapsed_ms:number;[key:string]:unknown};
let active=false;
function uuid():string { if(crypto.randomUUID)return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`; }
export function startJourneyAnalytics():()=>void {
 const cfg=window.__NAV_JOURNEY_CONFIG__;
 if(active||!cfg?.enabled||!cfg.consent||!crypto.getRandomValues||navigator.doNotTrack==='1'||(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl===true||typeof IntersectionObserver==='undefined'||typeof MutationObserver==='undefined')return()=>{};
 active=true;
 const endpoint=cfg.endpoint||'https://6gng6d.cc/navigation_journey_collect.php';
 const visit=uuid(),stream=uuid(),started=performance.now();let seq=0,token='',attaching=false,disposed=false;
 let queue:Item[]=[],sending=false,lastActivity=performance.now(),lastPulse=performance.now(),lastVisible=false,parentVisible=false,parentOrigin='',parentNonce='';
 const timers=new Set<number>(),exposed=new Set<string>(),milestones=new Set<number>(),observed=new Set<Element>();
 const visible=()=>document.visibilityState==='visible'&&(window.parent===window||parentVisible);
 const request=async(path:string,body:unknown)=>{const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);try{const r=await fetch(endpoint+'?path='+encodeURIComponent(path),{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true,signal:controller.signal});if(!r.ok)throw Error('analytics unavailable');return await r.json();}finally{clearTimeout(timeout);}};
 const version=()=>document.querySelector<HTMLElement>('[data-content-version]')?.dataset.contentVersion||'unknown';
 const priority=(e:Item)=>e.type==='element_impression'?2:e.type==='activity_heartbeat'?1:0;
 const record=(type:string,fields:Record<string,unknown>={})=>{if(disposed)return;queue.push({event_id:uuid(),stream_id:stream,seq:seq++,type,elapsed_ms:Math.min(86400000,Math.round(performance.now()-started)),content_version:version(),...fields});if(queue.length>200){const discard=queue.findIndex(e=>priority(e)>0);queue.splice(discard<0?0:discard,1);}};
 let urgentSending=false;
 const flush=async(urgent=false):Promise<void>=>{
   if(!token||!queue.length||(urgent?urgentSending:sending))return;
   if(urgent)urgentSending=true;else sending=true;
   // Stay below keepalive limits. Critical receipts can bypass one hung batch;
   // repeated deliveries retain event IDs and are deduplicated by the server.
   const batch:Item[]=[];for(const e of [...queue].sort((a,b)=>priority(a)-priority(b))){if(batch.length>=20||new TextEncoder().encode(JSON.stringify({token,events:[...batch,e]})).length>24000)break;batch.push(e);}
   let accepted=false;
   try{const result=await request('/events/batch',{token,events:batch});const done=new Set([...(result.accepted||[]),...(result.rejected||[]).map((x:{event_id:string})=>x.event_id)]);queue=queue.filter(e=>!done.has(e.event_id));accepted=done.size>0;}catch{/* bounded in-memory retry on next tick */}finally{if(urgent)urgentSending=false;else sending=false;}
   if(accepted&&queue.length&&!disposed)void flush(urgent);
 };
 const fields=(el:HTMLElement)=>({element_id:el.dataset.njId||el.dataset.linkId||'',element_type:el.dataset.njType||'button',text:(el.dataset.njText||el.innerText||el.getAttribute('aria-label')||'').trim().slice(0,300),category_id:el.dataset.categoryId||'',category_name:el.dataset.njCategory||'',target_url:el.dataset.njTarget||'',content_version:version()});
 const rendered=()=>{if(document.querySelector('[data-content-version]')){record('navigation_rendered');if(visible())record('navigation_visible');return true;}return false;};
 let hasRendered=false;
 const scan=()=>{if(!hasRendered)hasRendered=rendered();document.querySelectorAll<HTMLElement>('[data-nj-id]').forEach(el=>{if(!observed.has(el)){observed.add(el);observer.observe(el);}});};
 const exposureTimers=new Map<Element,number>();
 const observer=new IntersectionObserver(entries=>{for(const e of entries){const el=e.target as HTMLElement,key=(el.dataset.njId||'')+'|'+version();if(!e.isIntersecting||e.intersectionRatio<.5){clearTimeout(exposureTimers.get(el));exposureTimers.delete(el);continue;}if(!key||exposed.has(key)||exposureTimers.has(el))continue;const t=window.setTimeout(()=>{timers.delete(t);exposureTimers.delete(el);const r=el.getBoundingClientRect();const area=Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0))*Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,0));if(token&&visible()&&el.isConnected&&area>=r.width*r.height*.5&&!exposed.has(key)){exposed.add(key);record('element_impression',fields(el));}},1000);timers.add(t);exposureTimers.set(el,t);}},{threshold:[0,.5,1]});
 const mutation=new MutationObserver(scan);mutation.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['data-content-version']});
 const message=async(e:MessageEvent)=>{const d=e.data;if(e.source!==window.parent||window.parent===window||!d||d.type!=='nj:offer'||d.version!==1||typeof d.token!=='string'||d.token.length>3000||typeof d.nonce!=='string'||!/^https?:\/\//.test(e.origin))return;
   if(token){window.parent.postMessage({type:'nj:attached',nonce:d.nonce},e.origin);return;}if(attaching)return;attaching=true;
   try{const result=await request('/journeys/attach',{token:d.token,data:{nav_visit_id:visit,parent_origin:e.origin,consent:true}});if(disposed)return;token=result.token;parentOrigin=e.origin;parentNonce=d.nonce;parentVisible=d.visible===true;lastVisible=visible();lastPulse=performance.now();record('navigation_ready');scan();if(hasRendered&&visible())record('navigation_visible');scheduleFirstPulse();observed.forEach(el=>{observer.unobserve(el);observer.observe(el);});window.parent.postMessage({type:'nj:attached',nonce:d.nonce},e.origin);void flush();}catch{/* don't trust unverified parent messages */}finally{attaching=false;}
 };
 const parentState=(e:MessageEvent)=>{if(!token||e.source!==window.parent||e.origin!==parentOrigin||e.data?.type!=='nj:visibility'||e.data?.nonce!==parentNonce)return;parentVisible=e.data.visible===true;visibility();if(visible()){record('navigation_visible');observed.forEach(el=>{observer.unobserve(el);observer.observe(el);});}};
 const click=(e:MouseEvent)=>{lastActivity=performance.now();const el=(e.target as Element)?.closest<HTMLElement>('[data-nj-id]');if(!el)return;const f=fields(el),action_id=uuid();record('element_click',{...f,action_id});if(f.element_type==='category')record('category_change',f);if(f.target_url){try{const u=new URL(f.target_url,location.href);if(['http:','https:'].includes(u.protocol))record('outbound_click',{...f,target_url:u.href,action_id});}catch{}}void flush(true);};
 const scroll=()=>{lastActivity=performance.now();const max=document.documentElement.scrollHeight-innerHeight;if(max<=0)return;const percent=(scrollY/max)*100;for(const v of [25,50,75,100])if(percent>=v&&!milestones.has(v)){milestones.add(v);record('scroll_depth',{value:v});}};
 const pulse=(send=true)=>{const now=performance.now(),v=visible();if(lastVisible&&now>lastPulse)record('activity_heartbeat',{value:Math.min(20000,Math.round(now-lastPulse)),visible:true,active:now-lastActivity<60000});lastPulse=now;lastVisible=v;if(send)void flush();};
 const visibility=()=>{pulse(false);record('visibility_change',{visible:visible()});void flush(!visible());};
 const leave=()=>{pulse(false);record('page_leave');lastVisible=false;void flush(true);};
 const resume=(e:PageTransitionEvent)=>{if(e.persisted){lastPulse=performance.now();lastVisible=visible();visibility();}};
 const error=(e:Event)=>{record('navigation_error',{error_code:e.target===window?'script':'resource'});void flush();};
 const content=(e:Event)=>{const detail=(e as CustomEvent).detail;if(!detail)return;record('content_load',detail);if(detail.phase==='failed')record('navigation_error',{error_code:detail.error_code||'config_load'});void flush();};
 window.addEventListener('nj:content-state',content);window.addEventListener('message',message);window.addEventListener('message',parentState);document.addEventListener('click',click,true);window.addEventListener('scroll',scroll,{passive:true});document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',leave);window.addEventListener('pageshow',resume);window.addEventListener('error',error,true);
 // No token or visitor data in this message. A delayed iframe can request a fresh
 // offer after the parent's bounded handshake loop has already expired.
 const announceReady=()=>{if(window.parent!==window&&!token&&!disposed)window.parent.postMessage({type:'nj:ready',version:1},'*');};
 announceReady();const readyInterval=window.setInterval(announceReady,5000);
 const interval=window.setInterval(pulse,15000),sendInterval=window.setInterval(()=>void flush(),2500);scan();
 const scheduleFirstPulse=()=>{const firstPulse=window.setTimeout(()=>{timers.delete(firstPulse);pulse();},5000);timers.add(firstPulse);};
 if(window.parent===window){
   const meta=(name:string)=>document.querySelector<HTMLMetaElement>('meta[name="'+name+'"]')?.content||'';
   const data={journey_id:uuid(),page_url:location.href.slice(0,4096),referrer:document.referrer.slice(0,4096),title:document.title.slice(0,1000),description:meta('description').slice(0,3000),keywords:meta('keywords').slice(0,2000),route:'navigation',direct:true,sdk_version:'journey-0.2.1',consent:true};
   let attempts=0;const connect=async()=>{try{const parent=await request('/journeys/start',{data});if(disposed)return;const r=await request('/journeys/attach',{token:parent.token,data:{nav_visit_id:visit,parent_origin:location.origin,consent:true}});if(disposed)return;token=r.token;parentVisible=true;lastVisible=visible();lastPulse=performance.now();record('navigation_ready');scan();if(hasRendered&&visible())record('navigation_visible');scheduleFirstPulse();observed.forEach(el=>{observer.unobserve(el);observer.observe(el);});void flush();}catch{if(!disposed&&++attempts<3){const retry=window.setTimeout(()=>{timers.delete(retry);void connect();},attempts*1500);timers.add(retry);}}};void connect();
 }
 return()=>{leave();disposed=true;active=false;clearInterval(interval);clearInterval(sendInterval);clearInterval(readyInterval);timers.forEach(clearTimeout);observer.disconnect();mutation.disconnect();window.removeEventListener('nj:content-state',content);window.removeEventListener('message',message);window.removeEventListener('message',parentState);document.removeEventListener('click',click,true);window.removeEventListener('scroll',scroll);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',leave);window.removeEventListener('pageshow',resume);window.removeEventListener('error',error,true);};
}
