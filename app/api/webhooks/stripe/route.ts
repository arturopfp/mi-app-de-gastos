import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'

// Forzar el Edge Runtime para obtener el cuerpo de la solicitud sin modificar
export const runtime = 'edge'

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret) {
    console.error('Stripe webhook secret is not set in environment variables.')
    return new Response(JSON.stringify({ error: { message: 'Server configuration error.' } }), { status: 500 })
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    console.error('Stripe signature is missing from the request headers.')
    return new Response(JSON.stringify({ error: { message: 'Missing stripe-signature header.' } }), { status: 400 })
  }

  const body = await request.text()

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)
  // Usar la clave de servicio para tener permisos de escritura
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      webhookSecret
    )
  } catch (err) {
    const errorMessage = `Webhook Error: ${(err as Error).message}`
    console.error(errorMessage)
    return new Response(JSON.stringify({ error: { message: errorMessage } }), { status: 400 })
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session
      const customerId = session.customer as string
      const subscriptionId = session.subscription as string

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id')
        .eq('stripe_customer_id', customerId)
        .single()
      
      if (profileError) {
        console.error(`[Webhook Error] Error finding profile for customer ${customerId}:`, profileError.message)
        return new Response(JSON.stringify({ error: { message: 'Profile not found.' } }), { status: 404 })
      }

      if (profile) {
        // SOLUCIÓN: Verificar explícitamente si la actualización falla
        const { error: updateError } = await supabase
          .from('profiles')
          .update({
            subscription_status: 'active',
            stripe_subscription_id: subscriptionId,
          })
          .eq('id', profile.id)

        if (updateError) {
          // Si hay un error, lo mostraremos en la consola
          console.error(`[Webhook Error] Fallo al actualizar el perfil para el usuario ${profile.id}:`, updateError.message)
          return new Response(JSON.stringify({ error: { message: `Failed to update profile: ${updateError.message}` } }), { status: 500 })
        } else {
          // Solo si no hay error, confirmamos el éxito
          console.log(`[Webhook] Suscripción activada exitosamente para el usuario: ${profile.id}`)
        }
      } else {
        console.error(`[Webhook Error] Event ${event.id}: No se encontró perfil para el customerId: ${customerId}`)
      }
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error(`Error processing webhook ${event.id}:`, errorMessage)
    return new Response(JSON.stringify({ error: { message: 'Internal server error.' } }), { status: 500 })
  }

  return new Response(JSON.stringify({ received: true }), { status: 200 })
}
