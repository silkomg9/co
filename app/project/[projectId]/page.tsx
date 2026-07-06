"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles, FileText, ArrowRight, ArrowLeft, Send, CheckCircle,
  Loader2, AlertCircle, Copy, Check, LayoutGrid, Award, DollarSign, Target, HelpCircle, ExternalLink, Globe, ChevronDown,
  Building2, Calendar, Users, Settings, User, Clock, Wallet, Percent, AlertTriangle, Phone, Mail, Ban, ChevronRight
} from "lucide-react";
import { auth } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";

interface ProjectDetails {
  id: string;
  title: string;
  status: "notice_analyzed" | "coaching" | "completed" | "initial";
  progress: number;
  noticeFile?: string;
  initialIdea?: string;
  coachingQuestions?: string[];
  answers?: string[];
}

interface CardItem {
  label: string;
  value: string;
}

interface EvalItem {
  label: string;
  score: number;
  desc: string;
}

interface ScheduleItem {
  label: string;
  date: string;
}

interface AnalysisData {
  noticeTitle?: string;
  summary: string;
  subtitle?: string;
  organizer?: string;
  period?: string;
  totalBudget?: string;
  supportType?: string;
  keywords: string[];
  overview?: CardItem[];
  target: string | string[] | CardItem[];
  evaluationCriteria: string | string[] | EvalItem[];
  budget: string | string[] | CardItem[];
  schedule?: ScheduleItem[];
  documents?: string[];
  cautions?: string[];
  contact?: { org?: string; phone?: string; email?: string };
  evidence: string;
}

interface WebSource {
  title: string;
  uri: string;
}

interface PlanData {
  businessName: string;
  necessity: string;
  purpose: string;
  schedule: string;
  indicator: string;
  benefit: string;
  sources?: WebSource[];
}

interface PageProps {
  params: Promise<{ projectId: string }>;
}

function isCardItems(val: unknown): val is CardItem[] {
  return Array.isArray(val) && val.length > 0 &&
    typeof (val[0] as CardItem)?.label === 'string' &&
    typeof (val[0] as CardItem)?.value === 'string';
}

function isEvalItems(val: unknown): val is EvalItem[] {
  return Array.isArray(val) && val.length > 0 &&
    typeof (val[0] as EvalItem)?.score === 'number';
}

function getItemIcon(label: string) {
  if (label.includes('목적')) return <Target className="h-3.5 w-3.5" />;
  if (label.includes('대상 사업')) return <Users className="h-3.5 w-3.5" />;
  if (label.includes('운영')) return <Settings className="h-3.5 w-3.5" />;
  if (label.includes('신청 대상')) return <User className="h-3.5 w-3.5" />;
  if (label.includes('신청 제한') || label.includes('제한')) return <Ban className="h-3.5 w-3.5" />;
  if (label.includes('자부담 기준')) return <Clock className="h-3.5 w-3.5" />;
  if (label.includes('지원 한도') || label.includes('한도')) return <Wallet className="h-3.5 w-3.5" />;
  if (label.includes('자부담 비율') || label.includes('비율')) return <Percent className="h-3.5 w-3.5" />;
  if (label.includes('사용') || label.includes('원칙')) return <AlertTriangle className="h-3.5 w-3.5" />;
  return <FileText className="h-3.5 w-3.5" />;
}

