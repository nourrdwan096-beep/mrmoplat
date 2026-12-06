'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { secureRandomInt } from '@/lib/cryptoRandom';
import { 
  Search, Users, UserCheck, UserX, ShieldBan, Shield, ShieldCheck,
  Key, KeyRound, MoreVertical, Check, MessageCircle, Phone, 
  Mail, MonitorSmartphone, Eye, EyeOff, Lock, Loader2,
  Trash2, AlertTriangle, Send, BookOpen, Award, CheckCircle2,
  RotateCcw, X, MessageSquare, AlertCircle, RefreshCw, ChevronDown,
  Sparkles, ExternalLink, Plus, Clock, Laptop, Smartphone, Tablet, Globe
} from 'lucide-react';
import {
  fetchStudents,
  getCachedStudentsSnapshot,
  updateStudentStatus,
  deleteStudent,
  resetStudentDeviceLock,
  fetchStudentDevicesDetails,
  createStudentByTeacher,
  fetchPasswordResetRequests,
  getCachedPasswordResetRequestsSnapshot,
  authorizeStudentPasswordResetByTeacher,
  revokePasswordResetByTeacher,
  bulkAuthorizePasswordResetByTeacher,
  bulkRevokePasswordResetByTeacher,
  deletePasswordResetRequests,
  purgePasswordResetRequestsByCategory,
  StudentProfile,
  PasswordResetRequestItem,
  PasswordResetPurgeCategory,
} from '@/lib/studentService';
import { useAuth } from '@/context/AuthContext';
import { sendMessage } from '@/lib/messagingService';
import { fetchMyAssistantProfileCached, getCachedAssistantProfileSnapshot } from '@/lib/assistantProfileClient';
import {
  AssistantPermissionsConfig,
  DEFAULT_STUDENT_PERMISSIONS,
  FULL_STUDENT_PERMISSIONS,
  StudentGranularPermissions,
  normalizeAssistantPermissions,
} from '@/lib/assistantPermissions';
import { 
  fetchAllCourses, 
  fetchStudentEnrolledCourseIds, 
  fetchStudentProgress, 
  grantStudentExtraAttempts,
  resetStudentItemProgress,
  CourseData, 
  StudentItemProgressData 
} from '@/lib/academicService';

export interface LinkedDeviceAccount {
  id: string;
  fullName: string;
  phone: string;
  status: string;
  stage?: string;
  grade?: number;
}

export type ManagedStudentProfile = StudentProfile & {
  linkedDeviceAccounts?: LinkedDeviceAccount[];
};

