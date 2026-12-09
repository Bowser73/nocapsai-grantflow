// Preview requests must keep their own origin. A production AUTH_URL inherited
// by Vercel previews otherwise makes Auth.js rewrite requests to production.
// Production and local configuration are deliberately left unchanged.
export function isolatePreviewAuth(env: Record<string, string | undefined>) {
  if (env.VERCEL_ENV !== "preview") return;
  delete env.AUTH_URL;
  delete env.NEXTAUTH_URL;
}

export function localLoginDestination(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return "/dashboard";
  return value;
}
