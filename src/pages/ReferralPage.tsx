import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Users, Copy, Check, TrendingUp, Award } from 'lucide-react';
import { getSavedSession } from '../lib/supabaseAuth';

type ReferralMember = { id: string; full_name: string; username: string; membership_status: string; created_at: string };
type ReferralCommission = { id: string; referred_user_id: string; tier: number; amount_kobo: number; status: string; created_at: string };

export const ReferralPage: React.FC = () => {
  const { user, wallet, settings, addToast } = useApp();
  const [copied, setCopied] = useState(false);
  const [members, setMembers] = useState<ReferralMember[]>([]);
  const [commissions, setCommissions] = useState<ReferralCommission[]>([]);
  const [loading, setLoading] = useState(true);

  const username = user?.username || '';
  const referralCode = username || user?.referralCode || '';
  const referralLink = `${window.location.origin}/create?ref=${encodeURIComponent(referralCode)}`;

  useEffect(() => {
    let active = true;
    (async () => {
      const session = getSavedSession();
      if (!session?.access_token) { setLoading(false); return; }
      try {
        const response = await fetch('/api/mova-operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ action: 'member-referrals' }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load Sales Commission activity.');
        if (active) { setMembers(result.members || []); setCommissions(result.commissions || []); }
      } catch (error) {
        if (active) addToast({ type: 'error', title: 'Sales Commission data unavailable', message: error instanceof Error ? error.message : 'Please refresh and try again.' });
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [addToast]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      addToast({ type: 'success', title: 'Invitation link copied', message: 'Share your MOVA invitation link.' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      addToast({ type: 'error', title: 'Could not copy link', message: 'Please copy the link manually.' });
    }
  };

  return (
    <div className="pb-24 pt-4 px-4 sm:px-6 max-w-4xl mx-auto space-y-5">
      <div className="bg-[#0B192C] text-white rounded-3xl p-6 sm:p-7 shadow-xl border border-slate-800">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full">MOVA Member Invitations</span>
          <span className="text-[10px] bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded-full font-semibold">₦{settings.directReferralCommission.toLocaleString()} Direct Commission</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">MOVA Sales Commission</h1>
        <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl leading-relaxed">Invite people with your personal username link. You earn commission only when a referred member's Premium payment is confirmed. Registration alone does not pay commission.</p>
      </div>

      <section className="bg-white rounded-3xl p-6 border border-slate-100 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold text-sm text-slate-900">Your invitation username</h3>
          <span className="text-xs font-mono font-bold text-[#0056FD] bg-blue-50 px-2.5 py-1 rounded-full">@{referralCode || 'username unavailable'}</span>
        </div>
        <p className="text-xs text-slate-500">Your invitation username is the username you selected when creating your MOVA account.</p>
        <div className="flex items-center gap-2">
          <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs text-slate-700 truncate font-mono">{referralLink}</div>
          <button onClick={copyLink} className="shrink-0 bg-[#0056FD] hover:bg-[#0047D4] text-white px-5 py-3 rounded-2xl text-xs font-bold flex items-center gap-1.5">
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}<span>{copied ? 'Copied!' : 'Copy Link'}</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-3xl border border-slate-100"><span className="text-[10px] uppercase font-bold text-slate-400">Members invited</span><p className="text-2xl font-black text-slate-900 mt-1">{members.length}</p><p className="text-[10px] text-slate-400">registered with your username</p></div>
        <div className="bg-white p-4 rounded-3xl border border-slate-100"><span className="text-[10px] uppercase font-bold text-slate-400">Awaiting upgrade</span><p className="text-2xl font-black text-amber-600 mt-1">{members.filter((m) => m.membership_status !== 'premium').length}</p><p className="text-[10px] text-slate-400">no commission until Premium</p></div>
        <div className="bg-white p-4 rounded-3xl border border-slate-100"><span className="text-[10px] uppercase font-bold text-slate-400">Premium activations</span><p className="text-2xl font-black text-emerald-600 mt-1">{members.filter((m) => m.membership_status === 'premium').length}</p><p className="text-[10px] text-slate-400">currently Premium</p></div>
        <div className="bg-white p-4 rounded-3xl border border-slate-100 col-span-2 sm:col-span-2 lg:col-span-1"><span className="text-[10px] uppercase font-bold text-slate-400">Approved sales earnings</span><p className="text-2xl font-black text-[#FF6B00] mt-1">₦{wallet.referralBalance.toLocaleString()}</p><p className="text-[10px] text-slate-400">current referral wallet balance</p></div>
      </div>

      <section className="bg-white rounded-3xl p-6 border border-slate-100 shadow-xs">
        <div className="flex items-center gap-2 mb-3"><Users className="w-4 h-4 text-blue-600"/><h3 className="font-bold text-slate-900 text-sm">People who joined through you</h3></div>
        {loading ? <p className="text-xs text-slate-400 py-5 text-center">Loading invited-member records...</p> : members.length === 0 ? <p className="text-xs text-slate-400 py-5 text-center">No members have joined through your invitation username yet.</p> : <div className="divide-y divide-slate-100">{members.map((member) => <div key={member.id} className="py-3 flex items-center justify-between gap-3 text-xs"><div><p className="font-bold text-slate-800">{member.full_name}</p><p className="text-[10px] text-slate-400">@{member.username} · {new Date(member.created_at).toLocaleDateString()}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${member.membership_status === 'premium' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{member.membership_status}</span></div>)}</div>}
      </section>

      <section className="bg-white rounded-3xl p-6 border border-slate-100 shadow-xs">
        <div className="flex items-center gap-2 mb-3"><TrendingUp className="w-4 h-4 text-emerald-600"/><h3 className="font-bold text-slate-900 text-sm">Commission history</h3></div>
        {commissions.length === 0 ? <p className="text-xs text-slate-400 py-5 text-center">No Sales Commission has been recorded yet. Commissions are created after qualifying Premium payments are confirmed.</p> : <div className="divide-y divide-slate-100">{commissions.map((item) => { const member = members.find((m) => m.id === item.referred_user_id); return <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-xs"><div><p className="font-bold text-slate-800">{member?.full_name || 'Referred member'}</p><p className="text-[10px] text-slate-400">Tier {item.tier} · {new Date(item.created_at).toLocaleDateString()}</p></div><div className="text-right"><p className="font-black text-emerald-600">₦{(Number(item.amount_kobo || 0) / 100).toLocaleString()}</p><p className="text-[10px] uppercase text-slate-400">{item.status}</p></div></div>; })}</div>}
      </section>
      <div className="rounded-2xl bg-blue-50 border border-blue-100 p-4 text-xs text-blue-900 flex items-start gap-3"><Award className="w-5 h-5 shrink-0"/><p>Registration only records the invitation and increases your invited-member count. No Sales Commission is paid at signup. Commission is credited only after the referred member's Premium payment is confirmed by MOVA admin.</p></div>
    </div>
  );
};
