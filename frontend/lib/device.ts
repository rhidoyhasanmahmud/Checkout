import { toHex, type Address, type Hex } from "viem";

type Profile = { secret: Hex; blind: Hex; embedding: number[] };
type RecordData = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
const store = "profiles";
const aad = (id: string) => new TextEncoder().encode(id);

// IndexedDB can persist a non-extractable CryptoKey via structured cloning.
// Same-origin code can still invoke it. This is not a hardware keystore.
async function transaction<T>(
  mode: IDBTransactionMode,
  operation: (s: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("checkout-v2", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(store);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(store, mode);
      const request = operation(tx.objectStore(store));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

export const profileId = (registry: Address, wallet: Address, commitment: bigint) =>
  [421614, registry.toLowerCase(), wallet.toLowerCase(), commitment.toString()].join("/");

export function newProfile(
  embedding: number[],
  blind = toHex(crypto.getRandomValues(new Uint8Array(32))),
) {
  return { secret: toHex(crypto.getRandomValues(new Uint8Array(16))), blind, embedding };
}

export async function storeProfile(id: string, profile: Profile) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad(id) },
    key,
    new TextEncoder().encode(JSON.stringify(profile)),
  );
  await transaction("readwrite", (s) => s.put({ key, iv, ciphertext }, id));
}

export async function loadProfile(id: string): Promise<Profile> {
  const data: RecordData | undefined = await transaction("readonly", (s) => s.get(id));
  if (!data) throw new Error("Open the browser profile used to enroll this wallet.");
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.iv, additionalData: aad(id) },
    data.key,
    data.ciphertext,
  );
  return JSON.parse(new TextDecoder().decode(bytes));
}

export const deleteProfile = (id: string) => transaction("readwrite", (s) => s.delete(id));
export const clearProfiles = () => transaction("readwrite", (s) => s.clear());
