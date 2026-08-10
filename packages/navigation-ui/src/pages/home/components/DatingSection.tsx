import type { DatingProfile } from '@/mocks/datingProfiles';
import { useState, useRef, useCallback, useMemo } from 'react';
import { useEffect } from 'react';
import { trackElement } from '@/lib/api';
import EncryptedImage from '@/components/EncryptedImage';

const SWIPE_THRESHOLD = 80;
const CARD_ROTATION_FACTOR = 0.06;
const DISTANCE_CACHE_KEY = '5k-dating-distances-v1';

function loadProfileDistances(profileIds: string[]) {
  let cached: Record<string, number> = {};
  try {
    cached = JSON.parse(localStorage.getItem(DISTANCE_CACHE_KEY) || '{}') as Record<string, number>;
  } catch { /* Ignore unavailable or invalid local storage. */ }
  let changed = false;
  for (const id of profileIds) {
    if (typeof cached[id] !== 'number' || cached[id] < 0.5 || cached[id] > 3) {
      cached[id] = Number((0.5 + Math.random() * 2.5).toFixed(1));
      changed = true;
    }
  }
  if (changed) {
    try { localStorage.setItem(DISTANCE_CACHE_KEY, JSON.stringify(cached)); } catch { /* Storage can be disabled. */ }
  }
  return cached;
}

