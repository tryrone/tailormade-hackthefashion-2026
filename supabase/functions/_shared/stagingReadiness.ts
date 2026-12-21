/** Read-only acceptance preflight: a live BACHS key must never reach a provider call. */
export async function bachsSandboxReadiness() {
  const key = Deno.env.get('BACHS_API_KEY'),
    account = Deno.env.get('BACHS_ACCOUNT_ID');
  if (!key?.startsWith('sk_sandbox_') || !account)
    return {
      sandbox: false,
      ready: false,
      reason: key?.startsWith('sk_live_') ? 'live_key_configured' : 'sandbox_configuration_missing',
    };
  try {
    const response = await fetch('https://sandbox-api.bachs.io/v1/accounts/me', {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return { sandbox: true, ready: false, reason: 'sandbox_account_read_failed' };
    const data = await response.json();
    const checks = {
      account_matches: data.id === account,
      active: data.is_active === true,
      ngn: data.balance_currencies?.includes('NGN') === true,
      merchant_pays_fee: data.fee_handling === 'account_pays_fee',
      bank_transfer: data.enabled_payment_methods?.NGN_BANK_TRANSFER?.enabled === true,
      card: data.enabled_payment_methods?.NGN_CARD?.enabled === true,
    };
    return { sandbox: true, ready: Object.values(checks).every(Boolean), checks };
  } catch {
    return { sandbox: true, ready: false, reason: 'sandbox_account_read_failed' };
  }
}
