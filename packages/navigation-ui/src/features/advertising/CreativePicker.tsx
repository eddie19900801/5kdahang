import { useEffect, useMemo, useState } from "react";
import EncryptedImage, { EncryptedVideo } from "@/components/EncryptedImage";
import {
  applyAdvertisingCreative,
  getAdvertisingCatalog,
  removeAdvertisingCreative,
  reorderAdvertisingIcons,
  type CatalogCreative,
} from "@/lib/api";
import type { NavigationCreativeType } from "./model";
import "./creative-picker.css";

interface CreativePickerProps {
  type: NavigationCreativeType;
  onClose: () => void;
  onApplied: () => void | Promise<void>;
  onNotice: (message: string) => void;
  targetCategoryId?: string;
  selectedCreativeIds?: string[];
}

const labels = { icon: "图标", banner: "Banner", popup: "首屏弹窗", floating: "底部飘窗" } as const;

export function CreativePicker({ type, onClose, onApplied, onNotice, targetCategoryId, selectedCreativeIds=[] }: CreativePickerProps) {
  const [items, setItems] = useState<CatalogCreative[]>([]);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [search, setSearch] = useState("");
  const [tags, setTags] = useState<Array<{id:string;name:string}>>([]);
  const [categories, setCategories] = useState<Array<{id:string;name:string;code:string}>>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(() => new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [existingIds,setExistingIds]=useState<Set<string>>(()=>new Set(selectedCreativeIds));
  const [previewOrder,setPreviewOrder]=useState<string[]>(()=>[...selectedCreativeIds]);
  const [draggingPreviewId,setDraggingPreviewId]=useState("");
  const [orderChanged,setOrderChanged]=useState(false);

  useEffect(() => {
    void getAdvertisingCatalog()
      .then((catalog) => {
        setTags(catalog.tags || []);
        setCategories(catalog.categories || []);
        setItems(catalog.creatives.filter((item) => item.enabled));
      })
      .catch((error) => onNotice((error as Error).message))
      .finally(() => setLoading(false));
  }, [type, onNotice]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesKeyword = !keyword || `${item.productName} ${item.name}`.toLowerCase().includes(keyword);
      const matchesTags = !selectedTagIds.size || item.tagIds?.some((id) => selectedTagIds.has(id));
      const matchesCategory = !selectedCategoryId || item.categoryId === selectedCategoryId;
      return matchesKeyword && matchesTags && matchesCategory;
    });
  }, [items, search, selectedTagIds, selectedCategoryId]);

  const toggleTag = (id:string) => setSelectedTagIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const toggle = (id: string) => setSelectedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) {
      next.delete(id);
      setPreviewOrder(order=>order.filter(value=>value!==id));
    } else {
      next.add(id);
      setPreviewOrder(order=>order.includes(id)?order:[...order,id]);
    }
    return next;
  });

  const movePreview=(sourceId:string,targetId:string)=>{
    if(!sourceId||sourceId===targetId)return;
    setPreviewOrder(current=>{const next=[...current],source=next.indexOf(sourceId),target=next.indexOf(targetId);if(source<0||target<0)return current;next.splice(source,1);next.splice(target,0,sourceId);return next;});
    setOrderChanged(true);
  };

  const applySelected = async () => {
    const selected = items.filter((item) => selectedIds.has(item.id));
    if (!selected.length && !orderChanged) return;
    setApplying(true);
    try {
      // Apply sequentially because the navigation draft is stored atomically.
      for (const item of selected) await applyAdvertisingCreative(type, item, targetCategoryId);
      if(type==='icon'&&targetCategoryId)await reorderAdvertisingIcons(targetCategoryId,previewOrder);
      onNotice(`已添加 ${selected.length} 个${labels[type]}到待发布列表`);
      await onApplied();
      onClose();
    } catch (error) {
      onNotice((error as Error).message);
    } finally {
      setApplying(false);
    }
  };

  return <div className="nav-creative-picker-backdrop" role="dialog" aria-modal="true">
    <section className="nav-creative-picker">
      <header><div><h2>从广告中心选择素材</h2><p>全部素材均可选择，添加后将作为{labels[type]}使用；点击“发布”才会更新静态前端。</p></div><button onClick={onClose}>关闭</button></header>
      <input className="nav-creative-search" value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="搜索产品或素材名称" />
      <div className="nav-creative-categories" role="tablist" aria-label="素材分类">
        <button type="button" role="tab" aria-selected={!selectedCategoryId} className={!selectedCategoryId?'active':''} onClick={()=>setSelectedCategoryId('')}>全部</button>
        {categories.map(category=><button type="button" role="tab" aria-selected={selectedCategoryId===category.id} className={selectedCategoryId===category.id?'active':''} key={category.id} onClick={()=>setSelectedCategoryId(category.id)}>{category.name}</button>)}
      </div>
      <div className="nav-creative-tags"><b>标签</b><div>{tags.map((tag)=><label key={tag.id} className={selectedTagIds.has(tag.id)?'active':''}><input type="checkbox" checked={selectedTagIds.has(tag.id)} onChange={()=>toggleTag(tag.id)}/><span>{tag.name}</span></label>)}{selectedTagIds.size>0&&<button onClick={()=>setSelectedTagIds(new Set())}>清除筛选</button>}</div></div>
      <div className={`nav-creative-content ${type==='icon'?'with-phone':''}`}><div className="nav-creative-library">{loading ? <div className="nav-creative-empty">正在读取广告中心素材...</div> : filtered.length === 0 ? <div className="nav-creative-empty">当前筛选条件下没有素材</div> :
        <div className="nav-creative-grid">{filtered.map((item)=>{const selected=selectedIds.has(item.id),existing=existingIds.has(item.id);return <article key={item.id} className={`${selected?'selected':''} ${existing?'existing':''}`} role="checkbox" aria-checked={selected} tabIndex={0} onClick={()=>!existing&&toggle(item.id)} onKeyDown={(event)=>{if(!existing&&(event.key==='Enter'||event.key===' ')){event.preventDefault();toggle(item.id);}}}>
          <span className="check" aria-hidden="true">{selected?'✓':''}</span>
          {existing&&<><span className="existing-label">已添加</span><button className="remove" title="从当前分类移除" onClick={async(event)=>{event.stopPropagation();try{await removeAdvertisingCreative(type,item.id,targetCategoryId);setExistingIds(current=>{const next=new Set(current);next.delete(item.id);return next;});setPreviewOrder(order=>order.filter(id=>id!==item.id));onNotice(`${item.productName} 已从当前分类移除`);await onApplied();}catch(error){onNotice((error as Error).message);}}}>×</button></>}
          <div className={`preview ${type}`}>{item.mime === 'video/mp4' || /[?&]media=video(?:&|$)/i.test(item.image) ? <EncryptedVideo src={item.image} muted loop autoPlay playsInline/> : <EncryptedImage src={item.image} alt={item.name}/>}</div>
          <div className="info"><b>{item.productName}</b><span>{item.name}</span><small>{item.size ? `${Math.ceil(item.size/1024)} KB` : '大小未知'}</small></div>
        </article>})}</div>}</div>{type==='icon'&&<aside className="nav-phone-preview"><h3>手机预览</h3><p>拖动图标调整位置</p><div className="phone"><div className="phone-grid">{previewOrder.map(id=>{const item=items.find(value=>value.id===id);if(!item)return null;return <article key={id} draggable onDragStart={()=>setDraggingPreviewId(id)} onDragOver={event=>event.preventDefault()} onDrop={()=>movePreview(draggingPreviewId,id)} onDragEnd={()=>setDraggingPreviewId('')} className={draggingPreviewId===id?'dragging':''}><div>{item.mime==='video/mp4'?<EncryptedVideo src={item.image} muted/>:<EncryptedImage src={item.image} alt={item.productName}/>}</div><span>{item.productName}</span></article>})}</div>{!previewOrder.length&&<small>从左侧选择图标后在这里预览</small>}</div></aside>}</div>
      <footer><span>已选择 <b>{selectedIds.size}</b> 项{type==='icon'&&<> · 预览 <b>{previewOrder.length}</b> 项</>}</span><div><button onClick={onClose}>取消</button><button className="nav-admin-primary" disabled={(!selectedIds.size&&!orderChanged)||applying} onClick={()=>void applySelected()}>{applying?'保存中...':orderChanged?`确认添加并保存排序`:`确认添加（${selectedIds.size}）`}</button></div></footer>
    </section>
  </div>;
}
