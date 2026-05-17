/**
 * api/leads/index.ts
 *
 * POST — Endpoint publico para receber submissoes de formularios do site.
 * Salva o lead em data/leads.json (ou GitHub em producao).
 * Rate-limited por IP: max 5 requisicoes em 60s.
 * Validacao server-side completa + sanitizacao de HTML.
 *
 * Body JSON: { name, email?, message, subject?, phone?, source }
 * source: contato | local-contato | servico-sidebar
 */

import type { APIRoute } from 'astro';
import { createLead } from '../../../utils/leads-utils';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SANITIZE_RE = /<[^>]*>/g;

function sanitize(str: string): string {
  return str.replace(SANITIZE_RE, '');
}

function isValidSource(s: string): s is 'contato' | 'local-contato' | 'servico-sidebar' {
  return ['contato', 'local-contato', 'servico-sidebar'].includes(s);
}

// Rate limit em memoria (reseta a cada deploy)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW = 60_000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
    return true;
  }
  entry.count++;
  return entry.count <= RATE_LIMIT_MAX;
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    const ip = clientAddress || 'unknown';
    if (!checkRateLimit(ip)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Muitas requisicoes. Tente novamente em breve.' }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!request.headers.get('Content-Type')?.includes('application/json')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Content-Type deve ser application/json' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const body = await request.json();
    const name = sanitize(String(body.name || '').trim()).slice(0, 200);
    const email = sanitize(String(body.email || '').trim()).slice(0, 200);
    const message = sanitize(String(body.message || '').trim()).slice(0, 5000);
    const subject = sanitize(String(body.subject || '').trim()).slice(0, 200);
    const phone = sanitize(String(body.phone || '').trim()).slice(0, 30);
    const rawSource = String(body.source || 'contato').trim();
    const source = isValidSource(rawSource) ? rawSource : 'contato';
    const extra = body.extra && typeof body.extra === 'object' ? body.extra : undefined;

    if (!name || name.length < 2) {
      return new Response(
        JSON.stringify({ success: false, error: 'Nome deve ter pelo menos 2 caracteres' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!message || message.length < 5) {
      return new Response(
        JSON.stringify({ success: false, error: 'Mensagem deve ter pelo menos 5 caracteres' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (email && !EMAIL_RE.test(email)) {
      return new Response(
        JSON.stringify({ success: false, error: 'E-mail invalido' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (phone && !/^\+?\d[\d\s\-()]{6,}$/.test(phone)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Telefone invalido' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!email && !phone) {
      return new Response(
        JSON.stringify({ success: false, error: 'Informe e-mail ou telefone' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const lead = await createLead({
      name,
      email: email || undefined,
      message,
      subject: subject || undefined,
      phone: phone || undefined,
      source,
      extra,
    });

    if (!lead) {
      return new Response(
        JSON.stringify({ success: false, error: 'Erro ao salvar lead' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ success: true, id: lead.id }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('\x1b[31m Erro ao criar lead:\x1b[0m', e);
    return new Response(
      JSON.stringify({ success: false, error: 'Erro interno' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
