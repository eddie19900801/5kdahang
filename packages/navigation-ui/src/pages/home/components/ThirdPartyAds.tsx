import { useEffect, useRef } from 'react';
import type { SiteConfig } from '@/lib/api';

type Position=SiteConfig['adSlots'][number]['position'];
const attr=(source:string,name:string)=>source.match(new RegExp(`${name}=["']([^"']+)["']`,'i'))?.[1]||'';
const parse=(code:string)=>{const ins=code.match(/<ins\b([^>]*)>/i)?.[1]||'';return {className:attr(ins,'class'),key:attr(ins,'data-key'),scripts:[...code.matchAll(/<script\b[^>]*src=["']([^"']+)["'][^>]*>/gi)].map(item=>item[1])};};

export const adPositionEnabled=(slots:SiteConfig['adSlots']|undefined,position:Position)=>Boolean(slots?.some(slot=>slot.position===position&&slot.enabled&&parse(slot.code).key));

export function AdSlot({slots,position}:{slots:SiteConfig['adSlots'];position:Position}){
  const slot=slots.find(item=>item.position===position&&item.enabled);const ad=parse(slot?.code||'');
  const containerRef=useRef<HTMLDivElement>(null);
  const inline=position==='below-banner'||position==='before-dating'||position==='after-dating';
  const responsive=position==='below-banner';
  useEffect(()=>{
    const container=containerRef.current;if(!container||!responsive)return;
    const fit=()=>{
      const creative=container.querySelector<HTMLElement>(':scope > ins[data-key]');
      if(!creative)return;
      const width=300;const height=100;
      const scale=container.clientWidth/width;
      creative.style.width=`${width}px`;creative.style.height=`${height}px`;
      creative.style.flex='0 0 auto';
      creative.style.transformOrigin='top center';
      creative.style.transform=`scale(${scale})`;
      creative.style.marginLeft='auto';creative.style.marginRight='auto';
      container.style.height=`${Math.ceil(height*scale)}px`;
    };
    const resize=new ResizeObserver(fit);resize.observe(container);
    const mutations=new MutationObserver(()=>requestAnimationFrame(fit));
    mutations.observe(container,{childList:true,subtree:true});
    fit();
    return()=>{resize.disconnect();mutations.disconnect();};
  },[responsive,ad.key]);
  if(!slot||!ad.key)return null;
  return <div ref={containerRef} className={inline?'my-3 flex min-h-[1px] w-full justify-center overflow-hidden':''} data-ad-position={position}><ins className={ad.className} data-key={ad.key}/></div>;
}

export function AdScriptLoader({slots}:{slots:SiteConfig['adSlots']}){
  useEffect(()=>{const sources=[...new Set(slots.filter(item=>item.enabled).flatMap(item=>parse(item.code).scripts))];const initialize=()=>{const server=(window as typeof window&{EpomAdServer?:Record<string,{init?:()=>void}>}).EpomAdServer;server?.['5a165732']?.init?.();};sources.forEach(src=>{const existing=[...document.querySelectorAll<HTMLScriptElement>('script[data-managed-ad-src]')].find(item=>item.getAttribute('data-managed-ad-src')===src);if(existing){if(existing.dataset.loaded==='true')initialize();else existing.addEventListener('load',initialize,{once:true});return;}const script=document.createElement('script');script.async=true;script.src=src;script.setAttribute('data-managed-ad-src',src);script.onload=()=>{script.dataset.loaded='true';initialize();};script.onerror=()=>script.remove();document.body.appendChild(script);});},[slots]);
  return null;
}
