export interface SiteConfig {
  navigationDisplayMode?: 'text' | 'icon';
  domain: string;
  topText: string;
  footerText: string;
  contactTopText?: string;
  contactText?: string;
  contactUrl?: string;
  title: string;
  subtitle: string;
  datingPriceText: string;
  adSlots: Array<{id:string;name:string;position:'popup'|'below-banner'|'before-dating'|'after-dating'|'bottom-floating';enabled:boolean;code:string}>;
  bannerImage: string;
  bannerLink: string;
  banners: Array<{id:string;image:string;link:string;enabled:boolean;adTrackingToken?:string}>;
  popups: Array<{id:string;title:string;description:string;enabled:boolean;image:string;link:string;adTrackingToken?:string}>;
  floatingAds: Array<{id:string;image:string;link:string;enabled:boolean;adTrackingToken?:string}>;
  popup: {
    title: string;
    description: string;
    enabled: boolean;
    image: string;
    link: string;
  };
}
export interface NavLink { id: string; name: string; url: string; image: string; imageSize?: number; enabled?: boolean;adTrackingToken?:string;recommended?:boolean;hot?:boolean }
export interface NavCategory { id: string; name: string; links: NavLink[] }
export interface DatingProfile {
  id: string; name: string; image: string; targetUrl: string; likes: number;
  distance: string; age: number; height: number; weight: number; bust: string;
  description: string; priceShort: number; priceNight: number; priceText?: string;
}
export interface SiteContent extends SiteConfig {
  version?: string;
  categories: NavCategory[];
  profiles: DatingProfile[];
}

