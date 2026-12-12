/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  PhoneCall,
  Zap,
  CheckCircle2,
  Download,
  Building2,
  Users,
  Settings,
  CreditCard,
  BarChart3,
  Bot,
  ArrowRight,
  Sparkles,
  RefreshCw,
  Search,
  Check,
  X,
  Headphones,
  Lock,
  Unlock,
  UserCheck,
  AlertCircle,
  LogOut,
  User,
  Star,
  MessageCircle,
  ShieldCheck,
  Clock
} from 'lucide-react';
import { PayPalScriptProvider, PayPalButtons } from '@paypal/react-paypal-js';
import { supabase } from './supabase';

const TRIAL_DURATION_MS = 24 * 60 * 60 * 1000;

function normalizeEmail(rawEmail: string): string {
  const trimmed = rawEmail.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex <= 0) return trimmed;
  let local = trimmed.slice(0, atIndex);
  let domain = trimmed.slice(atIndex + 1);
  // Strip +alias subaddressing
  const plusIndex = local.indexOf('+');
  if (plusIndex !== -1) {
    local = local.slice(0, plusIndex);
  }
  // Gmail and Googlemail treat dots in local-part as identical and share domains
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replace(/\./g, '');
    domain = 'gmail.com';
  }
  return `${local}@${domain}`;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = Array.from(new Uint8Array(hashBuffer));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function generateDeviceFingerprint(): Promise<string> {
  let canvasSig = 'no-canvas';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial, sans-serif';
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, 240, 60);
      ctx.fillStyle = '#4F46E5';
      ctx.fillText('Ringlatch-FP-24H', 8, 8);
      ctx.strokeStyle = '#10B981';
      ctx.beginPath();
      ctx.arc(190, 30, 16, 0, Math.PI * 2);
      ctx.stroke();
      canvasSig = canvas.toDataURL();
    }
  } catch {
    canvasSig = 'canvas-blocked';
  }

  let webglInfo = 'no-webgl';
  try {
    const glCanvas = document.createElement('canvas');
    const gl = glCanvas.getContext('webgl') || glCanvas.getContext('experimental-webgl');
    if (gl && 'getParameter' in gl) {
      const webgl = gl as WebGLRenderingContext;
      const ext = webgl.getExtension('WEBGL_debug_renderer_info');
      const vendor = ext ? webgl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : webgl.getParameter(webgl.VENDOR);
      const renderer = ext ? webgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : webgl.getParameter(webgl.RENDERER);
      webglInfo = `${vendor}|${renderer}`;
    }
  } catch {
    webglInfo = 'webgl-blocked';
  }

  const signals = [
    navigator.userAgent || '',
    navigator.platform || '',
    navigator.language || '',
    (navigator.languages || []).join(','),
    `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`,
    String(window.devicePixelRatio || 1),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    String(navigator.hardwareConcurrency || ''),
    String((navigator as any).deviceMemory || ''),
    canvasSig,
    webglInfo
  ].join('||');

  return sha256Hex(signals);
}

function getTrialStartMs(profile: any, user?: any): number | null {
  const raw =
    profile?.trial_started_at ??
    profile?.trialStartedAt ??
    user?.user_metadata?.trial_started_at ??
    user?.created_at;
  if (!raw) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function isMissingColumnError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST204' || code === '42703' || msg.includes('column');
}

function normalizeProfileRow(row: any) {
  if (!row) return null;
  const email = row.email ?? '';
  return {
    ...row,
    uid: row.id ?? row.uid,
    email,
    displayName: row.display_name ?? row.displayName ?? (email ? email.split('@')[0] : 'User'),
    normalizedEmail: row.normalized_email ?? row.normalizedEmail ?? (email ? normalizeEmail(email) : ''),
    emailHash: row.email_hash ?? row.emailHash ?? '',
    authProvider: row.auth_provider ?? row.authProvider ?? '',
    deviceFingerprint: row.device_fingerprint ?? row.deviceFingerprint ?? '',
    planTier: row.plan_tier ?? row.planTier ?? 'Free',
    subscriptionStatus: row.subscription_status ?? row.subscriptionStatus ?? 'NotStarted',
    isAdmin: Boolean(row.is_admin ?? row.isAdmin),
    trialStartedAt: row.trial_started_at ?? row.trialStartedAt ?? null,
    trialExpiresAt: row.trial_expires_at ?? row.trialExpiresAt ?? null,
    lastPaymentId: row.last_payment_id ?? row.lastPaymentId ?? null
  };
}

const TRIAL_SESSION_STORAGE_KEY = 'ringlatch_trial_session';

