import { getAdminAuth, getAdminDb } from './firebase-admin';

export function validateInviteCode(code: string): boolean {
  const valid = (process.env.INVITE_CODES ?? '')
    .split(',')
    .map(c => c.trim().toUpperCase())
    .filter(Boolean);
  return valid.includes(code.trim().toUpperCase());
}

export async function verifyApprovedToken(request: Request): Promise<string> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) throw new Error('인증 토큰이 없습니다.');

  const token = authHeader.slice(7);
  const decoded = await getAdminAuth().verifyIdToken(token);
  const uid = decoded.uid;

  if (decoded.approved) return uid;

  // 기존 사용자 자동 승인: 이미 프로젝트가 있으면 초대 코드 없이 통과
  const existing = await getAdminDb()
    .collection('projects')
    .where('ownerId', '==', uid)
    .limit(1)
    .get();

  if (!existing.empty) {
    await getAdminAuth().setCustomUserClaims(uid, { approved: true });
    return uid;
  }

  throw new Error('승인되지 않은 계정입니다. 초대 코드로 가입해주세요.');
}