import { apiBase } from "./runtime-path";
import { enqueueAnalyticsEvent } from './analytics-v2';
const queryParams=new URLSearchParams(location.search);
// The bare production navigation domain is the official acquisition channel.
// Explicit channel parameters still take precedence for promoted channel links.
const defaultChannel=location.hostname.toLowerCase()==='daohang.wflhc.cn'?'CHE886820900':undefined;
const queryChannel=queryParams.get('cid')||queryParams.get('channel')||defaultChannel;
try { if (queryChannel && /^[A-Z0-9]{4,30}$/i.test(queryChannel)) {const value=queryChannel.toUpperCase(),previous=localStorage.getItem('navigation_channel');if(!localStorage.getItem('navigation_first_channel'))localStorage.setItem('navigation_first_channel',value);localStorage.setItem('navigation_channel',value);localStorage.setItem('navigation_channel_updated_at',String(Date.now()));if(previous!==value)sessionStorage.setItem('navigation_channel_changed','1');} } catch { /* storage may be blocked in third-party frames */ }
export const currentChannel = () => {try{const updated=Number(localStorage.getItem('navigation_channel_updated_at')||0);if(updated&&Date.now()-updated>30*86400000)return undefined;return localStorage.getItem('navigation_channel') || undefined;}catch{return undefined;}};
export const firstChannel = () => {try{return localStorage.getItem('navigation_first_channel')||currentChannel();}catch{return currentChannel();}};
const keywordKeys=['keyword','q','query','wd','word','kw','search','searchword'];
const keywordFrom=(value:string)=>{try{const url=new URL(value,location.href);for(const key of keywordKeys){const keyword=url.searchParams.get(key)?.trim();if(keyword)return keyword.slice(0,120);}}catch{/* invalid URL */}return '';};
const initialKeyword=keywordFrom(location.href)||keywordFrom(document.referrer||'');
try{if(initialKeyword)sessionStorage.setItem('navigation_search_keyword',initialKeyword);}catch{/* storage may be blocked */}
const currentKeyword=()=>{try{return sessionStorage.getItem('navigation_search_keyword')||initialKeyword||undefined;}catch{return initialKeyword||undefined;}};
window.addEventListener('message',event=>{if(event.source!==window.parent||!event.data||typeof event.data!=='object')return;const data=event.data as {type?:string;keyword?:string;q?:string};if(data.type!=='5k-navigation-context')return;const keyword=String(data.keyword||data.q||'').trim().slice(0,120);if(keyword)try{sessionStorage.setItem('navigation_search_keyword',keyword);}catch{/* storage may be blocked */}});
const randomVisitorId=()=>{if(crypto.randomUUID)return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;};
let memoryVisitor='',memorySession='';
export const currentVisitor = () => {try{let id=localStorage.getItem('navigation_visitor_id');if(!id){id=memoryVisitor||randomVisitorId();localStorage.setItem('navigation_visitor_id',id);}memoryVisitor=id;return id;}catch{return memoryVisitor||=randomVisitorId();}};
export const currentSession = () => {try{let id=sessionStorage.getItem('navigation_session_id');if(!id){id=memorySession||randomVisitorId();sessionStorage.setItem('navigation_session_id',id);}memorySession=id;return id;}catch{return memorySession||=randomVisitorId();}};
export const trackStaticAdImpression=(token?:string)=>token?fetch('/ads/api/v1/events/static-impression',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,visitorId:currentVisitor(),sessionId:currentSession(),channel:currentChannel()}),keepalive:true}).then(()=>undefined):Promise.resolve();
export const trackStaticAdClick=(token?:string)=>token?fetch('/ads/api/v1/events/static-click',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,visitorId:currentVisitor(),sessionId:currentSession(),channel:currentChannel()}),keepalive:true}).then(()=>undefined):Promise.resolve();
const isAppleStandalone=()=>Boolean((navigator as Navigator&{standalone?:boolean}).standalone)||matchMedia('(display-mode: standalone)').matches;
export const trackedAdClickUrl=(url:string,token?:string)=>{
  // Published navigation snapshots are immutable and may contain an older
  // product URL.  The signed token remains stable, while the redirect endpoint
  // resolves the product's current URL from the advertising database on every
  // click.  Therefore every ad-center item must use the tracking redirect even
  // when the snapshot also contains a direct URL.
  const value=token
    ? new URL(`/ads/api/static/go/${encodeURIComponent(token)}`,location.origin)
    : url.includes('/ads/api/static/go/')
      ? new URL(url,location.href)
      : null;
  if(!value)return url;
  // The first navigation must already be cross-origin on an iOS Web Clip.
  // Otherwise its same-origin tracking redirect remains in the fullscreen
  // Web Clip and the destination loses Safari's back/download controls.
  if(isAppleStandalone())value.origin==='https://daohang.wflhc.cn'&&(value.host='897kg.cc');
  value.searchParams.set('vid',currentVisitor());
  if(currentChannel())value.searchParams.set('channel',currentChannel()!);
  return value.toString();
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
    const refreshedAdminToken = response.headers.get("X-Navigation-Admin-Token");
    if (refreshedAdminToken) localStorage.setItem("navigation_admin_token", refreshedAdminToken);
  } catch {
    throw new Error("无法连接服务器，请检查网络后重试");
  }
  const payload = (await response.json().catch(() => null)) as
    | { data?: T; error?: { message?: string; field?: string } }
    | null;
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem("navigation_admin_token");
      localStorage.removeItem("navigation_admin_role");
      window.dispatchEvent(new Event("navigation:admin-unauthorized"));
    }
    const message = payload?.error?.message?.trim();
    const fallback: Record<number, string> = {
      400: "提交的数据格式不正确",
      401: "登录已过期，请重新登录",
      403: "当前账号没有操作权限",
      404: "请求的功能不存在",
      413: "上传文件超过服务器大小限制",
      429: "操作过于频繁，请稍后重试",
      500: "服务器处理失败，请稍后重试",
      502: "后台服务暂时不可用",
      503: "后台服务正在维护",
    };
    throw new Error(message || fallback[response.status] || `服务器返回错误（${response.status}）`);
  }
  if (!payload || payload.data === undefined) throw new Error("服务器返回数据格式错误");
  return payload.data;
}

