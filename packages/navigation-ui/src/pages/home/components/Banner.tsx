import type { SiteConfig } from '@/lib/api';
import { trackElement } from '@/lib/api';
import { useEffect, useState } from 'react';
import EncryptedImage from '@/components/EncryptedImage';

export default function Banner({ config }: { config: SiteConfig }) {
  const banners = config.banners?.filter((item)=>item.enabled) || [];
  const [active, setActive] = useState(0);
  const banner=banners[active];
  useEffect(() => { setActive(0); }, [banners.length]);
  useEffect(() => {
    if (!banner) return;
    void trackElement('banner-impression',banner.id).catch(() => undefined);
  }, [banner?.id]);
  useEffect(() => {
    if (banners.length < 2) return;
    const timer=window.setInterval(()=>setActive(index=>(index+1)%banners.length),5000);
    return ()=>window.clearInterval(timer);
  }, [banners.length]);
  if (!banner) return null;
  const content = (
    <div className="relative w-full aspect-[8/3] min-h-[120px] overflow-hidden">
      {/* Background image */}
      <EncryptedImage
        src={banner.image}
        alt="banner"
        className="absolute inset-0 w-full h-full object-cover"
        decoding="async"
        fetchPriority="high"
      />
      {banners.length>1&&<div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5">{banners.map((item,index)=><button key={item.id} aria-label={`Banner ${index+1}`} className={`h-1.5 rounded-full transition-all ${index===active?'w-5 bg-white':'w-1.5 bg-white/50'}`} onClick={(event)=>{event.preventDefault();setActive(index);}}/>)}</div>}
    </div>
  );
  return banner.link ? <a href={banner.link} target="_blank" rel="noreferrer" onClick={() => void trackElement('banner-click',banner.id).catch(() => undefined)}>{content}</a> : content;
}
