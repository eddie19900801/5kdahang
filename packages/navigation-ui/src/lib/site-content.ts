import type { SiteContent } from './api';

export const CONTENT_CACHE_KEY = '5k-site-content-v4';
export const CONTENT_CACHE_TTL = 5 * 60 * 1000;
export type ContentDiagnostic = {phase:'cache'|'start'|'success'|'retry'|'failed';load_source:'local_cache'|'network';attempt:number;duration_ms:number;http_status?:number;error_code?:'config_load'|'config_timeout'|'config_invalid'};
const validUrl = (value:unknown) => {try {const u=new URL(String(value),location.origin);return u.protocol==='https:'||u.protocol==='http:';}catch{return false;}};
// Validate the fields the homepage consumes before either rendering or caching.
export function isSiteContent(value:unknown):value is SiteContent {
  if(!value||typeof value!=='object')return false;
  const x=value as SiteContent;
  return (!x.version||typeof x.version==='string')&&(!x.contactUrl||validUrl(x.contactUrl))&&(!x.contactText||typeof x.contactText==='string')&&Array.isArray(x.categories)&&x.categories.length>0&&x.categories.length<=200&&x.categories.every(c=>c&&typeof c.id==='string'&&typeof c.name==='string'&&Array.isArray(c.links)&&c.links.length<=2000&&c.links.every(l=>l&&typeof l.id==='string'&&typeof l.name==='string'&&typeof l.url==='string'&&validUrl(l.url)));
}
export function readContentCache():SiteContent|null {
  try {const entry=JSON.parse(localStorage.getItem(CONTENT_CACHE_KEY)||'null'),age=Date.now()-entry?.saved_at;return age>=0&&age<CONTENT_CACHE_TTL&&isSiteContent(entry?.content)?entry.content:null;}catch{return null;}
}
export function writeContentCache(content:SiteContent):void {
  try {localStorage.setItem(CONTENT_CACHE_KEY,JSON.stringify({saved_at:Date.now(),content}));}catch{/* Third-party Safari storage may be unavailable; network rendering still works. */}
}
export async function loadSiteContent(signal:AbortSignal,report:(event:ContentDiagnostic)=>void):Promise<SiteContent> {
  for(let attempt=1;attempt<=3;attempt++) {
    if(signal.aborted)throw new DOMException('Cancelled','AbortError');
    const controller=new AbortController(),started=performance.now();let timedOut=false,status:number|undefined;
    const cancel=()=>controller.abort();signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(()=>{timedOut=true;controller.abort();},6000);
    report({phase:'start',load_source:'network',attempt,duration_ms:0});
    try {
      // Only the tiny manifest bypasses caches. Published content uses a unique
      // filename, so it can be cached immutably without ever serving stale data.
      const manifestResponse=await fetch(`/site-data/version.json?check=${Date.now()}-${attempt}`,{cache:'no-store',signal:controller.signal});status=manifestResponse.status;
      if(!manifestResponse.ok)throw new Error('config_load');
      const manifest=await manifestResponse.json().catch(()=>null) as {version?:string;content?:string}|null;
      if(!manifest?.version||!manifest.content||!manifest.content.startsWith('/site-data/content-'))throw new Error('config_invalid');
      const response=await fetch(manifest.content,{cache:'force-cache',signal:controller.signal});status=response.status;
      if(!response.ok)throw new Error('config_load');
      let payload:unknown;try{payload=await response.json();}catch{throw new Error('config_invalid');}
      const content=payload&&typeof payload==='object'&&'data' in payload?(payload as {data:unknown}).data:payload;
      if(!isSiteContent(content))throw new Error('config_invalid');
      if(signal.aborted)throw new DOMException('Cancelled','AbortError');
      writeContentCache(content);report({phase:'success',load_source:'network',attempt,duration_ms:Math.round(performance.now()-started),http_status:status});return content;
    }catch(error) {
      if(signal.aborted)throw error;
      const error_code=timedOut?'config_timeout':error instanceof Error&&error.message==='config_invalid'?'config_invalid':'config_load';
      report({phase:attempt===3?'failed':'retry',load_source:'network',attempt,duration_ms:Math.round(performance.now()-started),...(status?{http_status:status}:{}),error_code});
      if(attempt===3)throw new Error(error_code);
    }finally {clearTimeout(timer);signal.removeEventListener('abort',cancel);}
    await new Promise<void>((resolve,reject)=>{const cancel=()=>{clearTimeout(timer);reject(new DOMException('Cancelled','AbortError'));};const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},attempt*400);signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();});
  }
  throw new Error('config_load');
}
export function reportContentState(detail:ContentDiagnostic):void {window.dispatchEvent(new CustomEvent('nj:content-state',{detail}));}