export const getSiteConfig = () => request<SiteContent>("/site");
export const trackVisit = () => {
  const visitorId = currentVisitor();
  const sessionId = currentSession();
  const connection=(navigator as Navigator & {connection?:{effectiveType?:string}}).connection;
  const standalone=window.matchMedia?.('(display-mode: standalone)').matches || Boolean((navigator as Navigator & {standalone?:boolean}).standalone);
  const environment={screenWidth:Math.round(window.innerWidth||screen.width||0),language:navigator.language||'未知',network:connection?.effectiveType||'unknown',displayMode:standalone?'standalone':'browser'};
  enqueueAnalyticsEvent('page_view',{visitorId,sessionId,navChannelCode:currentChannel(),firstNavChannelCode:firstChannel(),deviceType:window.innerWidth<768?'mobile':'desktop',platform:standalone?'standalone':'h5',metadata:environment});
  return request<{ accepted: true }>("/events/visit", { method: "POST", body: JSON.stringify({ visitorId, sessionId, channel: currentChannel(), referrer:document.referrer||"", searchKeyword:currentKeyword(), environment }), keepalive: true });
};
export function trackNavigationPerformance(configLoadMs: number) {
  let lcp = 0, cls = 0, inp = 0, sent = false;
  const observers: PerformanceObserver[] = [];
  try {
    const lcpObserver = new PerformanceObserver((list) => { for (const entry of list.getEntries()) lcp = Math.max(lcp, entry.startTime); });
    lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true }); observers.push(lcpObserver);
    const clsObserver = new PerformanceObserver((list) => { for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?:boolean; value?:number }>) if (!entry.hadRecentInput) cls += entry.value || 0; });
    clsObserver.observe({ type: 'layout-shift', buffered: true }); observers.push(clsObserver);
    const eventObserver = new PerformanceObserver((list) => { for (const entry of list.getEntries()) inp = Math.max(inp, entry.duration); });
    eventObserver.observe({ type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit); observers.push(eventObserver);
  } catch { /* Older browsers still report navigation timing. */ }
  const send = () => {
    if (sent) return; sent = true;
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const payload = JSON.stringify({ lcp:Math.round(lcp), cls:Number(cls.toFixed(4)), inp:Math.round(inp), ttfb:Math.round(navigation?.responseStart || 0), load:Math.round(navigation?.loadEventEnd || performance.now()), config:Math.round(configLoadMs) });
    if (!navigator.sendBeacon?.(`${apiBase}/events/performance`, new Blob([payload], {type:'application/json'}))) void fetch(`${apiBase}/events/performance`, {method:'POST',headers:{'Content-Type':'application/json'},body:payload,keepalive:true}).catch(()=>undefined);
    observers.forEach((observer)=>observer.disconnect());
  };
  const timer=window.setTimeout(send,5000); window.addEventListener('pagehide',send,{once:true});
  return () => { window.clearTimeout(timer); window.removeEventListener('pagehide',send); send(); };
}

export const trackLinkClick = (linkId: string) => {
  enqueueAnalyticsEvent('content_click',{visitorId:currentVisitor(),sessionId:currentSession(),navChannelCode:currentChannel(),firstNavChannelCode:firstChannel(),contentType:'icon',contentId:linkId,searchKeyword:currentKeyword()});
  return request<{ accepted: true }>("/events/link-click", {
    method: "POST",
    body: JSON.stringify({ linkId, visitorId:currentVisitor(), channel: currentChannel(), searchKeyword:currentKeyword(), referrer:document.referrer||"" }),
    keepalive: true,
  });
};
export const trackLinkImpressions = (categoryId: string, linkIds: string[]) => {
  const identity={visitorId:currentVisitor(),sessionId:currentSession(),navChannelCode:currentChannel(),firstNavChannelCode:firstChannel()};
  for(const linkId of linkIds)enqueueAnalyticsEvent('content_impression',{...identity,contentType:'icon',contentId:linkId,categoryId});
  return request<{ accepted: true }>("/events/link-impressions", { method: "POST", body: JSON.stringify({ categoryId, linkIds, visitorId:identity.visitorId, channel:currentChannel() }), keepalive: true });
};
export const trackElement = (type: 'banner-impression' | 'banner-click' | 'popup-impression' | 'popup-click' | 'profile-impression' | 'profile-click', id?: string) => {
  const [contentType,action]=type.split('-');enqueueAnalyticsEvent(action==='click'?'content_click':'content_impression',{visitorId:currentVisitor(),sessionId:currentSession(),navChannelCode:currentChannel(),firstNavChannelCode:firstChannel(),contentType,contentId:id});
  return request<{ accepted: true }>("/events/element", { method: "POST", body: JSON.stringify({ type, id, visitorId:currentVisitor(), channel: currentChannel() }), keepalive: true });
};

