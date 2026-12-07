import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { trackLinkClick, trackLinkImpressions, trackStaticAdClick, trackStaticAdImpression, trackedAdClickUrl } from '@/lib/api';
import type { NavCategory } from '@/lib/api';
import EncryptedImage, { EncryptedVideo } from '@/components/EncryptedImage';

export type NavigationDisplayMode = 'text' | 'icon';

export default function NavGrid({categories,displayMode='text',banner}:{categories:NavCategory[];displayMode?:NavigationDisplayMode;banner?:ReactNode}) {
  const [active,setActive]=useState('all');
  const bodyRef=useRef<HTMLDivElement>(null);
  const seen=useRef(new Set<string>());
  const displayCategories=useMemo(()=>{
    return categories.filter(category=>category.links.some(link=>link.enabled!==false));
  },[categories]);
  const visible=useMemo(()=>active==='all'?displayCategories:displayCategories.filter((category)=>category.id===active),[active,displayCategories]);
  useEffect(()=>{if(active!=='all'&&!displayCategories.some((category)=>category.id===active))setActive('all');},[active,displayCategories]);
  useEffect(()=>{
    if(!bodyRef.current)return;
    const observer=new IntersectionObserver((entries)=>{for(const entry of entries){if(!entry.isIntersecting||entry.intersectionRatio<.5)continue;const element=entry.target as HTMLElement;const linkId=element.dataset.linkId||'';const categoryId=element.dataset.categoryId||'';const key=`${categoryId}:${linkId}`;if(!linkId||seen.current.has(key))continue;seen.current.add(key);void trackLinkImpressions(categoryId,[linkId]).catch(()=>undefined);const link=categories.find((item)=>item.id===categoryId)?.links.find((item)=>item.id===linkId);void trackStaticAdImpression(link?.adTrackingToken).catch(()=>undefined);}}, {threshold:[.5]});
    bodyRef.current.querySelectorAll<HTMLElement>('[data-link-id]').forEach((element)=>observer.observe(element));return()=>observer.disconnect();
  },[categories,visible]);
  const open=(id:string,url:string,token?:string)=>{void trackLinkClick(id).catch(()=>undefined);void trackStaticAdClick(token).catch(()=>undefined);window.open(trackedAdClickUrl(url,token),'_blank','noopener,noreferrer');};
  const selectCategory=(categoryId:string)=>{
    setActive(categoryId);
    requestAnimationFrame(()=>{
      window.scrollTo({top:0,left:0,behavior:'auto'});
      document.documentElement.scrollTop=0;
      document.body.scrollTop=0;
    });
  };
  const descriptions:Record<string,string>={站长推荐:'精选热门站点',看片:'热门影视与短片',看片大全:'热门影视与短片',盒子:'热门影视与短片',约炮:'同城交友与约会',同城约炮:'同城交友与约会',工具:'方便好用的在线工具',实用工具:'方便好用的在线工具',动漫:'动漫与二次元',娱乐:'休闲娱乐精选',在线娱乐:'休闲娱乐精选',赚钱:'热门赚钱项目',博彩:'热门赚钱项目',直播:'热门直播平台'};
  const renderLink=(category:NavCategory,link:NavCategory['links'][number])=><button key={`${category.id}:${link.id}`} data-nj-id={'link-'+link.id} data-nj-type="link" data-nj-target={link.url} data-nj-text={link.name} data-nj-category={category.name} data-link-id={link.id} data-category-id={category.id} title={link.name} onClick={()=>open(link.id,link.url,link.adTrackingToken)}>{displayMode==='icon'&&<span className="pocket-icon-media">{link.image?/\.mp4(?:$|\?)|[?&]media=video/i.test(link.image)?<EncryptedVideo src={link.image} muted loop autoPlay playsInline preload="metadata"/>:<EncryptedImage src={link.image} alt="" loading="lazy" decoding="async"/>:<i>{link.name.slice(0,1)}</i>}</span>}<span className={`pocket-link-name ${link.recommended?'is-recommended':link.hot?'is-hot':''}`}>{link.name}</span></button>;
  return <>
    <div className="pocket-tabs"><button data-nj-id="category-all" data-nj-type="category" data-category-id="all" data-nj-category="全部" className={active==='all'?'is-active':''} onClick={()=>selectCategory('all')}>{displayMode==='icon'?'首页':'全部'}</button>{displayCategories.map(category=><button key={category.id} data-nj-id={'category-'+category.id} data-nj-type="category" data-category-id={category.id} data-nj-category={category.name} className={active===category.id?'is-active':''} onClick={()=>selectCategory(category.id)}>{category.name}</button>)}</div>
    {displayMode==='icon'&&banner&&<div className="pocket-icon-banner">{banner}</div>}
    {displayMode==='icon'?<main ref={bodyRef} className="pocket-content pocket-icon-content">{visible.map(category=>{const links=category.links.filter(link=>link.enabled!==false);return <section key={category.id} className="pocket-section pocket-icon-section"><div className="pocket-section-title"><h2>{category.name}</h2><p>{descriptions[category.name]||'精选站点'}</p><span>{links.length}</span></div><div className="pocket-grid is-icon">{links.map(link=>renderLink(category,link))}</div></section>;})}</main>:<main ref={bodyRef} className="pocket-content">{visible.map((category)=>{const links=category.links.filter((link)=>link.enabled!==false);return <section key={category.id} className="pocket-section"><div className="pocket-section-title"><h2>{category.name}</h2><span>{`${links.length} 个`}</span><p>{descriptions[category.name]||'精选常用站点'}</p></div><div className="pocket-grid">{links.map(link=>renderLink(category,link))}</div></section>;})}</main>}
  </>;
}
