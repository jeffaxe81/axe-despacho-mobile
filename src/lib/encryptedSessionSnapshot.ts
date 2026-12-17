import {agentOfflineKey,saveVerifiedAssignmentSnapshot,loadAuthorizedAssignmentSnapshot,
  type AgentOfflineScope,type AgentOfflineAssignment} from "./agentOffline";

type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
export const ENCRYPTED_SESSION_KEY="dispatch.offline.agent.v1.encrypted-session";
const MAX_PLAINTEXT=20_000;
const MAX_WIRE=30_000;
function b64(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes));}
function decode(value:string){
  const bytes=Uint8Array.from(atob(value),x=>x.charCodeAt(0));
  if(b64(bytes)!==value)throw Error("Cache inválido.");
  return bytes;
}
function temporary(){
  const items=new Map<string,string>();
  return {getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);},
    removeItem:(k:string)=>{items.delete(k);}};
}
function aad(scope:AgentOfflineScope){return new TextEncoder().encode("AXE-OFFLINE-AES-GCM-V1:"+agentOfflineKey(scope,"list"));}

/**
 * Encrypted, read-only snapshot within one authenticated web tab.
 * The AES key is nonextractable, volatile, never serialized. Reloading or
 * closing the tab intentionally loses the key. Not a defense against XSS
 * executing in the authenticated origin. No native bridge or replay queue.
 */
export class EncryptedSessionSnapshot {
  private key:Promise<CryptoKey>|null=null;
  private revision=0;
  private deadline=0;
  private writing=false;
  constructor(private readonly store:()=>Store,private readonly now=()=>Date.now(),
    private readonly monotonic=()=>performance.now()){}
  clear():void{
    this.revision++;this.key=null;this.deadline=0;this.writing=false;
    try{this.store().removeItem(ENCRYPTED_SESSION_KEY);}catch{/* ciphertext is unreadable without key */}
  }
  async save(scope:AgentOfflineScope,rows:AgentOfflineAssignment[],verifiedAt:number|null,
    allowed:()=>boolean=()=>true):Promise<boolean>{
    if(!allowed())return false;
    const memory=temporary();
    saveVerifiedAssignmentSnapshot(memory,scope,rows,verifiedAt,this.now());
    const initial=loadAuthorizedAssignmentSnapshot(memory,scope,this.now());
    if(!initial)return false;
    const deadline=this.monotonic()+initial.expiresAt-this.now();
    const bytes=new TextEncoder().encode(memory.getItem(agentOfflineKey(scope,"list"))!);
    if(bytes.length>MAX_PLAINTEXT)throw Error("Cache excessivo.");
    const ticket=++this.revision;
    this.writing=true;
    try {
      this.key??=crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
      const key=await this.key;
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(scope),tagLength:128},key,bytes));
      if(ticket!==this.revision||!allowed())return false;
      // Revalidate expiry after asynchronous encryption; never renew it.
      if(this.monotonic()>=deadline||!loadAuthorizedAssignmentSnapshot(memory,scope,this.now()))return false;
      const encoded=JSON.stringify({v:1,iv:b64(iv),cipher:b64(ciphertext)});
      if(encoded.length>MAX_WIRE)throw Error("Cache excessivo.");
      this.store().setItem(ENCRYPTED_SESSION_KEY,encoded);
      this.deadline=deadline;
      return true;
    } catch(error){
      if(ticket===this.revision)this.clear();
      throw error;
    } finally {bytes.fill(0);if(ticket===this.revision)this.writing=false;}
  }
  async load(scope:AgentOfflineScope,allowed:()=>boolean=()=>true){
    if(!allowed()||this.writing)return null;
    const ticket=this.revision;
    try {
      const raw=this.store().getItem(ENCRYPTED_SESSION_KEY);
      if(!raw)return null;
      if(!this.key||this.monotonic()>=this.deadline||raw.length>MAX_WIRE)throw Error("Cache inválido.");
      const value=JSON.parse(raw);
      if(!value||typeof value!=="object"||Array.isArray(value)||
        Object.keys(value).sort().join(",")!=="cipher,iv,v"||value.v!==1||
        typeof value.iv!=="string"||typeof value.cipher!=="string")throw Error("Cache inválido.");
      const iv=decode(value.iv),cipher=decode(value.cipher);
      if(iv.length!==12||cipher.length<=16||cipher.length>MAX_PLAINTEXT+16)throw Error("Cache inválido.");
      const key=await this.key;
      const plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad(scope),tagLength:128},key,cipher));
      try {
        if(ticket!==this.revision||!allowed())return null;
        if(this.monotonic()>=this.deadline)throw Error("Cache expirado.");
        const memory=temporary();
        memory.setItem(agentOfflineKey(scope,"list"),new TextDecoder("utf-8",{fatal:true}).decode(plain));
        const result=loadAuthorizedAssignmentSnapshot(memory,scope,this.now());
        if(!result)throw Error("Cache inválido.");
        return result;
      } finally {plain.fill(0);}
    } catch {
      if(ticket===this.revision&&allowed())this.clear();
      return null;
    }
  }
}
