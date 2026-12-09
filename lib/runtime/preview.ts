type Environment = Record<string, string | undefined>;

export function previewOrigin(env: Environment): string | undefined {
  if (env.VERCEL_ENV !== 'preview') return undefined;
  const host = env.VERCEL_URL;
  if (!host || !/^[a-z0-9-]+\.vercel\.app$/i.test(host)) {
    throw new Error('Preview deployment origin is missing or invalid.');
  }
  return `https://${host}`;
}

export function databaseUrl(env: Environment): string | undefined {
  if (env.VERCEL_ENV !== 'preview') return env.DATABASE_URL;
  if (!env.PREVIEW_DATABASE_URL) throw new Error('Isolated preview database is not configured.');
  const target = new URL(env.PREVIEW_DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(target.protocol)) throw new Error('Invalid preview database protocol.');
  if (env.DATABASE_URL) {
    const production = new URL(env.DATABASE_URL);
    const host = (url: URL) => url.hostname.replace('-pooler.', '.');
    if (host(target) === host(production)) throw new Error('Preview must use a different database server from production.');
  }
  return target.toString();
}
