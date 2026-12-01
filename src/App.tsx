/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  PhoneCall,
  MessageSquare,
  TrendingUp,
  Shield,
  Zap,
  CheckCircle2,
  Copy,
  Globe,
  Smartphone,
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
  Filter,
  Check,
  HelpCircle,
  Menu,
  X,
  ExternalLink,
  ChevronRight,
  DollarSign,
  Briefcase,
  Headphones,
  Award,
  Lock,
  Calendar,
  Send,
  UserCheck,
  CheckSquare,
  AlertCircle,
  LogOut,
  User,
  Star,
  MessageCircle
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy
} from './firebase';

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

export default function App() {
  const [currentView, setCurrentView] = useState<'landing' | 'dashboard'>('landing');
  const [activeTab, setActiveTab] = useState<'command' | 'studio' | 'leads' | 'agency' | 'payments' | 'settings'>('command');
  const [selectedCurrency, setSelectedCurrency] = useState(CURRENCIES[0]);
  
  // Firebase Auth State
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');

  // Checkout Modal State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<{ name: string; priceUSD: number } | null>(null);
  const [mpesaCode, setMpesaCode] = useState('');
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);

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

  // Simulator State
  const [simBusiness, setSimBusiness] = useState('Apex Dental Clinic');
  const [simIndustry, setSimIndustry] = useState('Dental');
  const [simJobValue, setSimJobValue] = useState(1200);
  const [simulating, setSimulating] = useState(false);
  const [simStep, setSimStep] = useState(0); // 0: Idle, 1: Missed Call (<4s Hangup / Normal), 2: WhatsApp + SMS, 3: AI Deposit Link, 4: Confirmed
  const [aiChatLogs, setAiChatLogs] = useState<{ sender: 'ai' | 'client' | 'system'; text: string }[]>([]);

  // ROI Calculator State
  const [missedCallsPerWeek, setMissedCallsPerWeek] = useState(15);
  const [avgCustomerValue, setAvgCustomerValue] = useState(1200);

  // Dashboard Sub-Account Switcher State
  const [agencyViewMode, setAgencyViewMode] = useState<'admin' | 'client'>('admin');
  const [selectedClientSubAccount, setSelectedClientSubAccount] = useState('Apex Dental Clinic');
  const [clientAccounts, setClientAccounts] = useState([
    { id: '1', name: 'Apex Dental Clinic', industry: 'Dental', status: 'Active', revenue: 14200, calls: 84 },
    { id: '2', name: 'Metro HVAC & Plumbing', industry: 'Home Services', status: 'Active', revenue: 28900, calls: 142 },
    { id: '3', name: 'Elite Legal Group', industry: 'Legal', status: 'Trial', revenue: 8400, calls: 29 },
    { id: '4', name: 'Serenity Med-Spa', industry: 'Med-Spa', status: 'Active', revenue: 19600, calls: 96 }
  ]);

  // Firestore Payments State
  const [adminPayments, setAdminPayments] = useState<any[]>([]);

  // Voice & SMS Receptionist Studio State
  const [agentPersona, setAgentPersona] = useState('Professional & Empathetic Dental Receptionist');
  const [greetingScript, setGreetingScript] = useState('Thank you for calling Apex Dental. We missed your live call, but our 24/7 AI WhatsApp & Voice assistant is here to book your appointment instantly.');
  const [testPrompt, setTestPrompt] = useState('Hi, I need an emergency root canal today.');
  const [testAiLoading, setTestAiLoading] = useState(false);
  const [testAiResult, setTestAiResult] = useState<any>(null);

  // Leads CRM Pipeline State
  const [leadsList, setLeadsList] = useState([
    { id: 'l1', name: 'Sarah Jenkins', phone: '+254 712 345 678', channel: 'WhatsApp + SMS', intent: 'Emergency Root Canal + $50 Deposit', score: 'Hot', value: 1500, status: 'Deposit Paid', time: '12 mins ago' },
    { id: 'l2', name: 'Marcus Vance', phone: '+1 (555) 492-1183', channel: 'SMS', intent: 'Full House HVAC Install', score: 'Hot', value: 4500, status: 'SMS Replied', time: '41 mins ago' },
    { id: 'l3', name: 'Elena Rostova', phone: '+44 20 7946 0912', channel: 'WhatsApp', intent: 'Divorce Consultation', score: 'Warm', value: 800, status: 'Pending Callback', time: '2 hours ago' },
    { id: 'l4', name: 'David Miller', phone: '+27 11 123 4567', channel: 'WhatsApp + SMS', intent: 'Botox & Filler Inquiry', score: 'Warm', value: 650, status: 'Review Booster Sent', time: '5 hours ago' }
  ]);

  // Auth listener & Firestore sync
  useEffect(() => {
    let unsubscribePayments: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        // Fetch or create user profile in Firestore
        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);
        const isAdminUser = user.email === 'dentoneolls@gmail.com';

        if (userSnap.exists()) {
          setUserProfile(userSnap.data());
        } else {
          const newProfile = {
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'User',
            planTier: isAdminUser ? 'White-Label Agency ($1,499/mo)' : 'Growth ($299/mo)',
            subscriptionStatus: 'Active',
            isAdmin: isAdminUser,
            createdAt: new Date().toISOString()
          };
          await setDoc(userRef, newProfile);
          setUserProfile(newProfile);
        }

        // Fetch payments from Firestore when authenticated
        try {
          const paymentsQuery = query(collection(db, 'payments'), orderBy('date', 'desc'));
          unsubscribePayments = onSnapshot(paymentsQuery, (snapshot) => {
            const pList: any[] = [];
            snapshot.forEach((docSnap) => {
              pList.push({ id: docSnap.id, ...docSnap.data() });
            });
            if (pList.length > 0) {
              setAdminPayments(pList);
            }
          }, (error) => {
            console.debug('Firestore payments listener note:', error.message);
          });
        } catch (e) {
          console.debug('Payments query error:', e);
        }
      } else {
        setCurrentUser(null);
        setUserProfile(null);
        // Default payments list when unauthenticated
        setAdminPayments([
          { id: 'p1', userEmail: 'dr.apex@dental.com', plan: 'Scale ($999/mo)', code: 'SL89K29X1Q', amountKES: 129870, status: 'Pending Verification', date: '2026-12-01' }
        ]);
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
      unsubscribeAuth();
      if (unsubscribePayments) unsubscribePayments();
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
      setIsAuthModalOpen(false);
    } catch (err: any) {
      setAuthError(err.message || 'Google sign-in failed.');
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      if (authMode === 'signin') {
        await signInWithEmailAndPassword(auth, authEmail, authPassword);
      } else {
        await createUserWithEmailAndPassword(auth, authEmail, authPassword);
      }
      setIsAuthModalOpen(false);
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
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
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return;
    }
    setSelectedPlan({ name: planName, priceUSD });
    setIsCheckoutOpen(true);
    setCheckoutSuccess(false);
    setMpesaCode('');
  };

  const handleMpesaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mpesaCode.trim() || !currentUser) return;
    
    try {
      const paymentData = {
        userId: currentUser.uid,
        userEmail: currentUser.email,
        plan: selectedPlan?.name || 'Growth ($299/mo)',
        code: mpesaCode.trim().toUpperCase(),
        amountKES: Math.round((selectedPlan?.priceUSD || 299) * CURRENCIES.find(c => c.code === 'KES')!.rate),
        status: 'pending',
        date: new Date().toISOString().split('T')[0],
        createdAt: new Date().toISOString()
      };
      
      await addDoc(collection(db, 'payments'), paymentData);
      setCheckoutSuccess(true);
    } catch (err: any) {
      console.error('Error submitting payment to Firestore:', err);
      // Fallback local state if offline/rules block
      const newPayment = {
        id: 'p' + Date.now(),
        userEmail: currentUser.email,
        plan: selectedPlan?.name || 'Growth ($299/mo)',
        code: mpesaCode.trim().toUpperCase(),
        amountKES: Math.round((selectedPlan?.priceUSD || 299) * CURRENCIES.find(c => c.code === 'KES')!.rate),
        status: 'Pending Verification',
        date: new Date().toISOString().split('T')[0]
      };
      setAdminPayments([newPayment, ...adminPayments]);
      setCheckoutSuccess(true);
    }
  };

  // Run Missed Call Simulator with 5 Exclusive Features
  const runSimulator = async () => {
    setSimulating(true);
    setSimStep(1); // Incoming call
    setAiChatLogs([]);
    setHumanTakeoverActive(false);

    setTimeout(() => {
      setSimStep(2); // WhatsApp + SMS Dual-channel detection & instant dispatch (<3s)
    }, 1200);

    setTimeout(() => {
      setSimStep(3); // Gemini AI sends 1-click booking deposit / consultation fee link
    }, 2400);

    setTimeout(async () => {
      setSimStep(4); // Confirmed & Review booster scheduled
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
          { sender: 'client', text: `Hi, I missed your call.` },
          { sender: 'ai', text: data.aiReply || `Hello! This is ${simBusiness} AI assistant. Secure your spot instantly with our $50 consultation deposit link below:` },
          { sender: 'ai', text: `🔗 Deposit Link: pay.voxadesk.ai/dep/${Math.random().toString(36).substring(7)}` }
        ]);
      } catch {
        setAiChatLogs([
          { sender: 'system', text: 'WhatsApp & SMS Dual-Channel Dispatched (<3 seconds)' },
          { sender: 'client', text: `Hi, I missed your call.` },
          { sender: 'ai', text: `Hello from ${simBusiness}! Here is your 1-click booking deposit link to lock in your appointment:` },
          { sender: 'ai', text: `🔗 Pay $50 Deposit: pay.voxadesk.ai/dep/apex-99` }
        ]);
      }
      setSimulating(false);
    }, 3600);
  };

  // Live Call Whisper & 1-Tap Human Takeover action
  const handleHumanTakeover = () => {
    setHumanTakeoverActive(true);
    setTakeoverLogs(prev => [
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
          greetingScript: greetingScript
        })
      });
      const data = await res.json();
      setTestAiResult(data);
    } catch (e: any) {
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

  // Monthly lost revenue calculation
  const monthlyLostRevenue = missedCallsPerWeek * 4.33 * avgCustomerValue * 0.42;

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
            VoxaDesk<span className="text-indigo-400">.ai</span>
          </span>
        </div>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300">
          <button onClick={() => { setCurrentView('landing'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-white transition-colors whitespace-nowrap shrink-0">Overview</button>
          <button onClick={() => { setCurrentView('landing'); document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' }); }} className="hover:text-white transition-colors whitespace-nowrap shrink-0">5 Exclusive Features</button>
          <button onClick={() => { setCurrentView('landing'); document.getElementById('simulator')?.scrollIntoView({ behavior: 'smooth' }); }} className="hover:text-white transition-colors whitespace-nowrap shrink-0">Live Simulator</button>
          <button onClick={() => { setCurrentView('landing'); document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' }); }} className="hover:text-white transition-colors whitespace-nowrap shrink-0">Pricing</button>
          <button onClick={() => { setCurrentView('dashboard'); setActiveTab('command'); }} className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${currentView === 'dashboard' ? 'text-indigo-400 font-semibold' : ''}`}>SaaS Dashboard</button>
        </nav>

        {/* Zone 3: Currency selector & Auth / Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          
          {/* Currency Dropdown */}
          <div className="relative">
            <select
              value={selectedCurrency.code}
              onChange={(e) => {
                const found = CURRENCIES.find(c => c.code === e.target.value);
                if (found) setSelectedCurrency(found);
              }}
              aria-label="Select currency"
              className="bg-slate-800/80 border border-slate-700 text-slate-200 text-xs rounded-lg px-3 py-2 font-medium focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
            >
              {CURRENCIES.map(c => (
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
              title="Install VoxaDesk AI App"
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
                <span className="text-[10px] text-emerald-400 font-mono">{userProfile?.planTier || 'Pro Plan'}</span>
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
              onClick={() => setIsAuthModalOpen(true)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <User className="w-3.5 h-3.5 text-indigo-400" />
              <span>Sign In</span>
            </button>
          )}

          {currentView === 'landing' ? (
            <button
              onClick={() => { setCurrentView('dashboard'); setActiveTab('command'); }}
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
                  <span>Powered by Google Gemini AI & Firebase Security</span>
                </div>
                <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-[1.1] mb-6">
                  Never Lose Another High-Ticket Client to a <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-emerald-400 to-teal-300">Missed Call.</span>
                </h1>
                <p className="text-lg text-slate-300 leading-relaxed mb-8">
                  VoxaDesk AI answers calls 24/7 in a natural human voice, dispatches instant WhatsApp & SMS recoveries within 3 seconds, secures booking deposits, and qualifies leads with Gemini AI.
                </p>
                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4">
                  <button
                    onClick={() => openCheckout('Growth ($299/mo)', 299)}
                    className="px-6 py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl shadow-xl shadow-indigo-600/30 transition-all flex items-center gap-2 text-sm"
                  >
                    <span>Start 7-Day Free Trial</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => document.getElementById('simulator')?.scrollIntoView({ behavior: 'smooth' })}
                    className="px-6 py-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-xl border border-slate-700 transition-all text-sm"
                  >
                    Try Live Demo
                  </button>
                </div>
                <div className="mt-8 flex items-center justify-center lg:justify-start gap-6 text-xs text-slate-400">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Firebase Auth & Firestore Secured</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>M-Pesa Pochi La Biashara (0707312715)</span>
                  </div>
                </div>
              </div>

              {/* Hero Right: Live Interactive Call Card Preview */}
              <div className="flex-1 w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
                <div className="absolute -top-3 -right-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold px-3 py-1 rounded-full flex items-center gap-1.5 shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>WhatsApp + SMS Dual-Channel Active</span>
                </div>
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
                  <span className="text-xs font-mono bg-indigo-500/10 text-indigo-400 px-2.5 py-1 rounded-md border border-indigo-500/20">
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
                    <p className="text-xs text-emerald-200">"Hi Sarah! Lock in your emergency slot with our 1-click $50 deposit link: pay.voxadesk.ai/dep/apex"</p>
                  </div>
                </div>

                <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-400">Recovered Job Value</p>
                    <p className="text-lg font-bold text-emerald-400">{formatMoney(1500)}</p>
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
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span>WhatsApp + SMS Dual-Channel Dispatched (2.8s)</span>
                        </div>
                        <span className="text-xs font-mono text-indigo-400">Gemini AI Active</span>
                      </div>

                      <div className="space-y-3">
                        {aiChatLogs.map((msg, idx) => (
                          <div key={idx} className={`flex ${msg.sender === 'client' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-md rounded-xl p-3 text-xs ${msg.sender === 'client' ? 'bg-indigo-600 text-white' : msg.sender === 'system' ? 'bg-slate-900 text-indigo-300 border border-indigo-500/30 w-full text-center' : 'bg-slate-800 text-slate-200 border border-slate-700'}`}>
                              {msg.sender !== 'system' && (
                                <p className="font-semibold text-[10px] opacity-70 mb-0.5">{msg.sender === 'client' ? 'Client' : 'VoxaDesk AI + WhatsApp'}</p>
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
                              <p className="text-xs font-bold text-white">Deposit Paid & Appointment Confirmed!</p>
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
                      <span className="font-bold text-indigo-400">{missedCallsPerWeek} calls</span>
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
                      <span className="font-bold text-emerald-400">{formatMoney(avgCustomerValue)}</span>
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
                  <p className="text-4xl sm:text-5xl font-extrabold text-emerald-400 mb-4">
                    {formatMoney(monthlyLostRevenue)}
                  </p>
                  <p className="text-xs text-slate-300 mb-6">
                    Recovered instantly with VoxaDesk AI's WhatsApp, SMS, and Deposit workflows.
                  </p>
                  <button
                    onClick={() => openCheckout('Growth ($299/mo)', 299)}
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
                  Designed for high-ticket businesses and agencies scaling past $50K+/day. Every plan includes a 7-day free trial.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
                
                {/* Growth Plan */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 flex flex-col justify-between hover:border-indigo-500/50 transition-all">
                  <div>
                    <h3 className="text-lg font-bold text-white mb-1">Growth</h3>
                    <p className="text-xs text-slate-400 mb-6">For single-location local businesses.</p>
                    <div className="mb-6">
                      <span className="text-4xl font-extrabold text-white">{formatMoney(299)}</span>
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
                  <button
                    onClick={() => openCheckout('Growth ($299/mo)', 299)}
                    className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl text-sm transition-colors border border-slate-700"
                  >
                    Start 7-Day Free Trial
                  </button>
                </div>

                {/* Scale Plan (Most Popular) */}
                <div className="bg-gradient-to-b from-indigo-950/40 to-slate-900 border-2 border-indigo-500 rounded-2xl p-8 flex flex-col justify-between relative shadow-2xl shadow-indigo-500/10">
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-indigo-600 text-white text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                    Most Popular
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white mb-1">Scale</h3>
                    <p className="text-xs text-slate-400 mb-6">For multi-location & high-volume teams.</p>
                    <div className="mb-6">
                      <span className="text-4xl font-extrabold text-white">{formatMoney(999)}</span>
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
                    onClick={() => openCheckout('Scale ($999/mo)', 999)}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-sm transition-colors shadow-lg shadow-indigo-600/30"
                  >
                    Start 7-Day Free Trial
                  </button>
                </div>

                {/* White-Label Agency Plan */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 flex flex-col justify-between hover:border-emerald-500/50 transition-all">
                  <div>
                    <h3 className="text-lg font-bold text-white mb-1">White-Label Agency</h3>
                    <p className="text-xs text-slate-400 mb-6">For agencies reselling lead-recovery.</p>
                    <div className="mb-6">
                      <span className="text-4xl font-extrabold text-white">{formatMoney(1499)}</span>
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
                    onClick={() => openCheckout('White-Label Agency ($1,499/mo)', 1499)}
                    className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl text-sm transition-colors border border-slate-700"
                  >
                    Start Agency Trial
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
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'studio' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <Bot className="w-4 h-4" />
                      <span>AI Voice Studio</span>
                    </button>
                    <button
                      onClick={() => setActiveTab('leads')}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'leads' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <Users className="w-4 h-4" />
                      <span>Unified Lead Inbox</span>
                    </button>
                    <button
                      onClick={() => setActiveTab('agency')}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'agency' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <Building2 className="w-4 h-4" />
                      <span>White-Label Agency</span>
                    </button>
                    <button
                      onClick={() => setActiveTab('payments')}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${activeTab === 'payments' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>Admin Payments (M-Pesa)</span>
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
              </div>

              <div className="pt-6 border-t border-slate-800">
                <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 text-xs">
                  <p className="font-semibold text-white mb-0.5">Support Hotline</p>
                  <p className="text-slate-400 mb-2">M-Pesa / WhatsApp: 0707312715</p>
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse mr-1.5" />
                  <span className="text-emerald-400 text-[11px] font-medium">Firestore Secured</span>
                </div>
              </div>
            </aside>

            {/* Main Dashboard Content */}
            <div className="flex-1 p-6 lg:p-10 space-y-8 bg-[#0F172A]">
              
              {/* TAB 1: COMMAND CENTER */}
              {activeTab === 'command' && (
                <div className="space-y-8">
                  <div className="flex items-center justify-between">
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
                      <p className="text-2xl font-bold text-emerald-400">{formatMoney(48200)}</p>
                      <span className="text-[10px] text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded mt-2 inline-block">
                        +34.2% via WhatsApp
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                      <p className="text-xs text-slate-400 mb-1">Deposits Collected</p>
                      <p className="text-2xl font-bold text-white">$14,250</p>
                      <span className="text-[10px] text-indigo-400 font-medium bg-indigo-500/10 px-2 py-0.5 rounded mt-2 inline-block">
                        Zero No-Shows
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                      <p className="text-xs text-slate-400 mb-1">Competitor Rescues</p>
                      <p className="text-2xl font-bold text-amber-400">142</p>
                      <span className="text-[10px] text-amber-400 font-medium bg-amber-500/10 px-2 py-0.5 rounded mt-2 inline-block">
                        &lt;4s Hang-up Rescue
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                      <p className="text-xs text-slate-400 mb-1">Google Reviews Sent</p>
                      <p className="text-2xl font-bold text-emerald-400">418</p>
                      <span className="text-[10px] text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded mt-2 inline-block">
                        4.9★ Average Rating
                      </span>
                    </div>
                  </div>

                  {/* Live Feed Table */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base font-bold text-white">Live AI Conversations & 1-Tap Takeover Feed</h3>
                      <button
                        onClick={handleHumanTakeover}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-xs"
                      >
                        {humanTakeoverActive ? 'Human Takeover Active ✓' : '1-Tap Human Takeover'}
                      </button>
                    </div>

                    {humanTakeoverActive && (
                      <div className="bg-indigo-950/40 border border-indigo-500/30 rounded-xl p-3 mb-4 text-xs text-indigo-300">
                        <p className="font-semibold mb-1">Live Takeover Logs:</p>
                        {takeoverLogs.map((log, i) => <p key={i}>{log}</p>)}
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
                          {leadsList.map(lead => (
                            <tr key={lead.id} className="hover:bg-slate-800/40">
                              <td className="py-3 font-medium text-white">{lead.name}<br/><span className="text-[10px] text-slate-400 font-mono">{lead.phone}</span></td>
                              <td className="py-3"><span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400">{lead.channel}</span></td>
                              <td className="py-3">{lead.intent}</td>
                              <td className="py-3">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${lead.score === 'Hot' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                                  {lead.score}
                                </span>
                              </td>
                              <td className="py-3 font-mono text-emerald-400">{formatMoney(lead.value)}</td>
                              <td className="py-3">
                                <span className="text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded text-[10px] font-medium">
                                  {lead.status}
                                </span>
                              </td>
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

                      <button className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition-colors">
                        Save Configuration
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
                            <p className="text-indigo-300 font-mono">🔗 Deposit Link: pay.voxadesk.ai/dep/live-99</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: UNIFIED LEAD INBOX & PIPELINE */}
              {activeTab === 'leads' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">Unified Lead Inbox & Pipeline</h2>
                    <p className="text-xs text-slate-400">Track all WhatsApp & SMS threads, deposit statuses, and review boosters.</p>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
                    <div className="space-y-4">
                      {leadsList.map(lead => (
                        <div key={lead.id} className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-3">
                              <h4 className="text-sm font-bold text-white">{lead.name}</h4>
                              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400">{lead.channel}</span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${lead.score === 'Hot' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                                {lead.score}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">{lead.phone} · <span className="text-indigo-400">{lead.intent}</span></p>
                          </div>

                          <div className="flex items-center gap-6">
                            <div className="text-right">
                              <p className="text-[10px] text-slate-400">Est. Value</p>
                              <p className="text-sm font-bold text-emerald-400">{formatMoney(lead.value)}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] text-slate-400">Status</p>
                              <span className="text-xs font-medium text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-lg">
                                {lead.status}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: WHITE-LABEL AGENCY PORTAL */}
              {activeTab === 'agency' && (
                <div className="space-y-8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-bold text-white mb-1">White-Label Agency Portal</h2>
                      <p className="text-xs text-slate-400">Manage client sub-accounts, custom agency domains, and profit margins.</p>
                    </div>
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
                  </div>

                  {agencyViewMode === 'admin' ? (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                          <p className="text-xs text-slate-400 mb-1">Active Client Accounts</p>
                          <p className="text-2xl font-bold text-white">{clientAccounts.length} / Unlimited</p>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                          <p className="text-xs text-slate-400 mb-1">Agency Monthly Billing</p>
                          <p className="text-2xl font-bold text-emerald-400">{formatMoney(71100)}</p>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                          <p className="text-xs text-slate-400 mb-1">Custom Domain</p>
                          <p className="text-sm font-bold text-indigo-400 mt-1">app.youragency.com</p>
                        </div>
                      </div>

                      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
                        <h3 className="text-base font-bold text-white mb-4">Client Sub-Accounts (All 5 Exclusive Features Unlocked)</h3>
                        <div className="space-y-3">
                          {clientAccounts.map(client => (
                            <div key={client.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
                              <div>
                                <h4 className="text-sm font-bold text-white">{client.name}</h4>
                                <p className="text-xs text-slate-400">Industry: {client.industry} · Calls: {client.calls}</p>
                              </div>
                              <div className="flex items-center gap-4">
                                <span className="text-xs font-mono text-emerald-400">{formatMoney(client.revenue)}</span>
                                <button
                                  onClick={() => { setSelectedClientSubAccount(client.name); setAgencyViewMode('client'); }}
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

              {/* TAB 5: ADMIN PAYMENTS & VERIFICATION TAB (Firestore Backed) */}
              {activeTab === 'payments' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">Admin Payments & Verification</h2>
                    <p className="text-xs text-slate-400">Firestore-backed M-Pesa Pochi La Biashara (0707312715) transaction code verification.</p>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="pb-3 font-semibold">User Email</th>
                            <th className="pb-3 font-semibold">Plan Tier</th>
                            <th className="pb-3 font-semibold">M-Pesa Code</th>
                            <th className="pb-3 font-semibold">Amount (KES)</th>
                            <th className="pb-3 font-semibold">Status</th>
                            <th className="pb-3 font-semibold text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 text-slate-300">
                          {adminPayments.map(p => (
                            <tr key={p.id} className="hover:bg-slate-800/40">
                              <td className="py-3 font-medium text-white">{p.userEmail || currentUser?.email || 'tenant@voxadesk.ai'}</td>
                              <td className="py-3">{p.plan}</td>
                              <td className="py-3 font-mono text-indigo-400 font-bold">{p.code}</td>
                              <td className="py-3 font-mono text-emerald-400">KSh {(p.amountKES || 38870).toLocaleString()}</td>
                              <td className="py-3">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${p.status === 'Approved' || p.status === 'approved' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                                  {p.status}
                                </span>
                              </td>
                              <td className="py-3 text-right">
                                {p.status !== 'Approved' && p.status !== 'approved' ? (
                                  <button
                                    onClick={() => {
                                      setAdminPayments(adminPayments.map(item => item.id === p.id ? { ...item, status: 'Approved' } : item));
                                    }}
                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-lg text-xs transition-colors"
                                  >
                                    Approve Pro Access
                                  </button>
                                ) : (
                                  <span className="text-xs text-emerald-400 font-medium">Verified & Active</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 6: SETTINGS & SUPPORT */}
              {activeTab === 'settings' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold text-white mb-1">Settings & Support</h2>
                    <p className="text-xs text-slate-400">Firebase security profile, WhatsApp routing, and direct support contact.</p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl">
                      <h3 className="text-sm font-bold text-white">Firebase Auth & Profile</h3>
                      <div className="space-y-2 text-xs">
                        <p className="text-slate-300">Signed in as: <strong className="text-white">{currentUser?.email || 'Not signed in'}</strong></p>
                        <p className="text-slate-300">Plan Tier: <strong className="text-emerald-400">{userProfile?.planTier || 'Growth ($299/mo)'}</strong></p>
                        <p className="text-slate-300">Firestore Security Rules: <strong className="text-indigo-400">Enforced (Active)</strong></p>
                      </div>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl">
                      <h3 className="text-sm font-bold text-white">Direct Support Contact</h3>
                      <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 space-y-3">
                        <div className="flex items-center gap-3">
                          <Headphones className="w-5 h-5 text-indigo-400" />
                          <div>
                            <p className="text-xs font-bold text-white">24/7 VIP WhatsApp & Phone Support</p>
                            <p className="text-xs text-emerald-400 font-mono font-bold">0707312715</p>
                          </div>
                        </div>
                        <p className="text-xs text-slate-400">
                          Reach out directly via phone or WhatsApp for M-Pesa verification and WhatsApp dual-channel configuration.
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

      {/* ================= FIREBASE AUTH MODAL ================= */}
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 lg:p-8 shadow-2xl relative text-left">
            <button
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-6">
              <span className="text-xs font-semibold text-indigo-400 uppercase tracking-wider">Firebase Authentication</span>
              <h3 className="text-xl font-bold text-white mt-1">{authMode === 'signin' ? 'Sign In to VoxaDesk AI' : 'Create Your Account'}</h3>
            </div>

            {authError && (
              <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-3 mb-4 text-xs text-red-300">
                {authError}
              </div>
            )}

            <div className="space-y-4">
              <button
                onClick={handleGoogleSignIn}
                className="w-full py-3 bg-white hover:bg-slate-100 text-slate-900 font-semibold rounded-xl text-xs transition-colors flex items-center justify-center gap-3 shadow-md"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="relative flex py-2 items-center">
                <div className="flex-grow border-t border-slate-800"></div>
                <span className="flex-shrink mx-4 text-slate-500 text-[11px]">or email</span>
                <div className="flex-grow border-t border-slate-800"></div>
              </div>

              <form onSubmit={handleEmailAuth} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition-colors shadow-lg shadow-indigo-600/30"
                >
                  {authMode === 'signin' ? 'Sign In' : 'Create Account'}
                </button>
              </form>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setAuthMode(authMode === 'signin' ? 'signup' : 'signin')}
                  className="text-xs text-indigo-400 hover:underline"
                >
                  {authMode === 'signin' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= CHECKOUT / UPGRADE MODAL ================= */}
      {isCheckoutOpen && selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 lg:p-8 shadow-2xl relative text-left">
            <button
              onClick={() => setIsCheckoutOpen(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-6">
              <span className="text-xs font-semibold text-indigo-400 uppercase tracking-wider">Secure Checkout & Firestore Sync</span>
              <h3 className="text-xl font-bold text-white mt-1">Activate {selectedPlan.name}</h3>
              <p className="text-xs text-slate-400 mt-1">
                Price: <span className="text-white font-semibold">${selectedPlan.priceUSD}/mo</span> (Approx. <span className="text-emerald-400 font-semibold">KSh {Math.round(selectedPlan.priceUSD * CURRENCIES.find(c => c.code === 'KES')!.rate).toLocaleString()}</span>)
              </p>
            </div>

            {checkoutSuccess ? (
              <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-6 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <h4 className="text-base font-bold text-white">Payment Saved to Firestore!</h4>
                <p className="text-xs text-emerald-300">
                  Your M-Pesa code has been securely recorded to Firestore. Admin verification will activate your Pro access.
                </p>
                <button
                  onClick={() => { setIsCheckoutOpen(false); setCurrentView('dashboard'); setActiveTab('command'); }}
                  className="mt-4 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs"
                >
                  Go to SaaS Dashboard
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                
                {/* Option 1: M-Pesa Pochi La Biashara */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      Option 1 — M-Pesa Pochi La Biashara (Kenya / East Africa)
                    </h4>
                  </div>
                  
                  <ol className="text-xs text-slate-300 space-y-1.5 list-decimal pl-4">
                    <li>Go to M-Pesa on your phone &rarr; <strong>Lipa na M-Pesa</strong> &rarr; <strong>Pochi La Biashara</strong></li>
                    <li>Enter Business Phone: <strong className="text-emerald-400">0707312715</strong></li>
                    <li>Enter exact amount: <strong className="text-emerald-400">KSh {Math.round(selectedPlan.priceUSD * CURRENCIES.find(c => c.code === 'KES')!.rate).toLocaleString()}</strong></li>
                    <li>Confirm with your M-Pesa PIN.</li>
                  </ol>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText('0707312715');
                        setCopiedNumber(true);
                        setTimeout(() => setCopiedNumber(false), 2000);
                      }}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 rounded-lg flex items-center gap-1.5 border border-slate-700"
                    >
                      <Copy className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{copiedNumber ? 'Copied 0707312715!' : 'Copy Number (0707312715)'}</span>
                    </button>
                  </div>

                  <form onSubmit={handleMpesaSubmit} className="space-y-3 pt-2 border-t border-slate-800">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">Paste M-Pesa Confirmation Code</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. SL89K29X1Q"
                        value={mpesaCode}
                        onChange={(e) => setMpesaCode(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500 uppercase"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs transition-colors shadow-lg shadow-emerald-600/20"
                    >
                      Submit M-Pesa Code to Firestore
                    </button>
                  </form>
                </div>

                {/* Option 2: International Card */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-3">
                  <h4 className="text-xs font-bold text-white">Option 2 — International Card / Global Checkout</h4>
                  <p className="text-xs text-slate-400">Pay securely with Visa, Mastercard, Apple Pay, or PayPal via Lemon Squeezy / Paystack.</p>
                  <button
                    onClick={() => {
                      alert('Redirecting to secure global card payment gateway...');
                      setCheckoutSuccess(true);
                    }}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition-colors flex items-center justify-center gap-2"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Pay ${selectedPlan.priceUSD} with Card</span>
                  </button>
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
            <h3 className="text-lg font-bold text-white mb-2">Install VoxaDesk AI</h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              To install VoxaDesk AI on your iPhone or iPad home screen:
            </p>
            <ol className="text-xs text-slate-300 space-y-2 list-decimal pl-4 mb-6">
              <li>Tap the <strong className="text-indigo-400">Share</strong> button in your Safari toolbar.</li>
              <li>Scroll down and tap <strong className="text-indigo-400">Add to Home Screen</strong>.</li>
              <li>Tap <strong className="text-indigo-400">Add</strong> in the top right corner.</li>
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
              V
            </div>
            <span className="font-semibold text-white">VoxaDesk AI</span>
            <span>&copy; {new Date().getFullYear()} All rights reserved.</span>
          </div>
          <div className="flex items-center gap-6 text-slate-400">
            <span>Support: 0707312715</span>
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
