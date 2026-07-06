import { NextResponse } from 'next/server';
import { getAdminAuth } from '@/lib/firebase-admin';
import { validateInviteCode } from '@/lib/auth-helpers';

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: '인증 토큰이 없습니다.' }, { status: 401 });
    }

    const { inviteCode } = await request.json();
    if (!validateInviteCode(inviteCode ?? '')) {
      return NextResponse.json({ error: '유효하지 않은 초대 코드입니다.' }, { status: 403 });
    }

    const token = authHeader.slice(7);
    const decoded = await getAdminAuth().verifyIdToken(token);
    await getAdminAuth().setCustomUserClaims(decoded.uid, { approved: true });

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
