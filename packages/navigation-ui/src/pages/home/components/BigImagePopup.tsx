import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SiteConfig } from '@/lib/api';
import { resolveEncryptedSource } from '@/components/EncryptedImage';
import { trackElement } from '@/lib/api';

export default function BigImagePopup({ config }: { config: SiteConfig }) {
  const popups = useMemo(() => {
    const configured = config.popups?.length ? config.popups : [{ id: 'popup-legacy', ...config.popup }];
    return configured.filter((item) => item.enabled && item.image);
  }, [config.popups, config.popup]);
  const popupKey = popups.map((item) => `${item.id}:${item.image}`).join('|');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const current = popups[currentIndex];

  useEffect(() => setCurrentIndex(0), [popupKey]);

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => {
      setVisible(false);
      setImageUrl('');
      setClosing(false);
      setCurrentIndex((index) => index + 1);
    }, 240);
  }, [closing]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    setVisible(false);
    setClosing(false);
    setImageUrl('');
    if (!current) return () => { active = false; };
    const loadPopup = () => {
      void resolveEncryptedSource(current.image).then((resolved) => {
        if (!active) return;
        const preload = new Image();
        preload.onload = () => {
          if (!active) return;
          setImageUrl(resolved);
          setVisible(true);
          void trackElement('popup-impression',current.id).catch(() => undefined);
        };
        preload.src = resolved;
      }).catch(() => {
        if (active) setCurrentIndex((index) => index + 1);
      });
    };
    timer = window.setTimeout(loadPopup, currentIndex === 0 && document.readyState !== 'complete' ? 900 : 100);
    return () => { active = false; if (timer) window.clearTimeout(timer); };
  }, [current?.id, current?.image, currentIndex]);

  useEffect(() => {
    if (!visible) return;
    document.body.classList.add('nav-popup-open');
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('nav-popup-open');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible, close]);

  if (!current || !visible || !imageUrl) return null;

  const image = (
    <img
      src={imageUrl}
      alt={current.title || '推荐广告'}
      className="block h-auto max-h-[82dvh] w-auto max-w-[94vw] object-contain select-none"
      draggable={false}
    />
  );

  return (
    <div className={`fixed inset-0 z-[2147483647] flex items-center justify-center p-3 transition-opacity duration-200 ${closing ? 'opacity-0' : 'opacity-100'}`}>
      <button aria-label="关闭广告" className="absolute inset-0 cursor-default bg-black/85 backdrop-blur-sm" onClick={close} />
      <div className={`relative max-h-[90dvh] max-w-[96vw] overflow-visible rounded-2xl bg-black shadow-2xl transition-transform duration-200 ${closing ? 'scale-95' : 'scale-100'}`}>
        <button type="button" aria-label="关闭" onClick={close} className="absolute -right-2 -top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-black/80 text-xl text-white shadow-lg">
          <i className="ri-close-line" />
        </button>
        <div className="overflow-hidden rounded-2xl">
          {current.link ? (
            <a href={current.link} target="_blank" rel="noopener noreferrer" className="block" onClick={(event)=>{
              event.preventDefault();
              event.stopPropagation();
              void trackElement('popup-click',current.id).catch(()=>undefined);
              window.open(current.link,'_blank','noopener,noreferrer');
              close();
            }}>{image}</a>
          ) : image}
        </div>
      </div>
    </div>
  );
}
