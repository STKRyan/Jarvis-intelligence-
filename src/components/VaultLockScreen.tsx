import React, { useState } from 'react';
import { Fingerprint, Lock, ShieldCheck, X } from 'lucide-react';
import { VaultSecurityConfig } from '../types/jarvis';
import {
  hashPin,
  isWebAuthnAvailable,
  registerWebAuthnPasskey,
  verifyWebAuthnPasskey,
} from '../lib/storage';

import HERO_IMG from '../assets/images/obsidian_vault_hero_1797068065149.jpg';
import EMBLEM_IMG from '../assets/images/jarvis_core_emblem_1797068064802.jpg';

interface VaultLockScreenProps {
  vault: VaultSecurityConfig;
  onUnlock: () => void;
}

export const VaultLockScreen: React.FC<VaultLockScreenProps> = ({ vault, onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleBiometricUnlock = async () => {
    if (!vault.credentialId) return;
    setError(null);
    setBusy(true);
    try {
      const ok = await verifyWebAuthnPasskey(vault.credentialId);
      if (ok) onUnlock();
      else setError('Biometric verification did not complete.');
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} You can unlock with your vault PIN below.`
          : 'Biometric prompt cancelled. Use your PIN instead.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!pin.trim()) return;
    setBusy(true);
    try {
      const hashed = await hashPin(pin.trim());
      if (hashed === vault.pinHash) {
        setPin('');
        onUnlock();
      } else {
        setError('Incorrect vault PIN. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090B0E] p-6">
      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0F1318] lg:grid-cols-2">
        <div className="relative hidden lg:block">
          <img
            src={HERO_IMG}
            alt="Obsidian vault metallic architecture"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E]/90 via-[#090B0E]/35 to-transparent" />
          <div className="absolute bottom-8 left-8 right-8">
            <p className="font-display text-2xl font-semibold tracking-tight text-slate-100">
              Jarvis Obsidian
            </p>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Your local portfolio records, price alerts, and strategy journal are locked on this device.
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-center p-8 sm:p-10">
          <div className="mb-6 flex items-center gap-3.5">
            <img
              src={EMBLEM_IMG}
              alt="Jarvis Obsidian emblem"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-full border border-[#D4A853]/30 object-cover"
            />
            <div>
              <h1 className="font-display text-xl font-semibold text-slate-100">Unlock Vault</h1>
              <p className="text-xs text-slate-400">Local biometric &amp; PIN protection</p>
            </div>
          </div>

          {vault.credentialId && (
            <button
              type="button"
              disabled={busy}
              onClick={handleBiometricUnlock}
              className="mb-5 flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#D4A853] px-4 py-3 text-sm font-semibold text-[#090B0E] transition-colors hover:bg-[#E6C67E] disabled:opacity-60"
            >
              <Fingerprint className="h-4 w-4" />
              <span>Unlock with Biometrics</span>
            </button>
          )}

          {vault.pinHash && (
            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="vault-pin-input"
                  className="mb-1.5 block text-xs font-medium text-slate-400"
                >
                  Vault PIN
                </label>
                <input
                  id="vault-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoFocus={!vault.credentialId}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter your PIN"
                  className="w-full rounded-lg border border-white/[0.12] bg-[#090B0E] px-4 py-2.5 font-mono text-base tracking-widest text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy || pin.length < 4}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.14] bg-[#141921] px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-white/[0.08] disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>Unlock with PIN</span>
              </button>
            </form>
          )}

          {error && <p className="mt-4 text-xs text-rose-400">{error}</p>}

          <p className="mt-6 text-xs text-slate-500">
            Security is enforced locally in this browser via WebAuthn passkeys and a SHA-256 PIN hash.
          </p>
        </div>
      </div>
    </div>
  );
};

interface VaultSettingsModalProps {
  vault: VaultSecurityConfig;
  onUpdate: (next: VaultSecurityConfig) => void;
  onLockNow: () => void;
  onClose: () => void;
}

export const VaultSettingsModal: React.FC<VaultSettingsModalProps> = ({
  vault,
  onUpdate,
  onLockNow,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const webAuthnSupported = isWebAuthnAvailable();

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    if (pin.length < 4 || pin.length > 8) {
      setError('Choose a PIN between 4 and 8 digits.');
      return;
    }
    if (pin !== pinConfirm) {
      setError('PIN entries do not match.');
      return;
    }
    const pinHash = await hashPin(pin);
    onUpdate({
      ...vault,
      enabled: true,
      pinHash,
    });
    setPin('');
    setPinConfirm('');
    setStatus('Vault PIN saved. You can lock the screen anytime.');
  };

  const handleRegisterBiometric = async () => {
    setError(null);
    setStatus(null);
    try {
      const { credentialId, label } = await registerWebAuthnPasskey();
      onUpdate({
        ...vault,
        enabled: true,
        credentialId,
        biometricLabel: label,
      });
      setStatus('Device biometric / passkey enrolled.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Biometric enrollment is blocked in this preview frame. Set a vault PIN instead.'
      );
    }
  };

  const handleDisable = () => {
    onUpdate({
      enabled: false,
      pinHash: null,
      credentialId: null,
      biometricLabel: null,
    });
    setStatus('Vault lock disabled.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-xl border border-white/[0.1] bg-[#0F1318] p-6">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Vault Security &amp; Biometrics
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Protect your portfolio tracker on this device using a passkey or PIN.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Biometric section */}
          <div className="rounded-lg border border-white/[0.07] bg-[#090B0E] p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-100">Device Biometric / Passkey</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {vault.credentialId
                    ? 'Enrolled and ready for unlock'
                    : webAuthnSupported
                    ? 'Uses Face ID, Touch ID, or Windows Hello when permitted by the browser'
                    : 'Not supported on this browser; use a PIN below'}
                </p>
              </div>
              <button
                type="button"
                disabled={!webAuthnSupported}
                onClick={handleRegisterBiometric}
                className="shrink-0 whitespace-nowrap rounded-lg bg-[#D4A853] px-3.5 py-2 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E] disabled:opacity-40"
              >
                {vault.credentialId ? 'Re-enroll' : 'Enable'}
              </button>
            </div>
          </div>

          {/* PIN fallback */}
          <form
            onSubmit={handleSavePin}
            className="rounded-lg border border-white/[0.07] bg-[#090B0E] p-4 space-y-3"
          >
            <p className="text-sm font-medium text-slate-100">
              {vault.pinHash ? 'Update Backup Vault PIN' : 'Set Vault PIN'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="4-8 digits"
                className="rounded-lg border border-white/[0.1] bg-[#0F1318] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
              />
              <input
                type="password"
                inputMode="numeric"
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value)}
                placeholder="Confirm PIN"
                className="rounded-lg border border-white/[0.1] bg-[#0F1318] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#D4A853] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg border border-white/[0.12] bg-[#141921] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.08]"
            >
              Save PIN
            </button>
          </form>

          {status && (
            <p className="flex items-center gap-2 text-xs text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
              <span>{status}</span>
            </p>
          )}
          {error && <p className="text-xs text-rose-400">{error}</p>}

          <div className="flex items-center justify-between border-t border-white/[0.06] pt-4">
            {vault.enabled ? (
              <button
                type="button"
                onClick={handleDisable}
                className="text-xs font-medium text-rose-400 hover:text-rose-300"
              >
                Disable Vault Lock
              </button>
            ) : (
              <span className="text-xs text-slate-500">Vault lock is currently off</span>
            )}
            <div className="flex items-center gap-3">
              {vault.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLockNow();
                  }}
                  className="whitespace-nowrap rounded-lg bg-[#D4A853] px-4 py-2 text-xs font-semibold text-[#090B0E] hover:bg-[#E6C67E]"
                >
                  Lock Now
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="whitespace-nowrap rounded-lg border border-white/[0.1] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
