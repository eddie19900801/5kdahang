import { useRef } from 'react';
import EncryptedImage from '@/components/EncryptedImage';
import { trackElement, type DatingProfile } from '@/lib/api';

export default function BlueSocialSection({profiles}:{profiles:DatingProfile[]}) {
  const viewed=useRef(new Set<string>());
  const open=(profile:DatingProfile)=>{
    void trackElement('profile-click',profile.id).catch(()=>undefined);
    if(profile.targetUrl)window.open(profile.targetUrl,'_blank','noopener,noreferrer');
  };
  if(!profiles.length)return null;
  return <section className="blue-social" aria-label="社交推荐">
    <header><h2>附近推荐</h2><span>查看更多资料</span></header>
    <div className="blue-social-list">{profiles.map(profile=><article key={profile.id} className="blue-social-card">
      <button type="button" onClick={()=>open(profile)}>
        <div className="blue-social-photo">
          <EncryptedImage src={profile.image} alt={profile.name} loading="lazy" decoding="async" onLoad={()=>{
            if(viewed.current.has(profile.id))return;
            viewed.current.add(profile.id);
            void trackElement('profile-impression',profile.id).catch(()=>undefined);
          }}/>
          <span><i/>在线</span>
        </div>
        <div className="blue-social-info">
          <div className="blue-social-heading"><b>{profile.name}</b><em>{profile.age}岁</em></div>
          <p className="blue-social-meta">身高 {profile.height}cm · 体重 {profile.weight}kg · {profile.bust}杯</p>
          <p className="blue-social-description">{profile.priceText||profile.description}</p>
          <strong>查看详情</strong>
        </div>
      </button>
    </article>)}</div>
  </section>;
}
