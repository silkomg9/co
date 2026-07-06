"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Mail, Lock, KeyRound, ArrowRight, Eye, EyeOff } from "lucide-react";
import { auth } from "@/lib/firebase";
import {
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
} from "firebase/auth";

export default function RegisterPage() {
  const router = useRouter();

  // Step 1: invite code
  const [inviteCode, setInviteCode] = useState("");
  const [step, setStep] = useState<1 | 2>(1);

  // Step 2: account creation
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const goToStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setError("");
    setStep(2);
  };

  const approveCurrentUser = async (): Promise<boolean> => {
    const token = await auth.currentUser!.getIdToken();
    const res = await fetch("/api/auth/approve", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ inviteCode }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error ?? "승인 실패");
    }
    // 커스텀 클레임 반영을 위해 토큰 강제 갱신
    await auth.currentUser!.getIdToken(true);
    return true;
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      await approveCurrentUser();
      router.push("/dashboard");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "회원가입에 실패했습니다.";
      if (msg.includes("email-already-in-use")) {
        setError("이미 가입된 이메일입니다. 로그인 페이지를 이용해주세요.");
      } else if (msg.includes("weak-password")) {
        setError("비밀번호는 6자 이상이어야 합니다.");
      } else {
        setError(msg);
      }
      setLoading(false);
    }
  };

  const handleGoogleRegister = async () => {
    setLoading(true);
    setError("");
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      await approveCurrentUser();
      router.push("/dashboard");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "구글 가입에 실패했습니다.";
      setError(msg);
      // 승인 실패 시 생성된 계정 로그아웃
      if (auth.currentUser) await auth.signOut();
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50/60 px-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 shadow-xl shadow-slate-100/50">

        {/* 헤더 */}
        <div className="mb-8 text-center">
          <Link href="/" className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm mb-4">
            <Sparkles className="h-5 w-5" />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">회원가입</h1>
          <p className="mt-2 text-sm text-slate-500">초대 코드가 있어야 이용할 수 있습니다.</p>
        </div>

        {/* 스텝 인디케이터 */}
        <div className="mb-8 flex items-center gap-2">
          <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${step === 1 ? "bg-blue-600 text-white" : "bg-blue-100 text-blue-600"}`}>1</div>
          <div className="h-px flex-1 bg-slate-200" />
          <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${step === 2 ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-400"}`}>2</div>
        </div>

        {error && (
          <div className="mb-6 rounded-lg bg-red-50 p-3.5 text-xs font-medium text-red-600">
            {error}
          </div>
        )}

        {/* Step 1: 초대 코드 */}
        {step === 1 && (
          <form onSubmit={goToStep2} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">초대 코드</label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="초대 코드를 입력하세요"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/30 py-3 pl-11 pr-4 text-sm font-mono tracking-widest text-slate-800 placeholder-slate-400 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                />
                <KeyRound className="absolute left-4 top-3.5 h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-xs text-slate-400">초대 코드가 없으면 가입할 수 없습니다.</p>
            </div>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 py-3 text-sm font-semibold text-white shadow-md shadow-blue-500/10 hover:bg-blue-500 transition-all active:scale-98"
            >
              다음
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {/* Step 2: 계정 생성 */}
        {step === 2 && (
          <>
            <form onSubmit={handleEmailRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">이메일 주소</label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    autoFocus
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/30 py-3 pl-11 pr-4 text-sm text-slate-800 placeholder-slate-400 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                  />
                  <Mail className="absolute left-4 top-3.5 h-4 w-4 text-slate-400" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">비밀번호 (6자 이상)</label>
                <div className="relative">
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/30 py-3 pl-11 pr-11 text-sm text-slate-800 placeholder-slate-400 outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                  />
                  <Lock className="absolute left-4 top-3.5 h-4 w-4 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 top-3 p-0.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 py-3 text-sm font-semibold text-white shadow-md shadow-blue-500/10 hover:bg-blue-500 transition-all active:scale-98 disabled:opacity-50"
              >
                {loading ? "가입 중..." : "이메일로 가입하기"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200/80" />
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">또는</span>
              <div className="h-px flex-1 bg-slate-200/80" />
            </div>

            <button
              onClick={handleGoogleRegister}
              disabled={loading}
              type="button"
              className="flex w-full items-center justify-center gap-2.5 rounded-full border border-slate-200/80 bg-white py-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition-all active:scale-98 disabled:opacity-50"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path fill="#EA4335" d="M12 5.04c1.62 0 3.06.56 4.21 1.66l3.15-3.15C17.45 1.84 14.94 1 12 1 7.35 1 3.39 3.67 1.41 7.56l3.7 2.87C6.01 7.21 8.76 5.04 12 5.04z" />
                <path fill="#4285F4" d="M23.49 12.27c0-.81-.07-1.59-.2-2.34H12v4.44h6.44c-.28 1.48-1.12 2.73-2.38 3.58l3.7 2.87c2.16-2 3.73-4.94 3.73-8.55z" />
                <path fill="#FBBC05" d="M5.11 14.78a7.12 7.12 0 0 1 0-4.56l-3.7-2.87A11.96 11.96 0 0 0 0 12c0 1.77.39 3.44 1.41 4.97l3.7-2.87z" />
                <path fill="#34A853" d="M12 23c3.24 0 5.97-1.07 7.96-2.91l-3.7-2.87c-1.1.74-2.5 1.18-4.26 1.18-3.24 0-5.99-2.17-6.97-5.11l-3.7 2.87C3.39 20.33 7.35 23 12 23z" />
              </svg>
              Google 계정으로 가입하기
            </button>

            <button
              onClick={() => { setStep(1); setError(""); }}
              className="mt-4 w-full text-center text-xs text-slate-400 hover:text-slate-600"
            >
              ← 초대 코드 다시 입력
            </button>
          </>
        )}

        <p className="mt-8 text-center text-xs text-slate-500">
          이미 계정이 있으신가요?{" "}
          <Link href="/login" className="font-semibold text-blue-600 hover:underline">
            로그인
          </Link>
        </p>
      </div>
    </div>
  );
}