function getSavedTrialSession(): {
  id: string;
  email: string;
  created_at: string;
  trialStartedAt: string;
  planTier?: string;
  subscriptionStatus?: string;
  lastPaymentId?: string;
} | null {
  try {
    const raw = window.localStorage.getItem(TRIAL_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.email === 'string' && typeof parsed.trialStartedAt === 'string') {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function saveTrialSession(payload: {
  id: string;
  email: string;
  created_at: string;
  trialStartedAt: string;
  planTier?: string;
  subscriptionStatus?: string;
  lastPaymentId?: string;
}) {
  try {
    window.localStorage.setItem(TRIAL_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedTrialSession() {
  try {
    window.localStorage.removeItem(TRIAL_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function formatRemainingTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s remaining`;
}

// Live PayPal Client ID (public browser key)
const PAYPAL_CLIENT_ID =
  import.meta.env.VITE_PAYPAL_CLIENT_ID ||
  'BAAdigt4bbp-Pp8kCMnm0QRhv8r2mDsYYKutt5IceM2Pw8eqRIy4KaWDlaOsvGLIbOdlYNzvYB5zhuNTng';

const PAYPAL_SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];

// Currency definitions and conversion rates (USD base)
const CURRENCIES = [
  { code: 'USD', symbol: '$', rate: 1.0, name: 'USD ($)' },
  { code: 'KES', symbol: 'KSh', rate: 130.0, name: 'KES (KSh)' },
  { code: 'EUR', symbol: '€', rate: 0.92, name: 'EUR (€)' },
  { code: 'GBP', symbol: '£', rate: 0.79, name: 'GBP (£)' },
  { code: 'NGN', symbol: '₦', rate: 1500.0, name: 'NGN (₦)' },
  { code: 'ZAR', symbol: 'R', rate: 18.5, name: 'ZAR (R)' },
  { code: 'CAD', symbol: '$', rate: 1.38, name: 'CAD ($)' },
  { code: 'AUD', symbol: '$', rate: 1.52, name: 'AUD ($)' },
];

interface PlanOption {
  name: string;
  priceUSD: number;
}

export default function App() {
  const [currentView, setCurrentView] = useState<'landing' | 'dashboard'>('landing');
  const [activeTab, setActiveTab] = useState<'command' | 'studio' | 'leads' | 'agency' | 'payments' | 'settings'>('command');
  const [selectedCurrency, setSelectedCurrency] = useState(CURRENCIES[0]);

  // Supabase Auth State
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');

  // Checkout & 24-Hour Trial State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PlanOption | null>(null);
  const [pendingPlanAfterAuth, setPendingPlanAfterAuth] = useState<PlanOption | null>(null);
  const [pendingTrialAfterAuth, setPendingTrialAfterAuth] = useState(false);
  const [trialLoading, setTrialLoading] = useState(false);
  const [trialNotice, setTrialNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [checkoutReceipt, setCheckoutReceipt] = useState<{
    transactionId: string;
    planName: string;
    amountLabel: string;
  } | null>(null);
  const [paypalProcessing, setPaypalProcessing] = useState(false);
  const [paypalError, setPaypalError] = useState('');
  const [paypalServerVerified, setPaypalServerVerified] = useState(false);
  const usedServerOrderRef = useRef(false);

  // Admin preview toggle so admin can also preview locked state if desired
  const [previewFreeMode, setPreviewFreeMode] = useState(false);

  // PWA Install Prompt State
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // 5 Exclusive Features Toggles & State
  const [whatsappDualEnabled, setWhatsappDualEnabled] = useState(true);
  const [depositLinkEnabled, setDepositLinkEnabled] = useState(true);
  const [competitorRescueEnabled, setCompetitorRescueEnabled] = useState(true);
  const [reviewBoosterEnabled, setReviewBoosterEnabled] = useState(true);
  const [humanTakeoverActive, setHumanTakeoverActive] = useState(false);
  const [takeoverLogs, setTakeoverLogs] = useState<string[]>([]);
  const [studioSavedBanner, setStudioSavedBanner] = useState(false);

  // Simulator State
  const [simBusiness, setSimBusiness] = useState('Apex Dental Clinic');
  const [simIndustry, setSimIndustry] = useState('Dental');
  const [simJobValue, setSimJobValue] = useState(1200);
  const [simulating, setSimulating] = useState(false);
  const [simStep, setSimStep] = useState(0);
  const [aiChatLogs, setAiChatLogs] = useState<{ sender: 'ai' | 'client' | 'system'; text: string }[]>([]);

  // ROI Calculator State
  const [missedCallsPerWeek, setMissedCallsPerWeek] = useState(15);
  const [avgCustomerValue, setAvgCustomerValue] = useState(1200);

  // Dashboard Sub-Account Switcher State
  const [agencyViewMode, setAgencyViewMode] = useState<'admin' | 'client'>('admin');
  const [selectedClientSubAccount, setSelectedClientSubAccount] = useState('Apex Dental Clinic');
  const [clientAccounts] = useState([
    { id: '1', name: 'Apex Dental Clinic', industry: 'Dental', status: 'Active', revenue: 14200, calls: 84 },
    { id: '2', name: 'Metro HVAC & Plumbing', industry: 'Home Services', status: 'Active', revenue: 28900, calls: 142 },
    { id: '3', name: 'Elite Legal Group', industry: 'Legal', status: 'Trial', revenue: 8400, calls: 29 },
    { id: '4', name: 'Serenity Med-Spa', industry: 'Med-Spa', status: 'Active', revenue: 19600, calls: 96 }
  ]);

  // Supabase Billing / Payments State
  const [adminPayments, setAdminPayments] = useState<any[]>([]);

  // Voice & SMS Receptionist Studio State
  const [testPrompt, setTestPrompt] = useState('Hi, I need an emergency root canal today.');
  const [testAiLoading, setTestAiLoading] = useState(false);
  const [testAiResult, setTestAiResult] = useState<any>(null);

  // Leads CRM Pipeline State
  const [leadSearch, setLeadSearch] = useState('');
  const [leadsList] = useState([
    { id: 'l1', name: 'Sarah Jenkins', phone: '+254 712 345 678', channel: 'WhatsApp + SMS', intent: 'Emergency Root Canal + $50 Deposit', score: 'Hot', value: 1500, status: 'Deposit Paid', time: '12 mins ago' },
    { id: 'l2', name: 'Marcus Vance', phone: '+1 (555) 492-1183', channel: 'SMS', intent: 'Full House HVAC Install', score: 'Hot', value: 4500, status: 'SMS Replied', time: '41 mins ago' },
    { id: 'l3', name: 'Elena Rostova', phone: '+44 20 7946 0912', channel: 'WhatsApp', intent: 'Divorce Consultation', score: 'Warm', value: 800, status: 'Pending Callback', time: '2 hours ago' },
    { id: 'l4', name: 'David Miller', phone: '+27 11 123 4567', channel: 'WhatsApp + SMS', intent: 'Botox & Filler Inquiry', score: 'Warm', value: 650, status: 'Review Booster Sent', time: '5 hours ago' }
  ]);

  // Derive 24-Hour Trial & Paid Entitlement Level (0 = Locked/Expired, 1 = 24h Trial or Growth, 2 = Scale, 3 = White-Label Agency)
  const isAdmin = currentUser?.email === 'dentoneolls@gmail.com' || userProfile?.isAdmin === true;
  const trialStartMs = getTrialStartMs(userProfile, currentUser);
  const trialElapsedMs = trialStartMs !== null ? Math.max(0, nowMs - trialStartMs) : null;
  const isTrialActive =
    (userProfile?.subscriptionStatus === 'TrialActive' ||
      (trialStartMs !== null && userProfile?.subscriptionStatus !== 'Active')) &&
    trialStartMs !== null &&
    trialElapsedMs !== null &&
    trialElapsedMs < TRIAL_DURATION_MS;
  const isTrialExpired =
    trialStartMs !== null &&
    trialElapsedMs !== null &&
    trialElapsedMs >= TRIAL_DURATION_MS &&
    userProfile?.subscriptionStatus !== 'Active';
  const trialRemainingMs =
    isTrialActive && trialElapsedMs !== null ? Math.max(0, TRIAL_DURATION_MS - trialElapsedMs) : 0;

  const getPlanLevel = (): number => {
    if (previewFreeMode) return 0;
    if (isAdmin) return 3;
    if (userProfile?.subscriptionStatus === 'Active') {
      const tier = (userProfile.planTier || '').toLowerCase();
      if (tier.includes('white label') || tier.includes('white-label') || tier.includes('agency')) return 3;
      if (tier.includes('scale')) return 2;
      if (tier.includes('growth')) return 1;
    }
    if (isTrialActive) return 1;
    return 0;
  };
  const planLevel = getPlanLevel();

  // Compute PayPal currency & amount matching selectedCurrency when PayPal supports it
  const paypalCurrency = PAYPAL_SUPPORTED_CURRENCIES.includes(selectedCurrency.code)
    ? selectedCurrency.code
    : 'USD';
  const getPayPalAmount = (plan: PlanOption) => {
    if (paypalCurrency === 'USD') {
      return plan.priceUSD.toFixed(2);
    }
    const rate = CURRENCIES.find((c) => c.code === paypalCurrency)?.rate || 1.0;
    return Math.round(plan.priceUSD * rate).toFixed(2);
  };

  const fetchServerNowMs = async (): Promise<number> => {
    try {
      const res = await fetch('/api/server-time');
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.nowMs === 'number') {
          setServerClockOffsetMs(data.nowMs - Date.now());
          setNowMs(data.nowMs);
          return data.nowMs;
        }
      }
    } catch {
      // Fallback to offset-adjusted local clock
    }
    return Date.now() + serverClockOffsetMs;
  };

  const upsertProfileResilient = async (
    userId: string,
    fullFields: Record<string, any>,
    coreFields: Record<string, any>
  ) => {
    const first = await supabase
      .from('profiles')
      .upsert({ id: userId, ...fullFields }, { onConflict: 'id' })
      .select('*')
      .maybeSingle();

    if (!first.error) return first;

    if (isMissingColumnError(first.error)) {
      return supabase
        .from('profiles')
        .upsert({ id: userId, ...coreFields }, { onConflict: 'id' })
        .select('*')
        .maybeSingle();
    }

    return first;
  };

  const updateProfileResilient = async (
    userId: string,
    fullFields: Record<string, any>,
    coreFields: Record<string, any>
  ) => {
    const first = await supabase
      .from('profiles')
      .update(fullFields)
      .eq('id', userId)
      .select('*')
      .maybeSingle();

    if (!first.error) return first;

    if (isMissingColumnError(first.error)) {
      return supabase
        .from('profiles')
        .update(coreFields)
        .eq('id', userId)
        .select('*')
        .maybeSingle();
    }

    return first;
  };

  const syncSupabaseUserProfile = async (user: any) => {
    const savedSession = getSavedTrialSession();
    const rawEmail = user.email || user.user_metadata?.email || savedSession?.email || '';
    const isAdminUser = rawEmail === 'dentoneolls@gmail.com';
    const normEmail = normalizeEmail(rawEmail);
    const eHash = normEmail ? await sha256Hex(normEmail) : '';
    const trialStartedIso =
      user.user_metadata?.trial_started_at ||
      savedSession?.trialStartedAt ||
      user.created_at ||
      new Date().toISOString();
    const trialStartedMs = Date.parse(trialStartedIso);
    const trialExpiresIso = Number.isNaN(trialStartedMs)
      ? new Date(Date.now() + TRIAL_DURATION_MS).toISOString()
      : new Date(trialStartedMs + TRIAL_DURATION_MS).toISOString();
    const displayName =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      rawEmail.split('@')[0] ||
      'User';

    const defaultPlanTier = isAdminUser
      ? 'Ringlatch White Label Agency - $1499/mo'
      : savedSession?.planTier || '24-Hour Free Trial';
    const defaultStatus = isAdminUser
      ? 'Active'
      : savedSession?.subscriptionStatus || 'TrialActive';

    const localSessionProfile = normalizeProfileRow({
      id: user.id,
      email: rawEmail,
      normalized_email: normEmail,
      email_hash: eHash,
      auth_provider: 'email',
      display_name: displayName,
      plan_tier: defaultPlanTier,
      subscription_status: defaultStatus,
      is_admin: isAdminUser,
      trial_started_at: trialStartedIso,
      trial_expires_at: trialExpiresIso,
      last_payment_id: savedSession?.lastPaymentId || null,
      created_at: user.created_at || trialStartedIso
    });

    try {
      const { data: existingRow, error: selectError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (selectError) {
        setUserProfile(localSessionProfile);
        return localSessionProfile;
      }

      if (existingRow) {
        const normalized = normalizeProfileRow({
          ...existingRow,
          trial_started_at: existingRow.trial_started_at ?? trialStartedIso,
          trial_expires_at: existingRow.trial_expires_at ?? trialExpiresIso
        });
        setUserProfile(normalized);
        return normalized;
      }

      const fingerprint = await generateDeviceFingerprint();
      const fullFields = {
        email: rawEmail,
        normalized_email: normEmail,
        email_hash: eHash,
        auth_provider: 'email',
        device_fingerprint: fingerprint,
        display_name: displayName,
        plan_tier: defaultPlanTier,
        subscription_status: defaultStatus,
        is_admin: isAdminUser,
        trial_started_at: trialStartedIso,
        trial_expires_at: trialExpiresIso,
        created_at: user.created_at || trialStartedIso
      };

      const coreFields = {
        email: rawEmail,
        plan_tier: defaultPlanTier,
        subscription_status: defaultStatus,
        trial_started_at: trialStartedIso,
        trial_expires_at: trialExpiresIso
      };

      const { data: insertedRow, error: upsertError } = await upsertProfileResilient(
        user.id,
        fullFields,
        coreFields
      );

      if (upsertError || !insertedRow) {
        setUserProfile(localSessionProfile);
        return localSessionProfile;
      }

      const normalized = normalizeProfileRow({
        ...insertedRow,
        trial_started_at: insertedRow.trial_started_at ?? trialStartedIso,
        trial_expires_at: insertedRow.trial_expires_at ?? trialExpiresIso
      });
      setUserProfile(normalized);
      return normalized;
    } catch {
      setUserProfile(localSessionProfile);
      return localSessionProfile;
    }
  };

  const loadSupabasePayments = async (user: any) => {
    if (!user) {
      setAdminPayments([]);
      return;
    }
    const isAdminUser = user.email === 'dentoneolls@gmail.com';
    try {
      const baseQuery = supabase.from('payments').select('*').limit(50);
      const { data, error } = isAdminUser
        ? await baseQuery
        : await baseQuery.eq('user_id', user.id);

      if (error || !Array.isArray(data)) {
        setAdminPayments([]);
        return;
      }
      const mapped = data.map((row: any) => ({
        id: row.id,
        userId: row.user_id ?? row.userId,
        userEmail: row.user_email ?? row.userEmail ?? user.email,
        plan: row.plan ?? row.plan_tier,
        code: row.code ?? row.paypal_order_id ?? row.paypalOrderId,
        paypalOrderId: row.paypal_order_id ?? row.paypalOrderId ?? row.code,
        amountPaid: row.amount_paid ?? row.amountPaid,
        currency: row.currency || 'USD',
        status: row.status || 'completed',
        createdAt: row.created_at ?? row.createdAt ?? row.date ?? ''
      }));
      mapped.sort((a: any, b: any) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setAdminPayments(mapped);
    } catch {
      setAdminPayments([]);
    }
  };

  // Check PayPal server status & sync authoritative UTC server clock on mount
  useEffect(() => {
    fetch('/api/paypal/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.serverVerified === 'boolean') {
          setPaypalServerVerified(data.serverVerified);
        }
      })
      .catch(() => {});

    fetchServerNowMs();
  }, []);

  // Supabase Auth listener & safe profiles sync (with local trial session hydration fallback)
  useEffect(() => {
    let active = true;

    const handleSignedInSession = async (sessionUser: any) => {
      if (!active || !sessionUser) return;
      const saved = getSavedTrialSession();
      const hydratedUser =
        !sessionUser.email && saved?.email
          ? {
              ...sessionUser,
              email: saved.email,
              created_at: saved.trialStartedAt || sessionUser.created_at,
              user_metadata: {
                ...(sessionUser.user_metadata || {}),
                email: saved.email,
                trial_started_at: saved.trialStartedAt || sessionUser.user_metadata?.trial_started_at
              }
            }
          : sessionUser;
      setCurrentUser(hydratedUser);
      setIsAuthModalOpen(false);
      await syncSupabaseUserProfile(hydratedUser);
      await loadSupabasePayments(hydratedUser);
    };

    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session?.user) {
        await handleSignedInSession(data.session.user);
      } else {
        const saved = getSavedTrialSession();
        if (saved && active) {
          await handleSignedInSession({
            id: saved.id,
            email: saved.email,
            created_at: saved.trialStartedAt || saved.created_at,
            user_metadata: {
              email: saved.email,
              trial_started_at: saved.trialStartedAt || saved.created_at
            }
          });
        }
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        handleSignedInSession(session.user);
      } else if (event === 'SIGNED_OUT') {
        clearSavedTrialSession();
        setCurrentUser(null);
        setUserProfile(null);
        setAdminPayments([]);
      }
    });

    // PWA install listener
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsInstalled(isStandalone);

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  // Live 1s countdown ticker for active 24-hour trial
  useEffect(() => {
    if (!isTrialActive) return;
    const interval = setInterval(() => {
      setNowMs(Date.now() + serverClockOffsetMs);
    }, 1000);
    return () => clearInterval(interval);
  }, [isTrialActive, serverClockOffsetMs]);

  // Open pending checkout automatically after sign-in
  useEffect(() => {
    if (currentUser && pendingPlanAfterAuth) {
      setSelectedPlan(pendingPlanAfterAuth);
      setPendingPlanAfterAuth(null);
      setIsCheckoutOpen(true);
      setCheckoutSuccess(false);
      setCheckoutReceipt(null);
      setPaypalError('');
    }
  }, [currentUser, pendingPlanAfterAuth]);

  // Activate or enter 24-Hour Free Trial tracked via user.created_at & safe profiles sync
  const activate24HourTrialForUser = async (userObj: any) => {
    setTrialLoading(true);
    setTrialNotice(null);
    try {
      const profile = await syncSupabaseUserProfile(userObj);
      const authoritativeNowMs = await fetchServerNowMs();

      if (profile?.subscriptionStatus === 'Active') {
        setTrialNotice({
          type: 'success',
          message: `Your account already has an active paid plan (${profile.planTier}).`
        });
        setCurrentView('dashboard');
        setActiveTab('studio');
        return;
      }

      const startedMs = getTrialStartMs(profile, userObj) ?? authoritativeNowMs;
      const elapsedMs = Math.max(0, authoritativeNowMs - startedMs);
      const stillValid = elapsedMs < TRIAL_DURATION_MS;

      setNowMs(authoritativeNowMs);
      setPreviewFreeMode(false);

      if (stillValid) {
        setTrialNotice({
          type: 'success',
          message: `24-Hour Free Trial active (${formatRemainingTime(TRIAL_DURATION_MS - elapsedMs)}). Growth automation features are unlocked!`
        });
      } else {
        setTrialNotice({
          type: 'error',
          message: 'Your 24-hour free trial has expired. Upgrade with PayPal to unlock all features.'
        });
      }
      setCurrentView('dashboard');
      setActiveTab('studio');
    } catch {
      setCurrentView('dashboard');
      setActiveTab('studio');
    } finally {
      setTrialLoading(false);
    }
  };

  const handleStart24HourTrial = async () => {
    setTrialNotice(null);
    if (!currentUser) {
      setPendingTrialAfterAuth(true);
      setAuthMode('signup');
      setAuthError('');
      setAuthMessage('');
      setIsAuthModalOpen(true);
      return;
    }

    await activate24HourTrialForUser(currentUser);
  };

  const openSignInModal = (mode: 'signin' | 'signup' = 'signin') => {
    setPendingTrialAfterAuth(false);
    setAuthMode(mode);
    setAuthError('');
    setAuthMessage('');
    setIsAuthModalOpen(true);
  };

  const isRateLimitOrConfirmationIssue = (err: any): boolean => {
    if (!err) return false;
    const msg = String(err.message || '').toLowerCase();
    const code = String(err.code || '').toLowerCase();
    return (
      err.status === 429 ||
      code.includes('over_email_send_rate_limit') ||
      code.includes('rate_limit') ||
      msg.includes('rate limit') ||
      msg.includes('too many requests') ||
      msg.includes('confirmation email') ||
      msg.includes('sending email') ||
      msg.includes('email not confirmed') ||
      msg.includes('smtp')
    );
  };

  const startFallbackTrialSession = async (emailInput: string, existingUser?: any) => {
    const trimmed = emailInput.trim();
    const authoritativeNowMs = await fetchServerNowMs();
    const trialStartedIso = existingUser?.created_at || new Date(authoritativeNowMs).toISOString();
    let trialUser: any = existingUser || null;

    if (!trialUser) {
      try {
        const { data: anonData, error: anonErr } = await supabase.auth.signInAnonymously({
          options: {
            data: {
              email: trimmed,
              trial_started_at: trialStartedIso,
              display_name: trimmed.split('@')[0] || 'User'
            }
          }
        });
        const rawAnon = anonData?.session?.user ?? anonData?.user ?? null;
        if (!anonErr && rawAnon) {
          trialUser = {
            ...rawAnon,
            email: trimmed,
            created_at: trialStartedIso,
            user_metadata: {
              ...(rawAnon.user_metadata || {}),
              email: trimmed,
              trial_started_at: trialStartedIso
            }
          };
        }
      } catch {
        // Anonymous auth unavailable — fall through to local browser trial session
      }
    }

    if (!trialUser) {
      const localId = `trial-${(await sha256Hex(normalizeEmail(trimmed))).slice(0, 16)}`;
      trialUser = {
        id: localId,
        email: trimmed,
        created_at: trialStartedIso,
        user_metadata: {
          email: trimmed,
          trial_started_at: trialStartedIso
        }
      };
    } else if (!trialUser.email) {
      trialUser = {
        ...trialUser,
        email: trimmed,
        user_metadata: {
          ...(trialUser.user_metadata || {}),
          email: trimmed,
          trial_started_at: trialStartedIso
        }
      };
    }

    saveTrialSession({
      id: trialUser.id,
      email: trimmed,
      created_at: trialStartedIso,
      trialStartedAt: trialStartedIso,
      planTier: '24-Hour Free Trial',
      subscriptionStatus: 'TrialActive'
    });

    setCurrentUser(trialUser);
    await syncSupabaseUserProfile(trialUser);
    await loadSupabasePayments(trialUser);
    setNowMs(authoritativeNowMs);
    setPreviewFreeMode(false);
    setPendingTrialAfterAuth(false);
    setAuthError('');
    setAuthMessage('');
    setIsAuthModalOpen(false);
    if (!pendingPlanAfterAuth) {
      setTrialNotice({
        type: 'success',
        message: '24-Hour Free Trial started! Full Growth features are unlocked for 24 hours.'
      });
      setCurrentView('dashboard');
      setActiveTab('studio');
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthMessage('');
    setAuthLoading(true);
    const trimmedEmail = authEmail.trim();
    try {
      if (authMode === 'signin') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password: authPassword
        });
        if (error) {
          if (isRateLimitOrConfirmationIssue(error)) {
            await startFallbackTrialSession(trimmedEmail);
            return;
          }
          throw error;
        }
        if (data.user) {
          setCurrentUser(data.user);
          await syncSupabaseUserProfile(data.user);
          await loadSupabasePayments(data.user);
        }
        setIsAuthModalOpen(false);
        if (pendingTrialAfterAuth && data.user) {
          setPendingTrialAfterAuth(false);
          await activate24HourTrialForUser(data.user);
        } else if (!pendingPlanAfterAuth) {
          setCurrentView('dashboard');
        }
      } else {
        const normalized = normalizeEmail(trimmedEmail);
        const emailHash = await sha256Hex(normalized);
        const fingerprint = await generateDeviceFingerprint();

        // Optional anti-abuse check when profiles table exists (never blocks signup if table missing)
        try {
          const { data: emailMatches, error: emailErr } = await supabase
            .from('profiles')
            .select('id, trial_started_at')
            .eq('email_hash', emailHash)
            .not('trial_started_at', 'is', null)
            .limit(1);

          if (!emailErr && Array.isArray(emailMatches) && emailMatches.length > 0) {
            setAuthError(
              'A 24-hour free trial has already been claimed with this email address. Please log in or upgrade with PayPal.'
            );
            setAuthLoading(false);
            return;
          }

          const { data: deviceMatches, error: deviceErr } = await supabase
            .from('profiles')
            .select('id, trial_started_at')
            .eq('device_fingerprint', fingerprint)
            .not('trial_started_at', 'is', null)
            .limit(1);

          if (!deviceErr && Array.isArray(deviceMatches) && deviceMatches.length > 0) {
            setAuthError(
              'This browser/device has already claimed a 24-hour free trial. Please log in or upgrade with PayPal.'
            );
            setAuthLoading(false);
            return;
          }
        } catch {
          // Ignore missing profiles table or query errors safely
        }

        const trialStartedIso = new Date().toISOString();
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password: authPassword,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              trial_started_at: trialStartedIso
            }
          }
        });

        if (error) {
          if (isRateLimitOrConfirmationIssue(error)) {
            await startFallbackTrialSession(trimmedEmail);
            return;
          }

          const errMsg = String(error.message || '').toLowerCase();
          if (errMsg.includes('already registered') || errMsg.includes('already exists')) {
            const { data: loginData, error: loginErr } = await supabase.auth.signInWithPassword({
              email: trimmedEmail,
              password: authPassword
            });
            if (!loginErr && loginData.user) {
              setCurrentUser(loginData.user);
              await syncSupabaseUserProfile(loginData.user);
              await loadSupabasePayments(loginData.user);
              setIsAuthModalOpen(false);
              if (!pendingPlanAfterAuth) {
                setCurrentView('dashboard');
              }
              return;
            }
            setAuthMode('signin');
            setAuthError('An account with this email already exists. Please log in with your password.');
            return;
          }

          throw error;
        }

        // If email confirmation is pending (no session returned), seamlessly start anonymous/local trial session
        if (!data.session) {
          await startFallbackTrialSession(trimmedEmail, data.user || undefined);
          return;
        }

        const signedUpUser = data.session.user;
        saveTrialSession({
          id: signedUpUser.id,
          email: trimmedEmail,
          created_at: signedUpUser.created_at || trialStartedIso,
          trialStartedAt: signedUpUser.created_at || trialStartedIso,
          planTier: '24-Hour Free Trial',
          subscriptionStatus: 'TrialActive'
        });
        setCurrentUser(signedUpUser);
        await syncSupabaseUserProfile(signedUpUser);
        await loadSupabasePayments(signedUpUser);
        setNowMs(Date.now() + serverClockOffsetMs);
        setPreviewFreeMode(false);
        setPendingTrialAfterAuth(false);
        setIsAuthModalOpen(false);
        if (!pendingPlanAfterAuth) {
          setTrialNotice({
            type: 'success',
            message: '24-Hour Free Trial started! Full Growth features are unlocked for 24 hours.'
          });
          setCurrentView('dashboard');
          setActiveTab('studio');
        }
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Authentication failed. Please check your email and password.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    clearSavedTrialSession();
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signOut errors for local sessions
    }
    setCurrentUser(null);
    setUserProfile(null);
    setAdminPayments([]);
    setPreviewFreeMode(false);
    setTrialNotice(null);
    setPendingTrialAfterAuth(false);
  };

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    } else {
      setShowIOSGuide(true);
    }
  };

  // Convert currency helper
  const formatMoney = (usdAmount: number) => {
    const converted = usdAmount * selectedCurrency.rate;
    if (selectedCurrency.code === 'KES' || selectedCurrency.code === 'NGN') {
      return `${selectedCurrency.symbol} ${Math.round(converted).toLocaleString()}`;
    }
    return `${selectedCurrency.symbol}${Math.round(converted).toLocaleString()}`;
  };

  // Trigger Checkout
  const openCheckout = (planName: string, priceUSD: number) => {
    const plan = { name: planName, priceUSD };
    if (!currentUser) {
      setPendingPlanAfterAuth(plan);
      setAuthMode('signin');
      setAuthError('');
      setAuthMessage('');
      setIsAuthModalOpen(true);
      return;
    }
    setSelectedPlan(plan);
    setIsCheckoutOpen(true);
    setCheckoutSuccess(false);
    setCheckoutReceipt(null);
    setPaypalError('');
  };

  // Real PayPal Payment Capture Success -> Record in Supabase & Unlock Paid Features
  const handlePayPalSuccess = async (details: any) => {
    if (!currentUser || !selectedPlan) return;
    if (details?.status && details.status !== 'COMPLETED') {
      setPaypalError(`PayPal returned status "${details.status}". Payment was not completed.`);
      return;
    }

    const expectedAmountStr = getPayPalAmount(selectedPlan);
    const capturedAmount =
      details?.purchase_units?.[0]?.payments?.captures?.[0]?.amount ||
      details?.purchase_units?.[0]?.amount;
    if (
      capturedAmount?.value &&
      Number(capturedAmount.value) !== Number(expectedAmountStr)
    ) {
      setPaypalError('Captured payment amount did not match the selected plan.');
      return;
    }
    if (
      capturedAmount?.currency_code &&
      capturedAmount.currency_code !== paypalCurrency
    ) {
      setPaypalError('Captured payment currency did not match the selected currency.');
      return;
    }

    const orderId = details?.id || `PP-${Date.now()}`;
    const payerEmail = details?.payer?.email_address || currentUser.email || '';
    const amountPaid = Number(expectedAmountStr);
    const kesRate = CURRENCIES.find((c) => c.code === 'KES')?.rate || 130;
    const amountKES = Math.round(selectedPlan.priceUSD * kesRate);
    const nowIso = new Date().toISOString();

    const paymentPayload = {
      user_id: currentUser.id,
      user_email: currentUser.email || payerEmail,
      plan: selectedPlan.name,
      code: orderId,
      payment_method: 'paypal',
      paypal_order_id: orderId,
      payer_email: payerEmail,
      amount_paid: amountPaid,
      currency: paypalCurrency,
      amount_kes: amountKES,
      status: 'completed',
      date: nowIso.split('T')[0],
      created_at: nowIso
    };

    try {
      let insertedPayment: any = null;
      let updatedProfile: any = null;
      try {
        const paymentRes = await supabase
          .from('payments')
          .insert(paymentPayload)
          .select('*')
          .maybeSingle();
        insertedPayment = paymentRes.data;

        const profileRes = await updateProfileResilient(
          currentUser.id,
          {
            plan_tier: selectedPlan.name,
            subscription_status: 'Active',
            last_payment_id: insertedPayment?.id || orderId
          },
          {
            plan_tier: selectedPlan.name,
            subscription_status: 'Active'
          }
        );
        updatedProfile = profileRes.data;
      } catch {
        // Ignore DB errors when user is in a fallback trial session
      }

      const existingSaved = getSavedTrialSession();
      if (existingSaved) {
        saveTrialSession({
          ...existingSaved,
          planTier: selectedPlan.name,
          subscriptionStatus: 'Active',
          lastPaymentId: insertedPayment?.id || orderId
        });
      }

      if (updatedProfile) {
        setUserProfile(normalizeProfileRow(updatedProfile));
      } else {
        setUserProfile((prev: any) => ({
          ...prev,
          planTier: selectedPlan.name,
          subscriptionStatus: 'Active',
          lastPaymentId: orderId
        }));
      }

      setAdminPayments((prev) => [
        {
          id: insertedPayment?.id || orderId,
          userId: currentUser.id,
          userEmail: currentUser.email || payerEmail,
          plan: selectedPlan.name,
          paypalOrderId: orderId,
          amountPaid,
          currency: paypalCurrency,
          status: 'completed',
          createdAt: nowIso
        },
        ...prev
      ]);

      setPreviewFreeMode(false);
      setCheckoutReceipt({
        transactionId: orderId,
        planName: selectedPlan.name,
        amountLabel: `${amountPaid} ${paypalCurrency}`
      });
      setCheckoutSuccess(true);
    } catch {
      setPaypalError('Payment captured by PayPal, please refresh to sync your plan status.');
    }
  };

  // Run Missed Call Simulator with 5 Exclusive Features
  const runSimulator = async () => {
    setSimulating(true);
    setSimStep(1);
    setAiChatLogs([]);
    setHumanTakeoverActive(false);

    setTimeout(() => {
      setSimStep(2);
    }, 1200);

    setTimeout(() => {
      setSimStep(3);
    }, 2400);

    setTimeout(async () => {
      setSimStep(4);
      try {
        const res = await fetch('/api/ai/test-agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            businessName: simBusiness,
            industry: simIndustry,
            customerMessage: `Hi, I missed your call. I need an urgent service booking for ${simIndustry}.`,
            greetingScript: `Thanks for calling ${simBusiness}.`
          })
        });
        const data = await res.json();
        setAiChatLogs([
          { sender: 'system', text: 'WhatsApp & SMS Dual-Channel Detected: +254 712 345 678 (WhatsApp active in Africa / UK / Europe)' },
          { sender: 'client', text: 'Hi, I missed your call.' },
          { sender: 'ai', text: data.aiReply || `Hello! This is ${simBusiness} AI assistant. Secure your spot instantly with our $50 consultation deposit link below:` },
          { sender: 'ai', text: `Deposit Link: pay.ringlatch.com/dep/${Math.random().toString(36).substring(7)}` }
        ]);
      } catch {
        setAiChatLogs([
          { sender: 'system', text: 'WhatsApp & SMS Dual-Channel Dispatched (<3 seconds)' },
          { sender: 'client', text: 'Hi, I missed your call.' },
          { sender: 'ai', text: `Hello from ${simBusiness}! Here is your 1-click booking deposit link to lock in your appointment:` },
          { sender: 'ai', text: 'Deposit Link: pay.ringlatch.com/dep/apex-99' }
        ]);
      }
      setSimulating(false);
    }, 3600);
  };

  // Live Call Whisper & 1-Tap Human Takeover action
  const handleHumanTakeover = () => {
    setHumanTakeoverActive(true);
    setTakeoverLogs((prev) => [
      ...prev,
      `[${new Date().toLocaleTimeString()}] Human Owner stepped into chat via 1-Tap Takeover. AI agent paused.`
    ]);
  };

  // Test AI Receptionist in Studio
  const handleTestAgentAPI = async () => {
    if (!testPrompt.trim()) return;
    setTestAiLoading(true);
    try {
      const res = await fetch('/api/ai/test-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: 'Apex Dental',
          industry: 'Dental',
          customerMessage: testPrompt,
          greetingScript: 'Thank you for calling Apex Dental. How can we assist you today?'
        })
      });
      const data = await res.json();
      setTestAiResult(data);
    } catch {
      setTestAiResult({
        aiReply: 'Error connecting to Gemini AI service.',
        leadScore: 'Hot',
        intentSummary: testPrompt,
        estimatedValue: 1200,
        appointmentBooked: true
      });
    } finally {
      setTestAiLoading(false);
    }
  };

  const filteredLeads = leadsList.filter(
    (lead) =>
      lead.name.toLowerCase().includes(leadSearch.toLowerCase()) ||
      lead.intent.toLowerCase().includes(leadSearch.toLowerCase()) ||
      lead.phone.includes(leadSearch)
  );

  // Monthly lost revenue calculation
  const monthlyLostRevenue = missedCallsPerWeek * 4.33 * avgCustomerValue * 0.42;

  // Reusable Locked Feature Banner Component
  const renderLockedGate = (title: string, description: string, requiredPlanName: string, requiredPriceUSD: number) => (
    <div className="bg-slate-900 border border-indigo-500/40 rounded-2xl p-8 text-center max-w-xl mx-auto my-8 shadow-2xl">
      <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center mx-auto mb-4 text-indigo-400">
        <Lock className="w-7 h-7" />
      </div>
      <h3 className="text-xl font-bold text-white mb-2">{title}</h3>
      <p className="text-xs text-slate-300 leading-relaxed mb-6">{description}</p>
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        {!isTrialExpired && !currentUser && requiredPriceUSD === 299 && (
          <button
            onClick={handleStart24HourTrial}
            disabled={trialLoading}
            className="px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs shadow-lg shadow-emerald-600/25 transition-all flex items-center gap-2 disabled:opacity-50"
          >
            <Clock className="w-4 h-4" />
            <span>{trialLoading ? 'Starting Trial...' : 'Start 24-Hour Free Trial'}</span>
          </button>
        )}
        <button
          onClick={() => openCheckout(requiredPlanName, requiredPriceUSD)}
          className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs shadow-lg shadow-indigo-600/30 transition-all flex items-center gap-2"
        >
          <CreditCard className="w-4 h-4" />
          <span>Unlock with PayPal ({formatMoney(requiredPriceUSD)}/mo)</span>
        </button>
      </div>
      {!currentUser && (
        <p className="text-[11px] text-slate-400 mt-4">
          Already subscribed?{' '}
          <button onClick={() => openSignInModal('signin')} className="text-indigo-400 hover:underline font-medium">
            Log in to restore your plan
          </button>
        </p>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0F172A] text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* ================= TOP NAVIGATION BAR ================= */}
      <header className="sticky top-0 z-40 bg-[#0F172A]/90 backdrop-blur-md border-b border-slate-800 px-6 py-4 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 cursor-pointer shrink-0" onClick={() => setCurrentView('landing')}>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-emerald-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <span className="text-xl font-bold tracking-tight text-white">
            Ring<span className="text-indigo-400">latch</span>
          </span>
        </div>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300">
          <button
            onClick={() => {
              setCurrentView('landing');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Overview
          </button>
          <button
            onClick={() => {
              setCurrentView('landing');
              setTimeout(() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' }), 50);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Exclusive Features
          </button>
          <button
            onClick={() => {
              setCurrentView('landing');
              setTimeout(() => document.getElementById('simulator')?.scrollIntoView({ behavior: 'smooth' }), 50);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Live Simulator
          </button>
          <button
            onClick={() => {
              setCurrentView('landing');
              setTimeout(() => document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' }), 50);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Pricing
          </button>
          <button
            onClick={() => {
              setCurrentView('dashboard');
              setActiveTab('command');
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${currentView === 'dashboard' ? 'text-indigo-400 font-semibold' : ''}`}
          >
            SaaS Dashboard
          </button>
        </nav>

        {/* Zone 3: Currency selector & Auth / Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Currency Dropdown */}
          <div className="relative">
            <select
              value={selectedCurrency.code}
              onChange={(e) => {
                const found = CURRENCIES.find((c) => c.code === e.target.value);
                if (found) setSelectedCurrency(found);
              }}
              aria-label="Select currency"
              className="bg-slate-800/80 border border-slate-700 text-slate-200 text-xs rounded-lg px-3 py-2 font-medium focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code} className="bg-slate-900 text-slate-200">
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* PWA Install Button */}
          {!isInstalled && (
            <button
              onClick={handleInstallClick}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              title="Install Ringlatch App"
            >
              <Download className="w-3.5 h-3.5 text-indigo-400" />
              <span>Install App</span>
            </button>
          )}

          {/* Auth Button */}
          {currentUser ? (
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex flex-col text-right">
                <span className="text-xs font-semibold text-white">{userProfile?.displayName || currentUser.email}</span>
                <span className={`text-[10px] font-mono ${planLevel > 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {previewFreeMode
                    ? 'Previewing Locked State'
                    : isTrialActive
                      ? `24h Trial (${formatRemainingTime(trialRemainingMs)})`
                      : isTrialExpired
                        ? '24h Trial Expired'
                        : userProfile?.planTier || 'Free Account'}
                </span>
              </div>
              <button
                onClick={handleSignOut}
                className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition-colors"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => openSignInModal('signin')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <User className="w-3.5 h-3.5 text-indigo-400" />
              <span>Log In</span>
            </button>
          )}

          {currentView === 'landing' ? (
            <button
              onClick={() => {
                setCurrentView('dashboard');
                setActiveTab('command');
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow-lg shadow-indigo-600/25 transition-all whitespace-nowrap shrink-0"
            >
              Launch Dashboard
            </button>
          ) : (
            <button
              onClick={() => setCurrentView('landing')}
              className="px-4 py-2 text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-all whitespace-nowrap shrink-0"
            >
              Back to Home
            </button>
          )}
        </div>
      </header>

      {/* ================= MAIN CONTENT AREA ================= */}
      <main className="flex-1">
        {currentView === 'landing' ? (
          <div>
            {/* HERO SECTION */}
            <section className="relative overflow-hidden pt-20 pb-24 px-6 lg:px-12 max-w-7xl mx-auto text-center lg:text-left flex flex-col lg:flex-row items-center gap-12">
              <div className="flex-1 max-w-2xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-semibold mb-6">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Powered by Google Gemini AI & PayPal Live Checkout</span>
                </div>
                <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-[1.1] mb-6">
                  Never Lose Another High-Ticket Client to a{' '}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-emerald-400 to-teal-300">
                    Missed Call.
                  </span>
                </h1>
                <p className="text-lg text-slate-300 leading-relaxed mb-8">
                  Ringlatch answers calls 24/7 in a natural human voice, dispatches instant WhatsApp & SMS recoveries within 3 seconds, secures booking deposits, and qualifies leads with Gemini AI.
                </p>
                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4">
                  <button
                    onClick={handleStart24HourTrial}
                    disabled={trialLoading}
                    className="px-6 py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl shadow-xl shadow-indigo-600/30 transition-all flex items-center gap-2 text-sm disabled:opacity-50"
                  >
                    <Clock className="w-4 h-4" />
                    <span>{trialLoading ? 'Starting Free Trial...' : 'Start 24-Hour Free Trial'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => openCheckout('Ringlatch Growth Plan - $299/mo', 299)}
                    className="px-6 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl shadow-lg shadow-emerald-600/20 transition-all text-sm"
                  >
                    Unlock Growth Plan
                  </button>
                  <button
                    onClick={() => document.getElementById('simulator')?.scrollIntoView({ behavior: 'smooth' })}
                    className="px-6 py-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-xl border border-slate-700 transition-all text-sm"
                  >
                    Try Live Demo
                  </button>
                </div>
                {trialNotice && currentView === 'landing' && (
                  <div
                    className={`mt-4 rounded-xl p-3 border text-xs flex items-center gap-2 ${
                      trialNotice.type === 'success'
                        ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                    }`}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{trialNotice.message}</span>
                  </div>
                )}
                <div className="mt-8 flex flex-wrap items-center justify-center lg:justify-start gap-6 text-xs text-slate-400">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Instant 24-Hour Free Trial</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>PayPal & Cards Supported</span>
                  </div>
                </div>
              </div>

              {/* Hero Right: Live Interactive Call Card Preview */}
              <div className="flex-1 w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold">
                      AD
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">Apex Dental Clinic</h4>
                      <p className="text-xs text-slate-400">Missed Call + WhatsApp Match</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono bg-indigo-500/10 text-indigo-400 px-2.5 py-1 rounded-md border border-indigo-500/20 tabular-nums">
                    2.8s Response
                  </span>
                </div>

                <div className="space-y-3 mb-6 text-left">
                  <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                      <span>Competitor Hang-Up Rescued</span>
                      <span>&lt;4s call</span>
                    </div>
                    <p className="text-xs text-slate-300">Caller +254 712 345 678 hung up. Urgency discount triggered.</p>
                  </div>
                  <div className="bg-emerald-950/30 rounded-xl p-3 border border-emerald-500/30">
                    <div className="flex items-center justify-between text-xs text-emerald-400 mb-1 font-medium">
                      <span>WhatsApp + SMS Deposit Link Sent</span>
                      <span>Auto-Pilot</span>
                    </div>
                    <p className="text-xs text-emerald-200">"Hi Sarah! Lock in your emergency slot with our 1-click $50 deposit link: pay.ringlatch.com/dep/apex"</p>
                  </div>
                </div>

                <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-400">Recovered Job Value</p>
                    <p className="text-lg font-bold text-emerald-400 tabular-nums">{formatMoney(1500)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Review Booster</p>
                    <span className="inline-flex items-center gap-1 text-xs text-indigo-400 font-semibold bg-indigo-500/10 px-2 py-0.5 rounded">
                      <Star className="w-3 h-3 text-amber-400 fill-amber-400" /> Scheduled (+2 hrs)
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* 5 EXCLUSIVE FEATURES GRID */}
            <section id="features" className="py-20 px-6 lg:px-12 max-w-7xl mx-auto">
              <div className="text-center mb-16">
                <span className="text-xs font-semibold text-indigo-400 uppercase tracking-wider">Unmatched Advantage</span>
                <h2 className="text-3xl font-bold text-white mt-1 mb-3">5 Exclusive Features Standard Missed-Call Tools Don't Have</h2>
                <p className="text-slate-400 text-sm max-w-2xl mx-auto">
                  Built specifically for high-ticket service businesses and agencies scaling past $50K+/day in Africa, UK, Europe, and North America.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {/* Feature 1 */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-4">
                      <MessageCircle className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">1. WhatsApp + SMS Dual-Channel</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Detects if a missed caller is on WhatsApp (dominant across Kenya, Africa, UK, Europe, and LatAm) and dispatches instant interactive WhatsApp + SMS messages within 3 seconds.
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Dual-Dispatch</span>
                    <span className="text-emerald-400 font-semibold">Active (&lt;3s)</span>
                  </div>
                </div>

                {/* Feature 2 */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 mb-4">
                      <CreditCard className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">2. Instant Deposit & Invoice Link</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Gemini AI instantly sends a secure 1-click booking deposit or consultation fee payment link directly inside the WhatsApp/SMS thread to eliminate costly client no-shows.
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Conversion Boost</span>
                    <span className="text-indigo-400 font-semibold">+84% Show Rate</span>
                  </div>
                </div>

                {/* Feature 3 */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4">
                      <Zap className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">3. Competitor Hang-Up Rescue</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Detects when a caller hangs up in under 4 seconds (signaling they are calling down a list of competitors) and immediately triggers an urgency discount and priority dispatch offer.
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Trigger Threshold</span>
                    <span className="text-amber-400 font-semibold">&lt;4s Hang-Up</span>
                  </div>
                </div>

                {/* Feature 4 */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 mb-4">
                      <UserCheck className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">4. Live Call Whisper & Takeover</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Business owners can listen in on AI voice conversations and hit a 1-tap "Take Over" button inside the live conversation feed to step into high-ticket VIP deals personally.
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Control Mode</span>
                    <span className="text-indigo-400 font-semibold">1-Tap Switch</span>
                  </div>
                </div>

                {/* Feature 5 */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between md:col-span-2 lg:col-span-1">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-4">
                      <Star className="w-6 h-6 fill-emerald-400" />
                    </div>
                    <h3 className="text-base font-bold text-white mb-2">5. Automated 5-Star Review Booster</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Smart automation engine triggers a direct 1-tap Google Review link via WhatsApp & SMS exactly 2 hours after a booked appointment successfully concludes, skyrocketing local reputation.
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">Timing</span>
                    <span className="text-emerald-400 font-semibold">+2 Hours Post-Visit</span>
                  </div>
                </div>
              </div>
            </section>

            {/* LIVE SIMULATOR SECTION */}
            <section id="simulator" className="py-20 px-6 lg:px-12 bg-slate-950/60 border-y border-slate-800">
              <div className="max-w-5xl mx-auto text-center mb-12">
                <h2 className="text-3xl font-bold text-white mb-3">Interactive Live Missed-Call Simulator</h2>
                <p className="text-slate-400 text-sm max-w-2xl mx-auto">
                  Experience WhatsApp + SMS dual-channel recovery, competitor hang-up rescue, and instant deposit links in real time.
                </p>
              </div>

              <div className="max-w-3xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 lg:p-8 shadow-2xl">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Business Name</label>
                    <input
                      type="text"
                      value={simBusiness}
                      onChange={(e) => setSimBusiness(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Industry</label>
                    <select
                      value={simIndustry}
                      onChange={(e) => setSimIndustry(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Dental">Dental Clinic</option>
                      <option value="HVAC/Plumbing">HVAC & Plumbing</option>
                      <option value="Legal">Law Firm</option>
                      <option value="Med-Spa">Medical Spa</option>
                      <option value="Real Estate">Real Estate</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Average Job Value</label>
                    <input
                      type="number"
                      value={simJobValue}
                      onChange={(e) => setSimJobValue(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="text-center mb-8">
                  <button
                    onClick={runSimulator}
                    disabled={simulating}
                    className="px-8 py-3.5 bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white font-bold rounded-xl shadow-xl shadow-indigo-600/30 transition-all flex items-center justify-center gap-2 mx-auto disabled:opacity-50"
                  >
                    {simulating ? (
                      <>
                        <RefreshCw className="w-5 h-5 animate-spin" />
                        <span>Simulating WhatsApp + SMS Recovery...</span>
                      </>
                    ) : (
                      <>
                        <PhoneCall className="w-5 h-5" />
                        <span>Simulate Missed Call & WhatsApp Rescue</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Simulator Live Phone UI */}
                <div className="bg-slate-950 rounded-2xl border border-slate-800 p-6 min-h-[300px] flex flex-col justify-center">
                  {simStep === 0 && (
                    <div className="text-center text-slate-500 py-12">
                      <PhoneCall className="w-12 h-12 mx-auto mb-3 opacity-40 text-indigo-400" />
                      <p className="text-sm">Click the button above to simulate a missed call (&lt;4s competitor hang-up) for {simBusiness}.</p>
                    </div>
                  )}

                  {simStep === 1 && (
                    <div className="text-center py-8 animate-pulse">
                      <div className="w-16 h-16 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center mx-auto mb-4 text-amber-400">
                        <Zap className="w-8 h-8 animate-bounce" />
                      </div>
                      <h4 className="text-lg font-bold text-white mb-1">Competitor Hang-Up Detected (&lt;3s)!</h4>
                      <p className="text-xs text-slate-400">Triggering urgency discount & dual-channel WhatsApp dispatch...</p>
                    </div>
                  )}

                  {simStep >= 2 && (
                    <div className="space-y-4 text-left">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                          <span>WhatsApp + SMS Dual-Channel Dispatched (2.8s)</span>
                        </div>
                        <span className="text-xs font-mono text-indigo-400">Gemini AI Active</span>
                      </div>

                      <div className="space-y-3">
                        {aiChatLogs.map((msg, idx) => (
                          <div key={idx} className={`flex ${msg.sender === 'client' ? 'justify-end' : 'justify-start'}`}>
                            <div
                              className={`max-w-md rounded-xl p-3 text-xs ${
                                msg.sender === 'client'
                                  ? 'bg-indigo-600 text-white'
                                  : msg.sender === 'system'
                                    ? 'bg-slate-900 text-indigo-300 border border-indigo-500/30 w-full text-center'
                                    : 'bg-slate-800 text-slate-200 border border-slate-700'
                              }`}
                            >
                              {msg.sender !== 'system' && (
                                <p className="font-semibold text-[10px] opacity-70 mb-0.5">
                                  {msg.sender === 'client' ? 'Client' : 'Ringlatch + WhatsApp'}
                                </p>
                              )}
                              {msg.text}
                            </div>
                          </div>
                        ))}
                      </div>

                      {simStep === 4 && (
                        <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 mt-4">
                          <div className="flex items-center gap-3">
                            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                            <div>
                              <p className="text-xs font-bold text-white">Deposit Link Dispatched ({formatMoney(simJobValue)} Job)!</p>
                              <p className="text-[11px] text-emerald-300">Google Review Booster scheduled for +2 hours.</p>
                            </div>
                          </div>
                          <button
                            onClick={handleHumanTakeover}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-xs whitespace-nowrap shadow-md"
                          >
                            {humanTakeoverActive ? 'Human Takeover Active ✓' : '1-Tap Human Takeover'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* LOST-REVENUE CALCULATOR */}
            <section id="calculator" className="py-20 px-6 lg:px-12 max-w-5xl mx-auto">
              <div className="text-center mb-12">
                <h2 className="text-3xl font-bold text-white mb-3">Lost-Revenue Calculator</h2>
                <p className="text-slate-400 text-sm max-w-xl mx-auto">
                  See how much revenue your business leaves on the table every month from unanswered phone calls.
                </p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
                <div className="space-y-6">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-slate-300 font-medium">Missed Calls Per Week</span>
                      <span className="font-bold text-indigo-400 tabular-nums">{missedCallsPerWeek} calls</span>
                    </div>
                    <input
                      type="range"
                      min="5"
                      max="80"
                      value={missedCallsPerWeek}
                      onChange={(e) => setMissedCallsPerWeek(Number(e.target.value))}
                      className="w-full accent-indigo-500 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-slate-300 font-medium">Average Customer Job Value</span>
                      <span className="font-bold text-emerald-400 tabular-nums">{formatMoney(avgCustomerValue)}</span>
                    </div>
                    <input
                      type="range"
                      min="100"
                      max="10000"
                      step="50"
                      value={avgCustomerValue}
                      onChange={(e) => setAvgCustomerValue(Number(e.target.value))}
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>

                  <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 text-xs text-slate-400">
                    * Calculation assumes standard 42% close rate with WhatsApp dual-channel recovery and deposit links.
                  </div>
                </div>

                <div className="bg-gradient-to-br from-indigo-950/60 to-slate-950 border border-indigo-500/30 rounded-2xl p-8 text-center flex flex-col justify-center">
                  <p className="text-xs uppercase tracking-wider text-indigo-300 font-bold mb-2">Estimated Monthly Revenue Recovered</p>
                  <p className="text-4xl sm:text-5xl font-extrabold text-emerald-400 mb-4 tabular-nums">
                    {formatMoney(monthlyLostRevenue)}
                  </p>
                  <p className="text-xs text-slate-300 mb-6">
                    Recovered instantly with Ringlatch's WhatsApp, SMS, and Deposit workflows.
                  </p>
                  <button
                    onClick={() => openCheckout('Ringlatch Growth Plan - $299/mo', 299)}
                    className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl shadow-lg shadow-indigo-600/30 transition-all text-sm"
                  >
                    Claim This Revenue Now
                  </button>
                </div>
              </div>
            </section>

            {/* PRICING TIERS */}
            <section id="pricing" className="py-20 px-6 lg:px-12 bg-slate-950/60 border-t border-slate-800">
              <div className="max-w-5xl mx-auto text-center mb-16">
                <h2 className="text-3xl font-bold text-white mb-3">Enterprise Pricing Tiers</h2>
                <p className="text-slate-400 text-sm max-w-xl mx-auto">
                  Start with an instant 24-hour free trial, or unlock immediately via PayPal and Credit/Debit Card.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
                {/* Ringlatch Growth Plan */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 flex flex-col justify-between hover:border-indigo-500/50 transition-all">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-lg font-bold text-white">Ringlatch Growth</h3>
                      {userProfile?.planTier === 'Ringlatch Growth Plan - $299/mo' && userProfile?.subscriptionStatus === 'Active' && (
                        <span className="text-[11px] font-semibold text-emerald-400">Active Plan ✓</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mb-6">For single-location local businesses.</p>
                    <div className="mb-6">
                      <span className="text-4xl font-extrabold text-white tabular-nums">{formatMoney(299)}</span>
                      <span className="text-xs text-slate-400">/month</span>
                    </div>
                    <ul className="space-y-3 text-xs text-slate-300 mb-8">
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Single location setup</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> WhatsApp + SMS Dual-Channel</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> 1-Click Booking Deposit Links</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Competitor Hang-Up Rescue</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Automated Google Review Booster</li>
                    </ul>
                  </div>
                  <div className="space-y-2.5">
                    <button
                      onClick={handleStart24HourTrial}
                      disabled={trialLoading}
                      className="w-full py-2.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 font-semibold rounded-xl text-xs transition-colors border border-emerald-500/40 disabled:opacity-50"
                    >
                      Start 24-Hour Free Trial
                    </button>
                    <button
                      onClick={() => openCheckout('Ringlatch Growth Plan - $299/mo', 299)}
                      className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl text-sm transition-colors border border-slate-700"
                    >
                      Pay with PayPal
                    </button>
                  </div>
                </div>

                {/* Ringlatch Scale Plan (Most Popular) */}
                <div className="bg-gradient-to-b from-indigo-950/40 to-slate-900 border-2 border-indigo-500 rounded-2xl p-8 flex flex-col justify-between relative shadow-2xl shadow-indigo-500/10">
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-indigo-600 text-white text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                    Most Popular
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-lg font-bold text-white">Ringlatch Scale</h3>
                      {userProfile?.planTier === 'Ringlatch Scale Plan - $999/mo' && userProfile?.subscriptionStatus === 'Active' && (
                        <span className="text-[11px] font-semibold text-emerald-400">Active Plan ✓</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mb-6">For multi-location & high-volume teams.</p>
                    <div className="mb-6">
                      <span className="text-4xl font-extrabold text-white tabular-nums">{formatMoney(999)}</span>
                      <span className="text-xs text-slate-400">/month</span>
                    </div>
                    <ul className="space-y-3 text-xs text-slate-300 mb-8">
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Up to 5 locations included</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> 24/7 Live AI Voice Receptionist</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Live Call Whisper & 1-Tap Takeover</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> CRM webhook sync (HubSpot, Salesforce)</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> 2,500 AI minutes/SMS included</li>
                    </ul>
                  </div>
                  <button
                    onClick={() => openCheckout('Ringlatch Scale Plan - $999/mo', 999)}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-sm transition-colors shadow-lg shadow-indigo-600/30"
                  >
                    Pay with PayPal
                  </button>
                </div>

                {/* Ringlatch White Label Agency Plan */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 flex flex-col justify-between hover:border-emerald-500/50 transition-all">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-lg font-bold text-white">Ringlatch White Label Agency</h3>
                      {userProfile?.planTier === 'Ringlatch White Label Agency - $1499/mo' && userProfile?.subscriptionStatus === 'Active' && (
                        <span className="text-[11px] font-semibold text-emerald-400">Active Plan ✓</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mb-6">For agencies reselling lead-recovery.</p>
                    <div className="mb-6">
                      <span className="text-4xl font-extrabold text-white tabular-nums">{formatMoney(1499)}</span>
                      <span className="text-xs text-slate-400">/month</span>
                    </div>
                    <ul className="space-y-3 text-xs text-slate-300 mb-8">
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Unlimited client sub-accounts</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Custom agency logo & domain (app.youragency.com)</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Rebillable client seats & margins</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> All 5 Exclusive Features unlocked</li>
                      <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Dedicated VIP support</li>
                    </ul>
                  </div>
                  <button
                    onClick={() => openCheckout('Ringlatch White Label Agency - $1499/mo', 1499)}
                    className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl text-sm transition-colors border border-slate-700"
                  >
                    Pay with PayPal
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* ================= SAAS DASHBOARD VIEW ================= */
          <div className="flex flex-col lg:flex-row min-h-[calc(100vh-73px)]">
            {/* Sidebar Navigation */}
            <aside className="w-full lg:w-64 bg-slate-900 border-r border-slate-800 p-6 flex flex-col justify-between">
              <div className="space-y-6">
                <div>
                  <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase mb-3">Workspace</p>
                  <nav className="space-y-1">
                    <button
                      onClick={() => setActiveTab('command')}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'command' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <BarChart3 className="w-4 h-4" />
                      <span>Command Center</span>
                    </button>
                    <button
                      onClick={() => setActiveTab('studio')}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'studio' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <span className="flex items-center gap-3">
                        <Bot className="w-4 h-4" />
                        <span>AI Voice Studio</span>
                      </span>
                      {planLevel < 1 && <Lock className="w-3.5 h-3.5 text-amber-400" />}
                    </button>
                    <button
                      onClick={() => setActiveTab('leads')}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'leads' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <span className="flex items-center gap-3">
                        <Users className="w-4 h-4" />
                        <span>Unified Lead Inbox</span>
                      </span>
                      {planLevel < 1 && <Lock className="w-3.5 h-3.5 text-amber-400" />}
                    </button>
                    <button
                      onClick={() => setActiveTab('agency')}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'agency' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <span className="flex items-center gap-3">
                        <Building2 className="w-4 h-4" />
                        <span>White-Label Agency</span>
                      </span>
                      {planLevel < 3 && <Lock className="w-3.5 h-3.5 text-amber-400" />}
                    </button>
                    <button
                      onClick={() => setActiveTab('payments')}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'payments' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>{isAdmin ? 'Admin Payments' : 'Billing & Receipts'}</span>
                    </button>
                    <button
                      onClick={() => setActiveTab('settings')}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'settings' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <Settings className="w-4 h-4" />
                      <span>Settings & Support</span>
                    </button>
                  </nav>
                </div>

                {isAdmin && (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                    <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                      <span>Preview Free Lock Gate</span>
                      <input
                        type="checkbox"
                        checked={previewFreeMode}
                        onChange={(e) => setPreviewFreeMode(e.target.checked)}
                        className="accent-indigo-500"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="pt-6 border-t border-slate-800">
                <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 text-xs">
                  <p className="font-semibold text-white mb-0.5">Enterprise Billing</p>
                  <p className="text-slate-400 mb-2">support@ringlatch.com</p>
                  <span className="text-emerald-400 text-[11px] font-medium">PayPal & Supabase Secured</span>
                </div>
              </div>
            </aside>

            {/* Main Dashboard Content */}
            <div className="flex-1 p-6 lg:p-10 space-y-8 bg-[#0F172A]">
              {/* Subscription & 24-Hour Trial Status Banner */}
              <div className={`rounded-2xl p-4 border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${planLevel > 0 ? 'bg-emerald-950/30 border-emerald-500/30' : 'bg-indigo-950/30 border-indigo-500/30'}`}>
                <div className="flex items-center gap-3">
                  {planLevel > 0 ? (
                    <Unlock className="w-5 h-5 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-5 h-5 text-amber-400 shrink-0" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-white">
                      {previewFreeMode
                        ? 'Previewing Locked Gate — Paid Automation Features Locked'
                        : isAdmin
                          ? `Active Plan: ${userProfile?.planTier || 'Ringlatch White Label Agency - $1499/mo'} — Admin Access`
                          : userProfile?.subscriptionStatus === 'Active'
                            ? `Active Plan: ${userProfile?.planTier} — Paid Features Unlocked`
                            : isTrialActive
                              ? `24-Hour Free Trial Active — ${formatRemainingTime(trialRemainingMs)}`
                              : isTrialExpired
                                ? '24-Hour Free Trial Expired — Paid Features Locked'
                                : 'Start Your 24-Hour Free Trial or Upgrade'}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      {planLevel > 0
                        ? isTrialActive
                          ? 'Your 24-hour Ringlatch Growth trial is active. Explore AI Voice Studio, WhatsApp + SMS recovery, and booking deposit links.'
                          : 'Your AI Voice Receptionist, WhatsApp + SMS dual-channel, and booking deposit links are ready.'
                        : isTrialExpired
                          ? 'Your 24-hour trial window has ended. Upgrade via PayPal to restore full access.'
                          : 'Create an account with your email and password to start your 24-hour free trial immediately.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!previewFreeMode && !isAdmin && userProfile?.subscriptionStatus !== 'Active' && !isTrialActive && !isTrialExpired && (
                    <button
                      onClick={handleStart24HourTrial}
                      disabled={trialLoading}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs whitespace-nowrap transition-colors disabled:opacity-50"
                    >
                      {trialLoading ? 'Activating...' : 'Start 24-Hour Free Trial'}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      openCheckout(
                        planLevel === 0 || isTrialActive
                          ? 'Ringlatch Growth Plan - $299/mo'
                          : 'Ringlatch White Label Agency - $1499/mo',
                        planLevel === 0 || isTrialActive ? 299 : 1499
                      )
                    }
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs whitespace-nowrap transition-colors flex items-center gap-1.5"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      {isTrialActive
                        ? 'Upgrade with PayPal'
                        : planLevel === 0
                          ? 'Upgrade & Unlock with PayPal'
                          : 'Upgrade / Switch Plan'}
                    </span>
                  </button>
                </div>
              </div>

              {trialNotice && currentView === 'dashboard' && (
                <div
                  className={`rounded-xl p-3 border text-xs flex items-center gap-2 ${
                    trialNotice.type === 'success'
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                      : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{trialNotice.message}</span>
                </div>
              )}

              {/* TAB 1: COMMAND CENTER */}
              {activeTab === 'command' && (
                <div className="space-y-8">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-bold text-white mb-1">Command Center</h2>
                      <p className="text-xs text-slate-400">Live operational metrics, WhatsApp dual-channel telemetry, and review booster tracking.</p>
                    </div>
                    {currentUser && (
                      <div className="bg-slate-900 border border-slate-800 px-4 py-2 rounded-xl text-xs">
                        <span className="text-slate-400">Signed in as: </span>
                        <span className="text-white font-semibold">{currentUser.email}</span>
                      </div>
                    )}
                  </div>

                  {/* KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                      <p className="text-xs text-slate-400 mb-1">Recovered Revenue</p>
                      <p className="text-2xl font-bold text-emerald-400 tabular-nums">{formatMoney(48200)}</p>
                      <span className="text-[11px] text-emerald-400 font-medium mt-2 inline-block">
                        +34.2% via WhatsApp
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                      <p className="text-xs text-slate-400 mb-1">Deposits Collected</p>
                      <p className="text-2xl font-bold text-white tabular-nums">{formatMoney(14250)}</p>
                      <span className="text-[11px] text-indigo-400 font-medium mt-2 inline-block">
                        Zero No-Shows
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                      <p className="text-xs text-slate-400 mb-1">Competitor Rescues</p>
                      <p className="text-2xl font-bold text-amber-400 tabular-nums">142</p>
                      <span className="text-[11px] text-amber-400 font-medium mt-2 inline-block">
                        &lt;4s Hang-up Rescue
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                      <p className="text-xs text-slate-400 mb-1">Google Reviews Sent</p>
                      <p className="text-2xl font-bold text-emerald-400 tabular-nums">418</p>
                      <span className="text-[11px] text-emerald-400 font-medium mt-2 inline-block">
                        4.9★ Average Rating
                      </span>
                    </div>
                  </div>

                  {/* Live Feed Table */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <h3 className="text-base font-bold text-white">Live AI Conversations & 1-Tap Takeover Feed</h3>
                      {planLevel >= 1 ? (
                        <button
                          onClick={handleHumanTakeover}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-xs"
                        >
                          {humanTakeoverActive ? 'Human Takeover Active ✓' : '1-Tap Human Takeover'}
                        </button>
                      ) : (
                        <button
                          onClick={() => openCheckout('Ringlatch Growth Plan - $299/mo', 299)}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30 font-semibold rounded-lg text-xs flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Unlock 1-Tap Takeover</span>
                        </button>
                      )}
                    </div>

                    {humanTakeoverActive && (
                      <div className="bg-indigo-950/40 border border-indigo-500/30 rounded-xl p-3 mb-4 text-xs text-indigo-300">
                        <p className="font-semibold mb-1">Live Takeover Logs:</p>
                        {takeoverLogs.map((log, i) => (
                          <p key={i}>{log}</p>
                        ))}
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="pb-3 font-semibold">Caller / Phone</th>
                            <th className="pb-3 font-semibold">Channel</th>
                            <th className="pb-3 font-semibold">Intent</th>
                            <th className="pb-3 font-semibold">Score</th>
                            <th className="pb-3 font-semibold">Value</th>
                            <th className="pb-3 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 text-slate-300">
                          {leadsList.map((lead) => (
                            <tr key={lead.id} className="hover:bg-slate-800/40">
                              <td className="py-3 font-medium text-white">
                                {lead.name}
                                <br />
                                <span className="text-[10px] text-slate-400 font-mono">{lead.phone}</span>
                              </td>
                              <td className="py-3 text-emerald-400 font-medium">{lead.channel}</td>
                              <td className="py-3">{lead.intent}</td>
                              <td className="py-3 font-semibold text-amber-400">{lead.score}</td>
                              <td className="py-3 font-mono text-emerald-400 tabular-nums">{formatMoney(lead.value)}</td>
                              <td className="py-3 text-emerald-400 font-medium">{lead.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: AI VOICE & SMS RECEPTIONIST STUDIO */}
              {activeTab === 'studio' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">AI Voice & WhatsApp Studio</h2>
                    <p className="text-xs text-slate-400">Configure WhatsApp + SMS toggles, deposit links, review boosters, and test your Gemini AI agent.</p>
                  </div>

                  {planLevel < 1 ? (
                    renderLockedGate(
                      'Unlock AI Voice & WhatsApp Studio',
                      'Activate the Ringlatch Growth Plan ($299/mo) or higher to customize WhatsApp + SMS dual-channel automation, booking deposit links, competitor hang-up rescue, and test your Gemini AI receptionist live.',
                      'Ringlatch Growth Plan - $299/mo',
                      299
                    )
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl">
                        <h3 className="text-sm font-bold text-white">Exclusive Feature Toggles</h3>

                        <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-800">
                          <div>
                            <p className="text-xs font-semibold text-white">WhatsApp + SMS Dual-Channel Recovery</p>
                            <p className="text-[11px] text-slate-400">Detect WhatsApp for Africa, UK & Europe</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={whatsappDualEnabled}
                            onChange={(e) => setWhatsappDualEnabled(e.target.checked)}
                            className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          />
                        </div>

                        <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-800">
                          <div>
                            <p className="text-xs font-semibold text-white">Instant Booking Deposit Link</p>
                            <p className="text-[11px] text-slate-400">Send $50 payment link in chat</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={depositLinkEnabled}
                            onChange={(e) => setDepositLinkEnabled(e.target.checked)}
                            className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          />
                        </div>

                        <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-800">
                          <div>
                            <p className="text-xs font-semibold text-white">Competitor Hang-Up Rescue (&lt;4s)</p>
                            <p className="text-[11px] text-slate-400">Trigger urgency discount instantly</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={competitorRescueEnabled}
                            onChange={(e) => setCompetitorRescueEnabled(e.target.checked)}
                            className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          />
                        </div>

                        <div className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-800">
                          <div>
                            <p className="text-xs font-semibold text-white">Automated Google Review Booster</p>
                            <p className="text-[11px] text-slate-400">Send review link +2 hours post-visit</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={reviewBoosterEnabled}
                            onChange={(e) => setReviewBoosterEnabled(e.target.checked)}
                            className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          />
                        </div>

                        <button
                          onClick={() => {
                            setStudioSavedBanner(true);
                            setTimeout(() => setStudioSavedBanner(false), 3000);
                          }}
                          className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition-colors"
                        >
                          {studioSavedBanner ? 'Configuration Saved ✓' : 'Save Configuration'}
                        </button>
                      </div>

                      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl flex flex-col justify-between">
                        <div className="space-y-4">
                          <h3 className="text-sm font-bold text-white">Test AI Agent Preview</h3>
                          <div>
                            <label className="block text-xs font-medium text-slate-400 mb-1">Simulate Customer Message</label>
                            <input
                              type="text"
                              value={testPrompt}
                              onChange={(e) => setTestPrompt(e.target.value)}
                              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                          <button
                            onClick={handleTestAgentAPI}
                            disabled={testAiLoading}
                            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs transition-colors flex items-center justify-center gap-2"
                          >
                            {testAiLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
                            <span>Test Agent via Gemini API</span>
                          </button>

                          {testAiResult && (
                            <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 space-y-2 text-xs">
                              <p className="font-semibold text-emerald-400">AI Response & Deposit Link:</p>
                              <p className="text-slate-200">{testAiResult.aiReply}</p>
                              <p className="text-indigo-300 font-mono">Deposit Link: pay.ringlatch.com/dep/live-99</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: UNIFIED LEAD INBOX & PIPELINE */}
              {activeTab === 'leads' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">Unified Lead Inbox & Pipeline</h2>
                    <p className="text-xs text-slate-400">Track all WhatsApp & SMS threads, deposit statuses, and review boosters.</p>
                  </div>

                  {planLevel < 1 ? (
                    renderLockedGate(
                      'Unlock Unified Lead Inbox & CRM Pipeline',
                      'Upgrade to the Ringlatch Growth Plan ($299/mo) or higher to search, manage, and export live missed-call WhatsApp threads, AI lead scores, and paid booking deposits.',
                      'Ringlatch Growth Plan - $299/mo',
                      299
                    )
                  ) : (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="relative w-full sm:w-72">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                          <input
                            type="text"
                            value={leadSearch}
                            onChange={(e) => setLeadSearch(e.target.value)}
                            placeholder="Search caller, phone, or intent..."
                            className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <span className="text-xs text-slate-400 tabular-nums">Showing {filteredLeads.length} leads</span>
                      </div>

                      <div className="space-y-4">
                        {filteredLeads.map((lead) => (
                          <div key={lead.id} className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 text-xs">
                                <h4 className="text-sm font-bold text-white">{lead.name}</h4>
                                <span className="text-slate-500">&middot;</span>
                                <span className="text-emerald-400 font-medium">{lead.channel}</span>
                                <span className="text-slate-500">&middot;</span>
                                <span className={lead.score === 'Hot' ? 'text-red-400 font-semibold' : 'text-amber-400 font-semibold'}>
                                  {lead.score}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400">
                                {lead.phone} &middot; <span className="text-indigo-400">{lead.intent}</span>
                              </p>
                            </div>

                            <div className="flex items-center gap-6">
                              <div className="text-right">
                                <p className="text-[10px] text-slate-400">Est. Value</p>
                                <p className="text-sm font-bold text-emerald-400 tabular-nums">{formatMoney(lead.value)}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-[10px] text-slate-400">Status</p>
                                <span className="text-xs font-medium text-emerald-400">{lead.status}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: WHITE-LABEL AGENCY PORTAL */}
              {activeTab === 'agency' && (
                <div className="space-y-8">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-bold text-white mb-1">White-Label Agency Portal</h2>
                      <p className="text-xs text-slate-400">Manage client sub-accounts, custom agency domains, and profit margins.</p>
                    </div>
                    {planLevel >= 3 && (
                      <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1 rounded-xl">
                        <button
                          onClick={() => setAgencyViewMode('admin')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${agencyViewMode === 'admin' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                        >
                          Agency Admin View
                        </button>
                        <button
                          onClick={() => setAgencyViewMode('client')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${agencyViewMode === 'client' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                        >
                          Client Sub-Account View
                        </button>
                      </div>
                    )}
                  </div>

                  {planLevel < 3 ? (
                    renderLockedGate(
                      'Unlock White-Label Agency Portal',
                      'Upgrade to the Ringlatch White Label Agency Plan ($1,499/mo) to launch unlimited client sub-accounts, connect your custom domain (app.youragency.com), and rebill clients directly.',
                      'Ringlatch White Label Agency - $1499/mo',
                      1499
                    )
                  ) : agencyViewMode === 'admin' ? (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                          <p className="text-xs text-slate-400 mb-1">Active Client Accounts</p>
                          <p className="text-2xl font-bold text-white tabular-nums">{clientAccounts.length} / Unlimited</p>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                          <p className="text-xs text-slate-400 mb-1">Agency Monthly Billing</p>
                          <p className="text-2xl font-bold text-emerald-400 tabular-nums">{formatMoney(71100)}</p>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                          <p className="text-xs text-slate-400 mb-1">Custom Domain</p>
                          <p className="text-sm font-bold text-indigo-400 mt-1">app.youragency.com</p>
                        </div>
                      </div>

                      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
                        <h3 className="text-base font-bold text-white mb-4">Client Sub-Accounts (All 5 Exclusive Features Unlocked)</h3>
                        <div className="space-y-3">
                          {clientAccounts.map((client) => (
                            <div key={client.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
                              <div>
                                <h4 className="text-sm font-bold text-white">{client.name}</h4>
                                <p className="text-xs text-slate-400">
                                  Industry: {client.industry} &middot; Calls: {client.calls}
                                </p>
                              </div>
                              <div className="flex items-center gap-4">
                                <span className="text-xs font-mono text-emerald-400 tabular-nums">{formatMoney(client.revenue)}</span>
                                <button
                                  onClick={() => {
                                    setSelectedClientSubAccount(client.name);
                                    setAgencyViewMode('client');
                                  }}
                                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 rounded-lg transition-colors border border-slate-700"
                                >
                                  Switch View
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-xl">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                        <div>
                          <span className="text-xs text-indigo-400 font-semibold">Client Sub-Account Portal</span>
                          <h3 className="text-xl font-bold text-white">{selectedClientSubAccount}</h3>
                        </div>
                        <button
                          onClick={() => setAgencyViewMode('admin')}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 rounded-lg"
                        >
                          &larr; Back to Agency Admin
                        </button>
                      </div>
                      <p className="text-xs text-slate-300">
                        Viewing dashboard restricted to {selectedClientSubAccount}. WhatsApp dual-channel and deposit workflows active.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: ADMIN PAYMENTS & USER BILLING RECEIPTS */}
              {activeTab === 'payments' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">
                      {isAdmin ? 'Admin Payments & Verification' : 'Billing & Payment Receipts'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {isAdmin
                        ? 'Real-time PayPal Live Captures and subscription activations.'
                        : 'Your Ringlatch PayPal payment history and active plan receipts.'}
                    </p>
                  </div>

                  {!currentUser ? (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center">
                      <p className="text-sm text-slate-300 mb-4">Sign in to view your payments and invoices.</p>
                      <button
                        onClick={() => openSignInModal('signin')}
                        className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs"
                      >
                        Log In
                      </button>
                    </div>
                  ) : (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
                      {adminPayments.length === 0 ? (
                        <div className="text-center py-10 text-xs text-slate-400">
                          No payments recorded yet. Select a plan to pay via PayPal.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-800 text-slate-400">
                                <th className="pb-3 font-semibold">User Email</th>
                                <th className="pb-3 font-semibold">Plan Tier</th>
                                <th className="pb-3 font-semibold">Method</th>
                                <th className="pb-3 font-semibold">PayPal Order ID</th>
                                <th className="pb-3 font-semibold">Amount</th>
                                <th className="pb-3 font-semibold">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60 text-slate-300">
                              {adminPayments.map((p) => {
                                const isVerified = p.status === 'Approved' || p.status === 'approved' || p.status === 'completed';
                                return (
                                  <tr key={p.id} className="hover:bg-slate-800/40">
                                    <td className="py-3 font-medium text-white">{p.userEmail || currentUser?.email}</td>
                                    <td className="py-3">{p.plan}</td>
                                    <td className="py-3 uppercase font-mono text-[11px] text-slate-300">
                                      PayPal
                                    </td>
                                    <td className="py-3 font-mono text-indigo-400 font-bold">{p.paypalOrderId || p.code}</td>
                                    <td className="py-3 font-mono text-emerald-400 tabular-nums">
                                      {p.amountPaid ? `${p.amountPaid} ${p.currency || 'USD'}` : formatMoney(0)}
                                    </td>
                                    <td className="py-3">
                                      <span className={`font-semibold ${isVerified ? 'text-emerald-400' : 'text-amber-400'}`}>
                                        {isVerified ? 'Verified & Active' : p.status}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 6: SETTINGS & SUPPORT */}
              {activeTab === 'settings' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">Settings & Support</h2>
                    <p className="text-xs text-slate-400">Account security profile, PayPal live billing status, and direct support contact.</p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl">
                      <h3 className="text-sm font-bold text-white">Account & Subscription Profile</h3>
                      <div className="space-y-2 text-xs">
                        <p className="text-slate-300">
                          Signed in as: <strong className="text-white">{currentUser?.email || 'Not signed in'}</strong>
                        </p>
                        <p className="text-slate-300">
                          Normalized Email: <strong className="text-slate-200 font-mono">{userProfile?.normalizedEmail || (currentUser?.email ? normalizeEmail(currentUser.email) : '—')}</strong>
                        </p>
                        <p className="text-slate-300">
                          Plan Tier: <strong className="text-emerald-400">{userProfile?.planTier || 'Free'}</strong>
                        </p>
                        <p className="text-slate-300">
                          Subscription Status:{' '}
                          <strong className="text-indigo-400">
                            {isTrialActive
                              ? `24h Trial Active (${formatRemainingTime(trialRemainingMs)})`
                              : isTrialExpired
                                ? '24h Trial Expired'
                                : userProfile?.subscriptionStatus || 'NotStarted'}
                          </strong>
                        </p>
                        <p className="text-slate-300">
                          Trial Protection: <strong className="text-emerald-400">Email Auth + Normalized Email Hash + Device Fingerprint</strong>
                        </p>
                        <p className="text-slate-300">
                          PayPal Gateway:{' '}
                          <strong className="text-emerald-400">
                            {paypalServerVerified ? 'Live Server-Verified Checkout' : 'Live PayPal Checkout Active'}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl">
                      <h3 className="text-sm font-bold text-white">Direct Support Contact</h3>
                      <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 space-y-3">
                        <div className="flex items-center gap-3">
                          <Headphones className="w-5 h-5 text-indigo-400" />
                          <div>
                            <p className="text-xs font-bold text-white">24/7 VIP Enterprise Support</p>
                            <p className="text-xs text-emerald-400 font-mono font-bold">support@ringlatch.com</p>
                          </div>
                        </div>
                        <p className="text-xs text-slate-400">
                          Reach out directly for PayPal enterprise invoicing, agency onboarding, and WhatsApp dual-channel configuration at https://ringlatch.com.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ================= SUPABASE AUTH MODAL ================= */}
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 lg:p-8 shadow-2xl relative text-left">
            <button
              onClick={() => {
                setIsAuthModalOpen(false);
                setPendingPlanAfterAuth(null);
                setPendingTrialAfterAuth(false);
                setAuthError('');
                setAuthMessage('');
              }}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-5">
              <span className="text-xs font-semibold text-indigo-400 uppercase tracking-wider">Ringlatch Account</span>
              <h3 className="text-xl font-bold text-white mt-1">
                {authMode === 'signup' ? 'Start Your 24-Hour Free Trial' : 'Log In to Ringlatch'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {pendingPlanAfterAuth
                  ? `Enter your email and password to continue to PayPal checkout for ${pendingPlanAfterAuth.name}.`
                  : authMode === 'signup'
                    ? 'Create your account with email and password for instant access to the Ringlatch dashboard.'
                    : 'Welcome back. Log in with your email and password to access your dashboard.'}
              </p>
            </div>

            {/* Clean Toggle between Start 24-Hour Free Trial & Log In */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-950 border border-slate-800 p-1 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError('');
                  setAuthMessage('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'signup'
                    ? 'bg-indigo-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Start 24-Hour Free Trial
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError('');
                  setAuthMessage('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'signin'
                    ? 'bg-indigo-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Log In
              </button>
            </div>

            {authError && (
              <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-3 mb-4 text-xs text-red-300">
                {authError}
              </div>
            )}

            {authMessage && (
              <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-3 mb-4 text-xs text-emerald-300">
                {authMessage}
              </div>
            )}

            <form onSubmit={handleEmailAuth} className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="you@company.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Minimum 6 characters"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition-colors shadow-lg shadow-indigo-600/30 disabled:opacity-50"
              >
                {authLoading
                  ? authMode === 'signup'
                    ? 'Creating Account & Starting Trial...'
                    : 'Logging In...'
                  : authMode === 'signup'
                    ? 'Start 24-Hour Free Trial'
                    : 'Log In to Dashboard'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================= CHECKOUT / UPGRADE MODAL ================= */}
      {isCheckoutOpen && selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 lg:p-8 shadow-2xl relative text-left my-auto">
            <button
              onClick={() => setIsCheckoutOpen(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-6">
              <span className="text-xs font-semibold text-indigo-400 uppercase tracking-wider">Live Checkout & Instant Unlock</span>
              <h3 className="text-xl font-bold text-white mt-1">Activate {selectedPlan.name}</h3>
              <p className="text-xs text-slate-400 mt-1 tabular-nums">
                Price: <span className="text-white font-semibold">{formatMoney(selectedPlan.priceUSD)}/mo</span>
                {' '}&middot;{' '}
                <span className="text-emerald-400 font-semibold">
                  KSh {Math.round(selectedPlan.priceUSD * (CURRENCIES.find((c) => c.code === 'KES')?.rate || 130)).toLocaleString()}
                </span>
                {paypalCurrency !== selectedCurrency.code && (
                  <span className="text-slate-400"> (PayPal settles in ${selectedPlan.priceUSD.toFixed(2)} USD)</span>
                )}
              </p>
            </div>

            {checkoutSuccess && checkoutReceipt ? (
              <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-6 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <h4 className="text-base font-bold text-white">
                  {checkoutReceipt.planName} Unlocked!
                </h4>
                <p className="text-xs text-emerald-300">
                  Payment of {checkoutReceipt.amountLabel} succeeded (Order ID: {checkoutReceipt.transactionId}). All paid features for {checkoutReceipt.planName} are now unlocked.
                </p>
                <button
                  onClick={() => {
                    setIsCheckoutOpen(false);
                    setCurrentView('dashboard');
                    setActiveTab('studio');
                  }}
                  className="mt-4 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs"
                >
                  Open Unlocked AI Studio
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Real Live PayPal & Card Checkout */}
                <div className="bg-slate-950 border border-indigo-500/40 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-indigo-400" />
                      <span>PayPal & Card Checkout (Instant Unlock)</span>
                    </h4>
                    <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                      {getPayPalAmount(selectedPlan)} {paypalCurrency}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Pay securely with PayPal, Visa, Mastercard, or Debit Card. Paid features unlock automatically upon payment completion.
                  </p>
                  {paypalServerVerified && (
                    <p className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Server-side PayPal security key verification active</span>
                    </p>
                  )}

                  {paypalError && (
                    <div className="bg-red-950/40 border border-red-500/40 rounded-lg p-2.5 text-xs text-red-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{paypalError}</span>
                    </div>
                  )}

                  {paypalProcessing && (
                    <div className="text-xs text-indigo-300 flex items-center gap-2 py-1">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Finalizing PayPal payment & unlocking your account...</span>
                    </div>
                  )}

                  <div className="bg-white rounded-xl p-3">
                    <PayPalScriptProvider
                      key={paypalCurrency}
                      options={{
                        clientId: PAYPAL_CLIENT_ID,
                        currency: paypalCurrency,
                        intent: 'capture'
                      }}
                    >
                      <PayPalButtons
                        style={{ layout: 'vertical', color: 'blue', shape: 'rect', label: 'pay', height: 42 }}
                        forceReRender={[getPayPalAmount(selectedPlan), paypalCurrency, selectedPlan.name]}
                        createOrder={async (_data, actions) => {
                          setPaypalError('');
                          usedServerOrderRef.current = false;

                          if (paypalServerVerified) {
                            try {
                              const res = await fetch('/api/paypal/create-order', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  planName: selectedPlan.name,
                                  currency: paypalCurrency
                                })
                              });
                              const data = await res.json().catch(() => ({}));
                              if (res.ok && data?.id) {
                                usedServerOrderRef.current = true;
                                return data.id;
                              }
                              setPaypalServerVerified(false);
                            } catch {
                              setPaypalServerVerified(false);
                            }
                          }

                          usedServerOrderRef.current = false;
                          return actions.order.create({
                            intent: 'CAPTURE',
                            application_context: {
                              shipping_preference: 'NO_SHIPPING'
                            },
                            purchase_units: [
                              {
                                description: selectedPlan.name,
                                items: [
                                  {
                                    name: selectedPlan.name,
                                    description: `Ringlatch 24/7 AI Voice Receptionist & Lead Recovery (${selectedPlan.name})`,
                                    quantity: '1',
                                    unit_amount: {
                                      currency_code: paypalCurrency,
                                      value: getPayPalAmount(selectedPlan)
                                    },
                                    category: 'DIGITAL_GOODS'
                                  }
                                ],
                                amount: {
                                  currency_code: paypalCurrency,
                                  value: getPayPalAmount(selectedPlan),
                                  breakdown: {
                                    item_total: {
                                      currency_code: paypalCurrency,
                                      value: getPayPalAmount(selectedPlan)
                                    }
                                  }
                                }
                              }
                            ]
                          });
                        }}
                        onApprove={async (data, actions) => {
                          setPaypalProcessing(true);
                          setPaypalError('');
                          try {
                            let details: any;
                            if (usedServerOrderRef.current) {
                              const res = await fetch('/api/paypal/capture-order', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  orderId: data.orderID,
                                  planName: selectedPlan.name,
                                  currency: paypalCurrency
                                })
                              });
                              const result = await res.json().catch(() => ({}));
                              if (res.ok && result?.success) {
                                details = result.details;
                              } else if (actions.order) {
                                details = await actions.order.capture();
                              } else {
                                throw new Error(result.error || 'Server-side PayPal capture failed.');
                              }
                            } else {
                              if (!actions.order) {
                                throw new Error('PayPal order capture is unavailable.');
                              }
                              details = await actions.order.capture();
                            }
                            await handlePayPalSuccess(details);
                          } catch (err: unknown) {
                            const msg = err instanceof Error ? err.message : 'PayPal payment capture failed.';
                            setPaypalError(msg);
                          } finally {
                            setPaypalProcessing(false);
                          }
                        }}
                        onError={(err) => {
                          console.error('PayPal Checkout Error:', err);
                          setPaypalError('Unable to load or complete PayPal checkout. Please try again.');
                        }}
                        onCancel={() => {
                          setPaypalError('PayPal checkout was cancelled. No charge was made.');
                        }}
                      />
                    </PayPalScriptProvider>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= iOS / DESKTOP INSTALL GUIDE MODAL ================= */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl text-left">
            <h3 className="text-lg font-bold text-white mb-2">Install Ringlatch</h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">To install Ringlatch on your iPhone, iPad, Android, or Desktop:</p>
            <ol className="text-xs text-slate-300 space-y-2 list-decimal pl-4 mb-6">
              <li>
                <strong>iPhone/iPad (Safari):</strong> Tap <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong>.
              </li>
              <li>
                <strong>Android (Chrome):</strong> Tap <strong>Menu (⋮)</strong> &rarr; <strong>Install App</strong>.
              </li>
              <li>
                <strong>Desktop (Chrome/Edge):</strong> Click the <strong>Install</strong> icon in the address bar.
              </li>
            </ol>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* ================= FOOTER ================= */}
      <footer className="bg-slate-950 border-t border-slate-800 py-12 px-6 lg:px-12 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-xs">
              R
            </div>
            <span className="font-semibold text-white">Ringlatch</span>
            <span>&copy; {new Date().getFullYear()} Ringlatch. All rights reserved.</span>
          </div>
          <div className="flex items-center gap-6 text-slate-400">
            <a href="https://ringlatch.com" className="hover:text-white transition-colors">
              ringlatch.com
            </a>
            <span>Support: support@ringlatch.com</span>
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
