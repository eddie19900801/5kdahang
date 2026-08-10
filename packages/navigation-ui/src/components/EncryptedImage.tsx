import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import type React from 'react';
import './encrypted-image.css';
import { apiBase } from '../lib/runtime-path';

const encryptedMarker = '/api/v1/assets/';
// Bump only when the encryption key or CDN asset generation changes. This keeps
// long-lived browser caching while preventing an old ciphertext/key mismatch.
const assetCacheVersion = '20260807-stable-key-1';
const mimeTypes: Record<number, string> = { 1: 'image/jpeg', 2: 'image/png', 3: 'image/webp', 4: 'image/gif', 5: 'video/mp4' };
const imageCache = new Map<string, Promise<string>>();
let keyPromise: Promise<CryptoKey> | undefined;

function getClientKey() {
  keyPromise ||= fetch(`${apiBase}/assets/client-key?v=${assetCacheVersion}`, { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error('图片解密授权失败');
      const payload = await response.json() as { data: { key: string } };
      const binary = atob(payload.data.key);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
    });
  return keyPromise;
}

async function decryptSource(source: string) {
  const requestUrl = new URL(source, location.href);
  requestUrl.searchParams.set('v', assetCacheVersion);
  const response = await fetch(requestUrl, { cache: 'force-cache' });
  if (!response.ok) throw new Error('加密图片加载失败');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 33 || String.fromCharCode(...bytes.slice(0, 4)) !== '5KIM') throw new Error('图片加密格式错误');
  const tagAndCiphertext = new Uint8Array(bytes.length - 17);
  tagAndCiphertext.set(bytes.slice(33), 0);
  tagAndCiphertext.set(bytes.slice(17, 33), bytes.length - 33);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(5, 17), tagLength: 128 }, await getClientKey(), tagAndCiphertext);
  } catch {
    keyPromise = undefined;
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(5, 17), tagLength: 128 }, await getClientKey(), tagAndCiphertext);
  }
  return URL.createObjectURL(new Blob([plain], { type: mimeTypes[bytes[4]] || 'image/jpeg' }));
}

function resolveSource(source: string) {
  if (!source.includes(encryptedMarker) || !new URL(source, location.href).pathname.endsWith('.enc')) return Promise.resolve(source);
  let pending = imageCache.get(source);
  if (!pending) {
    pending = decryptSource(source);
    imageCache.set(source, pending);
    pending.catch(() => imageCache.delete(source));
  }
  return pending;
}

export function resolveEncryptedSource(source: string) {
  return resolveSource(source);
}

export default function EncryptedImage({ src = '', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [resolved, setResolved] = useState(src.includes(encryptedMarker) ? '' : src);
  useEffect(() => {
    let active = true;
    setResolved(src.includes(encryptedMarker) ? '' : src);
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const load = () => {
      void resolveSource(src).then((value) => active && setResolved(value)).catch(() => {
        imageCache.delete(src);
        if (active && attempts++ < 2) retryTimer = setTimeout(load, 600 * attempts);
      });
    };
    load();
    return () => { active = false; if (retryTimer) clearTimeout(retryTimer); };
  }, [src]);
  if (!resolved) return <span aria-hidden="true" className={`${props.className || ''} encrypted-asset-placeholder`} style={props.style} />;
  return <img {...props} src={resolved} />;
}

export function EncryptedVideo({ src = '', ...props }: React.VideoHTMLAttributes<HTMLVideoElement>) {
  const [resolved, setResolved] = useState('');
  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const load = () => void resolveSource(src).then((value) => active && setResolved(value)).catch(() => {
      imageCache.delete(src);
      if (active && attempts++ < 2) retryTimer = setTimeout(load, 600 * attempts);
    });
    load();
    return () => { active = false; if (retryTimer) clearTimeout(retryTimer); };
  }, [src]);
  if (!resolved) return <span aria-hidden="true" className={`${props.className || ''} encrypted-asset-placeholder`} style={props.style} />;
  return <video {...props} src={resolved} />;
}