export const sendMessage = (profileId: string, message: string) =>
  request<{ id: string; createdAt: string }>("/messages", {
    method: "POST",
    body: JSON.stringify({ profileId, message }),
  });

export interface EnvironmentStat { name:string; count:number; percent:number }
export interface AdminDashboard {
  site: SiteConfig;
  categories: NavCategory[];
  profiles: DatingProfile[];
  clicks: Array<{ linkId: string; count: number }>;
  analytics: {
    linkStats: Array<{ linkId: string; name: string; image: string; category: string; impressions: number; uniqueImpressions:number; clicks: number; uniqueClicks:number; ctr: number }>;
    profileStats: Array<{ profileId: string; name: string; impressions: number; clicks: number; ctr: number }>;
    categoryViews: Record<string, number>;
    bannerImpressions: number; bannerClicks: number;
    bannerStats: Array<{id:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}>;
    popupStats: Array<{id:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}>;
    daily: Record<string, { impressions: number; clicks: number }>;
  };
  traffic: { channel:string;totalPv: number; totalUv: number; uniqueIps: number; daily: Array<{ day: string; pv: number; uv: number; uniqueIps: number; sessions: number; newUsers: number; retention1: number; retention7: number;impressions:number;clicks:number;ctr:number }>; today:{day:string;pv:number;uv:number;uniqueIps:number;sessions:number;impressions:number;clicks:number};yesterday:{day:string;pv:number;uv:number;uniqueIps:number;sessions:number;impressions:number;clicks:number};hourlyUv:Array<{hour:string;today:number;yesterday:number}>;sources:Array<{site:string;pv:number;uv:number;uniqueIps:number;clicks:number}>;ipRecords:Array<{ip:string;pv:number;uv:number;sources:string[]}>;searchKeywords:Array<{keyword:string;pv:number;uv:number;uniqueIps:number;clicks:number;topTarget:string}>;environment:{day:string;sampleSize:number;devices:EnvironmentStat[];browsers:EnvironmentStat[];operatingSystems:EnvironmentStat[];screens:EnvironmentStat[];networks:EnvironmentStat[];languages:EnvironmentStat[];displayModes:EnvironmentStat[]} };
  performance: { botFiltered:number; daily:Array<{day:string;samples:number;lcp:number;cls:number;inp:number;ttfb:number;load:number;config:number}> };
  messages: Array<{
    id: string;
    profileId: string;
    message: string;
    visitorHash: string;
    createdAt: string;
  }>;
  totals: { clicks: number; impressions: number; bannerImpressions: number; bannerClicks: number; profileImpressions: number; profileClicks: number; messages: number };
  agents: Array<{ id:string; account:string; name:string; channelCode:string; promotionUrl:string; status:'active'|'disabled'; createdAt:string; stats:{pv:number;uv:number;outboundClicks:number} }>;
}
export interface AgentDashboard { agent:{name:string;account:string;channelCode:string}; promotionUrl:string; totals:{pv:number;uv:number;outboundClicks:number;ctr:number}; daily:Array<{day:string;pv:number;uv:number;outboundClicks:number}> }
export interface AdminNewsCategory {id:string;name:string;slug:string;enabled:boolean;sort:number}
export interface AdminNewsArticle {id:string;title:string;slug:string;summary:string;cover:string;content:string;source:string;author:string;categoryId:string;tagIds:string[];tags:string[];status:'draft'|'scheduled'|'published'|'offline';featured:boolean;hot:boolean;sort:number;viewCount:number;commentCount:number;publishedAt:string;scheduledAt:string;createdAt:string;updatedAt:string}
export interface AdminNewsData {categories:AdminNewsCategory[];tags:Array<{id:string;name:string;slug:string}>;articles:AdminNewsArticle[]}
export type AdCreativeType='icon'|'banner'|'popup'|'feed';
export interface AdProduct {id:string;name:string;category:string;logo:string;targetUrl:string;description:string;owner:string;status:'active'|'disabled';createdAt:string;updatedAt:string}
export interface AdCreative {id:string;productId:string;name:string;type:AdCreativeType;image:string;title:string;description:string;buttonText:string;targetUrl:string;status:'active'|'disabled';createdAt:string;updatedAt:string}
export interface AdSite {id:string;code:'navigation'|'news';name:string;domain:string;enabled:boolean}
export interface AdPlacement {id:string;siteId:string;code:string;name:string;page:string;allowedTypes:AdCreativeType[];recommendedSize:string;maxItems:number;strategy:'fixed'|'random'|'weighted';enabled:boolean;fallbackCreativeId:string}
export interface AdDelivery {id:string;name:string;productId:string;creativeId:string;placementId:string;status:'draft'|'active'|'paused'|'ended';startAt:string;endAt:string;channels:string[];devices:Array<'all'|'mobile'|'pc'|'tablet'>;weight:number;dailyImpressionLimit:number;userDailyFrequency:number;createdAt:string;updatedAt:string}
export interface AdStat {id:string;name:string;requests:number;fills:number;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;conversions:number;fillRate:number;ctr:number;conversionRate:number;image?:string;type?:AdCreativeType;productId?:string;code?:string;siteId?:string}
export interface AdCenterData {products:AdProduct[];creatives:AdCreative[];sites:AdSite[];placements:AdPlacement[];deliveries:AdDelivery[];overview:{today:Omit<AdStat,'id'|'name'>;total:Omit<AdStat,'id'|'name'>;activeProducts:number;activeDeliveries:number};productStats:AdStat[];creativeStats:AdStat[];placementStats:AdStat[]}
export interface AppPackage {id:string;key:string;name:string;androidPackage:string;iosIdentifier:string;icon:string;navigationUrl:string;landingOrigin?:string;apkUrl:string;status:'active'|'disabled';configVersion:number;createdAt:string;updatedAt:string;landingUrl:string;configUrl:string;androidDownloadUrl:string;iosDownloadUrl:string}
export interface AppPackageData {packages:AppPackage[];channels:Array<{id:string;name:string;channelCode:string;status:'active'|'disabled'}>;daily:Array<{day:string;packages:Record<string,Record<string,{landingViews?:number;landingVisitors?:string[];buttonClicks?:number;buttonVisitors?:string[];downloads:number;launches:number;installs?:number;devices:string[];activeDevices?:string[];dau:number;newUsers:number;retention1Users:number;retention1Rate:number|null;retention3Users:number;retention3Rate:number|null;retention7Users:number;retention7Rate:number|null}>>}>}

