import { NextResponse } from "next/server";
// Public fingerprint from Play Console's Digital Asset Links JSON for this package.
const playSigningCertificate = "63:D0:D8:CF:8A:98:36:89:B7:EF:DC:EA:D6:9B:EE:E9:81:50:C2:A6:EF:73:CD:1D:94:13:9C:3C:1F:D0:70:BC";

export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 || playSigningCertificate)
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^([A-Fa-f0-9]{2}:){31}[A-Fa-f0-9]{2}$/.test(s));
  if (!fingerprints.length) return NextResponse.json([], { status: 503 });
  return NextResponse.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.nocapsai.grantflow",
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ],
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
