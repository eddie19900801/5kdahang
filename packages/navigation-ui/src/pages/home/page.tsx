import Banner from './components/Banner';
import NavGrid from './components/NavGrid';
import DatingSection from './components/DatingSection';
import BigImagePopup from './components/BigImagePopup';
import { AdScriptLoader, AdSlot } from './components/ThirdPartyAds';
import { trackNavigationPerformance, trackVisit, type SiteContent } from '@/lib/api';
import { useEffect, useState } from 'react';

const siteContentCacheKey = '5k-site-content-v2';

function readCachedSiteContent(): SiteContent | null {
  try {
    const value = localStorage.getItem(siteContentCacheKey);
    return value ? JSON.parse(value) as SiteContent : null;
  } catch {
    return null;
  }
}

async function getPublishedSiteContent() {
  const response = await fetch(`/site-data/current.json?v=${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('静态站点内容加载失败');
  return response.json() as Promise<SiteContent>;
}

export default function Home() {
  const [config, setConfig] = useState<SiteContent | null>(readCachedSiteContent);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    const started = performance.now();
    void trackVisit().catch(() => undefined);
    void getPublishedSiteContent().then((fresh) => {
      setConfig(fresh);
      setLoadFailed(false);
      try { localStorage.setItem(siteContentCacheKey, JSON.stringify(fresh)); } catch { /* Storage can be disabled. */ }
      trackNavigationPerformance(performance.now() - started);
    }).catch(() => setLoadFailed(true));
  }, []);
  if (!config) return <div className="min-h-screen w-full max-w-[480px] mx-auto px-2.5 pt-4" style={{backgroundColor:'var(--color-bg)'}}>{loadFailed?<div className="flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-gray-400"><span>内容加载失败</span><button className="rounded-full px-5 py-2 text-white" style={{backgroundColor:'var(--color-primary)'}} onClick={()=>location.reload()}>重新加载</button></div>:<><div className="encrypted-asset-placeholder h-12 rounded-xl"/><div className="encrypted-asset-placeholder mt-4 aspect-[8/3]"/><div className="grid grid-cols-5 gap-1 mt-4">{Array.from({length:15},(_,index)=><div key={index} className="encrypted-asset-placeholder aspect-square rounded-xl"/>)}</div></>}</div>;
  const profiles = config.profiles;
  const datingLinks = config.categories.find((category) => category.name === '美女空降')?.links.filter((link)=>link.enabled!==false) || [];
  const linkedProfiles = profiles.map((profile, index) => ({
    ...profile,
    targetUrl: profile.targetUrl || datingLinks[index % Math.max(datingLinks.length, 1)]?.url || '',
  }));
  const favoriteSite = async () => {
    try { await navigator.clipboard.writeText(location.href); } catch { /* Clipboard may be blocked by the browser. */ }
    const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent);
    const isMobile = /Android|Mobile/i.test(navigator.userAgent) || isIOS;
    if (isIOS) window.alert('网址已复制。请点击浏览器“分享”按钮，然后选择“添加到个人收藏”或“添加到主屏幕”。');
    else if (isMobile) window.alert('网址已复制。请打开浏览器菜单，选择“添加书签”或“添加到主屏幕”。');
    else window.alert(`网址已复制。请按 ${/Mac/i.test(navigator.platform) ? 'Command + D' : 'Ctrl + D'} 添加到收藏夹。`);
  };
  return (
    <>
    <AdScriptLoader slots={config.adSlots||[]} />
    <AdSlot slots={config.adSlots||[]} position="popup"/>
    <BigImagePopup config={config} />
    <div className="fixed top-0 left-1/2 z-50 w-full max-w-[480px] -translate-x-1/2 px-2.5 sm:px-3 pt-2" style={{ background: 'linear-gradient(to bottom, var(--color-bg) 78%, transparent)' }}>
      <div
        className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl"
        style={{ backgroundColor: 'rgba(233,30,99,0.16)', border: '1px solid rgba(233,30,99,0.32)', backdropFilter: 'blur(12px)' }}
      >
        <div className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--color-primary)' }} />
        <p className="nav-top-text-wave text-sm font-semibold text-center" style={{ color: 'var(--color-primary)' }} aria-label={config.topText}>
          {[...config.topText].map((character,index)=><span key={`${character}-${index}`} aria-hidden="true" style={{animationDelay:`${index*70}ms`}}>{character===' '?'\u00a0':character}</span>)}
        </p>
        <div className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--color-primary)' }} />
      </div>
    </div>
    <div
      data-content-version={config.version || 'legacy'}
      className="min-h-screen w-full max-w-[480px] mx-auto px-2.5 sm:px-3 pt-20 pb-8 overflow-x-hidden"
      style={{ backgroundColor: 'var(--color-bg)' }}
    >
      {/* Banner */}
      <Banner config={config} />
      <AdSlot slots={config.adSlots||[]} position="below-banner" />

      {/* Quick Links Section */}
      <section className="mt-3">
        <NavGrid
          categories={config.categories}
          contentCategory="美女空降"
        />
      </section>

      <AdSlot slots={config.adSlots||[]} position="before-dating" />

      {/* Dating remains visible on the home page. Selecting 美女空降 hides its icon grid above. */}
      <DatingSection profiles={linkedProfiles} />
      <AdSlot slots={config.adSlots||[]} position="after-dating" />

      {/* Footer */}
      <footer
        className="mt-5 pt-4 text-center"
        style={{ borderTop: '1px solid var(--color-border)' }}
      >
        <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          18+ 成人导航站 · 未成年人禁止访问
        </p>
        <button
          type="button"
          onClick={() => void favoriteSite()}
          className="mt-3 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full"
          style={{ backgroundColor: 'rgba(233,30,99,0.12)', border: '1px solid rgba(233,30,99,0.2)' }}
        >
          <i className="ri-bookmark-3-line text-sm" style={{ color: 'var(--color-primary)' }} />
          <p className="text-sm font-semibold" style={{ color: 'var(--color-primary)' }}>
            点击收藏，永不迷路
          </p>
        </button>
        {config.footerText && <p className="mt-4 text-sm leading-relaxed text-center" style={{color:'var(--color-text-secondary)',whiteSpace:'pre-line'}}>{config.footerText}</p>}
      </footer>
    </div>
    <AdSlot slots={config.adSlots||[]} position="bottom-floating" />
    </>
  );
}