export default function DatingSection({ profiles }: { profiles: DatingProfile[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [likedId, setLikedId] = useState<string | null>(null);
  const [direction, setDirection] = useState<'left' | 'right' | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const distances = useMemo(() => loadProfileDistances(profiles.map((profile) => profile.id)), [profiles]);

  const startX = useRef(0);
  const startY = useRef(0);

  const currentProfile = profiles[currentIndex];
  const nextProfile = profiles[currentIndex + 1];
  const nextNextProfile = profiles[currentIndex + 2];
  const fourthProfile = profiles[currentIndex + 3];

  useEffect(() => {
    if (currentProfile) void trackElement('profile-impression', currentProfile.id).catch(() => undefined);
  }, [currentProfile]);

  const animateOut = useCallback((dir: 'left' | 'right') => {
    setDirection(dir);
    setOffset({ x: 0, y: 0 });
    if (dir === 'right') {
      setLikedId(currentProfile?.id || null);
      setTimeout(() => setLikedId(null), 800);
    }
    setTimeout(() => {
      setDirection(null);
      setCurrentIndex((prev) => prev + 1);
    }, 350);
  }, [currentProfile]);

  const handleStart = useCallback((clientX: number, clientY: number) => {
    setIsDragging(true);
    startX.current = clientX;
    startY.current = clientY;
    setOffset({ x: 0, y: 0 });
  }, []);

  const handleMove = useCallback((clientX: number, clientY: number) => {
    if (!isDragging) return;
    setOffset({
      x: clientX - startX.current,
      y: clientY - startY.current,
    });
  }, [isDragging]);

  const handleEnd = useCallback(() => {
    if (!isDragging) return;
    setIsDragging(false);
    if (offset.x > SWIPE_THRESHOLD) {
      animateOut('right');
    } else if (offset.x < -SWIPE_THRESHOLD) {
      animateOut('left');
    } else {
      setOffset({ x: 0, y: 0 });
    }
  }, [isDragging, offset.x, animateOut]);

  const handleMouseDown = (e: React.MouseEvent) => handleStart(e.clientX, e.clientY);
  const handleMouseMove = (e: React.MouseEvent) => handleMove(e.clientX, e.clientY);
  const handleMouseUp = () => handleEnd();
  const handleMouseLeave = () => { if (isDragging) handleEnd(); };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    handleStart(t.clientX, t.clientY);
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    const t = e.touches[0];
    handleMove(t.clientX, t.clientY);
  };
  const handleTouchEnd = () => handleEnd();

  const getCardStyle = (idx: number) => {
    const inset = (3 - idx) * 10; // 30, 20, 10, 0
    const topOffset = idx * 10;   // 0, 10, 20, 30
    const opacityList = [1, 0.75, 0.45, 0.22];
    const zIndexList = [40, 30, 20, 10];

    if (idx === 0) {
      const rotate = offset.x * CARD_ROTATION_FACTOR;
      const transform = direction === 'right'
        ? 'translate(400px, 0) rotate(24deg)'
        : direction === 'left'
        ? 'translate(-400px, 0) rotate(-24deg)'
        : `translate(${offset.x}px, ${offset.y}px) rotate(${rotate}deg)`;
      return {
        left: inset,
        right: inset,
        top: topOffset,
        aspectRatio: '3 / 4',
        zIndex: zIndexList[idx],
        transform,
        opacity: opacityList[idx],
        transition: direction ? 'transform 0.35s ease-out' : isDragging ? 'none' : 'transform 0.3s ease-out',
      };
    }
    return {
      left: inset,
      right: inset,
      top: topOffset,
      aspectRatio: '3 / 4',
      zIndex: zIndexList[idx],
      transform: 'none',
      opacity: opacityList[idx],
      transition: 'all 0.3s ease-out',
    };
  };

  const visibleProfiles = [currentProfile, nextProfile, nextNextProfile, fourthProfile].filter(Boolean) as DatingProfile[];

  if (currentIndex >= profiles.length) {
    return (
      <section className="mt-4">
        <div className="flex items-center gap-1.5 mb-2">
          <div className="w-1 h-4 rounded-full" style={{ backgroundColor: 'var(--color-primary)' }} />
          <h2 className="text-sm font-semibold" style={{ color: 'var(--color-text)', fontFamily: 'var(--font-heading)' }}>
            交友
          </h2>
          <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>附近的人</span>
        </div>
        <div className="flex flex-col items-center justify-center py-16">
          <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4"
            style={{ backgroundColor: 'rgba(233,30,99,0.15)' }}
          >
            <i className="ri-heart-3-line text-3xl" style={{ color: 'var(--color-primary)' }} />
          </div>
          <p className="text-base font-semibold mb-1" style={{ color: 'var(--color-text)' }}>暂时没有人了</p>
          <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>稍后再来看看吧~</p>
          <button
            onClick={() => { setCurrentIndex(0); }}
            className="mt-5 px-6 py-2.5 rounded-full text-sm font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--color-primary)', color: '#fff' }}
          >
            重新加载
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-4">
      <div className="flex items-center gap-1.5 mb-2">
        <div className="w-1 h-4 rounded-full" style={{ backgroundColor: 'var(--color-primary)' }} />
        <h2 className="text-sm font-semibold" style={{ color: 'var(--color-text)', fontFamily: 'var(--font-heading)' }}>
          交友
        </h2>
        <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>附近的人</span>
      </div>

      {/* Swipe hint */}
      <div className="flex items-center justify-center gap-2 mb-2">
        <span className="text-xs flex items-center gap-0.5" style={{ color: 'var(--color-text-muted)' }}>
          <i className="ri-arrow-left-line" /> 左滑跳过
        </span>
        <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>|</span>
        <span className="text-xs flex items-center gap-0.5" style={{ color: 'var(--color-primary-light)' }}>
          右滑喜欢 <i className="ri-arrow-right-line" />
        </span>
      </div>

      {/* Card stack */}
      <div
        className="relative w-full mx-auto"
        style={{ aspectRatio: '3 / 4', marginBottom: 30 }}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
      >
        {visibleProfiles.map((profile, idx) => {
          const isTop = idx === 0;
          const style = getCardStyle(idx);
          return (
            <div
              key={profile.id}
              className="absolute rounded-2xl overflow-hidden cursor-grab active:cursor-grabbing"
              style={{
                ...style,
              }}
              onMouseDown={isTop ? handleMouseDown : undefined}
              onTouchStart={isTop ? handleTouchStart : undefined}
              onTouchMove={isTop ? handleTouchMove : undefined}
              onTouchEnd={isTop ? handleTouchEnd : undefined}
            >
              <EncryptedImage
                src={profile.image}
                alt={profile.name}
                className="w-full h-full object-cover select-none"
                loading="lazy"
                decoding="async"
                draggable={false}
              />

              {/* Like overlay stamp */}
              <div
                className="absolute top-8 left-6 border-4 rounded-xl px-3 py-1.5 font-bold text-xl tracking-wider transition-opacity duration-200"
                style={{
                  borderColor: '#00e676',
                  color: '#00e676',
                  opacity: isTop && offset.x > 40 ? Math.min((offset.x - 40) / 60, 1) : 0,
                  transform: `rotate(-12deg)`,
                }}
              >
                <i className="ri-heart-fill mr-1" />喜欢
              </div>

              {/* Nope overlay stamp */}
              <div
                className="absolute top-8 right-6 border-4 rounded-xl px-3 py-1.5 font-bold text-xl tracking-wider transition-opacity duration-200"
                style={{
                  borderColor: '#ff5252',
                  color: '#ff5252',
                  opacity: isTop && offset.x < -40 ? Math.min((-offset.x - 40) / 60, 1) : 0,
                  transform: `rotate(12deg)`,
                }}
              >
                <i className="ri-close-line mr-1" />跳过
              </div>

              {/* Bottom info */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent pt-16 pb-4 px-4">
                <div className="flex items-end gap-2">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-bold text-white">{profile.name}</span>
                      <span className="text-sm text-white/70">{profile.age}岁</span>
                    </div>
                    {profile.priceText && (
                    <div className="mt-1 max-w-[250px] whitespace-pre-line text-left text-[11px] font-semibold leading-[1.45] text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                      {profile.priceText}
                    </div>
                    )}
                  </div>
                  <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-white/70">
                    <i className="ri-map-pin-fill" />
                    {(distances[profile.id] ?? 0.5).toFixed(1)}公里
                  </span>
                </div>
              </div>

              {/* Online indicator */}
              <div className="absolute top-3 right-3 flex items-center gap-1 px-2 py-1 rounded-full"
                style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}
              >
                <div className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: '#00e676' }} />
                <span className="text-[10px] font-medium text-white">在线</span>
              </div>

              {/* Heart burst animation */}
              {likedId === profile.id && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="heart-burst">
                    <i className="ri-heart-fill text-6xl" style={{ color: 'var(--color-primary)' }} />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Action button */}
      <div className="flex items-center justify-center mt-3">
        <button
          onClick={() => {
            if (!currentProfile) return;
            void trackElement('profile-click', currentProfile.id).catch(() => undefined);
            if (currentProfile.targetUrl) window.open(currentProfile.targetUrl, '_blank');
          }}
          className="w-full max-w-xs py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-200 active:scale-95"
          style={{ backgroundColor: 'var(--color-primary)', color: '#fff' }}
        >
          <i className="ri-heart-3-fill text-lg" />
          预约私聊
        </button>
      </div>

      <style>{`
        @keyframes heartBurst {
          0% { transform: scale(0) rotate(0deg); opacity: 0; }
          30% { transform: scale(1.4) rotate(-10deg); opacity: 1; }
          60% { transform: scale(1.1) rotate(5deg); opacity: 1; }
          100% { transform: scale(2.5) rotate(0deg); opacity: 0; }
        }
        .heart-burst {
          animation: heartBurst 0.8s ease-out forwards;
        }
      `}</style>
    </section>
  );
}
import type React from "react";
