export const MAX_SUPPORT_IMAGES = 3;
export const MAX_SINGLE_IMAGE_CHARS = 950_000;
export const MAX_TOTAL_ATTACHMENT_CHARS = 2_400_000;

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/i;

export function isSafeSupportImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_SINGLE_IMAGE_CHARS) return false;

  if (SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function normalizeSupportImageList(input: unknown): string[] {
  if (!input) return [];
  const candidates: unknown[] = [];

  if (Array.isArray(input)) {
    candidates.push(...input);
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          candidates.push(...parsed);
        } else if (parsed && Array.isArray(parsed.images)) {
          candidates.push(...parsed.images);
        }
      } catch {
        candidates.push(trimmed);
      }
    } else {
      candidates.push(trimmed);
    }
  } else if (typeof input === 'object' && input !== null && Array.isArray((input as any).images)) {
    candidates.push(...(input as any).images);
  }

  const unique: string[] = [];
  let totalLen = 0;
  for (const item of candidates) {
    if (unique.length >= MAX_SUPPORT_IMAGES) break;
    if (isSafeSupportImageUrl(item)) {
      const clean = item.trim();
      if (!unique.includes(clean) && totalLen + clean.length <= MAX_TOTAL_ATTACHMENT_CHARS) {
        unique.push(clean);
        totalLen += clean.length;
      }
    }
  }

  return unique;
}

export function serializeSupportAttachments(input: unknown): string | null {
  const images = normalizeSupportImageList(input);
  if (images.length === 0) return null;
  if (images.length === 1) return images[0];
  return JSON.stringify({ images });
}

export function parseSupportAttachments(raw: string | null | undefined): string[] {
  return normalizeSupportImageList(raw);
}

export function formatStudentEducationSummary(
  stage?: string | null,
  grade?: number | null,
  educationType?: string | null
): string {
  const stageText = stage === 'middle' ? 'إعدادي' : 'ثانوي';
  const gradeText = grade ? `الصف ${grade}` : '';
  const eduText = educationType === 'azhar' ? 'أزهر' : 'عام';
  return [stageText, gradeText, eduText].filter(Boolean).join(' • ');
}

export function buildTicketCourseContext(params: {
  courseId?: string | null;
  courseTitle?: string | null;
  enrolledCourses?: Array<{ id: string; title: string }>;
}): {
  enrolledCourses: Array<{ id: string; title: string }>;
  isEnrolledInAnyCourse: boolean;
  courseContextLabel: string;
} {
  const enrolled = Array.isArray(params.enrolledCourses) ? params.enrolledCourses : [];
  const isEnrolled = enrolled.length > 0;

  if (params.courseId && params.courseTitle) {
    return {
      enrolledCourses: enrolled,
      isEnrolledInAnyCourse: true,
      courseContextLabel: params.courseTitle,
    };
  }

  if (isEnrolled) {
    const names = enrolled.map((c) => c.title).slice(0, 2).join('، ');
    const extra = enrolled.length > 2 ? ` (+${enrolled.length - 2})` : '';
    return {
      enrolledCourses: enrolled,
      isEnrolledInAnyCourse: true,
      courseContextLabel: `دعم عام • مشترك في: ${names}${extra}`,
    };
  }

  return {
    enrolledCourses: [],
    isEnrolledInAnyCourse: false,
    courseContextLabel: 'مسجل في المنصة (غير مشترك في كورس)',
  };
}
