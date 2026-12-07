export class ReportingCache {
  private readonly values=new Map<string,{expiresAt:number;generation:number;value:unknown}>();
  private generation=0;
  getOrLoad<T>(key:string,ttlMs:number,load:()=>T):T {
    const cached=this.values.get(key),now=Date.now();
    if(cached&&cached.generation===this.generation&&cached.expiresAt>now)return cached.value as T;
    const value=load();this.values.set(key,{value,expiresAt:now+ttlMs,generation:this.generation});return value;
  }
  invalidate(){this.generation++;if(this.values.size>500)this.values.clear();}
  clear(){this.values.clear();this.generation++;}
}
