import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Digital Asset Links endpoint for Android Trusted Web Activity (TWA / Google Play / PWABuilder).
 * Configure ANDROID_TWA_PACKAGE_NAME and ANDROID_TWA_SHA256_FINGERPRINTS in environment variables
 * once the Android signing keystore is generated.
 */
export async function GET() {
  const packageName = (process.env.ANDROID_TWA_PACKAGE_NAME || '').trim();
  const fingerprintsRaw = (process.env.ANDROID_TWA_SHA256_FINGERPRINTS || '').trim();
  const fingerprints = fingerprintsRaw
    .split(',')
    .map((fp) => fp.trim())
    .filter(Boolean);

  if (!packageName || fingerprints.length === 0) {
    return NextResponse.json([], {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  return NextResponse.json(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ],
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    }
  );
}
