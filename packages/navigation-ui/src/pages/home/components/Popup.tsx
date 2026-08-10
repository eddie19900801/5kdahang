import { useState, useEffect, useCallback } from 'react';
import type { SiteConfig } from '@/lib/api';

export default function Popup({ config }: { config: SiteConfig['popup'] }) {
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => {
      setVisible(false);
      setClosing(false);
    }, 300);
  }, []);

  useEffect(() => {
    const hasVisited = localStorage.getItem('h5-nav-visited');
    if (!hasVisited && config.enabled) {
      const timer = setTimeout(() => setVisible(true), 500);
      localStorage.setItem('h5-nav-visited', 'true');
      return () => clearTimeout(timer);
    }
  }, [config.enabled]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-6">
      {/* Backdrop */}
      <div
        className={`absolute inset-0 transition-opacity duration-300 ${
          closing ? 'opacity-0' : 'opacity-100'
        }`}
        style={{ backgroundColor: 'rgba(0,0,0,0.75)' }}
        onClick={close}
      />

      {/* Modal */}
      <div
        className={`relative w-full max-w-sm rounded-2xl p-6 transition-all duration-300 ${
          closing ? 'opacity-0 scale-90 translate-y-4' : 'opacity-100 scale-100 translate-y-0'
        }`}
        style={{
          backgroundColor: 'var(--color-bg-card)',
          border: '1px solid var(--color-border)',
        }}
      >
        {/* Close button */}
        <button
          onClick={close}
          className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-full transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--color-bg)' }}
        >
          <i className="ri-close-line" style={{ color: 'var(--color-text-muted)' }} />
        </button>

        {/* Icon */}
        <div
          className="w-14 h-14 mx-auto flex items-center justify-center rounded-full mb-4"
          style={{
            backgroundColor: 'var(--color-bg)',
            border: '1px solid var(--color-primary)',
          }}
        >
          <i className="ri-compass-3-line text-2xl" style={{ color: 'var(--color-primary)' }} />
        </div>

        {/* Title */}
        <h3
          className="text-lg font-semibold text-center"
          style={{ color: 'var(--color-text)', fontFamily: 'var(--font-heading)' }}
        >
          {config.title}
        </h3>

        {/* Description */}
        <p
          className="text-sm text-center mt-2 leading-relaxed"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          {config.description}
        </p>

        {/* Confirm button */}
        <button
          onClick={close}
          className="w-full mt-5 py-3 rounded-xl font-medium text-sm transition-all duration-200 cursor-pointer whitespace-nowrap active:scale-95"
          style={{
            backgroundColor: 'var(--color-primary)',
            color: '#fff',
          }}
        >
          开始使用
        </button>
      </div>
    </div>
  );
}
