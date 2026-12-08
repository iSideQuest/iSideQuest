// js/creators.js — who gets Creator access (sees every feature, incl. creator-only ones).
// Kept out of main.js so the app core holds no account details.
// Firebase Auth UIDs of Creator accounts:
export const CREATOR_UIDS = [
  'VD8hwPkOLTUN2Dsn1KsIBvUD65p1',
];
// Verified sign-in emails that also count as Creator:
export const CREATOR_EMAILS = [
  'isidequestcontact@gmail.com',
];
export function isCreatorUser(user) {
  if (!user) return false;
  const email = String(user.email || '').toLowerCase();
  return CREATOR_UIDS.includes(user.uid) || (!!email && CREATOR_EMAILS.includes(email));
}
