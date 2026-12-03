import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';

export const prerender = false;

// In-memory download counter per Stripe session_id (persists while server runs;
// for multi-instance production, replace with Redis / DB / KV).
const downloadCounts = new Map<string, number>();
const MAX_DOWNLOADS_PER_SESSION = 3;

const ALLOWED_FILES: Record<string, { filename: string; contentType: string }> = {
  zip: {
    filename: 'videos-explicativos-claude.zip',
    contentType: 'application/zip',
  },
  pdf: {
    filename: 'IA_Crea_Videos_Virales_Guia_Pro.pdf',
    contentType: 'application/pdf',
  },
};

export const GET: APIRoute = async ({ url }) => {
  const sessionId = url.searchParams.get('session_id')?.trim();
  const fileKey = url.searchParams.get('file')?.trim() || 'zip';
  const fileMeta = ALLOWED_FILES[fileKey];
  const stripeKey = import.meta.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY;

  if (!sessionId) {
    return new Response('Missing session_id', { status: 400 });
  }

  if (!fileMeta) {
    return new Response('Invalid file requested', { status: 400 });
  }

  if (!stripeKey) {
    return new Response('Server misconfigured: STRIPE_SECRET_KEY is not set', { status: 500 });
  }

  // Verify payment with Stripe API
  const stripeRes = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    {
      headers: {
        Authorization: `Bearer ${stripeKey}`,
      },
    }
  );

  if (!stripeRes.ok) {
    return new Response('Invalid or expired checkout session', { status: 403 });
  }

  const session = await stripeRes.json();

  if (session.payment_status !== 'paid') {
    return new Response('Payment not completed', { status: 403 });
  }

  // Enforce download limit per paid session + file to prevent link sharing
  const counterKey = `${sessionId}:${fileKey}`;
  const used = downloadCounts.get(counterKey) ?? 0;
  if (used >= MAX_DOWNLOADS_PER_SESSION) {
    return new Response(
      'Download limit reached for this file. Please contact support if you need help.',
      { status: 403 }
    );
  }

  // Serve file from private/ (outside public/ so it cannot be accessed directly)
  const filePath = path.resolve(process.cwd(), 'private', fileMeta.filename);
  if (!fs.existsSync(filePath)) {
    return new Response(`Product file not found on server (private/${fileMeta.filename})`, {
      status: 404,
    });
  }

  downloadCounts.set(counterKey, used + 1);
  const fileBuffer = fs.readFileSync(filePath);

  return new Response(fileBuffer, {
    status: 200,
    headers: {
      'Content-Type': fileMeta.contentType,
      'Content-Disposition': `attachment; filename="${fileMeta.filename}"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    },
  });
};
