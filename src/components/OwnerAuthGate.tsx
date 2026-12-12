import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, LogIn, LogOut, Mail, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';

const OWNER_ADMIN_EMAIL = 'bauchasir1@gmail.com';

export function OwnerAuthGate({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const {
    user,
    isAdmin,
    adminToken,
    adminAuthStatus,
    loginAdminWithPasscode,
    requestEmailOtp,
    verifyEmailOtp,
    signIn,
    signOut,
    storeConfig,
  } = useStore();

  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const maskedOwnerEmail = adminAuthStatus?.ownerEmailMasked || 'ba***@gmail.com';
  const hasPasscode = adminAuthStatus?.hasPasscode ?? true;
  const passcodeLocked = Boolean(adminAuthStatus?.passcodeLocked);

  const [showOtpPanel, setShowOtpPanel] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpNewPasscode, setOtpNewPasscode] = useState('');
  const [otpStatus, setOtpStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (passcodeLocked || !hasPasscode) {
      setShowOtpPanel(true);
    }
  }, [passcodeLocked, hasPasscode]);

  if (isAdmin || Boolean(adminToken)) {
    return <>{children}</>;
  }

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await loginAdminWithPasscode(passcode);
      setPasscode('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authorization failed.');
      setShowOtpPanel(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendEmailOtp = async () => {
    setOtpStatus(null);
    setOtpSending(true);
    try {
      const msg = await requestEmailOtp();
      setOtpSent(true);
      setOtpStatus({ type: 'ok', text: msg });
    } catch (err) {
      setOtpStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not send verification email.',
      });
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpStatus(null);
    setSubmitting(true);
    try {
      await verifyEmailOtp(otpCode, otpNewPasscode.trim() || undefined);
      setOtpCode('');
      setOtpNewPasscode('');
    } catch (err) {
      setOtpStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Invalid verification code.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-md mx-auto px-4 sm:px-6 py-14">
      <div
        data-testid="owner-auth-gate"
        className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-7 sm:p-8 space-y-6"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="space-y-2">
          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold font-display text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {subtitle}
          </p>
        </div>

        {/* Non-owner signed-in user warning */}
        {user && !isAdmin ? (
          <div
            role="alert"
            data-testid="owner-access-denied"
            className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 p-3.5 space-y-2.5 text-xs text-rose-800 dark:text-rose-200"
          >
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <div>
                <strong>Access denied for {user.email}.</strong> Developer Mode is locked strictly to store owner{' '}
                <span className="font-mono font-semibold">{OWNER_ADMIN_EMAIL}</span>.
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-200 font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out & Switch Account</span>
            </button>
          </div>
        ) : null}

        {/* Option 1: Owner Google Account */}
        <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            data-testid="owner-google-signin-btn"
            onClick={() => void signIn()}
            className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Sign In as Owner ({OWNER_ADMIN_EMAIL})</span>
          </button>
        </div>

        {/* Option 2: Owner Developer Code (locked on any wrong attempt) */}
        <form onSubmit={handlePasscodeSubmit} className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Or Unlock with Your Owner Developer Code</span>
          </div>

          {passcodeLocked ? (
            <div
              role="alert"
              data-testid="passcode-locked-banner"
              className="text-[11px] text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-lg px-3 py-2.5 space-y-1"
            >
              <div className="font-bold">Developer Code Entry Locked</div>
              <p>
                A wrong Developer Code was entered, so code retries are blocked. Verify with a 6-digit code sent to{' '}
                <span className="font-mono font-semibold">{maskedOwnerEmail}</span> below or sign in as{' '}
                <span className="font-mono">{OWNER_ADMIN_EMAIL}</span> to unlock.
              </p>
            </div>
          ) : !hasPasscode ? (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
              No personal Developer Code saved yet. Sign in with your owner Google Account above or send a 6-digit code to{' '}
              <span className="font-mono">{maskedOwnerEmail}</span> below to set your code.
            </p>
          ) : null}

          <div className="space-y-1.5">
            <label
              htmlFor="owner-passcode-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Developer Access Code
            </label>
            <input
              id="owner-passcode-input"
              data-testid="owner-passcode-input"
              type="password"
              autoComplete="current-password"
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={passcodeLocked ? 'Locked — verify via owner email below' : 'Enter owner code'}
              required
              disabled={!hasPasscode || passcodeLocked}
              className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#060911] text-slate-900 dark:text-white disabled:opacity-50"
            />
          </div>

          {errorMsg ? (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {errorMsg}
            </p>
          ) : null}

          <button
            type="submit"
            data-testid="owner-passcode-submit"
            disabled={submitting || !hasPasscode || passcodeLocked}
            className="w-full py-2.5 px-4 text-xs font-bold text-white rounded-lg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: storeConfig.accentColor }}
          >
            {passcodeLocked ? 'Code Locked — Verify Email Below' : submitting ? 'Verifying...' : 'Unlock Developer Mode'}
          </button>
        </form>

        {/* Option 3: Owner Email OTP Verification / Passcode Unlock & Reset */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <button
            type="button"
            data-testid="toggle-email-otp-btn"
            onClick={() => setShowOtpPanel((v) => !v)}
            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {showOtpPanel
                ? 'Hide Owner Email Verification'
                : `Verify or Set Code via Owner Email (${maskedOwnerEmail})`}
            </span>
          </button>

          {showOtpPanel ? (
            <form
              onSubmit={handleVerifyEmailOtp}
              data-testid="email-otp-panel"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                <span>Send 6-Digit Code Exclusively to {maskedOwnerEmail}</span>
              </div>

              <button
                type="button"
                data-testid="send-email-otp-btn"
                disabled={otpSending}
                onClick={() => void handleSendEmailOtp()}
                className="w-full py-2 px-3 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {otpSending
                  ? 'Sending 6-digit code...'
                  : otpSent
                    ? 'Resend 6-Digit Email Code'
                    : 'Send 6-Digit Code to Owner Email'}
              </button>

              <div className="space-y-1">
                <label
                  htmlFor="email-otp-code-input"
                  className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                >
                  6-Digit Email Verification Code
                </label>
                <input
                  id="email-otp-code-input"
                  data-testid="email-otp-code-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="123456"
                  required
                  className="w-full px-3 py-2 text-xs font-mono tracking-widest rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              {!adminAuthStatus?.envConfigured ? (
                <div className="space-y-1">
                  <label
                    htmlFor="email-otp-new-passcode"
                    className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    {!hasPasscode
                      ? 'Create Your Developer Code (8+ chars)'
                      : 'New Developer Code (Optional, 8+ chars)'}
                  </label>
                  <input
                    id="email-otp-new-passcode"
                    data-testid="email-otp-new-passcode"
                    type="password"
                    autoComplete="new-password"
                    value={otpNewPasscode}
                    onChange={(e) => setOtpNewPasscode(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              ) : null}

              {otpStatus ? (
                <p
                  role={otpStatus.type === 'err' ? 'alert' : 'status'}
                  className={`text-[11px] font-medium ${
                    otpStatus.type === 'ok'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {otpStatus.text}
                </p>
              ) : null}

              <button
                type="submit"
                data-testid="verify-email-otp-btn"
                disabled={submitting || otpCode.length !== 6}
                className="w-full py-2 px-3 text-xs font-bold text-white rounded-lg disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: storeConfig.accentColor }}
              >
                Verify Code & Unlock
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </section>
  );
}
