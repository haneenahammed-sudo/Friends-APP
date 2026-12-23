export async function sendVerificationEmail(email: string, code: string, purpose: 'signup' | 'reset'): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error('Email delivery is not configured');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: [email],
      subject: purpose === 'signup' ? 'Verify your Friends App account' : 'Reset your Friends App password',
      text: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Email delivery failed');
}
