import React, { useEffect, useRef, useState } from 'react';
import { Bot, Heart, Send, Sparkles, ShieldCheck, Loader2, RefreshCw } from 'lucide-react';
import { getSavedSession } from '../lib/supabaseAuth';

type ChatType = 'robot' | 'talking_stage';
type Message = { id: string; role: 'user' | 'assistant'; content: string; created_at?: string };

const personalities = [
  { id: 'sweet', label: 'Sweet & caring', prompt: 'Be warm, thoughtful, gentle and caring.' },
  { id: 'playful', label: 'Playful & funny', prompt: 'Be playful, witty, light-hearted and affectionate without being pushy.' },
  { id: 'romantic', label: 'Romantic & affectionate', prompt: 'Be affectionate, romantic, attentive and emotionally considerate.' },
  { id: 'calm', label: 'Calm & understanding', prompt: 'Be calm, patient, empathetic and a good listener.' },
];

export const AiCompanionChat: React.FC<{ chatType: ChatType }> = ({ chatType }) => {
  const isTalking = chatType === 'talking_stage';
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState('');
  const [personality, setPersonality] = useState('sweet');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [todayEarned, setTodayEarned] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const session = getSavedSession();

  const callApi = async (body: Record<string, unknown>) => {
    if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.');
    const response = await fetch('/api/mova-ai-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'MOVA AI is temporarily unavailable.');
    return data;
  };

  const loadHistory = async (selectedPersonality = personality) => {
    try {
      const data = await callApi({ action: 'history', chatType, personality: selectedPersonality });
      setConversationId(data.conversationId);
      setMessages(data.messages || []);
      setRemaining(data.remaining ?? 0);
      setTodayEarned(data.todayEarned ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your private chat.');
    }
  };

  useEffect(() => { void loadHistory(); /* load once per chat type */ }, [chatType]);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, loading]);

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    const content = input.trim();
    if (!content || loading) return;
    setLoading(true); setError(''); setInput('');
    const optimistic: Message = { id: `pending-${Date.now()}`, role: 'user', content };
    setMessages((current) => [...current, optimistic]);
    try {
      const data = await callApi({ action: 'chat', chatType, conversationId, personality, message: content });
      setConversationId(data.conversationId);
      setMessages((current) => [...current.filter((m) => m.id !== optimistic.id), data.userMessage, data.assistantMessage]);
      setRemaining(data.remaining);
      setTodayEarned(data.todayEarned);
    } catch (err) {
      setMessages((current) => current.filter((m) => m.id !== optimistic.id));
      setInput(content);
      setError(err instanceof Error ? err.message : 'Please try again.');
    } finally { setLoading(false); }
  };

  const title = isTalking ? 'Talking Stage' : 'Chat with Robot';
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-24 space-y-4">
      <section className={`rounded-3xl p-5 sm:p-7 text-white shadow-lg ${isTalking ? 'bg-[#30152D]' : 'bg-[#0B192C]'}`}>
        <div className="flex items-center gap-3">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${isTalking ? 'bg-rose-400/15 text-rose-200' : 'bg-blue-500/20 text-blue-300'}`}>
            {isTalking ? <Heart className="w-6 h-6"/> : <Bot className="w-6 h-6"/>}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap"><h1 className="text-xl sm:text-2xl font-black">{title}</h1><span className="text-[10px] rounded-full bg-white/10 px-2 py-1 font-bold">AI COMPANION</span></div>
            <p className="text-xs text-white/70 mt-1">{isTalking ? 'A warm, romantic AI companion for thoughtful conversations.' : 'Open conversations, ideas, questions and everyday talk.'}</p>
          </div>
        </div>
        {isTalking && <div className="mt-5 flex flex-wrap gap-2">{personalities.map((p) => <button key={p.id} onClick={() => { setPersonality(p.id); void loadHistory(p.id); }} className={`rounded-full px-3 py-2 text-xs font-semibold border ${personality === p.id ? 'bg-white text-[#30152D] border-white' : 'border-white/20 text-white/80 hover:bg-white/10'}`}>{p.label}</button>)}</div>}
        <div className="mt-4 flex items-start gap-2 text-[11px] leading-5 text-white/70"><ShieldCheck className="w-4 h-4 shrink-0 mt-0.5"/>You are chatting with AI, not a human. Your conversations are private to your account. Do not share passwords, PINs or OTPs.</div>
      </section>

      <section className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-slate-100">
          <div><p className="text-sm font-bold text-slate-800">Your conversation</p><p className="text-[11px] text-slate-400">₦100 per qualifying message · shared daily limit across both chats</p></div>
          <div className="text-right shrink-0"><p className="text-xs font-bold text-emerald-600">₦{todayEarned.toLocaleString()} earned today</p><p className="text-[10px] text-slate-400">{remaining ?? '…'} rewards left today</p></div>
        </div>
        <div ref={scrollRef} className="h-[min(58vh,560px)] min-h-[360px] overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.length === 0 && <div className="h-full min-h-[250px] grid place-items-center text-center px-6"><div><Sparkles className={`w-8 h-8 mx-auto mb-3 ${isTalking ? 'text-rose-400' : 'text-blue-500'}`}/><p className="font-bold text-slate-700">{isTalking ? 'Start your conversation ❤️' : 'What would you like to talk about?'}</p><p className="text-xs text-slate-400 mt-1">Your messages and replies will appear here.</p></div></div>}
          {messages.map((message) => <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 whitespace-pre-wrap ${message.role === 'user' ? 'bg-[#2457F5] text-white rounded-br-md' : isTalking ? 'bg-rose-50 text-slate-800 rounded-bl-md' : 'bg-slate-100 text-slate-800 rounded-bl-md'}`}>{message.role === 'assistant' && <div className={`text-[10px] font-extrabold mb-1 flex items-center gap-1 ${isTalking ? 'text-rose-600' : 'text-blue-600'}`}><Sparkles className="w-3 h-3"/>{isTalking ? 'AI Companion' : 'MOVA Robot'}</div>}{message.content}</div></div>)}
          {loading && <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin"/>Thinking and replying to your message…</div>}
          {error && <div className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
        </div>
        <form onSubmit={sendMessage} className="border-t border-slate-100 p-3 sm:p-4 flex gap-2"><input value={input} onChange={(e) => setInput(e.target.value)} maxLength={1200} placeholder={isTalking ? 'Write something sweet…' : 'Write your message…'} className="min-w-0 flex-1 rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"/><button type="submit" disabled={!input.trim() || loading || remaining === 0} className={`rounded-2xl text-white px-4 py-3 font-bold text-sm flex items-center gap-2 disabled:opacity-40 ${isTalking ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#2457F5] hover:bg-blue-700'}`}><Send className="w-4 h-4"/><span className="hidden sm:inline">Send</span></button><button type="button" title="Refresh history" onClick={() => void loadHistory()} className="rounded-2xl border border-slate-200 text-slate-500 px-3"><RefreshCw className="w-4 h-4"/></button></form>
      </section>
      <p className="text-center text-[10px] text-slate-400">Rewards are subject to message quality checks and a maximum of 100 qualifying messages per member each day across both chats.</p>
    </div>
  );
};
