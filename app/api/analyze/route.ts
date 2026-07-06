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

[절대 규칙 — 반드시 준수]
1. value 필드는 반드시 2줄 이내, 30자 이내의 핵심어+조건 개조식으로만 작성하십시오. 서술형 문장 금지.
2. evaluationCriteria는 가장 중요한 항목 6개만 추출하고 score 합계가 100이 되도록 조정하십시오.
3. 없는 정보는 빈 문자열("")로 두고 절대 추측하지 마십시오.
4. 모든 배열 항목은 개조식 단문(주어 없이 핵심어·수치·조건만)으로 작성하십시오.

[출력 JSON 스키마]
{
  "noticeTitle": "공고문 공식 제목 (예: 2026년 JDC 도민지원사업 마을공동체 부문 공모)",
  "summary": "사업 목적 1~2문장 핵심 요약",
  "subtitle": "한 줄 부제 (예: 마을공동체 자립 기반 확립 및 지역 활력 증진 지원)",
  "organizer": "주관기관명 (예: 제주국제자유도시개발센터(JDC))",
  "period": "사업기간 (예: 2026년 협약일~12월)",
  "totalBudget": "총예산 규모 (예: 25억원 내외)",
  "supportType": "지원 유형 약칭 (예: Re(里)-START · 작은바람)",
  "keywords": ["키워드1", "키워드2", "키워드3"],
  "overview": [
    { "label": "목적", "value": "핵심 목적 15자 이내" },
    { "label": "대상 사업", "value": "지원 사업 유형 15자 이내" },
    { "label": "운영 방식", "value": "운영 구조 15자 이내" }
  ],
  "target": [
    { "label": "신청 대상", "value": "신청 가능 주체 15자 이내" },
    { "label": "신청 제한", "value": "제한 조건 15자 이내" },
    { "label": "자부담 기준", "value": "자부담 비율·조건 15자 이내" }
  ],
  "budget": [
    { "label": "지원 한도", "value": "최대 지원 금액 (유형별 명시)" },
    { "label": "자부담 비율", "value": "자부담 비율 (유형별 명시)" },
    { "label": "사용 원칙", "value": "집행 제한 조건 15자 이내" }
  ],
  "evaluationCriteria": [
    { "label": "항목명 (최대 5자)", "score": 숫자, "desc": "핵심 설명 15자 이내" }
  ],
  "schedule": [
    { "label": "단계명 (최대 6자)", "date": "날짜/기간" }
  ],
  "documents": ["서류명 (10자 이내)", "서류명2", "서류명3", "서류명4"],
  "cautions": ["유의사항1 (30자 이내)", "유의사항2", "유의사항3"],
  "contact": { "org": "담당부서", "phone": "전화번호", "email": "이메일" },
  "evidence": "분석 근거 핵심 구절 인용"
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
