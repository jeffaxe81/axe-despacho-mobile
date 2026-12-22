import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function check(ok, message) {
  if (!ok) throw new Error(message);
}
const root = process.cwd();
const config = readFileSync(resolve(root, "capacitor.config.ts"), "utf8");
check(/appId:\s*["']com\.axesistemas\.axedespacho["']/.test(config), "ID Android inesperado.");
check(!/server:\s*\{/.test(config), "Capacitor server.url/cleartext não permitido na fase Android.");
const manifestPath = resolve(root, "android/app/src/main/AndroidManifest.xml");
check(existsSync(manifestPath), "Projeto Android não criado. Rode npx cap add android.");
const manifest = readFileSync(manifestPath, "utf8");
check(/<application\b/.test(manifest), "AndroidManifest sem application.");
check(/<application\b[^>]*android:allowBackup\s*=\s*["']false["']/.test(manifest), "Backup Android deve permanecer desabilitado para o cofre nativo.");
check(!/usesCleartextTraffic\s*=\s*["']true["']/.test(manifest), "Tráfego HTTP liberado indevidamente.");
check(!/ACCESS_BACKGROUND_LOCATION/.test(manifest), "Permissão GPS background antecipada sem serviço homologado.");
check(/android:foregroundServiceType\s*=\s*["']location["']/.test(manifest), "GPS laboratório sem foregroundServiceType location.");
check(/android:name\s*=\s*["']\.AxeLocationLabService["']/.test(manifest), "Serviço nativo GPS laboratório ausente.");
check(/android:exported\s*=\s*["']false["']/.test(manifest), "Serviço não exportado obrigatório.");
check(/android\.permission\.FOREGROUND_SERVICE_LOCATION/.test(manifest), "Permissão FGS location ausente.");
const javaPath = resolve(root,"android/app/src/main/java/com/axesistemas/axedespacho");
check(existsSync(resolve(javaPath,"AxeLocationLabService.java")), "Serviço Java laboratório ausente.");
check(existsSync(resolve(javaPath,"AxeLocationLabProviderState.java")), "Controle de provedores GPS laboratório ausente.");
check(existsSync(resolve(javaPath,"AxeLocationLabPlugin.java")), "Plugin Java laboratório ausente.");
for (const nativeClass of ["AxeNativeAuthPolicy.java", "AxeNativeSessionVault.java", "AxeNativeAuthLabPlugin.java", "AxeNativeCallbackGuard.java", "AxeNativeAuthorizationAttempt.java", "AxeDeviceProofMessage.java", "AxeDeviceProofSigner.java","AxeNativeHttpsExchange.java","AxeNativeFieldTransport.java","AxeNativeFieldOperations.java","AxeNativeGpsFix.java","AxeNativeFieldPlugin.java"]) {
  check(existsSync(resolve(javaPath,nativeClass)), "Classe nativa de autenticação laboratório ausente: "+nativeClass);
}
const transport=readFileSync(resolve(javaPath,"AxeNativeHttpsExchange.java"),"utf8");
check(!/@PluginMethod|@CapacitorPlugin|public class|setHostnameVerifier|setSSLSocketFactory/.test(transport), "Transporte deve ser nativo, sem bridge ou desativação de TLS.");
check(transport.includes("AxeNativeAuthPolicy.isOperationalLoginReady()") && transport.includes("setInstanceFollowRedirects(false)"),"Gate HTTPS e bloqueio de redirect obrigatórios.");
for(const name of ["AxeNativeFieldTransport.java","AxeNativeFieldOperations.java"]){
  const source=readFileSync(resolve(javaPath,name),"utf8");
  check(!/@PluginMethod|@CapacitorPlugin|public class|setHostnameVerifier|setSSLSocketFactory/.test(source),"Field operations must remain native-only with platform TLS.");
}
const fieldOperations=readFileSync(resolve(javaPath,"AxeNativeFieldOperations.java"),"utf8");
check(fieldOperations.includes("AxeNativeAuthPolicy.isOperationalLoginReady()") &&
  fieldOperations.includes("AxeNativeSessionVault.readExchangeSession"),"Field operations require hard gate and native vault.");
const fieldPlugin=readFileSync(resolve(javaPath,"AxeNativeFieldPlugin.java"),"utf8");
check(/FIELD_UI_APPROVED\s*=\s*false\s*;/.test(fieldPlugin)&&fieldPlugin.includes("AxeNativeAuthPolicy.isOperationalLoginReady()"),"Native field bridge must remain disabled.");
check(fieldPlugin.includes('exactCommandInteger(call.getData().opt("incidentId"),false)')&&
  fieldPlugin.includes('exactCommandInteger(call.getData().opt("revision"),true)')&&!fieldPlugin.includes("call.getInt("),
  "Native field commands must reject coercion before reaching the transport.");
check(readFileSync(resolve(javaPath,"MainActivity.java"),"utf8").includes("registerPlugin(AxeNativeFieldPlugin.class)"),"Field bridge missing.");
check(fieldPlugin.includes("lifecycle.get()==ticket")&&fieldPlugin.includes("read.run(()->operationAllowed(ticket))")&&
  fieldPlugin.includes("pendingCaptureCancel=timeout")&&fieldOperations.includes("session.handle,body,active"), "Native operations must revalidate foreground lifecycle at transport and bridge boundaries.");
check(fieldPlugin.includes("getCurrentLocation(LocationManager.GPS_PROVIDER")&&fieldPlugin.includes("ACCESS_FINE_LOCATION")&&
  fieldPlugin.includes("handleOnPause()")&&!/call\.get(?:Double|Float|Long)\(\s*"(?:latitude|longitude|accuracy)/i.test(fieldPlugin),
  "Foreground GPS must remain native-only and bound to precise permission and lifecycle.");
check(fieldPlugin.includes("!paused&&activity")&&fieldPlugin.includes("handleOnPause(){paused=true;invalidateForeground()")&&
  fieldPlugin.includes("handleOnResume(){super.handleOnResume();paused=false;")&&!fieldOperations.includes("()->true"),
  "Field facade must have no unconditional lifecycle bypass and must reject calls while paused.");
const proofSigner=readFileSync(resolve(javaPath,"AxeDeviceProofSigner.java"),"utf8");
check(proofSigner.includes("ApplicationInfo.FLAG_DEBUGGABLE"), "Assinatura de laboratório deve exigir APK debug.");
check(!/@PluginMethod|@CapacitorPlugin|public class/.test(proofSigner), "Assinatura nativa não deve ser exposta como plugin.");
const nativeAuthPolicy=readFileSync(resolve(javaPath,"AxeNativeAuthPolicy.java"),"utf8");
check(/OPERATIONAL_LOGIN_ENABLED\s*=\s*false\s*;/.test(nativeAuthPolicy), "Login Android não pode ser ativado neste ciclo.");
const callbackGuard=readFileSync(resolve(javaPath,"AxeNativeCallbackGuard.java"),"utf8");
check(callbackGuard.includes("validateAndConsume("), "Validação nativa do callback OAuth ausente.");
check(callbackGuard.includes("PendingAttempt"), "Proteção antirreplay nativa ausente.");
const nativeLab=readFileSync(resolve(javaPath,"AxeNativeAuthLabPlugin.java"),"utf8");
check(/@CapacitorPlugin\(name\s*=\s*"AxeNativeAuthLab"\)/.test(nativeLab), "Nome do plugin PKCE divergente.");
check(!/response\.put\(\s*"(?:verifier|codeVerifier|token|accessToken|refreshToken|sessionHandle|secret)"/i.test(nativeLab), "PKCE e segredos não podem ser exportados à WebView.");
check(!/ACTION_VIEW|startActivity|https?:\/\//.test(nativeLab), "PKCE LAB não pode abrir URL externa ou navegar fora da WebView.");
check(readFileSync(resolve(javaPath,"MainActivity.java"),"utf8").includes("registerPlugin(AxeLocationLabPlugin.class)"), "Plugin não registrado na Activity.");
check(readFileSync(resolve(javaPath,"MainActivity.java"),"utf8").includes("registerPlugin(AxeNativeAuthLabPlugin.class)"), "Plugin PKCE não registrado na Activity.");
check(!/android:scheme=["']https["']/.test(manifest), "App Link Android não aprovado: domínio oficial e assetlinks.json ainda pendentes.");
check(!/android:autoVerify=["']true["']/.test(manifest), "Verificação App Links não autorizada sem domínio e associação aprovados.");
const debugRoot=resolve(root,"android/app/src/debug");
const debugManifest=readFileSync(resolve(debugRoot,"AndroidManifest.xml"),"utf8");
check(debugManifest.includes('android:name=".AxeKeystoreLabInstrumentation"') &&
  debugManifest.includes('android:targetPackage="com.axesistemas.axedespacho"'),"Instrumentação Keystore debug ausente.");
check(existsSync(resolve(debugRoot,"java/com/axesistemas/axedespacho/AxeKeystoreLabInstrumentation.java")),
  "Teste Android Keystore ausente.");
check(!manifest.includes("AxeKeystoreLabInstrumentation") &&
  !existsSync(resolve(javaPath,"AxeKeystoreLabInstrumentation.java")),
  "Instrumentação destrutiva não pode integrar a variante release.");
const apkConfig = resolve(root, "android/app/build.gradle");
check(existsSync(apkConfig), "Projeto Gradle Android não encontrado.");
const build = readFileSync(apkConfig, "utf8");
check(build.includes("com.axesistemas.axedespacho"), "ID do pacote nativo não coincide com AXE Despacho.");
console.log("Android debug: GPS/PKCE apenas laboratório; login nativo e App Links bloqueados; nenhum segredo exportado.");

const authAttempt=readFileSync(resolve(javaPath,"AxeNativeAuthorizationAttempt.java"),"utf8");
check(!/@PluginMethod|@CapacitorPlugin|public class/.test(authAttempt)&&authAttempt.includes("AxeNativeCallbackGuard.validateAndConsume")&&authAttempt.includes("Arrays.fill(local,(byte)0)"),"Native authorization attempt must be private and one-shot.");
