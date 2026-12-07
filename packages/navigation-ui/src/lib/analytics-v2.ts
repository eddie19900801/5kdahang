import { apiBase } from './runtime-path';

export type AnalyticsEventType='page_view'|'category_view'|'content_impression'|'content_click'|'search'|'landing_view'|'download_click'|'download_start'|'app_install'|'app_launch'|'load_error';
type EventFields=Record<string,unknown>&{visitorId?:string;sessionId?:string;navChannelCode?:string};
type QueuedEvent=EventFields&{id:string;occurredAt:string;eventType:AnalyticsEventType;pagePath:string;referrer:string};
const endpoint=`${apiBase.replace(/\/v1\/?$/,'/v2')}/events/batch`;
let queue:QueuedEvent[]=[],timer:number|undefined,sending=false,retries=0;
const uuid=()=>{if(crypto.randomUUID)return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;};
const terminalFields=()=>{const standalone=window.matchMedia?.('(display-mode: standalone)').matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone);return {deviceType:window.innerWidth<768?'mobile':'desktop',platform:standalone?'standalone':'h5'};};

function schedule(delay=2000){if(timer!==undefined)return;timer=window.setTimeout(()=>{timer=undefined;void flushAnalyticsEvents();},delay);}

export function enqueueAnalyticsEvent(eventType:AnalyticsEventType,fields:EventFields={}) {
  queue.push({id:uuid(),occurredAt:new Date().toISOString(),eventType,pagePath:`${location.pathname}${location.search}`.slice(0,1000),referrer:(document.referrer||'').slice(0,1000),...terminalFields(),...fields});
  if(queue.length>=20)void flushAnalyticsEvents();else schedule();
}

export async function flushAnalyticsEvents(urgent=false) {
  if(sending||!queue.length)return;
  sending=true;const batch=queue.slice(0,50),payload=JSON.stringify({events:batch});
  try {
    if(urgent&&navigator.sendBeacon?.(endpoint,new Blob([payload],{type:'application/json'}))){queue=queue.slice(batch.length);retries=0;return;}
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Navigation-Site':location.hostname},body:payload,keepalive:true,credentials:'omit'});
    if(response.ok){queue=queue.slice(batch.length);retries=0;}else if(response.status===400){queue=queue.slice(batch.length);retries=0;}else throw new Error(String(response.status));
  } catch { retries+=1; }
  finally {sending=false;if(queue.length&&retries<3)schedule(Math.min(10000,1000*2**retries));}
}

if(typeof window!=='undefined')window.addEventListener('pagehide',()=>void flushAnalyticsEvents(true));
