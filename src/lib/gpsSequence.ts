/**
 * One origin-local logical device and monotonic high-water mark. IndexedDB
 * read/write transactions serialize reservations across tabs and reloads.
 * No coordinates, capture payloads, account identifiers, cookies or tokens
 * are persisted. Central owns the authenticated session/tenant/team scope.
 */
export const GPS_MAX_SEQUENCE=2147483647;
const DEVICE_ID=/^[A-Za-z0-9_-]{16,128}$(?![\s\S])/;
const RANDOM_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$(?![\s\S])/;
const DATABASE="axe-gps-sequence-v1";
const STORE="metadata",KEY="stream";
export type GpsSequenceMetadata={sequence:number;deviceId:string};

export function isGpsSequenceMetadata(value:unknown):value is GpsSequenceMetadata {
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const {sequence,deviceId}=value as Partial<GpsSequenceMetadata>;
  return Number.isSafeInteger(sequence)&&sequence!>=1&&sequence!<=GPS_MAX_SEQUENCE&&
    typeof deviceId==="string"&&DEVICE_ID.test(deviceId);
}

/** Reserve durably BEFORE any network I/O. A failed/stale send may leave a
 * gap (accepted by Central), never a reused number. No memory fallback. */
export function reserveGpsSequence():Promise<GpsSequenceMetadata>{
  return new Promise((resolve,reject)=>{
    let db:IDBDatabase|undefined,tx:IDBTransaction|undefined;
    let settled=false;
    let reserved:GpsSequenceMetadata|undefined;
    const fail=()=>{
      if(settled)return;
      settled=true;clearTimeout(timer);
      try{tx?.abort();}catch{/* transaction already ended */}
      db?.close();
      reject(new Error("Sequência GPS persistente indisponível."));
    };
    const timer=setTimeout(fail,5_000);
    try{
      const open=globalThis.indexedDB.open(DATABASE,1);
      open.onerror=fail;
      open.onblocked=fail;
      open.onupgradeneeded=()=>{
        if(settled){open.transaction?.abort();return;}
        open.result.createObjectStore(STORE);
      };
      open.onsuccess=()=>{
        db=open.result;
        if(settled){db.close();return;}
        try{
          tx=db.transaction(STORE,"readwrite",{durability:"strict"});
          tx.onabort=fail;
          tx.onerror=fail;
          tx.oncomplete=()=>{
            if(settled)return;
            if(!reserved){fail();return;}
            settled=true;clearTimeout(timer);db?.close();resolve(reserved);
          };
          const store=tx.objectStore(STORE);
          const read=store.get(KEY);
          read.onsuccess=()=>{
            if(settled)return;
            try{
              const previous:unknown=read.result;
              if(previous===undefined){
                const deviceId=globalThis.crypto?.randomUUID?.();
                if(typeof deviceId!=="string"||!RANDOM_UUID.test(deviceId)){fail();return;}
                reserved={deviceId,sequence:1};
              }else{
                if(!isGpsSequenceMetadata(previous)||previous.sequence===GPS_MAX_SEQUENCE){fail();return;}
                reserved={deviceId:previous.deviceId,sequence:previous.sequence+1};
              }
              // No arbitrary fields from previous records survive.
              store.put(reserved,KEY);
            }catch{fail();}
          };
        }catch{fail();}
      };
    }catch{fail();}
  });
}
