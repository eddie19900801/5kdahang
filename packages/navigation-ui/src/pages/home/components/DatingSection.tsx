import { useMemo, useRef } from 'react';
import type { DatingProfile } from '@/mocks/datingProfiles';
import { trackElement, trackStaticAdClick, trackStaticAdImpression, trackedAdClickUrl } from '@/lib/api';
import EncryptedImage from '@/components/EncryptedImage';

const DISTANCE_CACHE_KEY = '5k-dating-distances-v1';

function loadProfileDistances(profileIds: string[]) {
  let cached: Record<string, number> = {};
  try { cached = JSON.parse(localStorage.getItem(DISTANCE_CACHE_KEY) || '{}'); } catch { /* ignore */ }
  let changed = false;
  for (const id of profileIds) {
    if (typeof cached[id] !== 'number' || cached[id] < .5 || cached[id] > 3) {
      cached[id] = Number((.5 + Math.random() * 2.5).toFixed(1));
      changed = true;
    }
  }
  if (changed) try { localStorage.setItem(DISTANCE_CACHE_KEY, JSON.stringify(cached)); } catch { /* ignore */ }
  return cached;
}

type DatingBanner = { id: string; image: string; link: string; enabled: boolean; adTrackingToken?: string };

function DatingInlineBanner({ banner }: { banner: DatingBanner }) {
  const tracked = useRef(false);
  const recordImpression = () => {
    if (tracked.current) return;
    tracked.current = true;
    void trackElement('banner-impression', banner.id).catch(() => undefined);
    void trackStaticAdImpression(banner.adTrackingToken).catch(() => undefined);
  };
  const content = <EncryptedImage
    src={banner.image}
    alt="广告 Banner"
    className="block h-auto w-full select-none object-contain"
    loading="lazy"
    decoding="async"
    draggable={false}
    onLoad={recordImpression}
  />;
  return <div className="my-3 w-full overflow-hidden bg-[#11151d]">
    {banner.link
      ? <a href={trackedAdClickUrl(banner.link,banner.adTrackingToken)} target="_blank" rel="noreferrer" className="block w-full" onClick={() => {void trackElement('banner-click', banner.id).catch(() => undefined);void trackStaticAdClick(banner.adTrackingToken).catch(()=>undefined);}}>{content}</a>
      : content}
  </div>;
}

export default function DatingSection({ profiles, banners = [] }: { profiles: DatingProfile[]; banners?: DatingBanner[] }) {
  const distances = useMemo(() => loadProfileDistances(profiles.map(item => item.id)), [profiles]);
  const viewed = useRef(new Set<string>());
  const enabledBanners = banners.filter(item => item.enabled && item.image);
  const groups = Array.from({ length: Math.ceil(profiles.length / 4) }, (_, index) => profiles.slice(index * 4, index * 4 + 4));

  const openProfile = (profile: DatingProfile) => {
    void trackElement('profile-click', profile.id).catch(() => undefined);
    if (profile.targetUrl) window.open(profile.targetUrl, '_blank', 'noopener,noreferrer');
  };

  return <section className="mt-4">
    <div className="mb-2 flex items-center gap-1.5">
      <div className="h-4 w-1 rounded-full" style={{ backgroundColor: 'var(--color-primary)' }} />
      <h2 className="text-sm font-semibold" style={{ color: 'var(--color-text)', fontFamily: 'var(--font-heading)' }}>交友</h2>
      <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>附近的人</span>
    </div>
    {groups.map((group, groupIndex) => <div key={group[0]?.id || groupIndex}>
      <div className="columns-2 gap-2">
      {group.map((profile, itemIndex) => {
        const index = groupIndex * 4 + itemIndex;
        return <article key={profile.id} className="mb-2 break-inside-avoid overflow-hidden rounded-xl bg-[#11151d] shadow-lg">
        <button type="button" onClick={() => openProfile(profile)} className="block w-full cursor-pointer text-left active:scale-[.99]">
          <div className="relative overflow-hidden" style={{ aspectRatio: index % 3 === 1 ? '4 / 5' : index % 3 === 2 ? '3 / 4.25' : '3 / 4' }}>
            <EncryptedImage src={profile.image} alt={profile.name} className="h-full w-full select-none object-cover" loading="lazy" decoding="async" draggable={false} onLoad={() => {
              if (viewed.current.has(profile.id)) return;
              viewed.current.add(profile.id);
              void trackElement('profile-impression', profile.id).catch(() => undefined);
            }} />
            <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1">
              <i className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00e676]" />
              <span className="text-[9px] text-white">在线</span>
            </div>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-2.5 pb-2.5 pt-12 text-white">
              <div className="flex items-end gap-1">
                <b className="truncate text-base">{profile.name}</b><span className="shrink-0 text-[10px] text-white/75">{profile.age}岁</span>
                <span className="ml-auto shrink-0 text-[9px] text-white/75"><i className="ri-map-pin-fill" /> {(distances[profile.id] ?? .5).toFixed(1)}公里</span>
              </div>
            </div>
          </div>
          {profile.priceText && <p className="whitespace-pre-wrap break-words px-2.5 pb-1 pt-2 text-[10px] leading-[1.45] text-white/75">{profile.priceText}</p>}
          <span className="mx-2 mb-2 mt-1 flex h-8 items-center justify-center rounded-lg bg-[#f3125d] text-xs font-semibold text-white shadow-[0_6px_16px_rgba(243,18,93,.24)]">
            <i className="ri-heart-3-fill mr-1" />立即预约
          </span>
        </button>
      </article>;
      })}
      </div>
      {enabledBanners.length > 0 && <DatingInlineBanner banner={enabledBanners[groupIndex % enabledBanners.length]} />}
    </div>)}
  </section>;
}
