import React, { useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Download,
  FileKey2,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  Upload,
} from "lucide-react";
import type {
  LicenseCertificate,
  LicensePayload,
  LicenseVerificationResult,
  RevocationEntry,
  UiLanguage,
} from "../types";
import {
  clearRevocationEntry,
  getRevocationList,
  getSavedActiveLicense,
  issueOfflineLicense,
  revokeLicenseSerial,
  saveActiveLicense,
  verifyLicenseCertificate,
} from "../utils/licenseCrypto";

interface OfflineLicensesViewProps {
  uiLang: UiLanguage;
  onLicenseChange?: (result: LicenseVerificationResult) => void;
}

export const OfflineLicensesView: React.FC<OfflineLicensesViewProps> = ({
  uiLang,
  onLicenseChange,
}) => {
  const isFr = uiLang === "fr";

  const [holder, setHolder] = useState("Dr. Claire Moreau");
  const [organization, setOrganization] = useState("Université Scientifique EduSwatt");
  const [edition, setEdition] = useState<LicensePayload["edition"]>("EduSwatt Studio Pro");
  const [validDays, setValidDays] = useState<number>(365);
  const [revokeReason, setRevokeReason] = useState(
    isFr ? "Renouvellement de poste / Révocation immédiate" : "Workstation transfer / Instant revocation"
  );

  const [verification, setVerification] = useState<LicenseVerificationResult>({
    valid: false,
    status: "NONE",
    messageFr: "Vérification en cours...",
    messageEn: "Verifying...",
  });
  const [revocations, setRevocations] = useState<RevocationEntry[]>(() => getRevocationList());
  const [actionNotice, setActionNotice] = useState<string>("");
  const [otpTestLog, setOtpTestLog] = useState<string>("");

  const refreshVerification = async (cert: LicenseCertificate | null) => {
    const res = await verifyLicenseCertificate(cert);
    setVerification(res);
    onLicenseChange?.(res);
  };

  useEffect(() => {
    refreshVerification(getSavedActiveLicense());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleActivateOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holder.trim() || !organization.trim()) {
      setActionNotice(
        isFr
          ? "Veuillez renseigner le titulaire et l'organisation."
          : "Please enter both holder name and organization."
      );
      return;
    }

    const cert = await issueOfflineLicense({
      holder,
      organization,
      edition,
      validDays,
    });
    await refreshVerification(cert);
    setActionNotice(
      isFr
        ? `Licence ${cert.payload.serial} signée (ECDSA P-256) et activée hors ligne.`
        : `License ${cert.payload.serial} signed (ECDSA P-256) and activated offline.`
    );
  };

  const handleExportLic = () => {
    const cert = verification.certificate;
    if (!cert) return;
    const blob = new Blob([JSON.stringify(cert, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cert.payload.serial}.lic`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportLic = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as LicenseCertificate;
      const result = await verifyLicenseCertificate(parsed);

      if (result.valid && result.certificate) {
        saveActiveLicense(result.certificate);
      }
      setVerification(result);
      onLicenseChange?.(result);
      setActionNotice(isFr ? result.messageFr : result.messageEn);
    } catch {
      const failed: LicenseVerificationResult = {
        valid: false,
        status: "INVALID_SIGNATURE",
        messageFr: "Fichier .lic illisible ou JSON invalide.",
        messageEn: "Unreadable .lic file or malformed JSON.",
      };
      setVerification(failed);
      onLicenseChange?.(failed);
      setActionNotice(isFr ? failed.messageFr : failed.messageEn);
    }
  };

  const handleInstantRevoke = async () => {
    const cert = verification.certificate;
    if (!cert) return;
    const updated = revokeLicenseSerial(cert.payload.serial, cert.payload.holder, revokeReason);
    setRevocations(updated);
    await refreshVerification(cert);
    setActionNotice(
      isFr
        ? `Révocation instantanée appliquée au numéro ${cert.payload.serial}.`
        : `Instant revocation applied to serial ${cert.payload.serial}.`
    );
  };

  const handleRemoveRevocation = async (serial: string) => {
    const updated = clearRevocationEntry(serial);
    setRevocations(updated);
    await refreshVerification(getSavedActiveLicense());
  };

  const handleTestLegacyOtp404 = async () => {
    try {
      const res = await fetch("/api/download/otp?code=123456");
      const text = await res.text();
      setOtpTestLog(`GET /api/download/otp?code=123456 -> HTTP ${res.status}\n${text}`);
    } catch {
      setOtpTestLog("Offline: legacy OTP route unavailable.");
    }
  };

  const cert = verification.certificate;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="space-y-1">
          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {isFr
              ? "Licences hors ligne · Remplace l'ancien téléchargement OTP (404)"
              : "Offline Licenses · Replaces legacy OTP download endpoint (404)"}
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {isFr
              ? "Activation cryptographique, Import/Export .lic & Révocation instantanée"
              : "Cryptographic Activation, .lic Import/Export & Instant Revocation"}
          </h1>
        </div>

        <button
          type="button"
          onClick={handleTestLegacyOtp404}
          className="px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap self-start cursor-pointer"
        >
          {isFr ? "Vérifier suppression OTP (404)" : "Verify OTP Removal (404)"}
        </button>
      </div>

      {otpTestLog && (
        <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">
          {otpTestLog}
        </pre>
      )}

      {actionNotice && (
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200">
          {actionNotice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Activation & Import/Export Controls */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <form onSubmit={handleActivateOffline} className="space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isFr ? "Activer / Émettre une licence .lic" : "Activate / Issue .lic License"}
              </h2>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {isFr ? "Titulaire" : "License Holder"}
              </label>
              <input
                type="text"
                value={holder}
                onChange={(e) => setHolder(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {isFr ? "Établissement / Organisation" : "Institution / Organization"}
              </label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isFr ? "Édition" : "Edition"}
                </label>
                <select
                  value={edition}
                  onChange={(e) => setEdition(e.target.value as LicensePayload["edition"])}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="EduSwatt Studio Pro">EduSwatt Studio Pro</option>
                  <option value="EduSwatt Academic">EduSwatt Academic</option>
                  <option value="EduSwatt Lab">EduSwatt Lab</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isFr ? "Validité (jours)" : "Validity (days)"}
                </label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={validDays}
                  onChange={(e) => setValidDays(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white transition-colors cursor-pointer"
            >
              {isFr
                ? "Signer & Activer hors ligne (ECDSA P-256)"
                : "Sign & Activate Offline (ECDSA P-256)"}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {isFr ? "Portabilité des fichiers .lic" : "Portable .lic Certificate Files"}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{isFr ? "Importer .lic" : "Import .lic"}</span>
                <input
                  type="file"
                  accept=".lic,application/json"
                  onChange={handleImportLic}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                disabled={!cert}
                onClick={handleExportLic}
                className="inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isFr ? "Exporter .lic" : "Export .lic"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Active Certificate Inspector & Instant Revocation */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FileKey2 className="w-5 h-5 text-slate-700 dark:text-slate-300" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isFr ? "État du certificat actif" : "Active Certificate Inspector"}
                </h2>
              </div>

              <div
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold ${
                  verification.status === "ACTIVE"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : verification.status === "REVOKED" || verification.status === "INVALID_SIGNATURE"
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {verification.status === "ACTIVE" ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : verification.status === "REVOKED" || verification.status === "INVALID_SIGNATURE" ? (
                  <Ban className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                <span>{verification.status}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isFr ? verification.messageFr : verification.messageEn}
            </p>

            {cert ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {isFr ? "Numéro de série" : "Serial Number"}
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {cert.payload.serial}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {isFr ? "Empreinte clé publique" : "Public Key Thumbprint"}
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {cert.keyThumbprint}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {isFr ? "Titulaire & Organisation" : "Holder & Organization"}
                    </div>
                    <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {cert.payload.holder} · {cert.payload.organization}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {isFr ? "Édition & Expiration" : "Edition & Expiry"}
                    </div>
                    <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {cert.payload.edition} · {cert.payload.expiresAt.slice(0, 10)}
                    </div>
                  </div>
                </div>

                {/* Instant Revocation Control */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isFr ? "Révocation instantanée" : "Instant Revocation"}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={revokeReason}
                      onChange={(e) => setRevokeReason(e.target.value)}
                      placeholder={isFr ? "Motif de révocation" : "Revocation reason"}
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={verification.status === "REVOKED"}
                      onClick={handleInstantRevoke}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>
                        {isFr ? "Révoquer cette licence" : "Revoke License Now"}
                      </span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? "Activez une nouvelle licence hors ligne à gauche ou importez un fichier .lic existant."
                  : "Activate a new offline license on the left or import an existing .lic file."}
              </div>
            )}
          </section>

          {/* Local Revocation Registry */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isFr ? "Registre local des révocations" : "Local Revocation Registry"}
              </h3>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {revocations.length}
              </span>
            </div>

            {revocations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? "Aucun numéro de série révoqué pour le moment."
                  : "No revoked license serials recorded."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">{isFr ? "Série" : "Serial"}</th>
                      <th className="py-2 pr-3 font-medium">{isFr ? "Titulaire" : "Holder"}</th>
                      <th className="py-2 pr-3 font-medium">{isFr ? "Date" : "Revoked At"}</th>
                      <th className="py-2 text-right font-medium">{isFr ? "Action" : "Action"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {revocations.map((entry) => (
                      <tr key={entry.serial}>
                        <td className="py-2.5 pr-3 font-mono text-rose-700 dark:text-rose-400 tabular-nums">
                          {entry.serial}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-800 dark:text-slate-200">
                          {entry.holder}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-500 tabular-nums">
                          {new Date(entry.revokedAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveRevocation(entry.serial)}
                            className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{isFr ? "Purger" : "Clear"}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
