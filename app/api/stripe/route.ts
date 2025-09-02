import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import Stripe from 'stripe'

export async function POST(request: Request) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        async get(name: string) {
          return (await cookieStore).get(name)?.value
        },
      },
    }
  )

  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('stripe_customer_id')
    .eq('id', session.user.id)
    .single()

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)
  const origin = request.headers.get('origin')

  try {
    const stripeSession = await stripe.checkout.sessions.create({
      customer: profile?.stripe_customer_id || undefined,
      customer_creation: profile?.stripe_customer_id ? undefined : 'always',
      line_items: [
        {
          price: process.env.STRIPE_PRICE_ID!,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      // SOLUCIÓN: Añadir la señal de éxito a la URL
      success_url: `${origin}/account?payment_success=true`,
      cancel_url: `${origin}/account`,
      metadata: {
        userId: session.user.id,
      },
    })
    return NextResponse.json({ url: stripeSession.url })
  } catch (error) {
    console.error('Error creating Stripe session:', error)
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    )
  }
}
