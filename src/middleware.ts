import { defineMiddleware } from 'astro:middleware';
import { verifySession, SESSION_COOKIE } from './utils/auth-utils';
import { randomBytes } from 'node:crypto';

const ADMIN_ONLY_PATHS = [
  '/admin/pixels',
  '/admin/analytics',
  '/admin/import',
  '/api/admin/singletons/pixels',
  '/api/admin/analytics',
  '/api/admin/import',
];

// CSRF: lista de origens permitidas (same-origin por padrao)
function getAllowedOrigins(hostname: string): string[] {
  return [
    `https://${hostname}`,
    `http://${hostname}`,
    `http://localhost:4321`,
    `http://localhost:4322`,
  ];
}

// Valida Origin/Referer para rotas POST publicas
function validateOrigin(request: Request, pathname: string): boolean {
  const postPublicPaths = ['/api/leads'];
  if (!postPublicPaths.some(p => pathname.startsWith(p))) return true;
  if (request.method !== 'POST') return true;

  const origin = request.headers.get('Origin') || '';
  const referer = request.headers.get('Referer') || '';
  const url = new URL(request.url);
  const allowed = getAllowedOrigins(url.hostname);

  if (!origin && !referer) return false;

  for (const base of allowed) {
    if (origin.startsWith(base)) return true;
    try { if (new URL(referer).origin.startsWith(base)) return true; } catch { /* skip */ }
  }
  return false;
}

// CSP headers para respostas publicas
const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://connect.facebook.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' https://fonts.gstatic.com",
  "frame-src 'self' https://www.google.com https://maps.google.com",
  "connect-src 'self' https://www.google-analytics.com https://graph.facebook.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;

  // Validacao Origin/Referer para POST publicos (CSRF protection)
  if (!validateOrigin(context.request, pathname)) {
    return new Response(JSON.stringify({ success: false, error: 'Origem nao permitida' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Gerar nonce CSRF para paginas publicas com formularios
  const isPublicForm = pathname === '/contato' || pathname.startsWith('/servicos/');
  if (isPublicForm) {
    context.locals.csrfToken = randomBytes(32).toString('hex');
  }

  // Chamada ao next ANTES de verificar admin, para capturar a resposta
  const isAdminUI = pathname.startsWith('/admin');
  const isAdminAPI = pathname.startsWith('/api/admin');

  if (!isAdminUI && !isAdminAPI) {
    const response = await next();

    // Injetar CSP em paginas publicas
    if (response.headers.get('Content-Type')?.includes('text/html') && !pathname.startsWith('/api/')) {
      response.headers.set('Content-Security-Policy', CSP_HEADER);
      response.headers.set('X-Content-Type-Options', 'nosniff');
      response.headers.set('X-Frame-Options', 'SAMEORIGIN');
      response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    }

    return response;
  }

  // Rotas publicas do admin — nunca precisam de login
  if (
    pathname === '/admin/login' ||
    pathname === '/admin/setup' ||
    pathname.startsWith('/admin/login/') ||
    pathname.startsWith('/admin/setup/') ||
    pathname.startsWith('/api/admin/auth/')
  ) {
    return next();
  }

  // Verificar cookie de sessao
  const token = context.cookies.get(SESSION_COOKIE)?.value ?? '';
  const user = token ? verifySession(token) : null;

  if (!user) {
    if (token) context.cookies.delete(SESSION_COOKIE, { path: '/' });
    return isAdminAPI
      ? new Response(JSON.stringify({ success: false, error: 'Nao autorizado' }), {
          status: 401, headers: { 'Content-Type': 'application/json' },
        })
      : context.redirect('/admin/login');
  }

  // Controle por role
  const isAdminOnly = ADMIN_ONLY_PATHS.some(p => pathname.startsWith(p));
  if (isAdminOnly && user.adminRole !== 'admin') {
    return isAdminAPI
      ? new Response(JSON.stringify({ success: false, error: 'Permissao insuficiente' }), {
          status: 403, headers: { 'Content-Type': 'application/json' },
        })
      : context.redirect('/admin?error=permission');
  }

  // Expor usuario para as paginas/componentes
  context.locals.user = {
    slug: user.slug,
    name: user.name,
    adminRole: user.adminRole,
  };

  return next();
});
