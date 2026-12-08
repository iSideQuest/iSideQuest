// js/creators.js — who gets Creator access (sees every feature, incl. creator-only ones).
// Kept out of main.js. No email addresses are stored here: Creator sign-in
// emails are matched by their SHA-256 fingerprint (lower-case email).
// Firebase Auth UIDs of Creator accounts:
export const CREATOR_UIDS = [
  'VD8hwPkOLTUN2Dsn1KsIBvUD65p1',
];
// SHA-256 of each Creator sign-in email (lower case). To add one, open the
// browser console and run:
//   [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('their email'.toLowerCase())))].map(b => b.toString(16).padStart(2, '0')).join('')
export const CREATOR_EMAIL_HASHES = [
  '262e4a85d717cc10827079446a843b82e1d2de0e0095ea3f3a934ec67a94ea74',
];
// Instant check (UID only)
export function isCreatorUser(user) {
  return !!user && CREATOR_UIDS.includes(user.uid);
}
// Full check including the email fingerprint (async: hashing is async in browsers)
export async function isCreatorByEmail(user) {
  const email = String((user && user.email) || '').trim().toLowerCase();
  if (!email || !(window.crypto && crypto.subtle)) return false;
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
    const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    return CREATOR_EMAIL_HASHES.includes(hex);
  } catch { return false; }
}
