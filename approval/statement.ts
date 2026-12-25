// Our own signed statements about an image: an in-toto statement in a DSSE envelope in a Sigstore bundle, attached to the image as a referrer.
// The key never comes here. `sign` sends the bytes to the key service and gets a signature back.
import { verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { BUNDLE, EMPTY, MANIFEST, type Document, type Registry, asDocument, isDigest, sha256 } from "./registry.ts";

export const PERMIT = "https://pavedroads.dev/evidence/permit/v1";
export const READY = "https://pavedroads.dev/evidence/ready/v1";
export const COPY = "https://pavedroads.dev/evidence/copy/v1";
const PAYLOAD = "application/vnd.in-toto+json";

/** Gives back an ECDSA P-256 signature over SHA-256 of these bytes, in DER. */
export type Sign = (bytes: Buffer) => Promise<Buffer>;

/** What is really signed: the type and the text, each with its length, so that nobody can move the border between them. */
export const pae = (type: string, text: Buffer): Buffer => Buffer.concat([Buffer.from(`DSSEv1 ${Buffer.byteLength(type)} ${type} ${text.length} `), text]);

export async function makeBundle(what: { name: string; digest: string; type: string; predicate: object }, sign: Sign, publicKey: string): Promise<Buffer> {
  if (!isDigest(what.digest)) throw new Error(`"${what.digest}" is not a digest`);
  const payload = Buffer.from(JSON.stringify({
    _type: "https://in-toto.io/Statement/v1",
    subject: [{ name: what.name, digest: { sha256: what.digest.slice(7) } }],
    predicateType: what.type,
    predicate: what.predicate,
  }));
  const bytes = pae(PAYLOAD, payload);
  const signature = await sign(bytes);
  if (!verify("sha256", bytes, publicKey, signature)) throw new Error("the key service gave a signature that does not fit our public key");
  return Buffer.from(JSON.stringify({
    mediaType: BUNDLE,
    verificationMaterial: { publicKey: { hint: sha256(publicKey).slice(7, 39) } },
    dsseEnvelope: { payload: payload.toString("base64"), payloadType: PAYLOAD, signatures: [{ sig: signature.toString("base64") }] },
  }));
}

/** Attaches a bundle to an image in the store. The image has to be there already. */
export async function attach(store: Registry, repo: string, digest: string, type: string, bundle: Buffer, now = new Date()): Promise<Document> {
  const image = await store.document(repo, digest);
  const empty = Buffer.from("{}");
  const proof = asDocument({
    schemaVersion: 2, mediaType: MANIFEST, artifactType: BUNDLE,
    config: { mediaType: EMPTY, digest: sha256(empty), size: 2 },
    layers: [{ mediaType: BUNDLE, digest: sha256(bundle), size: bundle.length }],
    subject: { mediaType: image.mediaType, digest: image.digest, size: image.bytes.length },
    annotations: { "org.opencontainers.image.created": now.toISOString(), "dev.sigstore.bundle.content": "dsse-envelope", "dev.sigstore.bundle.predicateType": type },
  } as { mediaType: string });
  await store.putBlob(repo, sha256(empty), 2, async () => new Uint8Array(empty));
  await store.putBlob(repo, sha256(bundle), bundle.length, async () => new Uint8Array(bundle));
  await store.putDocument(repo, proof);
  if (!(await store.attached(repo, digest)).some(d => d.digest === proof.digest)) throw new Error(`${repo}@${digest}: stored, but the store does not list it`);
  return proof;
}

/** The key service: OpenBao's transit engine. The key is made once with type ecdsa-p256 and can't be exported. */
export function openBao(address: string, key: string, token: () => Promise<string>): { sign: Sign; publicKey: () => Promise<string> } {
  const call = async (path: string, body?: object): Promise<any> => {
    const answer = await fetch(`${address}/v1/transit/${path}`, {
      method: body ? "POST" : "GET", signal: AbortSignal.timeout(10_000),
      headers: { "x-vault-token": await token(), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!answer.ok) throw new Error(`the key service answers ${answer.status} for ${path}`);
    return (await answer.json() as { data: unknown }).data;
  };
  return {
    async sign(bytes) {
      const { signature } = await call(`sign/${key}/sha2-256`, { input: bytes.toString("base64"), marshaling_algorithm: "asn1" });
      const [, , sig] = String(signature).split(":");         // vault:v1:<base64>
      if (!sig) throw new Error("the key service gave no signature");
      return Buffer.from(sig, "base64");
    },
    async publicKey() {
      const { keys, latest_version } = await call(`keys/${key}`);
      return keys[String(latest_version)].public_key;
    },
  };
}

/** Signs in to the key service with a name and a password that stands in a file, and asks again shortly before the pass ends. */
export function signIn(address: string, name: string, passwordFile: string): () => Promise<string> {
  let pass = "", until = 0;
  return async () => {
    if (Date.now() < until) return pass;
    const answer = await fetch(`${address}/v1/auth/userpass/login/${name}`, { method: "POST", signal: AbortSignal.timeout(10_000), body: JSON.stringify({ password: readFileSync(passwordFile, "utf8").trim() }) });
    if (!answer.ok) throw new Error(`the key service does not let ${name} in: ${answer.status}`);
    const { client_token, lease_duration } = (await answer.json() as { auth: { client_token: string; lease_duration: number } }).auth;
    pass = client_token;
    until = Date.now() + lease_duration * 800;
    return pass;
  };
}
