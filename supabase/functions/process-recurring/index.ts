import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { add } from 'https://esm.sh/date-fns@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  // Handle CORS preflight request
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    )
    
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const today = new Date().toISOString().slice(0, 10);

    // 1. Fetch all recurring transactions that are due today or in the past
    const { data: recurringTxs, error: fetchError } = await supabaseAdmin
      .from('recurring_transactions')
      .select('*')
      .lte('next_due_date', new Date().toISOString());

    if (fetchError) {
      throw fetchError;
    }

    if (!recurringTxs || recurringTxs.length === 0) {
      return new Response(JSON.stringify({ message: "No recurring transactions to process." }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    }

    // 2. Process each due transaction
    for (const recTx of recurringTxs) {
      // a. Create the new transaction
      await supabaseAdmin.rpc('create_transaction_and_update_balance', {
        p_user_id: recTx.user_id,
        p_account_id: recTx.account_id,
        p_amount: recTx.amount,
        p_category: recTx.category,
      });

      // b. Calculate the next due date
      let nextDueDate;
      const currentDueDate = new Date(recTx.next_due_date);
      if (recTx.frequency === 'weekly') {
        nextDueDate = add(currentDueDate, { weeks: 1 });
      } else if (recTx.frequency === 'monthly') {
        nextDueDate = add(currentDueDate, { months: 1 });
      } else if (recTx.frequency === 'yearly') {
        nextDueDate = add(currentDueDate, { years: 1 });
      }

      // c. Update the recurring transaction with the new next_due_date
      await supabaseAdmin
        .from('recurring_transactions')
        .update({ next_due_date: nextDueDate.toISOString() })
        .eq('id', recTx.id);
    }

    return new Response(JSON.stringify({ message: `Processed ${recurringTxs.length} transactions.` }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
