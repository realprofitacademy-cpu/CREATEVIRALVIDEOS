import type { APIRoute } from 'astro';

export const prerender = false;

const STRIPE_PRICE_ID = 'price_1UieJxHAnHuL4gEXYgyMPhQQ';

export const GET: APIRoute = async ({ url }) => {
  const stripeKey = import.meta.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY;

  if (!stripeKey) {
    return new Response('Missing STRIPE_SECRET_KEY in environment variables (.env)', {
      status: 500,
    });
  }

  const origin = url.origin;
  const body = new URLSearchParams({
    mode: 'payment',
    'line_items[0][price]': STRIPE_PRICE_ID,
    'line_items[0][quantity]': '1',
    success_url: `${origin}/download?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/#packs`,
  });

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${stripeKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const session = await res.json();

  if (!res.ok || !session.url) {
    return new Response(
      `Stripe error: ${session?.error?.message || 'Could not create checkout session'}`,
      { status: 500 }
    );
  }

  return Response.redirect(session.url, 303);
};
