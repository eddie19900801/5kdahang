import NavGrid from './components/NavGrid';
import { trackNavigationPerformance, trackVisit, type SiteContent } from '@/lib/api';
import { useEffect, useState } from 'react';
import { startJourneyAnalytics } from '@/lib/journey';
import { loadSiteContent, readContentCache, reportContentState } from '@/lib/site-content';
import BlueSocialSection from './components/BlueSocialSection';
import { enqueueAnalyticsEvent } from '@/lib/analytics-v2';

export default function Home() {
  useEffect(()=>startJourneyAnalytics(),[]);
  useEffect(()=>{
    const query=new URLSearchParams(location.search),packageKey=query.get('app_package');
    if(query.get('app_launch')!=='1'||!packageKey)return;
    const visitorKey='app_launch_visitor_id';let visitorId='';
    try{visitorId=localStorage.getItem(visitorKey)||crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;localStorage.setItem(visitorKey,visitorId);}catch{visitorId=`${Date.now()}-${Math.random().toString(36).slice(2)}`;}
    enqueueAnalyticsEvent('app_launch',{visitorId,navChannelCode:query.get('channel')||'NATURAL',contentType:'app_package',contentId:packageKey,productId:packageKey,platform:query.get('platform')||'ios'});
    void fetch(`/api/v1/app-events/${encodeURIComponent(packageKey)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event:'app_launch',channel:query.get('channel')||'NATURAL',visitorId,platform:query.get('platform')||'ios'}),keepalive:true}).catch(()=>undefined);
    query.delete('app_launch');const next=`${location.pathname}${query.size?`?${query}`:''}${location.hash}`;history.replaceState(null,'',next);
  },[]);
  const [config,setConfig]=useState<SiteContent|null>(readContentCache);
  const [failed,setFailed]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{void trackVisit().catch(()=>undefined);},[]);
  useEffect(()=>{
    const controller=new AbortController(),started=performance.now();let stopPerformance:(()=>void)|undefined;setFailed(false);
    if(readContentCache())reportContentState({phase:'cache',load_source:'local_cache',attempt:0,duration_ms:0});
    void loadSiteContent(controller.signal,reportContentState).then(fresh=>{if(controller.signal.aborted)return;setConfig(fresh);setFailed(false);stopPerformance=trackNavigationPerformance(performance.now()-started);}).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return()=>{controller.abort();stopPerformance?.();};
  },[reload]);
  if(!config) return <div className="pocket-page"><div className="pocket-loading" role="status">{failed?<><span>内容加载失败，请检查网络后重试</span><button onClick={()=>setReload(v=>v+1)}>重新加载</button></>:<><b>91免费</b><span>正在整理站点…</span></>}</div></div>;
  const blueCatalogTheme=location.hostname.toLowerCase().startsWith('daohang1.');
  const previewMode=new URLSearchParams(location.search).get('preview');
  const displayMode=blueCatalogTheme?'icon':previewMode==='icon'||previewMode==='text'?previewMode:(config.navigationDisplayMode||'text');
  const previewActive=previewMode==='icon'||previewMode==='text';
  const previewUrl=(mode:'text'|'icon')=>{const url=new URL(location.href);url.searchParams.set('preview',mode);return url.toString();};
  return <div className={`pocket-page ${blueCatalogTheme?'is-blue-catalog':''}`} data-content-version={config.version||'legacy'} data-navigation-mode={displayMode}>
    <div className="pocket-layout">
      <div className={`pocket-phone ${previewActive?'has-preview':''}`}>
        {previewActive&&<div className="pocket-preview-bar"><b>样式预览</b><span>不会修改正式首页</span><a className={displayMode==='text'?'is-active':''} href={previewUrl('text')}>文字版</a><a className={displayMode==='icon'?'is-active':''} href={previewUrl('icon')}>图标版</a></div>}
        <header className="pocket-header"><div><h1>91免费</h1><p>点一下方块，直接打开站点</p><a data-nj-id="contact-top" data-nj-type="contact" data-nj-target={config.contactUrl||'https://t.me/dahe32123'} className="pocket-contact-top" href={config.contactUrl||'https://t.me/dahe32123'} target="_blank" rel="noopener noreferrer">{config.contactTopText||'商务联系'}</a></div></header>
        <NavGrid categories={config.categories} displayMode={displayMode}/>
        {blueCatalogTheme&&<BlueSocialSection profiles={config.profiles}/>}
        {!blueCatalogTheme&&<footer className="pocket-footer"><a data-nj-id="contact-footer" data-nj-type="contact" data-nj-target={config.contactUrl||'https://t.me/dahe32123'} href={config.contactUrl||'https://t.me/dahe32123'} target="_blank" rel="noopener noreferrer">{config.contactText||'商务合作 | Telegram : @dahe32123'}</a><div><span/><i/><span/></div></footer>}
      </div>
    </div>
  </div>;
}