const adminToken = () => localStorage.getItem('navigation_admin_token') || '';
const adminRequest = <T>(path: string, init?: RequestInit) =>
  request<T>(`/admin${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${adminToken()}`, ...init?.headers },
  });

export const getLoginCaptcha = () => request<{token:string;image:string}>('/admin/auth/captcha', { method: 'POST', body: '{}' });
export const adminLogin = (account: string, password: string, captchaToken: string, captchaCode: string) =>
  request<{ token: string; role:'admin'|'agent'; admin: { name: string; account: string } }>(
    '/admin/auth/login',
    { method: 'POST', body: JSON.stringify({ account, password, captchaToken, captchaCode }) },
  );
export async function adminSsoLogin() {
  const adToken = localStorage.getItem('ad_admin_token') || '';
  if (!adToken) throw new Error('请先登录广告后台');
  const response = await fetch('/ads/api/v1/admin/navigation-sso', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adToken}` },
    body: '{}',
  });
  const refreshedAdToken = response.headers.get('X-Ad-Admin-Token');
  if (refreshedAdToken) localStorage.setItem('ad_admin_token', refreshedAdToken);
  const payload = await response.json().catch(() => null) as {data?:{assertion:string};error?:{message?:string}} | null;
  if (!response.ok || !payload?.data?.assertion) throw new Error(payload?.error?.message || '广告后台登录已失效，请重新登录');
  return request<{ token: string; role:'admin'; admin: { name: string; account: string } }>('/admin/auth/sso', {
    method: 'POST',
    body: JSON.stringify({ assertion: payload.data.assertion }),
  });
}
export const getAdminDashboard = (channel='') => adminRequest<AdminDashboard>(`/dashboard${channel?`?channel=${encodeURIComponent(channel)}`:''}`);
export const getAdminBootstrap = () => adminRequest<AdminDashboard>('/bootstrap');
export interface ReportingFilter {from:string;to:string;siteId:string;channelId:string;platform:string;attribution:'first'|'last'}
export interface ReportingMeta {sites:Array<{id:string;code:string;name:string;domain:string}>;channels:Array<{id:string;code:string;name:string}>}
export interface ReportingOverview {summary:{pv:number;uv:number;uniqueIps:number;sessions:number;newVisitors:number;impressions:number;clicks:number;searches:number;downloads:number;installs:number;launches:number;errors:number};trend:Array<{day:string;pv:number;uv:number;uniqueIps:number;sessions:number;newVisitors:number;impressions:number;clicks:number;downloads:number;installs:number}>}
const reportingQuery=(filter:ReportingFilter,extra?:Record<string,string|number>)=>new URLSearchParams({...filter,...Object.fromEntries(Object.entries(extra||{}).map(([key,value])=>[key,String(value)]))}).toString();
export const getReportingMeta=()=>adminRequest<ReportingMeta>('/reporting/meta');
export const getReportingOverview=(filter:ReportingFilter)=>adminRequest<ReportingOverview>(`/reporting/overview?${reportingQuery(filter)}`);
export interface NavigationFunnelMetric {attempted:number;arrived:number;loaded:number;arrivalRate:number;loadRate:number;completionRate:number}
export interface NavigationFunnel {targetOrigin:string;summary:NavigationFunnelMetric;trend:Array<NavigationFunnelMetric&{day:string}>}
export const getNavigationFunnel=(filter:Pick<ReportingFilter,'from'|'to'>)=>adminRequest<NavigationFunnel>(`/reporting/navigation-funnel?${new URLSearchParams(filter).toString()}`);
export interface RolloutStatus {mode:'legacy'|'shadow'|'canary'|'v2';canaryPercent:number;requiredDays:number;reconciledDays:number;failures:number;qualified:boolean;useV2:boolean}
export const getRolloutStatus=()=>adminRequest<RolloutStatus>('/rollout/status');
export const setRolloutStatus=(mode:RolloutStatus['mode'],canaryPercent=10,reason='')=>adminRequest<RolloutStatus>('/rollout/status',{method:'PATCH',body:JSON.stringify({mode,canaryPercent,reason})});
export const getAdminNews=()=>adminRequest<AdminNewsData>('/news');
export const getAdCenter=()=>adminRequest<AdCenterData>('/ad-center');
export const getAppPackages=()=>adminRequest<AppPackageData>('/app-packages');
export const saveAppPackage=(value:Omit<AppPackage,'id'|'configVersion'|'createdAt'|'updatedAt'|'landingUrl'|'configUrl'|'androidDownloadUrl'|'iosDownloadUrl'>,id?:string)=>adminRequest<AppPackage>(id?`/app-packages/${id}`:'/app-packages',{method:id?'PUT':'POST',body:JSON.stringify(value)});
export const deleteAppPackage=(id:string)=>adminRequest<{deleted:true}>(`/app-packages/${id}`,{method:'DELETE'});
export const saveAdCenterRecord=<T extends {id:string}>(collection:'products'|'creatives'|'placements'|'deliveries',value:Omit<T,'id'>|T,id?:string)=>adminRequest<T>(`/ad-center/${collection}${id?`/${id}`:''}`,{method:id?'PUT':'POST',body:JSON.stringify(value)});
export const deleteAdCenterRecord=(collection:'products'|'creatives'|'placements'|'deliveries',id:string)=>adminRequest<{deleted:true}>(`/ad-center/${collection}/${id}`,{method:'DELETE'});
export const createNewsCategory=(value:Omit<AdminNewsCategory,'id'>)=>adminRequest<AdminNewsCategory>('/news/categories',{method:'POST',body:JSON.stringify(value)});
export const updateNewsCategory=(value:AdminNewsCategory)=>adminRequest<AdminNewsCategory>(`/news/categories/${value.id}`,{method:'PATCH',body:JSON.stringify(value)});
export const deleteNewsCategory=(id:string)=>adminRequest<{deleted:true}>(`/news/categories/${id}`,{method:'DELETE'});
export type NewsArticleInput=Omit<AdminNewsArticle,'id'|'tagIds'|'viewCount'|'commentCount'|'publishedAt'|'createdAt'|'updatedAt'>;
export const saveNewsArticle=(value:NewsArticleInput,id?:string)=>adminRequest<AdminNewsArticle>(id?`/news/articles/${id}`:'/news/articles',{method:id?'PUT':'POST',body:JSON.stringify(value)});
export const deleteNewsArticle=(id:string)=>adminRequest<{deleted:true}>(`/news/articles/${id}`,{method:'DELETE'});
export const getAdminIconStats = (from:string,to:string,channel:string) => adminRequest<{from:string;to:string;channel:string;linkStats:AdminDashboard['analytics']['linkStats']}>(`/icon-stats?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${channel?`&channel=${encodeURIComponent(channel)}`:''}`);
export interface ElementStat {id:string;name:string;image:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}
export const getAdminElementStats=(type:'profile'|'banner'|'popup',from:string,to:string,channel:string)=>adminRequest<{type:string;from:string;to:string;channel:string;stats:ElementStat[]}>(`/element-stats?type=${type}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${channel?`&channel=${encodeURIComponent(channel)}`:''}`);
export interface IconDetail { link:{id:string;name:string;image:string;category:string};from:string;to:string;channel:string;totals:{impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number};daily:Array<{day:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}>;channels:Array<{channelCode:string;name:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}> }
export const getAdminIconDetail = (linkId:string,from:string,to:string,channel:string) => adminRequest<IconDetail>(`/icon-stats/${encodeURIComponent(linkId)}/detail?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${channel?`&channel=${encodeURIComponent(channel)}`:''}`);
export interface IconDayComparison {link:{id:string;name:string;image:string;category:string};date:string;previousDay:string;channel:string;channels:Array<{channelCode:string;name:string}>;points:Array<{hour:string;todayUniqueVisits:number;yesterdayUniqueVisits:number;todayClicks:number;yesterdayClicks:number;todayUniqueClicks:number;yesterdayUniqueClicks:number}>;totals:{todayUniqueVisits:number;yesterdayUniqueVisits:number;todayClicks:number;yesterdayClicks:number;todayUniqueClicks:number;yesterdayUniqueClicks:number}}
export const getAdminIconDayComparison=(linkId:string,date:string,channel:string)=>adminRequest<IconDayComparison>(`/icon-stats/${encodeURIComponent(linkId)}/day-comparison?date=${encodeURIComponent(date)}${channel?`&channel=${encodeURIComponent(channel)}`:''}`);
export const getAgentDashboard = () => request<AgentDashboard>('/agent/dashboard', { headers:{ Authorization:`Bearer ${adminToken()}` } });
export const createAgent = (payload:{account:string;password:string;name:string}) => adminRequest<AdminDashboard['agents'][number]>('/agents',{method:'POST',body:JSON.stringify(payload)});
export const setAgentStatus = (id:string,status:'active'|'disabled') => adminRequest<{updated:true}>(`/agents/${id}/status`,{method:'PATCH',body:JSON.stringify({status})});
export const saveSiteConfig = (config: SiteConfig) =>
  adminRequest<SiteConfig>('/site', {
    method: 'PATCH',
    body: JSON.stringify(config),
  });
export const publishSite = () =>
  adminRequest<{version:string;content:string;publishedAt:string}>('/publish', { method: 'POST', body: '{}' });
export interface CatalogCreative {
  id:string; productId:string; productName:string; type:'icon'|'banner'|'popup';
  name:string; image:string; targetUrl:string; mime:string; size:number;
  primary:boolean; enabled:boolean; updatedAt:string; tagIds:string[];
  recommended?:boolean;recommendedUntil?:string|null;productCreatedAt?:string;
  categoryId:string; categoryName:string; categoryCode:string;
}
export const getAdvertisingCatalog = () =>
  adminRequest<{version:string;tags:Array<{id:string;name:string;enabled?:boolean}>;categories:Array<{id:string;name:string;code:string}>;creatives:CatalogCreative[]}>('/ad-catalog');
export const applyAdvertisingCreative = (type:'icon'|'banner'|'popup'|'floating',creative:CatalogCreative,categoryId?:string) =>
  adminRequest<{applied:true;id:string}>('/ad-catalog/apply', {
    method:'POST', body:JSON.stringify({type,creative,categoryId}),
  });
export const removeAdvertisingCreative = (type:'icon'|'banner'|'popup'|'floating',creativeId:string,categoryId?:string) =>
  adminRequest<{removed:boolean}>('/ad-catalog/remove', { method:'POST',body:JSON.stringify({type,creativeId,categoryId}) });
export const reorderAdvertisingIcons = (categoryId:string,creativeIds:string[]) =>
  adminRequest<{saved:true}>('/ad-catalog/reorder-icons', {method:'POST',body:JSON.stringify({categoryId,creativeIds})});
export const removeAdminMessage = (id: string) =>
  adminRequest<{ removed: true }>(`/messages/${id}`, { method: 'DELETE' });
export const saveAdminContent = (categories: NavCategory[], profiles: DatingProfile[]) =>
  adminRequest<{ categories: NavCategory[]; profiles: DatingProfile[] }>('/content', {
    method: 'PUT', body: JSON.stringify({ categories, profiles }),
  });
export const saveAdminProfile = (profile: DatingProfile) =>
  adminRequest<DatingProfile>(`/profiles/${encodeURIComponent(profile.id)}`, {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
export async function uploadAdminImage(file: File, onProgress?: (percent: number) => void, purpose = 'general') {
  const form = new FormData();
  form.append('image', file);
  form.append('purpose', purpose);
  return new Promise<{ url: string; size: number }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${apiBase}/admin/assets/upload`);
    request.setRequestHeader('Authorization', `Bearer ${adminToken()}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    request.onerror = () => reject(new Error('上传失败：无法连接服务器，请检查网络'));
    request.onload = () => {
      let payload: { data?: { url: string; size?: number }; error?: { message?: string } } | null = null;
      try { payload = JSON.parse(request.responseText); } catch { payload = null; }
      if (request.status < 200 || request.status >= 300 || !payload?.data) {
        const fallback = request.status === 413 ? '上传失败：文件超过服务器限制' : request.status === 401 ? '上传失败：登录已过期，请重新登录' : `上传失败：服务器返回错误（${request.status}）`;
        reject(new Error(payload?.error?.message || fallback));
        return;
      }
      onProgress?.(100);
      resolve({ url: payload.data.url, size: payload.data.size || file.size });
    };
    request.send(form);
  });
}
export const importProfileImages = () =>
  adminRequest<{ imported: number; profiles: DatingProfile[] }>('/profiles/import-images', { method: 'POST' });
