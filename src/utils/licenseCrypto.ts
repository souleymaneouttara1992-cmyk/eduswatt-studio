import type {
  LicenseCertificate,
  LicensePayload,
  LicenseVerificationResult,
  RevocationEntry,
} from "../types";

const KEYPAIR_STORAGE_KEY = "eduswatt_ecdsa_authority_jwk_v1";
const ACTIVE_LICENSE_STORAGE_KEY = "eduswatt_active_license_v1";
const REVOCATIONS_STORAGE_KEY = "eduswatt_revoked_licenses_v1";

interface StoredKeyPair {
  privateKeyJwk: JsonWebKey;
  publicKeyJwk: JsonWebKey;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToUint8Array(base64url: string): Uint8Array {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((base64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function canonicalPayloadString(payload: LicensePayload): string {
  return JSON.stringify({
    serial: payload.serial,
    holder: payload.holder,
    organization: payload.organization,
    edition: payload.edition,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    features: [...payload.features],
  });
}

async function computeThumbprint(publicKeyJwk: JsonWebKey): Promise<string> {
  const encoded = new TextEncoder().encode(
    JSON.stringify({ crv: publicKeyJwk.crv, kty: publicKeyJwk.kty, x: publicKeyJwk.x, y: publicKeyJwk.y })
  );
  const hash = await crypto.subtle.digest("SHA-256", encoded);
  return bufferToBase64Url(hash).slice(0, 16).toUpperCase();
}

async function getOrCreateSigningKeyPair(): Promise<{
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}> {
  const raw = localStorage.getItem(KEYPAIR_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as StoredKeyPair;
      const privateKey = await crypto.subtle.importKey(
        "jwk",
        parsed.privateKeyJwk,
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["sign"]
      );
      return { privateKey, publicKeyJwk: parsed.publicKeyJwk };
    } catch {
      // Regenerate below if stored key was corrupted
    }
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const privateKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const publicKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  localStorage.setItem(KEYPAIR_STORAGE_KEY, JSON.stringify({ privateKeyJwk, publicKeyJwk }));

  return { privateKey: keyPair.privateKey, publicKeyJwk };
}

export function generateLicenseSerial(): string {
  const randomBytes = new Uint8Array(6);
  crypto.getRandomValues(randomBytes);
  const hex = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");
  return `ESW-2026-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export async function issueOfflineLicense(params: {
  holder: string;
  organization: string;
  edition: LicensePayload["edition"];
  validDays?: number;
}): Promise<LicenseCertificate> {
  const { privateKey, publicKeyJwk } = await getOrCreateSigningKeyPair();
  const now = new Date();
  const expiry = new Date(now.getTime() + (params.validDays ?? 365) * 86_400_000);

  const payload: LicensePayload = {
    serial: generateLicenseSerial(),
    holder: params.holder.trim(),
    organization: params.organization.trim(),
    edition: params.edition,
    issuedAt: now.toISOString(),
    expiresAt: expiry.toISOString(),
    features: [
      "SCIENTIFIC_EDITOR_PDF_LATEX",
      "LOCAL_WAV_SILENCE_REMOVAL",
      "LOCAL_IMAGE_TOOLKIT",
      "OFFLINE_TTS_FALLBACK",
    ],
  };

  const dataBytes = new TextEncoder().encode(canonicalPayloadString(payload));
  const signatureBuffer = await crypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    dataBytes
  );

  const cert: LicenseCertificate = {
    format: "EDUSWATT-LIC-V1",
    payload,
    signature: bufferToBase64Url(signatureBuffer),
    publicKeyJwk,
    keyThumbprint: await computeThumbprint(publicKeyJwk),
  };

  saveActiveLicense(cert);
  return cert;
}

export function getRevocationList(): RevocationEntry[] {
  try {
    const raw = localStorage.getItem(REVOCATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RevocationEntry[]) : [];
  } catch {
    return [];
  }
}

export function revokeLicenseSerial(serial: string, holder: string, reason: string): RevocationEntry[] {
  const list = getRevocationList();
  const normalized = serial.trim().toUpperCase();
  if (!list.some((item) => item.serial.toUpperCase() === normalized)) {
    list.unshift({
      serial: normalized,
      holder,
      revokedAt: new Date().toISOString(),
      reason: reason.trim() || "Révocation manuelle immédiate / Instant manual revocation",
    });
    localStorage.setItem(REVOCATIONS_STORAGE_KEY, JSON.stringify(list));
  }
  return list;
}

export function clearRevocationEntry(serial: string): RevocationEntry[] {
  const list = getRevocationList().filter(
    (entry) => entry.serial.toUpperCase() !== serial.trim().toUpperCase()
  );
  localStorage.setItem(REVOCATIONS_STORAGE_KEY, JSON.stringify(list));
  return list;
}

export function getSavedActiveLicense(): LicenseCertificate | null {
  try {
    const raw = localStorage.getItem(ACTIVE_LICENSE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LicenseCertificate;
  } catch {
    return null;
  }
}

export function saveActiveLicense(cert: LicenseCertificate | null): void {
  if (!cert) {
    localStorage.removeItem(ACTIVE_LICENSE_STORAGE_KEY);
    return;
  }
  localStorage.setItem(ACTIVE_LICENSE_STORAGE_KEY, JSON.stringify(cert));
}

export async function verifyLicenseCertificate(
  cert: LicenseCertificate | null
): Promise<LicenseVerificationResult> {
  if (!cert) {
    return {
      valid: false,
      status: "NONE",
      messageFr: "Aucune licence .lic active sur ce poste.",
      messageEn: "No active .lic license loaded on this workstation.",
    };
  }

  if (
    cert.format !== "EDUSWATT-LIC-V1" ||
    !cert.payload ||
    typeof cert.payload.serial !== "string" ||
    typeof cert.signature !== "string" ||
    !cert.publicKeyJwk
  ) {
    return {
      valid: false,
      status: "INVALID_SIGNATURE",
      messageFr: "Structure du fichier .lic invalide ou corrompue.",
      messageEn: "Invalid or malformed .lic certificate structure.",
      certificate: cert,
    };
  }

  const revocations = getRevocationList();
  const revokedMatch = revocations.find(
    (item) => item.serial.toUpperCase() === cert.payload.serial.toUpperCase()
  );
  if (revokedMatch) {
    return {
      valid: false,
      status: "REVOKED",
      messageFr: `Licence révoquée instantanément le ${new Date(revokedMatch.revokedAt).toLocaleString("fr-FR")}.`,
      messageEn: `License instantly revoked on ${new Date(revokedMatch.revokedAt).toLocaleString("en-US")}.`,
      certificate: cert,
    };
  }

  try {
    const verifyKey = await crypto.subtle.importKey(
      "jwk",
      cert.publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );

    const payloadBytes = new TextEncoder().encode(canonicalPayloadString(cert.payload));
    const sigBytes = base64UrlToUint8Array(cert.signature);
    const sigBuffer = new ArrayBuffer(sigBytes.byteLength);
    new Uint8Array(sigBuffer).set(sigBytes);

    const signatureOk = await crypto.subtle.verify(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      verifyKey,
      sigBuffer,
      payloadBytes
    );

    if (!signatureOk) {
      return {
        valid: false,
        status: "INVALID_SIGNATURE",
        messageFr: "Signature cryptographique ECDSA P-256 invalide (fichier altéré).",
        messageEn: "Invalid ECDSA P-256 cryptographic signature (certificate tampered).",
        certificate: cert,
      };
    }

    if (Date.now() > new Date(cert.payload.expiresAt).getTime()) {
      return {
        valid: false,
        status: "EXPIRED",
        messageFr: "Certificat .lic expiré.",
        messageEn: "Certificate .lic has expired.",
        certificate: cert,
      };
    }

    return {
      valid: true,
      status: "ACTIVE",
      messageFr: "Licence hors ligne valide — signature ECDSA P-256 vérifiée.",
      messageEn: "Valid offline license — ECDSA P-256 signature verified.",
      certificate: cert,
    };
  } catch {
    return {
      valid: false,
      status: "INVALID_SIGNATURE",
      messageFr: "Échec de vérification cryptographique du certificat .lic.",
      messageEn: "Cryptographic verification failed for .lic certificate.",
      certificate: cert,
    };
  }
}
