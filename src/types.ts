export type AppSection = "help" | "editor" | "utilities" | "licenses";

export type UiLanguage = "fr" | "en";

export type VoiceMode = "male" | "female" | "dialogue";

export interface DialogueLine {
  speaker: "male" | "female";
  speakerLabelFr: string;
  speakerLabelEn: string;
  textFr: string;
  textEn: string;
}

export interface RemovedItemSummary {
  id: string;
  indexLabel: string;
  titleFr: string;
  titleEn: string;
  summaryFr: string;
  summaryEn: string;
  replacementFr: string;
  replacementEn: string;
  targetSection: AppSection;
  actionLabelFr: string;
  actionLabelEn: string;
}

export interface ScientificDoc {
  id: string;
  title: string;
  authors: string;
  affiliation: string;
  abstractText: string;
  keywords: string;
  language: UiLanguage;
  body: string;
  updatedAt: string;
}

export interface TocHeading {
  id: string;
  level: 1 | 2 | 3;
  numberLabel: string;
  text: string;
  lineIndex: number;
  wordCount: number;
}

export interface LicensePayload {
  serial: string;
  holder: string;
  organization: string;
  edition: "EduSwatt Studio Pro" | "EduSwatt Academic" | "EduSwatt Lab";
  issuedAt: string;
  expiresAt: string;
  features: string[];
}

export interface LicenseCertificate {
  format: "EDUSWATT-LIC-V1";
  payload: LicensePayload;
  signature: string;
  publicKeyJwk: JsonWebKey;
  keyThumbprint: string;
}

export interface RevocationEntry {
  serial: string;
  holder: string;
  revokedAt: string;
  reason: string;
}

export type LicenseStatusCode = "ACTIVE" | "REVOKED" | "EXPIRED" | "INVALID_SIGNATURE" | "NONE";

export interface LicenseVerificationResult {
  valid: boolean;
  status: LicenseStatusCode;
  messageFr: string;
  messageEn: string;
  certificate?: LicenseCertificate;
}
