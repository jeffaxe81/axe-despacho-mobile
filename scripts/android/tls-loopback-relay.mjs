// GitHub integration instrumentation only. No external listener, DNS,
// redirect, credential logging or change to the Central application server.
import {createServer} from "node:tls";
import {connect} from "node:net";
import {readFileSync} from "node:fs";

if (process.env.CI !== "true" || process.env.GITHUB_ACTIONS !== "true" ||
    process.env.AXE_ANDROID_E2E !== "1" ||
    !["refs/heads/integration/master-30-frentes","refs/heads/release/lote1-mobile-candidate","refs/heads/release/mobile-48-57-58-candidate"].includes(process.env.GITHUB_REF) ||
    process.argv.length !== 4) throw Error("Disposable Android TLS fixture required");

const server = createServer({
  key: readFileSync(process.argv[2]),
  cert: readFileSync(process.argv[3]),
  minVersion: "TLSv1.2",
  handshakeTimeout: 5000,
}, secure => {
  const upstream = connect({host: "127.0.0.1", port: 18765});
  // Preserve the fixture's exact HTTP bytes and connection/ACK loss semantics.
  // No application parsing, retry, destination selection or HTTP fallback.
  secure.setTimeout(15000, () => secure.destroy());
  upstream.setTimeout(15000, () => upstream.destroy());
  secure.on("error", () => upstream.destroy());
  upstream.on("error", () => secure.destroy());
  secure.on("close", () => upstream.destroy());
  upstream.on("close", hadError => { if (hadError) secure.destroy(); else if (!secure.destroyed) secure.end(); });
  secure.pipe(upstream);
  upstream.pipe(secure);
});
server.maxConnections = 24;
server.on("error", () => { console.error("ANDROID_TLS_RELAY_FAILED"); process.exitCode = 1; });
server.listen(18766, "127.0.0.1", () => console.log("ANDROID_TLS_RELAY_READY"));
