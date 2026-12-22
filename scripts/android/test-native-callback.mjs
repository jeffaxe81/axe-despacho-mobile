import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";

/**
 * Runs the actual pure Java callback validator against adversarial callbacks
 * under JDK 21. No Android SDK, backend or internet access is required.
 */
const root=process.cwd();
const code=resolve(root,"native/android/AxeNativeCallbackGuard.java");
const harness=resolve(root,"native/android/testing/AxeNativeCallbackGuardHarness.java");
const proof=resolve(root,"native/android/AxeDeviceProofMessage.java");
const proofHarness=resolve(root,"native/android/testing/AxeDeviceProofMessageHarness.java");
if(!existsSync(code)||!existsSync(harness)||!existsSync(proof)||!existsSync(proofHarness))throw Error("Java callback validator or harness missing.");

const https=resolve(root,"native/android/AxeNativeHttpsExchange.java");
const policy=resolve(root,"native/android/AxeNativeAuthPolicy.java");
const httpsHarness=resolve(root,"native/android/testing/AxeNativeHttpsExchangeHarness.java");
const gpsClient=resolve(root,"native/android/testing/AxeNativeGpsLabClient.java");
const centralClient=resolve(root,"native/android/testing/AxeNativeCentralLabClient.java");
const snapshotClient=resolve(root,"native/android/testing/AxeNativeSnapshotLabClient.java");
const identityClient=resolve(root,"native/android/testing/AxeNativeIdentityLabClient.java");
const incidentClient=resolve(root,"native/android/testing/AxeNativeIncidentLabClient.java");
const fieldTransport=resolve(root,"native/android/AxeNativeFieldTransport.java");
const attempt=resolve(root,"native/android/AxeNativeAuthorizationAttempt.java");
const attemptHarness=resolve(root,"native/android/testing/AxeNativeAuthorizationAttemptHarness.java");
const flowClient=resolve(root,"native/android/testing/AxeNativeAuthFlowLabClient.java");
const providers=resolve(root,"native/android/AxeLocationLabProviderState.java");
const providersHarness=resolve(root,"native/android/testing/AxeLocationLabProviderStateHarness.java");
const tmp=mkdtempSync(join(tmpdir(),"axe-callback-security-"));
try {
  const javac=spawnSync("javac",["-encoding","UTF-8","-d",tmp,code,harness,proof,proofHarness,https,policy,httpsHarness,gpsClient,centralClient,snapshotClient,identityClient,incidentClient,fieldTransport,attempt,attemptHarness,flowClient,providers,providersHarness],{
    stdio:"inherit",shell:false,timeout:30_000,
  });
  if(javac.error || javac.status!==0)throw Error("Compilação Java do contrato callback falhou.");
  const java=spawnSync("java",["-cp",tmp,"com.axesistemas.axedespacho.AxeNativeCallbackGuardHarness"],{
    stdio:"inherit",shell:false,timeout:30_000,
  });
  if(java.error || java.status!==0)throw Error("Validação Java do callback OAuth falhou.");
  const proofRun=spawnSync("java",["-cp",tmp,"com.axesistemas.axedespacho.AxeDeviceProofMessageHarness"],{
    stdio:"inherit",shell:false,timeout:30_000,
  });
  if(proofRun.error || proofRun.status!==0)throw Error("Validação Java da prova de posse falhou.");
  const httpsRun=spawnSync("java",["-cp",tmp,"com.axesistemas.axedespacho.AxeNativeHttpsExchangeHarness"],{stdio:"inherit",shell:false,timeout:30_000});
  if(httpsRun.error || httpsRun.status!==0)throw Error("Validação Java HTTPS falhou.");
  const flowRun=spawnSync("java",["-cp",tmp,"com.axesistemas.axedespacho.AxeNativeAuthorizationAttemptHarness"],{stdio:"inherit",shell:false,timeout:30_000});
  if(flowRun.error || flowRun.status!==0)throw Error("Validação do fluxo PKCE/prova falhou.");
  const providersRun=spawnSync("java",["-cp",tmp,"com.axesistemas.axedespacho.AxeLocationLabProviderStateHarness"],{stdio:"inherit",shell:false,timeout:30_000});
  if(providersRun.error || providersRun.status!==0)throw Error("Validação dos provedores GPS de laboratório falhou.");
} finally {
  rmSync(tmp,{recursive:true,force:true});
}
