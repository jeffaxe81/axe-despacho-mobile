import {describe,it,expect} from "vitest";
import {EncryptedSessionSnapshot,ENCRYPTED_SESSION_KEY} from "./encryptedSessionSnapshot";
import {AGENT_OFFLINE_TTL_MS} from "./agentOffline";
const scope={userId:9,organizationId:2,teamId:3};
const rows=[{id:15,code:"OCO-15",category:"Synthetic category",status:"aceita"}];
function fixture(){
  let now=100_000,mono=1_000;
  const raw=new Map<string,string>();
  const storage={getItem:(k:string)=>raw.get(k)??null,setItem:(k:string,v:string)=>{raw.set(k,v);},
    removeItem:(k:string)=>{raw.delete(k);}};
  const build=()=>new EncryptedSessionSnapshot(()=>storage,()=>now,()=>mono);
  return {raw,build,cache:build(),wall:(n:number)=>{now=n;},elapsed:(n:number)=>{mono=n;}};
}
describe("F87 encrypted web session snapshot (real WebCrypto)",()=>{
  it("writes ciphertext only and decrypts the original redacted snapshot",async()=>{
    const f=fixture();
    expect(await f.cache.save(scope,rows,100_000)).toBe(true);
    const wire=f.raw.get(ENCRYPTED_SESSION_KEY)!;
    expect(wire).not.toContain("OCO-15");
    expect(wire).not.toContain("Synthetic category");
    expect(Object.keys(JSON.parse(wire)).sort()).toEqual(["cipher","iv","v"]);
    expect(await f.cache.load(scope)).toEqual({rows,expiresAt:100_000+AGENT_OFFLINE_TTL_MS});
    await f.cache.save(scope,rows,100_000);
    expect(JSON.parse(f.raw.get(ENCRYPTED_SESSION_KEY)!).iv).not.toBe(JSON.parse(wire).iv);
  });
  it("does not restore ciphertext after a tab reload or loss of its volatile key",async()=>{
    const f=fixture();await f.cache.save(scope,rows,100_000);
    expect(await f.build().load(scope)).toBeNull();
    expect(f.raw.size).toBe(0);
  });
  it.each([{...scope,userId:10},{...scope,organizationId:7},{...scope,teamId:5}])("denies ciphertext under a different scope",async(other)=>{
    const f=fixture();await f.cache.save(scope,rows,100_000);
    expect(await f.cache.load(other)).toBeNull();
    expect(f.raw.size).toBe(0);
  });
  it("rejects tampering with an authenticated ciphertext",async()=>{
    const f=fixture();await f.cache.save(scope,rows,100_000);
    const wire=JSON.parse(f.raw.get(ENCRYPTED_SESSION_KEY)!);
    wire.cipher=(wire.cipher[0]==="A"?"B":"A")+wire.cipher.slice(1);
    f.raw.set(ENCRYPTED_SESSION_KEY,JSON.stringify(wire));
    expect(await f.cache.load(scope)).toBeNull();
    expect(f.raw.size).toBe(0);
  });
  it("expires at the original query deadline even after wall-clock rollback",async()=>{
    const f=fixture();await f.cache.save(scope,rows,100_000);
    f.wall(101_000);f.elapsed(1_000+AGENT_OFFLINE_TTL_MS);
    expect(await f.cache.load(scope)).toBeNull();
  });
  it("denies stale source rows and asynchronous save after revocation",async()=>{
    const f=fixture();
    await expect(f.cache.save(scope,rows,0)).rejects.toThrow();
    const pending=f.cache.save(scope,rows,100_000);
    f.cache.clear();
    expect(await pending).toBe(false);
    expect(f.raw.size).toBe(0);
  });
  it("never returns decrypted results after scope invalidation",async()=>{
    const f=fixture();await f.cache.save(scope,rows,100_000);
    let allowed=true;
    const pending=f.cache.load(scope,()=>allowed);
    allowed=false;f.cache.clear();
    expect(await pending).toBeNull();
  });
  it("rejects unexpected wire fields without returning plaintext",async()=>{
    const f=fixture();await f.cache.save(scope,rows,100_000);
    const wire=JSON.parse(f.raw.get(ENCRYPTED_SESSION_KEY)!);
    f.raw.set(ENCRYPTED_SESSION_KEY,JSON.stringify({...wire,token:"synthetic"}));
    expect(await f.cache.load(scope)).toBeNull();
  });
});