export default function StudentsManagementClient() {
  const { currentUser, currentRole } = useAuth();
  const isTeacherUser = currentRole === 'teacher' || currentRole === 'super_admin';

  const cachedAssistant = !isTeacherUser && currentRole === 'assistant'
    ? getCachedAssistantProfileSnapshot()
    : undefined;
  const initialAssistantPerms =
    cachedAssistant?.success && cachedAssistant.data
      ? normalizeAssistantPermissions(
          cachedAssistant.data.permissions as Record<string, any>,
          cachedAssistant.data.permissions as Partial<AssistantPermissionsConfig>
        )
      : null;

  const [assistantPerms, setAssistantPerms] = useState<AssistantPermissionsConfig | null>(initialAssistantPerms);
  const [permsLoaded, setPermsLoaded] = useState<boolean>(isTeacherUser || Boolean(initialAssistantPerms));

  const sp: StudentGranularPermissions = isTeacherUser
    ? FULL_STUDENT_PERMISSIONS
    : (assistantPerms?.studentPermissions || DEFAULT_STUDENT_PERMISSIONS);
  const allowMessaging = isTeacherUser || Boolean(assistantPerms?.canSendMessages);

  const canViewPendingTab = isTeacherUser || sp.canApproveRegistrations || sp.canManageStudents;
  const canViewActiveTab =
    isTeacherUser ||
    sp.canManageStudents ||
    sp.canManageStudentDevices ||
    sp.canBanStudents ||
    sp.canDeleteStudents ||
    sp.canHandlePasswordResets;
  const canViewResetsTab = isTeacherUser || sp.canHandlePasswordResets;
  const canViewBannedTab =
    isTeacherUser || sp.canBanStudents || sp.canManageStudents || sp.canDeleteStudents;

  const canApprove = isTeacherUser || sp.canApproveRegistrations;
  const canCreate = isTeacherUser || sp.canCreateStudents;
  const canHandleResets = isTeacherUser || sp.canHandlePasswordResets;
  const canManageDevices = isTeacherUser || sp.canManageStudentDevices;
  const canBan = isTeacherUser || sp.canBanStudents;
  const canDelete = isTeacherUser || sp.canDeleteStudents;
  const canRevealMasterEmail = isTeacherUser; // Strictly Teacher ONLY (Zero-Knowledge)

  const cachedStudents = getCachedStudentsSnapshot();
  const cachedResets = getCachedPasswordResetRequestsSnapshot();
  const [students, setStudents] = useState<ManagedStudentProfile[]>(() => cachedStudents || []);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequestItem[]>(() => cachedResets || []);
  const [isLoading, setIsLoading] = useState(() => !cachedStudents);
  const [activeTab, setActiveTab] = useState<'pending' | 'active' | 'banned' | 'password_resets'>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkStudentLoading, setIsBulkStudentLoading] = useState(false);
  const [selectedResetIds, setSelectedResetIds] = useState<string[]>([]);
  const [isBulkResetProcessing, setIsBulkResetProcessing] = useState(false);
  const [resetFilter, setResetFilter] = useState<'all' | 'pending' | 'approved' | 'completed' | 'rejected_expired'>('all');
  const [resetActionId, setResetActionId] = useState<string | null>(null);
  const [resetFeedback, setResetFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [resetPurgeConfirm, setResetPurgeConfirm] = useState<{
    mode: 'ids' | 'category';
    ids?: string[];
    category?: PasswordResetPurgeCategory;
    title: string;
    description: string;
    count: number;
  } | null>(null);

  // Delete Target & Modal State
  const [deleteTarget, setDeleteTarget] = useState<{
    ids: string[];
    name?: string;
    type: 'single' | 'bulk';
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Master Key State (Contact Email Unmasking Only — Passwords are Never Stored or Revealed)
  const [masterKey, setMasterKey] = useState('');
  const [isMasterKeyUnlocked, setIsMasterKeyUnlocked] = useState(false);
  const [showMasterKeyModal, setShowMasterKeyModal] = useState(false);
  const [masterKeyError, setMasterKeyError] = useState('');
  const [captchaCode, setCaptchaCode] = useState('1000');
  const [enteredCaptcha, setEnteredCaptcha] = useState('');

  // Quick Messaging State
  const [messageTargetStudent, setMessageTargetStudent] = useState<ManagedStudentProfile | null>(null);
  const [messageTitle, setMessageTitle] = useState('');
  const [messageContent, setMessageContent] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [messageSentSuccess, setMessageSentSuccess] = useState(false);

  // Academic Details & Advice State
  const [detailsTargetStudent, setDetailsTargetStudent] = useState<ManagedStudentProfile | null>(null);
  const [studentCourses, setStudentCourses] = useState<CourseData[]>([]);
  const [loadingAcademic, setLoadingAcademic] = useState(false);
  const [studentProgressMap, setStudentProgressMap] = useState<Record<string, Record<string, StudentItemProgressData>>>({});
  const [studentDeviceDetails, setStudentDeviceDetails] = useState<{ courseGroups: any[]; loginDevices: any[] }>({ courseGroups: [], loginDevices: [] });
  const [loadingDeviceDetails, setLoadingDeviceDetails] = useState(false);
  const [adviceText, setAdviceText] = useState('');
  const [sendingAdvice, setSendingAdvice] = useState(false);
  const [adviceSuccess, setAdviceSuccess] = useState(false);

  // Ban Modal State
  const [banTargetStudent, setBanTargetStudent] = useState<ManagedStudentProfile | null>(null);
  const [banReason, setBanReason] = useState('');
  const [isSubmittingBan, setIsSubmittingBan] = useState(false);

  // Photo Preview Modal State
  const [previewPhotoStudent, setPreviewPhotoStudent] = useState<ManagedStudentProfile | null>(null);

  // Reset Device Modal State
  const [resetDeviceTarget, setResetDeviceTarget] = useState<ManagedStudentProfile | null>(null);
  const [resetDeviceCourseGroups, setResetDeviceCourseGroups] = useState<any[]>([]);
  const [selectedResetCourseId, setSelectedResetCourseId] = useState<string>('ALL');
  const [isResettingDevice, setIsResettingDevice] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState('');

  // Add Student Modal State
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [newStudentForm, setNewStudentForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    stage: 'high',
    grade: 1,
    educationType: 'general',
    parentPhone: '',
  });
  const [isCreatingStudent, setIsCreatingStudent] = useState(false);
  const [createStudentError, setCreateStudentError] = useState('');
  const [createdStudentSuccess, setCreatedStudentSuccess] = useState<any>(null);

  const refreshCaptcha = () => {
    setCaptchaCode(secureRandomInt(1000, 9999).toString());
    setEnteredCaptcha('');
    setMasterKeyError('');
  };

  const loadResetRequests = async (allowResetsOverride?: boolean) => {
    const allowed = allowResetsOverride ?? canHandleResets;
    if (!allowed) return;
    const res = await fetchPasswordResetRequests();
    if (res.success) {
      setResetRequests(res.requests);
    }
  };

  const loadStudents = async () => {
    const data = await fetchStudents();
    setStudents(data);
    if (canHandleResets) {
      await loadResetRequests(true);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    let mounted = true;

    async function initAssistantPerms() {
      if (isTeacherUser) {
        if (mounted) setPermsLoaded(true);
        return;
      }
      if (currentRole === 'assistant') {
        try {
          const res = await fetchMyAssistantProfileCached();
          if (mounted && res.success && res.data) {
            const norm = normalizeAssistantPermissions(
              res.data.permissions as Record<string, any>,
              res.data.permissions as Partial<AssistantPermissionsConfig>
            );
            setAssistantPerms(norm);
          }
        } catch (err) {
          console.error('Failed to load assistant student permissions:', err);
        } finally {
          if (mounted) setPermsLoaded(true);
        }
      } else {
        if (mounted) setPermsLoaded(true);
      }
    }

    initAssistantPerms();
    return () => {
      mounted = false;
    };
  }, [isTeacherUser, currentRole]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (isTeacherUser && sessionStorage.getItem('mr_radwan_master_unlocked') === 'true') {
        setIsMasterKeyUnlocked(true);
      }
      setCaptchaCode(secureRandomInt(1000, 9999).toString());
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'active' && canViewActiveTab) {
        setActiveTab('active');
      } else if (tabParam === 'banned' && canViewBannedTab) {
        setActiveTab('banned');
      } else if (tabParam === 'pending' && canViewPendingTab) {
        setActiveTab('pending');
      } else if (tabParam === 'password_resets' && canViewResetsTab) {
        setActiveTab('password_resets');
      }
    }
  }, [isTeacherUser, canViewActiveTab, canViewBannedTab, canViewPendingTab, canViewResetsTab]);

  // Ensure activeTab always falls on a permitted tab once permissions load
  useEffect(() => {
    if (!permsLoaded) return;
    if (activeTab === 'pending' && !canViewPendingTab) {
      if (canViewActiveTab) setActiveTab('active');
      else if (canViewResetsTab) setActiveTab('password_resets');
      else if (canViewBannedTab) setActiveTab('banned');
    } else if (activeTab === 'active' && !canViewActiveTab) {
      if (canViewPendingTab) setActiveTab('pending');
      else if (canViewResetsTab) setActiveTab('password_resets');
      else if (canViewBannedTab) setActiveTab('banned');
    } else if (activeTab === 'password_resets' && !canViewResetsTab) {
      if (canViewPendingTab) setActiveTab('pending');
      else if (canViewActiveTab) setActiveTab('active');
      else if (canViewBannedTab) setActiveTab('banned');
    } else if (activeTab === 'banned' && !canViewBannedTab) {
      if (canViewPendingTab) setActiveTab('pending');
      else if (canViewActiveTab) setActiveTab('active');
      else if (canViewResetsTab) setActiveTab('password_resets');
    }
  }, [permsLoaded, activeTab, canViewPendingTab, canViewActiveTab, canViewResetsTab, canViewBannedTab]);

  useEffect(() => {
    let mounted = true;
    fetchStudents().then(data => {
      if (mounted) {
        setStudents(data);
        setIsLoading(false);
      }
    });
    if (canHandleResets) {
      fetchPasswordResetRequests().then(res => {
        if (mounted && res.success) {
          setResetRequests(res.requests);
        }
      });
    }
    return () => { mounted = false; };
  }, [canHandleResets]);

  // Load Academic Records & Physical Hardware Devices when detailsTargetStudent changes
  useEffect(() => {
    if (!detailsTargetStudent) {
      setStudentCourses([]);
      setStudentDeviceDetails({ courseGroups: [], loginDevices: [] });
      return;
    }
    setLoadingAcademic(true);
    setLoadingDeviceDetails(true);
    setAdviceText('');
    setAdviceSuccess(false);

    (async () => {
      try {
        const [enrolledIds, all, devRes] = await Promise.all([
          fetchStudentEnrolledCourseIds(detailsTargetStudent.id, detailsTargetStudent.email),
          fetchAllCourses(),
          fetchStudentDevicesDetails(detailsTargetStudent.id),
        ]);
        const enrolled = all.filter(c => enrolledIds.includes(c.id));
        setStudentCourses(enrolled);
        if (devRes?.success) {
          setStudentDeviceDetails({
            courseGroups: devRes.courseGroups || [],
            loginDevices: devRes.loginDevices || [],
          });
        }
        setLoadingDeviceDetails(false);

        const progEntries = await Promise.all(
          enrolled.map(async (c) => [c.id, await fetchStudentProgress(detailsTargetStudent.id, c.id)] as const)
        );
        const progMaps: Record<string, Record<string, StudentItemProgressData>> = Object.fromEntries(progEntries);
        setStudentProgressMap(progMaps);
      } catch (err) {
        console.warn('Error loading academic details:', err);
      } finally {
        setLoadingAcademic(false);
        setLoadingDeviceDetails(false);
      }
    })();
  }, [detailsTargetStudent]);

  // Load course device bindings when resetDeviceTarget opens
  useEffect(() => {
    if (!resetDeviceTarget) {
      setResetDeviceCourseGroups([]);
      setSelectedResetCourseId('ALL');
      return;
    }
    setSelectedResetCourseId('ALL');
    fetchStudentDevicesDetails(resetDeviceTarget.id)
      .then((res) => {
        if (res?.success) {
          setResetDeviceCourseGroups(res.courseGroups || []);
        }
      })
      .catch(() => {});
  }, [resetDeviceTarget]);

  // Derived Data
  const cleanSearch = searchQuery.trim().toLowerCase();
  const matchesQuery = (s: ManagedStudentProfile) =>
    !cleanSearch ||
    s.fullName?.toLowerCase().includes(cleanSearch) ||
    s.phone?.includes(cleanSearch) ||
    s.email?.toLowerCase().includes(cleanSearch);

  const pendingStudents = students.filter(s => s.status === 'pending_review' && matchesQuery(s));
  const activeStudents = students.filter(s => s.status === 'active' && matchesQuery(s));
  const bannedStudents = students.filter(s => s.status === 'banned' && matchesQuery(s));
  const filteredResetRequests = resetRequests.filter(r => {
    const matchesText =
      !cleanSearch ||
      r.studentName?.toLowerCase().includes(cleanSearch) ||
      r.studentEmail?.toLowerCase().includes(cleanSearch) ||
      r.studentPhone?.includes(cleanSearch);
    if (!matchesText) return false;
    if (resetFilter === 'pending') return r.status === 'pending';
    if (resetFilter === 'approved') return r.status === 'approved';
    if (resetFilter === 'completed') return r.status === 'completed';
    if (resetFilter === 'rejected_expired') return r.status === 'expired' || r.status === 'rejected';
    return true;
  });
  const pendingResetRequests = resetRequests.filter(r => r.status === 'pending');
  const pendingResetCount = pendingResetRequests.length;
  const approvedResetCount = resetRequests.filter(r => r.status === 'approved').length;
  const completedResetCount = resetRequests.filter(r => r.status === 'completed').length;
  const rejectedExpiredResetCount = resetRequests.filter(r => r.status === 'rejected' || r.status === 'expired').length;
  const permittedAllResetCount = approvedResetCount + completedResetCount;
  const unpermittedAllResetCount = pendingResetCount + rejectedExpiredResetCount;

  // --- ACTIONS ---
  const toggleSelection = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const selectAll = (list: ManagedStudentProfile[]) => {
    if (selectedIds.length === list.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(list.map(s => s.id));
    }
  };

  const toggleResetSelection = (id: string) => {
    setSelectedResetIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const selectAllVisibleResets = () => {
    if (filteredResetRequests.length === 0) return;
    if (selectedResetIds.length === filteredResetRequests.length) {
      setSelectedResetIds([]);
    } else {
      setSelectedResetIds(filteredResetRequests.map(r => r.id));
    }
  };

  const selectAllPendingResets = () => {
    const visiblePending = filteredResetRequests.filter(r => r.status === 'pending');
    if (visiblePending.length === 0) return;
    const allPendingSelected = visiblePending.every(r => selectedResetIds.includes(r.id));
    if (allPendingSelected) {
      setSelectedResetIds([]);
    } else {
      setSelectedResetIds(visiblePending.map(r => r.id));
    }
  };

  const handleAction = async (ids: string[], action: 'accept' | 'accept_otp' | 'reject' | 'ban', otpValue?: string, reason?: string) => {
    if (ids.length === 0 || isBulkStudentLoading) return;
    setIsBulkStudentLoading(true);
    try {
      for (const id of ids) {
        if (action === 'accept') {
          await updateStudentStatus(id, 'active');
        } else if (action === 'accept_otp') {
          const otp = otpValue || secureRandomInt(1000, 9999).toString();
          await updateStudentStatus(id, 'pending_review', otp);
        } else if (action === 'reject') {
          await updateStudentStatus(id, 'rejected');
        } else if (action === 'ban') {
          await updateStudentStatus(id, 'banned', undefined, reason || 'حظر من قبل المعلم');
        }
      }

      // Refresh after actions
      await loadStudents();
      setSelectedIds([]);
      if (ids.length > 1) {
        setResetFeedback({
          type: 'success',
          text:
            action === 'accept'
              ? `تمت الموافقة الجماعية وتفعيل حسابات (${ids.length}) طالب بنجاح.`
              : action === 'reject'
              ? `تم رفض (${ids.length}) طلب بنجاح.`
              : `تم تنفيذ الإجراء لـ (${ids.length}) طالب بنجاح.`,
        });
      }
    } finally {
      setIsBulkStudentLoading(false);
    }
  };

  const confirmDeleteSingle = (id: string, name: string) => {
    setDeleteTarget({ ids: [id], name, type: 'single' });
  };

  const confirmDeleteBulk = (ids: string[]) => {
    if (ids.length === 0) return;
    setDeleteTarget({ ids, type: 'bulk' });
  };

  const executeDelete = async () => {
    if (!deleteTarget || deleteTarget.ids.length === 0) return;
    setIsDeleting(true);
    try {
      for (const id of deleteTarget.ids) {
        await deleteStudent(id);
      }
      await loadStudents();
      setSelectedIds([]);
      setDeleteTarget(null);
    } catch (err) {
      console.error('Failed to delete student:', err);
      alert('حدث خطأ أثناء حذف الطالب وفك قيد الجهاز');
    } finally {
      setIsDeleting(false);
    }
  };

  const executeResetDevice = async () => {
    if (!resetDeviceTarget) return;
    setIsResettingDevice(true);
    try {
      const targetCourse = selectedResetCourseId && selectedResetCourseId !== 'ALL' ? selectedResetCourseId : undefined;
      const res = await resetStudentDeviceLock(resetDeviceTarget.id, targetCourse);
      if (res.success) {
        setResetSuccessMessage(
          res.message ||
            `تم فك قيد أجهزة الطالب (${resetDeviceTarget.fullName}) بنجاح! يمكنه الآن الربط من جديد.`
        );
        await loadStudents();
      } else {
        alert(res.message || 'حدث خطأ أثناء فك قيد الجهاز');
      }
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع أثناء فك قيد الجهاز');
    } finally {
      setIsResettingDevice(false);
    }
  };

  const handleResetCourseDevicesInline = async (studentId: string, courseId: string, courseTitle: string) => {
    const res = await resetStudentDeviceLock(studentId, courseId);
    if (res.success) {
      const updated = await fetchStudentDevicesDetails(studentId);
      if (updated?.success) {
        setStudentDeviceDetails({
          courseGroups: updated.courseGroups || [],
          loginDevices: updated.loginDevices || [],
        });
      }
      alert(`تم فك قيد الأجهزة في كورس (${courseTitle}) بنجاح.`);
    } else {
      alert(res.message || 'تعذر فك القيد');
    }
  };

  const handleCreateNewStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateStudentError('');
    setCreatedStudentSuccess(null);

    if (!newStudentForm.fullName || !newStudentForm.email || !newStudentForm.phone || !newStudentForm.password) {
      setCreateStudentError('يرجى تعبئة كافة الحقول الإلزامية');
      return;
    }

    setIsCreatingStudent(true);
    try {
      const res = await createStudentByTeacher(newStudentForm);
      if (res.success) {
        setCreatedStudentSuccess(res.student);
        await loadStudents();
      } else {
        setCreateStudentError(res.message || 'حدث خطأ أثناء تسجيل الطالب');
      }
    } catch (err: any) {
      setCreateStudentError(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsCreatingStudent(false);
    }
  };

  const handleUnlockMasterKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = masterKey.trim();

    if (enteredCaptcha.trim() !== captchaCode) {
      setMasterKeyError('رمز التحقق البشري غير صحيح! يرجى كتابة الـ 4 أرقام الموضحة.');
      return;
    }

    if (!cleanKey) {
      setMasterKeyError('يرجى إدخال كلمة المرور الرئيسية.');
      return;
    }

    try {
      const { revealStudentPasswordsAction } = await import('@/app/actions/studentActions');
      const res = await revealStudentPasswordsAction(cleanKey);
      if (!res.success || !res.emailMap) {
        setMasterKeyError(res.message || 'كلمة المرور الرئيسية غير صحيحة! يرجى إدخال المفتاح السري المعتمد.');
        return;
      }

      setStudents(prev => prev.map(s => ({
        ...s,
        email: res.emailMap[s.id] || s.email,
      })));

      setIsMasterKeyUnlocked(true);
      setShowMasterKeyModal(false);
      setMasterKey('');
      setEnteredCaptcha('');
      setMasterKeyError('');
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('mr_radwan_master_unlocked', 'true');
      }
    } catch {
      setMasterKeyError('تعذر الاتصال بالخادم للتحقق من المفتاح السري.');
    }
  };

  const handleAuthorizePasswordReset = async (studentId: string, requestId?: string) => {
    const actionKey = requestId || studentId;
    setResetActionId(actionKey);
    setResetFeedback(null);
    try {
      const res = await authorizeStudentPasswordResetByTeacher(studentId, requestId);
      if (res.success) {
        setResetFeedback({ type: 'success', text: res.message || 'تم منح الصلاحية للطالب بنجاح!' });
        setSelectedResetIds(prev =>
          prev.filter(id => {
            const matched = resetRequests.find(r => r.id === id);
            return matched ? matched.studentId !== studentId : id !== requestId;
          })
        );
        await loadResetRequests();
      } else {
        setResetFeedback({ type: 'error', text: res.message || 'تعذر منح الصلاحية' });
      }
    } catch (err: any) {
      setResetFeedback({ type: 'error', text: err?.message || 'حدث خطأ غير متوقع' });
    } finally {
      setResetActionId(null);
    }
  };

  const handleRevokePasswordReset = async (requestId: string, studentId: string) => {
    setResetActionId(requestId);
    setResetFeedback(null);
    try {
      const res = await revokePasswordResetByTeacher(requestId, studentId);
      if (res.success) {
        setResetFeedback({ type: 'success', text: res.message || 'تم إلغاء الإذن بنجاح' });
        setSelectedResetIds(prev =>
          prev.filter(id => {
            const matched = resetRequests.find(r => r.id === id);
            return matched ? matched.studentId !== studentId : id !== requestId;
          })
        );
        await loadResetRequests();
      } else {
        setResetFeedback({ type: 'error', text: res.message || 'تعذر تنفيذ العملية' });
      }
    } catch (err: any) {
      setResetFeedback({ type: 'error', text: err?.message || 'حدث خطأ غير متوقع' });
    } finally {
      setResetActionId(null);
    }
  };

  const handleBulkAuthorizeResets = async (itemsToApprove?: PasswordResetRequestItem[]) => {
    const sourceItems =
      itemsToApprove ||
      resetRequests.filter(r => selectedResetIds.includes(r.id));

    if (sourceItems.length === 0) return;

    setIsBulkResetProcessing(true);
    setResetFeedback(null);
    try {
      const targets = sourceItems.map(r => ({
        studentId: r.studentId,
        requestId: r.status === 'pending' ? r.requestId : undefined,
      }));
      const res = await bulkAuthorizePasswordResetByTeacher(targets);
      if (res.success) {
        setResetFeedback({ type: 'success', text: res.message });
        setSelectedResetIds([]);
        await loadResetRequests();
      } else {
        setResetFeedback({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setResetFeedback({ type: 'error', text: err?.message || 'حدث خطأ أثناء التنفيذ الجماعي' });
    } finally {
      setIsBulkResetProcessing(false);
    }
  };

  const handleBulkRevokeResets = async () => {
    const selectedItems = resetRequests.filter(
      r => selectedResetIds.includes(r.id) && (r.status === 'pending' || r.status === 'approved')
    );
    if (selectedItems.length === 0) {
      setResetFeedback({ type: 'error', text: 'الطلبات المحددة مكتملة أو منتهية بالفعل ولا تتطلب إلغاء.' });
      return;
    }

    setIsBulkResetProcessing(true);
    setResetFeedback(null);
    try {
      const targets = selectedItems.map(r => ({
        studentId: r.studentId,
        requestId: r.requestId,
      }));
      const res = await bulkRevokePasswordResetByTeacher(targets);
      if (res.success) {
        setResetFeedback({ type: 'success', text: res.message });
        setSelectedResetIds([]);
        await loadResetRequests();
      } else {
        setResetFeedback({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setResetFeedback({ type: 'error', text: err?.message || 'حدث خطأ أثناء الإلغاء الجماعي' });
    } finally {
      setIsBulkResetProcessing(false);
    }
  };

  const executeResetPurge = async () => {
    if (!resetPurgeConfirm || isBulkResetProcessing) return;
    setIsBulkResetProcessing(true);
    setResetFeedback(null);
    try {
      const res =
        resetPurgeConfirm.mode === 'ids'
          ? await deletePasswordResetRequests(resetPurgeConfirm.ids || [])
          : await purgePasswordResetRequestsByCategory(resetPurgeConfirm.category || 'all');

      if (res.success) {
        setResetFeedback({ type: 'success', text: res.message });
        setSelectedResetIds([]);
        setResetPurgeConfirm(null);
        await loadResetRequests();
      } else {
        setResetFeedback({ type: 'error', text: res.message || 'تعذر الحذف من قاعدة البيانات.' });
      }
    } catch (err: any) {
      setResetFeedback({ type: 'error', text: err?.message || 'حدث خطأ أثناء الحذف من قاعدة البيانات.' });
    } finally {
      setIsBulkResetProcessing(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageTargetStudent || !messageTitle.trim() || !messageContent.trim()) return;
    setIsSendingMessage(true);
    try {
      await sendMessage({
        senderId: isTeacherUser ? 'teacher' : (currentUser?.id || 'assistant'),
        senderName: isTeacherUser ? 'مستر محمد رضوان' : (currentUser?.fullName || 'فريق المساعدين'),
        senderRole: isTeacherUser ? 'teacher' : 'assistant',
        recipientStudentId: messageTargetStudent.id,
        recipientStudentName: messageTargetStudent.fullName,
        isBroadcast: false,
        title: messageTitle.trim(),
        content: messageContent.trim(),
      });
      setMessageSentSuccess(true);
      setTimeout(() => {
        setMessageSentSuccess(false);
        setMessageTargetStudent(null);
        setMessageTitle('');
        setMessageContent('');
      }, 1800);
    } catch (err) {
      console.error(err);
      alert('حدث خطأ أثناء إرسال الرسالة');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleSendAdvice = async () => {
    if (!detailsTargetStudent || !adviceText.trim()) return;
    setSendingAdvice(true);
    try {
      await sendMessage({
        senderId: isTeacherUser ? 'teacher' : (currentUser?.id || 'assistant'),
        senderName: isTeacherUser ? 'مستر محمد رضوان' : (currentUser?.fullName || 'فريق المساعدين'),
        senderRole: isTeacherUser ? 'teacher' : 'assistant',
        recipientStudentId: detailsTargetStudent.id,
        recipientStudentName: detailsTargetStudent.fullName,
        isBroadcast: false,
        title: isTeacherUser
          ? '🌟 توجيه ونصيحة أكاديمية خاصة من مستر محمد رضوان'
          : `🌟 توجيه أكاديمي من ${currentUser?.fullName || 'فريق المساعدين'}`,
        content: adviceText.trim(),
      });
      setAdviceSuccess(true);
      setTimeout(() => {
        setAdviceSuccess(false);
        setAdviceText('');
      }, 2500);
    } catch (err) {
      console.error(err);
      alert('حدث خطأ أثناء إرسال النصيحة');
    } finally {
      setSendingAdvice(false);
    }
  };

  const handleGrantExtraAttempt = async (courseId: string, itemId: string) => {
    if (!detailsTargetStudent) return;
    const res = await grantStudentExtraAttempts(detailsTargetStudent.id, courseId, itemId, 1, false, 'منحة استثنائية من المعلم');
    if (res.success) {
      alert(res.message);
      const updatedProg = await fetchStudentProgress(detailsTargetStudent.id, courseId);
      setStudentProgressMap(prev => ({ ...prev, [courseId]: updatedProg }));
    } else {
      alert(res.message || 'فشلت عملية منح المحاولة');
    }
  };

  const handleResetItemProgress = async (courseId: string, itemId: string) => {
    if (!detailsTargetStudent) return;
    const res = await resetStudentItemProgress(detailsTargetStudent.id, courseId, itemId, 'تصفير شامل للمحاولات والدرجات');
    if (res.success) {
      alert(res.message);
      const updatedProg = await fetchStudentProgress(detailsTargetStudent.id, courseId);
      setStudentProgressMap(prev => ({ ...prev, [courseId]: updatedProg }));
    } else {
      alert(res.message || 'فشلت إعادة التعيين');
    }
  };

  const executeBan = async () => {
    if (!banTargetStudent) return;
    setIsSubmittingBan(true);
    try {
      await updateStudentStatus(banTargetStudent.id, 'banned', undefined, banReason || 'طالب مشاغب / مخالفة تعليمات المنصة');
      await loadStudents();
      setBanTargetStudent(null);
      setBanReason('');
    } catch (err) {
      console.error(err);
      alert('حدث خطأ أثناء حظر الطالب');
    } finally {
      setIsSubmittingBan(false);
    }
  };

  // --- RENDER HELPERS ---
  const renderPendingCard = (student: ManagedStudentProfile) => {
    const linkedAccounts = student.linkedDeviceAccounts || [];
    return (
    <motion.div 
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      key={student.id}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm hover:shadow-lg transition-all"
    >
      <div className="flex flex-col md:flex-row gap-6">
        <div className="flex items-start gap-4 flex-1">
          {(canApprove || canDelete) && (
            <input 
              type="checkbox" 
              checked={selectedIds.includes(student.id)}
              onChange={() => toggleSelection(student.id)}
              className="mt-2 w-5 h-5 rounded-md border-slate-300 text-violet-600 focus:ring-violet-500"
            />
          )}
          <button
            type="button"
            onClick={() => setPreviewPhotoStudent(student)}
            title="انقر لتكبير صورة هوية الطالب"
            className="group relative cursor-pointer focus:outline-none focus:ring-2 focus:ring-violet-500 rounded-2xl shrink-0"
          >
            <Image width={64} height={64} src={student.avatarUrl || 'https://i.pravatar.cc/150'} alt={student.fullName || ''} unoptimized className="w-16 h-16 rounded-2xl object-cover border-2 border-slate-100 dark:border-slate-800 group-hover:scale-105 transition-transform shadow-sm" referrerPolicy="no-referrer" />
            <span className="absolute inset-0 bg-black/40 rounded-2xl opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[10px] font-bold transition-opacity">
              تكبير
            </span>
          </button>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              {student.fullName}
              <span className="px-2 py-0.5 text-xs rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 font-bold">
                قيد المراجعة
              </span>
            </h3>
            <div className="flex flex-wrap gap-4 mt-3 text-sm font-semibold text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5"><Phone className="w-4 h-4" /> {student.phone}</span>
              <span className="flex items-center gap-1.5"><Shield className="w-4 h-4" /> ولي الأمر: {student.parentPhone || 'غير متوفر'}</span>
              <span className="flex items-center gap-1.5 font-mono text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-bold" title={student.deviceFingerprint || ''}>
                <MonitorSmartphone className="w-3.5 h-3.5 text-violet-500" />
                <span>سيريال الجهاز: {student.deviceFingerprint ? `${student.deviceFingerprint.slice(0, 14)}...` : 'غير متوفر'}</span>
              </span>
            </div>
            
            <div className="flex flex-wrap gap-4 mt-2 text-xs font-bold text-slate-400">
              <span>المرحلة: {student.stage === 'middle' ? 'الإعدادية' : 'الثانوية'}</span>
              <span>• الصف: {student.grade}</span>
              <span>• النظام: {student.educationType === 'general' ? 'عام' : 'أزهر'}</span>
            </div>

            {/* Linked Device Accounts Chain Alert */}
            {linkedAccounts.length > 0 && (
              <div className="mt-3 p-3 bg-amber-500/10 border border-amber-500/25 rounded-2xl text-right">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-black">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>تنبيه سلسلة الأجهزة: مسجل على نفس هذا السيريال ({linkedAccounts.length}) حسابات أخرى:</span>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {linkedAccounts.map((linked: LinkedDeviceAccount) => (
                    <div key={linked.id} className="inline-flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800/60 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200 shadow-sm">
                      <Users className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>{linked.fullName}</span>
                      <span className="text-[11px] text-slate-400 font-mono" dir="ltr">({linked.phone})</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                        linked.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400' :
                        linked.status === 'pending_review' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400' :
                        'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400'
                      }`}>
                        {linked.status === 'active' ? 'مفعل' : linked.status === 'pending_review' ? 'قيد المراجعة' : 'محظور'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {student.whatsapp_otp && (
              <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/40 rounded-xl text-xs font-black text-amber-700 dark:text-amber-400">
                <Key className="w-3.5 h-3.5" />
                <span>رمز التفعيل عبر SMS: <strong className="font-mono text-sm tracking-wider text-slate-900 dark:text-white">{student.whatsapp_otp}</strong></span>
              </div>
            )}
          </div>
        </div>

        {/* Zero-Knowledge Security & Contact Box */}
        <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl flex flex-col justify-center gap-2 min-w-[240px] border border-slate-100 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-400">البريد الإلكتروني:</div>
          <div className="text-sm font-black text-slate-800 dark:text-slate-200 truncate" dir="ltr">
            {canRevealMasterEmail && isMasterKeyUnlocked ? student.email : '••••••••••@•••.com'}
          </div>
          <div className="text-xs font-bold text-slate-400 mt-2">أمان كلمة المرور:</div>
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/50">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>مشفرة أحادياً (لا يمكن كشفها)</span>
          </div>
          {canRevealMasterEmail && !isMasterKeyUnlocked && (
            <button 
              onClick={() => { refreshCaptcha(); setShowMasterKeyModal(true); }}
              className="mt-2 text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline flex items-center gap-1"
            >
              <Key className="w-3.5 h-3.5" /> كشف البريد الإلكتروني (Master Key)
            </button>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      {(canApprove || canBan || canManageDevices || canDelete) && (
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {canApprove && (
              <>
                <button 
                  onClick={() => handleAction([student.id], 'accept')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <Check className="w-4 h-4" /> موافقة الطلب بلا تأكيد
                </button>
                <button 
                  onClick={() => handleAction([student.id], 'accept_otp')}
                  className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <Key className="w-4 h-4" /> موافقة بتأكيد (كود SMS)
                </button>
                <button 
                  onClick={() => handleAction([student.id], 'reject')}
                  className="px-4 py-2 bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-400 hover:bg-rose-100 rounded-xl font-bold text-xs transition-colors"
                >
                  رفض الطلب
                </button>
              </>
            )}
            {canBan && (
              <button 
                onClick={() => { setBanTargetStudent(student); setBanReason(''); }}
                className="px-4 py-2 bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200 rounded-xl font-bold text-xs transition-colors"
              >
                حظر الجهاز
              </button>
            )}
            {canManageDevices && (
              <button 
                onClick={() => { setResetDeviceTarget(student); setResetSuccessMessage(''); }}
                className="px-3 py-2 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 hover:bg-amber-100 rounded-xl font-bold text-xs transition-colors flex items-center gap-1"
                title="فك قيد الجهاز"
              >
                <RotateCcw className="w-3.5 h-3.5" /> فك قيد الجهاز
              </button>
            )}
          </div>

          {canDelete && (
            <button 
              onClick={() => confirmDeleteSingle(student.id, student.fullName)}
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-all"
              title="حذف الطالب وفك قيد جهازه"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </motion.div>
    );
  };

  const renderActiveCard = (student: ManagedStudentProfile) => {
    const linkedAccounts = student.linkedDeviceAccounts || [];
    return (
    <motion.div 
      layout
      key={student.id}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPreviewPhotoStudent(student)}
            title="انقر لتكبير صورة هوية الطالب"
            className="group relative cursor-pointer focus:outline-none focus:ring-2 focus:ring-violet-500 rounded-2xl shrink-0"
          >
            <Image width={48} height={48} src={student.avatarUrl || 'https://i.pravatar.cc/150'} alt={student.fullName} unoptimized className="w-12 h-12 rounded-2xl object-cover border border-slate-100 dark:border-slate-800 group-hover:scale-105 transition-transform" referrerPolicy="no-referrer" />
            <span className="absolute inset-0 bg-black/40 rounded-2xl opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[9px] font-bold transition-opacity">
              تكبير
            </span>
          </button>
          <div>
            <h4 className="font-black text-slate-900 dark:text-white text-base">{student.fullName}</h4>
            <div className="flex items-center gap-2 mt-1 text-xs text-slate-400 font-bold">
              <span>{student.stage === 'middle' ? 'الإعدادية' : 'الثانوية'} - الصف {student.grade}</span>
              <span>• {student.educationType === 'general' ? 'عام' : 'أزهر'}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {canManageDevices && (
            <button 
              onClick={() => { setResetDeviceTarget(student); setResetSuccessMessage(''); }}
              className="p-2 text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/30 rounded-xl transition-colors"
              title="فك قيد الجهاز وإتاحة الدخول من جهاز جديد"
            >
              <RotateCcw className="w-5 h-5" />
            </button>
          )}
          {canDelete && (
            <button 
              onClick={() => confirmDeleteSingle(student.id, student.fullName)} 
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-colors"
              title="حذف وفك قيد الجهاز نهائياً"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          {canBan && (
            <button 
              onClick={() => { setBanTargetStudent(student); setBanReason(''); }} 
              className="p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl transition-colors" 
              title="إيقاف / حظر"
            >
              <ShieldBan className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3 mt-6 pt-6 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between text-sm">
          <span className="font-bold text-slate-500">الهاتف:</span>
          <span className="font-bold text-slate-900 dark:text-white" dir="ltr">{student.phone}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="font-bold text-slate-500">البريد الإلكتروني:</span>
          {canRevealMasterEmail && isMasterKeyUnlocked ? (
            <span className="font-bold text-slate-900 dark:text-white truncate max-w-[200px]" dir="ltr">{student.email}</span>
          ) : (
            <span className="text-slate-400 font-mono text-xs" dir="ltr">{student.email}</span>
          )}
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="font-bold text-slate-500">كلمة المرور:</span>
          <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" /> مشفرة أحادياً (سرية)
          </span>
        </div>

        <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="font-bold text-slate-500">سيريال الجهاز:</span>
          <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded truncate max-w-[180px]" title={student.deviceFingerprint || ''}>
            {student.deviceFingerprint ? `${student.deviceFingerprint.slice(0, 16)}...` : 'غير متوفر'}
          </span>
        </div>

        {linkedAccounts.length > 0 && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs">
            <span className="text-amber-600 dark:text-amber-400 font-bold block mb-1">
              ⚠️ مشترك مع ({linkedAccounts.length}) حسابات على نفس الجهاز:
            </span>
            <div className="flex flex-wrap gap-1">
              {linkedAccounts.map((linked: LinkedDeviceAccount) => (
                <span key={linked.id} className="text-[10px] px-1.5 py-0.5 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded font-bold text-slate-700 dark:text-slate-300">
                  {linked.fullName} ({linked.status === 'active' ? 'مفعل' : 'قيد المراجعة'})
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {canRevealMasterEmail && !isMasterKeyUnlocked && (
        <button 
          onClick={() => { refreshCaptcha(); setShowMasterKeyModal(true); }} 
          className="mt-4 w-full flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl font-bold text-xs transition-colors"
        >
          <Lock className="w-3.5 h-3.5" /> كشف البريد الإلكتروني الكامل (Master Key)
        </button>
      )}

      {canHandleResets && (
        <button
          type="button"
          onClick={() => handleAuthorizePasswordReset(student.id)}
          disabled={resetActionId === student.id}
          className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 border border-amber-200/70 dark:border-amber-800/50 rounded-xl font-bold text-xs transition-colors disabled:opacity-60"
        >
          {resetActionId === student.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
          <span>السماح للطالب بإنشاء كلمة مرور جديدة</span>
        </button>
      )}

      <div className="mt-3 flex gap-2">
        {allowMessaging && (
          <button 
            onClick={() => {
              setMessageTargetStudent(student);
              setMessageTitle('');
              setMessageContent('');
            }}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-violet-50 text-violet-600 dark:bg-violet-900/20 dark:text-violet-400 hover:bg-violet-100 dark:hover:bg-violet-900/40 rounded-xl font-bold text-sm transition-colors"
          >
            <Mail className="w-4 h-4" /> مراسلة
          </button>
        )}
        <button 
          onClick={() => setDetailsTargetStudent(student)}
          className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl font-bold text-sm transition-colors"
        >
          <Users className="w-4 h-4" /> تفاصيل أكثر
        </button>
      </div>
    </motion.div>
    );
  };

  const renderBannedCard = (student: ManagedStudentProfile) => (
    <motion.div 
      layout
      key={student.id}
      className="bg-rose-50/30 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 rounded-3xl p-6 shadow-sm flex flex-col justify-between"
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <Image width={48} height={48} src={student.avatarUrl || 'https://i.pravatar.cc/150'} alt={student.fullName} unoptimized className="w-12 h-12 rounded-2xl object-cover border border-rose-200 dark:border-rose-800 opacity-70" referrerPolicy="no-referrer" />
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-black text-slate-900 dark:text-white text-base">{student.fullName}</h4>
              <span className="bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                <ShieldBan className="w-3 h-3" /> محظور نهائياً
              </span>
            </div>
            <div className="flex items-center gap-2 mt-1 text-xs text-slate-400 font-bold">
              <span>{student.stage === 'middle' ? 'الإعدادية' : 'الثانوية'} - الصف {student.grade}</span>
              <span>• {student.educationType === 'general' ? 'عام' : 'أزهر'}</span>
            </div>
          </div>
        </div>
        {canDelete && (
          <button 
            onClick={() => confirmDeleteSingle(student.id, student.fullName)} 
            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-colors"
            title="حذف نهائي وسحب البيانات"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="mt-4 p-3 bg-rose-100/60 dark:bg-rose-950/60 rounded-2xl border border-rose-200 dark:border-rose-800/80">
        <p className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5 mb-1">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" /> سبب الحظر المسجل:
        </p>
        <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mr-5">
          {student.banReason || 'حظر أمني شامل بقرار الإدارة وإغلاق بصمات الأجهزة المسجلة.'}
        </p>
      </div>

      <div className="space-y-2 mt-4 pt-4 border-t border-rose-200/60 dark:border-rose-900/40 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500">الهاتف:</span>
          <span className="font-bold text-slate-800 dark:text-slate-200" dir="ltr">{student.phone}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500">ولي الأمر:</span>
          <span className="font-bold text-slate-800 dark:text-slate-200" dir="ltr">{student.parentPhone || 'غير مسجل'}</span>
        </div>
      </div>

      {canBan && (
        <div className="mt-5 flex gap-2">
          <button 
            onClick={() => handleAction([student.id], 'accept')}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs transition-colors shadow-sm"
          >
            <CheckCircle2 className="w-4 h-4" /> فك الحظر وتفعيل الحساب
          </button>
        </div>
      )}
    </motion.div>
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 dark:text-white">إدارة الطلاب</h1>
          <p className="text-slate-500 dark:text-slate-400 font-bold mt-1">التحكم الكامل في تسجيلات الطلاب والبيانات الحساسة</p>
        </div>
        
        {/* Actions & Search */}
        <div className="flex flex-wrap items-center gap-3">
          {canCreate && (
            <button
              onClick={() => {
                setShowAddStudentModal(true);
                setCreateStudentError('');
                setCreatedStudentSuccess(null);
                setNewStudentForm({
                  fullName: '',
                  email: '',
                  phone: '',
                  password: '',
                  stage: 'high',
                  grade: 1,
                  educationType: 'general',
                  parentPhone: '',
                });
              }}
              className="px-4 py-3 bg-violet-600 hover:bg-violet-700 text-white rounded-2xl font-black text-sm flex items-center gap-2 transition-all shadow-md shadow-violet-600/20"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل طالب يدوي استثنائي</span>
            </button>
          )}

          <div className="relative w-full md:w-64">
            <input 
              type="text" 
              placeholder="ابحث عن طالب..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl pl-4 pr-11 py-3 text-sm font-bold focus:ring-2 focus:ring-violet-500 focus:border-transparent outline-none transition-all"
            />
            <Search className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2" />
          </div>
        </div>
      </div>

      {/* Feedback Toast Banner for Teacher Password Reset Actions */}
      {resetFeedback && (
        <div className={`p-4 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 ${
          resetFeedback.type === 'success'
            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
        }`}>
          <div className="flex items-center gap-2">
            {resetFeedback.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
            <span>{resetFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setResetFeedback(null)}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex p-1 bg-slate-200/50 dark:bg-slate-800/50 rounded-2xl w-fit flex-wrap gap-1">
        {canViewPendingTab && (
          <button 
            onClick={() => { setActiveTab('pending'); setSelectedIds([]); }}
            className={`px-5 py-2.5 rounded-xl font-black text-sm transition-all ${activeTab === 'pending' ? 'bg-white dark:bg-slate-700 text-violet-600 dark:text-violet-400 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            طلبات الانضمام 
            <span className="mr-2 inline-flex items-center justify-center bg-orange-100 text-orange-600 dark:bg-orange-900/50 dark:text-orange-400 text-xs px-2 py-0.5 rounded-full">{students.filter(s => s.status === 'pending_review').length}</span>
          </button>
        )}
        {canViewActiveTab && (
          <button 
            onClick={() => { setActiveTab('active'); setSelectedIds([]); }}
            className={`px-5 py-2.5 rounded-xl font-black text-sm transition-all ${activeTab === 'active' ? 'bg-white dark:bg-slate-700 text-violet-600 dark:text-violet-400 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            المقيدين بالفعل
            <span className="mr-2 inline-flex items-center justify-center bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-400 text-xs px-2 py-0.5 rounded-full">{students.filter(s => s.status === 'active').length}</span>
          </button>
        )}
        {canViewResetsTab && (
          <button 
            onClick={() => { setActiveTab('password_resets'); setSelectedIds([]); loadResetRequests(); }}
            className={`px-5 py-2.5 rounded-xl font-black text-sm transition-all flex items-center gap-1.5 ${activeTab === 'password_resets' ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            <KeyRound className="w-4 h-4" />
            <span>طلبات استعادة كلمة المرور</span>
            <span className={`mr-1 inline-flex items-center justify-center text-xs px-2 py-0.5 rounded-full ${
              pendingResetCount > 0
                ? 'bg-amber-500 text-white font-black'
                : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
            }`}>
              {pendingResetCount}
            </span>
          </button>
        )}
        {canViewBannedTab && (
          <button 
            onClick={() => { setActiveTab('banned'); setSelectedIds([]); }}
            className={`px-5 py-2.5 rounded-xl font-black text-sm transition-all ${activeTab === 'banned' ? 'bg-white dark:bg-slate-700 text-rose-600 dark:text-rose-400 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            المحظورين أمنياً
            <span className="mr-2 inline-flex items-center justify-center bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-400 text-xs px-2 py-0.5 rounded-full">{students.filter(s => s.status === 'banned').length}</span>
          </button>
        )}
      </div>

      {/* Content Area */}
      <div>
        {isLoading ? (
          <div className="text-center py-20">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-violet-600" />
            <p className="mt-2 text-sm font-bold text-slate-400">جاري تحميل بيانات الطلاب...</p>
          </div>
        ) : activeTab === 'pending' && canViewPendingTab ? (
          <div className="space-y-4">
            {/* Bulk Actions Header */}
            {selectedIds.length > 0 && (canApprove || canDelete) && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/60 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-violet-600 text-white flex items-center justify-center text-xs font-black">
                    {selectedIds.length}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white text-sm">طالب تم تحديدهم</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canApprove && (
                    <>
                      <button
                        disabled={isBulkStudentLoading}
                        onClick={() => handleAction(selectedIds, 'accept')}
                        className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors disabled:opacity-60 flex items-center gap-1"
                      >
                        {isBulkStudentLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>موافقة جماعية</span>
                      </button>
                      <button
                        disabled={isBulkStudentLoading}
                        onClick={() => handleAction(selectedIds, 'accept_otp')}
                        className="px-3 py-1.5 bg-violet-600 text-white rounded-xl text-xs font-bold hover:bg-violet-700 transition-colors disabled:opacity-60"
                      >
                        تأكيد برقم سري موحد
                      </button>
                      <button
                        disabled={isBulkStudentLoading}
                        onClick={() => handleAction(selectedIds, 'reject')}
                        className="px-3 py-1.5 bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 rounded-xl text-xs font-bold hover:bg-rose-200 transition-colors disabled:opacity-60"
                      >
                        رفض المحدد
                      </button>
                    </>
                  )}
                  {canDelete && (
                    <button
                      disabled={isBulkStudentLoading}
                      onClick={() => confirmDeleteBulk(selectedIds)}
                      className="px-3 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors flex items-center gap-1 disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> حذف وفك قيد
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Select All Row */}
            {(canApprove || canDelete) && (
              <div className="flex items-center px-4 py-2">
                <input 
                  type="checkbox" 
                  checked={selectedIds.length === pendingStudents.length && pendingStudents.length > 0}
                  onChange={() => selectAll(pendingStudents)}
                  className="w-5 h-5 rounded-md border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span className="mr-3 font-bold text-slate-500 text-sm">تحديد الكل</span>
              </div>
            )}

            <div className="space-y-4">
              {pendingStudents.length > 0 ? (
                pendingStudents.map(student => renderPendingCard(student))
              ) : (
                <div className="text-center py-20 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
                  <UserCheck className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
                  <h3 className="text-lg font-black text-slate-500 dark:text-slate-400">لا توجد طلبات انضمام جديدة!</h3>
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'active' && canViewActiveTab ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {activeStudents.length > 0 ? (
              activeStudents.map(student => renderActiveCard(student))
            ) : (
              <div className="col-span-full text-center py-20 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
                <Users className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
                <h3 className="text-lg font-black text-slate-500 dark:text-slate-400">لا يوجد طلاب مقيدين يطابقون بحثك!</h3>
              </div>
            )}
          </div>
        ) : activeTab === 'password_resets' && canViewResetsTab ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm">تصاريح استعادة كلمة المرور (مخصصة للإدارة المعتمدة)</h3>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                    كلمات مرور الطلاب مشفرة أحادياً؛ يمكنك قبول طلب واحد بعينه، أو تحديد مجموعة معينة، أو تحديد الكل دفعة واحدة.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pendingResetCount > 0 && (
                  <button
                    type="button"
                    disabled={isBulkResetProcessing}
                    onClick={() => handleBulkAuthorizeResets(pendingResetRequests)}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60"
                  >
                    {isBulkResetProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>موافقة على كل المنتظرين ({pendingResetCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadResetRequests()}
                  className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تحديث القائمة</span>
                </button>
              </div>
            </div>

            {/* Filter Pills & Bulk Selection Bar */}
            {resetRequests.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setResetFilter('all'); setSelectedResetIds([]); }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${resetFilter === 'all' ? 'bg-violet-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}
                    >
                      الكل ({resetRequests.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setResetFilter('pending'); setSelectedResetIds([]); }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${resetFilter === 'pending' ? 'bg-amber-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}
                    >
                      بانتظار السماح ({pendingResetCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setResetFilter('approved'); setSelectedResetIds([]); }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${resetFilter === 'approved' ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}
                    >
                      مسموح حالياً ({approvedResetCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setResetFilter('completed'); setSelectedResetIds([]); }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${resetFilter === 'completed' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}
                    >
                      تم التغيير ({completedResetCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setResetFilter('rejected_expired'); setSelectedResetIds([]); }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${resetFilter === 'rejected_expired' ? 'bg-rose-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}
                    >
                      مرفوض / منتهي ({rejectedExpiredResetCount})
                    </button>
                  </div>

                  {filteredResetRequests.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3">
                      {filteredResetRequests.some(r => r.status === 'pending') && (
                        <button
                          type="button"
                          onClick={selectAllPendingResets}
                          className="px-3 py-1.5 rounded-xl text-xs font-black bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 transition-colors"
                        >
                          {filteredResetRequests.filter(r => r.status === 'pending').every(r => selectedResetIds.includes(r.id))
                            ? 'إلغاء تحديد المنتظرين'
                            : `تحديد كل المنتظرين (${filteredResetRequests.filter(r => r.status === 'pending').length})`}
                        </button>
                      )}

                      <label className="inline-flex items-center gap-2 cursor-pointer select-none px-2 py-1">
                        <input
                          type="checkbox"
                          checked={selectedResetIds.length === filteredResetRequests.length && filteredResetRequests.length > 0}
                          onChange={selectAllVisibleResets}
                          className="w-5 h-5 rounded-md border-slate-300 text-violet-600 focus:ring-violet-500"
                        />
                        <span className="font-bold text-slate-600 dark:text-slate-300 text-xs sm:text-sm">
                          تحديد الكل ({filteredResetRequests.length})
                        </span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Real Database Purge Toolbar (Separates Permitted vs Unpermitted cleanup) */}
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-700 dark:text-slate-200">
                    <Trash2 className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>تنظيف السجل من قاعدة البيانات (لتخفيف الحمل):</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {permittedAllResetCount > 0 && (
                      <button
                        type="button"
                        disabled={isBulkResetProcessing}
                        onClick={() =>
                          setResetPurgeConfirm({
                            mode: 'category',
                            category: 'permitted_all',
                            count: permittedAllResetCount,
                            title: 'حذف جميع من تم السماح لهم',
                            description:
                              'سيتم حذف جميع السجلات المسموح لها حالياً أو التي أتمت تغيير كلمة المرور نهائياً من قاعدة البيانات (لن تتأثر كلمات مرور الطلاب الحالية).',
                          })
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-black bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 transition-colors"
                      >
                        حذف من تم السماح لهم ({permittedAllResetCount})
                      </button>
                    )}
                    {unpermittedAllResetCount > 0 && (
                      <button
                        type="button"
                        disabled={isBulkResetProcessing}
                        onClick={() =>
                          setResetPurgeConfirm({
                            mode: 'category',
                            category: 'unpermitted_all',
                            count: unpermittedAllResetCount,
                            title: 'حذف جميع من لم يُسمح لهم',
                            description:
                              'سيتم حذف جميع طلبات الانتظار والطلبات المرفوضة والمنتهية نهائياً من قاعدة البيانات.',
                          })
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-black bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 transition-colors"
                      >
                        حذف من لم يُسمح لهم ({unpermittedAllResetCount})
                      </button>
                    )}
                    {completedResetCount > 0 && (
                      <button
                        type="button"
                        disabled={isBulkResetProcessing}
                        onClick={() =>
                          setResetPurgeConfirm({
                            mode: 'category',
                            category: 'completed',
                            count: completedResetCount,
                            title: 'حذف من أتمّوا التغيير فقط',
                            description: 'سيتم حذف سجلات الطلاب الذين قاموا بالفعل بتغيير كلمة المرور بنجاح من قاعدة البيانات.',
                          })
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        حذف المكتملين ({completedResetCount})
                      </button>
                    )}
                    {rejectedExpiredResetCount > 0 && (
                      <button
                        type="button"
                        disabled={isBulkResetProcessing}
                        onClick={() =>
                          setResetPurgeConfirm({
                            mode: 'category',
                            category: 'rejected_expired',
                            count: rejectedExpiredResetCount,
                            title: 'حذف المرفوضين والمنتهين',
                            description: 'سيتم حذف جميع السجلات المرفوضة والمنتهية الصلاحية نهائياً من قاعدة البيانات.',
                          })
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 transition-colors"
                      >
                        حذف المرفوض/المنتهي ({rejectedExpiredResetCount})
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBulkResetProcessing}
                      onClick={() =>
                        setResetPurgeConfirm({
                          mode: 'category',
                          category: 'all',
                          count: resetRequests.length,
                          title: 'تنظيف السجل بالكامل',
                          description: 'سيتم حذف كافة سجلات استعادة كلمة المرور الحالية نهائياً من قاعدة البيانات لتخفيف الحمل.',
                        })
                      }
                      className="px-3 py-1.5 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                    >
                      تنظيف الكل ({resetRequests.length})
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Floating / Sticky Bulk Action Bar for Selected Password Reset Requests */}
            {selectedResetIds.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/60 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-full bg-violet-600 text-white flex items-center justify-center text-xs font-black">
                    {selectedResetIds.length}
                  </span>
                  <span className="font-black text-slate-900 dark:text-white text-sm">
                    طلب محدد (جاهز للتنفيذ الجماعي)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBulkResetProcessing}
                    onClick={() => handleBulkAuthorizeResets()}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60"
                  >
                    {isBulkResetProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>موافقة على المحددين ({selectedResetIds.length})</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBulkResetProcessing}
                    onClick={handleBulkRevokeResets}
                    className="px-3.5 py-2 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 hover:bg-amber-200 rounded-xl text-xs font-bold transition-colors disabled:opacity-60"
                  >
                    رفض / إلغاء المحددين
                  </button>
                  <button
                    type="button"
                    disabled={isBulkResetProcessing}
                    onClick={() =>
                      setResetPurgeConfirm({
                        mode: 'ids',
                        ids: selectedResetIds,
                        count: selectedResetIds.length,
                        title: 'حذف السجلات المحددة من قاعدة البيانات',
                        description: `هل أنت متأكد من حذف (${selectedResetIds.length}) سجل نهائياً من قاعدة البيانات؟`,
                      })
                    }
                    className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف المحددين نهائياً ({selectedResetIds.length})</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBulkResetProcessing}
                    onClick={() => setSelectedResetIds([])}
                    className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-50 transition-colors"
                  >
                    إلغاء التحديد
                  </button>
                </div>
              </motion.div>
            )}

            {filteredResetRequests.length > 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {filteredResetRequests.map((req) => {
                  const cleanWaPhone = (req.studentPhone || '').replace(/^0/, '');
                  const waConfirmText = encodeURIComponent(
                    `مرحباً ${req.studentName}، تمت موافقة مستر محمد رضوان على طلبك! يمكنك الآن الدخول إلى صفحة تسجيل الدخول على المنصة واختيار "نسيت كلمة المرور؟" ثم إدخال حسابك لإنشاء كلمة المرور الجديدة بنفسك.`
                  );
                  const isSelected = selectedResetIds.includes(req.id);
                  return (
                    <motion.div
                      layout
                      key={req.id}
                      className={`bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-sm flex flex-col justify-between gap-4 border transition-all ${
                        isSelected
                          ? 'border-violet-500 ring-2 ring-violet-500/20'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleResetSelection(req.id)}
                            aria-label={`تحديد طلب ${req.studentName}`}
                            className="w-5 h-5 rounded-md border-slate-300 text-violet-600 focus:ring-violet-500 shrink-0 cursor-pointer"
                          />
                          <Image
                            width={48}
                            height={48}
                            src={req.avatarUrl || 'https://i.pravatar.cc/150'}
                            alt={req.studentName}
                            unoptimized
                            className="w-12 h-12 rounded-2xl object-cover border border-slate-100 dark:border-slate-800 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <h4 className="font-black text-slate-900 dark:text-white text-base truncate">{req.studentName}</h4>
                            <p className="text-xs font-bold text-slate-400 mt-0.5">
                              {req.stage === 'middle' ? 'الإعدادية' : 'الثانوية'} · الصف {req.grade}
                            </p>
                          </div>
                        </div>

                        {/* Status with explicit icon + label */}
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black shrink-0 ${
                          req.status === 'pending'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : req.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : req.status === 'completed'
                            ? 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}>
                          {req.status === 'pending' && <Clock className="w-3.5 h-3.5" />}
                          {req.status === 'approved' && <KeyRound className="w-3.5 h-3.5" />}
                          {req.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {(req.status === 'rejected' || req.status === 'expired') && <X className="w-3.5 h-3.5" />}
                          <span>
                            {req.status === 'pending' && 'بانتظار السماح'}
                            {req.status === 'approved' && 'مسموح بالتغيير الآن'}
                            {req.status === 'completed' && 'تم التغيير وحذف القديمة'}
                            {req.status === 'expired' && 'انتهت الصلاحية'}
                            {req.status === 'rejected' && 'تم الإلغاء / الرفض'}
                          </span>
                        </span>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-500">البريد المستهدف:</span>
                          <span className="font-mono font-black text-slate-900 dark:text-white select-all truncate" dir="ltr">
                            {req.studentEmail}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-500">رقم الهاتف:</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200" dir="ltr">{req.studentPhone}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-500">تطابق الجهاز:</span>
                          <span className={`font-black inline-flex items-center gap-1 ${req.deviceMatch ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                            {req.deviceMatch ? <ShieldCheck className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                            {req.deviceMatch ? 'نفس الجهاز المسجل ✓' : 'طلب من جهاز مختلف / جديد'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-bold">
                          <span>تاريخ الطلب:</span>
                          <span>{new Date(req.requestedAt).toLocaleString('ar-EG')}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {req.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAuthorizePasswordReset(req.studentId, req.requestId)}
                              disabled={resetActionId === req.requestId || isBulkResetProcessing}
                              className="flex-1 min-h-[42px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors disabled:opacity-60"
                            >
                              {resetActionId === req.requestId ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                              <span>السماح لهذا الإيميل بتغيير كلمة المرور</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevokePasswordReset(req.requestId, req.studentId)}
                              disabled={resetActionId === req.requestId || isBulkResetProcessing}
                              className="min-h-[42px] px-3.5 py-2.5 bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-400 hover:bg-rose-100 rounded-xl font-bold text-xs transition-colors"
                            >
                              رفض
                            </button>
                          </>
                        )}

                        {req.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => handleRevokePasswordReset(req.requestId, req.studentId)}
                            disabled={resetActionId === req.requestId || isBulkResetProcessing}
                            className="flex-1 min-h-[42px] px-4 py-2.5 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 hover:bg-rose-100 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <X className="w-4 h-4" />
                            <span>إلغاء الإذن قبل التنفيذ</span>
                          </button>
                        )}

                        {(req.status === 'completed' || req.status === 'expired' || req.status === 'rejected') && (
                          <button
                            type="button"
                            onClick={() => handleAuthorizePasswordReset(req.studentId)}
                            disabled={resetActionId === req.studentId || isBulkResetProcessing}
                            className="flex-1 min-h-[42px] px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <KeyRound className="w-4 h-4" />
                            <span>منح إذن تغيير جديد</span>
                          </button>
                        )}

                        {allowMessaging && cleanWaPhone && (
                          <a
                            href={`https://wa.me/20${cleanWaPhone}?text=${waConfirmText}`}
                            target="_blank"
                            rel="noreferrer"
                            className="min-h-[42px] px-3.5 py-2.5 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 hover:bg-emerald-100 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                            <span>إبلاغ الطالب واتساب</span>
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setResetPurgeConfirm({
                              mode: 'ids',
                              ids: [req.id],
                              count: 1,
                              title: `حذف سجل الطالب (${req.studentName})`,
                              description: 'سيتم حذف سجل استعادة كلمة المرور لهذا الطالب نهائياً من قاعدة البيانات لتخفيف الحمل.',
                            })
                          }
                          disabled={isBulkResetProcessing}
                          title="حذف هذا السجل نهائياً من قاعدة البيانات"
                          className="min-h-[42px] px-3 py-2.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-xl font-bold text-xs flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-20 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
                <KeyRound className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
                <h3 className="text-lg font-black text-slate-500 dark:text-slate-400">لا توجد طلبات استعادة كلمة مرور حالياً</h3>
                <p className="text-xs text-slate-400 font-bold mt-1">
                  عندما يطلب أي طالب استعادة كلمة المرور عبر صفحة الدخول سيظهر طلبه هنا فوراً لمنحه الإذن.
                </p>
              </div>
            )}
          </div>
        ) : activeTab === 'banned' && canViewBannedTab ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {bannedStudents.length > 0 ? (
              bannedStudents.map(student => renderBannedCard(student))
            ) : (
              <div className="col-span-full text-center py-20 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
                <ShieldBan className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
                <h3 className="text-lg font-black text-slate-500 dark:text-slate-400">سجل الطلاب المحظورين فارغ حالياً!</h3>
                <p className="text-xs text-slate-400 font-bold mt-1">عند حظر أي طالب أو إيقاف حسابه سيظهر هنا مع إمكانية فك الحظر في أي وقت.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
            <Lock className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <h3 className="text-base font-black text-slate-500 dark:text-slate-400">لا توجد صلاحيات مفعلة لعرض هذا القسم</h3>
          </div>
        )}
      </div>

      {/* Master Key Modal with Human Verification Captcha */}
      <AnimatePresence>
        {canRevealMasterEmail && showMasterKeyModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-8 w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800 relative"
            >
              <div className="w-16 h-16 bg-rose-100 dark:bg-rose-900/30 rounded-2xl flex items-center justify-center mb-4 mx-auto">
                <Lock className="w-8 h-8 text-rose-600 dark:text-rose-400" />
              </div>
              <h2 className="text-2xl font-black text-center text-slate-900 dark:text-white mb-2">كلمة المرور الأمنية (Master Key)</h2>
              <p className="text-center text-slate-500 dark:text-slate-400 text-xs font-bold mb-6">
                أدخل المفتاح السري المعتمد واجتز اختبار كتابة الرقم لكشف البريد الإلكتروني الكامل للطلاب (تظل كلمات المرور مشفرة أحادياً ولا تظهر لأحد).
              </p>
              
              <form onSubmit={handleUnlockMasterKey} className="space-y-4">
                {masterKeyError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-bold text-center">
                    {masterKeyError}
                  </div>
                )}
                
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">المفتاح السري للمعلم:</label>
                  <input 
                    type="password" 
                    value={masterKey}
                    onChange={(e) => {
                      setMasterKey(e.target.value);
                      if (masterKeyError) setMasterKeyError('');
                    }}
                    placeholder="أدخل المفتاح السري هنا..."
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 text-center font-mono font-bold focus:ring-2 focus:ring-rose-500 outline-none transition-all text-sm"
                    dir="ltr"
                    autoFocus
                  />
                </div>

                {/* Captcha Box */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">اختبار التحقق البشري (اكتب الرقم كما تراه):</label>
                  <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-400">الرمز:</span>
                      <span className="px-4 py-1.5 bg-slate-950 text-emerald-400 font-mono text-xl tracking-[6px] font-black rounded-xl select-none border border-emerald-500/30">
                        {captchaCode}
                      </span>
                    </div>
                    <button 
                      type="button" 
                      onClick={refreshCaptcha}
                      className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                      title="توليد رقم جديد"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                  <input 
                    type="text" 
                    maxLength={4}
                    value={enteredCaptcha}
                    onChange={(e) => {
                      setEnteredCaptcha(e.target.value);
                      if (masterKeyError) setMasterKeyError('');
                    }}
                    placeholder="اكتب الأرقام الأربعة هنا..."
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 text-center tracking-widest font-black focus:ring-2 focus:ring-rose-500 outline-none transition-all text-sm font-mono"
                    dir="ltr"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button type="submit" className="flex-1 bg-rose-600 text-white font-black py-3 rounded-2xl hover:bg-rose-700 transition-colors shadow-md shadow-rose-600/20">
                    كشف البيانات
                  </button>
                  <button type="button" onClick={() => setShowMasterKeyModal(false)} className="px-6 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black rounded-2xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                    إلغاء
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {/* Quick Direct Message Modal */}
        {messageTargetStudent && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-8 w-full max-w-lg shadow-2xl border border-slate-200 dark:border-slate-800"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-violet-100 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 flex items-center justify-center font-black">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 dark:text-white text-base">
                      مراسلة الطالب: {messageTargetStudent.fullName}
                    </h3>
                    <p className="text-xs text-slate-400 font-medium">إرسال رسالة مباشرة إلى صندوق الرسائل الواردة للطالب</p>
                  </div>
                </div>
                <button 
                  onClick={() => setMessageTargetStudent(null)}
                  className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {messageSentSuccess ? (
                <div className="py-10 text-center space-y-3">
                  <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="font-black text-slate-900 dark:text-white text-base">تم إرسال الرسالة بنجاح!</h4>
                  <p className="text-xs text-slate-400">سيتمكن الطالب من قراءتها والرد عليها مباشرة.</p>
                </div>
              ) : (
                <form onSubmit={handleSendMessage} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5">عنوان الرسالة:</label>
                    <input 
                      type="text" 
                      required
                      value={messageTitle}
                      onChange={(e) => setMessageTitle(e.target.value)}
                      placeholder="مثال: تنبيه بخصوص موعد الواجب أو التوجيه..."
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 font-bold text-sm outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5">نص الرسالة:</label>
                    <textarea 
                      required
                      rows={4}
                      value={messageContent}
                      onChange={(e) => setMessageContent(e.target.value)}
                      placeholder="اكتب رسالتك وتوجيهك للطالب هنا..."
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 font-bold text-sm outline-none focus:ring-2 focus:ring-violet-500 resize-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <a
                      href={`https://wa.me/20${messageTargetStudent.phone.replace(/^0/, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 hover:bg-emerald-100 rounded-xl font-bold text-xs flex items-center gap-2 transition-colors"
                    >
                      <Phone className="w-4 h-4" /> مراسلة على واتساب
                    </a>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setMessageTargetStudent(null)}
                        className="px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl font-bold text-xs"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        disabled={isSendingMessage}
                        className="px-6 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-violet-600/20 disabled:opacity-50"
                      >
                        {isSendingMessage ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        إرسال الرسالة
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}

        {/* Academic Details & Advice Modal */}
        {detailsTargetStudent && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-8 w-full max-w-3xl shadow-2xl border border-slate-200 dark:border-slate-800 my-8 max-h-[90vh] overflow-y-auto"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 mb-6">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewPhotoStudent(detailsTargetStudent)}
                    title="انقر لتكبير صورة هوية الطالب"
                    className="group relative cursor-pointer focus:outline-none focus:ring-2 focus:ring-violet-500 rounded-2xl shrink-0"
                  >
                    <Image 
                      width={56} 
                      height={56} 
                      src={detailsTargetStudent.avatarUrl || 'https://i.pravatar.cc/150'} 
                      alt={detailsTargetStudent.fullName} 
                      unoptimized
                      className="w-14 h-14 rounded-2xl object-cover border-2 border-violet-100 dark:border-violet-900/40 group-hover:scale-105 transition-transform" 
                      referrerPolicy="no-referrer"
                    />
                    <span className="absolute inset-0 bg-black/40 rounded-2xl opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[9px] font-bold transition-opacity">
                      تكبير
                    </span>
                  </button>
                  <div>
                    <h3 className="font-black text-slate-900 dark:text-white text-lg flex items-center gap-2">
                      {detailsTargetStudent.fullName}
                      <span className="px-2 py-0.5 text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 rounded-full font-bold">
                        طالب مقيد
                      </span>
                    </h3>
                    <div className="flex flex-wrap gap-2 text-xs font-bold text-slate-400 mt-1">
                      <span>{detailsTargetStudent.stage === 'middle' ? 'إعدادي' : 'ثانوي'}</span>
                      <span>• الصف {detailsTargetStudent.grade}</span>
                      <span>• {detailsTargetStudent.educationType === 'general' ? 'عام' : 'أزهر'}</span>
                      <span>• الهاتف: {detailsTargetStudent.phone}</span>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={() => setDetailsTargetStudent(null)}
                  className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Hardware Device Serial & Multi-Account Chain */}
              <div className="mb-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-right space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-200">
                    <MonitorSmartphone className="w-4 h-4 text-violet-500" />
                    <span>سيريال الجهاز الأساسي (Hardware Fingerprint):</span>
                  </div>
                  <span className="font-mono text-xs font-black bg-white dark:bg-slate-900 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 select-all" dir="ltr">
                    {detailsTargetStudent.deviceFingerprint || 'غير متوفر'}
                  </span>
                </div>

                {Boolean(detailsTargetStudent.linkedDeviceAccounts && detailsTargetStudent.linkedDeviceAccounts.length > 0) ? (
                  <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                    <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-black mb-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                      <span>سلسلة الحسابات المرتبطة: هذا الجهاز مسجل به ({detailsTargetStudent.linkedDeviceAccounts?.length || 0}) حسابات أخرى:</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(detailsTargetStudent.linkedDeviceAccounts || []).map((linked: LinkedDeviceAccount) => (
                        <div key={linked.id} className="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-800/40 text-xs flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Users className="w-3.5 h-3.5 text-amber-500" />
                            <span className="font-bold text-slate-800 dark:text-slate-200">{linked.fullName}</span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="font-mono text-slate-400" dir="ltr">{linked.phone}</span>
                            <span className={`px-1.5 py-0.5 rounded font-black ${
                              linked.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' :
                              linked.status === 'pending_review' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400' :
                              'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400'
                            }`}>
                              {linked.status === 'active' ? 'مفعل' : linked.status === 'pending_review' ? 'مراجعة' : 'محظور'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] font-bold text-slate-400 pt-1 border-t border-slate-200/40 dark:border-slate-700/40 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    <span>هذا الجهاز لم يُسجل منه أي حساب آخر (حساب فريد على هذا السيريال).</span>
                  </div>
                )}
              </div>

              {/* Detailed Hardware & Per-Course Devices Inspector */}
              <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <h4 className="font-black text-slate-900 dark:text-white text-sm flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-emerald-600" />
                    <span>تقرير الأجهزة التفصيلي (الدخول والكورسات)</span>
                  </h4>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    أجهزة الدخول المسجلة: {studentDeviceDetails.loginDevices.length}
                  </span>
                </div>

                {loadingDeviceDetails ? (
                  <div className="py-6 text-center text-xs font-bold text-slate-400">جاري فحص سجل الأجهزة...</div>
                ) : (
                  <div className="space-y-4">
                    {/* Passive Login Physical Devices */}
                    {studentDeviceDetails.loginDevices.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-black text-slate-500 dark:text-slate-400">
                          الأجهزة المادية التي سجّل الطالب الدخول منها للحساب:
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {studentDeviceDetails.loginDevices.map((dev: any) => (
                            <div key={dev.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-1.5 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                                  {dev.deviceType === 'mobile' ? (
                                    <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : dev.deviceType === 'tablet' ? (
                                    <Tablet className="w-3.5 h-3.5 text-teal-500" />
                                  ) : (
                                    <Laptop className="w-3.5 h-3.5 text-indigo-500" />
                                  )}
                                  <span>{dev.name}</span>
                                </span>
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500">
                                  {dev.os || 'OS'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                {(dev.browsersSeen || [dev.browser]).filter(Boolean).map((br: string) => (
                                  <span key={br} className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/40 inline-flex items-center gap-1">
                                    <Globe className="w-2.5 h-2.5" />
                                    {br}
                                  </span>
                                ))}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center justify-between pt-1">
                                <span>{dev.hardwareCoreId || dev.fingerprint}</span>
                                <span className="font-sans">
                                  آخر دخول: {dev.lastActive ? new Date(dev.lastActive).toLocaleDateString('ar-EG') : 'حديثاً'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Per-Course Bound Devices */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-black text-slate-500 dark:text-slate-400">
                        أجهزة المشاهدة المرتبطة بكل كورس (مع حد الكورس وجهاز التفعيل الأساسي):
                      </div>
                      {studentDeviceDetails.courseGroups.length === 0 ? (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs font-bold text-slate-400">
                          لا توجد أجهزة مقيدة لكورسات هذا الطالب حتى الآن.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {studentDeviceDetails.courseGroups.map((grp: any) => (
                            <div key={grp.courseId} className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <BookOpen className="w-4 h-4 text-emerald-600" />
                                  <span className="font-black text-xs text-slate-900 dark:text-white">{grp.courseTitle}</span>
                                  <span className="px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                                    {grp.isUnlimited
                                      ? `${grp.activeCount} نشط (مفتوح)`
                                      : `${grp.activeCount} / ${grp.maxDevices} أجهزة`}
                                  </span>
                                </div>
                                {canManageDevices && grp.activeCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetCourseDevicesInline(detailsTargetStudent.id, grp.courseId, grp.courseTitle)}
                                    className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 text-[11px] font-black flex items-center gap-1 transition-colors"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>فك قيد هذا الكورس</span>
                                  </button>
                                )}
                              </div>

                              {grp.devices.length === 0 ? (
                                <p className="text-[11px] text-slate-400 font-bold">لم يتم فتح محتوى هذا الكورس من أي جهاز بعد.</p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {grp.devices.map((cd: any) => (
                                    <div key={cd.id} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] space-y-1">
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="font-black text-slate-800 dark:text-slate-200">{cd.name}</span>
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                          cd.isPrimary
                                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                        }`}>
                                          {cd.isPrimary ? 'الأساسي (التفعيل)' : 'جهاز إضافي'}
                                        </span>
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        {(cd.browsersSeen || [cd.browser]).filter(Boolean).map((br: string) => (
                                          <span key={br} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold">
                                            {br}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Advice Input Section */}
              {allowMessaging && (
                <div className="mb-6 p-5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 space-y-3">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-400 font-black text-sm">
                    <Sparkles className="w-4 h-4" /> توجيه نصيحة أكاديمية خاصة للطالب
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    اكتب توصياتك أو ملاحظاتك التوجيهية لتصل إلى شاشة الطالب فوراً مع تنبيهه بنقاط الضعف المطلوب معالجتها:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={adviceText}
                      onChange={(e) => setAdviceText(e.target.value)}
                      placeholder="مثال: أحسنت في قواعد الوحدة الأولى، يُرجى إعادة مراجعة فيديو الكلمات وحل الاختبار الجزئي..."
                      className="flex-1 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/60 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      onClick={handleSendAdvice}
                      disabled={sendingAdvice || !adviceText.trim()}
                      className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-600/20 disabled:opacity-50 transition-colors shrink-0"
                    >
                      {sendingAdvice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      إرسال النصيحة
                    </button>
                  </div>
                  {adviceSuccess && (
                    <p className="text-xs font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> تم إرسال النصيحة إلى صندوق رسائل الطالب بنجاح!
                    </p>
                  )}
                </div>
              )}

              {/* Academic Courses & Progress */}
              <div className="space-y-4">
                <h4 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                  <Award className="w-5 h-5 text-violet-600" /> الكورسات المشترك بها وسجل الدرجات
                </h4>

                {loadingAcademic ? (
                  <div className="py-12 text-center text-slate-400 font-bold text-xs">جاري جلب السجل الأكاديمي للطالب...</div>
                ) : studentCourses.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-400 text-xs font-bold">
                    لم يقم هذا الطالب بالاشتراك في أي كورس بعد.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {studentCourses.map(course => {
                      const progMap = studentProgressMap[course.id] || {};
                      const progressList = Object.values(progMap);
                      const completedCount = progressList.filter(p => p.isPassed).length;
                      
                      return (
                        <div key={course.id} className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
                          <div className="flex items-center justify-between">
                            <h5 className="font-black text-slate-900 dark:text-white text-sm flex items-center gap-2">
                              <BookOpen className="w-4 h-4 text-violet-500" /> {course.title}
                            </h5>
                            <span className="text-xs font-bold text-violet-600 dark:text-violet-400">
                              {completedCount} عناصر مجتازة بنجاح
                            </span>
                          </div>

                          {/* Items breakdown */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800">
                            {progressList.map(prog => (
                              <div key={prog.id} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                                <div>
                                  <span className="font-bold text-slate-800 dark:text-slate-200 block truncate max-w-[180px]">
                                    عنصر تعليمي: {prog.itemId.slice(0, 8)}
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    المحاولات: {prog.attemptsCount} • الدرجة: {prog.highestScore}%
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${prog.isPassed ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'}`}>
                                    {prog.isPassed ? 'ناجح' : 'إعادة'}
                                  </span>
                                  {(isTeacherUser || sp.canManageStudents) && (
                                    <>
                                      {/* Grant extra attempt (+1) */}
                                      <button
                                        onClick={() => handleGrantExtraAttempt(course.id, prog.itemId)}
                                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-colors"
                                        title="منح محاولة إضافية واحدة (+1)"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                      {/* Full reset (0) */}
                                      <button
                                        onClick={() => handleResetItemProgress(course.id, prog.itemId)}
                                        className="p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg transition-colors"
                                        title="تصفير شامل لكافة المحاولات والدرجات (0 محاولات)"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Close Button */}
              <div className="mt-8 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  onClick={() => setDetailsTargetStudent(null)}
                  className="px-6 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors"
                >
                  إغلاق
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Ban Reason Confirmation Modal with Strict Policies & Consequences Warning */}
        {banTargetStudent && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-8 w-full max-w-lg shadow-2xl border border-rose-200 dark:border-rose-900/50 max-h-[90vh] overflow-y-auto"
            >
              <div className="w-16 h-16 bg-rose-100 dark:bg-rose-950/60 text-rose-600 rounded-3xl flex items-center justify-center mx-auto mb-4 border border-rose-200 dark:border-rose-800/50 shadow-inner">
                <ShieldBan className="w-8 h-8" />
              </div>
              <h3 className="text-2xl font-black text-center text-slate-900 dark:text-white mb-2">
                تأكيد حظر الطالب وإغلاق حسابه نهائياً
              </h3>
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 font-semibold mb-5">
                أنت على وشك حظر وإيقاف حساب الطالب: <strong className="text-rose-600 font-black text-sm">{banTargetStudent.fullName}</strong>
              </p>

              {/* Security & Consequence Warnings */}
              <div className="bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-4 mb-5 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-black text-rose-700 dark:text-rose-400 text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  سياسات وعواقب الحظر النهائي (Hardware Lockdown):
                </div>
                <ul className="list-disc list-inside space-y-1.5 font-bold text-slate-700 dark:text-slate-300 leading-relaxed pr-1">
                  <li>سيتم إيقاف دخول الطالب فوراً إلى لوحة تحكم الطلاب وجميع الكورسات.</li>
                  <li>لن يتمكن الطالب من استعادة أو فتح أي كورس حتى وإن كان مدفوعاً.</li>
                  <li>سيتم <strong className="text-rose-600">حظر بصمات أجهزة الطالب نهائياً</strong> في قاعدة البيانات، ولن يتمكن من إنشاء حساب جديد من نفس الأجهزة.</li>
                  <li>لا يمكن للطالب تخطي هذا الحظر برمجياً أو عبر إعادة التسجيل إلا بفك الحظر يدويًا من قبل المعلم.</li>
                </ul>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    سبب الحظر والإيقاف (إلزامي للتوثيق في سجل النشاط):
                  </label>
                  <textarea
                    rows={3}
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="اكتب سبب الحظر هنا (مثال: مخالفة ضوابط المشاهدة، محاولة تسريب أو سوء سلوك)..."
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 text-xs font-bold outline-none focus:ring-2 focus:ring-rose-500 text-slate-900 dark:text-white resize-none"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={executeBan}
                    disabled={isSubmittingBan}
                    className="flex-1 py-3.5 bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white font-black rounded-2xl transition-all text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25 disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmittingBan ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        جاري تنفيذ الحظر وتأمين النظام...
                      </>
                    ) : (
                      <>
                        <ShieldBan className="w-4 h-4" />
                        تأكيد الحظر النهائي وإغلاق الحساب
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBanTargetStudent(null)}
                    disabled={isSubmittingBan}
                    className="px-6 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black rounded-2xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-xs sm:text-sm cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-5">
                <Trash2 className="w-7 h-7" />
              </div>

              <h3 className="text-xl font-black text-center text-slate-900 dark:text-white mb-2">
                تأكيد حذف الطالب وفك قيد جهازه
              </h3>

              <p className="text-sm font-semibold text-center text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
                {deleteTarget.type === 'single' ? (
                  <>
                    هل أنت متأكد من رغبتك في حذف الطالب <span className="font-black text-rose-600 dark:text-rose-400">({deleteTarget.name})</span> نهائياً؟
                    <br />
                    <span className="text-xs text-slate-500 mt-2 block">
                      سيتم مسح حسابه وسجلاته وفك قيد جهازه ليتمكن من التسجيل مجدداً إذا رغب.
                    </span>
                  </>
                ) : (
                  <>
                    هل أنت متأكد من حذف <span className="font-black text-rose-600 dark:text-rose-400">{deleteTarget.ids.length} طلاب</span> نهائياً؟
                    <br />
                    <span className="text-xs text-slate-500 mt-2 block">
                      سيتم فك قيد جميع أجهزتهم المسجلة والسماح لهم بالتسجيل من جديد.
                    </span>
                  </>
                )}
              </p>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={executeDelete}
                  disabled={isDeleting}
                  className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-black py-3 rounded-2xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      جاري الحذف وفك القيد...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      تأكيد الحذف وفك القيد
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => !isDeleting && setDeleteTarget(null)}
                  disabled={isDeleting}
                  className="px-6 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black rounded-2xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </div>
        )}
        {/* Full Image Preview Modal */}
        {previewPhotoStudent && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl overflow-hidden relative text-center"
            >
              <button
                type="button"
                onClick={() => setPreviewPhotoStudent(null)}
                className="absolute top-4 left-4 p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <h3 className="text-base font-black text-slate-900 dark:text-white mb-1">
                صورة هوية الطالب
              </h3>
              <p className="text-xs font-bold text-slate-500 mb-4">
                {previewPhotoStudent.fullName} • {previewPhotoStudent.phone}
              </p>

              <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border-2 border-violet-200 dark:border-violet-900/50 shadow-inner flex items-center justify-center mb-5">
                <Image
                  src={previewPhotoStudent.avatarUrl || 'https://i.pravatar.cc/300'}
                  alt={previewPhotoStudent.fullName}
                  fill
                  unoptimized
                  className="object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-100 dark:border-slate-800 mb-4">
                <span>المرحلة: {previewPhotoStudent.stage === 'middle' ? 'الإعدادية' : 'الثانوية'} - الصف {previewPhotoStudent.grade}</span>
                <span>نوع التعليم: {previewPhotoStudent.educationType === 'general' ? 'عام' : 'أزهر'}</span>
              </div>

              <button
                type="button"
                onClick={() => setPreviewPhotoStudent(null)}
                className="w-full py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black transition-colors shadow-md shadow-violet-600/20"
              >
                إغلاق المعاينة
              </button>
            </motion.div>
          </div>
        )}

        {/* Reset Device Lock Modal */}
        {resetDeviceTarget && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl relative"
            >
              <button 
                type="button" 
                onClick={() => { setResetDeviceTarget(null); setResetSuccessMessage(''); }}
                className="absolute top-4 left-4 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-4">
                <RotateCcw className="w-6 h-6" />
              </div>

              <h3 className="text-lg font-black text-slate-900 dark:text-white mb-2">
                فك قيد أجهزة الطالب
              </h3>

              {resetSuccessMessage ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold leading-relaxed flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
                    <span>{resetSuccessMessage}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setResetDeviceTarget(null); setResetSuccessMessage(''); }}
                    className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black transition-colors"
                  >
                    تم، إغلاق
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-bold">
                    هل ترغب في فك قيد أجهزة الطالب <span className="text-violet-600 dark:text-violet-400 font-black">{resetDeviceTarget.fullName}</span>؟
                    <br />
                    <span className="text-slate-400 font-normal mt-1 block">
                      هذا الإجراء يسمح للطالب بتسجيل الدخول من جهاز جديد أو إعادة تعيين جهازه دون حذف حسابه أو درجاته وكورساته.
                    </span>
                  </p>

                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl text-xs space-y-1 font-mono">
                    <div className="flex justify-between text-slate-500 font-sans">
                      <span>رقم الهاتف:</span>
                      <span className="font-bold text-slate-900 dark:text-white" dir="ltr">{resetDeviceTarget.phone}</span>
                    </div>
                    <div className="flex justify-between text-slate-500 font-sans">
                      <span>البريد:</span>
                      <span className="font-bold text-slate-900 dark:text-white" dir="ltr">{resetDeviceTarget.email}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
                      نطاق فك قيد الأجهزة:
                    </label>
                    <select
                      value={selectedResetCourseId}
                      onChange={(e) => setSelectedResetCourseId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="ALL">فك قيد جميع الأجهزة وكل الكورسات بالكامل</option>
                      {resetDeviceCourseGroups.map((g: any) => (
                        <option key={g.courseId} value={g.courseId}>
                          فك قيد كورس فقط: {g.courseTitle} ({g.activeCount} جهاز مرتبط)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={executeResetDevice}
                      disabled={isResettingDevice}
                      className="flex-1 py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-md shadow-amber-600/20 disabled:opacity-50"
                    >
                      {isResettingDevice ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                      <span>{selectedResetCourseId === 'ALL' ? 'فك القيد بالكامل' : 'فك قيد الكورس المحدد'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetDeviceTarget(null)}
                      disabled={isResettingDevice}
                      className="px-4 py-3 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}

        {/* Add Student Exception Modal */}
        {showAddStudentModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <button 
                type="button" 
                onClick={() => { setShowAddStudentModal(false); setCreatedStudentSuccess(null); }}
                className="absolute top-4 left-4 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-2xl bg-violet-100 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                  <Plus className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    تسجيل وتفعيل طالب استثنائي
                  </h3>
                  <p className="text-xs text-slate-500">
                    إنشاء حساب فوري ومفعل مباشرة بدون انتظار موافقة أو قيود أجهزة مسبقة
                  </p>
                </div>
              </div>

              {createdStudentSuccess ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold leading-relaxed space-y-2">
                    <div className="flex items-center gap-2 font-black text-sm">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span>تم إنشاء الحساب وتفعيله بنجاح!</span>
                    </div>
                    <p>يمكن للطالب الآن تسجيل الدخول مباشرة من صفحة الدخول بالبيانات التالية:</p>
                    <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-300 dark:border-emerald-800/80 space-y-1.5 font-mono text-xs">
                      <div><span className="font-sans text-slate-500">الاسم:</span> <span className="font-bold text-slate-900 dark:text-white">{createdStudentSuccess.full_name}</span></div>
                      <div><span className="font-sans text-slate-500">البريد:</span> <span className="font-bold text-slate-900 dark:text-white" dir="ltr">{createdStudentSuccess.email}</span></div>
                      <div><span className="font-sans text-slate-500">كلمة المرور:</span> <span className="font-bold text-emerald-600 dark:text-emerald-400">مشفرة أحادياً بنجاح ✓ (سلمها للطالب كما أدخلتها)</span></div>
                      <div><span className="font-sans text-slate-500">الهاتف:</span> <span className="font-bold text-slate-900 dark:text-white" dir="ltr">{createdStudentSuccess.phone}</span></div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => { setShowAddStudentModal(false); setCreatedStudentSuccess(null); }}
                    className="w-full py-3 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black transition-colors"
                  >
                    إغلاق والعودة للقائمة
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCreateNewStudent} className="space-y-4">
                  {createStudentError && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 text-xs font-bold border border-rose-200 dark:border-rose-900">
                      {createStudentError}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">اسم الطالب الرباعي</label>
                    <input 
                      type="text"
                      required
                      value={newStudentForm.fullName}
                      onChange={(e) => setNewStudentForm(prev => ({ ...prev, fullName: e.target.value }))}
                      placeholder="مثال: لميس أحمد محمود"
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">البريد الإلكتروني</label>
                      <input 
                        type="email"
                        required
                        dir="ltr"
                        value={newStudentForm.email}
                        onChange={(e) => setNewStudentForm(prev => ({ ...prev, email: e.target.value }))}
                        placeholder="student@example.com"
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">كلمة المرور</label>
                      <input 
                        type="text"
                        required
                        dir="ltr"
                        value={newStudentForm.password}
                        onChange={(e) => setNewStudentForm(prev => ({ ...prev, password: e.target.value }))}
                        placeholder="كلمة مرور قوية"
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-violet-500 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">رقم الهاتف</label>
                      <input 
                        type="tel"
                        required
                        dir="ltr"
                        value={newStudentForm.phone}
                        onChange={(e) => setNewStudentForm(prev => ({ ...prev, phone: e.target.value }))}
                        placeholder="01XXXXXXXXX"
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">هاتف ولي الأمر (اختياري)</label>
                      <input 
                        type="tel"
                        dir="ltr"
                        value={newStudentForm.parentPhone}
                        onChange={(e) => setNewStudentForm(prev => ({ ...prev, parentPhone: e.target.value }))}
                        placeholder="01XXXXXXXXX"
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">المرحلة</label>
                      <select
                        value={newStudentForm.stage}
                        onChange={(e) => setNewStudentForm(prev => ({ ...prev, stage: e.target.value }))}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-2 text-xs font-bold text-slate-900 dark:text-white outline-none"
                      >
                        <option value="high">الثانوية</option>
                        <option value="middle">الإعدادية</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">الصف</label>
                      <select
                        value={newStudentForm.grade}
                        onChange={(e) => setNewStudentForm(prev => ({ ...prev, grade: Number(e.target.value) }))}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-2 text-xs font-bold text-slate-900 dark:text-white outline-none"
                      >
                        <option value={1}>الأول</option>
                        <option value={2}>الثاني</option>
                        <option value={3}>الثالث</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">نوع التعليم</label>
                      <select
                        value={newStudentForm.educationType}
                        onChange={(e) => setNewStudentForm(prev => ({ ...prev, educationType: e.target.value }))}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-2 text-xs font-bold text-slate-900 dark:text-white outline-none"
                      >
                        <option value="general">عام</option>
                        <option value="azhar">أزهر</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-3">
                    <button
                      type="submit"
                      disabled={isCreatingStudent}
                      className="flex-1 py-3 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-md shadow-violet-600/20 disabled:opacity-50"
                    >
                      {isCreatingStudent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      <span>إنشاء وتفعيل الحساب فوراً</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddStudentModal(false)}
                      disabled={isCreatingStudent}
                      className="px-4 py-3 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      إلغاء
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}

        {/* Password Reset Database Purge Confirmation Modal */}
        {resetPurgeConfirm && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-sm" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl p-6 md:p-8 w-full max-w-md shadow-2xl border border-rose-200 dark:border-rose-900/60"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-7 h-7" />
              </div>
              <h3 className="text-xl font-black text-center text-slate-900 dark:text-white mb-2">
                {resetPurgeConfirm.title}
              </h3>
              <p className="text-xs font-bold text-center text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
                {resetPurgeConfirm.description}
              </p>
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-center text-xs font-black text-rose-700 dark:text-rose-300 mb-6">
                سيتم مسح ({resetPurgeConfirm.count}) سجل من قاعدة البيانات نهائياً
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={isBulkResetProcessing}
                  onClick={executeResetPurge}
                  className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  {isBulkResetProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>تأكيد الحذف من القاعدة</span>
                </button>
                <button
                  type="button"
                  disabled={isBulkResetProcessing}
                  onClick={() => setResetPurgeConfirm(null)}
                  className="px-5 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </div>
        )}

      </AnimatePresence>

    </div>
  );
}
