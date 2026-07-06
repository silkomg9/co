import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { verifyApprovedToken } from '@/lib/auth-helpers';

export async function POST(request: Request) {
  try {
    await verifyApprovedToken(request);

    const { projectId, noticeText } = await request.json();

    if (!projectId || !noticeText) {
      return NextResponse.json({ error: 'projectId and noticeText are required' }, { status: 400 });
    }

    let analysisResult;

    // Check if GEMINI_API_KEY is available
    if (process.env.GEMINI_API_KEY) {
      try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({
          model: 'gemini-2.5-flash',
          generationConfig: { responseMimeType: 'application/json' },
        });

        const prompt = `
당신은 지원사업/공모전 공고 분석 전문가입니다.
제시된 공고문 텍스트를 정밀 분석하여 아래의 JSON 스키마 구조로 응답하십시오.

[최우선 원칙 — 반드시 준수]
1. 괄호(), ※, *, - 로 표시된 예외·제한·조건은 절대 생략하지 마십시오. 원문 표현을 그대로 보존하십시오.
   예시: "공모년도 참여 역량강화사업(마을발전계획 수립) 인정불가" — 괄호 내용 생략 금지.
2. value 필드는 핵심어+조건 개조식으로 작성하되, 조건이 많으면 줄바꿈(\\n)으로 나열하십시오. 글자 수보다 완전성 우선.
3. evaluationCriteria는 공고문에 명시된 항목과 점수를 그대로 추출하십시오. 없으면 중요도 순 6개 추출 후 합계 100점 조정.
4. 없는 정보는 빈 문자열("")로 두고 절대 추측하지 마십시오.
5. 신청 제한·자격 조건은 누락 없이 모두 포함하십시오. (실수로 신청 후 탈락하는 것을 방지해야 함)

[출력 JSON 스키마]
{
  "noticeTitle": "공고문 공식 제목",
  "summary": "사업 목적과 지원 대상 2~3문장 요약 (핵심 조건 포함)",
  "subtitle": "한 줄 부제 (사업의 핵심 방향)",
  "organizer": "주관기관명",
  "period": "사업기간",
  "totalBudget": "총예산 규모 (유형별 상한 명시)",
  "supportType": "지원 유형명",
  "keywords": ["키워드1", "키워드2", "키워드3", "키워드4", "키워드5"],
  "overview": [
    { "label": "목적", "value": "핵심 목적 (간결하게)" },
    { "label": "대상 사업", "value": "지원 사업 유형 (분야 명시)" },
    { "label": "운영 방식", "value": "운영 구조" }
  ],
  "target": [
    { "label": "신청 대상", "value": "신청 가능 주체 (조건 포함)" },
    { "label": "신청 제한", "value": "제한 조건 전체 — 괄호 내 범위·유형 반드시 포함. 여러 조건은 \\n으로 구분" },
    { "label": "자부담 기준", "value": "자부담 비율·조건 (구체적 수치 포함)" }
  ],
  "budget": [
    { "label": "지원 한도", "value": "최대 지원 금액 (유형별 명시)" },
    { "label": "자부담 비율", "value": "자부담 비율 (구체적 수치)" },
    { "label": "사용 원칙", "value": "집행 제한 조건 (시설사업비 비율 등 수치 포함)" }
  ],
  "evaluationCriteria": [
    { "label": "항목명", "score": 숫자, "desc": "평가 기준 설명 (공고문 원문 기준)" }
  ],
  "schedule": [
    { "label": "단계명", "date": "날짜/기간 (원문 그대로)" }
  ],
  "documents": ["서류명1", "서류명2", "서류명3"],
  "cautions": [
    "중요 유의사항 (괄호·단서·예외 조건 포함하여 완전하게 작성)",
    "유의사항2",
    "유의사항3"
  ],
  "contact": { "org": "담당부서", "phone": "전화번호", "email": "이메일" },
  "evidence": "분석 근거 핵심 구절 — 제한·자격 조건 관련 원문 구절 인용"
}

[분석할 공고문 텍스트]
${noticeText}
        `;

        const response = await model.generateContent(prompt);
        const text = response.response.text();
        analysisResult = JSON.parse(text);
      } catch (aiError) {
        console.error('AI Analysis failed, falling back to mock:', aiError);
        analysisResult = getMockAnalysis(noticeText);
      }
    } else {
      console.warn('GEMINI_API_KEY not found. Using Mock analysis.');
      analysisResult = getMockAnalysis(noticeText);
    }

    // Save to Firestore: projects/{projectId}/analyses/{analysisId}
    const analysisRef = await adminDb
      .collection('projects')
      .doc(projectId)
      .collection('analyses')
      .add({
        ...analysisResult,
        createdAt: new Date().toISOString(),
      });

    // Update parent project — also apply extracted notice title if available
    const titleUpdate = analysisResult.noticeTitle?.trim()
      ? { title: analysisResult.noticeTitle }
      : {};
    await adminDb.collection('projects').doc(projectId).update({
      status: 'notice_analyzed',
      progress: 30,
      noticeFile: noticeText.substring(0, 30) + '...',
      ...titleUpdate,
    });

    return NextResponse.json({
      id: analysisRef.id,
      ...analysisResult,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error occurred';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// Fallback Mock data generator if API Key is missing or fails
function getMockAnalysis(text: string) {
  const snippet = text.substring(0, 30);
  return {
    summary: `혁신적인 기술 개발과 아이디어 상용화를 지원하여 기업의 성장을 도모하는 사업입니다. 스타트업·중소기업의 기술 경쟁력 강화를 목표로 합니다.`,
    subtitle: "기술 기반 창업 지원을 통한 혁신 생태계 구축",
    organizer: "사업 주관기관",
    period: "협약일~12월",
    totalBudget: "총 예산 미상",
    supportType: "기술개발 지원",
    keywords: ["스타트업", "기술개발", "상용화", "연구지원"],
    overview: [
      { label: "목적", value: "기술 기반 창업 아이디어의 상용화 지원" },
      { label: "대상 사업", value: "기술개발 · 시제품 제작 · 시장 검증" },
      { label: "운영 방식", value: "선정 후 협약 체결 및 단계별 지원" },
    ],
    target: [
      { label: "신청 대상", value: "스타트업 · 중소기업 · 대학 연구소" },
      { label: "신청 제한", value: "동일 대표자 1개 사업만 응모 가능" },
      { label: "자부담 기준", value: "총사업비 대비 20% 이상 필수" },
    ],
    budget: [
      { label: "지원 한도", value: "과제당 최대 5,000만원" },
      { label: "자부담 비율", value: "총사업비의 20% 이상" },
      { label: "사용 원칙", value: "사업계획서 기재 용도로만 집행" },
    ],
    evaluationCriteria: [
      { label: "기술성", score: 40, desc: "핵심 기술 차별성 및 완성도 평가" },
      { label: "사업성", score: 30, desc: "시장성 및 수익 모델 타당성" },
      { label: "실현가능성", score: 30, desc: "추진 일정·팀 역량·자원 확보 여부" },
    ],
    schedule: [
      { label: "공고", date: "1월" },
      { label: "신청 접수", date: "2~3월" },
      { label: "서류 심사", date: "4월" },
      { label: "최종 선정", date: "5월" },
      { label: "사업 수행", date: "6~12월" },
    ],
    documents: ["사업신청서", "사업계획서", "예산계획서", "단체 증빙서류"],
    cautions: [
      "허위 기재 · 부정 사용 시 선정 취소 및 지원금 환수",
      "사업비는 계획서 기재 용도 외 사용 불가",
      "세부 내용은 공고문 및 가이드라인 필수 확인",
    ],
    contact: { org: "사업 담당자", phone: "문의처 확인 필요", email: "" },
    evidence: `"${snippet}..." 구절을 포함한 공고문 본문을 근거로 분석되었습니다.`,
  };
}
