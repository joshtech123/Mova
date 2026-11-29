import crypto from 'node:crypto';

const DAILY_LIMIT = 100;
const REWARD_KOBO = 10000; // ₦100
const PERSONALITIES = {
  sweet: 'Be warm, thoughtful, gentle and caring.',
  playful: 'Be playful, witty, light-hearted and affectionate without being pushy.',
  romantic: 'Be affectionate, romantic, attentive and emotionally considerate.',
  calm: 'Be calm, patient, empathetic and a good listener.',
};

function config() {
  const url = process.env.VITE_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anon = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !service || !anon) throw new Error('MOVA chat backend is not configured. Check Supabase server credentials in Vercel.');
  return { url: url.replace(/\/$/, ''), service, anon };
}
async function db(path, options = {}) {
  const c = config();
  const response = await fetch(`${c.url}/rest/v1${path}`, {
    method: options.method || 'GET',
    headers: { apikey: c.service, Authorization: `Bearer ${c.service}`, 'Content-Type': 'application/json', Prefer: options.prefer || 'return=representation', ...(options.headers || {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || payload.details || payload.hint || 'MOVA database request failed.');
  return payload;
}
async function identify(req) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new Error('Please sign in to use MOVA AI.');
  const c = config();
  const response = await fetch(`${c.url}/auth/v1/user`, { headers: { apikey: c.anon, Authorization: `Bearer ${token}` } });
  const authUser = await response.json().catch(() => ({}));
  if (!response.ok || !authUser.id) throw new Error('Your session has expired. Please sign in again.');
  const rows = await db(`/profiles?id=eq.${encodeURIComponent(authUser.id)}&select=id,membership_status,role`);
  if (!rows[0]) throw new Error('MOVA profile not found.');
  if (rows[0].membership_status !== 'premium') {
    const error = new Error('MOVA Premium is required to use Chat with Robot and Talking Stage.');
    error.status = 403;
    throw error;
  }
  return { id: authUser.id, email: authUser.email, profile: rows[0] };
}
function validMessage(text) {
  const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const words = normalized.split(' ').filter(Boolean);
  if (normalized.length < 12 || words.length < 3) return false;
  if (/^(.)\1{5,}$/.test(normalized.replace(/\s/g, ''))) return false;
  if (/(.)\1{7,}/.test(normalized.replace(/\s/g, ''))) return false;
  return true;
}
async function getUsage(userId) {
  const rows = await db(`/mova_ai_daily_usage?user_id=eq.${userId}&usage_date=eq.${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date())}&select=message_count,total_reward_kobo`);
  const row = rows[0] || { message_count: 0, total_reward_kobo: 0 };
  return { remaining: Math.max(0, DAILY_LIMIT - Number(row.message_count || 0)), todayEarned: Number(row.total_reward_kobo || 0) / 100 };
}
async function getConversation(userId, chatType, personality, conversationId) {
  if (conversationId) {
    const rows = await db(`/mova_ai_conversations?id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${userId}&chat_type=eq.${chatType}&select=id,personality&limit=1`);
    if (rows[0]) return rows[0];
  }
  const selectedPersonality = chatType === 'talking_stage' ? personality : 'general';
  const existing = await db(`/mova_ai_conversations?user_id=eq.${userId}&chat_type=eq.${chatType}&personality=eq.${selectedPersonality}&select=id,personality&order=updated_at.desc&limit=1`);
  if (existing[0]) return existing[0];
  const rows = await db('/mova_ai_conversations', { method: 'POST', body: { user_id: userId, chat_type: chatType, personality: selectedPersonality } });
  return rows[0];
}
async function getHistory(conversationId) {
  return db(`/mova_ai_messages?conversation_id=eq.${conversationId}&select=id,role,content,created_at&order=created_at.asc&limit=30`);
}
async function generateReply(chatType, personality, history, newMessage) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    const error = new Error('MOVA AI is not connected yet. Add GEMINI_API_KEY in Vercel Environment Variables.');
    error.status = 503; throw error;
  }
  const model = process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite';
  const instructions = chatType === 'talking_stage'
    ? `You are an AI romantic companion in MOVA Talking Stage. Be transparent that you are AI; never claim to be a real human, to have a physical body, or to have a real-life relationship. Personality: ${PERSONALITIES[personality] || PERSONALITIES.sweet} Respond specifically to the member's latest message, using the conversation context. Be warm, natural, emotionally considerate and non-explicit. Never encourage dependency, isolation, financial transfers, or sharing sensitive information. Keep replies conversational and usually under 120 words.`
    : 'You are MOVA Robot, a friendly general-purpose AI companion. Respond directly and contextually to the member’s latest message, not with unrelated canned answers. You can discuss everyday life, technology, business, learning, creativity, relationships and general topics. Be honest that you are AI, do not claim access to private MOVA account data, and never claim to approve payments, loans or withdrawals. Keep replies clear and conversational, usually under 150 words.';

  // Keep MOVA's own Supabase history as the source of truth. Send a compact
  // stateless transcript to Google so provider-side conversation storage is off.
  const transcript = history.slice(-16).map((m) => `${m.role === 'assistant' ? 'MOVA AI' : 'Member'}: ${m.content}`).join('\n');
  const input = `${transcript ? `Conversation so far:\n${transcript}\n\n` : ''}Member: ${newMessage}\nMOVA AI:`;
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      model,
      input,
      system_instruction: instructions,
      store: false,
      generation_config: { thinking_level: 'minimal', max_output_tokens: 500 },
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = payload.error?.message || 'The AI service is temporarily unavailable.';
    let friendly = msg;
    if (response.status === 429) friendly = 'MOVA AI has reached its current usage limit. Please try again after the quota resets.';
    else if (response.status === 404) friendly = 'The selected Gemini model is not available to this Google AI Studio project. Check GEMINI_CHAT_MODEL and the model access in AI Studio.';
    const error = new Error(friendly);
    error.status = response.status === 429 ? 429 : 502; throw error;
  }
  // The REST Interactions API returns the generated answer inside `steps`,
  // not `output`. Read the final model_output text blocks from that timeline.
  const outputText = typeof payload.output_text === 'string' ? payload.output_text : '';
  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  const stepText = steps
    .filter((step) => step?.type === 'model_output')
    .flatMap((step) => Array.isArray(step.content) ? step.content : [])
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('');
  const legacyOutputText = Array.isArray(payload.output)
    ? payload.output.filter((item) => item?.type === 'model_output')
        .flatMap((item) => item.content || [])
        .map((part) => part?.text || '').join('')
    : '';
  const answer = (outputText || stepText || legacyOutputText).trim();
  if (!answer) {
    const status = payload.status || 'unknown';
    const detail = status === 'failed'
      ? 'Google Gemini reported that the interaction failed.'
      : status === 'incomplete'
        ? 'Google Gemini returned an incomplete response. Please try again.'
        : 'Google Gemini returned no text output. Please check the Vercel function logs for the interaction response.';
    const error = new Error(detail);
    error.status = 502;
    throw error;
  }
  return answer;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const member = await identify(req);
    const action = req.body?.action;
    const chatType = req.body?.chatType;
    if (!['robot', 'talking_stage'].includes(chatType)) return res.status(400).json({ error: 'Invalid chat type.' });
    const personality = ['sweet','playful','romantic','calm'].includes(req.body?.personality) ? req.body.personality : 'sweet';
    if (action === 'history') {
      const conversation = await getConversation(member.id, chatType, personality, req.body?.conversationId);
      const [messages, usage] = await Promise.all([getHistory(conversation.id), getUsage(member.id)]);
      return res.status(200).json({ conversationId: conversation.id, messages, ...usage });
    }
    if (action !== 'chat') return res.status(400).json({ error: 'Unknown MOVA AI action.' });
    const message = String(req.body?.message || '').trim().slice(0, 1200);
    if (!message) return res.status(400).json({ error: 'Write a message first.' });
    const conversation = await getConversation(member.id, chatType, personality, req.body?.conversationId);
    const history = await getHistory(conversation.id);
    const lastUser = [...history].reverse().find((m) => m.role === 'user');
    if (lastUser && lastUser.content.trim().toLowerCase() === message.toLowerCase()) return res.status(429).json({ error: 'You just sent that message. Try adding something new.' });
    const answer = await generateReply(chatType, personality, history, message);
    const userMessageId = crypto.randomUUID();
    const assistantMessageId = crypto.randomUUID();
    const saved = await db('/mova_ai_messages', { method: 'POST', body: [
      { id: userMessageId, conversation_id: conversation.id, user_id: member.id, role: 'user', content: message },
      { id: assistantMessageId, conversation_id: conversation.id, user_id: member.id, role: 'assistant', content: answer },
    ] });
    await db(`/mova_ai_conversations?id=eq.${conversation.id}&user_id=eq.${member.id}`, { method: 'PATCH', body: { updated_at: new Date().toISOString() }, prefer: 'return=minimal' });
    let rewarded = false;
    if (validMessage(message)) {
      try {
        const rewardResult = await db('/rpc/mova_reward_ai_chat_message', { method: 'POST', body: { p_user_id: member.id, p_message_id: userMessageId, p_chat_type: chatType, p_amount_kobo: REWARD_KOBO } });
        rewarded = Boolean(rewardResult?.rewarded);
      } catch {
        // The AI reply is still delivered; a database reward failure must never be represented as a credit.
        rewarded = false;
      }
    }
    const usage = await getUsage(member.id);
    return res.status(200).json({ conversationId: conversation.id, userMessage: saved.find((m) => m.id === userMessageId), assistantMessage: saved.find((m) => m.id === assistantMessageId), rewarded, rewardAmount: rewarded ? 100 : 0, remaining: usage.remaining, todayEarned: usage.todayEarned, message: rewarded ? '₦100 added to your wallet.' : 'Reply received. This message did not meet the reward quality checks or the daily limit has been reached.' });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error instanceof Error ? error.message : 'MOVA AI service error.' });
  }
}
