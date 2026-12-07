import { adminMenuGroups, type AdminPageId } from "./model";

interface AdminMenuProps {
  activePage: AdminPageId;
  onChange: (page: AdminPageId) => void;
}

export function AdminMenu({ activePage, onChange }: AdminMenuProps) {
  return (
    <nav className="nav-admin-menu" aria-label="导航后台功能菜单">
      {adminMenuGroups.map(group => {
        const active=group.items.some(item=>item.id===activePage);
        return <section className={`nav-admin-menu-group ${active?'active':''}`} key={group.id}>
          <button className="nav-admin-menu-primary" onClick={()=>onChange(group.items[0].id)}><span>{group.label}</span><small>{active?'当前':''}</small></button>
          {active&&group.items.length>1&&<div className="nav-admin-menu-secondary">{group.items.map(item=><button key={item.id} className={activePage===item.id?'active':''} onClick={()=>onChange(item.id)}>{item.label}</button>)}</div>}
        </section>;
      })}
    </nav>
  );
}
