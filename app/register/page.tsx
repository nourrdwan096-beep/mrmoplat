'use client';

import React, { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { secureRandomInt } from '@/lib/cryptoRandom';
import { 
  registerStudentAction, 
  checkDeviceStatusAction, 
  checkStudentContactAction,
  verifyOtpAction 
} from '@/app/actions/studentActions';
import { 
  getStrictDeviceFingerprint, 
  getStrictDeviceIdentity,
  getDeviceContextPayload,
  computeHardwareSignature,
  lockDevicePermanently,
  clearDeviceLock
} from '@/lib/deviceSecurity';
import { useAuth } from '@/context/AuthContext';
import FormalTermsDocument from '@/components/FormalTermsDocument';
import PWAInstallButton from '@/components/PWAInstallButton';
import { PLATFORM_TERMS_VERSION } from '@/lib/policiesData';
import {
  savePendingPushToken,
  getSavedPendingPushToken,
  requestPendingStudentPushPermission,
  needsIosHomeScreenInstallForPush,
} from '@/lib/notificationsService';
import { 
  ShieldCheck, 
  User, 
  Phone, 
  Mail, 
  Lock, 
  Camera, 
  CheckCircle2, 
  AlertTriangle, 
  ArrowRight, 
  ArrowLeft, 
  RefreshCw,
  Info,
  ShieldAlert,
  Edit3,
  Clock,
  Sparkles,
  KeyRound,
  ExternalLink,
  Smartphone,
  Check,
  XCircle,
  HelpCircle,
  Radio,
  LogOut,
  GraduationCap,
  RotateCcw,
  Eye,
  EyeOff,
  Bell
} from 'lucide-react';
import { 
  normalizeEasternArabicDigits, 
  cleanEgyptianPhone, 
  cleanArabicText, 
  validateEgyptianPhone, 
  validateArabicName 
} from '@/lib/utils';

interface SafeDeviceAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  parentPhone?: string | null;
  stage?: string;
  grade?: number;
  educationType?: string;
  status: 'pending_review' | 'active' | 'rejected' | 'banned';
  needsOtpActivation?: boolean;
  otp_verified?: boolean;
  createdAt?: string;
  banReason?: string | null;
  rejectionReason?: string | null;
}

interface DeviceStatusInfo {
  isRegistered: boolean;
  isBanned: boolean;
  canRegisterNew: boolean;
  blockReason?: 'DEVICE_BANNED' | 'PENDING_ACCOUNT_EXISTS' | null;
  hasApprovedAccounts?: boolean;
  approvedAccounts?: SafeDeviceAccount[];
  pendingAccount?: SafeDeviceAccount | null;
  student?: SafeDeviceAccount | null;
  reason?: string | null;
}

