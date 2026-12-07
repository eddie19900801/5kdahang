import { useEffect, useMemo, useRef, useState } from 'react';
import type { SiteConfig } from '@/lib/api';
import { trackElement, trackStaticAdClick, trackStaticAdImpression, trackedAdClickUrl } from '@/lib/api';
import EncryptedImage from '@/components/EncryptedImage';

export default function BottomFloatingBanner({ config }: { config: SiteConfig }) {
  const banner = useMemo(() => {
    return (config.floatingAds || []).find(item => item.enabled && item.image);
  }, [config.floatingAds]);
  const [visible, setVisible] = useState(Boolean(banner));
  const viewed = useRef(false);

  useEffect(() => {
    setVisible(Boolean(banner));
  }, [banner]);

  if (!banner || !visible) return null;
  return <aside className="fixed inset-x-0 bottom-0 z-[9998] mx-auto w-full max-w-[480px] animate-[slideUp_.32s_ease-out] bg-black pb-[env(safe-area-inset-bottom)]">
    <div className="relative w-full border-t border-white/15 bg-black shadow-[0_-10px_35px_rgba(0,0,0,.65)]">
      <button type="button" aria-label="关闭底部广告" className="absolute right-2 top-2 z-10 flex h-7 min-w-12 items-center justify-center rounded-md border border-white/25 bg-black/75 px-2 text-xs font-medium text-white shadow-md" onClick={() => {
        setVisible(false);
      }}>关闭</button>
      {banner.link ? <a href={trackedAdClickUrl(banner.link,banner.adTrackingToken)} target="_blank" rel="noopener noreferrer" className="block w-full" onClick={() => {void trackElement('banner-click', banner.id).catch(() => undefined);void trackStaticAdClick(banner.adTrackingToken).catch(()=>undefined);}}>
        <EncryptedImage src={banner.image} alt="底部推荐广告" className="block h-[clamp(100px,20dvh,180px)] w-full select-none object-contain" decoding="async" draggable={false} onLoad={() => {
          if (viewed.current) return;
          viewed.current = true;
          void trackElement('banner-impression', banner.id).catch(() => undefined);
          void trackStaticAdImpression(banner.adTrackingToken).catch(() => undefined);
        }} />
      </a> : <EncryptedImage src={banner.image} alt="底部推荐广告" className="block h-[clamp(100px,20dvh,180px)] w-full select-none object-contain" decoding="async" draggable={false} onLoad={() => {
        if (viewed.current) return;
        viewed.current = true;
        void trackElement('banner-impression', banner.id).catch(() => undefined);
        void trackStaticAdImpression(banner.adTrackingToken).catch(() => undefined);
      }} />}
    </div>
  </aside>;
}
