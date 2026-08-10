export interface SiteConfig {
  domain: string;
  topText: string;
  footerText: string;
  title: string;
  subtitle: string;
  datingPriceText: string;
  adSlots: Array<{id:string;name:string;position:'popup'|'below-banner'|'before-dating'|'after-dating'|'bottom-floating';enabled:boolean;code:string}>;
  bannerImage: string;
  bannerLink: string;
  banners: Array<{id:string;image:string;link:string;enabled:boolean}>;
  popups: Array<{id:string;title:string;description:string;enabled:boolean;image:string;link:string}>;
  popup: {
    title: string;
    description: string;
    enabled: boolean;
    image: string;
    link: string;
  };
}
export interface NavLink { id: string; name: string; url: string; image: string; imageSize?: number; enabled?: boolean }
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
const queryChannel = new URLSearchParams(location.search).get('channel');
if (queryChannel && /^[A-Z0-9]{4,30}$/i.test(queryChannel)) localStorage.setItem('navigation_channel', queryChannel.toUpperCase());
const currentChannel = () => localStorage.getItem('navigation_channel') || undefined;
const currentVisitor = () => { let id=localStorage.getItem('navigation_visitor_id');if(!id){id=crypto.randomUUID();localStorage.setItem('navigation_visitor_id',id);}return id; };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new Error("无法连接服务器，请检查网络后重试");
  }
  const payload = (await response.json().catch(() => null)) as
    | { data?: T; error?: { message?: string; field?: string } }
    | null;
  if (!response.ok) {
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
  let visitorId = localStorage.getItem('navigation_visitor_id');
  if (!visitorId) { visitorId = crypto.randomUUID(); localStorage.setItem('navigation_visitor_id', visitorId); }
  let sessionId = sessionStorage.getItem('navigation_session_id');
  if (!sessionId) { sessionId = crypto.randomUUID(); sessionStorage.setItem('navigation_session_id', sessionId); }
  return request<{ accepted: true }>("/events/visit", { method: "POST", body: JSON.stringify({ visitorId, sessionId, channel: currentChannel() }), keepalive: true });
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

export const trackLinkClick = (linkId: string) =>
  request<{ accepted: true }>("/events/link-click", {
    method: "POST",
    body: JSON.stringify({ linkId, visitorId:currentVisitor(), channel: currentChannel() }),
    keepalive: true,
  });
export const trackLinkImpressions = (categoryId: string, linkIds: string[]) =>
  request<{ accepted: true }>("/events/link-impressions", { method: "POST", body: JSON.stringify({ categoryId, linkIds, visitorId:currentVisitor(), channel:currentChannel() }), keepalive: true });
export const trackElement = (type: 'banner-impression' | 'banner-click' | 'popup-impression' | 'popup-click' | 'profile-impression' | 'profile-click', id?: string) =>
  request<{ accepted: true }>("/events/element", { method: "POST", body: JSON.stringify({ type, id, visitorId:currentVisitor(), channel: currentChannel() }), keepalive: true });

export const sendMessage = (profileId: string, message: string) =>
  request<{ id: string; createdAt: string }>("/messages", {
    method: "POST",
    body: JSON.stringify({ profileId, message }),
  });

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
  traffic: { totalPv: number; totalUv: number; uniqueIps: number; daily: Array<{ day: string; pv: number; uv: number; uniqueIps: number; sessions: number; newUsers: number; retention1: number; retention7: number;impressions:number;clicks:number;ctr:number }>; today:{day:string;pv:number;uv:number;uniqueIps:number;sessions:number;impressions:number;clicks:number};yesterday:{day:string;pv:number;uv:number;uniqueIps:number;sessions:number;impressions:number;clicks:number};hourlyUv:Array<{hour:string;today:number;yesterday:number}> };
  performance: { botFiltered:number; daily:Array<{day:string;samples:number;lcp:number;cls:number;inp:number;ttfb:number;load:number;config:number}> };
  messages: Array<{
    id: string;
    profileId: string;
    message: string;
    visitorHash: string;
    createdAt: string;
  }>;
  totals: { clicks: number; impressions: number; bannerImpressions: number; bannerClicks: number; profileImpressions: number; profileClicks: number; messages: number };
  agents: Array<{ id:string; account:string; name:string; channelCode:string; status:'active'|'disabled'; createdAt:string; stats:{pv:number;uv:number;outboundClicks:number} }>;
}
export interface AgentDashboard { agent:{name:string;account:string;channelCode:string}; promotionUrl:string; totals:{pv:number;uv:number;outboundClicks:number;ctr:number}; daily:Array<{day:string;pv:number;uv:number;outboundClicks:number}> }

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
export const getAdminDashboard = () => adminRequest<AdminDashboard>('/dashboard');
export const getAdminIconStats = (from:string,to:string,channel:string) => adminRequest<{from:string;to:string;channel:string;linkStats:AdminDashboard['analytics']['linkStats']}>(`/icon-stats?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${channel?`&channel=${encodeURIComponent(channel)}`:''}`);
export interface ElementStat {id:string;name:string;image:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}
export const getAdminElementStats=(type:'profile'|'banner'|'popup',from:string,to:string,channel:string)=>adminRequest<{type:string;from:string;to:string;channel:string;stats:ElementStat[]}>(`/element-stats?type=${type}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${channel?`&channel=${encodeURIComponent(channel)}`:''}`);
export interface IconDetail { link:{id:string;name:string;image:string;category:string};from:string;to:string;channel:string;totals:{impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number};daily:Array<{day:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}>;channels:Array<{channelCode:string;name:string;impressions:number;uniqueImpressions:number;clicks:number;uniqueClicks:number;ctr:number}> }
export const getAdminIconDetail = (linkId:string,from:string,to:string,channel:string) => adminRequest<IconDetail>(`/icon-stats/${encodeURIComponent(linkId)}/detail?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${channel?`&channel=${encodeURIComponent(channel)}`:''}`);
export interface IconDayComparison {link:{id:string;name:string;image:string;category:string};date:string;previousDay:string;channel:string;points:Array<{hour:string;todayUniqueVisits:number;yesterdayUniqueVisits:number;todayClicks:number;yesterdayClicks:number;todayUniqueClicks:number;yesterdayUniqueClicks:number}>;totals:{todayUniqueVisits:number;yesterdayUniqueVisits:number;todayClicks:number;yesterdayClicks:number;todayUniqueClicks:number;yesterdayUniqueClicks:number}}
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