export default function RegisterPage() {
  const router = useRouter();
  const { currentUser, logout } = useAuth();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const [step, setStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingDevice, setIsCheckingDevice] = useState(true);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusInfo | null>(null);
  const [showNewAccountForm, setShowNewAccountForm] = useState(false);
  const [fingerprint, setFingerprint] = useState<string>('');
  const [deviceSerial, setDeviceSerial] = useState<string>('');
  const [candidateFingerprints, setCandidateFingerprints] = useState<string[]>([]);
  const [hardwareSignature, setHardwareSignature] = useState<string>('');
  const [pendingPushToken, setPendingPushToken] = useState<string>('');
  const [pendingPushState, setPendingPushState] = useState<'idle' | 'loading' | 'active' | 'denied'>('idle');
  const [pendingPushNote, setPendingPushNote] = useState<string>('');

  // OTP Verification state for students accepted with OTP
  const [otpInput, setOtpInput] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpSuccess, setOtpSuccess] = useState(false);

  // Form States
  const [policiesAccepted, setPoliciesAccepted] = useState(false);
  
  const [formData, setFormData] = useState({
    firstName: '',
    secondName: '',
    thirdName: '',
    lastName: '',
    phone: '',
    parentPhone: '',
    stage: '',
    educationType: '',
    grade: '',
    email: '',
    password: '',
    confirmPassword: '',
    captchaCode: '',
  });

  const [generatedCaptcha, setGeneratedCaptcha] = useState(() => secureRandomInt(1000, 9999).toString());
  const [hpSite, setHpSite] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Initialize strict hardware identity and check device registration status on mount
  useEffect(() => {
    let isCancelled = false;

    const initSecurity = async () => {
      setIsCheckingDevice(true);
      try {
        const [identity, hwSig] = await Promise.all([
          getStrictDeviceIdentity(),
          computeHardwareSignature().catch(() => ''),
        ]);
        if (isCancelled) return;
        setFingerprint(identity.primaryFingerprint);
        if (identity.deviceSerial) setDeviceSerial(identity.deviceSerial);
        setCandidateFingerprints(identity.candidateFingerprints);
        if (hwSig) setHardwareSignature(hwSig);

        let storedEmail = identity.storedStudent?.email;
        let storedPhone = identity.storedStudent?.phone;

        if (typeof window !== 'undefined') {
          storedEmail = storedEmail || localStorage.getItem('mr_student_email') || undefined;
          storedPhone = storedPhone || localStorage.getItem('mr_student_phone') || undefined;
        }

        if (currentUser && currentUser.role === 'student') {
          storedEmail = storedEmail || currentUser.email;
          storedPhone = storedPhone || currentUser.phone;
        }

        const res = await checkDeviceStatusAction(
          identity.primaryFingerprint,
          storedEmail,
          storedPhone,
          identity.candidateFingerprints,
          identity.studentId
        );
        if (isCancelled) return;

        const incomingToken = (res as any).pendingPushToken ? String((res as any).pendingPushToken) : '';
        if (incomingToken) {
          setPendingPushToken(incomingToken);
          savePendingPushToken(incomingToken);
        } else {
          const savedTok = getSavedPendingPushToken();
          if (savedTok) setPendingPushToken(savedTok);
        }

        if (res.isBanned || !res.canRegisterNew || res.hasApprovedAccounts || res.isRegistered) {
          setDeviceStatus(res as DeviceStatusInfo);
        } else {
          setDeviceStatus(null);
          if (identity.isLocallyLocked) {
            await clearDeviceLock();
          }
        }
      } catch (err) {
        console.error('Device verification error:', err);
        setDeviceStatus(null);
      } finally {
        if (!isCancelled) {
          setIsCheckingDevice(false);
        }
      }
    };

    initSecurity();

    return () => {
      isCancelled = true;
    };
  }, [currentUser]);

  const refreshDeviceStatus = async () => {
    setIsCheckingDevice(true);
    try {
      const [identity, hwSig] = await Promise.all([
        getStrictDeviceIdentity(),
        computeHardwareSignature().catch(() => ''),
      ]);
      setFingerprint(identity.primaryFingerprint);
      if (identity.deviceSerial) setDeviceSerial(identity.deviceSerial);
      setCandidateFingerprints(identity.candidateFingerprints);
      if (hwSig) setHardwareSignature(hwSig);

      let storedEmail = identity.storedStudent?.email;
      let storedPhone = identity.storedStudent?.phone;

      if (currentUser && currentUser.role === 'student') {
        storedEmail = storedEmail || currentUser.email;
        storedPhone = storedPhone || currentUser.phone;
      }

      const res = await checkDeviceStatusAction(
        identity.primaryFingerprint,
        storedEmail,
        storedPhone,
        identity.candidateFingerprints,
        identity.studentId
      );

      const incomingToken = (res as any).pendingPushToken ? String((res as any).pendingPushToken) : '';
      if (incomingToken) {
        setPendingPushToken(incomingToken);
        savePendingPushToken(incomingToken);
      }

      if (res.isBanned || !res.canRegisterNew || res.hasApprovedAccounts || res.isRegistered) {
        setDeviceStatus(res as DeviceStatusInfo);
        if (!res.canRegisterNew || res.isBanned) {
          setShowNewAccountForm(false);
        }
      } else {
        setDeviceStatus(null);
        if (identity.isLocallyLocked) {
          await clearDeviceLock();
        }
      }
    } catch (err) {
      console.error('Refresh status error:', err);
      setDeviceStatus(null);
    } finally {
      setIsCheckingDevice(false);
    }
  };

  const handleVerifyOtpFromScreen = async (explicitStudentId?: string) => {
    const targetStudentId =
      explicitStudentId ||
      deviceStatus?.pendingAccount?.id ||
      deviceStatus?.approvedAccounts?.find((a) => a.needsOtpActivation)?.id ||
      deviceStatus?.student?.id;

    if (!targetStudentId) return;
    if (!otpInput || otpInput.trim().length !== 4) {
      setOtpError('يرجى إدخال رمز التحقق المكون من 4 أرقام');
      return;
    }

    setIsVerifyingOtp(true);
    setOtpError('');

    try {
      const res = await verifyOtpAction(targetStudentId, otpInput.trim());
      if (res.success) {
        setOtpSuccess(true);
        setTimeout(() => {
          router.push('/login?activated=true');
        }, 1500);
      } else {
        setOtpError(res.message || 'رمز التحقق غير صحيح، يرجى التأكد وإعادة المحاولة');
      }
    } catch {
      setOtpError('حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleEnablePendingPush = async () => {
    const tokenToUse = pendingPushToken || getSavedPendingPushToken();
    if (!tokenToUse) return;
    setPendingPushState('loading');
    setPendingPushNote('');
    const result = await requestPendingStudentPushPermission(tokenToUse);
    if (result.granted && result.synced) {
      setPendingPushState('active');
      setPendingPushNote(
        result.sent > 0
          ? 'تم تفعيل إشعارات الخلفية وإرسال رسالة تأكيد لجهازك! سيصلك إشعار قبول حسابك فور موافقة المعلم حتى عند إغلاق التطبيق.'
          : 'تم ربط جهازك بإشعارات الخلفية بنجاح! سيصلك إشعار قبول حسابك فور موافقة المعلم.'
      );
    } else if (result.granted) {
      setPendingPushState('idle');
      setPendingPushNote('تم منح الإذن؛ ثبّت التطبيق بالأسفل لتفعيل استقبال الإشعارات حتى أثناء إغلاق المتصفح.');
    } else {
      setPendingPushState('denied');
      setPendingPushNote(
        needsIosHomeScreenInstallForPush()
          ? 'على الآيفون يرجى إضافة التطبيق للشاشة الرئيسية عبر زر المشاركة (Share) أولاً ثم تفعيل الإشعارات.'
          : 'لم يتم منح إذن الإشعارات من المتصفح؛ فعّل الإذن من أيقونة القفل بجانب شريط العنوان.'
      );
    }
  };

  const generateNewCaptcha = useCallback(() => {
    const code = secureRandomInt(1000, 9999).toString();
    setGeneratedCaptcha(code);
    setFormData(prev => ({ ...prev, captchaCode: '' }));
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    let cleanVal = value;

    if (name === 'phone' || name === 'parentPhone') {
      cleanVal = cleanEgyptianPhone(value);
    } else if (name === 'email') {
      cleanVal = normalizeEasternArabicDigits(value).trim().toLowerCase();
    } else if (name === 'captchaCode') {
      cleanVal = normalizeEasternArabicDigits(value).trim();
    } else if (name === 'firstName' || name === 'secondName' || name === 'thirdName' || name === 'lastName') {
      cleanVal = cleanArabicText(value, true);
    }
    
    setFormData(prev => {
      const updated = { ...prev, [name]: cleanVal };
      if (name === 'stage') {
        updated.educationType = '';
      }
      return updated;
    });

    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const detectCarrier = (phone: string) => {
    const cleaned = cleanEgyptianPhone(phone);
    if (cleaned.startsWith('010')) return 'فودافون (Vodafone)';
    if (cleaned.startsWith('011')) return 'اتصالات (Etisalat e&)';
    if (cleaned.startsWith('012')) return 'أورنچ (Orange)';
    if (cleaned.startsWith('015')) return 'وي (WE)';
    return '';
  };

  const validateStep = () => {
    const newErrors: Record<string, string> = {};

    if (step === 1) {
      if (!validateArabicName(formData.firstName)) newErrors.firstName = 'يرجى إدخال الاسم الأول بحروف عربية صحيحة';
      if (!validateArabicName(formData.secondName)) newErrors.secondName = 'يرجى إدخال الاسم الثاني بحروف عربية صحيحة';
      if (!validateArabicName(formData.thirdName)) newErrors.thirdName = 'يرجى إدخال الاسم الثالث بحروف عربية صحيحة';
      if (!validateArabicName(formData.lastName)) newErrors.lastName = 'يرجى إدخال الاسم الأخير بحروف عربية صحيحة';
      
      if (!validateEgyptianPhone(formData.phone)) newErrors.phone = 'يرجى إدخال رقم هاتف مصري صحيح (11 رقماً يبدأ بـ 010 أو 011 أو 012 أو 015)';
      if (!validateEgyptianPhone(formData.parentPhone)) newErrors.parentPhone = 'يرجى إدخال رقم هاتف ولي الأمر بشكل صحيح (11 رقماً)';
      if (formData.phone && formData.phone === formData.parentPhone) newErrors.parentPhone = 'يجب أن يكون رقم ولي الأمر مختلفاً عن رقم الطالب';
      if (!formData.stage) newErrors.stage = 'يرجى اختيار المرحلة';
      if (!formData.educationType) newErrors.educationType = 'يرجى اختيار نوع التعليم';
      if (!formData.grade) newErrors.grade = 'يرجى اختيار الصف الدراسي';
    }

    if (step === 2) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) newErrors.email = 'البريد الإلكتروني غير صحيح';
      if (formData.password.length < 8) newErrors.password = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل';
      if (formData.password !== formData.confirmPassword) newErrors.confirmPassword = 'كلمات المرور غير متطابقة';
    }

    if (step === 3) {
      const cleanCaptchaInput = normalizeEasternArabicDigits(formData.captchaCode).trim();
      if (cleanCaptchaInput !== generatedCaptcha) {
        newErrors.captchaCode = 'الرمز غير صحيح، يرجى كتابة الأرقام الظاهرة بدقة';
        generateNewCaptcha();
      }
    }

    if (step === 4) {
      if (!photoPreview) newErrors.photo = 'يرجى التقاط أو رفع صورة شخصية واضحة وحقيقية للتأكيد';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const [isCheckingContact, setIsCheckingContact] = useState(false);

  const handleNext = async () => {
    if (step === 0 && !policiesAccepted) return;
    if (!validateStep()) return;

    // Early duplicate check on Step 1 (Phone)
    if (step === 1 && formData.phone) {
      setIsCheckingContact(true);
      try {
        const contactCheck = await checkStudentContactAction(formData.phone, undefined, fingerprint);
        if (contactCheck.exists) {
          if (contactCheck.isStaff) {
            setErrors(prev => ({ ...prev, phone: contactCheck.message || 'هذا الرقم مسجل بحساب إداري بالمنصة.' }));
            setIsCheckingContact(false);
            return;
          }
          if (contactCheck.student) {
            setErrors(prev => ({ 
              ...prev, 
              phone: `رقم الهاتف مسجل بالفعل بالمنصة باسم (${contactCheck.student.fullName}). إذا كان هذا حسابك، يرجى الانتقال لصفحة تسجيل الدخول.` 
            }));
            setIsCheckingContact(false);
            return;
          }
        }
      } catch (err) {
        console.error('Contact check error:', err);
      } finally {
        setIsCheckingContact(false);
      }
    }

    // Early duplicate check on Step 2 (Email)
    if (step === 2 && formData.email) {
      setIsCheckingContact(true);
      try {
        const contactCheck = await checkStudentContactAction(undefined, formData.email, fingerprint);
        if (contactCheck.exists) {
          if (contactCheck.isStaff) {
            setErrors(prev => ({ ...prev, email: contactCheck.message || 'هذا البريد مسجل بحساب إداري بالمنصة.' }));
            setIsCheckingContact(false);
            return;
          }
          if (contactCheck.student) {
            setErrors(prev => ({ 
              ...prev, 
              email: `البريد الإلكتروني مسجل بالفعل باسم (${contactCheck.student.fullName}). يرجى تسجيل الدخول بحسابك.` 
            }));
            setIsCheckingContact(false);
            return;
          }
        }
      } catch (err) {
        console.error('Contact check error:', err);
      } finally {
        setIsCheckingContact(false);
      }
    }

    setStep(prev => prev + 1);
  };

  const handlePrev = () => {
    setStep(prev => Math.max(0, prev - 1));
  };

  const compressImageToDataUrl = (file: File, maxDim = 640, quality = 0.85): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new window.Image();
        img.onerror = reject;
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(reader.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 20 * 1024 * 1024) {
        setErrors(prev => ({ ...prev, photo: 'حجم الصورة كبير جداً، يرجى اختيار صورة أقل من 20 ميجابايت' }));
        return;
      }
      try {
        const compressed = await compressImageToDataUrl(file, 480, 0.75);
        setPhotoPreview(compressed);
        if (errors.photo) setErrors(prev => ({ ...prev, photo: '' }));
      } catch {
        const reader = new FileReader();
        reader.onloadend = () => {
          setPhotoPreview(reader.result as string);
          if (errors.photo) setErrors(prev => ({ ...prev, photo: '' }));
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleSubmitFinal = async () => {
    setIsSubmitting(true);
    setSubmitError(null);

    let fp = fingerprint;
    let candidates = candidateFingerprints;
    let hwSig = hardwareSignature;
    let serial = deviceSerial;
    let deviceInfoPayload: Awaited<ReturnType<typeof getDeviceContextPayload>> | undefined;
    try {
      const [identity, computedSig, ctxPayload] = await Promise.all([
        getStrictDeviceIdentity(),
        computeHardwareSignature().catch(() => ''),
        getDeviceContextPayload().catch(() => undefined),
      ]);
      fp = identity.primaryFingerprint;
      candidates = identity.candidateFingerprints;
      serial = ctxPayload?.deviceSerial || identity.deviceSerial || serial;
      deviceInfoPayload = ctxPayload;
      if (computedSig) {
        hwSig = computedSig;
        setHardwareSignature(computedSig);
      }
      if (serial) setDeviceSerial(serial);
      setFingerprint(fp);
      setCandidateFingerprints(candidates);
    } catch {
      // fallback
    }

    const fullName = `${formData.firstName} ${formData.secondName} ${formData.thirdName} ${formData.lastName}`.trim();

    let powProof: { token: string; solutionNonce: string } | null = null;
    try {
      const { solveInvisiblePow } = await import('@/lib/powClient');
      powProof = await solveInvisiblePow('register');
    } catch {}

    try {
      const result = await registerStudentAction({
        ...formData,
        fullName,
        avatarUrl: photoPreview,
        deviceFingerprint: fp,
        deviceSerial: serial,
        deviceInfo: deviceInfoPayload,
        candidateFingerprints: candidates,
        hardwareSignature: hwSig,
        hpField: hpSite,
        powProof,
        termsAccepted: true,
        termsVersion: PLATFORM_TERMS_VERSION,
      });

      if (result.success) {
        if ((result as any).pendingPushToken) {
          const tok = String((result as any).pendingPushToken);
          setPendingPushToken(tok);
          savePendingPushToken(tok);
        }
        if ((result as any).deviceSerial) {
          setDeviceSerial(String((result as any).deviceSerial));
        }
        const studentRecord = {
          id: result.studentId || '',
          fullName,
          email: formData.email,
          phone: formData.phone,
          parentPhone: formData.parentPhone,
          stage: formData.stage,
          grade: Number(formData.grade),
          educationType: formData.educationType,
          status: 'pending_review' as const,
          createdAt: new Date().toISOString()
        };

        if (typeof window !== 'undefined') {
          sessionStorage.setItem('radwan_registered_student', JSON.stringify(studentRecord));
        }

        // Re-sync device status in background so going back enforces the pending lock cleanly
        setDeviceStatus((prev) => ({
          isBanned: false,
          isRegistered: true,
          canRegisterNew: false,
          blockReason: 'PENDING_ACCOUNT_EXISTS',
          hasApprovedAccounts: prev?.hasApprovedAccounts || false,
          approvedAccounts: prev?.approvedAccounts || [],
          pendingAccount: {
            id: result.studentId || '',
            fullName,
            email: formData.email,
            phone: formData.phone,
            stage: formData.stage,
            grade: Number(formData.grade),
            educationType: formData.educationType,
            status: 'pending_review',
            createdAt: new Date().toISOString(),
          },
          student: studentRecord,
        }));
        setShowNewAccountForm(false);

        setStep(6);
      } else {
        setSubmitError(result.error || 'حدث خطأ أثناء إرسال طلبك، يرجى المحاولة لاحقاً');
        if ((result as any).isBanned) {
          try {
            localStorage.setItem('mr_device_banned', 'true');
            window.dispatchEvent(new CustomEvent('mr_device_banned_event', { detail: { reason: result.error } }));
          } catch {}
        }
        if (
          (result as any).isPendingDeviceLock ||
          (result.error && (result.error.includes('محظور') || result.error.includes('حظر') || result.error.includes('قيد المراجعة')))
        ) {
          await refreshDeviceStatus();
        }
      }
    } catch (err: any) {
      setSubmitError(err.message || 'تعذر الاتصال بالخادم، لم يتم حفظ الطلب. يرجى التأكد من اتصال الإنترنت وإعادة المحاولة.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!mounted || isCheckingDevice) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-center text-white selection:bg-emerald-500">
        <div className="relative w-20 h-20 mb-6">
          <div className="absolute inset-0 border-4 border-emerald-500/20 rounded-full animate-ping" />
          <div className="w-20 h-20 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin flex items-center justify-center">
            <ShieldCheck className="w-8 h-8 text-emerald-400" />
          </div>
        </div>
        <h2 className="text-xl font-black text-white mb-2">جاري فحص حالة وأمان جهازك بالمنصة...</h2>
        <p className="text-slate-400 text-sm font-bold">التحقق من بصمة الجهاز وقاعدة البيانات المؤمنة</p>
      </div>
    );
  }

  // ==========================================
  // DEVICE GATE SCREENS:
  // 1) Banned Device (Strict Block)
  // 2) Pending Review Account Exists (Hard Lock until reviewed)
  // 3) Approved Account(s) Found (Remind + Allow Login OR New Registration)
  // ==========================================
  const isDeviceGateVisible =
    step !== 6 &&
    deviceStatus &&
    (deviceStatus.isBanned ||
      deviceStatus.blockReason === 'PENDING_ACCOUNT_EXISTS' ||
      (!deviceStatus.canRegisterNew) ||
      (deviceStatus.hasApprovedAccounts && !showNewAccountForm));

  if (isDeviceGateVisible && deviceStatus) {
    const isBanned = Boolean(deviceStatus.isBanned);
    const pendingStudent = deviceStatus.pendingAccount || null;
    const isPendingLocked = !isBanned && (deviceStatus.blockReason === 'PENDING_ACCOUNT_EXISTS' || !deviceStatus.canRegisterNew);
    const approvedAccounts = deviceStatus.approvedAccounts || [];
    const primaryApproved = approvedAccounts[0] || null;
    const isApprovedReminderOnly = !isBanned && !isPendingLocked && approvedAccounts.length > 0;
    const otpTargetAccount =
      pendingStudent?.needsOtpActivation
        ? pendingStudent
        : approvedAccounts.find((a) => a.needsOtpActivation) || null;

    return (
      <div className="min-h-screen bg-slate-950 flex flex-col justify-between p-4 sm:p-8 text-white relative overflow-hidden">
        {/* Ambient Glows */}
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-emerald-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-violet-600/15 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-2xl w-full mx-auto my-auto relative z-10 py-8">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl relative overflow-hidden mb-6">
            {/* Top Status Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6 border-b border-slate-800 pb-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-emerald-500/5 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-xl font-black text-white">حالة تسجيل هذا الجهاز</h1>
                  <p className="text-xs text-slate-400 font-bold mt-0.5">
                    السيريال الموثق:{' '}
                    <span className="font-mono text-emerald-400" dir="ltr">
                      {deviceSerial || (fingerprint ? `${fingerprint.substring(0, 14)}...` : 'موثق')}
                    </span>
                  </p>
                </div>
              </div>

              {isBanned && (
                <span className="px-3.5 py-1.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-400 text-xs font-black flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" /> جهاز محظور
                </span>
              )}

              {isPendingLocked && (
                <span className="px-3.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 text-xs font-black flex items-center gap-1.5">
                  <Clock className="w-4 h-4 animate-spin" /> قيد المراجعة والتدقيق
                </span>
              )}

              {isApprovedReminderOnly && (
                <span className="px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-xs font-black flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> تم التعرف على حساب معتمد
                </span>
              )}
            </div>

            {/* 1. BANNED SCREEN */}
            {isBanned && (
              <div className="space-y-6">
                <div className="p-5 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-right">
                  <div className="flex items-center gap-2.5 text-rose-400 font-black text-lg mb-2">
                    <ShieldAlert className="w-6 h-6 shrink-0" />
                    <span>تم حظر هذا الجهاز من التسجيل أو الدخول</span>
                  </div>
                  <p className="text-slate-300 text-sm font-bold leading-relaxed">
                    تم حظر الجهاز نهائياً من قبل إدارة المنصة وفقاً لشروط السياسات والاستخدام المعتمدة لمنع الحسابات الوهمية ومحاولات التسريب.
                    {deviceStatus.reason && (
                      <span className="block mt-2 text-rose-300">السبب المسجل: {deviceStatus.reason}</span>
                    )}
                  </p>
                </div>

                <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/60 text-sm font-bold text-slate-300 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <span>إذا كنت ترى أن هذا الإجراء تم بالخطأ، تواصل مع المعلم:</span>
                  <a
                    href="https://wa.me/201552191172"
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors"
                  >
                    واتساب 01552191172
                  </a>
                </div>
              </div>
            )}

            {/* 2. PENDING REVIEW HARD LOCK SCREEN */}
            {isPendingLocked && (
              <div className="space-y-6">
                <div className="p-6 bg-gradient-to-br from-amber-500/10 to-orange-500/5 border border-amber-500/30 rounded-2xl text-right relative overflow-hidden">
                  <div className="flex items-center gap-3 text-amber-400 font-black text-lg mb-3">
                    <Clock className="w-6 h-6 shrink-0 text-amber-400" />
                    <span>يوجد طلب تسجيل قيد المراجعة حالياً على هذا الجهاز</span>
                  </div>
                  <p className="text-slate-300 text-sm font-bold leading-relaxed mb-4">
                    تم استلام طلب تسجيلك ورفعه إلى لوحة تحكم <span className="text-amber-400 font-black">مستر محمد رضوان</span> للمراجعة خلال <span className="text-amber-400 font-black">48 ساعة</span> كحد أقصى.
                    <span className="block mt-2 text-amber-200">
                      لا يمكن تسجيل حساب طالب جديد إضافي من نفس الجهاز قبل البت في هذا الطلب بالقبول أو الرفض من قِبل الإدارة.
                    </span>
                  </p>
                  <div className="p-3 bg-slate-900/80 rounded-xl border border-amber-500/20 text-xs font-bold text-amber-300 flex items-center gap-2">
                    <Radio className="w-4 h-4 text-emerald-400 animate-pulse shrink-0" />
                    <span>بمجرد قبول الطلب، سيتم إرسال كود التفعيل إليك عبر رسالة SMS وتفعيل إمكانية الدخول من نفس الجهاز.</span>
                  </div>
                </div>

                {pendingStudent && (
                  <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 space-y-3">
                    <h3 className="text-sm font-black text-slate-400 border-b border-slate-800 pb-2 flex items-center gap-2">
                      <User className="w-4 h-4 text-amber-400" /> بيانات الطلب المرفوع للمراجعة:
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bold">
                      <div className="flex justify-between p-2.5 bg-slate-900/60 rounded-xl border border-slate-800">
                        <span className="text-slate-400">اسم الطالب:</span>
                        <span className="text-white font-black">{pendingStudent.fullName}</span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-slate-900/60 rounded-xl border border-slate-800">
                        <span className="text-slate-400">رقم الهاتف:</span>
                        <span className="text-white font-black" dir="ltr">{pendingStudent.phone}</span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-slate-900/60 rounded-xl border border-slate-800">
                        <span className="text-slate-400">المرحلة والصف:</span>
                        <span className="text-white font-black">
                          {pendingStudent.stage === 'high' ? 'ثانوية' : 'إعدادية'} - الصف {pendingStudent.grade}
                        </span>
                      </div>
                      <div className="flex justify-between p-2.5 bg-slate-900/60 rounded-xl border border-slate-800">
                        <span className="text-slate-400">البريد الإلكتروني:</span>
                        <span className="text-white font-black truncate max-w-[140px]" dir="ltr">{pendingStudent.email}</span>
                      </div>
                    </div>
                  </div>
                )}

                {approvedAccounts.length > 0 && (
                  <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-right">
                    <div>
                      <p className="text-xs font-black text-emerald-300">
                        يمتلك هذا الجهاز أيضاً حساباً معتمداً مسبقاً ({approvedAccounts[0].fullName})
                      </p>
                      <p className="text-[11px] text-slate-300 font-bold mt-0.5">
                        يمكنك الدخول بحسابك المعتمد الآن لحين انتهاء مراجعة الحساب الإضافي.
                      </p>
                    </div>
                    <Link
                      href="/login"
                      className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-black text-xs transition-all flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <span>دخول الحساب المعتمد</span>
                      <ArrowLeft className="w-4 h-4" />
                    </Link>
                  </div>
                )}

                {(pendingPushToken || getSavedPendingPushToken()) && (
                  <div className="p-4 bg-emerald-500/10 border border-emerald-500/35 rounded-2xl text-right space-y-2.5">
                    <button
                      type="button"
                      onClick={handleEnablePendingPush}
                      disabled={pendingPushState === 'loading' || pendingPushState === 'active'}
                      className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-80 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-600/20"
                    >
                      <Bell className="w-4 h-4 shrink-0" />
                      <span>
                        {pendingPushState === 'loading'
                          ? 'جاري ربط الجهاز بإشعارات القبول...'
                          : pendingPushState === 'active'
                          ? 'تم تفعيل إشعار قبول الحساب على هذا الجهاز ✓'
                          : 'تفعيل إشعار قبول الحساب حتى عند إغلاق التطبيق 🔔'}
                      </span>
                    </button>
                    {pendingPushNote && (
                      <p
                        className={`text-xs font-bold leading-relaxed ${
                          pendingPushState === 'denied' ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {pendingPushNote}
                      </p>
                    )}
                  </div>
                )}

                <PWAInstallButton
                  variant="card"
                  title="ثبّت تطبيق المنصة على جهازك الآن 📲"
                  subtitle="إذا أردت تحميل التطبيق اضغط هنا؛ ليتم تثبيت البرنامج على جهازك ويصلك إشعار قبول حسابك فور موافقة المعلم حتى لو كان التطبيق مغلقاً."
                  buttonLabel="إذا أردت تحميل التطبيق اضغط هنا"
                />

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <button
                    onClick={refreshDeviceStatus}
                    disabled={isCheckingDevice}
                    className="flex-1 py-3.5 bg-slate-800 hover:bg-slate-700 text-white rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 border border-slate-700 shadow-md"
                  >
                    <RefreshCw className={`w-4 h-4 ${isCheckingDevice ? 'animate-spin' : ''}`} />
                    <span>تحديث وفحص حالة الطلب الآن</span>
                  </button>

                  <a
                    href="https://wa.me/201552191172"
                    target="_blank"
                    rel="noreferrer"
                    className="py-3.5 px-6 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20"
                  >
                    <Phone className="w-4 h-4" />
                    <span>تواصل مع المعلم واتساب</span>
                  </a>
                </div>
              </div>
            )}

            {/* 3. APPROVED ACCOUNT(S) RECOGNITION SCREEN */}
            {isApprovedReminderOnly && (
              <div className="space-y-6">
                <div className="p-6 bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-500/40 rounded-2xl text-right">
                  <div className="flex items-center gap-3 text-emerald-400 font-black text-lg mb-2">
                    <CheckCircle2 className="w-7 h-7 shrink-0 text-emerald-400" />
                    <span>
                      {approvedAccounts.length > 1
                        ? `تم التعرف على ${approvedAccounts.length} حسابات معتمدة مسجلة بهذا الجهاز`
                        : 'هذا الجهاز مسجل به حساب طالب معتمد بالفعل'}
                    </span>
                  </div>
                  <p className="text-slate-200 text-sm font-bold leading-relaxed mb-2">
                    أهلاً بك! تشير بصمة جهازك إلى وجود {approvedAccounts.length > 1 ? 'حسابات مفعلة ومعتمدة' : 'حساب مفعل ومعتمد'} مسبقاً باسم{' '}
                    <span className="text-emerald-400 font-black">{primaryApproved?.fullName || 'طالب المنصة'}</span>.
                  </p>
                  <p className="text-slate-300 text-xs font-semibold leading-relaxed">
                    يمكنك تسجيل الدخول مباشرة بحسابك المعتمد دون الحاجة لإعادة التسجيل، أو بدء تسجيل حساب جديد (مثلاً لأخ أو أخت على نفس الجهاز) مع خضوع الطلب الجديد لمراجعة الإدارة.
                  </p>
                </div>

                {/* Approved accounts list */}
                <div className="space-y-2.5">
                  {approvedAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-right"
                    >
                      <div>
                        <p className="text-sm font-black text-white">{acc.fullName}</p>
                        <p className="text-xs text-slate-400 font-bold mt-0.5" dir="ltr">
                          {acc.phone} • {acc.email}
                        </p>
                      </div>
                      <span className="self-start sm:self-center px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-black">
                        {acc.needsOtpActivation ? 'بانتظار إدخال كود SMS' : 'حساب معتمد ونشط'}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Primary & Secondary Action Buttons */}
                <div className="space-y-3 pt-1">
                  <Link
                    href="/login"
                    className="w-full py-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 shadow-xl shadow-emerald-600/25 hover:scale-[1.01]"
                  >
                    <span>تسجيل الدخول بالحساب المعتمد</span>
                    <ArrowLeft className="w-5 h-5" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      setShowNewAccountForm(true);
                      setStep(0);
                    }}
                    className="w-full py-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 border border-slate-700"
                  >
                    <User className="w-4 h-4 text-sky-400" />
                    <span>تسجيل حساب طالب جديد على هذا الجهاز</span>
                  </button>
                </div>
              </div>
            )}

            {/* OTP Verification Box (shown when pending/approved account requires SMS OTP verification) */}
            {!isBanned && otpTargetAccount && (
              <div className="mt-6 p-6 bg-slate-950/80 border border-violet-500/40 rounded-2xl text-center space-y-4">
                <div className="w-12 h-12 bg-violet-500/20 text-violet-400 rounded-2xl flex items-center justify-center mx-auto">
                  <KeyRound className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">أدخل رمز التفعيل المرسل عبر SMS</h3>
                  <p className="text-xs text-slate-400 font-bold mt-1">
                    للحساب: <span className="text-violet-300">{otpTargetAccount.fullName}</span> — أدخل الرمز المكون من 4 أرقام لتفعيل الدخول.
                  </p>
                </div>

                <div className="max-w-xs mx-auto space-y-3">
                  <input
                    type="text"
                    maxLength={4}
                    dir="ltr"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="----"
                    className="w-full text-center py-3.5 bg-slate-900 border-2 border-violet-500/50 rounded-2xl text-3xl font-black tracking-[0.4em] text-white focus:outline-none focus:border-violet-400 transition-colors"
                  />
                  {otpError && <p className="text-xs text-rose-400 font-black">{otpError}</p>}
                  {otpSuccess && <p className="text-xs text-emerald-400 font-black">تم تفعيل حسابك بنجاح! جاري تحويلك لتسجيل الدخول...</p>}

                  <button
                    onClick={() => handleVerifyOtpFromScreen(otpTargetAccount.id)}
                    disabled={isVerifyingOtp || otpSuccess}
                    className="w-full py-3.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-2xl font-black text-sm transition-all shadow-lg shadow-violet-600/30 flex items-center justify-center gap-2"
                  >
                    {isVerifyingOtp ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                        <span>جاري التحقق...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>تأكيد وتفعيل الحساب</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Return to Home */}
          <div className="text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-slate-900/80 hover:bg-slate-800 text-slate-300 rounded-full text-xs font-bold border border-slate-800 transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة إلى الصفحة الرئيسية</span>
            </Link>
          </div>
        </div>

        {/* Footer Signature */}
        <div className="text-center py-4 text-xs font-black text-slate-500 tracking-wider">
          Built With Developer & Designer NOUR M. EL-SAIED 💚 💚
        </div>
      </div>
    );
  }

  // ==========================================
  // SCREEN: STEP 6 - FINAL SUCCESS AFTER SUBMIT
  // ==========================================
  if (step === 6) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col justify-between p-4 sm:p-8 text-white relative selection:bg-emerald-500">
        <div className="max-w-lg w-full mx-auto my-auto py-8">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-8 text-center shadow-2xl backdrop-blur-xl relative overflow-hidden">
            <div className="w-20 h-20 bg-emerald-500/20 text-emerald-400 rounded-3xl border border-emerald-500/30 flex items-center justify-center mx-auto mb-6 shadow-inner">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            
            <h2 className="text-2xl font-black text-white mb-3">
              تم استلام طلبك ورفعه للمعلم بنجاح!
            </h2>
            
            <p className="text-slate-300 mb-6 leading-relaxed font-bold text-sm">
              طلب انضمامك الآن مسجل في قاعدة البيانات ومرفوع في لوحة تحكم <span className="text-emerald-400 font-black">مستر محمد رضوان</span> للمراجعة والتدقيق خلال <span className="text-amber-400 font-black">48 ساعة</span> كحد أقصى.
            </p>

            <div className="p-4 bg-sky-500/10 rounded-2xl text-xs text-sky-300 font-bold mb-5 text-right border border-sky-500/30 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5 text-sky-400" />
              <p className="leading-relaxed">
                <span className="font-black text-white">توثيق السيريال والبيانات:</span> تم تسجيل السيريال الرقمي لجهازك{' '}
                {deviceSerial && (
                  <span className="font-mono text-emerald-300 mx-1" dir="ltr">
                    ({deviceSerial})
                  </span>
                )}
                وتشفير بياناتك الخاصة وفق شروط السياسات والاستخدام المعتمدة.
              </p>
            </div>

            {(pendingPushToken || getSavedPendingPushToken()) && (
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/35 rounded-2xl text-right space-y-2.5 mb-5">
                <button
                  type="button"
                  onClick={handleEnablePendingPush}
                  disabled={pendingPushState === 'loading' || pendingPushState === 'active'}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-80 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-600/20"
                >
                  <Bell className="w-4 h-4 shrink-0" />
                  <span>
                    {pendingPushState === 'loading'
                      ? 'جاري تفعيل إشعارات الخلفية...'
                      : pendingPushState === 'active'
                      ? 'تم تفعيل إشعار قبول الحساب بنجاح ✓'
                      : 'فعّل إشعارات الخلفية ليصلك خبر قبول حسابك فوراً 🔔'}
                  </span>
                </button>
                {pendingPushNote && (
                  <p
                    className={`text-xs font-bold leading-relaxed ${
                      pendingPushState === 'denied' ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {pendingPushNote}
                  </p>
                )}
              </div>
            )}

            <PWAInstallButton
              variant="card"
              className="mb-5"
              title="ثبّت التطبيق الآن ليصلك إشعار قبول حسابك 📲"
              subtitle="إذا أردت تحميل التطبيق اضغط هنا؛ ليتم تثبيته على جهازك ويصلك إشعار القبول وتنبيهات الدروس فوراً حتى لو التطبيق مغلق."
              buttonLabel="إذا أردت تحميل التطبيق اضغط هنا"
            />

            <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 text-xs text-slate-400 font-bold mb-6 space-y-1">
              <p>رقم التواصل المباشر مع المعلم:</p>
              <p className="text-base text-white font-black tracking-wider" dir="ltr">01552191172</p>
            </div>

            <Link 
              href="/"
              className="block w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm hover:scale-[1.01] transition-all shadow-xl shadow-emerald-600/25"
            >
              العودة للرئيسية
            </Link>
          </div>
        </div>

        <div className="text-center py-4 text-xs font-black text-slate-500 tracking-wider">
          Built With Developer & Designer NOUR M. EL-SAIED 💚 💚
        </div>
      </div>
    );
  }

  // ==========================================
  // NORMAL 5-STEP REGISTRATION FLOW
  // ==========================================
  return (
    <div className="min-h-screen flex flex-col justify-between bg-slate-950 selection:bg-emerald-500 selection:text-white text-white">
      
      <div className="flex-1 flex w-full">
        {/* Form Container */}
        <div className={`w-full ${step === 5 ? 'max-w-4xl mx-auto' : 'lg:w-1/2 max-w-2xl mx-auto'} flex flex-col justify-between p-6 sm:p-12 relative z-10 transition-all duration-500`}>
          
          {/* Top Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-8">
            <Link 
              href="/"
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 rounded-full text-xs font-bold text-slate-300 hover:text-emerald-400 shadow-sm border border-slate-800 transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
              <span>الرجوع للرئيسية</span>
            </Link>

            <div className="flex items-center gap-2">
              <PWAInstallButton variant="compact" />
              {step > 0 && step < 5 && (
                <div className="text-xs font-black text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-full border border-emerald-500/20">
                  الخطوة {step} من 4
                </div>
              )}
            </div>
          </div>

          {/* Teacher or Assistant Banner if logged in */}
          {currentUser && (currentUser.role === 'teacher' || currentUser.role === 'super_admin' || currentUser.role === 'assistant') && (
            <div className="mb-6 p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-right">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">
                    {currentUser.role === 'assistant' ? 'أنت مسجل حالياً كمساعد معتمد' : 'أنت مسجل حالياً كمعلم المنصة (مستر محمد رضوان)'}
                  </h4>
                  <p className="text-xs text-indigo-200/80 font-bold">
                    حسابك الإداري يتيح لك الوصول المباشر للوحة التحكم
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Link
                  href={currentUser.role === 'assistant' ? '/assistant' : '/teacher'}
                  className="flex-1 sm:flex-none px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black transition-colors text-center"
                >
                  لوحة التحكم
                </Link>
                <button
                  onClick={() => logout()}
                  className="p-2 bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 rounded-xl transition-colors"
                  title="تسجيل الخروج"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Progress Bar (Visible on Steps 1-4) */}
          {step > 0 && step < 5 && (
            <div className="w-full h-1.5 bg-slate-800 rounded-full mb-8 overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                style={{ width: `${(step / 4) * 100}%` }}
              />
            </div>
          )}

          {/* Informational reminder banner when device already has approved account(s) */}
          {deviceStatus?.hasApprovedAccounts && deviceStatus.approvedAccounts && deviceStatus.approvedAccounts.length > 0 && step < 5 && (
            <div className="mb-6 p-4 rounded-2xl bg-sky-950/40 border border-sky-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-right">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-white">
                    جهازك مسجل بحساب معتمد مسبقاً: <span className="text-sky-300 font-bold">{deviceStatus.approvedAccounts[0].fullName}</span>
                  </h4>
                  <p className="text-[11px] text-slate-300 font-bold mt-0.5">
                    يمكنك تسجيل الدخول بحسابك السابق مباشرة، أو استكمال تسجيل حساب جديد يخضع لمراجعة الإدارة.
                  </p>
                </div>
              </div>
              <Link
                href="/login"
                className="w-full sm:w-auto px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-black transition-colors text-center shrink-0"
              >
                تسجيل الدخول بالحساب السابق
              </Link>
            </div>
          )}

          {/* Form Content */}
          <div className="flex-1 flex flex-col justify-center">
            
            {/* STEP 0: Official Formal Policies & Terms Agreement */}
            {step === 0 && (
              <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-2xl flex items-center justify-center">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div>
                      <h1 className="text-2xl sm:text-3xl font-black text-white">
                        شروط السياسات والاستخدام المعتمدة
                      </h1>
                      <p className="text-xs text-slate-400 font-bold mt-1">
                        الوثيقة الرسمية لمنصة Easy English — يرجى قراءة جميع المواد كاملة قبل الموافقة
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/policies"
                    target="_blank"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-black text-emerald-400 transition-colors"
                  >
                    <span>قراءة في صفحة مستقلة</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>

                <div className="max-h-[54vh] overflow-y-auto custom-scrollbar rounded-3xl shadow-2xl">
                  <FormalTermsDocument mode="compact" />
                </div>

                <label className="flex items-start sm:items-center gap-3 p-4 bg-slate-900 border-2 border-emerald-500/30 rounded-2xl cursor-pointer hover:bg-slate-800/80 transition-colors">
                  <input 
                    type="checkbox" 
                    checked={policiesAccepted}
                    onChange={(e) => setPoliciesAccepted(e.target.checked)}
                    className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer mt-0.5 sm:mt-0 shrink-0"
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-100 leading-relaxed">
                    لقد قرأت <strong className="text-emerald-400">شروط السياسات والاستخدام</strong> كاملة (إصدار {PLATFORM_TERMS_VERSION}) وأوافق تماماً على الالتزام بها وتوثيق سيريال جهازي لحماية المحتوى وتأمين بياناتي.
                  </span>
                </label>

                <PWAInstallButton
                  variant="card"
                  title="ثبّت تطبيق المنصة على جهازك الآن 📲"
                  subtitle="إذا أردت تحميل التطبيق اضغط هنا؛ لتصلك إشعارات قبول حسابك وتنبيهات الدروس والامتحانات فوراً على جهازك حتى لو التطبيق مغلق."
                  buttonLabel="إذا أردت تحميل التطبيق اضغط هنا"
                />
              </div>
            )}

            {/* STEP 1: Personal Info */}
            {step === 1 && (
              <div className="animate-in fade-in slide-in-from-right-8 duration-500">
                <h2 className="text-2xl sm:text-3xl font-black text-white mb-2">
                  البيانات الشخصية والدراسية
                </h2>
                <p className="text-slate-400 mb-8 font-semibold text-sm">
                  يرجى إدخال اسمك الحقيقي وأرقام الهواتف المصرية المعتمدة بدقة.
                </p>

                <div className="space-y-5">
                  {/* 4-Part Name */}
                  <div>
                    <label className="block text-xs font-black text-slate-300 mb-2">الاسم رباعي (باللغة العربية فقط)</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <input 
                          type="text"
                          name="firstName"
                          value={formData.firstName}
                          onChange={handleInputChange}
                          className={`w-full px-3.5 py-3 bg-slate-900 border ${errors.firstName ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none`}
                          placeholder="الأول"
                        />
                        {errors.firstName && <p className="text-[10px] text-rose-400 font-bold mt-1">{errors.firstName}</p>}
                      </div>
                      
                      <div>
                        <input 
                          type="text"
                          name="secondName"
                          value={formData.secondName}
                          onChange={handleInputChange}
                          className={`w-full px-3.5 py-3 bg-slate-900 border ${errors.secondName ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none`}
                          placeholder="الثاني"
                        />
                        {errors.secondName && <p className="text-[10px] text-rose-400 font-bold mt-1">{errors.secondName}</p>}
                      </div>

                      <div>
                        <input 
                          type="text"
                          name="thirdName"
                          value={formData.thirdName}
                          onChange={handleInputChange}
                          className={`w-full px-3.5 py-3 bg-slate-900 border ${errors.thirdName ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none`}
                          placeholder="الثالث"
                        />
                        {errors.thirdName && <p className="text-[10px] text-rose-400 font-bold mt-1">{errors.thirdName}</p>}
                      </div>

                      <div>
                        <input 
                          type="text"
                          name="lastName"
                          value={formData.lastName}
                          onChange={handleInputChange}
                          className={`w-full px-3.5 py-3 bg-slate-900 border ${errors.lastName ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none`}
                          placeholder="اللقب / الأخير"
                        />
                        {errors.lastName && <p className="text-[10px] text-rose-400 font-bold mt-1">{errors.lastName}</p>}
                      </div>
                    </div>
                  </div>

                  {/* Student Phone */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-black text-slate-300">رقم هاتف الطالب (واتساب)</label>
                      {detectCarrier(formData.phone) && (
                        <span className="text-[11px] font-black text-emerald-400">{detectCarrier(formData.phone)}</span>
                      )}
                    </div>
                    <div className="relative">
                      <Phone className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="tel"
                        name="phone"
                        dir="ltr"
                        value={formData.phone}
                        onChange={handleInputChange}
                        className={`w-full text-left pl-4 pr-11 py-3.5 bg-slate-900 border ${errors.phone ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold tracking-widest focus:ring-2 focus:ring-emerald-500 outline-none text-sm`}
                        placeholder="01012345678"
                      />
                    </div>
                    {errors.phone && <p className="text-[11px] text-rose-400 font-bold">{errors.phone}</p>}
                  </div>
                  
                  {/* Parent Phone */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-black text-slate-300">رقم هاتف ولي الأمر (مختلف عن رقم الطالب)</label>
                      {detectCarrier(formData.parentPhone) && (
                        <span className="text-[11px] font-black text-amber-400">{detectCarrier(formData.parentPhone)}</span>
                      )}
                    </div>
                    <div className="relative">
                      <Phone className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400" />
                      <input 
                        type="tel"
                        name="parentPhone"
                        dir="ltr"
                        value={formData.parentPhone}
                        onChange={handleInputChange}
                        className={`w-full text-left pl-4 pr-11 py-3.5 bg-slate-900 border ${errors.parentPhone ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold tracking-widest focus:ring-2 focus:ring-emerald-500 outline-none text-sm`}
                        placeholder="01112345678"
                      />
                    </div>
                    {errors.parentPhone && <p className="text-[11px] text-rose-400 font-bold">{errors.parentPhone}</p>}
                  </div>
                  
                  {/* Stage, Type, Grade */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-300">المرحلة الدراسية ونوع التعليم والصف</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* Stage */}
                      <select
                        name="stage"
                        value={formData.stage}
                        onChange={(e) => handleInputChange(e as any)}
                        className={`w-full px-4 py-3 bg-slate-900 border ${errors.stage ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold text-sm focus:ring-2 focus:ring-emerald-500 outline-none`}
                        dir="rtl"
                      >
                        <option value="" disabled>المرحلة...</option>
                        <option value="middle">الإعدادية</option>
                        <option value="high">الثانوية</option>
                      </select>

                      {/* Education Type */}
                      <select
                        name="educationType"
                        value={formData.educationType}
                        onChange={(e) => handleInputChange(e as any)}
                        className={`w-full px-4 py-3 bg-slate-900 border ${errors.educationType ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold text-sm focus:ring-2 focus:ring-emerald-500 outline-none`}
                        dir="rtl"
                      >
                        <option value="" disabled>نوع التعليم...</option>
                        {formData.stage === 'middle' ? (
                          <>
                            <option value="arabic">عربي</option>
                            <option value="languages">لغات</option>
                          </>
                        ) : (
                          <>
                            <option value="general">عام</option>
                            <option value="azhar">أزهر</option>
                          </>
                        )}
                      </select>

                      {/* Grade */}
                      <select
                        name="grade"
                        value={formData.grade}
                        onChange={(e) => handleInputChange(e as any)}
                        className={`w-full px-4 py-3 bg-slate-900 border ${errors.grade ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold text-sm focus:ring-2 focus:ring-emerald-500 outline-none`}
                        dir="rtl"
                      >
                        <option value="" disabled>الصف...</option>
                        <option value="1">الصف الأول</option>
                        <option value="2">الصف الثاني</option>
                        <option value="3">الصف الثالث</option>
                      </select>
                    </div>
                    {(errors.stage || errors.educationType || errors.grade) && (
                      <p className="text-[11px] text-rose-400 font-bold">يرجى اختيار المرحلة ونوع التعليم والصف بشكل صحيح.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Account Credentials */}
            {step === 2 && (
              <div className="animate-in fade-in slide-in-from-right-8 duration-500">
                <h2 className="text-2xl sm:text-3xl font-black text-white mb-2">
                  بيانات حساب الدخول
                </h2>
                <p className="text-slate-400 mb-8 font-semibold text-sm">
                  احفظ هذه البيانات جيداً، ستستخدمها للدخول ومتابعة دراستك.
                </p>

                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-300">البريد الإلكتروني</label>
                    <div className="relative">
                      <Mail className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="email"
                        name="email"
                        dir="ltr"
                        value={formData.email}
                        onChange={handleInputChange}
                        className={`w-full text-left pl-4 pr-11 py-3.5 bg-slate-900 border ${errors.email ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold focus:ring-2 focus:ring-emerald-500 outline-none text-sm`}
                        placeholder="student@example.com"
                      />
                    </div>
                    {errors.email && <p className="text-[11px] text-rose-400 font-bold">{errors.email}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-300">كلمة المرور (8 خانات على الأقل)</label>
                    <div className="relative">
                      <Lock className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type={showPassword ? 'text' : 'password'}
                        name="password"
                        dir="ltr"
                        value={formData.password}
                        onChange={handleInputChange}
                        className={`w-full text-left pl-11 pr-11 py-3.5 bg-slate-900 border ${errors.password ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold focus:ring-2 focus:ring-emerald-500 outline-none text-sm`}
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(prev => !prev)}
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-400 transition-colors focus:outline-none"
                        title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {errors.password && <p className="text-[11px] text-rose-400 font-bold">{errors.password}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-black text-slate-300">تأكيد كلمة المرور</label>
                    <div className="relative">
                      <ShieldCheck className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type={showConfirmPassword ? 'text' : 'password'}
                        name="confirmPassword"
                        dir="ltr"
                        value={formData.confirmPassword}
                        onChange={handleInputChange}
                        className={`w-full text-left pl-11 pr-11 py-3.5 bg-slate-900 border ${errors.confirmPassword ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-white font-bold focus:ring-2 focus:ring-emerald-500 outline-none text-sm`}
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(prev => !prev)}
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-emerald-400 transition-colors focus:outline-none"
                        title={showConfirmPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {errors.confirmPassword && <p className="text-[11px] text-rose-400 font-bold">{errors.confirmPassword}</p>}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Captcha */}
            {step === 3 && (
              <div className="animate-in fade-in slide-in-from-right-8 duration-500 text-center">
                <h2 className="text-2xl sm:text-3xl font-black text-white mb-2">
                  التحقق البشري
                </h2>
                <p className="text-slate-400 mb-8 font-semibold text-sm">
                  أدخل الأرقام الأربعة الظاهرة أدناه من اليسار إلى اليمين.
                </p>

                <div className="max-w-xs mx-auto space-y-6">
                  <div className="bg-slate-900 rounded-3xl p-6 flex flex-col items-center gap-4 border border-slate-800 shadow-inner">
                    <div className="text-5xl tracking-[0.5em] font-black text-emerald-400 select-none py-4 px-8 rounded-2xl w-full border border-slate-700 bg-slate-950 blur-[0.5px]" dir="ltr">
                      {generatedCaptcha}
                    </div>
                    <button 
                      onClick={generateNewCaptcha}
                      className="flex items-center gap-2 text-xs font-bold text-emerald-400 hover:text-emerald-300 transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>توليد كود آخر</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    <input 
                      type="text"
                      name="captchaCode"
                      dir="ltr"
                      value={formData.captchaCode}
                      onChange={handleInputChange}
                      className={`w-full text-center py-3.5 bg-slate-900 border ${errors.captchaCode ? 'border-rose-500' : 'border-slate-800'} rounded-2xl text-2xl text-white font-black tracking-widest focus:ring-2 focus:ring-emerald-500 outline-none`}
                      placeholder="----"
                      maxLength={4}
                    />
                    {errors.captchaCode && <p className="text-xs text-rose-400 font-bold">{errors.captchaCode}</p>}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: Identity Photo */}
            {step === 4 && (
              <div className="animate-in fade-in slide-in-from-right-8 duration-500 text-center">
                <h2 className="text-2xl sm:text-3xl font-black text-white mb-2">
                  الصورة الشخصية للتحقق
                </h2>
                
                <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-4 mb-6 text-right space-y-2">
                  <div className="flex items-center gap-2 text-rose-400 font-black text-sm">
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span>تنبيه أمني هام</span>
                  </div>
                  <p className="text-slate-300 font-bold leading-relaxed text-xs">
                    يجب رفع صورة شخصية حقيقية وواضحة لك لتطابق هويتك. الحسابات بصور غير حقيقية أو مجهولة سيتم رفضها فوراً وحظر أجهزتها.
                  </p>
                </div>

                <div className="max-w-xs mx-auto">
                  <label className={`block relative aspect-square rounded-3xl border-2 border-dashed ${errors.photo ? 'border-rose-500 bg-rose-500/10' : 'border-slate-700 hover:border-emerald-500 bg-slate-900/60'} cursor-pointer transition-all overflow-hidden group`}>
                    <input 
                      type="file" 
                      accept="image/*"
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                    
                    {photoPreview ? (
                      <div className="relative w-full h-full">
                        <Image src={photoPreview} alt="Preview" fill unoptimized className="object-cover" />
                      </div>
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-400 group-hover:text-emerald-400 transition-colors p-4">
                        <div className="w-14 h-14 rounded-2xl bg-slate-800 flex items-center justify-center text-slate-300">
                          <Camera className="w-7 h-7" />
                        </div>
                        <span className="font-black text-sm">اضغط لرفع صورتك الشخصية</span>
                        <span className="text-[11px] font-semibold text-slate-500">JPG أو PNG بحد أقصى 5 ميجابايت</span>
                      </div>
                    )}
                  </label>
                  {errors.photo && <p className="text-xs text-rose-400 font-bold mt-3">{errors.photo}</p>}
                </div>
              </div>
            )}

            {/* STEP 5: Final Review */}
            {step === 5 && (
              <div className="animate-in fade-in zoom-in-95 duration-500">
                <div className="text-center mb-6">
                  <h2 className="text-2xl sm:text-3xl font-black text-white mb-2">
                    مراجعة البيانات قبل التأكيد النهائي
                  </h2>
                  <p className="text-slate-400 font-semibold text-xs sm:text-sm max-w-lg mx-auto">
                    يرجى مراجعة بياناتك جيداً. عند الضغط على تأكيد، سيتم قفل التسجيل على هذا الجهاز ورفع الطلب للمعلم.
                  </p>
                </div>

                {submitError && (
                  <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-rose-400 text-xs font-black mb-6 flex items-center gap-2 text-right">
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="sr-only pointer-events-none opacity-0 h-0 w-0 overflow-hidden" aria-hidden="true">
                  <label htmlFor="reg_mr_trap_token">Verification Token</label>
                  <input
                    id="reg_mr_trap_token"
                    type="text"
                    name="mr_trap_x9z_token"
                    value={hpSite}
                    onChange={(e) => setHpSite(e.target.value)}
                    tabIndex={-1}
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-form-type="other"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  {/* Personal Box */}
                  <div className="bg-slate-900 rounded-3xl p-5 border border-slate-800 shadow-sm relative overflow-hidden">
                    <button onClick={() => setStep(1)} className="absolute top-4 left-4 p-2 bg-slate-800 text-slate-300 rounded-xl hover:bg-emerald-500 hover:text-white transition-colors">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center">
                        <User className="w-5 h-5" />
                      </div>
                      <h3 className="text-sm font-black text-white">المعلومات الشخصية</h3>
                    </div>
                    <div className="space-y-3 text-xs font-bold">
                      <div className="flex justify-between border-b border-slate-800 pb-2">
                        <span className="text-slate-400">الاسم بالكامل:</span>
                        <span className="text-white">{`${formData.firstName} ${formData.secondName} ${formData.thirdName} ${formData.lastName}`}</span>
                      </div>
                      <div className="flex justify-between border-b border-slate-800 pb-2">
                        <span className="text-slate-400">هاتف الطالب:</span>
                        <span className="text-white" dir="ltr">{formData.phone}</span>
                      </div>
                      <div className="flex justify-between border-b border-slate-800 pb-2">
                        <span className="text-slate-400">هاتف ولي الأمر:</span>
                        <span className="text-white" dir="ltr">{formData.parentPhone}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">الصف والمرحلة:</span>
                        <span className="text-emerald-400">
                          {formData.stage === 'high' ? 'المرحلة الثانوية' : 'المرحلة الإعدادية'}
                          {' - '}
                          {formData.educationType === 'general' ? 'عام' : formData.educationType === 'azhar' ? 'أزهر' : formData.educationType === 'arabic' ? 'عربي' : 'لغات'}
                          {' - '}
                          {formData.grade === '1' ? 'الصف الأول' : formData.grade === '2' ? 'الصف الثاني' : 'الصف الثالث'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Account & Photo Box */}
                  <div className="bg-slate-900 rounded-3xl p-5 border border-slate-800 shadow-sm relative overflow-hidden">
                    <button onClick={() => setStep(2)} className="absolute top-4 left-4 p-2 bg-slate-800 text-slate-300 rounded-xl hover:bg-emerald-500 hover:text-white transition-colors z-10">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                        <Lock className="w-5 h-5" />
                      </div>
                      <h3 className="text-sm font-black text-white">حساب الدخول والصورة</h3>
                    </div>
                    <div className="flex gap-4">
                      <div className="w-20 h-20 shrink-0 rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden relative">
                        {photoPreview && <Image src={photoPreview} fill unoptimized className="object-cover" alt="Profile" />}
                        <button onClick={() => setStep(4)} className="absolute inset-0 bg-black/60 text-white flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex-1 space-y-3 text-xs font-bold flex flex-col justify-center">
                        <div className="flex justify-between border-b border-slate-800 pb-2">
                          <span className="text-slate-400">البريد:</span>
                          <span className="text-white truncate max-w-[130px]" dir="ltr">{formData.email}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">كلمة المرور:</span>
                          <span className="text-white">••••••••</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex gap-3 text-amber-300 text-xs font-bold mb-6 text-right">
                  <Info className="w-5 h-5 shrink-0 text-amber-400" />
                  <p className="leading-relaxed">
                    عند تأكيد الطلب يتم توثيق بصمة هذا الجهاز مع الحساب ورفعه لإدارة المنصة للمراجعة (ولا يمكن إرسال طلب تسجيل جديد آخر من نفس الجهاز حتى يتم البت في هذا الطلب).
                  </p>
                </div>

              </div>
            )}

          </div>

          {/* Bottom Navigation Buttons */}
          <div className="pt-6 mt-6 border-t border-slate-800 flex items-center gap-3">
            {step === 5 ? (
              <button
                onClick={handleSubmitFinal}
                disabled={isSubmitting}
                className="flex-1 py-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-2xl font-black text-base transition-all shadow-xl shadow-emerald-600/25 flex items-center justify-center gap-2 hover:scale-[1.01]"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    <span>جاري الإرسال وتأمين الطلب...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-5 h-5" />
                    <span>تأكيد وإرسال الطلب للمعلم</span>
                  </>
                )}
              </button>
            ) : (
              <button
                onClick={handleNext}
                disabled={(step === 0 && !policiesAccepted) || isCheckingContact}
                className={`flex-1 py-4 rounded-2xl font-black text-base transition-all flex items-center justify-center gap-2 ${
                  (step === 0 && !policiesAccepted) || isCheckingContact
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xl shadow-emerald-600/25 hover:scale-[1.01]'
                }`}
              >
                {isCheckingContact ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    <span>جاري التحقق من البيانات...</span>
                  </>
                ) : (
                  <>
                    <span>{step === 0 ? 'موافق، ابدأ التسجيل' : 'التالي'}</span>
                    <ArrowLeft className="w-5 h-5" />
                  </>
                )}
              </button>
            )}

            {step > 0 && step < 5 && (
              <button
                onClick={handlePrev}
                className="py-4 px-6 rounded-2xl font-black text-sm text-slate-300 bg-slate-900 border border-slate-800 hover:bg-slate-800 transition-colors"
              >
                رجوع
              </button>
            )}
          </div>

        </div>

        {/* Left Side: Fixed Image Area (Desktop) */}
        {step < 5 && (
          <div className="hidden lg:block lg:w-1/2 relative bg-[#112a21] border-r border-slate-800 overflow-hidden">
            <Image 
              src="/register-image.png?v=2" 
              alt="Mr. Mohamed Radwan Registration"
              fill
              sizes="50vw"
              className="object-cover object-center"
              priority
              unoptimized
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-60" />
          </div>
        )}

      </div>

      {/* Footer Signature */}
      <div className="text-center py-4 text-xs font-black text-slate-500 tracking-wider border-t border-slate-900">
        Built With Developer & Designer NOUR M. EL-SAIED 💚 💚
      </div>

    </div>
  );
}
