import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  User,
  Sparkles,
  HelpCircle,
  Lightbulb,
  ShieldCheck,
  Milestone,
  RefreshCw
} from 'lucide-react';
import {
  INITIAL_ASSISTANT_MESSAGES,
  PREDEFINED_ASSISTANT_REPLIES
} from '../data/mockData';
import { ChatMessage, CareerAnalysisResult } from '../types';
import { sendChatMessage, ChatTurn } from '../services/api';

interface CareerAssistantProps {
  analysis: CareerAnalysisResult;
  targetRole: string;
  currentSkills: string[];
}

export const CareerAssistant: React.FC<CareerAssistantProps> = ({ analysis, targetRole, currentSkills }) => {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_ASSISTANT_MESSAGES);
  const [inputVal, setInputVal] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  const generateAssistantResponse = (promptText: string): string => {
    const lower = promptText.toLowerCase();

    if (lower.includes('resilience') || lower.includes('score') || lower.includes('calculate')) {
      return PREDEFINED_ASSISTANT_REPLIES.resilience_score;
    }
    if (lower.includes('sql') || lower.includes('scripting') || lower.includes('automation')) {
      return PREDEFINED_ASSISTANT_REPLIES.sql_vs_scripting;
    }
    if (lower.includes('missing') || lower.includes('first') || lower.includes('learn')) {
      return PREDEFINED_ASSISTANT_REPLIES.missing_skill_priority;
    }
    if (lower.includes('augmented') || lower.includes('substitutable') || lower.includes('complementary') || lower.includes('exposure')) {
      return PREDEFINED_ASSISTANT_REPLIES.ai_exposure_difference;
    }
    if (lower.includes('how') || lower.includes('methodology') || lower.includes('work') || lower.includes('core')) {
      return PREDEFINED_ASSISTANT_REPLIES.methodology;
    }

    // Default intelligent answer
    return `Based on your target role **${analysis.target_role}** and your current match ratio of **${analysis.match_percentage}%**:

1. **Strategic Priority**: You have a strong foundational background with Python and SQL. To advance toward Data Architect, focus immediately on **ETL pipelines** and **Cloud Data Warehouses (Snowflake / BigQuery)**.
2. **Career Resilience Note**: Your current Resilience Score of **${analysis.resilience_score}** indicates that while your routine scripting is augmented by generative AI, enterprise schema governance and data orchestration retain high market defense.

Would you like me to elaborate on your 4-phase learning roadmap or break down discrete AI exposure tasks?`;
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputVal.trim();
    if (!text || isTyping) return;

    // Conversation so far, for the backend agent (it keeps no chat state).
    const history: ChatTurn[] = messages.map((m) => ({
      role: m.sender === 'user' ? 'user' : 'assistant',
      content: m.text,
    }));

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputVal('');
    setIsTyping(true);

    const live = await sendChatMessage(text, history, targetRole || analysis.target_role, currentSkills);

    const assistantMsg: ChatMessage = live
      ? {
          id: `ast-${Date.now()}`,
          sender: 'assistant',
          // Show the note only for data-only fallback answers (e.g. AI provider down).
          text: live.source === 'fallback' && live.note ? `${live.reply}\n\n(${live.note})` : live.reply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          suggestedActions: live.follow_ups,
        }
      : {
          // Backend offline or mock mode: canned demo answer, labelled as such.
          id: `ast-${Date.now()}`,
          sender: 'assistant',
          text: `${generateAssistantResponse(text)}\n\n(Offline demo answer: the PathForge backend is not reachable.)`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          suggestedActions: [
            'Which missing skill should I learn first?',
            'Explain AI-augmented vs AI-substitutable',
            'Why is SQL resilient to automation?',
          ],
        };
    setMessages((prev) => [...prev, assistantMsg]);
    setIsTyping(false);
  };

  const handleResetChat = () => {
    setMessages(INITIAL_ASSISTANT_MESSAGES);
  };

  return (
    <div className="space-y-6 pb-12 max-w-4xl mx-auto">
      {/* Header Context Banner */}
      <div className="flex items-center justify-between p-4 rounded-xl bg-[#0f1422] border border-white/5">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">AI Career Copilot</h2>
            <p className="text-xs text-slate-400">Context: {analysis.target_role} · Resilience: {analysis.resilience_score}</p>
          </div>
        </div>

        <button
          onClick={handleResetChat}
          className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          title="Reset conversation"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Chat Messages Container */}
      <div className="rounded-2xl bg-[#0f1422] border border-white/5 flex flex-col h-[520px] overflow-hidden shadow-xl">
        <div className="flex-1 p-5 overflow-y-auto space-y-4">
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';
            return (
              <div
                key={msg.id}
                className={`flex items-start space-x-3 ${isUser ? 'flex-row-reverse space-x-reverse' : ''}`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0 ${
                    isUser
                      ? 'bg-indigo-600 text-white'
                      : 'bg-indigo-950 text-indigo-400 border border-indigo-500/30'
                  }`}
                >
                  {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>

                <div className={`space-y-2 max-w-[80%] ${isUser ? 'text-right' : 'text-left'}`}>
                  <div
                    className={`p-4 rounded-2xl text-xs leading-relaxed inline-block ${
                      isUser
                        ? 'bg-indigo-600 text-white rounded-tr-none'
                        : 'bg-[#090d16] text-slate-200 border border-white/5 rounded-tl-none whitespace-pre-line'
                    }`}
                  >
                    {msg.text}
                  </div>

                  <div className="text-[10px] text-slate-400 px-1">
                    {msg.timestamp}
                  </div>

                  {/* Suggested Prompts Pill Buttons */}
                  {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-1.5 justify-start">
                      {msg.suggestedActions.map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => handleSendMessage(prompt)}
                          className="text-[11px] px-2.5 py-1 rounded-full bg-white/5 hover:bg-indigo-600/20 text-slate-300 hover:text-indigo-300 border border-white/10 hover:border-indigo-500/30 transition-all text-left"
                        >
                          {prompt} →
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className="flex items-center space-x-3 text-slate-400 text-xs">
              <div className="w-7 h-7 rounded-lg bg-indigo-950 text-indigo-400 border border-indigo-500/30 flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div className="p-3 rounded-xl bg-[#090d16] border border-white/5 flex items-center space-x-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" />
                <div className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce delay-150" />
                <div className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce delay-300" />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-[#0b0f19] border-t border-white/5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center space-x-2"
          >
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Ask anything about your skill gaps, resilience score, or roadmap..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#090d16] border border-white/10 text-white text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={!inputVal.trim() || isTyping}
              className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
