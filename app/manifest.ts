import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Easy English مع مستر محمد رضوان',
    short_name: 'EasyEnglish',
    description:
      'المنصة التعليمية المتطورة لتدريس مادة اللغة الإنجليزية للثانوية العامة والأزهرية مع مستر محمد رضوان.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait-primary',
    background_color: '#f8fafc',
    theme_color: '#059669',
    dir: 'rtl',
    lang: 'ar',
    categories: ['education', 'books'],
    prefer_related_applications: false,
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'تسجيل الدخول للمنصة',
        short_name: 'دخول',
        description: 'تسجيل الدخول بالبريد الإلكتروني للانتقال المباشر إلى بوابتك',
        url: '/login',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'بوابة الطالب',
        short_name: 'الطالب',
        description: 'الدخول المباشر إلى لوحة تحكم الطالب والكورسات',
        url: '/student',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'بوابة المساعد',
        short_name: 'المساعد',
        description: 'الدخول المباشر إلى لوحة تحكم المساعد وجهاته',
        url: '/assistant',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'لوحة المعلم',
        short_name: 'المعلم',
        description: 'الدخول المباشر إلى لوحة إدارة مستر محمد رضوان',
        url: '/teacher',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
