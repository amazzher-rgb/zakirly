import React, { useState } from 'react';
import { Lock, RefreshCw, LogOut, ShieldAlert, KeyRound } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const SessionSleepGuardModal: React.FC = () => {
  const { isSessionLocked, sessionLockReason, currentUser, unlockSession, logout } = useApp();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isSessionLocked) return null;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await unlockSession(password);
      if (res.success) {
        setPassword('');
      } else {
        setError(res.error || 'كلمة المرور غير صحيحة. يرجى التأكد والمحاولة مرة أخرى.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl shadow-2xl border-2 border-amber-300 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="bg-gradient-to-l from-amber-600 via-orange-600 to-rose-600 p-5 text-white">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-base font-black leading-tight">
                تم قفل الجلسة لحماية بياناتك
              </h2>
              <p className="text-[11px] text-amber-100 font-semibold mt-0.5">
                حماية ضد وضع السكون وفقدان الحفظ
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="p-5 space-y-4">
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 leading-relaxed font-semibold">
            {sessionLockReason ||
              'توقف النشاط لفترة طويلة أو دخل الجهاز في وضع السكون. منعاً لعدم حفظ التعديلات، تم إيقاف التسجيل مؤقتاً حتى تقوم بتأكيد الدخول وتحديث البيانات من السحابة.'}
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
            <span className="text-slate-500 font-bold">الحساب النشط:</span>
            <span className="font-black text-slate-800">
              {currentUser?.nameAr || currentUser?.name || currentUser?.email}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-600" />
              أدخل كلمة المرور لإعادة التنشيط والتحديث السحابي
            </label>
            <input
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="كلمة المرور..."
              className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 px-4 bg-gradient-to-l from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 disabled:opacity-60 text-white rounded-xl text-xs font-black shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {loading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>{loading ? 'جاري التحديث والتحقق...' : 'تأكيد الدخول وتحديث البيانات'}</span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="py-3 px-4 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج كامل</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
