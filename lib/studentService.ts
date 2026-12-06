import { cachedFetch, getCachedValue, invalidateCache } from '@/lib/clientCache';
import { secureRandomDigits } from '@/lib/cryptoRandom';
import { 
  fetchStudentsAction, 
  updateStudentStatusAction, 
  deleteStudentAction,
  resetStudentDeviceLockAction,
  createStudentByTeacherAction,
  registerStudentAction,
  checkDeviceStatusAction,
  fetchPasswordResetRequestsAction,
  authorizeStudentPasswordResetByTeacherAction,
  revokePasswordResetByTeacherAction,
  bulkAuthorizePasswordResetByTeacherAction,
  bulkRevokePasswordResetByTeacherAction,
  deletePasswordResetRequestsAction,
  purgePasswordResetRequestsByCategoryAction,
  getStudentRegisteredDevicesAction,
  fetchStudentDashboardStatsAction,
  PasswordResetRequestItem,
  PasswordResetPurgeCategory,
} from '@/app/actions/studentActions';

export type { PasswordResetRequestItem, PasswordResetPurgeCategory };

const STUDENTS_CACHE_KEY = 'students:list';
const RESET_REQUESTS_CACHE_KEY = 'students:password-reset-requests';

export interface LinkedDeviceAccount {
  id: string;
  fullName: string;
  phone: string;
  status: string;
  stage: string;
  grade: number;
}

export interface StudentProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  parentPhone: string | null;
  stage: string;
  grade: number;
  educationType: string;
  status: 'pending_review' | 'active' | 'rejected' | 'banned';
  passwordVault: string | null;
  isPasswordEncrypted?: boolean;
  deviceFingerprint: string | null;
  createdAt: string;
  avatarUrl: string | null;
  whatsapp_otp?: string | null;
  otp_verified?: boolean;
  banReason?: string | null;
  linkedDeviceAccounts?: LinkedDeviceAccount[];
}

export function getCachedStudentsSnapshot(): StudentProfile[] | undefined {
  return getCachedValue<StudentProfile[]>(STUDENTS_CACHE_KEY, true);
}

export function getCachedPasswordResetRequestsSnapshot(): PasswordResetRequestItem[] | undefined {
  return getCachedValue<PasswordResetRequestItem[]>(RESET_REQUESTS_CACHE_KEY, true);
}

export async function fetchStudents(forceRefresh = false): Promise<StudentProfile[]> {
  return cachedFetch(
    STUDENTS_CACHE_KEY,
    () => fetchStudentsAction(),
    { ttlMs: 30_000, forceRefresh }
  );
}

export async function updateStudentStatus(
  studentId: string, 
  status: 'active' | 'rejected' | 'banned' | 'pending_review',
  otp?: string,
  banReason?: string
) {
  const res = await updateStudentStatusAction(studentId, status, otp, banReason);
  invalidateCache('students:');
  return res;
}

export async function deleteStudent(studentId: string) {
  const res = await deleteStudentAction(studentId);
  invalidateCache('students:');
  return res;
}

export async function resetStudentDeviceLock(studentId: string, courseId?: string) {
  const res = await resetStudentDeviceLockAction(studentId, courseId);
  invalidateCache('students:');
  return res;
}

export async function fetchStudentDevicesDetails(studentId: string, courseId?: string) {
  return await getStudentRegisteredDevicesAction(studentId, courseId);
}

export async function createStudentByTeacher(data: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  stage: string;
  grade: number;
  educationType: string;
  parentPhone?: string;
}) {
  const res = await createStudentByTeacherAction(data);
  invalidateCache('students:');
  return res;
}

export async function checkDeviceStatus(
  deviceFingerprint: string, 
  email?: string, 
  phone?: string,
  candidateFingerprints: string[] = [],
  studentId?: string
) {
  return await checkDeviceStatusAction(deviceFingerprint, email, phone, candidateFingerprints, studentId);
}

export async function generateStudentOTP(studentId: string): Promise<string | null> {
  // Generate a cryptographically secure 4-digit OTP
  const otp = secureRandomDigits(4).replace(/^0/, '1');
  const success = await updateStudentStatus(studentId, 'pending_review', otp);
  return success ? otp : null;
}

export async function fetchStudentDashboardStats(studentId: string) {
  return await fetchStudentDashboardStatsAction(studentId);
}

export async function registerStudent(studentData: any) {
  const res = await registerStudentAction(studentData);
  invalidateCache('students:');
  return res;
}

export async function fetchPasswordResetRequests(forceRefresh = false) {
  return cachedFetch(
    RESET_REQUESTS_CACHE_KEY,
    () => fetchPasswordResetRequestsAction(),
    { ttlMs: 20_000, forceRefresh }
  );
}

export async function authorizeStudentPasswordResetByTeacher(studentId: string, requestId?: string) {
  const res = await authorizeStudentPasswordResetByTeacherAction(studentId, requestId);
  invalidateCache(RESET_REQUESTS_CACHE_KEY);
  return res;
}

export async function revokePasswordResetByTeacher(requestId: string, studentId: string, reason?: string) {
  const res = await revokePasswordResetByTeacherAction(requestId, studentId, reason);
  invalidateCache(RESET_REQUESTS_CACHE_KEY);
  return res;
}

export async function bulkAuthorizePasswordResetByTeacher(
  targets: Array<{ studentId: string; requestId?: string }>
) {
  const res = await bulkAuthorizePasswordResetByTeacherAction(targets);
  invalidateCache(RESET_REQUESTS_CACHE_KEY);
  return res;
}

export async function bulkRevokePasswordResetByTeacher(
  targets: Array<{ studentId: string; requestId: string }>,
  reason?: string
) {
  const res = await bulkRevokePasswordResetByTeacherAction(targets, reason);
  invalidateCache(RESET_REQUESTS_CACHE_KEY);
  return res;
}

export async function deletePasswordResetRequests(rowIds: string[]) {
  const res = await deletePasswordResetRequestsAction(rowIds);
  invalidateCache(RESET_REQUESTS_CACHE_KEY);
  return res;
}

export async function purgePasswordResetRequestsByCategory(category: PasswordResetPurgeCategory) {
  const res = await purgePasswordResetRequestsByCategoryAction(category);
  invalidateCache(RESET_REQUESTS_CACHE_KEY);
  return res;
}