function renderCardValue(value: string, extra?: string) {
  const lines = value.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length <= 1) {
    return <p className={`text-xs font-medium leading-snug text-slate-800 ${extra ?? ''}`}>{value}</p>;
  }
  return (
    <ul className="space-y-1">
      {lines.map((line, i) => (
        <li key={i} className={`flex items-start gap-1.5 text-xs font-medium leading-snug text-slate-800 ${extra ?? ''}`}>
          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}

function toList(val: string | string[]): string[] {
  if (Array.isArray(val)) return val.filter(Boolean);
  if (!val) return [];
  const byNewline = val.split('\n').map(l => l.trim()).filter(Boolean);
  if (byNewline.length > 1) return byNewline;
  const byBullet = val.split(/\s*[·•]\s*/).map(l => l.trim()).filter(Boolean);
  if (byBullet.length > 1) return byBullet;
  const bySentence = val.split(/(?<=[다니요]\.)\s+/).map(l => l.trim()).filter(Boolean);
  if (bySentence.length > 1) return bySentence;
  return [val];
}

function parseEvalCriteria(text: string): Array<{ label: string; score: number }> {
  const regex = /([가-힣]{2,10})\((\d+)점\)/g;
  const items: Array<{ label: string; score: number }> = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    items.push({ label: match[1].trim(), score: parseInt(match[2]) });
  }
  return items;
}

export default function ProjectDetailPage({ params }: PageProps) {
  const { projectId } = use(params);
  const router = useRouter();

  // States
  const [project, setProject] = useState<ProjectDetails | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);
  const [plan, setPlan] = useState<PlanData | null>(null);
  
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // Inputs
  const [noticeText, setNoticeText] = useState("");
  const [ideaText, setIdeaText] = useState("");
  const [answers, setAnswers] = useState<string[]>(["", "", ""]);

  // Active step (1: Notice, 2: Idea & Coaching, 3: Plan Editor)
  const [activeStep, setActiveStep] = useState(1);

  // File Upload states and handlers
  const [fileUploading, setFileUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const handleFileUpload = async (file: File) => {
    if (file.type !== "application/pdf") {
      setError("PDF 파일만 업로드할 수 있습니다.");
      return;
    }

    setFileUploading(true);
    setError("");

    try {
      const arrayBuffer = await file.arrayBuffer();
      const data = new Uint8Array(arrayBuffer);

      // 브라우저에서 직접 PDF 파싱 (서버 불필요)
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc =
        `https://unpkg.com/pdfjs-dist@${pdfjs.version}/legacy/build/pdf.worker.min.mjs`;

      const pdf = await pdfjs.getDocument({ data, useWorkerFetch: false }).promise;
      const parts: string[] = [];

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        parts.push(
          content.items.map((item) => ("str" in item ? item.str : "")).join(" ")
        );
      }

      const text = parts.join("\n").trim();
      if (!text) throw new Error("PDF에서 텍스트를 추출할 수 없습니다.");
      setNoticeText(text);
    } catch (err) {
      const message = err instanceof Error ? err.message : "파일 파싱 중 오류가 발생했습니다.";
      setError(message);
    } finally {
      setFileUploading(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  // Fetch project details on load
  useEffect(() => {
    async function loadProject(token: string) {
      try {
        setLoading(true);
        setError("");

        // 단일 프로젝트 + 저장된 분석/계획서 조회
        const res = await fetch(`/api/projects/${projectId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.status === 404) {
          // 방금 생성되어 아직 DB에 없는 경우 — 1단계부터 시작
          setProject({
            id: projectId,
            title: "신규 공모 지원 프로젝트",
            status: "initial",
            progress: 10,
          });
          setLoading(false);
          return;
        }
        if (!res.ok) throw new Error("프로젝트를 불러오지 못했습니다.");

        const { project: found, analysis: savedAnalysis, plan: savedPlan } = await res.json();
        setProject(found);

        // 저장된 실제 데이터로 각 단계 복원
        if (savedAnalysis) setAnalysis(savedAnalysis);
        if (savedPlan) setPlan(savedPlan);
        if (found.answers) setAnswers(found.answers);

        // 상태에 따라 표시할 단계 결정 (이전 단계로 자유롭게 이동 가능)
        if (found.status === "completed") {
          setActiveStep(3);
        } else if (found.status === "coaching") {
          setActiveStep(2);
        } else if (found.status === "notice_analyzed") {
          setActiveStep(1.5);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "프로젝트 로드 중 오류가 발생했습니다.";
        setError(message);
      } finally {
        setLoading(false);
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }
      const token = await user.getIdToken();
      loadProject(token);
    });
    return unsubscribe;
  }, [projectId, router]);

  // Actions
  const handleAnalyzeNotice = async () => {
    if (!noticeText.trim()) return;
    setActionLoading(true);
    setError("");

    try {
      const token = await auth.currentUser!.getIdToken();
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ projectId, noticeText }),
      });
      if (!res.ok) throw new Error("공고문 분석에 실패했습니다.");
      const data = await res.json();
      
      setAnalysis(data);
      setProject(prev => prev ? { ...prev, status: "notice_analyzed", progress: 30 } : null);
      setActiveStep(1.5); // Move to analysis view
    } catch (err) {
      const message = err instanceof Error ? err.message : "분석 과정 중 오류가 발생했습니다.";
      setError(message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartCoaching = async () => {
    if (!ideaText.trim()) return;
    setActionLoading(true);
    setError("");

    try {
      const token = await auth.currentUser!.getIdToken();
      const res = await fetch("/api/coaching", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ projectId, idea: ideaText }),
      });
      if (!res.ok) throw new Error("코칭 질문 생성에 실패했습니다.");
      const data = await res.json();
      
      setProject(prev => prev ? { 
        ...prev, 
        status: "coaching", 
        progress: 60,
        initialIdea: ideaText, 
        coachingQuestions: data.questions 
      } : null);
      setActiveStep(2); // Go to coaching input step
    } catch (err) {
      const message = err instanceof Error ? err.message : "코칭 질문을 받아오지 못했습니다.";
      setError(message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleGeneratePlan = async () => {
    setActionLoading(true);
    setError("");

    try {
      const token = await auth.currentUser!.getIdToken();
      const res = await fetch("/api/generate-plan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ projectId, answers }),
      });
      if (!res.ok) throw new Error("사업계획서 초안 생성에 실패했습니다.");
      const data = await res.json();
      
      setPlan(data);
      setProject(prev => prev ? { ...prev, status: "completed", progress: 100 } : null);
      setActiveStep(3); // Go to plan editor step
    } catch (err) {
      const message = err instanceof Error ? err.message : "사업계획서 생성 중 오류가 발생했습니다.";
      setError(message);
    } finally {
      setActionLoading(false);
    }
  };

  const copyToClipboard = () => {
    if (!plan) return;
    const text = `
[사업명]
${plan.businessName}

[1. 사업의 필요성]
${plan.necessity}

[2. 사업의 목적]
${plan.purpose}

[3. 추진 일정 및 계획]
${plan.schedule}

[4. 핵심 성과 지표]
${plan.indicator}

[5. 기대 효과]
${plan.benefit}
    `.trim();

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50/50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="text-sm font-semibold text-slate-500">프로젝트 정보를 구성하고 있습니다...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50/50 text-slate-800">
      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/80 backdrop-blur-md">
        <div className="container mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="text-slate-500 hover:text-slate-900 transition-colors">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <span className="font-bold text-slate-900 line-clamp-1">{project?.title}</span>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">
            진행률 {project?.progress || 0}%
          </div>
        </div>
      </header>

      {/* Stepper Navigation */}
      <div className="border-b border-slate-200 bg-white">
        <div className="container mx-auto max-w-4xl px-6 py-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-400 sm:text-sm">
            <button
              onClick={() => setActiveStep(analysis ? 1.5 : 1)}
              className={`flex items-center gap-1.5 transition-colors ${activeStep >= 1 ? "text-blue-600 font-bold" : ""}`}
            >
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${activeStep >= 1 ? "bg-blue-600 text-white" : "bg-slate-100"}`}>1</span>
              공고 분석
            </button>
            <div className="h-px flex-1 bg-slate-200 mx-4"></div>
            <button 
              disabled={!analysis}
              onClick={() => setActiveStep(2)} 
              className={`flex items-center gap-1.5 transition-colors disabled:opacity-50 ${activeStep === 2 ? "text-blue-600 font-bold" : activeStep > 2 ? "text-slate-700" : ""}`}
            >
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${activeStep >= 2 ? "bg-blue-600 text-white" : "bg-slate-100"}`}>2</span>
              AI 코칭
            </button>
            <div className="h-px flex-1 bg-slate-200 mx-4"></div>
            <button 
              disabled={!plan}
              onClick={() => setActiveStep(3)} 
              className={`flex items-center gap-1.5 transition-colors disabled:opacity-50 ${activeStep === 3 ? "text-blue-600 font-bold" : ""}`}
            >
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${activeStep >= 3 ? "bg-blue-600 text-white" : "bg-slate-100"}`}>3</span>
              계획서 에디터
            </button>
          </div>
        </div>
      </div>

      {/* Main Panel */}
      <main className="container mx-auto flex-1 max-w-5xl px-6 py-10">
        {error && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl bg-red-50 p-4 text-sm font-medium text-red-600">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* STEP 1: Upload Notice & Analyze */}
        {activeStep === 1 && (
          <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200/80 bg-white p-8 shadow-sm">
            <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <FileText className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">공고문 정보 입력하기</h2>
            <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">
              분석할 공고문 PDF 파일을 업로드하거나 텍스트를 직접 입력해 주세요. AI가 사업 목표, 지원 조건, 핵심 평가 항목 등을 발췌하여 요약해 드립니다.
            </p>

            {/* PDF Upload Box */}
            <div 
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => document.getElementById("pdf-file-input")?.click()}
              className={`mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer transition-all ${
                dragActive ? "border-blue-500 bg-blue-50/30" : "border-slate-300 hover:border-blue-400 hover:bg-slate-50/50"
              }`}
            >
              <input 
                id="pdf-file-input"
                type="file" 
                accept=".pdf" 
                className="hidden" 
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileUpload(e.target.files[0]);
                  }
                }}
              />
              {fileUploading ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                  <p className="text-sm font-semibold text-blue-600">PDF 파일 분석 및 텍스트 추출 중...</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 text-slate-500">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400 mb-1">
                    <FileText className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">이곳에 PDF 공고문 파일을 끌어다 놓거나 클릭하세요</p>
                  <p className="text-xs">지원 형식: PDF (최대 10MB)</p>
                </div>
              )}
            </div>

            {/* OR Divider */}
            <div className="my-6 flex items-center justify-center gap-3">
              <div className="h-px flex-1 bg-slate-200"></div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">또는 직접 입력</span>
              <div className="h-px flex-1 bg-slate-200"></div>
            </div>

            <div className="mt-2">
              <textarea
                rows={12}
                placeholder="공고 내용을 이곳에 붙여넣으세요. (예: 사업 목적, 대상 자격, 예산 한도, 배점 기준 등)"
                value={noticeText}
                onChange={(e) => setNoticeText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/30 p-4 text-sm text-slate-800 placeholder-slate-400 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
              ></textarea>
            </div>

            <button
              onClick={handleAnalyzeNotice}
              disabled={actionLoading || !noticeText.trim()}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-md shadow-blue-500/10 hover:bg-blue-500 transition-all active:scale-98 disabled:opacity-50"
            >
              {actionLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  공고 분석서 생성 중...
                </>
              ) : (
                <>
                  공고 분석 시작하기
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        )}

        {/* STEP 1.5: Infographic Dashboard */}
        {activeStep === 1.5 && analysis && (() => {
          const overviewItems = isCardItems(analysis.overview) ? analysis.overview : [];
          const targetItems = isCardItems(analysis.target)
            ? analysis.target
            : toList(analysis.target as string | string[]).slice(0, 3).map((v, i) => ({ label: ['신청 대상','신청 제한','자부담 기준'][i] ?? '', value: v }));
          const budgetItems = isCardItems(analysis.budget)
            ? analysis.budget
            : toList(analysis.budget as string | string[]).slice(0, 3).map((v, i) => ({ label: ['지원 한도','자부담 비율','사용 원칙'][i] ?? '', value: v }));
          const evalItems: EvalItem[] = (isEvalItems(analysis.evaluationCriteria)
            ? analysis.evaluationCriteria
            : parseEvalCriteria(
                Array.isArray(analysis.evaluationCriteria)
                  ? (analysis.evaluationCriteria as string[]).join(' ')
                  : analysis.evaluationCriteria as string
              ).map(e => ({ ...e, desc: '' }))).slice(0, 6);
          const scheduleItems = analysis.schedule ?? [];
          const docItems = analysis.documents ?? [];
          const cautionItems = analysis.cautions ?? [];
          const contact = analysis.contact;

          const evalColors = [
            'bg-blue-100 text-blue-600', 'bg-teal-100 text-teal-600', 'bg-orange-100 text-orange-600',
            'bg-purple-100 text-purple-600', 'bg-cyan-100 text-cyan-600', 'bg-rose-100 text-rose-600',
          ];
          const cautionStyles = [
            { bg: 'bg-amber-50 border-amber-100', icon: <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" /> },
            { bg: 'bg-red-50 border-red-100', icon: <Ban className="h-4 w-4 text-red-500 mt-0.5 shrink-0" /> },
            { bg: 'bg-orange-50 border-orange-100', icon: <AlertCircle className="h-4 w-4 text-orange-500 mt-0.5 shrink-0" /> },
          ];

          return (
            <div className="mx-auto max-w-6xl space-y-3 text-slate-800">

              {/* ── Header ── */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start gap-5">
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-blue-500 mb-1">사업 개요</p>
                    <h2 className="text-lg font-extrabold text-slate-950 leading-tight">
                      {analysis.noticeTitle || project?.title}
                    </h2>
                    {analysis.subtitle && (
                      <p className="mt-0.5 text-sm text-slate-500">{analysis.subtitle}</p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {analysis.keywords.map((kw, i) => (
                        <span key={i} className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-600">#{kw}</span>
                      ))}
                    </div>
                  </div>
                  {[analysis.organizer, analysis.period, analysis.totalBudget, analysis.supportType].some(v => v?.trim()) && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {analysis.organizer?.trim() && (
                        <div className="flex min-w-[80px] flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-center">
                          <Building2 className="h-4 w-4 text-slate-400 mb-1" />
                          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">주관기관</p>
                          <p className="mt-0.5 text-[11px] font-bold text-slate-800 leading-tight">{analysis.organizer}</p>
                        </div>
                      )}
                      {analysis.period?.trim() && (
                        <div className="flex min-w-[80px] flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-center">
                          <Calendar className="h-4 w-4 text-slate-400 mb-1" />
                          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">사업기간</p>
                          <p className="mt-0.5 text-[11px] font-bold text-slate-800 leading-tight">{analysis.period}</p>
                        </div>
                      )}
                      {analysis.totalBudget?.trim() && (
                        <div className="flex min-w-[80px] flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-center">
                          <Wallet className="h-4 w-4 text-slate-400 mb-1" />
                          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">총 예산</p>
                          <p className="mt-0.5 text-[11px] font-bold text-slate-800 leading-tight">{analysis.totalBudget}</p>
                        </div>
                      )}
                      {analysis.supportType?.trim() && (
                        <div className="flex min-w-[80px] flex-col items-center justify-center rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-center">
                          <LayoutGrid className="h-4 w-4 text-slate-400 mb-1" />
                          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">지원 유형</p>
                          <p className="mt-0.5 text-[11px] font-bold text-slate-800 leading-tight">{analysis.supportType}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* ── Row 1: 사업개요 + 지원자격 ── */}
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 text-sm font-bold text-blue-600">1. 사업 개요</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {(overviewItems.length > 0 ? overviewItems : [
                      { label: '목적', value: analysis.summary.slice(0, 40) + (analysis.summary.length > 40 ? '…' : '') },
                    ]).map((item, i) => (
                      <div key={i} className="rounded-xl border border-blue-50 bg-blue-50/40 p-3">
                        <div className="mb-2 flex items-center gap-1.5">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-600">
                            {getItemIcon(item.label)}
                          </div>
                          <p className="text-[10px] font-bold text-slate-500 leading-tight">{item.label}</p>
                        </div>
                        {renderCardValue(item.value)}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 text-sm font-bold text-amber-600">2. 지원 자격</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {targetItems.map((item, i) => (
                      <div key={i} className="rounded-xl border border-amber-50 bg-amber-50/40 p-3">
                        <div className="mb-2 flex items-center gap-1.5">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-amber-100 text-amber-600">
                            {getItemIcon(item.label)}
                          </div>
                          <p className="text-[10px] font-bold text-slate-500 leading-tight">{item.label}</p>
                        </div>
                        {renderCardValue(item.value)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Row 2: 지원규모 + 평가기준 ── */}
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 text-sm font-bold text-indigo-600">3. 지원 규모</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {budgetItems.map((item, i) => (
                      <div key={i} className="rounded-xl border border-indigo-50 bg-indigo-50/40 p-3">
                        <div className="mb-2 flex items-center gap-1.5">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-indigo-600">
                            {getItemIcon(item.label)}
                          </div>
                          <p className="text-[10px] font-bold text-slate-500 leading-tight">{item.label}</p>
                        </div>
                        {renderCardValue(item.value, 'font-semibold')}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-3 text-sm font-bold text-emerald-600">4. 평가 기준</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {evalItems.map((item, i) => (
                      <div key={i} className="rounded-xl border border-emerald-50 bg-emerald-50/30 p-3">
                        <div className="mb-1.5 flex items-start justify-between">
                          <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${evalColors[i % evalColors.length]}`}>
                            <Award className="h-3.5 w-3.5" />
                          </div>
                          <span className="text-sm font-extrabold text-emerald-600">{item.score}<span className="text-[9px] font-bold">점</span></span>
                        </div>
                        <p className="text-xs font-bold text-slate-800">{item.label}</p>
                        {item.desc && <p className="mt-0.5 text-[10px] leading-snug text-slate-500">{item.desc}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Row 3: 추진일정 + 제출서류 ── */}
              {(scheduleItems.length > 0 || docItems.length > 0) && (
                <div className="grid gap-3 lg:grid-cols-2">
                  {scheduleItems.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <h3 className="mb-4 text-sm font-bold text-slate-700">5. 추진 일정</h3>
                      <div className="flex flex-wrap items-start gap-y-4">
                        {scheduleItems.map((step, i) => (
                          <div key={i} className="flex items-center gap-1">
                            <div className="flex flex-col items-center">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-600">
                                {i + 1}
                              </div>
                              <p className="mt-1.5 text-[10px] font-bold text-slate-700 text-center whitespace-nowrap">{step.label}</p>
                              <p className="text-[9px] text-slate-400 text-center whitespace-nowrap">{step.date}</p>
                            </div>
                            {i < scheduleItems.length - 1 && (
                              <ChevronRight className="h-4 w-4 text-slate-300 mb-5" />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {docItems.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <h3 className="mb-4 text-sm font-bold text-slate-700">6. 제출 서류</h3>
                      <div className="grid grid-cols-4 gap-2">
                        {docItems.map((doc, i) => (
                          <div key={i} className="flex flex-col items-center rounded-xl border border-slate-100 bg-slate-50 p-3 text-center">
                            <FileText className="h-5 w-5 text-slate-400 mb-1.5" />
                            <p className="text-[10px] font-semibold leading-tight text-slate-700">{doc}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Row 4: 유의사항 + 문의처 ── */}
              {(cautionItems.length > 0 || contact) && (
                <div className="grid gap-3 lg:grid-cols-3">
                  {cautionItems.length > 0 && (
                    <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <h3 className="mb-3 text-sm font-bold text-slate-700">7. 유의 사항</h3>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {cautionItems.map((caution, i) => {
                          const s = cautionStyles[i % cautionStyles.length];
                          return (
                            <div key={i} className={`flex items-start gap-2 rounded-xl border p-3 ${s.bg}`}>
                              {s.icon}
                              <p className="text-xs font-medium leading-snug text-slate-700">{caution}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {contact && (contact.org || contact.phone || contact.email) && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <h3 className="mb-3 text-sm font-bold text-slate-700">문의처</h3>
                      <div className="space-y-2.5">
                        {contact.org && (
                          <div className="flex items-start gap-2">
                            <User className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
                            <p className="text-xs text-slate-700">{contact.org}</p>
                          </div>
                        )}
                        {contact.phone && (
                          <div className="flex items-start gap-2">
                            <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
                            <p className="text-xs font-semibold text-slate-700">{contact.phone}</p>
                          </div>
                        )}
                        {contact.email && (
                          <div className="flex items-start gap-2">
                            <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
                            <p className="text-xs text-blue-600">{contact.email}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Evidence ── */}
              <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-slate-600 transition-colors">
                  <span>분석 근거 원문</span>
                  <ChevronDown className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <div className="border-t border-slate-100 px-5 pb-5 pt-4">
                  <p className="text-xs leading-relaxed text-slate-500 whitespace-pre-wrap">{analysis.evidence}</p>
                </div>
              </details>

              {/* ── Idea Input ── */}
              <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600">
                    <Sparkles className="h-4 w-4 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">아이디어 입력</p>
                    <p className="text-[11px] text-slate-400">분석 결과 기반 AI 코칭 시작</p>
                  </div>
                </div>
                <textarea
                  rows={3}
                  placeholder="핵심 아이디어를 한 문장으로 입력하세요."
                  value={ideaText}
                  onChange={(e) => setIdeaText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/30 p-4 text-sm text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                />
                <button
                  onClick={handleStartCoaching}
                  disabled={actionLoading || !ideaText.trim()}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 py-3 text-sm font-semibold text-white shadow-md hover:bg-blue-500 transition-all active:scale-98 disabled:opacity-50"
                >
                  {actionLoading ? (
                    <><Loader2 className="h-4 w-4 animate-spin" />AI 코칭 질문 생성 중...</>
                  ) : (
                    <>코칭 시작하기<ArrowRight className="h-4 w-4" /></>
                  )}
                </button>
              </div>

            </div>
          );
        })()}

        {/* STEP 2: AI Coaching Interactive Q&A */}
        {activeStep === 2 && project && project.coachingQuestions && (
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-2 text-blue-600">
                <Sparkles className="h-5 w-5" />
                <h3 className="font-bold text-slate-900">AI 맞춤형 진단 코칭</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                공고문 요구 조건에 대비하여 사용자의 초기 아이디어에서 다소 구체화가 더 필요한 부분을 질문으로 수집합니다.<br />
                제시된 질문에 답하시면 가장 완성도 높은 사업계획서 초안이 빌드됩니다.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-8 shadow-sm space-y-6">
              {project.coachingQuestions.map((question, index) => (
                <div key={index} className="space-y-2">
                  <label className="flex items-start gap-1.5 text-sm font-bold text-slate-800">
                    <HelpCircle className="h-4 w-4 shrink-0 text-blue-500 mt-0.5" />
                    <span>{question}</span>
                  </label>
                  <textarea
                    rows={3}
                    placeholder="질문에 응답하여 내용을 구체화하십시오."
                    value={answers[index] || ""}
                    onChange={(e) => {
                      const next = [...answers];
                      next[index] = e.target.value;
                      setAnswers(next);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/30 p-3.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                  ></textarea>
                </div>
              ))}

              <button
                onClick={handleGeneratePlan}
                disabled={actionLoading}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-md hover:bg-blue-500 transition-all active:scale-98"
              >
                {actionLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    사업계획서 작성 및 조율 중...
                  </>
                ) : (
                  <>
                    사업계획서 초안 완성하기
                    <Send className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Plan Editor */}
        {activeStep === 3 && plan && (
          <div className="mx-auto max-w-4xl space-y-6">
            {/* Top Bar Actions */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle className="h-3 w-3" />
                  초안 생성 완료
                </span>
                <h2 className="text-2xl font-bold text-slate-900 mt-2">완성된 사업계획서 초안</h2>
              </div>
              <button
                onClick={copyToClipboard}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-5 font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition-all active:scale-98"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-500" />
                    <span className="text-emerald-600">복사 완료</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-slate-400" />
                    계획서 텍스트 복사
                  </>
                )}
              </button>
            </div>

            {/* Plan Display Card */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-8 shadow-md space-y-8">
              {/* Business Name */}
              <div className="border-b border-slate-100 pb-6">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">최종 사업명</span>
                <h3 className="text-xl font-bold text-slate-900">{plan.businessName}</h3>
              </div>

              {/* Detail Items */}
              <div className="grid gap-6 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50/50 p-5 border border-slate-100">
                  <h4 className="text-sm font-bold text-slate-800 mb-2">1. 사업의 필요성</h4>
                  <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">{plan.necessity}</p>
                </div>
                <div className="rounded-xl bg-slate-50/50 p-5 border border-slate-100">
                  <h4 className="text-sm font-bold text-slate-800 mb-2">2. 사업의 목적</h4>
                  <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">{plan.purpose}</p>
                </div>
                <div className="rounded-xl bg-slate-50/50 p-5 border border-slate-100">
                  <h4 className="text-sm font-bold text-slate-800 mb-2">3. 추진 계획 및 일정</h4>
                  <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">{plan.schedule}</p>
                </div>
                <div className="rounded-xl bg-slate-50/50 p-5 border border-slate-100">
                  <h4 className="text-sm font-bold text-slate-800 mb-2">4. 핵심 성과 지표</h4>
                  <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">{plan.indicator}</p>
                </div>
              </div>

              <div className="rounded-xl bg-blue-50/30 p-6 border border-blue-100/50">
                <h4 className="text-sm font-bold text-blue-900 mb-2">5. 기대 효과</h4>
                <p className="text-xs leading-relaxed text-blue-950 whitespace-pre-wrap">{plan.benefit}</p>
              </div>

              {/* 웹 리서치 출처 */}
              {plan.sources && plan.sources.length > 0 && (
                <div className="rounded-xl bg-slate-50/50 p-5 border border-slate-100">
                  <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-800 mb-3">
                    <Globe className="h-4 w-4 text-slate-400" />
                    최신 웹 리서치 근거 자료
                  </h4>
                  <ul className="space-y-1.5">
                    {plan.sources.map((src, idx) => (
                      <li key={idx}>
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="line-clamp-1">{src.title}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
