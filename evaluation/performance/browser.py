"""Local component measurements only. No network, user profile, camera or physical key."""
import base64
import hashlib
import importlib.metadata
import json
import os
import platform
import secrets
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from playwright.sync_api import sync_playwright

ORIGIN = "https://checkout.test"
ASSETS = Path("frontend/public/zk")
WARMUP, RUNS = 5, 100
vk = json.loads(Path("zk/build/verification_key.json").read_text())


def local(route):
    url = route.request.url
    if url == ORIGIN + "/":
        route.fulfill(content_type="text/html", body="<!doctype html><title>Local benchmark</title>")
    elif url in (ORIGIN + "/zk/" + f for f in
                 ("snarkjs.min.js", "pinVerification.wasm", "pinVerification.zkey")):
        route.fulfill(path=ASSETS / url.split("/")[-1])
    else:
        route.abort()


def verify_assertion(assertion, challenge, public_key, counter):
    client, auth, signature = map(base64.b64decode, assertion)
    data = json.loads(client)
    expected = base64.urlsafe_b64encode(challenge).rstrip(b"=").decode()
    if (data["type"] != "webauthn.get" or data["origin"] != ORIGIN or data["challenge"] != expected
            or data.get("crossOrigin") or auth[:32] != hashlib.sha256(b"checkout.test").digest()
            or auth[32] & 5 != 5 or int.from_bytes(auth[33:37], "big") <= counter):
        raise ValueError("Invalid virtual assertion")
    public_key.verify(signature, auth + hashlib.sha256(client).digest(), ec.ECDSA(hashes.SHA256()))
    return int.from_bytes(auth[33:37], "big")


def measure(page):
    page.route("**/*", local)
    page.goto(ORIGIN)
    page.add_script_tag(url=ORIGIN + "/zk/snarkjs.min.js")
    spki = page.evaluate("""async () => {
      window.b64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
      window.cred = await navigator.credentials.create({publicKey:{
        challenge:crypto.getRandomValues(new Uint8Array(32)),
        rp:{id:"checkout.test",name:"Local component test"},
        user:{id:new Uint8Array([1]),name:"fixture",displayName:"fixture"},
        pubKeyCredParams:[{type:"public-key",alg:-7}],
        authenticatorSelection:{userVerification:"required"}
      }});
      return b64(cred.response.getPublicKey());
    }""")
    key = serialization.load_der_public_key(base64.b64decode(spki))
    rows, counter = [], 0
    for i in range(-WARMUP, RUNS):
        challenge = secrets.token_bytes(32)
        raw = int.from_bytes(challenge, "big")
        payload = dict(wallet="314", pin="8432", deviceSecret="931237123812382194",
                       digestLo=str(raw % 2**128), digestHi=str(raw >> 128))
        result = page.evaluate("""async ({input,vk,challenge,first}) => {
          const row={};
          async function proof(){
            const start=performance.now();
            const r=await snarkjs.groth16.fullProve(input,"/zk/pinVerification.wasm","/zk/pinVerification.zkey");
            const end=performance.now();
            if(!await snarkjs.groth16.verify(vk,r.publicSignals,r.proof)) throw Error("Invalid proof");
            row.verifyMs=performance.now()-end;
            row.proveMs=end-start;
          }
          async function webauthn(){
            const bytes=new Uint8Array(challenge);
            const start=performance.now();
            const a=await navigator.credentials.get({publicKey:{challenge:bytes,rpId:"checkout.test",
              allowCredentials:[{id:cred.rawId,type:"public-key"}],userVerification:"required"}});
            row.virtualAssertionMs=performance.now()-start;
            if(a.id!==cred.id) throw Error("Credential mismatch");
            row.assertion=[a.response.clientDataJSON,a.response.authenticatorData,a.response.signature].map(b64);
          }
          if(first){await proof();await webauthn()} else {await webauthn();await proof()}
          return row;
        }""", dict(input=payload, challenge=list(challenge), vk=vk, first=i % 2 == 0))
        counter = verify_assertion(result.pop("assertion"), challenge, key, counter)
        if i >= 0:
            rows.append({"run": i+1, **result})
    return rows


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), headless=True)
        page = browser.new_page()
        dev = page.context.new_cdp_session(page)
        dev.send("WebAuthn.enable")
        dev.send("WebAuthn.addVirtualAuthenticator", {"options": {
            "protocol": "ctap2", "transport": "usb", "hasUserVerification": True,
            "isUserVerified": True, "automaticPresenceSimulation": True}})
        env = dict(started=datetime.now(timezone.utc).isoformat(), chromium=browser.version,
                   playwright=importlib.metadata.version("playwright"), os=platform.system(),
                   kernel=platform.release(), cpu=platform.processor() or platform.machine(),
                   logicalCPUs=os.cpu_count(), warmups=WARMUP, runs=RUNS,
                   network="intercepted checkout.test, fresh headless profile",
                   authenticator="virtual CTAP2, automated presence and verification",
                   zkeySha256=hashlib.sha256((ASSETS / "pinVerification.zkey").read_bytes()).hexdigest())
        cpuinfo = Path("/proc/cpuinfo")
        if cpuinfo.exists():
            env["cpu"] = next((line.split(":", 1)[1].strip() for line in cpuinfo.read_text().splitlines()
                               if line.startswith("model name")), env["cpu"])
        rows = measure(page)
        browser.close()
    dest = Path("evaluation/private/browser.json")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps({"environment": env, "samples": rows}, indent=2) + "\n")
    print(f"{len(rows)} complete pairs saved to {dest}")


if __name__ == "__main__":
    main()
