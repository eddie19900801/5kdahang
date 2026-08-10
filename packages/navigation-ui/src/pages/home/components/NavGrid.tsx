import { useEffect, useRef, useState } from 'react';
import { trackLinkClick, trackLinkImpressions } from '@/lib/api';
import type { NavCategory } from '@/lib/api';
import EncryptedImage, { EncryptedVideo } from '@/components/EncryptedImage';

export default function NavGrid({
  categories,
  onCategoryChange,
  contentCategory,
}: {
  categories: NavCategory[];
  onCategoryChange?: (category: NavCategory) => void;
  contentCategory?: string;
}) {
  const [activeCategory, setActiveCategory] = useState<string>(categories[0]?.id || '');
  const [clickedId, setClickedId] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Set<string>>(new Set());
  const gridRef = useRef<HTMLDivElement>(null);
  const seenImpressions = useRef(new Set<string>());

  useEffect(() => {
    setActiveCategory(categories[0]?.id || '');
    setClickedId(null);
    if (categories[0]) onCategoryChange?.(categories[0]);
    // The category list only changes when site content is loaded or refreshed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories]);

  const currentCategory = categories.find((c) => c.id === activeCategory) || categories[0];
  useEffect(() => {
    if (!currentCategory || currentCategory.name === contentCategory || !gridRef.current) return;
    const timers = new Map<string, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.linkId || '';
        const key = `${currentCategory.id}:${id}`;
        if (entry.isIntersecting && entry.intersectionRatio >= .5 && !seenImpressions.current.has(key) && !timers.has(id)) {
          timers.set(id, window.setTimeout(() => {
            seenImpressions.current.add(key); timers.delete(id);
            void trackLinkImpressions(currentCategory.id, [id]).catch(() => undefined);
          }, 400));
        } else if (!entry.isIntersecting && timers.has(id)) {
          window.clearTimeout(timers.get(id)); timers.delete(id);
        }
      }
    }, { threshold: [.5] });
    gridRef.current.querySelectorAll<HTMLElement>('[data-link-id]').forEach((element) => observer.observe(element));
    return () => { observer.disconnect(); timers.forEach((timer)=>window.clearTimeout(timer)); };
  }, [currentCategory, contentCategory]);
  if (!currentCategory) return null;

  const handleTabClick = (id: string) => {
    setActiveCategory(id);
    setClickedId(null);
    const category = categories.find((item) => item.id === id);
    if (category) onCategoryChange?.(category);
  };

  const handleEnter = (linkId: string, url: string) => {
    setClickedId(linkId);
    void trackLinkClick(linkId).catch(() => undefined);
    setTimeout(() => {
      setClickedId(null);
      window.open(url, '_blank');
    }, 200);
  };

  const handleImgError = (linkId: string) => {
    setImgErrors((prev) => new Set(prev).add(linkId));
  };

  return (
    <div>
      {/* Category Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-1.5">
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => handleTabClick(cat.id)}
            className={`relative flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 cursor-pointer whitespace-nowrap ${
              activeCategory === cat.id ? 'text-white' : 'text-[#999] hover:text-[#ccc]'
            }`}
            style={{
              backgroundColor: activeCategory === cat.id ? 'var(--color-primary)' : 'var(--color-bg-card)',
            }}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Links Grid */}
      {currentCategory.name !== contentCategory && <div ref={gridRef} className="grid grid-cols-5 gap-x-0.5 gap-y-0.5">
        {currentCategory.links.filter((link)=>link.enabled!==false).map((link) => {
          const isClicked = clickedId === link.id;
          const hasError = imgErrors.has(link.id);
          return (
            <button
              key={link.id}
              data-link-id={link.id}
              onClick={() => handleEnter(link.id, link.url)}
              className="flex min-w-0 flex-col items-center rounded-xl py-1 px-0.5 transition-all duration-200 active:scale-95 cursor-pointer group"
              style={{
                backgroundColor: isClicked ? 'rgba(233, 30, 99, 0.08)' : 'transparent',
              }}
            >
              {/* Logo - no background box */}
              <div className="flex w-full max-w-[72px] aspect-square items-center justify-center rounded-xl mb-0.5 overflow-hidden transition-transform duration-200 group-hover:scale-105">
                {hasError ? (
                  <span
                    className="text-3xl font-bold"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    {link.name.charAt(0).toUpperCase()}
                  </span>
                ) : /\.mp4(?:$|\?)|[?&]media=video/i.test(link.image) ? (
                  <EncryptedVideo
                    src={link.image}
                    className="w-full h-full object-cover rounded-xl"
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    onError={() => handleImgError(link.id)}
                  />
                ) : (
                  <EncryptedImage
                    src={link.image}
                    alt={link.name}
                    className="w-full h-full object-cover rounded-xl"
                    loading="lazy"
                    decoding="async"
                    onError={() => handleImgError(link.id)}
                  />
                )}
              </div>

              {/* Name */}
              <span
                className="text-sm font-medium text-center truncate w-full leading-tight transition-colors duration-200 group-hover:text-white"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {link.name}
              </span>
            </button>
          );
        })}
      </div>}
    </div>
  );
}
