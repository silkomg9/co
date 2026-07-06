import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'File is required' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const data = new Uint8Array(arrayBuffer);

    // pdfjs-dist를 동적 import로 로드 (서버리스 환경 호환)
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

    // Node.js 환경에서는 워커 없이 실행
    pdfjs.GlobalWorkerOptions.workerSrc = '';

    const pdf = await pdfjs.getDocument({ data, useWorkerFetch: false, isEvalSupported: false }).promise;
    const numPages = pdf.numPages;

    const textParts: string[] = [];
    for (let i = 1; i <= numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item: { str?: string }) => item.str ?? '')
        .join(' ');
      textParts.push(pageText);
    }

    const text = textParts.join('\n');

    if (!text.trim()) {
      return NextResponse.json({ error: 'PDF에서 텍스트를 추출할 수 없습니다.' }, { status: 422 });
    }

    return NextResponse.json({ text }, { status: 200 });
  } catch (error) {
    console.error('[upload] error:', error);
    const message = error instanceof Error ? error.message : 'Unknown error occurred';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
