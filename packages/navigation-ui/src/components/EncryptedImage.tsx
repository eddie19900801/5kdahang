import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import type React from 'react';
import './encrypted-image.css';
import { apiBase } from '../lib/runtime-path';

const xorAssetPattern = /\/site-data\/assets\/[^/?#]+\.(jpe?g|png|webp|gif)\.xor(?:[?#]|$)/i;
// Bump only when the encryption key or CDN asset generation changes. This keeps
// long-lived browser caching while preventing an old ciphertext/key mismatch.
const assetCacheVersion = '20261012-icon-performance-v2';
const mimeTypes: Record<number, string> = { 1: 'image/jpeg', 2: 'image/png', 3: 'image/webp', 4: 'image/gif', 5: 'video/mp4' };
const imageCache = new Map<string, Promise<string>>();
const keyPromises = new Map<string, Promise<CryptoKey>>();
const maxConcurrentDecrypts = 8;
let activeDecrypts = 0;
const decryptQueue: Array<() => void> = [];

function runLimited<T>(task: () => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeDecrypts += 1;
      void task().then(resolve, reject).finally(() => {
        activeDecrypts -= 1;
        decryptQueue.shift()?.();
      });
    };
    if (activeDecrypts < maxConcurrentDecrypts) run();
    else decryptQueue.push(run);
  });
}

function getClientKey(sourceUrl: URL) {
  const resourceMatch = sourceUrl.pathname.match(/^\/v1\/assets\/([^/]+)\/[^/]+\.enc$/i);
  const keyUrl = resourceMatch
    ? `${sourceUrl.origin}/v1/assets/${encodeURIComponent(resourceMatch[1])}/client-key?v=${assetCacheVersion}`
    : `${apiBase}/assets/client-key?v=${assetCacheVersion}`;
  let keyPromise = keyPromises.get(keyUrl);
  if (!keyPromise) keyPromise = fetch(keyUrl, { cache: 'force-cache' })
    .then(async (response) => {
      if (!response.ok) throw new Error('图片解密授权失败');
      const payload = await response.json() as { data: { key: string } };
      const binary = atob(payload.data.key);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
    });
  keyPromises.set(keyUrl, keyPromise);
  return keyPromise;
}

async function decryptSource(source: string) {
  const requestUrl = new URL(source, location.href);
  requestUrl.searchParams.set('v', assetCacheVersion);
  const response = await fetch(requestUrl, { cache: 'force-cache' });
  if (!response.ok) throw new Error('加密图片加载失败');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const magic = String.fromCharCode(...bytes.slice(0, 4));
  let iv: Uint8Array, tagAndCiphertext: Uint8Array, mime = 'image/jpeg';
  if (magic === '5KRC' && bytes.length >= 35) {
    const mimeLength = (bytes[5] << 8) | bytes[6], dataStart = 19 + mimeLength;
    if (dataStart + 16 > bytes.length) throw new Error('图片加密格式错误');
    iv = bytes.slice(7, 19);
    mime = new TextDecoder().decode(bytes.slice(19, dataStart));
    tagAndCiphertext = bytes.slice(dataStart);
  } else if (magic === '5KIM' && bytes.length >= 33) {
    iv = bytes.slice(5, 17);
    tagAndCiphertext = new Uint8Array(bytes.length - 17);
    tagAndCiphertext.set(bytes.slice(33), 0);
    tagAndCiphertext.set(bytes.slice(17, 33), bytes.length - 33);
    mime = mimeTypes[bytes[4]] || mime;
  } else throw new Error('图片加密格式错误');
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 }, await getClientKey(requestUrl), tagAndCiphertext as BufferSource);
  } catch {
    keyPromises.clear();
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 }, await getClientKey(requestUrl), tagAndCiphertext as BufferSource);
  }
  return URL.createObjectURL(new Blob([plain], { type: mime }));
}

async function decodeXorSource(source: string) {
  const requestUrl = new URL(source, location.href);
  if (location.pathname.startsWith('/dhang/') && requestUrl.origin === location.origin && requestUrl.pathname.startsWith('/site-data/')) {
    requestUrl.pathname = `/dhang${requestUrl.pathname}`;
  }
  const response = await fetch(requestUrl, { cache: 'force-cache' });
  if (!response.ok) throw new Error('混淆图片加载失败');
  const bytes = new Uint8Array(await response.arrayBuffer());
  for (let index = 0; index < bytes.length; index += 1) bytes[index] ^= 0x88;
  const extension = requestUrl.pathname.match(/\.(jpe?g|png|webp|gif)\.xor$/i)?.[1]?.toLowerCase();
  const mime = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : extension === 'png' ? 'image/png' : extension === 'gif' ? 'image/gif' : 'image/webp';
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

function needsDecode(source: string) {
  return new URL(source, location.href).pathname.endsWith('.enc') || xorAssetPattern.test(source);
}

function resolveSource(source: string) {
  if (!needsDecode(source)) return Promise.resolve(source);
  let pending = imageCache.get(source);
  if (!pending) {
    pending = runLimited(() => xorAssetPattern.test(source) ? decodeXorSource(source) : decryptSource(source));
    imageCache.set(source, pending);
    pending.catch(() => imageCache.delete(source));
  }
  return pending;
}

export function resolveEncryptedSource(source: string) {
  return resolveSource(source);
}

export default function EncryptedImage({ src = '', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const lazy = props.loading === 'lazy';
  const placeholderRef = useRef<HTMLSpanElement>(null);
  const [shouldLoad, setShouldLoad] = useState(!lazy);
  const [resolved, setResolved] = useState(needsDecode(src) ? '' : src);
  useEffect(() => {
    setShouldLoad(!lazy);
    if (!lazy || !needsDecode(src)) return;
    const element = placeholderRef.current;
    if (!element || !('IntersectionObserver' in window)) {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setShouldLoad(true);
      observer.disconnect();
    }, { rootMargin: '120px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [lazy, src]);
  useEffect(() => {
    let active = true;
    setResolved(needsDecode(src) ? '' : src);
    if (!shouldLoad) return () => { active = false; };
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
  }, [src, shouldLoad]);
  if (!resolved) return <span ref={placeholderRef} aria-hidden="true" className={`${props.className || ''} encrypted-asset-placeholder`} style={props.style} />;
  return <img {...props} src={resolved} />;
}

export function EncryptedVideo({ src = '', ...props }: React.VideoHTMLAttributes<HTMLVideoElement>) {
  const placeholderRef = useRef<HTMLSpanElement>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [resolved, setResolved] = useState('');
  useEffect(() => {
    setShouldLoad(false);
    const element = placeholderRef.current;
    if (!element || !('IntersectionObserver' in window)) {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setShouldLoad(true);
      observer.disconnect();
    }, { rootMargin: '120px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [src]);
  useEffect(() => {
    let active = true;
    setResolved('');
    if (!shouldLoad) return () => { active = false; };
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const load = () => void resolveSource(src).then((value) => active && setResolved(value)).catch(() => {
      imageCache.delete(src);
      if (active && attempts++ < 2) retryTimer = setTimeout(load, 600 * attempts);
    });
    load();
    return () => { active = false; if (retryTimer) clearTimeout(retryTimer); };
  }, [src, shouldLoad]);
  if (!resolved) return <span ref={placeholderRef} aria-hidden="true" className={`${props.className || ''} encrypted-asset-placeholder`} style={props.style} />;
  return <video {...props} src={resolved} />;
}
