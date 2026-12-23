// Firebase Identity Toolkit handles passwords and delivers hosted email links.
type FirebaseResult = { localId?: string; email?: string; idToken?: string; users?: Array<{
  localId: string; email: string; emailVerified: boolean; disabled?: boolean;
}> };

export const firebaseEnabled = () => Boolean(process.env.FIREBASE_API_KEY);

async function callFirebase(method: string, body: Record<string, unknown>): Promise<FirebaseResult> {
  const key = process.env.FIREBASE_API_KEY;
  if (!key) throw new Error('Firebase Authentication is not configured');
  const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Firebase Authentication request failed');
  return await response.json() as FirebaseResult;
}

export async function firebaseRegister(email: string, password: string) {
  let result: FirebaseResult;
  try {
    result = await callFirebase('signUp', { email, password, returnSecureToken: true });
  } catch {
    // An interrupted signup may already have created the Firebase account.
    result = await callFirebase('signInWithPassword', { email, password, returnSecureToken: true });
  }
  if (!result.localId || !result.idToken) throw new Error('Invalid Firebase response');
  await callFirebase('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: result.idToken });
  return result.localId;
}

export async function firebaseSignIn(email: string, password: string) {
  const result = await callFirebase('signInWithPassword', { email, password, returnSecureToken: true });
  if (!result.idToken) throw new Error('Invalid Firebase response');
  const lookup = await callFirebase('lookup', { idToken: result.idToken });
  const user = lookup.users?.[0];
  if (!user || user.disabled || user.email.toLowerCase() !== email.toLowerCase()) {
    throw new Error('Invalid Firebase identity');
  }
  return user;
}

export async function firebaseReset(email: string) {
  await callFirebase('sendOobCode', { requestType: 'PASSWORD_RESET', email });
}
